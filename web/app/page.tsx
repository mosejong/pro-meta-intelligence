import type { Metadata } from "next";
import { RadarDashboard } from "./radar-dashboard";
import { BRAND_INTRO_KO, BRAND_SITE_TITLE } from "./brand";

export const metadata: Metadata = {
  title: BRAND_SITE_TITLE,
  description: BRAND_INTRO_KO,
};

export default function Home() {
  return <RadarDashboard initialSpace="ONBOARDING" />;
}
