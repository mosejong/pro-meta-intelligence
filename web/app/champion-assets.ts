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
 * LM34: the Summoner's Rift minimap picture (map 11) is OFF until the ops session records the Riot policy and
 * Data Dragon file check in DECISIONS (ROADMAP LM34 precondition). While off, nothing requests it and the panel
 * draws the plain map. Turning it on is a separate approved change (flip this flag + its test).
 */
export const MINIMAP_MAP_PICTURE_APPROVED = false;

/** Address of the map picture (same Data Dragon host and version as the icons), or null while not approved. Never stored in the repo. */
export function minimapImageUrl(approved: boolean = MINIMAP_MAP_PICTURE_APPROVED): string | null {
  return approved === true ? `https://ddragon.leagueoflegends.com/cdn/${DATA_DRAGON_VERSION}/img/map/map11.png` : null;
}

export function championCatalogUrl(locale = "ko_KR") {
  return `https://ddragon.leagueoflegends.com/cdn/${DATA_DRAGON_VERSION}/data/${locale}/champion.json`;
}
