import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/**/*.{ts,tsx}',
    './customer/**/*.{ts,tsx}',
    './seller/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        ibz: {
          bg: '#080808',
          secondary: '#111111',
          card: '#181818',
          gold: '#D4AF37',
          'gold-light': '#F5D77A',
          text: '#FFFFFF',
          muted: '#A3A3A3',
          border: '#292929',
          success: '#22C55E',
          error: '#EF4444',
          warning: '#F59E0B',
          info: '#3B82F6',
        },
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
