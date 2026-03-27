/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/app/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // TermMax brand colors
        termmax: {
          cyan: "#26C3EF", // Primary brand cyan
          yellow: "#EBFF00", // Bright accent yellow
          orange: "#FF9F1C", // Secondary orange
          blue: "#3086F6", // Secondary blue
        },
        // Custom background variations
        "brand-dark": {
          900: "#0A0F1C", // Deepest dark blue
          800: "#111827", // Dark blue-gray
          700: "#1F2937", // Medium dark
          600: "#374151", // Lighter dark
        },
      },
      backgroundImage: {
        "termmax-gradient": "linear-gradient(135deg, #26C3EF, #3086F6)",
        "termmax-accent": "linear-gradient(135deg, #EBFF00, #FF9F1C)",
        "termmax-dark": "linear-gradient(135deg, #0A0F1C, #111827)",
      },
      boxShadow: {
        "termmax-glow": "0 0 20px rgba(38, 195, 239, 0.3)",
        "termmax-strong": "0 0 40px rgba(38, 195, 239, 0.5)",
      },
    },
  },
  plugins: [],
};
