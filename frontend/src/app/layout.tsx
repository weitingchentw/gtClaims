import "./globals.css";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import { type ReactNode } from "react";
import { cookieToInitialState } from "wagmi";

import { getConfig } from "../wagmi";
import { Providers } from "./providers";
import Header from "@/components/Header";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Claim your GT Airdrop",
  description:
    "Claims your GT tokens issued by TermMax. Yes, it's free. No string attached. Selected addresses on Ethereum only.",
};

export default function RootLayout(props: { children: ReactNode }) {
  const initialState = cookieToInitialState(
    getConfig(),
    headers().get("cookie")
  );
  return (
    <html lang="en">
      <body className={inter.className}>
        <Providers initialState={initialState}>
          <div className="relative min-h-screen bg-gray-900 z-[1]">
            <Header />
            <div className="pt-20 relative z-[1]">{props.children}</div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
