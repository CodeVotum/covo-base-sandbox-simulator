import { ethers } from "hardhat";
import fs from "fs";
import path from "path";
import { RecoupTracker } from "./recoup";
import { buyToken } from "./trade";

interface TokenDef {
  symbol: string;
  name: string;
  decimals: number;
  address?: string;
}

interface TokenRegistry {
  usdc: TokenDef;
  tokens: TokenDef[];
  deployMocks?: boolean;
  initialLiquidity?: {
    usdPerToken: string; // e.g., "1.00" USDC per token initial price
    usdcLiquidity: string; // e.g., "100000" (6 decimals) total USDC to seed per pair
  };
}

interface PhaseConfigPhase {
  name: string;
  budgetUsd: string; // in USDC units as string (e.g., "1000000" for 1 USDC)
  buys: number; // number of buys in phase
  slippageBps: number;
  tokens: string[]; // symbols to rotate through
}

interface PhaseConfig {
  phases: PhaseConfigPhase[];
}

function toUnits(amount: string | number, decimals: number): bigint {
  if (typeof amount === "number") amount = amount.toString();
  const [intPart, fracPartRaw = ""] = amount.split(".");
  const fracPart = (fracPartRaw + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(intPart + fracPart);
}

function loadJson<T>(p: string): T {
  const abs = path.resolve(p);
  const raw = fs.readFileSync(abs, "utf8");
  return JSON.parse(raw);
}

async function deployMocksAndAMMs(registry: TokenRegistry, logger: (msg: string) => void) {
  const [deployer] = await ethers.getSigners();

  const ERC20Factory = await ethers.getContractFactory("MockERC20");
  const AMMFactory = await ethers.getContractFactory("MockAMM");

  // Deploy USDC mock if needed
  if (!registry.usdc.address) {
    const usdc = await ERC20Factory.deploy("USD Coin", "USDC", 6, deployer.address);
    await usdc.waitForDeployment();
    registry.usdc.address = await usdc.getAddress();
    logger(`[INIT] Deployed USDC mock at ${registry.usdc.address}`);
    // Mint USDC to deployer
    await usdc.connect(deployer).mint(deployer.address, 1_000_000_000n); // 1,000 USDC
  }

  // Deploy tokens and AMMs
  for (const t of registry.tokens) {
    if (!t.address) {
      const tok = await ERC20Factory.deploy(t.name, t.symbol, t.decimals, deployer.address);
      await tok.waitForDeployment();
      t.address = await tok.getAddress();
      logger(`[INIT] Deployed token ${t.symbol} at ${t.address}`);
      // Mint to deployer
      await tok.connect(deployer).mint(deployer.address, 1_000_000_000_000_000_000_000n); // 1e21
    }

    // Create AMM for USDC-Token
    const usdcAddr = registry.usdc.address!;
    const tokenAddr = t.address!;
    const amm = await AMMFactory.deploy(usdcAddr, tokenAddr);
    await amm.waitForDeployment();
    const ammAddr = await amm.getAddress();
    (t as any).amm = ammAddr;
    logger(`[INIT] Deployed AMM USDC-${t.symbol} at ${ammAddr}`);

    // Seed initial liquidity
    const usdc = await ethers.getContractAt("MockERC20", usdcAddr);
    const tok = await ethers.getContractAt("MockERC20", tokenAddr);
    const usdcLiquidity = registry.initialLiquidity?.usdcLiquidity ?? "100000000"; // 100 USDC default (6 decimals)
    const usdPerToken = registry.initialLiquidity?.usdPerToken ?? "1.00";

    const amountUsdc = BigInt(usdcLiquidity);
    // token amount = usdcLiquidity / price
    const priceScaled = toUnits(usdPerToken, 6);
    const tokenDecimals = await tok.decimals();
    const tokenAmountRaw = (amountUsdc * 10n ** BigInt(tokenDecimals)) / priceScaled;

    await usdc.connect(deployer).approve(ammAddr, amountUsdc);
    await tok.connect(deployer).approve(ammAddr, tokenAmountRaw);
    await (await ethers.getContractAt("MockAMM", ammAddr)).connect(deployer).addLiquidity(amountUsdc, tokenAmountRaw);
    logger(`[INIT] Seeded liquidity USDC=${amountUsdc} ${t.symbol}=${tokenAmountRaw}`);
  }
}

export async function runPhaseEngine(
  tokensPath = "config/tokens.json",
  phasesPath = "config/phaseConfig.json",
  logger: (msg: string) => void = console.log
) {
  const tokenRegistry = loadJson<TokenRegistry>(tokensPath);
  const phases = loadJson<PhaseConfig>(phasesPath);

  if (tokenRegistry.deployMocks || !tokenRegistry.usdc.address) {
    await deployMocksAndAMMs(tokenRegistry, logger);
    // persist updated addresses back to file for convenience
    fs.writeFileSync(tokensPath, JSON.stringify(tokenRegistry, null, 2));
  }

  const [trader] = await ethers.getSigners();
  const usdc = await ethers.getContractAt("MockERC20", tokenRegistry.usdc.address!);

  const recoup = new RecoupTracker(logger);

  for (const phase of phases.phases) {
    logger(`\n[PHASE] ${phase.name} budgetUsd=${phase.budgetUsd} buys=${phase.buys} slippageBps=${phase.slippageBps}`);

    const budget = BigInt(phase.budgetUsd);
    const perBuy = budget / BigInt(phase.buys);

    let tokenIndex = 0;
    for (let i = 0; i < phase.buys; i++) {
      const sym = phase.tokens[tokenIndex % phase.tokens.length];
      tokenIndex++;
      const t = tokenRegistry.tokens.find((x) => x.symbol === sym);
      if (!t) throw new Error(`Token ${sym} not found in registry`);

      const token = await ethers.getContractAt("MockERC20", t.address!);
      const amm = await ethers.getContractAt("MockAMM", (t as any).amm);

      // Ensure trader has USDC
      const bal = await usdc.balanceOf(trader.address);
      if (bal < perBuy) {
        // Mint more if owner
        await usdc.connect(await ethers.getSigner(await usdc.owner())).mint(trader.address, perBuy - bal + 10_000n);
      }

      const { amountOut } = await buyToken({ amm, tokenIn: usdc, tokenOut: token, signer: trader, amountIn: perBuy, slippageBps: phase.slippageBps, logger });
      recoup.recordBuy(sym, perBuy, amountOut);

      logger(`[BAL] USDC=${(await usdc.balanceOf(trader.address)).toString()} ${sym}=${(await token.balanceOf(trader.address)).toString()}`);
    }
  }

  logger("\n[DONE] Phase engine complete.");
}

// Allow running via `npx hardhat run scripts/phaseEngine.ts`
if (require.main === module) {
  runPhaseEngine().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
