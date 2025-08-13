// AMM math utilities with 0.3% fee (997/1000)
export const FEE_NUMERATOR = 997n;
export const FEE_DENOMINATOR = 1000n;

export function getAmountOut(amountIn: bigint, reserveIn: bigint, reserveOut: bigint): bigint {
  // amountOut = (amountIn * 997 * reserveOut) / (reserveIn*1000 + amountIn*997)
  const amountInWithFee = amountIn * FEE_NUMERATOR;
  const numerator = amountInWithFee * reserveOut;
  const denominator = reserveIn * FEE_DENOMINATOR + amountInWithFee;
  return numerator / denominator;
}

export function getAmountIn(amountOut: bigint, reserveIn: bigint, reserveOut: bigint): bigint {
  // amountIn = (reserveIn * amountOut * 1000) / ((reserveOut - amountOut) * 997) + 1
  if (amountOut >= reserveOut) throw new Error("insufficient reserve");
  const numerator = reserveIn * amountOut * FEE_DENOMINATOR;
  const denominator = (reserveOut - amountOut) * FEE_NUMERATOR;
  return numerator / denominator + 1n;
}
