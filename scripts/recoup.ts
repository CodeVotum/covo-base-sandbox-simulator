export interface TokenPnlState {
  symbol: string;
  positionSize: bigint; // in token units
  costBasisUsd: bigint; // USDC units (6 decimals assumed for USDC)
  realizedProfitUsd: bigint;
  recoupedUsd: bigint;
}

export class RecoupTracker {
  private state: Record<string, TokenPnlState> = {};
  constructor(private logger: (msg: string) => void = console.log) {}

  getState(symbol: string): TokenPnlState {
    if (!this.state[symbol]) {
      this.state[symbol] = {
        symbol,
        positionSize: 0n,
        costBasisUsd: 0n,
        realizedProfitUsd: 0n,
        recoupedUsd: 0n
      };
    }
    return this.state[symbol];
  }

  recordBuy(symbol: string, usdSpent: bigint, tokensReceived: bigint) {
    const s = this.getState(symbol);
    // Weighted average cost basis update
    const totalCost = s.costBasisUsd + usdSpent;
    s.positionSize += tokensReceived;
    s.costBasisUsd = totalCost;
    this.logger(`[RECOUP] BUY ${symbol} usdSpent=${usdSpent} tokensReceived=${tokensReceived} newPos=${s.positionSize} costBasisUsd=${s.costBasisUsd}`);
  }

  recordSell(symbol: string, usdReceived: bigint, tokensSold: bigint, avgEntryPriceUsdPerToken: bigint) {
    const s = this.getState(symbol);
    if (tokensSold > s.positionSize) throw new Error("sell > position");

    // Assume simple proportional cost basis reduction
    const proportion = (tokensSold * 1_000_000n) / s.positionSize; // scaled by 1e6
    const costReduction = (s.costBasisUsd * proportion) / 1_000_000n;

    // Profit is proceeds - costReduction
    const profit = usdReceived - costReduction;

    s.positionSize -= tokensSold;
    s.costBasisUsd -= costReduction;
    if (profit > 0n) {
      s.realizedProfitUsd += profit;
    }

    this.logger(`[RECOUP] SELL ${symbol} usdReceived=${usdReceived} tokensSold=${tokensSold} profit=${profit} remainingPos=${s.positionSize} costBasisUsd=${s.costBasisUsd}`);

    // Recoup logic: if realizedProfit exceeds remaining cost basis, mark recoup
    if (s.realizedProfitUsd > 0n && s.realizedProfitUsd >= s.costBasisUsd) {
      const recoupAmount = s.costBasisUsd;
      s.recoupedUsd += recoupAmount;
      s.costBasisUsd = 0n;
      this.logger(`[RECOUP] EVENT ${symbol} fully recouped initial capital. recoupedUsd=${s.recoupedUsd}`);
    }
  }
}
