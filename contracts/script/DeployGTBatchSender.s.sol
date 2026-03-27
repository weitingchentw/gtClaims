pragma solidity ^0.8.0;

import "forge-std/Script.sol";
import "../src/GTBatchSender.sol"; // Assuming your ERC721 contract file is named NFTBatchSender.sol

contract DeployGTBatchSender is Script {
    function run() external {
        // Read environment variables - handle private key properly
        string memory privateKeyString = vm.envString("PRIVATE_KEY");

        // Handle private key with or without 0x prefix
        uint256 deployerPrivateKey;
        if (
            bytes(privateKeyString).length > 2 && bytes(privateKeyString)[0] == "0" && bytes(privateKeyString)[1] == "x"
        ) {
            // Already has 0x prefix
            deployerPrivateKey = vm.parseUint(privateKeyString);
        } else {
            // Add 0x prefix
            string memory prefixedKey = string.concat("0x", privateKeyString);
            deployerPrivateKey = vm.parseUint(prefixedKey);
        }

        // Get deployer address
        address deployer = vm.addr(deployerPrivateKey);

        console.log("=== GT Batch Sender Deployment (ERC721) ===");
        console.log("Deployer:", deployer);
        console.log("Network:", block.chainid);
        console.log("Deployer Balance:", deployer.balance);

        // Start broadcasting transactions
        vm.startBroadcast(deployerPrivateKey);

        // Deploy the ERC721 batch contract (no constructor parameters needed)
        GTBatchSender gtBatchSender = new GTBatchSender();

        vm.stopBroadcast();

        // Log deployment results
        console.log("\n=== Deployment Successful ===");
        console.log("GTBatchSender Contract:", address(gtBatchSender));
        console.log("Contract deployed successfully!");

        // Save deployment info
        string memory deploymentInfo = string.concat(
            "GTBatchSender Contract: ",
            vm.toString(address(gtBatchSender)),
            "\n",
            "Deployer: ",
            vm.toString(deployer),
            "\n",
            "Network: ",
            vm.toString(block.chainid),
            "\n",
            "Deployed At: ",
            vm.toString(block.timestamp),
            "\n"
        );

        // Try to create deployments directory and save file
        try vm.createDir("deployments", true) {
            string memory filename = string.concat("deployments/GTBatchSender_", vm.toString(block.chainid), ".txt");
            vm.writeFile(filename, deploymentInfo);
            console.log("Deployment info saved to", filename);
        } catch {
            console.log("\nNote: Could not save deployment info to file");
            console.log("Deployment info:");
            console.log(deploymentInfo);
        }

        // Usage instructions for ERC721
        console.log("\n=== Usage Instructions (ERC721) ===");
        console.log("1. Approve the GTBatchSender contract to transfer your ERC721 tokens:");
        console.log("   Option A - Approve ALL tokens from a collection (RECOMMENDED):");
        console.log("   cast send <ERC721_CONTRACT_ADDRESS> \"setApprovalForAll(address,bool)\" \\");
        console.log("     ", vm.toString(address(gtBatchSender)), " true \\");
        console.log("     --private-key $PRIVATE_KEY --rpc-url $RPC_URL");

        console.log("\n   Option B - Approve individual tokens:");
        console.log("   cast send <ERC721_CONTRACT_ADDRESS> \"approve(address,uint256)\" \\");
        console.log("     ", vm.toString(address(gtBatchSender)), " <TOKEN_ID> \\");
        console.log("     --private-key $PRIVATE_KEY --rpc-url $RPC_URL");

        console.log("\n2. Send multiple NFTs to ONE recipient:");
        console.log("   cast send", vm.toString(address(gtBatchSender)), " \\");
        console.log("     \"disperseToOne(address,address,uint256[],bytes)\" \\");
        console.log("     <ERC721_CONTRACT_ADDRESS> <RECIPIENT_ADDRESS> \\");
        console.log("     \"[token_id1,token_id2,token_id3]\" \"0x\" \\");
        console.log("     --private-key $PRIVATE_KEY --rpc-url $RPC_URL");

        console.log("\n3. Send NFTs to MULTIPLE recipients (one-to-one):");
        console.log("   cast send", vm.toString(address(gtBatchSender)), " \\");
        console.log("     \"disperseToMany(address,address[],uint256[],bytes)\" \\");
        console.log("     <ERC721_CONTRACT_ADDRESS> \\");
        console.log("     \"[recipient1,recipient2,recipient3]\" \\");
        console.log("     \"[token_id1,token_id2,token_id3]\" \"0x\" \\");
        console.log("     --private-key $PRIVATE_KEY --rpc-url $RPC_URL");

        console.log("\n=== Example Usage ===");
        console.log("# Send 3 NFTs to one person:");
        console.log("cast send", vm.toString(address(gtBatchSender)), " \\");
        console.log("  \"disperseToOne(address,address,uint256[],bytes)\" \\");
        console.log("  0x1234...ERC721Address 0x5678...RecipientAddress \\");
        console.log("  \"[123,456,789]\" \"0x\" \\");
        console.log("  --private-key $PRIVATE_KEY --rpc-url $RPC_URL");

        console.log("\n# Send NFTs to different people:");
        console.log("cast send", vm.toString(address(gtBatchSender)), " \\");
        console.log("  \"disperseToMany(address,address[],uint256[],bytes)\" \\");
        console.log("  0x1234...ERC721Address \\");
        console.log("  \"[0xAAA...,0xBBB...,0xCCC...]\" \\");
        console.log("  \"[123,456,789]\" \"0x\" \\");
        console.log("  --private-key $PRIVATE_KEY --rpc-url $RPC_URL");

        // Verification command
        console.log("\n=== Verification Command ===");
        console.log("forge verify-contract \\");
        console.log("  --chain-id", vm.toString(block.chainid), "\\");
        console.log("  --compiler-version v0.8.20 \\");
        console.log("  --num-of-optimizations 200 \\");
        console.log("  ", vm.toString(address(gtBatchSender)), " \\");
        console.log("  src/GTBatchSender.sol:GTBatchSender");

        console.log("\n=== Security Reminders ===");
        console.log("- Always verify the ERC721 contract is legitimate before approving");
        console.log("- Double-check recipient addresses before sending");
        console.log("- Test with less valuable NFTs first");
        console.log("- Remember: ERC721 tokens are unique (no quantities/amounts)");
        console.log("- setApprovalForAll is easier than individual approvals");
        console.log("- This contract is stateless - no admin functions or upgrades");

        console.log("\n=== Key Differences from ERC1155 ===");
        console.log("- No 'values' array needed - each NFT is unique");
        console.log("- Two approval methods: setApprovalForAll OR individual approve");
        console.log("- Two functions: disperseToOne and disperseToMany");
        console.log("- Each transfer is for exactly 1 NFT (no quantities)");
    }
}
