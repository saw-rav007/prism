import localFont from 'next/font/local';

export const geist = localFont({
  src: './geist-latin.woff2',
  weight: '100 900',
  display: 'swap',
  preload: false,
  variable: '--prism-font-geist',
});
