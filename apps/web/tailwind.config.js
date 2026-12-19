/** @type {import('tailwindcss').Config} */
// Sulezeen theme: the console's existing slate/amber utility classes are remapped to a light green-and-white
// palette here, so every page picks up the brand without per-component edits. Higher numbers = darker on a
// normal scale, but "slate" is inverted on purpose: slate-950 is the page background (white) and slate-100 is text.
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        slate: {
          50: "#0b1c13", 100: "#10261b", 200: "#1d3328", 300: "#3b4f43", 400: "#566b5e",
          500: "#6b7f73", 600: "#b4c8bb", 700: "#d3e2d8", 800: "#e8f1eb", 900: "#f5faf7", 950: "#ffffff",
        },
        amber: {
          300: "#1e9e63", 400: "#14754a", 500: "#0f5c3a", 600: "#0b4a2e",
          800: "#8fc7a5", 900: "#bfe0cb", 950: "#e8f4ec",
        },
        red: {
          300: "#b42318", 400: "#b42318", 700: "#b42318", 800: "#e8a39b", 900: "#f5c6c0", 950: "#fdecea",
        },
        emerald: {
          300: "#0f6b43", 500: "#1e9e63", 600: "#14754a", 700: "#0f5c3a", 800: "#8fc7a5", 900: "#bfe0cb", 950: "#e8f4ec",
        },
      },
    },
  },
  plugins: [],
};
