/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        primary: '#E53935',
        secondary: '#1976D2',
        success: '#43A047',
        warning: '#FB8C00',
        danger: '#E53935',
      },
    },
  },
  plugins: [],
}
