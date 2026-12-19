/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: {
          950: '#080808',
          900: '#111111',
          850: '#171717',
          800: '#1c1c1c',
          750: '#232323',
          700: '#2e2e2e',
          600: '#3a3a3a',
        },
        paper: '#F2F4F8',
        muted: 'rgba(219,224,235,0.72)',
        accent: {
          DEFAULT: '#06F78A',
          soft: '#08F78F',
          deep: '#06C673',
          dim: 'rgba(6,247,138,0.12)',
        },
        danger: '#FF4D5E',
        warn: '#FFC53D',
      },
      fontFamily: {
        display: ['Nunito', 'system-ui', 'sans-serif'],
        body: ['Lato', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '18px',
        xl2: '28px',
      },
      boxShadow: {
        lift: '0 20px 60px -25px rgba(0,0,0,0.9)',
        glow: '0 0 0 1px rgba(6,247,138,0.35), 0 18px 60px -20px rgba(6,247,138,0.35)',
      },
      keyframes: {
        floaty: {
          '0%,100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        pulseRing: {
          '0%': { boxShadow: '0 0 0 0 rgba(6,247,138,0.45)' },
          '100%': { boxShadow: '0 0 0 26px rgba(6,247,138,0)' },
        },
        riseIn: {
          from: { opacity: '0', transform: 'translateY(14px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        scanline: {
          from: { transform: 'translateY(-100%)' },
          to: { transform: 'translateY(100%)' },
        },
      },
      animation: {
        floaty: 'floaty 6s ease-in-out infinite',
        pulseRing: 'pulseRing 2s ease-out infinite',
        riseIn: 'riseIn 0.5s ease-out both',
        scanline: 'scanline 3.2s linear infinite',
      },
    },
  },
  plugins: [],
};
