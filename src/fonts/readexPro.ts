import localFont from 'next/font/local';

export const readexPro = localFont({
  src: './readex-pro-latin.woff2',
  weight: '160 700',
  display: 'swap',
  preload: false,
  variable: '--prism-font-readex-pro',
});
