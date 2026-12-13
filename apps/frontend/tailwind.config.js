/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#eef7f8',
          100: '#d4ebee',
          500: '#0f766e',
          600: '#0d5f59',
          700: '#0f4c49',
          900: '#0b2b2e',
        },
      },
    },
  },
  plugins: [],
};
