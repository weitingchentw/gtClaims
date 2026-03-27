import { http, cookieStorage, createConfig, createStorage } from 'wagmi'
import { mainnet } from 'wagmi/chains'
import { injected, coinbaseWallet, walletConnect } from 'wagmi/connectors'

export function getConfig() {
  const projectId = process.env.NEXT_PUBLIC_REOWN_PROJECT_ID || ''

  return createConfig({
    chains: [mainnet],
    connectors: [
      injected({
        target: 'metaMask',
      }),
      coinbaseWallet({
        appName: 'GT Claims',
        preference: 'all'
      }),
      walletConnect({
        projectId,
        metadata: {
          name: 'GT Claims',
          description: 'GT Claims App',
          url: typeof window !== 'undefined' ? window.location.origin : '',
          icons: ['../public/favicon-32x32.png'],
        },
        showQrModal: false,
      }),
    ],
    storage: createStorage({
      storage: cookieStorage,
    }),
    ssr: true,
    transports: {
      [mainnet.id]: http(),
    },
  })
}