import type { Metadata } from "next";
import { RadarDashboard } from "../radar-dashboard";
import { brandTitle } from "../brand";

export const metadata: Metadata = {
  title: brandTitle("Creator Studio"),
  description: "검증된 메타 근거를 유튜브와 쇼츠용 분석 장면으로 변환합니다.",
};

export default function CreatorPage() {
  return <RadarDashboard initialSpace="CREATOR" />;
}
