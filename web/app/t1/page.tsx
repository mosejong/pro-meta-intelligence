import type { Metadata } from "next";
import { RadarDashboard } from "../radar-dashboard";
import { brandTitle } from "../brand";

export const metadata: Metadata = {
  title: brandTitle("팀 분석"),
  description: "선택한 양 팀의 공개 경기와 밴픽 근거를 비교합니다.",
};

export default function T1Page() {
  return <RadarDashboard initialSpace="TEAM" />;
}
