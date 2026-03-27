// ./generate-merkle-tree.js
// Node.js script to generate merkle tree and proofs for your NFT allowlist
// Supports multi-chain deployments with chainId grouping
// Reads from data/allowlist.csv file
const { MerkleTree } = require("merkletreejs");
const keccak256 = require("keccak256");
const { ethers } = require("ethers");
const fs = require("fs");
const Papa = require("papaparse");
const path = require("path");

// Read and parse CSV file
function readAllowlistFromCSV() {
  const csvPath = path.join(__dirname, "./data/allowlist.csv");
  console.log(`Reading allowlist from: ${csvPath}`);

  // Check if file exists
  if (!fs.existsSync(csvPath)) {
    console.error(`❌ Error: CSV file not found at ${csvPath}`);
    console.log("Please create data/allowlist.csv with the following format:");
    console.log("address,tokenId,chainId,principal");
    console.log("0x6969696969696969696969696969696969696969,5,1,500");
    console.log("0x1111111111111111111111111111111111111111,10,1,0.5");
    process.exit(1);
  }

  // Read CSV file
  const csvContent = fs.readFileSync(csvPath, "utf8");

  // Parse CSV
  const parseResult = Papa.parse(csvContent, {
    header: true,
    skipEmptyLines: true,
    dynamicTyping: true, // Automatically convert numbers
    transformHeader: (header) => header.trim().toLowerCase(), // Normalize headers
  });

  if (parseResult.errors.length > 0) {
    console.error("❌ CSV parsing errors:");
    parseResult.errors.forEach((error) => console.error(error));
    process.exit(1);
  }

  const allowlist = parseResult.data
    .map((row, index) => {
      // Normalize the row keys to lowercase
      const normalizedRow = {};
      Object.keys(row).forEach((key) => {
        normalizedRow[key.toLowerCase()] = row[key];
      });

      // Validate required fields
      if (
        !normalizedRow.address ||
        !normalizedRow.tokenid ||
        !normalizedRow.chainid ||
        normalizedRow.principal === undefined ||
        normalizedRow.principal === null ||
        normalizedRow.principal === ""
      ) {
        console.error(
          `❌ Row ${index + 2}: Missing required fields. Found:`,
          Object.keys(normalizedRow)
        );
        console.error("Required fields: address, tokenId, chainId, principal");
        return null;
      }

      // Validate address format
      const address = normalizedRow.address.toString().trim();
      if (!ethers.utils.isAddress(address)) {
        console.error(
          `❌ Row ${index + 2}: Invalid address format: ${address}`
        );
        return null;
      }

      // Validate tokenId
      const tokenId = parseInt(normalizedRow.tokenid || normalizedRow.tokenId);
      if (isNaN(tokenId) || tokenId <= 0 || tokenId > 127) {
        console.error(
          `❌ Row ${index + 2}: Invalid tokenId: ${
            normalizedRow.tokenid
          }. Must be 1-100`
        );
        return null;
      }

      // Validate chainId
      const chainId = parseInt(normalizedRow.chainid || normalizedRow.chainId);
      if (isNaN(chainId) || chainId <= 0) {
        console.error(
          `❌ Row ${index + 2}: Invalid chainId: ${
            normalizedRow.chainid
          }. Must be a positive integer`
        );
        return null;
      }

      // Validate principal - now supports decimal numbers
      const principal = parseFloat(normalizedRow.principal);
      if (isNaN(principal) || principal <= 0) {
        console.error(
          `❌ Row ${index + 2}: Invalid principal: ${
            normalizedRow.principal
          }. Must be a positive number (decimals allowed)`
        );
        return null;
      }

      return {
        address: ethers.utils.getAddress(address), // Normalize address checksum
        tokenId: tokenId,
        chainId: chainId,
        principal: principal, // Now stores as float
        originalRowIndex: index + 2, // Track original row for better error reporting
      };
    })
    .filter((entry) => entry !== null); // Remove invalid entries

  console.log(`✅ Successfully parsed ${allowlist.length} entries from CSV`);

  return allowlist;
}

// Validate duplicates per chain
function validateDuplicatesPerChain(allowlist) {
  // Group by chainId first
  const chainGroups = allowlist.reduce((groups, entry) => {
    if (!groups[entry.chainId]) {
      groups[entry.chainId] = [];
    }
    groups[entry.chainId].push(entry);
    return groups;
  }, {});

  let hasErrors = false;

  // Validate each chain separately
  Object.keys(chainGroups).forEach((chainId) => {
    const chainAllowlist = chainGroups[chainId];
    console.log(
      `\n🔒 Validating Chain ${chainId} (${chainAllowlist.length} entries):`
    );

    const addressToTokenId = new Map();
    const addressToRowIndex = new Map();
    const tokenIdToAddress = new Map();
    const tokenIdToRowIndex = new Map();
    const duplicateErrors = [];

    chainAllowlist.forEach((entry) => {
      const normalizedAddress = entry.address.toLowerCase();

      // Check for duplicate addresses within this chain
      if (addressToTokenId.has(normalizedAddress)) {
        const existingTokenId = addressToTokenId.get(normalizedAddress);
        const existingRowIndex = addressToRowIndex.get(normalizedAddress);
        duplicateErrors.push({
          type: "DUPLICATE_ADDRESS",
          message: `🚨 SECURITY ERROR: Address ${entry.address} appears multiple times on Chain ${chainId}!`,
          details: [
            `  - First occurrence: Row ${existingRowIndex}, claiming Token #${existingTokenId}`,
            `  - Duplicate found: Row ${entry.originalRowIndex}, claiming Token #${entry.tokenId}`,
            `  - Each address can only claim ONE token per chain!`,
          ],
        });
      } else {
        addressToTokenId.set(normalizedAddress, entry.tokenId);
        addressToRowIndex.set(normalizedAddress, entry.originalRowIndex);
      }

      // Check for duplicate tokenIds within this chain
      if (tokenIdToAddress.has(entry.tokenId)) {
        const existingAddress = tokenIdToAddress.get(entry.tokenId);
        const existingRowIndex = tokenIdToRowIndex.get(entry.tokenId);
        duplicateErrors.push({
          type: "DUPLICATE_TOKEN_ID",
          message: `🚨 SECURITY ERROR: Token ID ${entry.tokenId} is assigned to multiple addresses on Chain ${chainId}!`,
          details: [
            `  - First assignment: Row ${existingRowIndex}, address ${existingAddress}`,
            `  - Duplicate assignment: Row ${entry.originalRowIndex}, address ${entry.address}`,
            `  - Each token can only be claimed by ONE address per chain!`,
          ],
        });
      } else {
        tokenIdToAddress.set(entry.tokenId, entry.address);
        tokenIdToRowIndex.set(entry.tokenId, entry.originalRowIndex);
      }
    });

    // Report chain-specific errors
    if (duplicateErrors.length > 0) {
      hasErrors = true;
      console.error(`\n❌ ERRORS FOUND ON CHAIN ${chainId}:`);
      duplicateErrors.forEach((error, index) => {
        console.error(`Error #${index + 1}: ${error.message}`);
        error.details.forEach((detail) => console.error(detail));
        console.error("");
      });
    } else {
      console.log(
        `✅ Chain ${chainId}: ${chainAllowlist.length} unique addresses, ${
          new Set(chainAllowlist.map((e) => e.tokenId)).size
        } unique tokens`
      );
    }
  });

  if (hasErrors) {
    console.error("\n" + "=".repeat(60));
    console.error("❌ CRITICAL SECURITY ERRORS DETECTED ❌");
    console.error("=".repeat(60));
    console.error(
      "Please fix the duplicate entries above before proceeding with deployment."
    );
    console.error("=".repeat(60));
    process.exit(1);
  }

  return chainGroups;
}

// Generate merkle tree and proofs for a specific chain
function generateMerkleTreeForChain(chainId, allowlist) {
  console.log(
    `\nGenerating merkle tree for Chain ${chainId} with ${allowlist.length} addresses...`
  );

  // Create leaves from address-tokenId pairs
  const leaves = allowlist.map((entry) => {
    // This must match the contract's leaf generation: keccak256(abi.encodePacked(address, tokenId))
    const encoded = ethers.utils.solidityPack(
      ["address", "uint256"],
      [entry.address, entry.tokenId]
    );
    return keccak256(encoded);
  });

  // Create merkle tree
  const tree = new MerkleTree(leaves, keccak256, { sortPairs: true });
  const root = tree.getRoot();

  console.log(`Chain ${chainId} Merkle Root:`, "0x" + root.toString("hex"));

  // Generate proofs for each address
  const proofs = {};
  allowlist.forEach((entry, index) => {
    const leaf = leaves[index];
    const proof = tree.getHexProof(leaf);
    proofs[entry.address.toLowerCase()] = {
      tokenId: entry.tokenId,
      chainId: parseInt(chainId),
      principal: entry.principal, // Now supports decimals
      proof: proof,
    };
  });

  return {
    root: "0x" + root.toString("hex"),
    proofs: proofs,
    tree: tree,
  };
}

// Generate merkle trees for all chains
function generateMerkleTreeData(chainGroups) {
  const results = {};
  const flattenedProofs = {};

  Object.keys(chainGroups).forEach((chainId) => {
    const chainAllowlist = chainGroups[chainId];
    const chainResult = generateMerkleTreeForChain(chainId, chainAllowlist);
    results[chainId] = chainResult;

    // Flatten proofs into a single object with address as key
    Object.entries(chainResult.proofs).forEach(([address, proofData]) => {
      flattenedProofs[address] = proofData;
    });
  });

  return { chainResults: results, flattenedProofs };
}

// Verify a proof works correctly
function verifyProof(tree, address, tokenId, proof) {
  const encoded = ethers.utils.solidityPack(
    ["address", "uint256"],
    [address, tokenId]
  );
  const leaf = keccak256(encoded);
  return tree.verify(proof, leaf, tree.getRoot());
}

// Main function
async function main() {
  console.log("=== GT Claims Multi-Chain Merkle Tree Generator ===\n");

  // Read allowlist from CSV
  const allowlist = readAllowlistFromCSV();
  if (allowlist.length === 0) {
    console.error("❌ No valid entries found in CSV file");
    process.exit(1);
  }

  // Validate and group by chain
  const chainGroups = validateDuplicatesPerChain(allowlist);

  // Show summary of loaded data
  console.log("\n=== Multi-Chain Allowlist Summary ===");
  console.log(`Total entries: ${allowlist.length}`);
  console.log(`Chains found: ${Object.keys(chainGroups).join(", ")}`);

  Object.keys(chainGroups).forEach((chainId) => {
    const chainData = chainGroups[chainId];
    console.log(`\nChain ${chainId}:`);
    console.log(`  - Entries: ${chainData.length}`);
    console.log(
      `  - Token ID range: ${Math.min(
        ...chainData.map((e) => e.tokenId)
      )} - ${Math.max(...chainData.map((e) => e.tokenId))}`
    );
    console.log(
      `  - Principal range: ${Math.min(
        ...chainData.map((e) => e.principal)
      )} - ${Math.max(...chainData.map((e) => e.principal))}`
    );

    // Show first few entries as preview
    console.log(`  - First 2 entries:`);
    chainData.slice(0, 2).forEach((entry, i) => {
      console.log(
        `    ${i + 1}. ${entry.address} -> Token #${
          entry.tokenId
        } (Principal: ${entry.principal})`
      );
    });
  });

  // Generate the merkle tree data for all chains
  const { chainResults, flattenedProofs } = generateMerkleTreeData(chainGroups);

  // Verify proofs for each chain
  console.log("\n=== Verification Tests ===");
  Object.keys(chainResults).forEach((chainId) => {
    console.log(`\nChain ${chainId}:`);
    const { tree, proofs } = chainResults[chainId];
    const chainAllowlist = chainGroups[chainId];
    const testCases = chainAllowlist.slice(
      0,
      Math.min(2, chainAllowlist.length)
    );

    for (const entry of testCases) {
      const proofData = proofs[entry.address.toLowerCase()];
      const isValid = verifyProof(
        tree,
        entry.address,
        entry.tokenId,
        proofData.proof
      );
      console.log(
        `  ${entry.address} -> Token ${entry.tokenId}: ${
          isValid ? "✅ Valid" : "❌ Invalid"
        }`
      );
    }
  });

  // Create output directory
  const outputDir = "./merkle-data";
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // Save merkle roots for each chain
  const merkleRoots = {};
  Object.keys(chainResults).forEach((chainId) => {
    merkleRoots[chainId] = chainResults[chainId].root;
  });
  fs.writeFileSync(
    `${outputDir}/merkle-roots.json`,
    JSON.stringify(merkleRoots, null, 2)
  );

  // Save flattened proofs (for backend API)
  fs.writeFileSync(
    `${outputDir}/proofs.json`,
    JSON.stringify(flattenedProofs, null, 2)
  );

  // Save processed allowlist grouped by chain (for reference)
  fs.writeFileSync(
    `${outputDir}/allowlist.json`,
    JSON.stringify(chainGroups, null, 2)
  );

  // Create environment file template
  const envTemplate = `# Add these to your .env file
${Object.keys(merkleRoots)
  .map((chainId) => `MERKLE_ROOT_CHAIN_${chainId}=${merkleRoots[chainId]}`)
  .join("\n")}
GT_CONTRACT_ADDRESS=0x... # Your GT NFT contract address
`;
  fs.writeFileSync(`${outputDir}/env-template.txt`, envTemplate);

  // Create enhanced summary report
  const summaryReport = `GT Claims Multi-Chain Merkle Tree Generation Report
Generated: ${new Date().toISOString()}

Multi-Chain Summary:
Total Addresses: ${allowlist.length}
Chains: ${Object.keys(chainGroups).join(", ")}

${Object.keys(chainGroups)
  .map((chainId) => {
    const chainData = chainGroups[chainId];
    const chainRoot = chainResults[chainId].root;
    return `Chain ${chainId}:
  Merkle Root: ${chainRoot}
  Entries: ${chainData.length}
  🔒 Security Validation:
  ✅ Each address appears exactly once on this chain
  ✅ Each token ID assigned to exactly one address on this chain
  ✅ 1:1 mapping between addresses and tokens (secure distribution)
  
  Address List:
${chainData
  .map(
    (entry) =>
      `  ${entry.address} -> Token #${entry.tokenId} (Principal: ${entry.principal})`
  )
  .join("\n")}
`;
  })
  .join("\n\n")}
`;
  fs.writeFileSync(`${outputDir}/generation-report.txt`, summaryReport);

  console.log("\n=== Files Generated ===");
  console.log(
    "📁 merkle-data/merkle-roots.json - Root hashes for each chain deployment"
  );
  console.log(
    "📁 merkle-data/proofs.json - Proofs flattened by address (includes chainId field)"
  );
  console.log(
    "📁 merkle-data/allowlist.json - Processed allowlist data grouped by chain"
  );
  console.log(
    "📁 merkle-data/env-template.txt - Environment variable template"
  );
  console.log("📁 merkle-data/generation-report.txt - Enhanced summary report");

  console.log("\n=== Next Steps ===");
  console.log("1. Add the merkle roots to your .env file:");
  Object.keys(merkleRoots).forEach((chainId) => {
    console.log(`   MERKLE_ROOT_CHAIN_${chainId}=${merkleRoots[chainId]}`);
  });
  console.log(
    "2. Deploy contracts on each chain with their respective merkle roots"
  );
  console.log(
    "3. Use proofs.json in your backend API (now flattened by address)"
  );
  console.log(
    "4. Review generation-report.txt for summary and security validation"
  );

  return { chainResults, chainGroups, flattenedProofs };
}

// Create sample CSV file
function createSampleCSV() {
  const sampleData = [
    {
      address: "0x6969696969696969696969696969696969696969",
      tokenId: 5,
      chainId: 1,
      principal: 0.5, // Now supports decimals
    },
    {
      address: "0x1111111111111111111111111111111111111111",
      tokenId: 10,
      chainId: 1,
      principal: 0.1,
    },
    {
      address: "0x2222222222222222222222222222222222222222",
      tokenId: 25,
      chainId: 1,
      principal: 1.25,
    },
    {
      address: "0x3333333333333333333333333333333333333333",
      tokenId: 30,
      chainId: 42161,
      principal: 0.05,
    },
    {
      address: "0x4444444444444444444444444444444444444444",
      tokenId: 50,
      chainId: 42161,
      principal: 500, // Integers still work
    },
  ];

  const csvContent =
    "address,tokenId,chainId,principal\n" +
    sampleData
      .map(
        (row) => `${row.address},${row.tokenId},${row.chainId},${row.principal}`
      )
      .join("\n");

  const dataDir = "./data";
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  fs.writeFileSync(path.join(dataDir, "allowlist-sample.csv"), csvContent);
  console.log("📁 Created data/allowlist-sample.csv as an example");
}

// Backend API integration example
function createBackendAPI(flattenedProofs, chainResults) {
  const api = {
    // Check if address is eligible
    isEligible: (address) => {
      return flattenedProofs.hasOwnProperty(address.toLowerCase());
    },

    // Check if address is eligible on a specific chain
    isEligibleOnChain: (address, chainId) => {
      const proofData = flattenedProofs[address.toLowerCase()];
      return proofData && proofData.chainId.toString() === chainId.toString();
    },

    // Get user's claimable token and proof
    getClaimData: (address) => {
      return flattenedProofs[address.toLowerCase()] || null;
    },

    // Get user's claimable token and proof for a specific chain
    getClaimDataForChain: (address, chainId) => {
      const proofData = flattenedProofs[address.toLowerCase()];
      if (proofData && proofData.chainId.toString() === chainId.toString()) {
        return proofData;
      }
      return null;
    },

    // Get all eligible addresses
    getAllEligibleAddresses: () => {
      return Object.keys(flattenedProofs);
    },

    // Get all eligible addresses for a specific chain
    getAllEligibleAddressesForChain: (chainId) => {
      return Object.keys(flattenedProofs).filter((address) => {
        const proofData = flattenedProofs[address];
        return proofData.chainId.toString() === chainId.toString();
      });
    },

    // Get statistics for a specific chain
    getChainStats: (chainId) => {
      const chainAddresses = api.getAllEligibleAddressesForChain(chainId);
      const chainProofs = chainAddresses.map((addr) => flattenedProofs[addr]);

      return {
        totalEligible: chainAddresses.length,
        tokenIds: chainProofs.map((p) => p.tokenId).sort((a, b) => a - b),
        principals: chainProofs.map((p) => p.principal).sort((a, b) => a - b),
      };
    },

    // Get overall statistics
    getOverallStats: () => {
      const allProofs = Object.values(flattenedProofs);
      const chains = [...new Set(allProofs.map((p) => p.chainId))];

      return {
        chains: chains,
        totalEligible: allProofs.length,
        chainBreakdown: chains.reduce((breakdown, chainId) => {
          breakdown[chainId] = api.getChainStats(chainId);
          return breakdown;
        }, {}),
      };
    },
  };

  return api;
}

// Command line interface
if (require.main === module) {
  const command = process.argv[2];
  if (command === "sample") {
    console.log("Creating sample CSV file...");
    createSampleCSV();
    console.log("✅ Sample CSV created at data/allowlist-sample.csv");
    console.log(
      "Edit this file with your actual addresses, token IDs, chain IDs, and principals, then rename to allowlist.csv"
    );
  } else {
    main().catch((error) => {
      console.error("❌ Error:", error.message);
      process.exit(1);
    });
  }
}

module.exports = {
  generateMerkleTreeData,
  generateMerkleTreeForChain,
  verifyProof,
  createBackendAPI,
  readAllowlistFromCSV,
  validateDuplicatesPerChain,
};
