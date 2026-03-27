// SPDX-License-Identifier: GPL-3.0-or-later
pragma solidity ^0.8.0;

interface IERC721 {
    function ownerOf(uint256 tokenId) external view returns (address owner);
    function getApproved(uint256 tokenId) external view returns (address operator);
    function isApprovedForAll(address owner, address operator) external view returns (bool);
    function safeTransferFrom(address from, address to, uint256 tokenId) external;
    function safeTransferFrom(address from, address to, uint256 tokenId, bytes calldata data) external;
}

contract GTBatchSender {
    /**
     * @dev Send multiple ERC721 tokens to one recipient
     * @param token The ERC721 contract address
     * @param recipient The address to receive all NFTs
     * @param tokenIds Array of token IDs to transfer
     * @param data Optional data to pass with transfers (can be empty "0x")
     */
    function disperseToOne(IERC721 token, address recipient, uint256[] calldata tokenIds, bytes calldata data)
        external
    {
        require(recipient != address(0), "Invalid recipient");
        require(tokenIds.length > 0, "No tokens specified");

        // Transfer each token individually
        for (uint256 i = 0; i < tokenIds.length; i++) {
            uint256 tokenId = tokenIds[i];

            // Verify sender owns the token
            require(token.ownerOf(tokenId) == msg.sender, "Not token owner");

            // Verify approval (either specific approval or operator approval)
            require(
                token.getApproved(tokenId) == address(this) || token.isApprovedForAll(msg.sender, address(this)),
                "Contract not approved for this token"
            );

            // Transfer the token
            if (data.length > 0) {
                token.safeTransferFrom(msg.sender, recipient, tokenId, data);
            } else {
                token.safeTransferFrom(msg.sender, recipient, tokenId);
            }
        }
    }

    /**
     * @dev Send multiple ERC721 tokens to multiple recipients (one-to-one mapping)
     * @param token The ERC721 contract address
     * @param recipients Array of recipient addresses
     * @param tokenIds Array of token IDs to transfer
     * @param data Optional data to pass with transfers
     */
    function disperseToMany(
        IERC721 token,
        address[] calldata recipients,
        uint256[] calldata tokenIds,
        bytes calldata data
    ) external {
        require(recipients.length == tokenIds.length, "Array length mismatch");
        require(recipients.length > 0, "No recipients specified");

        for (uint256 i = 0; i < tokenIds.length; i++) {
            address recipient = recipients[i];
            uint256 tokenId = tokenIds[i];

            require(recipient != address(0), "Invalid recipient");
            require(token.ownerOf(tokenId) == msg.sender, "Not token owner");
            require(
                token.getApproved(tokenId) == address(this) || token.isApprovedForAll(msg.sender, address(this)),
                "Contract not approved for this token"
            );

            if (data.length > 0) {
                token.safeTransferFrom(msg.sender, recipient, tokenId, data);
            } else {
                token.safeTransferFrom(msg.sender, recipient, tokenId);
            }
        }
    }
}
