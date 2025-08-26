import { expect } from "chai";
import { ethers } from "hardhat";
import { getAmountOut, getAmountIn } from "../utils/ammMath";

describe("AMM math + MockAMM", () => {
  it("getAmountOut/getAmountIn parity and swap flow", async () => {
    const [user] = await ethers.getSigners();

    const ERC20 = await ethers.getContractFactory("MockERC20");
    const USDC = await ERC20.deploy("USD Coin", "USDC", 6, user.address);
    const TEST = await ERC20.deploy("Test Token", "TEST", 18, user.address);
    await USDC.waitForDeployment();
    await TEST.waitForDeployment();

    const AMM = await ethers.getContractFactory("MockAMM");
    const amm = await AMM.deploy(await USDC.getAddress(), await TEST.getAddress());
    await amm.waitForDeployment();

    // Mint and add liquidity: 1,000 USDC and 1,000 TEST (considering decimals)
    const usdcAmount = 1_000_000_000n; // 1,000 USDC (6 decimals)
    const testAmount = 1_000_000_000_000_000_000_000n; // 1,000 TEST (18 decimals)
    await USDC.mint(user.address, usdcAmount);
    await TEST.mint(user.address, testAmount);

    await USDC.approve(await amm.getAddress(), usdcAmount);
    await TEST.approve(await amm.getAddress(), testAmount);
    await amm.addLiquidity(usdcAmount, testAmount);

    const [r0, r1]: [bigint, bigint] = await amm.getReserves();

    // Buy TEST with 100 USDC
    const amountIn = 100_000_000n; // 100 USDC
    const expectedOutTs = getAmountOut(amountIn, r0, r1);
    const expectedOutSol = await amm.getAmountOut(amountIn, r0, r1);
    expect(expectedOutSol).to.eq(expectedOutTs);

    await USDC.approve(await amm.getAddress(), amountIn);
    const beforeBal = await TEST.balanceOf(user.address);
    await amm.swapExactTokensForTokens(await USDC.getAddress(), amountIn, 0);
    const afterBal = await TEST.balanceOf(user.address);

    const actualOut = afterBal - beforeBal;
    expect(actualOut).to.eq(expectedOutTs);

    // Reverse: How much USDC required to sell to receive some TEST
    const [nr0, nr1]: [bigint, bigint] = await amm.getReserves();
    const desiredOut = 10_000_000_000_000_000n; // 0.01 TEST
    const amountInNeeded = getAmountIn(desiredOut, nr1, nr0);
    const amountInNeededSol = await amm.getAmountIn(desiredOut, nr1, nr0);
    expect(amountInNeededSol).to.eq(amountInNeeded);
  });
});
