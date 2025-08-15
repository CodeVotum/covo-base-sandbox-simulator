import { Contract, Signer } from "ethers";
import { getAmountOut } from "../utils/ammMath";

export interface TradeResult {
  amountIn: bigint;
  amountOut: bigint;
}

export async function buyToken(params: {
  amm: Contract; // MockAMM instance
  tokenIn: Contract; // USDC
  tokenOut: Contract; // e.g., TEST
  signer: Signer;
  amountIn: bigint; // in tokenIn decimals
  slippageBps?: number; // default 50 (=0.5%)
  logger?: (msg: string) => void;
}): Promise<TradeResult> {
  const { amm, tokenIn, tokenOut, signer, amountIn, slippageBps = 50, logger = console.log } = params;

  const ammWithSigner = amm.connect(signer);
  const tokenInWithSigner = tokenIn.connect(signer);

  const [r0, r1]: [bigint, bigint] = await amm.getReserves();
  const token0: string = await amm.token0();
  const zeroForOne = token0.toLowerCase() === tokenIn.target.toLowerCase();
  const reserveIn = zeroForOne ? r0 : r1;
  const reserveOut = zeroForOne ? r1 : r0;

  const expectedOut = getAmountOut(amountIn, reserveIn, reserveOut);
  const minOut = expectedOut - (expectedOut * BigInt(slippageBps)) / 10_000n;

  await tokenInWithSigner.approve(amm.target, amountIn);
  const tx = await ammWithSigner.swapExactTokensForTokens(tokenIn.target, amountIn, minOut);
  const rcpt = await tx.wait();

  // Find amountOut from event or recompute (safe to use expectedOut here for simplicity)
  logger(
    `[TRADE] BUY tokenOut=${await tokenOut.symbol()} amountIn=${amountIn.toString()} minOut=${minOut.toString()} expectedOut=${expectedOut.toString()} tx=${rcpt?.hash}`
  );

  return { amountIn, amountOut: expectedOut };
}

export async function sellToken(params: {
  amm: Contract;
  tokenIn: Contract; // e.g., TEST
  tokenOut: Contract; // USDC
  signer: Signer;
  amountIn: bigint;
  slippageBps?: number;
  logger?: (msg: string) => void;
}): Promise<TradeResult> {
  const { amm, tokenIn, tokenOut, signer, amountIn, slippageBps = 50, logger = console.log } = params;

  const ammWithSigner = amm.connect(signer);
  const tokenInWithSigner = tokenIn.connect(signer);

  const [r0, r1]: [bigint, bigint] = await amm.getReserves();
  const token0: string = await amm.token0();
  const zeroForOne = token0.toLowerCase() === tokenIn.target.toLowerCase();
  const reserveIn = zeroForOne ? r0 : r1;
  const reserveOut = zeroForOne ? r1 : r0;

  const expectedOut = getAmountOut(amountIn, reserveIn, reserveOut);
  const minOut = expectedOut - (expectedOut * BigInt(slippageBps)) / 10_000n;

  await tokenInWithSigner.approve(amm.target, amountIn);
  const tx = await ammWithSigner.swapExactTokensForTokens(tokenIn.target, amountIn, minOut);
  const rcpt = await tx.wait();

  logger(
    `[TRADE] SELL tokenIn=${await tokenIn.symbol()} amountIn=${amountIn.toString()} minOut=${minOut.toString()} expectedOut=${expectedOut.toString()} tx=${rcpt?.hash}`
  );

  return { amountIn, amountOut: expectedOut };
}
