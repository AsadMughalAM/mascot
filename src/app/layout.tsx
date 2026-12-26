import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import "lenis/dist/lenis.css";
import "./globals.css";
import SmoothScroll from "@/components/SmoothScroll";

const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"] });

const title = "Barfi";
const description = "A fluffy little friend you can poke, stretch and talk to. Say something and Barfi says it back.";

export const metadata: Metadata = {
  // Link previews need full addresses for their images.
  metadataBase: new URL("https://meet-barfi.vercel.app"),
  title,
  description,
  openGraph: { title, description, url: "/", siteName: title, type: "website" },
  twitter: { card: "summary_large_image", title, description },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${nunito.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col"><SmoothScroll>{children}</SmoothScroll></body>
    </html>
  );
}
