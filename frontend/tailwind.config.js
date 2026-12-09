/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          950: '#090f1d',
          900: '#0f172a',
          800: '#162238',
          700: '#1e2f4d',
        },
        civic: {
          blue: '#1d4ed8',
          teal: '#0f766e',
          amber: '#b45309',
          red: '#b91c1c',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
}
