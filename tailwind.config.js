/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // map your custom CSS vars as needed if you want them in theme
        gray: {
          900: "#050505",
          800: "#141414",
          700: "#212328",
          600: "#30333A",
          500: "#9095A1",
          400: "#CCDADC",
        },
        blue: {
          600: "#5862FF",
        },
        yellow: {
          400: "#FDD458",
          500: "#E8BA40",
        },
        teal: {
          400: "#0FEDBE",
        },
        red: {
          500: "#FF495B",
        },
        orange: {
          500: "#FF8243",
        },
        purple: {
          500: "#D13BFF",
        },
      },
    },
  },
  plugins: [],
};