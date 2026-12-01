import type { Metadata } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Prism', template: '%s | Prism' },
  description: 'A fictional storefront concept by Shipwright Labs.',
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Next needs a request to attach its scripts to the request-specific CSP nonce.
  await connection();

  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
