/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Stitch Material 3 Palette for Sahara Ceramic Atelier
        "primary": "#c2652a",
        "on-primary": "#ffffff",
        "primary-container": "#e08850",
        "on-primary-container": "#fbe8d8",
        "primary-fixed": "#fbe8d8",
        "primary-fixed-dim": "#f0a878",
        "on-primary-fixed": "#401a08",
        "on-primary-fixed-variant": "#8a4518",
        "inverse-primary": "#f0a878",

        "surface": "#faf5ee",
        "on-surface": "#3a302a",
        "surface-variant": "#ece6dc",
        "on-surface-variant": "#605850",
        "surface-dim": "#dcd6cc",
        "surface-bright": "#faf5ee",
        "surface-container-lowest": "#ffffff",
        "surface-container-low": "#f6f0e8",
        "surface-container": "#f2ece4",
        "surface-container-high": "#ece6dc",
        "surface-container-highest": "#e6e0d6",
        "inverse-surface": "#3a302a",
        "inverse-on-surface": "#faf5ee",
        "surface-tint": "#c2652a",

        "background": "#faf5ee",
        "on-background": "#3a302a",

        "secondary": "#78706a",
        "on-secondary": "#ffffff",
        "secondary-container": "#eae2da",
        "on-secondary-container": "#605850",
        "secondary-fixed": "#eae2da",
        "secondary-fixed-dim": "#cec6be",
        "on-secondary-fixed": "#2a2420",
        "on-secondary-fixed-variant": "#504840",

        "tertiary": "#8c3c3c",
        "on-tertiary": "#ffffff",
        "tertiary-container": "#d47070",
        "on-tertiary-container": "#3a2020",
        "tertiary-fixed": "#fce0e0",
        "tertiary-fixed-dim": "#e8a0a0",
        "on-tertiary-fixed": "#2e1515",
        "on-tertiary-fixed-variant": "#6e3030",

        "error": "#c0392b",
        "on-error": "#ffffff",
        "error-container": "#fce4e0",
        "on-error-container": "#7a1a10",

        "outline": "#9a9088",
        "outline-variant": "#d8d0c8",

        // Sahara Tokens
        sahara: {
          primary: '#c2652a',
          'primary-hover': '#a85420',
          'primary-light': '#fbeee4',
          dark: '#8c3b16',
          sand: '#e8ded2',
          page: '#faf7f2',
          surface: '#ffffff',
          'surface-warm': '#fcf9f5',
          border: '#eee6db',
          'border-card': '#e5dacd',
        },
        text: {
          main: '#2b221b',
          body: '#4a3f35',
          muted: '#857567',
        },

        // Dark Theme Tokens (Warm Luxury Dark Mode for Handcrafted Ceramics)
        "dark-theme": {
          // Nền và các lớp bề mặt
          page: '#171310',
          nav: '#231f1c',
          banner: '#1f1b18',
          'section-alt': '#1f1b18',
          card: '#28221c',
          'card-elevated': '#322b24',
          'card-hover': '#3a3229',
          subbox: '#1e1915',
          footer: '#110d0b',
          border: '#4a3f35',
          'border-subtle': '#554339',

          // Màu đồng/lửa lò nung (Primary Kiln Ember)
          primary: '#d97736',
          'primary-hover': '#ea8a4b',
          'on-primary': '#f6f0e8',
          'primary-container': '#d97736',
          'on-primary-container': '#491d00',
          'primary-fixed': '#ffdbc9',
          'primary-fixed-dim': '#ffb68c',
          'on-primary-fixed': '#321200',
          'on-primary-fixed-variant': '#753400',
          'inverse-primary': '#994703',

          // Các lớp bề mặt Material 3
          surface: '#171310',
          'on-surface': '#eae1db',
          'surface-variant': '#393430',
          'on-surface-variant': '#dbc1b4',
          'surface-dim': '#171310',
          'surface-bright': '#3d3835',
          'surface-container-lowest': '#110d0b',
          'surface-container-low': '#1f1b18',
          'surface-container': '#231f1c',
          'surface-container-high': '#2e2926',
          'surface-container-highest': '#393430',
          'inverse-surface': '#eae1db',
          'inverse-on-surface': '#342f2c',
          'surface-tint': '#ffb68c',

          background: '#171310',
          'on-background': '#eae1db',

          // Màu phụ (Secondary Earthen Clay)
          secondary: '#cec5b9',
          'on-secondary': '#343027',
          'secondary-container': '#4b463c',
          'on-secondary-container': '#bcb4a8',
          'secondary-fixed': '#ebe1d4',
          'secondary-fixed-dim': '#cec5b9',
          'on-secondary-fixed': '#1f1b13',
          'on-secondary-fixed-variant': '#4b463c',

          // Điểm nhấn phụ (Tertiary Embers)
          tertiary: '#ffb68e',
          'on-tertiary': '#542200',
          'tertiary-container': '#d9773b',
          'on-tertiary-container': '#4a1d00',
          'tertiary-fixed': '#ffdbca',
          'tertiary-fixed-dim': '#ffb68e',
          'on-tertiary-fixed': '#331200',
          'on-tertiary-fixed-variant': '#773300',

          // Trạng thái
          error: '#ffb4ab',
          'on-error': '#690005',
          'error-container': '#93000a',
          'on-error-container': '#ffdad6',
          success: '#86C6A0',
          'on-success': '#173b29',
          warning: '#F1C27D',
          'on-warning': '#402a12',

          // Viền & Phân cấp chữ
          outline: '#a38c80',
          'outline-variant': '#554339',
          text: {
            heading: '#f6f0e8',
            body: '#ded5c8',
            secondary: '#dbc1b4',
            muted: '#a89e92',
          },
        },

      },
      fontFamily: {
        headline: ['"EB Garamond"', '"Newsreader"', 'serif'],
        display: ['"EB Garamond"', '"Newsreader"', 'serif'],
        serif: ['"EB Garamond"', '"Newsreader"', 'serif'],
        body: ['"Manrope"', '"Be Vietnam Pro"', 'sans-serif'],
        label: ['"Manrope"', '"Be Vietnam Pro"', 'sans-serif'],
        sans: ['"Manrope"', '"Be Vietnam Pro"', 'sans-serif'],
      },
      borderRadius: {
        'sm': '8px',
        'md': '12px',
        'lg': '16px',
        'xl': '24px',
      },
      boxShadow: {
        'warm-sm': '0 2px 6px -1px rgba(90, 60, 40, 0.04), 0 1px 3px rgba(90, 60, 40, 0.03)',
        'warm-md': '0 8px 20px -3px rgba(90, 60, 40, 0.06), 0 3px 6px rgba(90, 60, 40, 0.04)',
        'pill': '0 12px 32px -4px rgba(90, 60, 40, 0.12), 0 4px 8px -2px rgba(90, 60, 40, 0.04)',
      },
      aspectRatio: {
        'ceramic': '4 / 5',
      },
      keyframes: {
        'slide-up': {
          '0%': { transform: 'translateY(16px)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        'fade-in': {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        scaleUp: {
          '0%': { transform: 'scale(0.96)', opacity: '0' },
          '100%': { transform: 'scale(1)', opacity: '1' },
        },
      },
      animation: {
        'slide-up': 'slide-up 0.25s ease-out',
        'fade-in': 'fade-in 0.2s ease-out',
        fadeIn: 'fadeIn 0.2s ease-out',
        scaleUp: 'scaleUp 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
      },
    },
  },
  plugins: [],
}
