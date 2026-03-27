// ABI for the GTClaims contract
export const gtClaimsABI = [
    {
        type: "function",
        name: "claim",
        inputs: [
            {
                name: "tokenId",
                type: "uint256",
                internalType: "uint256"
            },
            {
                name: "merkleProof",
                type: "bytes32[]",
                internalType: "bytes32[]"
            }
        ],
        outputs: [],
        stateMutability: "nonpayable"
    },
    {
        type: "function",
        name: "claimed",
        inputs: [
            {
                name: "",
                type: "uint256",
                internalType: "uint256"
            }
        ],
        outputs: [
            {
                name: "",
                type: "bool",
                internalType: "bool"
            }
        ],
        stateMutability: "view"
    },
    {
        type: "function",
        name: "isTokenAvailable",
        inputs: [
            {
                name: "tokenId",
                type: "uint256",
                internalType: "uint256"
            }
        ],
        outputs: [
            {
                name: "",
                type: "bool",
                internalType: "bool"
            }
        ],
        stateMutability: "view"
    },
    {
        type: "function",
        name: "isClaimingActive",
        inputs: [],
        outputs: [
            {
                name: "",
                type: "bool",
                internalType: "bool"
            }
        ],
        stateMutability: "view"
    }
];
