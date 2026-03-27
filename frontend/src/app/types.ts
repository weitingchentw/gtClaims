// types.ts

export type ClaimData = {
    eligibleChainName: string,
    eligibleChainId: number,
    address: string;
    eligible: boolean;
    tokenId: number | null;
    proof: string[] | null;
    positionValueInUSD: number;
    apy: number | null;
    canClaim: boolean;
    status: 'not_started' | 'active' | 'ended';
    reason: string;
    metadata: {
        claimingPeriodActive: boolean;
        tokenAvailable: boolean;
        alreadyClaimed: boolean;
        hasContractConnection: boolean;
    };
    explorerUrl: string;
    collateralAssetName: string;
    gtClaimsAddress: string;
    gtAddress: string;
};

export type ClaimApiResponse = {
    success: boolean;
    error?: string;
    data: ClaimData;
};
