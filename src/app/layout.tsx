import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Tech Stack Detect API | Agentokratia',
  description: 'Detect technologies used by any website. Identify frameworks, analytics, payments, and more with a single API call.',
  openGraph: {
    title: 'Tech Stack Detect API',
    description: 'Detect technologies used by any website with a single API call.',
    type: 'website',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
