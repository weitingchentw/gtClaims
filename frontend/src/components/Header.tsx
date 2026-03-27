"use client";

import { useState, useEffect } from "react";
import { ConnectButton } from "@rainbow-me/rainbowkit";

const Header = () => {
  const [scrolled, setScrolled] = useState(false);

  // Handle scroll effect for header - matching TermMax behavior
  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 20) {
        setScrolled(true);
      } else {
        setScrolled(false);
      }
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        zIndex: 9999,
      }}
      className={`transition-all duration-200 ease-in-out ${
        scrolled
          ? "bg-brand-dark-900/95 backdrop-blur-xl shadow-2xl border-b border-termmax-cyan/20"
          : "bg-transparent"
      }`}
    >
      {/* Dynamic gradient overlay that appears on scroll */}
      <div
        className={`absolute inset-0 transition-all duration-200 ease-in-out ${
          scrolled
            ? "bg-gradient-to-r from-termmax-cyan/8 via-termmax-blue/8 to-termmax-cyan/8 opacity-100"
            : "bg-gradient-to-r from-termmax-cyan/3 via-termmax-blue/3 to-termmax-cyan/3 opacity-50"
        }`}
      ></div>

      {/* Content container matching page max-width */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative flex justify-between items-center h-16 lg:h-20">
          {/* Logo Section - Left with TermMax-style interactions */}
          <div className="flex-shrink-0 group h-full">
            <div className="flex items-center h-full cursor-pointer transition-all duration-200 ease-in-out hover:scale-105 active:scale-95">
              <div className="relative flex items-center ">
                <a
                  href="https://app.termmax.ts.finance"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <img
                    src="/termmax-bw.svg"
                    alt="TermMax"
                    className="w-auto object-contain"
                    style={{ height: "30px" }}
                  />
                </a>
              </div>
            </div>
          </div>

          {/* Wallet Connection - Right with enhanced styling */}
          <div className="flex items-center space-x-4">
            {/* Enhanced Connect Button Container with TermMax-style interactions */}
            <div className="relative transition-all duration-200 ease-in-out hover:scale-105 active:scale-95">
              {/* Glow effect background */}
              <div className="absolute inset-0 bg-gradient-to-r from-termmax-cyan/20 to-termmax-blue/20 rounded-xl blur opacity-0 hover:opacity-100 transition-all duration-200 ease-in-out"></div>

              {/* Main button container */}
              <div
                className={`relative backdrop-blur-sm rounded-xl p-1 transition-all duration-200 ease-in-out ${
                  scrolled
                    ? "bg-brand-dark-800/80 border border-termmax-cyan/40 hover:border-termmax-cyan/60"
                    : "bg-brand-dark-800/30 border border-termmax-cyan/20 hover:border-termmax-cyan/40"
                }`}
              >
                <ConnectButton
                  showBalance={false}
                  chainStatus={{
                    smallScreen: "icon",
                    largeScreen: "icon",
                  }}
                  accountStatus={{
                    smallScreen: "avatar",
                    largeScreen: "full",
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dynamic bottom border */}
      <div
        className={`absolute bottom-0 left-0 right-0 h-px transition-all duration-200 ease-in-out ${
          scrolled
            ? "bg-gradient-to-r from-transparent via-termmax-cyan/60 to-transparent opacity-100"
            : "bg-gradient-to-r from-transparent via-termmax-cyan/30 to-transparent opacity-50"
        }`}
      ></div>
    </header>
  );
};

export default Header;
