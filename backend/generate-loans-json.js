const fs = require("fs").promises;
const path = require("path");
require("dotenv").config();

// Function to get supported chain IDs from .env
function getSupportedChainIds() {
  const supportedChains = process.env.ACTIVE_CHAIN_IDS;
  if (!supportedChains) {
    throw new Error("ACTIVE_CHAIN_IDS not found in .env file");
  }

  return supportedChains.split(",").map((id) => id.trim());
}

// Function to read proofs.json and create a tokenId to principal mapping
async function loadProofsData() {
  try {
    const proofsPath = path.join("./merkle-data", "proofs.json");
    const proofsData = await fs.readFile(proofsPath, "utf8");
    const proofs = JSON.parse(proofsData);

    // Create a mapping: chainId -> tokenId -> principal
    // Note: proofs.json now has addresses as first-level keys with chainId inside each address object
    const tokenIdToPrincipal = {};

    for (const [address, proofData] of Object.entries(proofs)) {
      const chainId = proofData.chainId.toString();
      const tokenId = proofData.tokenId.toString();
      const principal = proofData.principal;

      // Initialize chainId object if it doesn't exist
      if (!tokenIdToPrincipal[chainId]) {
        tokenIdToPrincipal[chainId] = {};
      }

      // Map tokenId to principal for this chainId
      tokenIdToPrincipal[chainId][tokenId] = principal;

      console.log(
        `Mapped chainId ${chainId}, tokenId ${tokenId} -> principal ${principal}`
      );
    }

    console.log("Successfully loaded proofs data for principal matching");
    console.log(
      "Token ID to Principal mapping:",
      JSON.stringify(tokenIdToPrincipal, null, 2)
    );
    return tokenIdToPrincipal;
  } catch (error) {
    console.error("Error loading proofs.json:", error.message);
    console.log("Continuing without principal matching...");
    return {};
  }
}

// Function to add principal data to loans
function addPrincipalToLoans(loansData, tokenIdToPrincipal) {
  const updatedLoansData = { ...loansData };

  for (const [chainId, chainLoans] of Object.entries(updatedLoansData)) {
    if (tokenIdToPrincipal[chainId]) {
      for (const [tokenId, loanData] of Object.entries(chainLoans)) {
        const principal = tokenIdToPrincipal[chainId][tokenId];
        if (principal !== undefined) {
          updatedLoansData[chainId][tokenId] = {
            ...loanData,
            principal: principal,
          };
          console.log(
            `Added principal ${principal} to chainId ${chainId}, tokenId ${tokenId}`
          );
        } else {
          console.log(
            `No principal found for chainId ${chainId}, tokenId ${tokenId}`
          );
        }
      }
    } else {
      console.log(`No proofs data found for chainId ${chainId}`);
    }
  }

  return updatedLoansData;
}

async function processLoanData() {
  try {
    // Step 0: Get supported chain IDs from .env
    const supportedChainIds = getSupportedChainIds();
    console.log("Supported chain IDs:", supportedChainIds);

    // Step 1: Read addresses.json file
    const addressesPath = path.join("./data", "addresses.json");
    const addressesData = await fs.readFile(addressesPath, "utf8");
    const addresses = JSON.parse(addressesData);

    // Step 1.5: Load proofs data for principal matching
    const tokenIdToPrincipal = await loadProofsData();

    const loansData = {};

    // Step 2: Loop through each supported chainId only
    for (const chainId of supportedChainIds) {
      console.log(`Processing chainId: ${chainId}`);

      // Check if chainId exists in addresses
      if (!addresses[chainId]) {
        console.log(
          `Skipping chainId ${chainId} - not found in addresses.json`
        );
        continue;
      }

      const addressInfo = addresses[chainId];

      // Skip if GT_CLAIMS_ADDRESS is empty
      if (!addressInfo.GT_CLAIMS_ADDRESS) {
        console.log(`Skipping chainId ${chainId} - no GT_CLAIMS_ADDRESS`);
        continue;
      }

      try {
        // Step 3: Make API call
        const apiUrl = `${process.env.INTERNAL_API_BASE_URL}/dashboard/position/summary?includeXt=false&includeUnderlying=false&includeCollateral=false&includeSt=true&chainId=${chainId}&userAddress=${addressInfo.GT_CLAIMS_ADDRESS}&includeInactive=false`;

        console.log(`Fetching data for chainId ${chainId}...`);
        const response = await fetch(apiUrl);

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const apiData = await response.json();

        // Step 4: Find non-empty gtInfo and store them
        const chainLoans = {};

        if (apiData.data && Array.isArray(apiData.data)) {
          for (const market of apiData.data) {
            if (
              market.position &&
              market.position.gtInfo &&
              Array.isArray(market.position.gtInfo)
            ) {
              // Check if gtInfo is not empty
              if (market.position.gtInfo.length > 0) {
                for (const loan of market.position.gtInfo) {
                  if (loan.loanId && loan.collateralAmt && loan.debtAmt) {
                    chainLoans[loan.loanId] = {
                      collateralAmt: loan.collateralAmt,
                      debtAmt: loan.debtAmt,
                    };
                  }
                }
              }
            }
          }
        }

        // Only add chainId to loansData if we found loans
        if (Object.keys(chainLoans).length > 0) {
          loansData[chainId] = chainLoans;
          console.log(
            `Found ${
              Object.keys(chainLoans).length
            } loans for chainId ${chainId}`
          );
        } else {
          console.log(`No loans found for chainId ${chainId}`);
        }
      } catch (error) {
        console.error(`Error processing chainId ${chainId}:`, error.message);
        // Continue with next chainId instead of breaking
        continue;
      }
    }

    // Step 5: Add principal data to loans
    const loansDataWithPrincipal = addPrincipalToLoans(
      loansData,
      tokenIdToPrincipal
    );

    // Step 6: Write loans.json file
    const loansPath = path.join("./data", "loans.json");
    await fs.writeFile(
      loansPath,
      JSON.stringify(loansDataWithPrincipal, null, 2)
    );

    console.log("Successfully created loans.json with principal data");
    console.log(
      "Final loans data:",
      JSON.stringify(loansDataWithPrincipal, null, 2)
    );

    return loansDataWithPrincipal;
  } catch (error) {
    console.error("Error in processLoanData:", error);
    throw error;
  }
}

// Alternative version using axios (if you prefer axios over fetch)
async function processLoanDataWithAxios() {
  const axios = require("axios");

  try {
    // Step 0: Get supported chain IDs from .env
    const supportedChainIds = getSupportedChainIds();
    console.log("Supported chain IDs:", supportedChainIds);

    // Step 1: Read addresses.json file
    const addressesPath = path.join("./data", "addresses.json");
    const addressesData = await fs.readFile(addressesPath, "utf8");
    const addresses = JSON.parse(addressesData);

    // Step 1.5: Load proofs data for principal matching
    const tokenIdToPrincipal = await loadProofsData();

    const loansData = {};

    // Step 2: Loop through each supported chainId only
    for (const chainId of supportedChainIds) {
      console.log(`Processing chainId: ${chainId}`);

      // Check if chainId exists in addresses
      if (!addresses[chainId]) {
        console.log(
          `Skipping chainId ${chainId} - not found in addresses.json`
        );
        continue;
      }

      const addressInfo = addresses[chainId];

      // Skip if GT_CLAIMS_ADDRESS is empty
      if (!addressInfo.GT_CLAIMS_ADDRESS) {
        console.log(`Skipping chainId ${chainId} - no GT_CLAIMS_ADDRESS`);
        continue;
      }

      try {
        // Step 3: Make API call
        const apiUrl = `https://termmax-api.staging.ts.finance/dashboard/position/summary?includeXt=false&includeUnderlying=false&includeCollateral=false&includeSt=true&chainId=${chainId}&userAddress=${addressInfo.GT_CLAIMS_ADDRESS}&includeInactive=false`;

        console.log(`Fetching data for chainId ${chainId}...`);
        const response = await axios.get(apiUrl);
        const apiData = response.data;

        // Step 4: Find non-empty gtInfo and store them
        const chainLoans = {};

        if (apiData.data && Array.isArray(apiData.data)) {
          for (const market of apiData.data) {
            if (
              market.position &&
              market.position.gtInfo &&
              Array.isArray(market.position.gtInfo)
            ) {
              // Check if gtInfo is not empty
              if (market.position.gtInfo.length > 0) {
                for (const loan of market.position.gtInfo) {
                  if (loan.loanId && loan.collateralAmt && loan.debtAmt) {
                    chainLoans[loan.loanId] = {
                      collateralAmt: loan.collateralAmt,
                      debtAmt: loan.debtAmt,
                    };
                  }
                }
              }
            }
          }
        }

        // Only add chainId to loansData if we found loans
        if (Object.keys(chainLoans).length > 0) {
          loansData[chainId] = chainLoans;
          console.log(
            `Found ${
              Object.keys(chainLoans).length
            } loans for chainId ${chainId}`
          );
        } else {
          console.log(`No loans found for chainId ${chainId}`);
        }
      } catch (error) {
        console.error(`Error processing chainId ${chainId}:`, error.message);
        // Continue with next chainId instead of breaking
        continue;
      }
    }

    // Step 5: Add principal data to loans
    const loansDataWithPrincipal = addPrincipalToLoans(
      loansData,
      tokenIdToPrincipal
    );

    // Step 6: Write loans.json file
    const loansPath = path.join("./data", "loans.json");
    await fs.writeFile(
      loansPath,
      JSON.stringify(loansDataWithPrincipal, null, 2)
    );

    console.log("Successfully created loans.json with principal data");
    console.log(
      "Final loans data:",
      JSON.stringify(loansDataWithPrincipal, null, 2)
    );

    return loansDataWithPrincipal;
  } catch (error) {
    console.error("Error in processLoanDataWithAxios:", error);
    throw error;
  }
}

// Function to ensure data directory exists
async function ensureDataDirectory() {
  try {
    await fs.access("./data");
  } catch (error) {
    if (error.code === "ENOENT") {
      await fs.mkdir("./data", { recursive: true });
      console.log("Created ./data directory");
    } else {
      throw error;
    }
  }
}

// Function to update existing loans.json with principal data (utility function)
async function updateExistingLoansWithPrincipal() {
  try {
    console.log("Updating existing loans.json with principal data...");

    // Read existing loans.json
    const loansPath = path.join("./data", "loans.json");
    let existingLoans = {};

    try {
      const loansData = await fs.readFile(loansPath, "utf8");
      existingLoans = JSON.parse(loansData);
      console.log("Loaded existing loans.json");
    } catch (error) {
      console.log("No existing loans.json found, will create new one");
    }

    // Load proofs data
    const tokenIdToPrincipal = await loadProofsData();

    // Add principal data
    const updatedLoans = addPrincipalToLoans(existingLoans, tokenIdToPrincipal);

    // Write updated file
    await fs.writeFile(loansPath, JSON.stringify(updatedLoans, null, 2));

    console.log("Successfully updated loans.json with principal data");
    console.log("Updated loans data:", JSON.stringify(updatedLoans, null, 2));

    return updatedLoans;
  } catch (error) {
    console.error("Error updating existing loans with principal:", error);
    throw error;
  }
}

// Main execution function
async function main() {
  try {
    await ensureDataDirectory();
    await processLoanData();
  } catch (error) {
    console.error("Main execution error:", error);
    process.exit(1);
  }
}

// Export functions for use in other modules
module.exports = {
  processLoanData,
  processLoanDataWithAxios,
  ensureDataDirectory,
  getSupportedChainIds,
  loadProofsData,
  addPrincipalToLoans,
  updateExistingLoansWithPrincipal,
  main,
};

// Run if this file is executed directly
if (require.main === module) {
  // Check if user wants to update existing loans only
  const args = process.argv.slice(2);
  if (args.includes("--update-principal")) {
    updateExistingLoansWithPrincipal().catch((error) => {
      console.error("Error updating principal:", error);
      process.exit(1);
    });
  } else {
    main();
  }
}
