import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ZenAgent",
  description: "AI Agent Platform — Build, deploy, and manage enterprise-grade AI agents",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  openGraph: {
    title: "ZenAgent",
    description: "AI Agent Platform — Build, deploy, and manage enterprise-grade AI agents",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${inter.variable} font-sans antialiased`}>
        {/*
          ClerkProvider will wrap this layout in TASK-010.
          Pattern:
            import { ClerkProvider } from "@clerk/nextjs";
            <ClerkProvider>
              {children}
            </ClerkProvider>
        */}
        {children}
      </body>
    </html>
  );
}
