import { APP_NAME } from '@datacare/core';
import './globals.css';

export const metadata = {
  title: APP_NAME,
  description: `${APP_NAME} jewellery ERP — web`,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
