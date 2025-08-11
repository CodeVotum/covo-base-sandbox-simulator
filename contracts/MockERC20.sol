// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title MockERC20 - Mintable test token (e.g., TEST, USDC mock)
contract MockERC20 is ERC20, Ownable {
    uint8 private immutable _customDecimals;
    uint256 public constant BASE_SEPOLIA_CHAIN_ID = 84532;

    modifier onlyBaseSepolia() {
        require(block.chainid == BASE_SEPOLIA_CHAIN_ID, "Wrong chain");
        _;
    }

    /// @notice Construct a mintable ERC20 for testing
    /// @param name_ Token name
    /// @param symbol_ Token symbol
    /// @param decimals_ Token decimals (e.g., 6 for USDC-like)
    /// @param owner_ Initial owner with minting rights
    constructor(string memory name_, string memory symbol_, uint8 decimals_, address owner_) ERC20(name_, symbol_) Ownable(owner_) {
        _customDecimals = decimals_;
    }

    function decimals() public view override returns (uint8) {
        return _customDecimals;
    }

    /// @notice Mint tokens to an address (only owner, Base Sepolia only)
    function mint(address to, uint256 amount) external onlyOwner onlyBaseSepolia {
        _mint(to, amount);
    }
}
