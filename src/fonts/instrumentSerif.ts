import localFont from 'next/font/local';

export const instrumentSerif = localFont({
  src: './instrument-serif-italic-latin.woff2',
  weight: '400',
  style: 'italic',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Times New Roman',
  variable: '--prism-font-instrument-serif',
});
