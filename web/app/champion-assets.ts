export const DATA_DRAGON_VERSION = "16.16.1";

const championAssetOverrides: Record<string, string> = {
  "Cho'Gath": "Chogath",
  "Kai'Sa": "Kaisa",
  "Kha'Zix": "Khazix",
  "Vel'Koz": "Velkoz",
  VelKoz: "Velkoz",
  "Bel'Veth": "Belveth",
  BelVeth: "Belveth",
  LeBlanc: "Leblanc",
  Mundo: "DrMundo",
  "Renata Glasc": "Renata",
  "Nunu & Willump": "Nunu",
  Wukong: "MonkeyKing",
};

export function championAssetId(championId: string) {
  return championAssetOverrides[championId] ?? championId.replace(/[.'\s]/g, "");
}

export function championImageUrl(championId: string) {
  return `https://ddragon.leagueoflegends.com/cdn/${DATA_DRAGON_VERSION}/img/champion/${championAssetId(championId)}.png`;
}

export function championSplashUrl(championId: string) {
  return `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${championAssetId(championId)}_0.jpg`;
}

/**
 * LM34: the Summoner's Rift minimap picture (map 11) was OFF until the ops session checked the Riot policy.
 * LM34a (2026-12-20, owner approval, decision 6 follow-up): ON. The ops session reported that the Riot developer
 * portal product registration (Approved, Personal) meets the Legal Jibber Jabber "valid API key" condition
 * (ops judgement, not legal advice). No API key is used here. The picture is still requested only from the
 * Data Dragon address below at view time and never stored in the repo; if it fails to load the panel keeps the
 * plain Canvas map. Turning it off again = set this to false (+ its test).
 */
export const MINIMAP_MAP_PICTURE_APPROVED = true;

/** Address of the map picture (same Data Dragon host and version as the icons), or null when not approved (only `true` counts). Never stored in the repo. */
export function minimapImageUrl(approved: boolean = MINIMAP_MAP_PICTURE_APPROVED): string | null {
  return approved === true ? `https://ddragon.leagueoflegends.com/cdn/${DATA_DRAGON_VERSION}/img/map/map11.png` : null;
}

export function championCatalogUrl(locale = "ko_KR") {
  return `https://ddragon.leagueoflegends.com/cdn/${DATA_DRAGON_VERSION}/data/${locale}/champion.json`;
}
