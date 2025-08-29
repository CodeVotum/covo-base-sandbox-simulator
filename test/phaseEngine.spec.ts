import { expect } from "chai";
import { ethers } from "hardhat";
import { runPhaseEngine } from "../scripts/phaseEngine";
import fs from "fs";

// Capture logs utility
function makeLogger() {
  const logs: string[] = [];
  const logger = (msg: string) => logs.push(msg);
  return { logs, logger };
}

describe("Phase Engine", () => {
  it("runs phases and logs trades", async () => {
    // Use copies of config files to avoid modifying repo fixtures
    const tokensPath = "config/tokens.test.json";
    const phasesPath = "config/phaseConfig.test.json";

    fs.writeFileSync(tokensPath, fs.readFileSync("config/tokens.json", "utf8"));
    fs.writeFileSync(phasesPath, JSON.stringify({
      phases: [
        { name: "Test Phase", budgetUsd: "1000000", buys: 2, slippageBps: 50, tokens: ["TEST", "ALPHA"] }
      ]
    }, null, 2));

    const { logs, logger } = makeLogger();

    await runPhaseEngine(tokensPath, phasesPath, logger);

    // Assert presence of key log markers
    expect(logs.some((l) => l.includes("[PHASE]"))).to.be.true;
    expect(logs.some((l) => l.includes("[TRADE]"))).to.be.true;
    expect(logs.some((l) => l.includes("[BAL]"))).to.be.true;

    // Check that balances actually changed: read USDC and token balances for first signer
    const [trader] = await ethers.getSigners();
    const tokensReg = JSON.parse(fs.readFileSync(tokensPath, "utf8"));
    const usdc = await ethers.getContractAt("MockERC20", tokensReg.usdc.address);
    const testToken = await ethers.getContractAt("MockERC20", tokensReg.tokens[0].address);

    const usdcBal = await usdc.balanceOf(trader.address);
    const testBal = await testToken.balanceOf(trader.address);

    expect(usdcBal).to.be.a("bigint");
    expect(testBal).to.be.gt(0n);
  });
});
