import type { Metadata, Viewport } from 'next';
import './globals.css';
import AdminProviders from '@/components/AdminProviders';
import { Toaster } from 'react-hot-toast';

export const metadata: Metadata = { title: 'GharKaMali Admin', description: 'GharKaMali — Admin Dashboard' };
export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AdminProviders>{children}</AdminProviders>
        <Toaster position="top-right" toastOptions={{ duration: 3500, style: { fontFamily: 'inherit', fontSize: '0.85rem', borderRadius: '10px' } }} />
      </body>
    </html>
  );
}
