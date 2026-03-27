// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

contract GTClaims is Ownable, IERC721Receiver, ReentrancyGuard {
    uint256 public constant MAX_CLAIMABLE_SUPPLY = 100; // Max number of tokens that can be claimed
    uint256 public immutable claimStartTime;
    uint256 public immutable claimEndTime;

    bytes32 public immutable merkleRoot;
    IERC721 public immutable gtContract;

    // Track which tokens have been claimed
    mapping(uint256 => bool) public claimed;

    // Track which tokens are held by this contract and available for claiming
    mapping(uint256 => bool) public availableTokens;

    // Array to keep track of available token IDs for efficient withdrawal
    uint256[] public availableTokenIds;
    mapping(uint256 => uint256) public tokenIdToIndex; // tokenId => index in availableTokenIds array

    // Count of available tokens
    uint256 public availableCount;
    uint256 public totalClaimedCount;

    event TokenClaimed(address indexed claimer, uint256 indexed tokenId);
    event TokenDeposited(uint256 indexed tokenId);
    event TokenWithdrawn(uint256 indexed tokenId, address indexed to);

    constructor(
        address _gtContract,
        bytes32 _merkleRoot,
        uint256 _claimStartTime,
        uint256 _claimEndTime,
        address initialOwner
    ) Ownable(initialOwner) {
        require(_gtContract != address(0), "Invalid GT contract");
        require(_claimStartTime < _claimEndTime, "Invalid time range");
        require(_claimEndTime > block.timestamp, "End time must be in future");
        require(_merkleRoot != bytes32(0), "Invalid merkle root");

        gtContract = IERC721(_gtContract);
        merkleRoot = _merkleRoot;
        claimStartTime = _claimStartTime;
        claimEndTime = _claimEndTime;
    }

    /**
     * @dev Deposit tokens and mark them as available for claiming (owner only)
     * @param tokenIds Array of token IDs to mark as available
     */
    function markTokensAvailable(uint256[] calldata tokenIds) external onlyOwner {
        for (uint256 i = 0; i < tokenIds.length; i++) {
            uint256 tokenId = tokenIds[i];
            require(gtContract.ownerOf(tokenId) == address(this), "Contract doesn't own this token");

            if (!availableTokens[tokenId]) {
                _addAvailableToken(tokenId);
            }
        }
    }

    /**
     * @dev Internal function to add a token to available list
     */
    function _addAvailableToken(uint256 tokenId) internal {
        availableTokens[tokenId] = true;
        availableTokenIds.push(tokenId);
        tokenIdToIndex[tokenId] = availableTokenIds.length - 1;
        availableCount++;
        emit TokenDeposited(tokenId);
    }

    /**
     * @dev Internal function to remove a token from available list
     */
    function _removeAvailableToken(uint256 tokenId) internal {
        if (!availableTokens[tokenId]) return;

        availableTokens[tokenId] = false;
        availableCount--;

        // Remove from availableTokenIds array (swap with last element)
        uint256 indexToRemove = tokenIdToIndex[tokenId];
        uint256 lastIndex = availableTokenIds.length - 1;

        if (indexToRemove != lastIndex) {
            uint256 lastTokenId = availableTokenIds[lastIndex];
            availableTokenIds[indexToRemove] = lastTokenId;
            tokenIdToIndex[lastTokenId] = indexToRemove;
        }

        availableTokenIds.pop();
        delete tokenIdToIndex[tokenId];
    }

    /**
     * @dev Claim assigned NFT with merkle proof
     * @param tokenId The token ID to claim (can be any valid token ID)
     * @param merkleProof Merkle proof for the claim
     */
    function claim(uint256 tokenId, bytes32[] calldata merkleProof) external nonReentrant {
        require(block.timestamp >= claimStartTime, "Claiming not started");
        require(block.timestamp <= claimEndTime, "Claiming period ended");
        require(!claimed[tokenId], "Token already claimed");
        require(availableTokens[tokenId], "Token not available for claiming");
        require(totalClaimedCount < MAX_CLAIMABLE_SUPPLY, "Max claimable supply reached");

        // Verify merkle proof
        bytes32 leaf = keccak256(abi.encodePacked(msg.sender, tokenId));
        require(MerkleProof.verify(merkleProof, merkleRoot, leaf), "Invalid proof");

        claimed[tokenId] = true;
        totalClaimedCount++;
        _removeAvailableToken(tokenId);

        // Transfer NFT from this contract to claimer
        gtContract.safeTransferFrom(address(this), msg.sender, tokenId);

        emit TokenClaimed(msg.sender, tokenId);
    }

    /**
     * @dev Withdraw all unclaimed tokens to owner after claiming period
     */
    function withdrawUnclaimedTokens() external nonReentrant {
        require(block.timestamp > claimEndTime, "Claiming period not ended");
        require(availableCount > 0, "No tokens to withdraw");

        uint256 withdrawnCount = 0;

        // Create a copy of the array to iterate over (since we're modifying the original)
        uint256[] memory tokensToWithdraw = new uint256[](availableCount);
        for (uint256 i = 0; i < availableCount; i++) {
            tokensToWithdraw[i] = availableTokenIds[i];
        }

        // Withdraw all available tokens
        for (uint256 i = 0; i < tokensToWithdraw.length; i++) {
            uint256 tokenId = tokensToWithdraw[i];
            if (availableTokens[tokenId] && !claimed[tokenId]) {
                _removeAvailableToken(tokenId);
                gtContract.safeTransferFrom(address(this), owner(), tokenId);
                emit TokenWithdrawn(tokenId, owner());
                withdrawnCount++;
            }
        }

        require(withdrawnCount > 0, "No tokens were withdrawn");
    }

    /**
     * @dev Emergency withdraw specific tokens (owner only)
     * @param tokenIds Array of token IDs to withdraw
     */
    function emergencyWithdraw(uint256[] calldata tokenIds) external onlyOwner nonReentrant {
        for (uint256 i = 0; i < tokenIds.length; i++) {
            uint256 tokenId = tokenIds[i];

            if (availableTokens[tokenId]) {
                _removeAvailableToken(tokenId);
                gtContract.safeTransferFrom(address(this), owner(), tokenId);
                emit TokenWithdrawn(tokenId, owner());
            }
        }
    }

    /**
     * @dev Check if claiming is currently active
     */
    function isClaimingActive() external view returns (bool) {
        return block.timestamp >= claimStartTime && block.timestamp <= claimEndTime;
    }

    /**
     * @dev Check if a specific token is available for claiming
     */
    function isTokenAvailable(uint256 tokenId) external view returns (bool) {
        return availableTokens[tokenId] && !claimed[tokenId];
    }

    /**
     * @dev Get all available token IDs
     */
    function getAvailableTokenIds() external view returns (uint256[] memory) {
        return availableTokenIds;
    }

    /**
     * @dev Get available token ID by index
     */
    function getAvailableTokenIdByIndex(uint256 index) external view returns (uint256) {
        require(index < availableTokenIds.length, "Index out of bounds");
        return availableTokenIds[index];
    }

    /**
     * @dev Handle receiving NFTs - automatically mark as available if from GT contract
     */
    function onERC721Received(address operator, address from, uint256 tokenId, bytes calldata data)
        external
        override
        returns (bytes4)
    {
        // Only auto-mark tokens from the GT contract
        if (msg.sender == address(gtContract)) {
            if (!availableTokens[tokenId]) {
                _addAvailableToken(tokenId);
            }
        } else {
            revert("Not from GT contract");
        }

        return IERC721Receiver.onERC721Received.selector;
    }
}
