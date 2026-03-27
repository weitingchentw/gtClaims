// server.js - GT Claims API Server
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const fetch = require("node-fetch");
const { ethers } = require("ethers");

require("dotenv").config();

const app = express();
const PORT = process.env.PORT || 3001;
const INTERNAL_API_BASE_URL = process.env.INTERNAL_API_BASE_URL;

// Create logs directory if it doesn't exist (alongside your data/ directory)
const logsDir = path.join(__dirname, "logs");
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir);
}

// Campaign timing configuration - check locally first to save RPC calls
const CLAIM_START_TIME =
  parseInt(process.env.CLAIM_START_TIME) ||
  Math.floor(Date.now() / 1000) + 24 * 60 * 60;
const CLAIM_END_TIME =
  parseInt(process.env.CLAIM_END_TIME) ||
  Math.floor(Date.now() / 1000) + 8 * 24 * 60 * 60;

console.log(`⏰ Campaign timing (local check to save RPC calls):`);
console.log(`   Start: ${new Date(CLAIM_START_TIME * 1000).toISOString()}`);
console.log(`   End: ${new Date(CLAIM_END_TIME * 1000).toISOString()}`);

function logAddressRequest(address) {
  let date = new Date().toISOString().split("T")[0];
  const logEntry = {
    timestamp: new Date().toISOString(),
    address: address.toLowerCase(),
  };

  // Append to daily log file
  const logFile = path.join(logsDir, `addresses-${date}.jsonl`);
  fs.appendFileSync(logFile, JSON.stringify(logEntry) + "\n");
}

// Helper function to get claiming status
function getClaimingStatus() {
  const now = Math.floor(Date.now() / 1000);

  if (now < CLAIM_START_TIME) {
    return {
      active: false,
      status: "not_started",
      reason: "Claiming period has not started yet",
    };
  } else if (now > CLAIM_END_TIME) {
    return {
      active: false,
      status: "ended",
      reason: "Claiming period has ended",
    };
  } else {
    return {
      active: true,
      status: "active",
      reason: "Claiming period is active",
    };
  }
}

// Helper function to get an asset's price
async function getAssetPrice(chainId, assetAddress) {
  const priceUrl = `${INTERNAL_API_BASE_URL}/market/info/price?chainId=${chainId}&assetAddress=${assetAddress}`;

  const response = await fetch(priceUrl);

  // Handle 400 error (asset not found)
  if (response.status === 400) {
    const errorData = await response.json();
    console.error("Asset not found:", errorData.message);
    return 0;
  }

  // Handle other non-200 responses
  if (response.status !== 200) {
    console.error(`Price API returned status ${response.status}`);
    return 0;
  }

  const priceData = await response.json();

  return priceData;
}

// Helper function to get the USD value of a position by tokenId and chainId
async function getPositionValueInUSD(chainId, tokenId) {
  try {
    // Step 1: Find the collateralAmt using tokenId and chainId
    const chainData = loansData[chainId.toString()];

    if (!chainData) {
      console.log(`No loan data found for chainId ${chainId}`);
      return 0;
    }

    const loanData = chainData[tokenId.toString()];

    if (!loanData) {
      console.log(`No loan found with loanId ${tokenId} on chainId ${chainId}`);
      return 0;
    }

    const collateralAmt = loanData.collateralAmt || "0";

    if (collateralAmt === "0") {
      return 0;
    }

    // Step 2: Get price from API
    const COLLATERAL_ASSET_ADDRESS =
      addressesData[chainId.toString()]["COLLATERAL_ASSET_ADDRESS"];

    if (!INTERNAL_API_BASE_URL || !COLLATERAL_ASSET_ADDRESS) {
      console.error(
        "Missing INTERNAL_API_BASE_URL or COLLATERAL_ASSET_ADDRESS environment variables"
      );
      return 0;
    }

    const priceData = await getAssetPrice(chainId, COLLATERAL_ASSET_ADDRESS);

    // Validate price data structure
    if (
      !priceData.data ||
      !priceData.data.price ||
      priceData.data.priceDecimals === undefined
    ) {
      console.error("Invalid price data structure");
      return 0;
    }

    // Step 3: Calculate USD value
    const price = priceData.data.price;
    const priceDecimals = priceData.data.priceDecimals;
    const assetDecimals = priceData.data.assetDecimals || 18; // Default to 18 if not provided

    // Use ethers.js BigNumber for safe decimal arithmetic
    const collateralBN = ethers.BigNumber.from(collateralAmt);
    const priceBN = ethers.BigNumber.from(price);

    // Calculate: (collateralAmt * price) / (10^(assetDecimals + priceDecimals))
    const numerator = collateralBN.mul(priceBN);
    const denominator = ethers.BigNumber.from(10).pow(
      assetDecimals + priceDecimals
    );
    const usdValueBN = numerator.div(denominator);

    // Get remainder for decimal precision
    const remainder = numerator.mod(denominator);

    // Calculate decimal part (keep 6 decimal places for precision)
    const decimalPlaces = 6;
    const decimalMultiplier = ethers.BigNumber.from(10).pow(decimalPlaces);
    const decimalPart = remainder.mul(decimalMultiplier).div(denominator);

    // Combine integer and decimal parts
    const integerPart = parseFloat(usdValueBN.toString());
    const fractionalPart =
      parseFloat(decimalPart.toString()) / Math.pow(10, decimalPlaces);

    const usdValue = integerPart + fractionalPart;

    // Step 4: Return the USD value
    return Math.round(usdValue * 100) / 100; // Round to 2 decimal places for USD
  } catch (error) {
    console.error(
      `Error getting position value in USD for tokenId ${tokenId} on chainId ${chainId}:`,
      error
    );
    return 0;
  }
}

// Helper function to get the APY by tokenId
async function getPositionAPY(chainId, tokenId) {
  // Step 1: Get collateral and debt amount
  const loanData = loansData[chainId.toString()][tokenId.toString()];

  if (!loanData) {
    console.log(`No loan data found for chainId ${chainId} and ${tokenId}`);
    return 0;
  }

  // Step 2: Extract position data
  const collateralAmt = loanData.collateralAmt; // This should be ptAmt
  const debtAmt = loanData.debtAmt;
  const principalHumanReadableAmt = loanData.principal; // THIS IS IN HUMAN READABLE FORMAT

  // Convert environment variables to numbers
  const maturityDateTimestamp = parseInt(
    addressesData[chainId.toString()]["GT_MATURITY_DATE"]
  );
  const positionOpeningDateTimestamp = parseInt(process.env.GT_CREATED_AT);

  // Step 3: Get price data for assets
  const collateralPriceData = await getAssetPrice(
    chainId,
    addressesData[chainId.toString()]["COLLATERAL_ASSET_ADDRESS"]
  );
  const debtAssetPriceData = await getAssetPrice(
    chainId,
    addressesData[chainId.toString()]["DEBT_ASSET_ADDRESS"]
  );

  // Step 4: Validate price data structure
  if (
    !collateralPriceData.data ||
    !collateralPriceData.data.price ||
    collateralPriceData.data.priceDecimals === undefined
  ) {
    console.error("Invalid collateral price data structure");
    return 0;
  }

  // Extract PT underlying price info from collateral price data
  const ptUnderlyingPriceInfo = collateralPriceData.data.ptUnderlyingPriceInfo;

  if (
    !ptUnderlyingPriceInfo ||
    !ptUnderlyingPriceInfo.price ||
    ptUnderlyingPriceInfo.priceDecimals === undefined
  ) {
    console.error("Invalid PT underlying asset price data structure");
    return 0;
  }

  if (
    !debtAssetPriceData.data ||
    !debtAssetPriceData.data.price ||
    debtAssetPriceData.data.priceDecimals === undefined
  ) {
    console.error("Invalid debt asset price data structure");
    return 0;
  }

  // Step 5: Check if timestamps are available
  if (
    !maturityDateTimestamp ||
    !positionOpeningDateTimestamp ||
    isNaN(maturityDateTimestamp) ||
    isNaN(positionOpeningDateTimestamp)
  ) {
    console.error("Missing or invalid timestamp data");
    return 0;
  }

  // Step 6: Calculate values according to the formulas

  // Principal value in USD (principal is already in human readable format)
  const principalValueInUSD =
    (principalHumanReadableAmt * debtAssetPriceData.data.price) /
    10 ** debtAssetPriceData.data.priceDecimals;

  // PT Value at Maturity = ptAmt * ptUnderlyingPrice
  const ptValueAtMaturity =
    (collateralAmt * ptUnderlyingPriceInfo.price) /
    (10 ** collateralPriceData.data.assetDecimals *
      10 ** ptUnderlyingPriceInfo.priceDecimals);

  // Debt Value at Maturity = debtAmt * debtPrice
  const debtValueAtMaturity =
    (debtAmt * debtAssetPriceData.data.price) /
    (10 ** debtAssetPriceData.data.assetDecimals *
      10 ** debtAssetPriceData.data.priceDecimals);

  // Gross Value at Maturity = ptValueAtMaturity - debtValueAtMaturity
  const gtValueAtMaturity = ptValueAtMaturity - debtValueAtMaturity;

  // Net Profit = gtValueAtMaturity - principalValue
  const netProfit = gtValueAtMaturity - principalValueInUSD;

  // Calculate time difference in seconds
  const timeDifferenceSeconds =
    maturityDateTimestamp - positionOpeningDateTimestamp;
  const secondsInYear = 365 * 24 * 60 * 60;

  // Handle edge cases
  if (principalValueInUSD <= 0) {
    console.error("Principal value must be positive");
    return 0;
  }

  if (timeDifferenceSeconds <= 0) {
    console.error("Invalid time difference - maturity must be after opening");
    return 0;
  }

  // APY calculation
  const profitRatio = netProfit / principalValueInUSD;
  const timeExponent = secondsInYear / timeDifferenceSeconds;

  // If profitRatio is negative or zero, handle carefully
  if (profitRatio <= -1) {
    // Total loss case - return -100%
    return -1;
  }

  const apy = Math.pow(1 + profitRatio, timeExponent) - 1;

  return apy;
}

// Contract ABI (relevant functions only) - removed isClaimingActive since we check locally
const GT_CLAIMS_ABI = [
  {
    type: "function",
    name: "claimed",
    inputs: [{ name: "", type: "uint256", internalType: "uint256" }],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "view",
  },
  {
    type: "function",
    name: "isTokenAvailable",
    inputs: [{ name: "tokenId", type: "uint256", internalType: "uint256" }],
    outputs: [{ name: "", type: "bool", internalType: "bool" }],
    stateMutability: "view",
  },
];

// CORS configuration - only allow your domains
const allowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim())
  : [];

const corsOptions = {
  origin: allowedOrigins,
  methods: ["GET"],
  allowedHeaders: ["Content-Type", "Authorization"],
};

// Additional security middleware
app.use((req, res, next) => {
  // Log requests for monitoring
  console.log(
    `${new Date().toISOString()} - ${req.method} ${req.path} from ${
      req.get("origin") || "direct"
    }`
  );

  // Add security headers
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "1; mode=block");

  next();
});

// Middleware
app.use(cors(corsOptions));
app.use(express.json());

// Load proofs data
let proofsData = {};
try {
  const proofsPath = path.join(__dirname, "./merkle-data/proofs.json");
  proofsData = JSON.parse(fs.readFileSync(proofsPath, "utf8"));
  console.log(
    `✅ Loaded ${
      Object.keys(proofsData).length
    } proofs from merkle-data/proofs.json`
  );
} catch (error) {
  console.error("❌ Error loading proofs.json:", error.message);
  console.error("Make sure to run the merkle tree generator first!");
  process.exit(1);
}

// Load loans data
let loansData = {};
try {
  const loansPath = path.join(__dirname, "./data/loans.json");
  loansData = JSON.parse(fs.readFileSync(loansPath, "utf8"));
  console.log(`✅ Loaded loans data`);
} catch (error) {
  console.error("❌ Error loading loans.json:", error.message);
}

// Load rpc data
let chainsData = {};
try {
  const chainsPath = path.join(__dirname, "./data/chains.json");
  chainsData = JSON.parse(fs.readFileSync(chainsPath, "utf8"));
  console.log(`✅ Loaded Chains Data`);
} catch (error) {
  console.error("❌ Error loading chains.json:", error.message);
}

// Load addresses json
let addressesData = {};
try {
  const addressesPath = path.join(__dirname, "./data/addresses.json");
  addressesData = JSON.parse(fs.readFileSync(addressesPath, "utf8"));
  console.log(`✅ Loaded addresses data`);
} catch (error) {
  console.error("❌ Error loading addresses.json:", error.message);
}

// Helper function to normalize address
function normalizeAddress(address) {
  try {
    return ethers.utils.getAddress(address).toLowerCase();
  } catch (error) {
    return null;
  }
}

// Health check endpoint
app.get("/health", (req, res) => {
  return res.status(200).send("OK");
});

// Check if address can still claim (eligibility + timing + on-chain status)
app.get("/api/isClaimable/:address", async (req, res) => {
  const { address } = req.params;

  // Validate address format
  const normalizedAddress = normalizeAddress(address);
  if (!normalizedAddress) {
    return res.status(400).json({
      success: false,
      error: "Invalid address format",
      data: null,
    });
  }
  logAddressRequest(address);

  // Check if address is in allowlist
  const proofData = proofsData[normalizedAddress];
  const eligibleChainId = proofData?.chainId || 0;
  const chainInfo = chainsData[eligibleChainId.toString()];
  const addressesDataByEligibleChainId =
    addressesData[eligibleChainId.toString()];

  // Build consistent response structure
  const baseResponse = {
    success: true,
    data: {
      address: address,
      eligible: !!proofData,
      tokenId: proofData?.tokenId || null,
      proof: proofData?.proof || null,
      positionValueInUSD: 0,
      apy: 0,
      canClaim: false,
      status: "",
      reason: "",
      // Metadata
      metadata: {
        claimingPeriodActive: false,
        tokenAvailable: false,
        alreadyClaimed: false,
      },
      // Chain info
      eligibleChainName: chainInfo?.name || "",
      eligibleChainId: eligibleChainId,
      explorerUrl: chainInfo?.explorer || "",
      // Asset info
      collateralAssetName:
        addressesDataByEligibleChainId?.COLLATERAL_ASSET_NAME || "Unknown",
      // Contract addresses
      gtClaimsAddress: addressesDataByEligibleChainId?.GT_CLAIMS_ADDRESS || "",
      gtAddress: addressesDataByEligibleChainId?.GT_ADDRESS || "",
    },
  };

  // Not eligible case
  if (!proofData) {
    baseResponse.data.status = "not_eligible";
    baseResponse.data.reason = "Address not in allowlist";
    return res.json(baseResponse);
  }

  // Setup ethers provider and gtClaims contract
  let gtClaimsAddress = addressesDataByEligibleChainId["GT_CLAIMS_ADDRESS"];

  let provider, gtClaimsContract;
  try {
    provider = new ethers.providers.JsonRpcProvider(chainInfo["rpc"]);
    gtClaimsContract = new ethers.Contract(
      gtClaimsAddress,
      GT_CLAIMS_ABI,
      provider
    );
  } catch (error) {
    console.error("❌ Error setting up contract connection:", error.message);
  }

  const positionValueUSD = await getPositionValueInUSD(
    eligibleChainId,
    proofData.tokenId
  );
  baseResponse.data.positionValueInUSD = positionValueUSD;

  // const positionAPY = await getPositionAPY(eligibleChainId, proofData.tokenId);
  // baseResponse.data.apy = positionAPY;

  // Check timing first - save RPC calls
  const claimingStatus = getClaimingStatus();
  baseResponse.data.metadata.claimingPeriodActive = claimingStatus.active;

  if (!claimingStatus.active) {
    baseResponse.data.status = claimingStatus.status; // "not_started" or "ended"
    baseResponse.data.reason = claimingStatus.reason;
    return res.json(baseResponse);
  }

  // No contract connection
  if (!gtClaimsContract) {
    baseResponse.data.status = "unknown";
    baseResponse.data.reason = "Cannot verify on-chain status";
    return res.json(baseResponse);
  }

  try {
    // Only make RPC calls if timing is active
    const [isTokenAvailable, isClaimed] = await Promise.all([
      gtClaimsContract.isTokenAvailable(proofData.tokenId),
      gtClaimsContract.claimed(proofData.tokenId),
    ]);

    // Update metadata
    baseResponse.data.metadata.tokenAvailable = isTokenAvailable;
    baseResponse.data.metadata.alreadyClaimed = isClaimed;

    // Determine final status
    if (isClaimed) {
      baseResponse.data.status = "already_claimed";
      baseResponse.data.reason = "Token already claimed";
    } else if (!isTokenAvailable) {
      baseResponse.data.status = "token_unavailable";
      baseResponse.data.reason = "Token not available in gtClaims contract";
    } else {
      baseResponse.data.status = "ready";
      baseResponse.data.reason = "Ready to claim";
      baseResponse.data.canClaim = true;
    }

    return res.json(baseResponse);
  } catch (error) {
    console.error("Error checking on-chain status:", error);
    return res.status(500).json({
      success: false,
      error: "Failed to check on-chain status",
      data: null,
    });
  }
});

// List all available log dates
app.get("/api/logs", (req, res) => {
  try {
    const files = fs.readdirSync(logsDir);
    const logFiles = files
      .filter(
        (file) => file.startsWith("addresses-") && file.endsWith(".jsonl")
      )
      .map((file) => {
        const date = file.replace("addresses-", "").replace(".jsonl", "");
        const filePath = path.join(logsDir, file);
        const stats = fs.statSync(filePath);

        // Count lines in file
        const data = fs.readFileSync(filePath, "utf8");
        const lineCount = data.trim() ? data.trim().split("\n").length : 0;

        return {
          date,
          filename: file,
          size: stats.size,
          totalRequests: lineCount,
          lastModified: stats.mtime,
        };
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date)); // Most recent first

    res.json({
      success: true,
      availableDates: logFiles,
    });
  } catch (error) {
    console.error("Error reading logs directory:", error);
    res.status(500).json({
      success: false,
      error: "Failed to read logs directory",
    });
  }
});

// View logs for a specific date with optional filtering
app.get("/api/logs/:date", (req, res) => {
  const { date } = req.params;
  const { limit = 100, address, from, to } = req.query;

  // Validate date format
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return res.status(400).json({
      success: false,
      error: "Invalid date format. Use YYYY-MM-DD",
    });
  }

  const logFile = path.join(logsDir, `addresses-${date}.jsonl`);

  if (!fs.existsSync(logFile)) {
    return res.json({
      success: false,
      error: `No logs found for ${date}`,
      date,
    });
  }

  try {
    const data = fs.readFileSync(logFile, "utf8");
    if (!data.trim()) {
      return res.json({
        success: true,
        date,
        totalRequests: 0,
        entries: [],
        summary: {},
      });
    }

    let entries = data
      .trim()
      .split("\n")
      .map((line) => {
        try {
          return JSON.parse(line);
        } catch (e) {
          console.error("Error parsing log line:", line);
          return null;
        }
      })
      .filter(Boolean);

    // Filter by address if specified
    if (address) {
      const normalizedAddress = address.toLowerCase();
      entries = entries.filter((entry) =>
        entry.address.toLowerCase().includes(normalizedAddress)
      );
    }

    // Filter by time range if specified
    if (from || to) {
      entries = entries.filter((entry) => {
        const entryTime = new Date(entry.timestamp);
        if (from && entryTime < new Date(from)) return false;
        if (to && entryTime > new Date(to)) return false;
        return true;
      });
    }

    // Generate summary statistics
    const uniqueAddresses = new Set(entries.map((e) => e.address));
    const hourlyStats = {};
    const addressCounts = {};

    entries.forEach((entry) => {
      // Hour stats
      const hour = new Date(entry.timestamp).getHours();
      hourlyStats[hour] = (hourlyStats[hour] || 0) + 1;

      // Address counts
      addressCounts[entry.address] = (addressCounts[entry.address] || 0) + 1;
    });

    const topAddresses = Object.entries(addressCounts)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([address, count]) => ({ address, count }));

    // Apply limit and get recent entries
    const limitNum = parseInt(limit);
    const limitedEntries = entries.slice(-limitNum);

    res.json({
      success: true,
      date,
      totalRequests: entries.length,
      uniqueAddresses: uniqueAddresses.size,
      entries: limitedEntries,
      summary: {
        hourlyDistribution: hourlyStats,
        topAddresses,
        timeRange:
          entries.length > 0
            ? {
                earliest: entries[0]?.timestamp,
                latest: entries[entries.length - 1]?.timestamp,
              }
            : null,
      },
      pagination: {
        showing: limitedEntries.length,
        total: entries.length,
        limit: limitNum,
      },
    });
  } catch (error) {
    console.error("Error reading log file:", error);
    res.status(500).json({
      success: false,
      error: "Failed to read log file",
    });
  }
});

// Error handling middleware
app.use((error, req, res, next) => {
  console.error("Server error:", error);
  res.status(500).json({
    success: false,
    error: "Internal server error",
    data: null,
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 GT Claims API server running on port ${PORT}`);
  console.log(
    `📊 Serving proofs for ${Object.keys(proofsData).length} eligible addresses`
  );
  console.log("\n📡 Available endpoints:");
  console.log(`   GET http://localhost:${PORT}/health`);
  console.log(`   GET http://localhost:${PORT}/api/isClaimable/:address`);
  console.log(`   GET http://localhost:${PORT}/api/logs`);
  console.log(`   GET http://localhost:${PORT}/api/logs/:date`);
});

module.exports = app;
