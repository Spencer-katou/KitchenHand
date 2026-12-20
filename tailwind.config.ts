import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#f2f7f3",
          100: "#e0ece2",
          500: "#3f7d4f",
          600: "#326640",
          700: "#285234",
        },
      },
    },
  },
  plugins: [],
} satisfies Config;
