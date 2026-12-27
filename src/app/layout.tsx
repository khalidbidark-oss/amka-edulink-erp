import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import { getPublicSiteSettings } from "@/lib/site-settings";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const s = await getPublicSiteSettings();
  const title = s.seoTitle || `${s.brandName} — Multi-College Admission & ERP Platform`;
  const description =
    s.seoDescription ||
    "Trusted multi-college ERP and admission consultancy platform.";

  return {
    title,
    description,
    icons: s.faviconUrl ? { icon: s.faviconUrl, shortcut: s.faviconUrl } : undefined,
    openGraph: {
      title,
      description,
      siteName: s.brandName,
      type: "website",
      images: s.ogImageUrl ? [{ url: s.ogImageUrl, width: 1200, height: 630, alt: title }] : undefined,
    },
    twitter: {
      card: s.ogImageUrl ? "summary_large_image" : "summary",
      title,
      description,
      images: s.ogImageUrl ? [s.ogImageUrl] : undefined,
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans bg-slate-50 text-slate-900 min-h-screen antialiased">
        {children}
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
