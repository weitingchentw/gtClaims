# GT Claims

A full-stack airdrop claims system built for the [TermMax GT Airdrop campaign](https://blog.ts.finance/gt-airdrops-for-loopers/), which distributed tokenized 5x PT-sUSDE positions to 100 selected Ethereum addresses based on on-chain looping activity.

The system handles merkle proof generation, on-chain claim verification, and a frontend for eligible users to connect their wallet and claim their GT positions.

## Architecture

- **`/contracts`** — Solidity contracts (Foundry): `GTClaims` (merkle-based claim contract) and `GTBatchSender` (batch NFT distribution)
- **`/backend`** — Node.js API: serves merkle proofs and loan data to the frontend
- **`/frontend`** — Next.js app: wallet-connected claim UI

## Operation Flow

1. Generate target number of GTs manually
2. Update `./backend/data/allowlist.csv` with eligible addresses
3. Run `cd ./backend && npm run generate-proofs` to build the merkle tree
4. Copy the merkle root and set `MERKLE_ROOT` in `./contracts/.env` (one chain at a time)
5. Fill in the remaining environment variables in `./contracts/.env` (see `./contracts/.env.example`)
6. Deploy `GTClaims`:
   ```sh
   cd ./contracts && forge script script/DeployGTClaims.s.sol --rpc-url <RPC_URL> --broadcast
   ```
   > Add `--legacy` if you encounter an EIP-1559 error
7. Deploy `GTBatchSender`:
   ```sh
   cd ./contracts && forge script script/DeployGTBatchSender.s.sol --rpc-url <RPC_URL> --broadcast
   ```
8. Call `transferOwnership` to transfer contract ownership to a cold wallet
9. Fill in environment variables in `./backend/.env` (see `./backend/.env.example`)
   > Note: `INTERNAL_API_BASE_URL` points to the TermMax internal API for fetching loan data — this is specific to the TermMax deployment
10. Update `./backend/data/addresses.json` with the deployed contract addresses
11. Call `setApprovalForAll` on the GT contract for `NFTBatchSender`'s address
12. Call `disperseToOne` on `NFTBatchSender` to send NFTs to `GTClaims`'s address
13. Run `cd ./backend && npm run generate-loans` to create `./backend/data/loans.json`
14. Run `cd ./backend && npm run start`
15. Fill in environment variables in `./frontend/.env` (see `./frontend/.env.example`)
16. Verify `createConfig` in `./frontend/src/wagmi.ts` is correct for your target chains
17. Run `cd ./frontend && npm run start` in a separate terminal
18. Test locally, then deploy

## Deployment

Frontend and backend are deployed as separate services.

**Backend:**
1. Set `./backend` as the root directory
2. Set all environment variables from `./backend/.env.example`
3. Run `npm install` to install dependencies
4. Use `npm run start` to start the service

**Frontend:**
Same steps as above using `./frontend`.

## Useful Test UIs

Replace `[address]` and `[networkId]` with the deployed contract address and chain ID:

- **GT:** `https://abi.ninja/[address]/[networkId]?methods=setApprovalForAll`
- **GT Claims:** `https://abi.ninja/[address]/[networkId]?methods=claim`
- **NFTBatchSender:** `https://abi.ninja/[address]/[networkId]?methods=disperseToOne`
