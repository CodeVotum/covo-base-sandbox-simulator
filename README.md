# Base Sepolia Sandbox Trading Simulator

A minimal sandbox trading simulator for Base Sepolia (chainId 84532) featuring:
- Solidity contracts (MockERC20, MockAMM) via Hardhat
- TypeScript orchestration with a phase-based USD-denominated trading engine
- Constant product AMM math with 0.3% fee (997/1000 rule)
- Sample configs and logging
- Unit tests for AMM math and phase engine

## Contents
- contracts/
  - MockERC20.sol – Mintable ERC20 (custom decimals)
  - MockAMM.sol – Constant-product AMM (Uniswap v2 style) with 0.3% fee
    - Chain guard modifier `onlyBaseSepolia` restricts state-changing functions to chainId 84532
- scripts/
  - trade.ts – Example buy/sell using AMM math + slippage
  - recoup.ts – Per-token cost basis + profit recoup tracker
  - phaseEngine.ts – Phase-based trading orchestrator (USD budget)
- utils/
  - ammMath.ts – getAmountOut/getAmountIn with fee
- config/
  - tokens.json – Token registry with USDC + mock tokens (and AMM addresses after first run)
  - phaseConfig.json – Phases (budgetUsd, buys, slippageBps)
- test/
  - ammMathAndAMM.spec.ts – AMM math parity and swap flow
  - phaseEngine.spec.ts – Phase engine smoke test with logging

## Prerequisites
- Node.js LTS (>=18)
- pnpm or npm

## Install
```
pnpm install
# or
npm install
```

## Build
```
npx hardhat compile
```

## Networks
- hardhat (local): configured to chainId 84532 to satisfy chain guard for local runs
- baseSepolia: set `BASE_SEPOLIA_RPC_URL` and optionally `PRIVATE_KEY` in `.env`

Example `.env`:
```
BASE_SEPOLIA_RPC_URL=https://sepolia.base.org
PRIVATE_KEY=0xabc123...
```

## Running the Phase Engine
Local (Hardhat):
```
npx hardhat run scripts/phaseEngine.ts --network hardhat
```

Base Sepolia:
```
npx hardhat run scripts/phaseEngine.ts --network baseSepolia
```
Notes:
- By default, `config/tokens.json` sets `deployMocks: true`. The first run deploys mocks and AMMs and writes addresses back to the file.
- The engine rotates buys across tokens defined in each phase, applying slippage protection and logging.

## Example Logs
- [PHASE] phase start
- [TRADE] trade details with tx hash
- [BAL] per-token balances
- [RECOUP] buy/sell and recoup events

## AMM Math
- getAmountOut: `(amountIn * 997 * reserveOut) / (reserveIn*1000 + amountIn*997)`
- getAmountIn: `(reserveIn * amountOut * 1000) / ((reserveOut - amountOut) * 997) + 1`

## Tests
Run all tests:
```
npx hardhat test
```

What’s covered:
- Parity between TS math and Solidity math
- Swap execution produces expected output
- Phase engine runs with sample configs and logs trades

## Caveats
- MockAMM is a simplified single-pair pool with no LP tokens; not production-grade.
- Chain guard restricts state-changing functions to chainId 84532; local Hardhat is configured accordingly.
- This is a sandbox simulator for educational/testing purposes only.
