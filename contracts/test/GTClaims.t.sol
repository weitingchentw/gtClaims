// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

import "forge-std/Test.sol";
import "forge-std/console.sol";
import "../src/GTClaims.sol";
import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";
import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";

// Mock NFT contract for testing
contract MockNFT is ERC721 {
    uint256 private _currentTokenId;

    constructor() ERC721("MockNFT", "MNFT") {}

    function mint(address to, uint256 tokenId) external {
        _mint(to, tokenId);
    }

    function mintBatch(address to, uint256[] memory tokenIds) external {
        for (uint256 i = 0; i < tokenIds.length; i++) {
            _mint(to, tokenIds[i]);
        }
    }
}

contract GTClaimsTest is Test {
    GTClaims public gtClaims;
    MockNFT public mockNFT;

    address public owner = address(0x1);
    address public user1 = address(0x2);
    address public user2 = address(0x3);
    address public user3 = address(0x4);
    address public nonWhitelisted = address(0x5);

    uint256 public claimStartTime;
    uint256 public claimEndTime;
    bytes32 public merkleRoot;

    // Store merkle proofs for testing
    mapping(address => mapping(uint256 => bytes32[])) public merkleProofs;

    // Events (copied from the main contract for testing)
    event TokenClaimed(address indexed claimer, uint256 indexed tokenId);
    event TokenDeposited(uint256 indexed tokenId);
    event TokenWithdrawn(uint256 indexed tokenId, address indexed to);

    function setUp() public {
        // Deploy mock NFT
        mockNFT = new MockNFT();

        // Set time parameters
        claimStartTime = block.timestamp + 1 hours;
        claimEndTime = block.timestamp + 7 days;

        // Generate merkle tree for testing
        merkleRoot = generateMerkleRoot();

        // Deploy GTClaims contract
        vm.prank(owner);
        gtClaims = new GTClaims(address(mockNFT), merkleRoot, claimStartTime, claimEndTime, owner);

        // Mint NFTs and transfer to GTClaims contract
        setupNFTs();
    }

    function generateMerkleRoot() internal returns (bytes32) {
        // Simple merkle tree generation for testing
        bytes32[] memory leaves = new bytes32[](6);
        leaves[0] = keccak256(abi.encodePacked(user1, uint256(1)));
        leaves[1] = keccak256(abi.encodePacked(user1, uint256(2)));
        leaves[2] = keccak256(abi.encodePacked(user2, uint256(3)));
        leaves[3] = keccak256(abi.encodePacked(user2, uint256(4)));
        leaves[4] = keccak256(abi.encodePacked(user3, uint256(5)));
        leaves[5] = keccak256(abi.encodePacked(user3, uint256(6)));

        // For testing purposes, return a simple root
        return keccak256("test_merkle_root");
    }

    function setupNFTs() internal {
        // Test with various token IDs including high numbers
        uint256[] memory tokenIds = new uint256[](10);
        tokenIds[0] = 1;
        tokenIds[1] = 5;
        tokenIds[2] = 69;
        tokenIds[3] = 420;
        tokenIds[4] = 1337;
        tokenIds[5] = 5847;
        tokenIds[6] = 9999;
        tokenIds[7] = 50000;
        tokenIds[8] = 99999;
        tokenIds[9] = 100001; // Higher than old MAX_SUPPLY

        // Mint NFTs to owner first
        mockNFT.mintBatch(owner, tokenIds);

        // Transfer NFTs to GTClaims contract using safeTransferFrom (triggers onERC721Received)
        vm.startPrank(owner);
        for (uint256 i = 0; i < tokenIds.length; i++) {
            mockNFT.safeTransferFrom(owner, address(gtClaims), tokenIds[i]);
        }
        vm.stopPrank();
    }

    // Test constructor validation - Invalid GT contract
    function testConstructorInvalidContract() public {
        vm.expectRevert("Invalid GT contract");
        new GTClaims(address(0), merkleRoot, claimStartTime, claimEndTime, owner);
    }

    // Test constructor validation - Invalid time range
    function testConstructorInvalidTimeRange() public {
        vm.expectRevert("Invalid time range");
        new GTClaims(address(mockNFT), merkleRoot, claimEndTime, claimStartTime, owner);
    }

    // Test constructor validation - Invalid merkle root
    function testConstructorInvalidMerkleRoot() public {
        vm.expectRevert("Invalid merkle root");
        new GTClaims(address(mockNFT), bytes32(0), claimStartTime, claimEndTime, owner);
    }

    // Test claiming before start time
    function testClaimBeforeStartTime() public {
        bytes32[] memory proof = new bytes32[](0);

        vm.prank(user1);
        vm.expectRevert("Claiming not started");
        gtClaims.claim(69, proof);
    }

    // Test claiming after end time
    function testClaimAfterEndTime() public {
        vm.warp(claimEndTime + 1);

        bytes32[] memory proof = new bytes32[](0);

        vm.prank(user1);
        vm.expectRevert("Claiming period ended");
        gtClaims.claim(69, proof);
    }

    // Test claiming with invalid proof
    function testInvalidMerkleProof() public {
        vm.warp(claimStartTime);

        bytes32[] memory invalidProof = new bytes32[](1);
        invalidProof[0] = bytes32("invalid");

        vm.prank(user1);
        vm.expectRevert("Invalid proof");
        gtClaims.claim(69, invalidProof);
    }

    // Simple test to debug the transfer issue
    function testSimpleTransfer() public {
        // Just test if the contract can transfer NFTs at all
        uint256 testTokenId = 12345;
        address testUser = address(0x999);

        // Mint token to owner
        mockNFT.mint(owner, testTokenId);

        // Create contract
        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), bytes32("test"), claimStartTime, claimEndTime, owner);

        // Transfer to contract
        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), testTokenId);
        vm.stopPrank();

        // Verify contract owns the token
        assertEq(mockNFT.ownerOf(testTokenId), address(testClaims));

        // Try manual transfer from contract (simulating what claim() does)
        vm.prank(address(testClaims));
        mockNFT.safeTransferFrom(address(testClaims), testUser, testTokenId);

        // Verify transfer worked
        assertEq(mockNFT.ownerOf(testTokenId), testUser);
    }

    // Test double claiming
    function testDoubleClaim() public {
        vm.warp(claimStartTime);

        // Create a simple working merkle tree
        address testUser = address(0x456);
        uint256 testTokenId = 75000;

        mockNFT.mint(owner, testTokenId);
        bytes32 leaf = keccak256(abi.encodePacked(testUser, testTokenId));
        bytes32 testRoot = leaf;

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), testTokenId);
        vm.stopPrank();

        bytes32[] memory proof = new bytes32[](0);

        // First claim should succeed
        vm.prank(testUser);
        vm.expectEmit(true, true, false, true);
        emit TokenClaimed(testUser, testTokenId);
        testClaims.claim(testTokenId, proof);

        // Second claim should fail
        vm.prank(testUser);
        vm.expectRevert("Token already claimed");
        testClaims.claim(testTokenId, proof);
    }

    // Test claiming unavailable token
    function testClaimUnavailableToken() public {
        vm.warp(claimStartTime);

        // Create a token that exists in the contract but isn't in allowlist or doesn't exist
        address testUser = address(0x789);
        uint256 testTokenId = 99999;

        // Create a different token in the merkle tree (not the one we're trying to claim)
        bytes32 leaf = keccak256(abi.encodePacked(testUser, uint256(88888))); // Different token
        bytes32 testRoot = leaf;

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        // Don't deposit the token we're trying to claim
        bytes32[] memory proof = new bytes32[](0);

        vm.prank(testUser);
        vm.expectRevert("Token not available for claiming");
        testClaims.claim(testTokenId, proof);
    }

    // Test withdraw unclaimed tokens before end time
    function testWithdrawUnclaimedTokensEarly() public {
        vm.prank(owner);
        vm.expectRevert("Claiming period not ended");
        gtClaims.withdrawUnclaimedTokens();
    }

    // Test withdraw unclaimed tokens after end time
    function testWithdrawUnclaimedTokensAfterEnd() public {
        vm.warp(claimEndTime + 1);

        uint256 ownerBalanceBefore = mockNFT.balanceOf(owner);

        vm.prank(owner);
        gtClaims.withdrawUnclaimedTokens();

        uint256 ownerBalanceAfter = mockNFT.balanceOf(owner);

        assertGt(ownerBalanceAfter, ownerBalanceBefore);
    }

    // Test withdraw when no tokens available
    function testWithdrawNoTokens() public {
        // Create fresh contract with proper future end time
        uint256 newStartTime = block.timestamp + 1 hours;
        uint256 newEndTime = block.timestamp + 7 days;

        // Create a fresh contract with no tokens
        vm.prank(owner);
        GTClaims emptyClaims = new GTClaims(address(mockNFT), merkleRoot, newStartTime, newEndTime, owner);

        // Now warp to after the end time
        vm.warp(newEndTime + 1);

        vm.prank(owner);
        vm.expectRevert("No tokens to withdraw");
        emptyClaims.withdrawUnclaimedTokens();
    }

    // Test emergency withdraw by owner
    function testEmergencyWithdraw() public {
        uint256[] memory tokenIds = new uint256[](2);
        tokenIds[0] = 69;
        tokenIds[1] = 420;

        uint256 ownerBalanceBefore = mockNFT.balanceOf(owner);

        vm.prank(owner);
        gtClaims.emergencyWithdraw(tokenIds);

        uint256 ownerBalanceAfter = mockNFT.balanceOf(owner);
        assertEq(ownerBalanceAfter, ownerBalanceBefore + 2);
    }

    // Test emergency withdraw by non-owner
    function testEmergencyWithdrawByNonOwner() public {
        uint256[] memory tokenIds = new uint256[](1);
        tokenIds[0] = 69;

        vm.prank(user1);
        vm.expectRevert();
        gtClaims.emergencyWithdraw(tokenIds);
    }

    // Test view functions
    function testIsClaimingActive() public {
        // Before start time
        assertFalse(gtClaims.isClaimingActive());

        // During claiming period
        vm.warp(claimStartTime + 1 hours);
        assertTrue(gtClaims.isClaimingActive());

        // After end time
        vm.warp(claimEndTime + 1);
        assertFalse(gtClaims.isClaimingActive());
    }

    function testIsTokenAvailable() public {
        // Available token
        assertTrue(gtClaims.isTokenAvailable(69));

        // Test high token ID
        assertTrue(gtClaims.isTokenAvailable(100001));

        // Non-existent token (not deposited)
        assertFalse(gtClaims.isTokenAvailable(999999));
    }

    // Test contract state after deployment
    function testInitialState() public {
        assertEq(gtClaims.MAX_CLAIMABLE_SUPPLY(), 100);
        assertEq(gtClaims.claimStartTime(), claimStartTime);
        assertEq(gtClaims.claimEndTime(), claimEndTime);
        assertEq(gtClaims.merkleRoot(), merkleRoot);
        assertEq(address(gtClaims.gtContract()), address(mockNFT));
        assertEq(gtClaims.owner(), owner);
        assertEq(gtClaims.availableCount(), 10); // 10 tokens were deposited in setup
        assertEq(gtClaims.totalClaimedCount(), 0);
    }

    // Test new functionality - getAvailableTokenIds
    function testGetAvailableTokenIds() public {
        uint256[] memory availableIds = gtClaims.getAvailableTokenIds();
        assertEq(availableIds.length, 10);

        // Check that our test tokens are in the array
        bool found69 = false;
        bool found100001 = false;

        for (uint256 i = 0; i < availableIds.length; i++) {
            if (availableIds[i] == 69) found69 = true;
            if (availableIds[i] == 100001) found100001 = true;
        }

        assertTrue(found69);
        assertTrue(found100001);
    }

    // Test getAvailableTokenIdByIndex
    function testGetAvailableTokenIdByIndex() public {
        uint256 tokenId = gtClaims.getAvailableTokenIdByIndex(0);
        assertTrue(gtClaims.isTokenAvailable(tokenId));

        // Test out of bounds
        vm.expectRevert("Index out of bounds");
        gtClaims.getAvailableTokenIdByIndex(999);
    }

    // Test markTokensAvailable function
    function testMarkTokensAvailable() public {
        // Create a fresh contract to test manual marking
        vm.prank(owner);
        GTClaims freshClaims = new GTClaims(address(mockNFT), merkleRoot, claimStartTime, claimEndTime, owner);

        // Mint a new token to owner
        uint256 newTokenId = 888888;
        mockNFT.mint(owner, newTokenId);

        // Transfer using regular transferFrom (won't auto-mark)
        vm.startPrank(owner);
        mockNFT.approve(address(freshClaims), newTokenId);
        mockNFT.transferFrom(owner, address(freshClaims), newTokenId);
        vm.stopPrank();

        // Token should NOT be available yet (wasn't auto-marked)
        assertFalse(freshClaims.isTokenAvailable(newTokenId));
        assertEq(freshClaims.availableCount(), 0);

        // Now manually mark it as available
        uint256[] memory tokenIds = new uint256[](1);
        tokenIds[0] = newTokenId;

        vm.prank(owner);
        freshClaims.markTokensAvailable(tokenIds);

        // Should be available now
        assertTrue(freshClaims.isTokenAvailable(newTokenId));
        assertEq(freshClaims.availableCount(), 1);
    }

    // Test max claimable supply limit
    function testMaxClaimableSupplyLimit() public {
        vm.warp(claimStartTime);

        // Create many users and try to exceed the limit
        // We'll simulate that 100 tokens have already been claimed

        // First, let's create a simple test with totalClaimedCount at 99
        address testUser = address(0x321);
        uint256 testTokenId = 777777;

        mockNFT.mint(owner, testTokenId);
        bytes32 leaf = keccak256(abi.encodePacked(testUser, testTokenId));
        bytes32 testRoot = leaf;

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), testTokenId);
        vm.stopPrank();

        // Manually set totalClaimedCount to 99 (near limit)
        vm.store(address(testClaims), bytes32(uint256(7)), bytes32(uint256(99))); // slot 7 is totalClaimedCount

        bytes32[] memory proof = new bytes32[](0);

        // This should succeed (100th claim)
        vm.prank(testUser);
        testClaims.claim(testTokenId, proof);

        // Verify that totalClaimedCount is now 100
        assertEq(testClaims.totalClaimedCount(), 100);

        // Now test that claiming beyond the limit fails
        address testUser2 = address(0x322);
        uint256 testTokenId2 = 888888;
        mockNFT.mint(owner, testTokenId2);

        // Create new merkle root for second user/token
        bytes32 leaf2 = keccak256(abi.encodePacked(testUser2, testTokenId2));

        vm.prank(owner);
        GTClaims testClaims2 = new GTClaims(address(mockNFT), leaf2, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims2), testTokenId2);
        vm.stopPrank();

        // Set totalClaimedCount to 100 (at limit)
        vm.store(address(testClaims2), bytes32(uint256(7)), bytes32(uint256(100)));

        bytes32[] memory proof2 = new bytes32[](0);

        // This should fail because limit is reached
        vm.prank(testUser2);
        vm.expectRevert("Max claimable supply reached");
        testClaims2.claim(testTokenId2, proof2);
    }

    // Test events are emitted correctly
    function testTokenClaimedEvent() public {
        vm.warp(claimStartTime);

        address testUser = address(0x999);
        uint256 testTokenId = 555555;

        mockNFT.mint(owner, testTokenId);
        bytes32 leaf = keccak256(abi.encodePacked(testUser, testTokenId));
        bytes32 testRoot = leaf;

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), testTokenId);
        vm.stopPrank();

        // Test event emission
        vm.expectEmit(true, true, false, true);
        emit TokenClaimed(testUser, testTokenId);

        bytes32[] memory proof = new bytes32[](0);
        vm.prank(testUser);
        testClaims.claim(testTokenId, proof);
    }

    // Test successful claim with two-leaf merkle tree and high token IDs
    function testTwoLeafMerkleTreeHighTokenIds() public {
        vm.warp(claimStartTime);

        address user_a = address(0x111);
        address user_b = address(0x222);
        uint256 token_a = 123456; // High token IDs
        uint256 token_b = 987654;

        mockNFT.mint(owner, token_a);
        mockNFT.mint(owner, token_b);

        bytes32 leaf_a = keccak256(abi.encodePacked(user_a, token_a));
        bytes32 leaf_b = keccak256(abi.encodePacked(user_b, token_b));

        bytes32 testRoot = keccak256(abi.encodePacked(leaf_a, leaf_b));

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), token_a);
        mockNFT.safeTransferFrom(owner, address(testClaims), token_b);
        vm.stopPrank();

        bytes32[] memory proof_a = new bytes32[](1);
        proof_a[0] = leaf_b;

        bytes32[] memory proof_b = new bytes32[](1);
        proof_b[0] = leaf_a;

        // Test user_a claim with high token ID
        vm.prank(user_a);
        testClaims.claim(token_a, proof_a);
        assertEq(mockNFT.ownerOf(token_a), user_a);

        // Test user_b claim with high token ID
        vm.prank(user_b);
        testClaims.claim(token_b, proof_b);
        assertEq(mockNFT.ownerOf(token_b), user_b);
    }

    // Test automatic token marking on transfer
    function testAutoTokenMarking() public {
        uint256 newTokenId = 999999;
        mockNFT.mint(owner, newTokenId);

        uint256 availableCountBefore = gtClaims.availableCount();

        // Transfer to contract should auto-mark as available (use safeTransferFrom)
        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(gtClaims), newTokenId);
        vm.stopPrank();

        // Should be automatically available
        assertTrue(gtClaims.isTokenAvailable(newTokenId));
        assertEq(gtClaims.availableCount(), availableCountBefore + 1);
    }

    // Test reentrancy protection during claim
    function testReentrancyProtectionClaim() public {
        vm.warp(claimStartTime);

        // Deploy malicious contract that attempts reentrancy
        MaliciousReentrant maliciousContract = new MaliciousReentrant();

        uint256 testTokenId = 555666;
        mockNFT.mint(owner, testTokenId);

        bytes32 leaf = keccak256(abi.encodePacked(address(maliciousContract), testTokenId));
        bytes32 testRoot = leaf;

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), testTokenId);
        vm.stopPrank();

        // Set up malicious contract with target
        maliciousContract.setTarget(address(testClaims), testTokenId);

        bytes32[] memory proof = new bytes32[](0);

        // This should succeed for the first call but prevent reentrancy
        vm.prank(address(maliciousContract));
        testClaims.claim(testTokenId, proof);

        // Verify the malicious contract received the token (normal claim succeeded)
        assertEq(mockNFT.ownerOf(testTokenId), address(maliciousContract));

        // Verify reentrancy was prevented (malicious contract should not have been able to claim twice)
        assertTrue(maliciousContract.reentrancyAttempted());
        assertFalse(maliciousContract.reentrancySucceeded());
    }

    // Test proper merkle proof validation with invalid user attempting valid token
    function testInvalidUserValidToken() public {
        vm.warp(claimStartTime);

        address validUser = address(0x777);
        address invalidUser = address(0x888);
        uint256 testTokenId = 123789;

        mockNFT.mint(owner, testTokenId);

        // Create merkle tree for valid user
        bytes32 leaf = keccak256(abi.encodePacked(validUser, testTokenId));
        bytes32 testRoot = leaf;

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), testTokenId);
        vm.stopPrank();

        bytes32[] memory proof = new bytes32[](0);

        // Invalid user trying to claim valid token should fail
        vm.prank(invalidUser);
        vm.expectRevert("Invalid proof");
        testClaims.claim(testTokenId, proof);

        // Valid user should succeed
        vm.prank(validUser);
        testClaims.claim(testTokenId, proof);
        assertEq(mockNFT.ownerOf(testTokenId), validUser);
    }

    // Test cross-token proof validation
    function testCrossTokenProofValidation() public {
        vm.warp(claimStartTime);

        address testUser = address(0x999);
        uint256 tokenA = 111111;
        uint256 tokenB = 222222;

        mockNFT.mint(owner, tokenA);
        mockNFT.mint(owner, tokenB);

        // Create merkle tree with both tokens
        bytes32 leafA = keccak256(abi.encodePacked(testUser, tokenA));
        bytes32 leafB = keccak256(abi.encodePacked(testUser, tokenB));
        bytes32 testRoot =
            leafA < leafB ? keccak256(abi.encodePacked(leafA, leafB)) : keccak256(abi.encodePacked(leafB, leafA));

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), tokenA);
        mockNFT.safeTransferFrom(owner, address(testClaims), tokenB);
        vm.stopPrank();

        // Try to use proof for tokenB to claim tokenA (should fail)
        bytes32[] memory proofB = new bytes32[](1);
        proofB[0] = leafA; // This is proof for tokenB

        vm.prank(testUser);
        vm.expectRevert("Invalid proof");
        testClaims.claim(tokenA, proofB); // Trying to claim tokenA with tokenB's proof

        // Correct proofs should work
        bytes32[] memory proofA = new bytes32[](1);
        proofA[0] = leafB; // This is proof for tokenA

        vm.prank(testUser);
        testClaims.claim(tokenA, proofA);
        assertEq(mockNFT.ownerOf(tokenA), testUser);
    }

    // Test withdrawUnclaimedTokens access control
    function testWithdrawUnclaimedTokensAccessControl() public {
        vm.warp(claimEndTime + 1);

        // Non-owner should be able to call withdrawUnclaimedTokens (it's public)
        vm.prank(user1);
        gtClaims.withdrawUnclaimedTokens();

        // Verify tokens were withdrawn to owner
        assertGt(mockNFT.balanceOf(owner), 0);
    }

    // Test markTokensAvailable with non-owned tokens
    function testMarkTokensAvailableNonOwned() public {
        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), merkleRoot, claimStartTime, claimEndTime, owner);

        uint256 testTokenId = 999999;
        mockNFT.mint(user1, testTokenId); // Mint to user1, not contract

        uint256[] memory tokenIds = new uint256[](1);
        tokenIds[0] = testTokenId;

        // Should fail because contract doesn't own the token
        vm.prank(owner);
        vm.expectRevert("Contract doesn't own this token");
        testClaims.markTokensAvailable(tokenIds);
    }

    // Test onERC721Received from non-GT contract
    function testOnERC721ReceivedFromNonGTContract() public {
        MockNFT anotherNFT = new MockNFT();
        uint256 testTokenId = 888777;

        anotherNFT.mint(owner, testTokenId);

        // Transfer from non-GT contract should not auto-mark as available
        vm.startPrank(owner);
        vm.expectRevert("Not from GT contract");
        anotherNFT.safeTransferFrom(owner, address(gtClaims), testTokenId);
        vm.stopPrank();
    }

    // Test edge case: claim exactly at start time
    function testClaimAtExactStartTime() public {
        address testUser = address(0x654);
        uint256 testTokenId = 456789;

        mockNFT.mint(owner, testTokenId);
        bytes32 leaf = keccak256(abi.encodePacked(testUser, testTokenId));
        bytes32 testRoot = leaf;

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), testTokenId);
        vm.stopPrank();

        bytes32[] memory proof = new bytes32[](0);

        // Should succeed exactly at start time
        vm.prank(testUser);
        vm.warp(claimStartTime); // Exactly at start time
        testClaims.claim(testTokenId, proof);
        assertEq(mockNFT.ownerOf(testTokenId), testUser);
    }

    // Test edge case: claim exactly at end time
    function testClaimAtExactEndTime() public {
        address testUser = address(0x765);
        uint256 testTokenId = 567890;

        mockNFT.mint(owner, testTokenId);
        bytes32 leaf = keccak256(abi.encodePacked(testUser, testTokenId));
        bytes32 testRoot = leaf;

        vm.prank(owner);
        GTClaims testClaims = new GTClaims(address(mockNFT), testRoot, claimStartTime, claimEndTime, owner);

        vm.startPrank(owner);
        mockNFT.safeTransferFrom(owner, address(testClaims), testTokenId);
        vm.stopPrank();

        bytes32[] memory proof = new bytes32[](0);

        // Should succeed exactly at end time
        vm.prank(testUser);
        vm.warp(claimEndTime); // Exactly at end time
        testClaims.claim(testTokenId, proof);
        assertEq(mockNFT.ownerOf(testTokenId), testUser);
    }
}

// Malicious contract for reentrancy testing
contract MaliciousReentrant is IERC721Receiver {
    GTClaims public target;
    uint256 public tokenId;
    bool public reentrancyAttempted = false;
    bool public reentrancySucceeded = false;

    function setTarget(address _target, uint256 _tokenId) external {
        target = GTClaims(_target);
        tokenId = _tokenId;
    }

    function onERC721Received(address operator, address from, uint256 receivedTokenId, bytes calldata data)
        external
        override
        returns (bytes4)
    {
        // Attempt reentrancy
        if (!reentrancyAttempted) {
            reentrancyAttempted = true;
            try target.claim(tokenId, new bytes32[](0)) {
                reentrancySucceeded = true;
            } catch {
                // Reentrancy was prevented
                reentrancySucceeded = false;
            }
        }

        return IERC721Receiver.onERC721Received.selector;
    }
}
