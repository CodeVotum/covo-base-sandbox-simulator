// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title MockAMM - Simple constant product AMM (Uniswap v2 style) with 0.3% fee
/// @notice Deployed per-token-pair. Not production-safe; for sandbox/testing.
contract MockAMM {
    using SafeERC20 for IERC20;

    uint256 public constant FEE_NUMERATOR = 997; // 0.3% fee => 997/1000
    uint256 public constant FEE_DENOMINATOR = 1000;

    uint256 public constant BASE_SEPOLIA_CHAIN_ID = 84532;

    IERC20 public immutable token0;
    IERC20 public immutable token1;

    uint112 public reserve0; // uses single storage slot, like Uniswap
    uint112 public reserve1;

    event LiquidityAdded(address indexed provider, uint256 amount0, uint256 amount1, uint112 newReserve0, uint112 newReserve1);
    event Swap(address indexed sender, address indexed tokenIn, uint256 amountIn, address indexed tokenOut, uint256 amountOut);

    error WrongChain(uint256 actualChainId);
    error InvalidToken();
    error InsufficientOutput();
    error InsufficientLiquidity();

    modifier onlyBaseSepolia() {
        if (block.chainid != BASE_SEPOLIA_CHAIN_ID) revert WrongChain(block.chainid);
        _;
    }

    constructor(address _token0, address _token1) {
        require(_token0 != _token1, "identical");
        token0 = IERC20(_token0);
        token1 = IERC20(_token1);
    }

    function getReserves() external view returns (uint112, uint112) {
        return (reserve0, reserve1);
    }

    function addLiquidity(uint256 amount0, uint256 amount1) external onlyBaseSepolia {
        // Pull tokens
        token0.safeTransferFrom(msg.sender, address(this), amount0);
        token1.safeTransferFrom(msg.sender, address(this), amount1);

        // Update reserves
        reserve0 = uint112(uint256(reserve0) + amount0);
        reserve1 = uint112(uint256(reserve1) + amount1);

        emit LiquidityAdded(msg.sender, amount0, amount1, reserve0, reserve1);
    }

    /// @notice Swap exact input amount for output token.
    /// @param tokenIn Address of input token (must be token0 or token1)
    /// @param amountIn Exact input amount
    /// @param minAmountOut Minimum acceptable output (slippage protection)
    function swapExactTokensForTokens(address tokenIn, uint256 amountIn, uint256 minAmountOut) external onlyBaseSepolia returns (uint256 amountOut) {
        bool zeroForOne;
        if (tokenIn == address(token0)) {
            zeroForOne = true;
        } else if (tokenIn == address(token1)) {
            zeroForOne = false;
        } else {
            revert InvalidToken();
        }

        (uint112 rIn, uint112 rOut) = zeroForOne ? (reserve0, reserve1) : (reserve1, reserve0);
        if (rIn == 0 || rOut == 0) revert InsufficientLiquidity();

        amountOut = getAmountOut(amountIn, rIn, rOut);
        if (amountOut < minAmountOut) revert InsufficientOutput();

        // Effects
        uint256 newReserveIn = uint256(rIn) + amountIn;
        uint256 newReserveOut = uint256(rOut) - amountOut;
        if (zeroForOne) {
            reserve0 = uint112(newReserveIn);
            reserve1 = uint112(newReserveOut);
        } else {
            reserve1 = uint112(newReserveIn);
            reserve0 = uint112(newReserveOut);
        }

        // Interactions
        IERC20(tokenIn).safeTransferFrom(msg.sender, address(this), amountIn);
        IERC20 tokenOut = zeroForOne ? token1 : token0;
        tokenOut.safeTransfer(msg.sender, amountOut);

        emit Swap(msg.sender, tokenIn, amountIn, address(tokenOut), amountOut);
    }

    // ---------- Math (public view for parity with TS utils) ----------

    function getAmountOut(uint256 amountIn, uint112 reserveIn, uint112 reserveOut) public pure returns (uint256) {
        // UniswapV2: amountOut = (amountIn * 997 * reserveOut) / (reserveIn*1000 + amountIn*997)
        uint256 amountInWithFee = amountIn * FEE_NUMERATOR;
        uint256 numerator = amountInWithFee * uint256(reserveOut);
        uint256 denominator = uint256(reserveIn) * FEE_DENOMINATOR + amountInWithFee;
        return numerator / denominator;
    }

    function getAmountIn(uint256 amountOut, uint112 reserveIn, uint112 reserveOut) public pure returns (uint256) {
        // UniswapV2: amountIn = (reserveIn * amountOut * 1000) / ((reserveOut - amountOut) * 997) + 1
        require(amountOut < reserveOut, "insufficient reserve");
        uint256 numerator = uint256(reserveIn) * amountOut * FEE_DENOMINATOR;
        uint256 denominator = (uint256(reserveOut) - amountOut) * FEE_NUMERATOR;
        return numerator / denominator + 1;
    }
}
