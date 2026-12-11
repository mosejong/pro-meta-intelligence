import type { Metadata } from "next";
import { Geist, Geist_Mono, Oswald, Work_Sans } from "next/font/google";
import { headers } from "next/headers";
import { BRAND_INTRO_KO, BRAND_SITE_TITLE } from "./brand";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });
const oswald = Oswald({ variable: "--font-display", subsets: ["latin"], weight: ["500", "600", "700"] });
const workSans = Work_Sans({ variable: "--font-body", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const incoming = await headers();
  const host = incoming.get("x-forwarded-host") ?? incoming.get("host") ?? "localhost:3000";
  const protocol = incoming.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const image = `${protocol}://${host}/meta-radar-hero-v2.png`;
  // LM25: site-wide share card title (Open Graph/Twitter). Pages set their own <title>; the share card
  // carries the brand and slogan, the same as the static home page (web/static-site/index.html).
  const title = BRAND_SITE_TITLE;
  const description = BRAND_INTRO_KO;

  return {
    title,
    description,
    openGraph: { title, description, type: "website", images: [{ url: image, width: 1672, height: 940, alt: "지역별 메타 신호가 하나의 후보로 모이는 Meta Radar 일러스트" }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ko"><body className={`${geistSans.variable} ${geistMono.variable} ${oswald.variable} ${workSans.variable}`}>{children}</body></html>;
}
