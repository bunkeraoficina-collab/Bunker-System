import type { Metadata, Viewport } from "next";
import { Big_Shoulders_Stencil, IBM_Plex_Sans, Share_Tech_Mono } from "next/font/google";
import "./globals.css";

const bigShoulders = Big_Shoulders_Stencil({
  variable: "--font-big-shoulders",
  subsets: ["latin"],
  weight: ["700", "800", "900"],
});

const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const shareTech = Share_Tech_Mono({
  variable: "--font-share-tech",
  subsets: ["latin"],
  weight: "400",
});

export const metadata: Metadata = {
  title: { default: "Bunker System", template: "%s · Bunker System" },
  description: "Sistema de gestão da Bunker, oficina de motos",
  appleWebApp: { capable: true, title: "Bunker", statusBarStyle: "black-translucent" },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#0d0b08",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${bigShoulders.variable} ${plex.variable} ${shareTech.variable} h-full antialiased`}
    >
      <body className="min-h-full">{children}</body>
    </html>
  );
}
