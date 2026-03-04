import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Grotto",
  description: "A Personal Knowledge Management System built on ATProtocol",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
