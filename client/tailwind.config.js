/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: '#1B4332',
          50: '#EDF6F1',
          100: '#D8F3DC',
          200: '#B7E4C7',
          300: '#95D5B2',
          500: '#40916C',
          600: '#2D6A4F',
          700: '#1B4332',
          800: '#143326',
          900: '#0E241B',
        },
        cream: {
          DEFAULT: '#FAF7F0',
          dark: '#F1ECE0',
          border: '#E5DEC9',
        },
        ink: {
          DEFAULT: '#1F2A24',
          muted: '#5A665F',
          subtle: '#7B8780',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Fraunces"', 'Georgia', 'serif'],
      },
      boxShadow: {
        soft: '0 10px 30px -15px rgba(27, 67, 50, 0.14)',
        card: '0 2px 12px -4px rgba(27, 67, 50, 0.08)',
      },
    },
  },
  plugins: [],
};
