"use client";

import { useState, useEffect, useCallback } from "react";
import { Zap, Lock, Loader2, Fuel } from "lucide-react";
import {
  useAccount,
  useDisconnect,
  useChainId,
  useWriteContract,
  useWaitForTransactionReceipt,
} from "wagmi";
import { ClaimData, ClaimApiResponse } from "./types";
import { gtClaimsABI } from "./constants/abis/gtClaimsABI";

export default function App() {
  const [openFAQ, setOpenFAQ] = useState<number | null>(null);

  const toggleFAQ = (faqNumber: number) => {
    setOpenFAQ(openFAQ === faqNumber ? null : faqNumber);
  };

  const [timeLeft, setTimeLeft] = useState({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });

  // Wagmi hooks
  const { address, isConnected, chain } = useAccount();
  const chainId = useChainId();

  // API states
  const [isLoadingClaim, setIsLoadingClaim] = useState(false);
  const [isLoadingValue, setIsLoadingValue] = useState(false);
  const [claimData, setClaimData] = useState<ClaimData | null>(null);
  const [transactionTimeoutId, setTransactionTimeoutId] =
    useState<NodeJS.Timeout | null>(null);

  // chainId state
  const [realWalletChainId, setRealWalletChainId] = useState<number | null>(
    null
  );

  const [positionValue, setPositionValue] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");

  // Get claim end time from environment variable
  const claimEndTime = process.env.NEXT_PUBLIC_CLAIM_END_TIME;
  const claimStartTime = process.env.NEXT_PUBLIC_CLAIM_START_TIME;

  // Calculate time remaining
  const calculateTimeLeft = () => {
    if (!claimEndTime) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0 };
    }

    const now = new Date().getTime();
    // Convert Unix timestamp (seconds) to milliseconds
    const endTimeMs = parseInt(claimEndTime) * 1000;
    const difference = endTimeMs - now;

    if (difference > 0) {
      const days = Math.floor(difference / (1000 * 60 * 60 * 24));
      const hours = Math.floor(
        (difference % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)
      );
      const minutes = Math.floor((difference % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((difference % (1000 * 60)) / 1000);

      return { days, hours, minutes, seconds };
    }

    return { days: 0, hours: 0, minutes: 0, seconds: 0 };
  };

  // Format the expiration time for display
  const formatExpirationTime = () => {
    if (!claimEndTime) {
      return "Not specified";
    }

    try {
      // Convert Unix timestamp (seconds) to milliseconds
      const endTimeMs = parseInt(claimEndTime) * 1000;
      const date = new Date(endTimeMs);
      return date.toLocaleString("en-US", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        timeZone: "UTC",
        timeZoneName: "short",
      });
    } catch (error) {
      console.error("Error formatting expiration time:", error);
      return "Invalid date format";
    }
  };

  // Check if claim period is active
  const isClaimPeriodActive = () => {
    if (!claimStartTime || !claimEndTime) {
      return false;
    }

    const now = new Date().getTime();
    // Convert Unix timestamps (seconds) to milliseconds
    const startTime = parseInt(claimStartTime) * 1000;
    const endTime = parseInt(claimEndTime) * 1000;

    return now >= startTime && now <= endTime;
  };

  // Check if claim period has ended
  const isClaimPeriodEnded = () => {
    if (!claimEndTime) {
      return false;
    }

    const now = new Date().getTime();
    // Convert Unix timestamp (seconds) to milliseconds
    const endTime = parseInt(claimEndTime) * 1000;

    return now > endTime;
  };

  // Helper function to determine button state based on the sequence
  const getButtonState = () => {
    // Handle API failure case
    if (errorMessage === "Failed to connect to server" && !isLoadingClaim) {
      return {
        enabled: false,
        text: "Server Error",
        action: () => {},
        className: "bg-gray-600 cursor-not-allowed text-gray-400",
        showOutboundIcon: false,
      };
    }

    // 1. Check if address is eligible
    if (claimData?.eligible === false) {
      return {
        enabled: true,
        text: "Explore TermMax Instead",
        action: () =>
          window.open("https://app.termmax.ts.finance/leverage", "_blank"),
        className:
          "bg-gradient-to-r from-[#26C3EF] to-[#3086F6] hover:from-[#26C3EF]/80 hover:to-[#3086F6]/80 text-white shadow-lg hover:shadow-termmax-glow hover:scale-[1.02]",
        showOutboundIcon: true,
      };
    }

    // 2. If eligible but can't claim
    if (claimData?.canClaim === false) {
      // 2a. If not started
      if (claimData?.status === "not_started") {
        return {
          enabled: false,
          text: "Claim Not Live Yet",
          action: () => {},
          className: "bg-gray-600 cursor-not-allowed text-gray-400",
          showOutboundIcon: false,
        };
      }

      // 2b. If ended
      if (claimData?.status === "ended") {
        return {
          enabled: true,
          text: "Explore TermMax Instead",
          action: () =>
            window.open("https://app.termmax.ts.finance/leverage", "_blank"),
          className:
            "bg-gradient-to-r from-[#26C3EF] to-[#3086F6] hover:from-[#26C3EF]/80 hover:to-[#3086F6]/80 text-white shadow-lg hover:shadow-termmax-glow hover:scale-[1.02]",
          showOutboundIcon: true,
        };
      }

      // 2c. If already claimed
      if (claimData?.metadata?.alreadyClaimed === true) {
        return {
          enabled: true,
          text: "See your GT on TermMax",
          action: () =>
            window.open(
              "https://app.termmax.ts.finance/dashboard/positions?type=gt",
              "_blank"
            ),
          className:
            "bg-gradient-to-r from-[#26C3EF] to-[#3086F6] hover:from-[#26C3EF]/80 hover:to-[#3086F6]/80 text-white shadow-lg hover:shadow-termmax-glow hover:scale-[1.02]",
          showOutboundIcon: true,
        };
      }
    }

    // 3. If can claim
    if (claimData?.canClaim === true) {
      // 3a. Check if user is on the wrong network
      if (realWalletChainId !== claimData?.eligibleChainId) {
        return {
          enabled: false,
          text: "Wrong Network",
          action: () => {},
          className: "bg-orange-600/80 cursor-not-allowed text-white",
          showOutboundIcon: false,
        };
      }

      // 3b. User is on correct network and can claim
      return {
        enabled: true,
        text: "Claim your GT",
        action: handleClaim,
        className:
          "bg-gradient-to-r from-[#26C3EF] to-[#EBFF00] hover:from-[#26C3EF]/80 hover:to-[#EBFF00]/80 text-black shadow-termmax-glow hover:shadow-termmax-strong hover:scale-[1.02]",
        showOutboundIcon: false,
      };
    }

    // Default fallback
    return {
      enabled: false,
      text: "Loading...",
      action: () => {},
      className: "bg-gray-600 cursor-not-allowed text-gray-400",
      showOutboundIcon: false,
    };
  };

  // Fetch claim data from API
  const fetchClaimData = useCallback(
    async (walletAddress: string): Promise<void> => {
      setIsLoadingClaim(true);
      setIsLoadingValue(true);
      setErrorMessage("");

      try {
        const response = await fetch(
          `${process.env.NEXT_PUBLIC_BACKEND_API_BASE_URL}/isClaimable/${walletAddress}`
        );
        const result: ClaimApiResponse = await response.json();

        if (result.success) {
          setClaimData(result.data);
          setPositionValue(result.data.positionValueInUSD || 0);

          if (!result.data.canClaim && result.data.reason) {
            setErrorMessage(result.data.reason);
          }
        } else {
          setErrorMessage(result.error || "Failed to fetch claim data");
        }
      } catch (error) {
        console.error("Error fetching claim data:", error);
        setErrorMessage("Failed to connect to server");
      } finally {
        setIsLoadingClaim(false);
        setIsLoadingValue(false);
      }
    },
    []
  ); // Empty dependency array since it doesn't depend on any props or state

  useEffect(() => {
    // Initialize countdown
    setTimeLeft(calculateTimeLeft());

    // Set up timer
    const timer = setInterval(() => {
      setTimeLeft(calculateTimeLeft());
    }, 1000);

    return () => clearInterval(timer);
  }, [claimEndTime]);

  // Fetch claim data when address changes
  useEffect(() => {
    if (address && isConnected) {
      fetchClaimData(address);
    } else {
      // Reset state when disconnected
      setClaimData(null);
      setPositionValue(0);
      setErrorMessage("");
    }
  }, [address, isConnected, fetchClaimData]);

  // Improved network change listener
  useEffect(() => {
    const getRealChainId = async () => {
      if (window.ethereum && isConnected) {
        try {
          const hexChainId = await window.ethereum.request({
            method: "eth_chainId",
          });
          const decimalChainId = parseInt(hexChainId, 16);
          console.log("🔄 Real chain ID updated:", decimalChainId);
          setRealWalletChainId(decimalChainId);
        } catch (error) {
          console.error("Failed to get real chain ID:", error);
          setRealWalletChainId(null);
        }
      } else {
        setRealWalletChainId(null);
      }
    };

    // Get initial chain ID
    getRealChainId();

    // Network change handler
    const handleChainChanged = (newChainId: string) => {
      const decimalChainId = parseInt(newChainId, 16);
      console.log("🚀 Network changed to:", decimalChainId);
      setRealWalletChainId(decimalChainId);
    };

    // Account change handler (in case user switches accounts)
    const handleAccountsChanged = (accounts: string[]) => {
      console.log("👤 Accounts changed:", accounts);
      if (accounts.length === 0) {
        // User disconnected
        setRealWalletChainId(null);
      } else {
        // User switched accounts, refresh chain ID
        getRealChainId();
      }
    };

    // Add event listeners
    if (window.ethereum) {
      window.ethereum.on("chainChanged", handleChainChanged);
      window.ethereum.on("accountsChanged", handleAccountsChanged);
    }

    // Cleanup function
    return () => {
      if (window.ethereum && window.ethereum.removeListener) {
        window.ethereum.removeListener("chainChanged", handleChainChanged);
        window.ethereum.removeListener(
          "accountsChanged",
          handleAccountsChanged
        );
      }
    };
  }, [isConnected]);

  // Alternative: You can also use a more modern approach with removeAllListeners
  useEffect(() => {
    const getRealChainId = async () => {
      if (window.ethereum && isConnected) {
        try {
          const hexChainId = await window.ethereum.request({
            method: "eth_chainId",
          });
          const decimalChainId = parseInt(hexChainId, 16);
          console.log("🔄 Real chain ID updated:", decimalChainId);
          setRealWalletChainId(decimalChainId);
        } catch (error) {
          console.error("Failed to get real chain ID:", error);
          setRealWalletChainId(null);
        }
      } else {
        setRealWalletChainId(null);
      }
    };

    // Get initial chain ID
    getRealChainId();

    // Network change handler
    const handleChainChanged = (newChainId: string) => {
      const decimalChainId = parseInt(newChainId, 16);
      console.log("🚀 Network changed to:", decimalChainId);
      setRealWalletChainId(decimalChainId);

      // Optionally refresh claim data when network changes
      if (address && isConnected) {
        fetchClaimData(address);
      }
    };

    // Add event listener
    if (window.ethereum) {
      window.ethereum.on("chainChanged", handleChainChanged);
    }

    // Cleanup
    return () => {
      if (window.ethereum?.removeAllListeners) {
        window.ethereum.removeAllListeners("chainChanged");
      }
    };
  }, [isConnected, address, fetchClaimData]);

  // Wagmi contract write hooks
  const {
    writeContract,
    isPending: isWritePending,
    data: writeData,
    error: writeError,
  } = useWriteContract();

  // Transaction receipt hook
  const {
    isLoading: isConfirming,
    isSuccess: isConfirmed,
    error: confirmError,
  } = useWaitForTransactionReceipt({
    hash: writeData,
  });

  // Reset transaction state after timeout
  const resetTransactionState = () => {
    setIsLoadingClaim(false);
    setErrorMessage(
      "Transaction is taking longer than expected. Please check your wallet for status."
    );
  };

  // Handle claim action
  const handleClaim = async () => {
    if (!claimData?.canClaim || !isClaimPeriodActive()) {
      return;
    }

    try {
      // Clear any existing timeout
      if (transactionTimeoutId) {
        clearTimeout(transactionTimeoutId);
        setTransactionTimeoutId(null);
      }

      setIsLoadingClaim(true);
      setErrorMessage("");

      console.log("Claiming token ID:", claimData.tokenId);
      console.log("With proof:", claimData.proof);

      // Set a timeout to reset the state after 1 minute
      const timeoutId = setTimeout(() => {
        resetTransactionState();
      }, 60000); // 1 minute in milliseconds

      setTransactionTimeoutId(timeoutId);

      // Use dynamic contract address from API response with fallback
      const contractAddress =
        claimData.gtClaimsAddress ||
        process.env.NEXT_PUBLIC_FALLBACK_GT_CLAIMS_ADDRESS;

      if (!contractAddress) {
        throw new Error(
          "No GT Claims contract address available. Please contact support."
        );
      }

      console.log("Using contract address:", contractAddress);

      // Call the contract's claim function
      writeContract({
        address: contractAddress as `0x${string}`,
        abi: gtClaimsABI,
        functionName: "claim",
        args: [claimData.tokenId, claimData.proof],
      });
    } catch (error: any) {
      console.error("Error claiming GT:", error);
      setErrorMessage(error.message || "Failed to claim GT. Please try again.");
      setIsLoadingClaim(false);

      // Clear the timeout if there's an error
      if (transactionTimeoutId) {
        clearTimeout(transactionTimeoutId);
        setTransactionTimeoutId(null);
      }
    }
  };

  // Update the transaction state useEffect to include fetchClaimData in dependencies
  useEffect(() => {
    const handleTransactionState = async () => {
      // Handle write errors
      if (writeError) {
        console.error("Transaction error:", writeError);
        setErrorMessage(
          writeError.message || "Transaction failed. Please try again."
        );
        setIsLoadingClaim(false);

        // Clear the timeout if there's an error
        if (transactionTimeoutId) {
          clearTimeout(transactionTimeoutId);
          setTransactionTimeoutId(null);
        }
      }

      // Handle confirmation errors
      if (confirmError) {
        console.error("Confirmation error:", confirmError);
        setErrorMessage(
          confirmError.message ||
            "Transaction failed to confirm. Please try again."
        );
        setIsLoadingClaim(false);

        // Clear the timeout if there's an error
        if (transactionTimeoutId) {
          clearTimeout(transactionTimeoutId);
          setTransactionTimeoutId(null);
        }
      }

      // Handle successful confirmation
      if (isConfirmed) {
        console.log("Transaction confirmed!");
        setErrorMessage(
          "Claim successful! Your GT has been transferred to your wallet."
        );

        // Force the loading state to be false
        setIsLoadingClaim(false);

        // Clear the timeout on successful confirmation
        if (transactionTimeoutId) {
          clearTimeout(transactionTimeoutId);
          setTransactionTimeoutId(null);
        }

        // Refresh claim data after successful claim
        if (address) {
          await fetchClaimData(address);
        }
      }
    };

    handleTransactionState();
  }, [
    writeError,
    confirmError,
    isConfirmed,
    address,
    transactionTimeoutId,
    fetchClaimData,
  ]);

  // Format dollar value
  const formatUSDValue = (value: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(value);
  };

  const features = [
    {
      icon: <Lock className="w-8 h-8 text-[#26C3EF]" />,
      title: "Fixed Rate",
      description: "Lock in your borrow cost - no rate surprises",
    },
    {
      icon: <Zap className="w-8 h-8 text-[#26C3EF]" />,
      title: "One Click",
      description: "Borrow + swap + loop in one transaction",
    },
    {
      icon: <Fuel className="w-8 h-8 text-[#26C3EF]" />,
      title: "Low Gas Fees",
      description: "Cost less than your morning coffee",
    },
  ];

  const getFaqItems = (collateralAssetName?: string) => [
    {
      question: "What's a GT?",
      answer:
        collateralAssetName !== "Unknown" ? (
          <>
            <span className="font-semibold text-[#26C3EF]">
              GT is a tokenized looping position on TermMax.
            </span>{" "}
            If you're eligible to claim one, the one you'll receive is a{" "}
            {collateralAssetName} looping position. Since TermMax offers
            fixed-rate loans, your GT comes with a{" "}
            <span className="text-[#EBFF00] font-semibold">
              guaranteed fixed APY
            </span>{" "}
            - no rate surprises!
          </>
        ) : (
          <span className="font-semibold text-[#26C3EF]">
            GT is a tokenized looping position on TermMax.
          </span>
        ),
    },
    {
      question: "What's the catch?",
      answer: (
        <>
          <span className="font-semibold text-[#26C3EF]">
            There's no catch.
          </span>{" "}
          Once you claim your GT, you have complete control. You can unwind it
          immediately on{" "}
          <a
            href="https://app.termmax.ts.finance/dashboard/positions?type=gt"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#26C3EF] font-semibold underline hover:text-[#EBFF00] transition-colors duration-200"
          >
            TermMax
          </a>{" "}
          or hold it until one day before maturity to earn the full leveraged
          APY.
          <span className="text-[#EBFF00] font-semibold">
            {" "}
            The choice is entirely yours.
          </span>
        </>
      ),
    },
    {
      question: "Why isn't my address eligible?",
      answer: (
        <>
          We select addresses based on on-chain activity patterns, and we know
          some deserving users might be missed. If you're not eligible this
          time, we'd love for you to explore{" "}
          <a
            href="https://app.termmax.ts.finance/leverage"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#26C3EF] font-semibold underline hover:text-[#EBFF00] transition-colors duration-200"
          >
            TermMax
          </a>{" "}
          and experience fixed-rate DeFi firsthand. Future opportunities await!
        </>
      ),
    },
    {
      question: "Are you literally giving away free money?",
      answer: (
        <>
          <span className="font-semibold text-[#26C3EF]">
            Pretty much, yes!
          </span>{" "}
          This is our way of introducing you to TermMax's fixed-rate DeFi
          ecosystem. We believe that once you experience the power of
          predictable yields and one-click looping, you'll see why we're
          building the future of DeFi.
          <span className="text-[#EBFF00] font-semibold">
            {" "}
            Consider it an invitation to the revolution.
          </span>
        </>
      ),
    },
  ];
  const faqItems = getFaqItems(claimData?.collateralAssetName);

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#0A0F1C] via-[#111827] to-[#0A0F1C] p-4 relative z-0">
      {/* Hero Section with enhanced styling */}
      <div className="relative mb-16">
        {/* Main Airdrop Card */}
        <div className="relative flex items-center justify-center">
          <div className="bg-brand-dark-800/50 backdrop-blur-sm rounded-3xl p-8 max-w-lg w-full shadow-2xl border border-[#26C3EF]/20 hover:border-[#26C3EF]/40 transition-all duration-300 hover:shadow-termmax-glow">
            {/* Header */}
            <div className="text-center mb-8">
              <h1 className="text-3xl font-bold text-white mb-2">
                <span className="bg-gradient-to-r from-[#26C3EF] via-white to-[#EBFF00] bg-clip-text text-transparent">
                  Claim your GT Airdrop!
                </span>
              </h1>
              <p className="text-gray-400 text-sm">
                Exclusive rewards for looping enjoyors on Ethereum
              </p>

              {/* Amount Display */}
              <div className="text-6xl font-bold text-white mb-4 mt-6">
                {isLoadingValue ? (
                  <div className="flex items-center justify-center">
                    <Loader2 className="w-16 h-16 animate-spin text-[#26C3EF]" />
                  </div>
                ) : (
                  <span className="bg-gradient-to-r from-[#26C3EF] to-[#EBFF00] bg-clip-text text-transparent">
                    {formatUSDValue(positionValue)}
                  </span>
                )}
              </div>

              {/* Expiration Info */}
              <div className="bg-[#EBFF00]/10 border border-[#EBFF00]/30 rounded-lg p-3 mb-4">
                <p className="text-[#EBFF00] text-sm font-medium">
                  ⏰ Expires: {formatExpirationTime()}
                </p>
              </div>

              {/* Status Badge */}
              {isClaimPeriodEnded() ? (
                <span className="inline-block bg-red-500/20 border border-red-500/30 text-red-400 px-4 py-2 rounded-full text-sm font-semibold">
                  CLAIM PERIOD ENDED
                </span>
              ) : isClaimPeriodActive() ? (
                <span className="inline-block bg-[#26C3EF]/20 border border-[#26C3EF]/40 text-[#26C3EF] px-4 py-2 rounded-full text-sm font-semibold animate-pulse">
                  🟢 CLAIM NOW ACTIVE
                </span>
              ) : (
                <span className="inline-block bg-[#FF9F1C]/20 border border-[#FF9F1C]/40 text-[#FF9F1C] px-4 py-2 rounded-full text-sm font-semibold">
                  ⏳ LIMITED TIME OFFER
                </span>
              )}
            </div>

            {/* Countdown Timer */}
            {!isClaimPeriodEnded() && (
              <div className="flex justify-center space-x-3 mb-8">
                {[
                  { value: timeLeft.days, label: "days" },
                  { value: timeLeft.hours, label: "hours" },
                  { value: timeLeft.minutes, label: "minutes" },
                  { value: timeLeft.seconds, label: "seconds" },
                ].map((item, index) => (
                  <div
                    key={index}
                    className="bg-brand-dark-700/50 backdrop-blur-sm rounded-xl p-3 min-w-[60px] text-center border border-[#26C3EF]/20 hover:border-[#26C3EF]/40 transition-colors duration-300"
                  >
                    <div className="text-2xl font-bold text-white">
                      {item.value}
                    </div>
                    <div className="text-xs text-gray-400">{item.label}</div>
                  </div>
                ))}
              </div>
            )}

            {/* Protocol Info */}
            <div className="bg-brand-dark-700/30 backdrop-blur-sm rounded-2xl p-6 mb-8 border border-[#26C3EF]/20">
              <h2 className="text-white font-semibold mb-6 text-center">
                TermMax - Borrow, Lend, and Loop - All at a Fixed Rate
              </h2>

              <div className="grid grid-cols-1 gap-6">
                {features.map((feature, index) => (
                  <div key={index} className="text-center group">
                    <div className="flex justify-center mb-3 transform group-hover:scale-110 transition-transform duration-300">
                      {feature.icon}
                    </div>
                    <h3 className="text-white font-semibold mb-2">
                      {feature.title}
                    </h3>
                    <p className="text-gray-400 text-sm leading-relaxed">
                      {feature.description}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Position Details */}
            <div className="bg-brand-dark-700/30 backdrop-blur-sm rounded-2xl p-6 mb-8 border border-[#26C3EF]/20">
              <div className="space-y-4">
                {claimData?.eligible && claimData?.eligibleChainName && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400">Collateral Asset:</span>
                    <span className="text-white font-semibold text-right text-sm sm:text-base break-words">
                      {claimData?.collateralAssetName ||
                        (isLoadingClaim ? "Loading..." : "N/A")}
                    </span>
                  </div>
                )}

                <div className="flex justify-between items-center">
                  <span className="text-gray-400">Leverage:</span>
                  <span className="text-white font-semibold">5x</span>
                </div>

                {/* <div className="flex justify-between items-center">
                  <span className="text-gray-400">Est. Fixed APY:</span>
                  <span className="text-white font-semibold">
                    {isLoadingValue ? (
                      <Loader2 className="w-4 h-4 animate-spin text-white" />
                    ) : (
                      `${claimData?.apy ? (claimData?.apy * 100).toFixed(2) : "0"}%`
                    )}
                  </span>
                </div> */}

                {claimData?.eligible !== undefined && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400">Eligibility:</span>
                    <span
                      className={`font-semibold ${claimData.eligible ? "text-white" : "text-red-400"}`}
                    >
                      {claimData.eligible ? "✅" : "❌"}
                    </span>
                  </div>
                )}

                {claimData?.eligible && claimData?.eligibleChainName && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400">Chain:</span>
                    <span className="text-white font-semibold">
                      {claimData?.eligibleChainName}
                    </span>
                  </div>
                )}

                {claimData?.tokenId && (
                  <div className="flex justify-between items-center">
                    <span className="text-gray-400">Token ID:</span>
                    <a
                      href={`${claimData?.explorerUrl || process.env.NEXT_PUBLIC_FALLBACK_ETHERSCAN_BASE_URL}/nft/${claimData?.gtAddress || process.env.NEXT_PUBLIC_FALLBACK_GT_ADDRESS}/${claimData.tokenId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#26C3EF] font-semibold underline hover:text-[#EBFF00] transition-colors duration-200"
                    >
                      #{claimData.tokenId}
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-3">
              {!isConnected ? (
                <button
                  onClick={() => {
                    // Find and click the RainbowKit connect button
                    const connectButton = document.querySelector(
                      '[data-testid="rk-connect-button"]'
                    );
                    if (connectButton) {
                      (connectButton as HTMLElement).click();
                    }
                  }}
                  className="w-full bg-gradient-to-r from-[#26C3EF] to-[#3086F6] hover:from-[#26C3EF]/80 hover:to-[#3086F6]/80 text-white font-bold py-4 px-6 rounded-xl transition-all duration-300 shadow-lg hover:shadow-termmax-glow hover:scale-[1.02] flex items-center justify-center space-x-2 relative overflow-hidden"
                >
                  {/* Button glow effect */}
                  <div className="absolute inset-0 bg-gradient-to-r from-[#26C3EF]/50 to-[#3086F6]/50 blur-xl opacity-0 hover:opacity-50 transition-opacity duration-300"></div>
                  <span className="relative flex items-center space-x-2">
                    <svg
                      className="w-5 h-5"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M13 10V3L4 14h7v7l9-11h-7z"
                      />
                    </svg>
                    <span>Connect Wallet</span>
                  </span>
                </button>
              ) : (
                (() => {
                  const buttonState = getButtonState();

                  return (
                    <button
                      onClick={buttonState.action}
                      disabled={
                        isLoadingClaim || isConfirming || !buttonState.enabled
                      }
                      className={`w-full font-bold py-4 px-6 rounded-xl transition-all duration-300 shadow-lg flex items-center justify-center space-x-2 relative overflow-hidden ${buttonState.className}`}
                    >
                      {/* Button glow effect */}
                      {buttonState.enabled && (
                        <div className="absolute inset-0 bg-gradient-to-r from-[#26C3EF]/50 to-[#EBFF00]/50 blur-xl opacity-0 hover:opacity-50 transition-opacity duration-300"></div>
                      )}

                      <span className="relative flex items-center">
                        {isConfirming ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin mr-2" />
                            Confirming...
                          </>
                        ) : isLoadingClaim ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin mr-2" />
                            Processing...
                          </>
                        ) : (
                          <>
                            <span className="mr-2">{buttonState.text}</span>
                            {buttonState.showOutboundIcon && (
                              <svg
                                className="w-4 h-4"
                                fill="none"
                                stroke="currentColor"
                                viewBox="0 0 24 24"
                              >
                                <path
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  strokeWidth={2}
                                  d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                                />
                              </svg>
                            )}
                          </>
                        )}
                      </span>
                    </button>
                  );
                })()
              )}
              {/* Error/Success Message */}
              {/* {errorMessage && (
                <div
                  className={`text-sm text-center rounded-xl p-4 border ${
                    errorMessage.includes("successful")
                      ? "text-[#26C3EF] bg-[#26C3EF]/10 border-[#26C3EF]/30"
                      : "text-red-400 bg-red-500/10 border-red-500/20"
                  }`}
                >
                  {errorMessage.includes("successful") ? "✅" : "❌"}{" "}
                  {errorMessage}
                </div>
              )} */}
              {/* Debug Info (remove in production) */}
              {process.env.NEXT_PUBLIC_NODE_ENV === "development" &&
                claimData && (
                  <div className="text-xs text-gray-500 bg-brand-dark-700/50 rounded-lg p-3 mt-4 border border-[#26C3EF]/20">
                    <div>Status: {claimData.status}</div>
                    <div>Can Claim: {claimData.canClaim ? "Yes" : "No"}</div>
                    <div>Has Proof: {claimData.proof ? "Yes" : "No"}</div>
                    <div>
                      Claim Period Active:{" "}
                      {isClaimPeriodActive() ? "Yes" : "No"}
                    </div>
                    <div>
                      Claim Period Ended: {isClaimPeriodEnded() ? "Yes" : "No"}
                    </div>
                    <div>isLoadingClaim: {isLoadingClaim ? "Yes" : "No"}</div>
                    <div>isConfirming: {isConfirming ? "Yes" : "No"}</div>
                    <div>isConfirmed: {isConfirmed ? "Yes" : "No"}</div>
                    <div>writeData: {writeData ? "Yes" : "No"}</div>
                    <div>Eligible Chain ID: {claimData.eligibleChainId}</div>
                    <div>
                      Chain Match (Real):{" "}
                      {realWalletChainId === claimData.eligibleChainId
                        ? "Yes"
                        : "No"}
                    </div>
                  </div>
                )}
            </div>
          </div>
        </div>
      </div>

      {/* FAQ Section */}
      <div className="max-w-6xl mx-auto">
        <div className="border-t border-[#26C3EF]/20 mb-16"></div>

        <div className="text-center mb-16">
          <h2 className="text-3xl font-bold text-white mb-4">
            <span className="bg-gradient-to-r from-[#26C3EF] to-[#EBFF00] bg-clip-text text-transparent">
              FAQs
            </span>
          </h2>
          <p className="text-gray-400 mb-12">
            Some quick answers for questions you might have
          </p>

          <div className="space-y-4 mb-16">
            {faqItems.map((faq, index) => (
              <div
                key={index}
                className="bg-brand-dark-800/30 backdrop-blur-sm rounded-2xl border border-[#26C3EF]/20 hover:border-[#26C3EF]/40 transition-all duration-300 overflow-hidden"
              >
                <button
                  onClick={() => toggleFAQ(index)}
                  className="w-full p-6 text-left flex items-center justify-between hover:bg-[#26C3EF]/5 transition-colors duration-200"
                  aria-expanded={openFAQ === index}
                >
                  <h3 className="text-lg font-semibold text-white">
                    {faq.question}
                  </h3>
                  <svg
                    className={`w-5 h-5 text-[#26C3EF] transition-transform duration-200 ${
                      openFAQ === index ? "rotate-180" : ""
                    }`}
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 9l-7 7-7-7"
                    />
                  </svg>
                </button>
                {openFAQ === index && (
                  <div className="px-6 pb-6">
                    <div className="border-t border-[#26C3EF]/10 pt-4">
                      <p className="text-gray-300 leading-relaxed">
                        {faq.answer}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
