pragma solidity ^0.8.0;

import "forge-std/Script.sol";
import "../src/GTClaims.sol";

contract DeployGTClaims is Script {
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

        address gtContractAddress = vm.envAddress("GT_CONTRACT_ADDRESS");
        string memory merkleRootString = vm.envString("MERKLE_ROOT");
        uint256 claimStartTime = vm.envOr("CLAIM_START_TIME", block.timestamp + 1 days);
        uint256 claimEndTime = vm.envOr("CLAIM_END_TIME", block.timestamp + 8 days);

        // Convert merkle root string to bytes32
        bytes32 merkleRoot = bytes32(vm.parseBytes(merkleRootString));

        // Get deployer address
        address deployer = vm.addr(deployerPrivateKey);

        console.log("=== GT Claims Deployment ===");
        console.log("Deployer:", deployer);
        console.log("Network:", block.chainid);
        console.log("GT Contract:", gtContractAddress);
        console.log("Merkle Root:", vm.toString(merkleRoot));
        console.log("Claim Start Time:", claimStartTime);
        console.log("Claim End Time:", claimEndTime);
        console.log("Claim Duration (days):", (claimEndTime - claimStartTime) / 86400);

        // Start broadcasting transactions
        vm.startBroadcast(deployerPrivateKey);

        // Deploy the contract
        GTClaims gtClaims = new GTClaims(gtContractAddress, merkleRoot, claimStartTime, claimEndTime, deployer);

        vm.stopBroadcast();

        // Log deployment results
        console.log("\n=== Deployment Successful ===");
        console.log("GTClaims Contract:", address(gtClaims));
        console.log("Owner:", gtClaims.owner());
        console.log("GT Contract:", address(gtClaims.gtContract()));
        console.log("Max Supply:", gtClaims.MAX_CLAIMABLE_SUPPLY());
        console.log("Available Count:", gtClaims.availableCount());
        console.log("Is Claiming Active:", gtClaims.isClaimingActive());

        // Save deployment info
        string memory deploymentInfo = string.concat(
            "GTClaims Contract: ",
            vm.toString(address(gtClaims)),
            "\n",
            "GT Contract: ",
            vm.toString(gtContractAddress),
            "\n",
            "Owner: ",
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
            vm.writeFile("deployments/latest.txt", deploymentInfo);
            console.log("\nDeployment info saved to deployments/latest.txt");
        } catch {
            console.log("\nNote: Could not save deployment info to file");
            console.log("Deployment info:");
            console.log(deploymentInfo);
        }

        // Next steps instructions
        console.log("\n=== Next Steps ===");
        console.log("1. Approve GTClaims contract to transfer your NFTs:");
        string memory approveCommand = string.concat(
            "   cast send ",
            vm.toString(gtContractAddress),
            " \"setApprovalForAll(address,bool)\" ",
            vm.toString(address(gtClaims)),
            " true --private-key $PRIVATE_KEY --rpc-url $RPC_URL"
        );
        console.log(approveCommand);

        console.log("\n2. Manually transfer NFTs to the contract, then mark them as available");
        console.log("   Note: Your contract doesn't have a depositTokens function");
        console.log("   You'll need to transfer NFTs manually and update availableTokens mapping");

        console.log("\n3. Check available tokens:");
        console.log("   cast call", vm.toString(address(gtClaims)), "\"availableCount()\" --rpc-url $RPC_URL");

        console.log("\n4. After claiming period ends, withdraw unclaimed tokens:");
        console.log(
            "   cast send",
            vm.toString(address(gtClaims)),
            "\"withdrawUnclaimedTokens()\" --private-key $PRIVATE_KEY --rpc-url $RPC_URL"
        );

        // Verification command
        console.log("\n=== Verification Command ===");
        console.log("forge verify-contract \\");
        console.log("  --chain-id", vm.toString(block.chainid), "\\");
        console.log("  --compiler-version v0.8.20 \\");
        string memory constructorArgs = string.concat(
            "  --constructor-args $(cast abi-encode \"constructor(address,bytes32,uint256,uint256,address)\" ",
            vm.toString(gtContractAddress),
            " ",
            vm.toString(merkleRoot),
            " ",
            vm.toString(claimStartTime),
            " ",
            vm.toString(claimEndTime),
            " ",
            vm.toString(deployer),
            ") \\"
        );

        console.log(constructorArgs);
        console.log("  ", vm.toString(address(gtClaims)), " \\");
        console.log("  src/GTClaims.sol:GTClaims");
    }
}
