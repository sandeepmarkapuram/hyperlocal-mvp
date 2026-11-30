import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { CatalogProvider } from "@/context/catalog-context";
import { Providers } from "@/context/providers";
import { StoreStatusProvider } from "@/context/store-status-context";
import { AuthProvider } from "@/context/auth-context";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "HyperLocal",
  description: "Hyperlocal quick-commerce MVP for RR Nagar",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      data-scroll-behavior="smooth"
    >
      <body className="bg-[#F4F6FB] text-slate-900 antialiased min-h-screen shadow-sm">
        <AuthProvider>
          <StoreStatusProvider><CatalogProvider><Providers>{children}</Providers></CatalogProvider></StoreStatusProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
