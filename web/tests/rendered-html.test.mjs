import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { gzipSync } from "node:zlib";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const templateRoot = new URL("../", import.meta.url);
// LM23: `npm test` builds dist/ with the same environment, so this mirrors the build-time switch
// (app/creator-launch.ts). Default (unset) = creator feature off.
const CREATOR_ON = process.env.VITE_CREATOR_ENABLED?.trim().toLowerCase() === "true";
const CREATOR_ON_ONLY = CREATOR_ON ? {} : { skip: "LM23: creator feature is off in this build (set VITE_CREATOR_ENABLED=true to run)" };
const CREATOR_OFF_ONLY = CREATOR_ON ? { skip: "LM23: creator feature is on in this build" } : {};
// LM24: same pattern for the official schedule areas (app/schedule-launch.ts). Default (unset) = hidden.
const SCHEDULE_ON = process.env.VITE_SCHEDULE_ENABLED?.trim().toLowerCase() === "true";
const SCHEDULE_OFF_ONLY = SCHEDULE_ON ? { skip: "LM24: schedule areas are on in this build" } : {};
// LM30: same pattern for the proof (검증 상태) page (app/proof-launch.ts). Default (unset) = hidden.
const PROOF_ON = process.env.VITE_PROOF_ENABLED?.trim().toLowerCase() === "true";
const PROOF_ON_ONLY = PROOF_ON ? {} : { skip: "LM30: proof page is off in this build (set VITE_PROOF_ENABLED=true to run)" };
const PROOF_OFF_ONLY = PROOF_ON ? { skip: "LM30: proof page is on in this build" } : {};

test("publishes the reviewed submission brief in the Worker asset output", async () => {
  const brief = await readFile(new URL("../dist/client/briefs/worlds-strategy-brief.pdf", import.meta.url));
  assert.equal(brief.subarray(0, 5).toString(), "%PDF-");
  assert.deepEqual(brief, await readFile(new URL("../public/briefs/worlds-strategy-brief.pdf", import.meta.url)));
});

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`https://meta-radar.example${path}`, {
      headers: { accept: "text/html", host: "meta-radar.example" },
    }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

function studioTabState(html, panelId) {
  const tab = html.match(new RegExp(`<button[^>]*id="${panelId}-tab"[^>]*>`))?.[0];
  const panel = html.match(new RegExp(`<div[^>]*id="${panelId}"[^>]*>`))?.[0];
  assert.ok(tab, `${panelId} tab is rendered`);
  assert.ok(panel, `${panelId} panel is rendered`);
  assert.match(tab, /role="tab"/);
  assert.match(tab, new RegExp(`aria-controls="${panelId}"`));
  assert.match(panel, /role="tabpanel"/);
  assert.match(panel, new RegExp(`aria-labelledby="${panelId}-tab"`));
  return { selected: /aria-selected="true"/.test(tab), hidden: /\shidden(=""|\s|>)/.test(panel), tab, panel };
}

test("server-renders the home page as the mock draft studio, not a long product intro", async () => {
  const response = await render();
  assert.equal(response.status, 200);

  const html = await response.text();
  const text = html.replaceAll("<!-- -->", "");
  assert.match(html, /<main class="draft-lab draft-studio" lang="ko">/);
  assert.match(html, /<h1 lang="ko">모의 밴픽<\/h1>/);
  // The retired ProductHome intro must not come before (or replace) the draft workspace.
  assert.doesNotMatch(html, /어떤 분석을 할까요|오늘은 이것만 먼저 보세요|id="home-today"|id="home-spaces"/);
  assert.match(html, /role="tablist" aria-label="작업실 보기"/);
  // Five real panels in rail order; only the draft panel is selected and visible on entry.
  const panels = [
    ["studio-panel-draft", "모의 밴픽"], ["studio-panel-roster", "선수·로스터"], ["studio-panel-details", "상세 분석"],
    ["studio-panel-comparison", "A/B 비교"], ["studio-panel-simulation", "시뮬레이션 준비"],
  ];
  const tabOrder = panels.map(([id]) => html.indexOf(`id="${id}-tab"`));
  assert.deepEqual([...tabOrder].sort((a, b) => a - b), tabOrder, "rail order");
  for (const [index, [id, label]] of panels.entries()) {
    const state = studioTabState(html, id);
    assert.equal(state.selected, index === 0, `${id} selected`);
    assert.equal(state.hidden, index !== 0, `${id} hidden`);
    assert.match(state.tab, index === 0 ? /tabindex="0"/ : /tabindex="-1"/);
    assert.match(text, new RegExp(`id="${id}-tab"[^>]*>${label}</button>`));
  }
  const panelStart = (id) => html.indexOf(`id="${id}"`);
  // The team setup is shared once, above every panel.
  assert.equal(html.match(/class="draft-match-setup"/g)?.length, 1);
  assert.ok(html.indexOf('class="draft-match-setup"') < panelStart("studio-panel-draft"));
  // Roster, A/B and simulation-readiness are each rendered once, inside their own panel.
  for (const [marker, id, next] of [
    ['class="roster-workshop"', "studio-panel-roster", "studio-panel-details"],
    ['class="draft-comparison"', "studio-panel-comparison", "studio-panel-simulation"],
    ['class="simulation-readiness"', "studio-panel-simulation", null],
  ]) {
    assert.equal(html.split(marker).length - 1, 1, `${marker} rendered once`);
    const at = html.indexOf(marker);
    assert.ok(at > panelStart(id) && (next === null || at < panelStart(next)), `${marker} is in ${id}`);
  }
  // The draft panel only offers a small entry to champion info; the info itself is in details.
  assert.match(text, /<button type="button" class="studio-info-entry"[^>]*aria-controls="studio-panel-details"[^>]*>챔피언 정보 보기<\/button>/);
  assert.ok(html.indexOf('class="draft-champion-info') > panelStart("studio-panel-details"));
  assert.ok(html.indexOf('class="draft-champion-info') < panelStart("studio-panel-comparison"));
  // Both team choosers, side swap and first-pick choice open on the home page.
  assert.match(html, /aria-label="BLUE TEAM: /);
  assert.match(html, /aria-label="RED TEAM: /);
  assert.match(html, /블루와 레드 팀 교체/);
  assert.match(html, /레드 선픽/);
  assert.match(html, /TURN 1 \/ 20/);
  assert.match(html, /챔피언 선택판/);
  assert.ok(html.indexOf('class="draft-lock-in"') < html.indexOf('class="draft-champion-info'));
  assert.match(html, /챔피언을 고르면 공개 표본의 역할과 근거가 여기에 표시됩니다/);
  // The stage keeps BLUE column, control room, RED column in order.
  const stage = html.indexOf('class="draft-stage"');
  const blue = html.indexOf('class="draft-team-column blue', stage);
  const control = html.indexOf('class="draft-control-room"', stage);
  const red = html.indexOf('class="draft-team-column red', stage);
  assert.ok(stage > 0 && stage < blue && blue < control && control < red);
  // Long analysis lives in the hidden details tab, after the draft workspace.
  const detailsStart = html.indexOf('id="studio-panel-details"');
  assert.ok(html.indexOf('aria-label="실시간 가상 밴픽"') < detailsStart);
  for (const marker of ['id="draft-preview"', "TURN-BY-TURN EVIDENCE AGENT", 'class="draft-lab-boundary"']) {
    assert.ok(html.indexOf(marker) > detailsStart, `${marker} is in the details tab`);
  }
  assert.doesNotMatch(text, /시뮬레이션 완료|승률 \d+%/);
  assertNoPinnedTeam(html);
  assert.match(html, /href="\.\/team\/"/);
  if (CREATOR_ON) assert.match(html, /href="\.\/creator\/"/);
  else assert.doesNotMatch(html, /href="(?:\.{1,2}\/)*creator\/"/);
  assert.match(html, /href="\.\/radar\/"/);
  if (PROOF_ON) assert.match(html, /href="\.\/proof\/"/);
  else assert.doesNotMatch(html, /href="(?:\.{1,2}\/)*proof\/"/);
  // Home is the draft studio: the "밴픽" entry stays on "./" and is the current page.
  const nav = bottomNavigation(html);
  assert.match(nav.html, /<a href="\.\/" aria-current="page">/);
  assert.equal(nav.html.match(/aria-current="page"/g)?.length, 2, "밴픽 tab and its full-menu entry");
  assert.deepEqual(nav.menu, [
    ["./", "모의 밴픽"], ["./team/", "팀 분석"],
    ["./radar/", "메타 레이더"], ...(CREATOR_ON ? [["./creator/", "크리에이터"]] : []), ...(PROOF_ON ? [["./proof/", "검증 상태"]] : []),
  ]);
  assert.doesNotMatch(html, /chatgpt|openai|gpt login|sign in/i);
});

// No current page may pin one team: no /t1/ link, T1 brief/desk/target header, or retired event library.
function assertNoPinnedTeam(html) {
  const text = html.replaceAll("<!-- -->", "");
  assert.doesNotMatch(html, /href="(?:\.{1,2}\/)*t1\/"/);
  assert.doesNotMatch(text, /T1 브리프|T1 DESK|T1 TARGET|T1 공략|T1 기본 타깃|T1 분석 바로가기|T1 오늘 준비|T1 MATCH-DAY|T1 프로필/);
  assert.doesNotMatch(html, /id="draft-worlds"|class="t1-one-page"|id="t1-brief"/);
}

function bottomNavigation(html) {
  const nav = html.match(/<nav class="app-bottom-navigation"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(nav, "the global bottom navigation is rendered");
  // The retired home section is gone, so no menu entry may jump to it.
  assert.doesNotMatch(nav, /#home-spaces/);
  const more = nav.match(/<details class="app-nav-more">[\s\S]*?<\/details>/)?.[0];
  assert.ok(more, "전체 메뉴 opens an in-place menu");
  assert.match(more, /<summary>[\s\S]*전체 메뉴[\s\S]*<\/summary>/);
  const menu = [...more.matchAll(/<a href="([^"]+)"[^>]*>([^<]+)<\/a>/g)].map((match) => [match[1], match[2]]);
  return { html: nav, menu };
}

// LM23: no creator lab on the page = no Data Dragon splash URL (screen background or scene JSON),
// no PNG export button and no in-page jump to the lab.
function assertNoCreatorLab(html) {
  assert.doesNotMatch(html, /ddragon\.leagueoflegends\.com\/cdn\/img\/champion\/splash\//);
  assert.doesNotMatch(html, /champion\/splash\//);
  assert.doesNotMatch(html, /class="creator-export"|id="creator-export"|href="#creator-export"/);
  assert.doesNotMatch(html, /CREATOR EXPORT LAB|PNG 저장|장면 JSON|CANVAS FALLBACK READY|HTML-IN-CANVAS READY/);
}

test("LM23: default build hides the creator feature on every route (menu, /creator/, CreatorExportLab)", CREATOR_OFF_ONLY, async () => {
  for (const path of ["/", "/draft", "/team", "/t1", "/radar", "/proof", "/creator"]) {
    const response = await render(path);
    assert.equal(response.status, 200, path);
    const html = await response.text();
    // ③ the lab (the only splash user and PNG writer) is not rendered on any page.
    assertNoCreatorLab(html);
    // ① no menu, header or home link to the creator page.
    assert.doesNotMatch(html, /href="(?:\.{1,2}\/)*creator\/"/, `${path}: creator link`);
    assert.doesNotMatch(html, /CREATOR STUDIO|Creator Studio 열기|영상 아이템 만들기/, `${path}: creator entry`);
  }
  // ② the direct route shows only the "준비 중" notice, and keeps the Riot notice.
  const creator = await (await render("/creator")).text();
  const text = creator.replaceAll("<!-- -->", "");
  assert.match(creator, /<main class="legacy-workspace creator-unavailable">/);
  assert.match(text, /role="status"[^>]*>[\s\S]*<h1>크리에이터 기능은 준비 중입니다<\/h1>/);
  assert.match(text, /첫 출시에서는 모의 밴픽과 분석 화면만 제공합니다/);
  assert.match(creator, /href="\.\.\/draft\/"/);
  assert.match(creator, /aria-label="Riot Games 비제휴 고지"/);
  assert.match(creator, /isn&#x27;t endorsed by Riot Games/i);
  assert.doesNotMatch(creator, /세 줄로 먼저 이해하세요|STORYBOARD V1|HUMAN REVIEW GATE/);
  // Champion portraits (icons) and the Riot notice stay on the analysis pages.
  const team = await (await render("/team")).text();
  assert.match(team, /cdn\/16\.16\.1\/img\/champion\/RekSai\.png/);
  assert.match(team, /isn&#x27;t endorsed by Riot Games/i);
});

test("LM23: CreatorExportLab and the quick-start creator card are rendered only behind the build switch", async () => {
  const source = await readFile(new URL("app/radar-dashboard.tsx", templateRoot), "utf8");
  const uses = [...source.matchAll(/<CreatorExportLab\b/g)];
  assert.equal(uses.length, 1, "one render site");
  assert.match(source, /\{CREATOR_ENABLED && <CreatorExportLab report=\{report\} brief=\{creatorBrief\} \/>\}/);
  assert.match(source, /\{CREATOR_ENABLED && <a className="creator" href="#creator-export">/);
  assert.match(source, /if \(initialSpace === "CREATOR" && !CREATOR_ENABLED\) \{/);
  // The splash URL helper is used only by the creator lab module.
  for (const file of ["radar-dashboard.tsx", "draft-lab.tsx", "app-navigation.tsx", "workspace-header.tsx"]) {
    assert.doesNotMatch(await readFile(new URL(`app/${file}`, templateRoot), "utf8"), /championSplashUrl|champion\/splash\//, file);
  }
});

test("LM24: default build shows no schedule area and never requests the schedule files", SCHEDULE_OFF_ONLY, async () => {
  const areaMarkers = [
    /class="schedule-state/, /class="schedule-review-note"/, /class="next-fixture/, /id="target-match-day"/,
    /href="#target-match-day"/, /MATCH-DAY CONTROL/, /NEXT VERIFIED FIXTURE/, /NEXT OFFICIAL FIXTURE/,
    /선택한 상대 다음 경기/, /데이터 최신성과 일정 신뢰 상태/, /공식 대진/,
  ];
  for (const path of ["/team", "/radar", "/proof"]) {
    const html = await (await render(path)).text();
    for (const marker of areaMarkers) assert.doesNotMatch(html, marker, `${path}: ${marker}`);
  }
  // The proof page does not describe the hidden schedule feature either (copy checked in the proof test).
  const proofSource = await readFile(new URL("app/submission-proof.tsx", templateRoot), "utf8");
  assert.match(proofSource, /import \{ SCHEDULE_ENABLED \} from "\.\/schedule-launch";/);
  // The analyst page still renders, with the trust bar reduced to analysis data + guard.
  const team = (await (await render("/team")).text()).replaceAll("<!-- -->", "");
  assert.match(team, /<section class="data-trust-bar no-schedule" aria-label="데이터 최신성 상태"/);
  assert.doesNotMatch(team, /공식 일정/);
  assert.match(team, /내 팀 vs 선택한 상대/);
  assert.match(team, new RegExp(`class="quick-start-grid ${CREATOR_ON ? "two-up" : "one-up"}"`));
  // Source: the only schedule request is behind the switch, and every area is gated.
  const source = await readFile(new URL("app/radar-dashboard.tsx", templateRoot), "utf8");
  assert.equal([...source.matchAll(/loadScheduleAndChanges\(/g)].length, 1, "one schedule request site");
  assert.match(source, /SCHEDULE_ENABLED && guard\(loadScheduleAndChanges\(context, checkedAt\)/);
  assert.match(source, /\{SCHEDULE_ENABLED && targetMatchDayBrief && <TargetMatchDayPanel /);
  assert.match(source, /\{SCHEDULE_ENABLED && <a className="match" href="#target-match-day">/);
  assert.match(source, /\{SCHEDULE_ENABLED && <div className=\{`next-fixture /);
  assert.match(source, /\{SCHEDULE_ENABLED && <em className=\{`schedule-state /);
  assert.match(source, /scheduleEnabled=\{SCHEDULE_ENABLED\}/);
});

test("LM30: default build hides the proof page from every menu and route; the page code stays", PROOF_OFF_ONLY, async () => {
  // Each route is rendered once (each render re-imports the Worker); /proof and /draft are reused below.
  const pages = new Map();
  for (const path of ["/", "/draft", "/team", "/t1", "/radar", "/proof", "/creator"]) {
    const response = await render(path);
    assert.equal(response.status, 200, path);
    const text = (await response.text()).replaceAll("<!-- -->", "");
    pages.set(path, text);
    // ① no header, bottom-menu or DraftLab link to the proof page.
    assert.doesNotMatch(text, /href="(?:\.{1,2}\/)*proof\/"/, `${path}: proof link`);
    assert.doesNotMatch(text, />검증 상태<\/a>|>예측 검증 결과<\/a>|>현재 제품 검증 상태 →<\/a>/, `${path}: proof entry label`);
    // ② the submission page itself is never rendered.
    // ("인쇄 / PDF" is not checked here: the team page has its own print buttons.)
    assert.doesNotMatch(text, /class="submission-proof"|TEAM SUBMISSION · EVIDENCE BEFORE CLAIMS|3 MINUTE DEMO/, `${path}: submission page`);
  }
  // ③ the direct route shows only a short notice with a way back, and keeps the Riot notice.
  const proof = pages.get("/proof");
  assert.match(proof, /<main class="legacy-workspace proof-unavailable">/);
  assert.match(proof, /role="status"[^>]*>[\s\S]*<h1>이 화면은 일반 메뉴에서 제공하지 않습니다<\/h1>/);
  assert.match(proof, /검증 상태 화면은 제출·검토용 자료입니다/);
  assert.match(proof, /href="\.\.\/draft\/"/);
  assert.match(proof, /aria-label="Riot Games 비제휴 고지"/);
  // The DraftLab boundary note itself stays, only its link is gone.
  const draft = pages.get("/draft");
  assert.match(draft, /<footer class="draft-lab-boundary"><b>검증 경계<\/b><p>[^<]*자동 승률과 최종 추천을 표시하지 않습니다\.<\/p><\/footer>/);
  assert.match(draft, /<nav class="draft-workspace-nav" aria-label="상세 분석 이동"><button type="button">모의 밴픽으로<\/button><a href="\.\.\/team\/">선택한 두 팀 분석<\/a><\/nav>/);
  // Source: every entry is behind the switch, and the page code and static entry are kept for review builds.
  const dashboard = await readFile(new URL("app/radar-dashboard.tsx", templateRoot), "utf8");
  assert.match(dashboard, /if \(initialSpace === "PROOF" && !PROOF_ENABLED\) \{/);
  assert.ok(dashboard.indexOf('initialSpace === "PROOF" && !PROOF_ENABLED') < dashboard.indexOf("<SubmissionProof"), "notice is checked before the page");
  const lab = await readFile(new URL("app/draft-lab.tsx", templateRoot), "utf8");
  assert.equal([...lab.matchAll(/productSpaceHref\(currentSpace, "PROOF"\)/g)].length, 2, "two DraftLab proof links");
  assert.equal([...lab.matchAll(/\{PROOF_ENABLED && <a href=\{productSpaceHref\(currentSpace, "PROOF"\)\}>/g)].length, 2, "both gated");
  for (const file of ["app/submission-proof.tsx", "app/proof/page.tsx", "static-site/proof/index.html"]) {
    await access(new URL(file, templateRoot));
  }
});

test("LM29: the draft setup opens with custom '블루 팀' vs '레드 팀', a one-line note and '프로팀 불러오기'", async () => {
  for (const path of ["/", "/draft"]) {
    const html = (await (await render(path)).text()).replaceAll("<!-- -->", "");
    assert.match(html, /aria-label="BLUE TEAM: 블루 팀"/, `${path}: blue custom team`);
    assert.match(html, /aria-label="RED TEAM: 레드 팀"/, `${path}: red custom team`);
    assert.equal(html.match(/<p class="draft-custom-team-note" role="note">커스텀 팀은 선수 기록이 없어 분석이 챔피언 위주로 나옵니다\.<\/p>/g)?.length, 1, `${path}: one note line`);
    assert.match(html, /<div class="draft-custom-teams" lang="ko">[\s\S]*?<button type="button"[^>]*>프로팀 불러오기<\/button>/, `${path}: load pro teams`);
    assert.doesNotMatch(html, />커스텀 팀으로<\/button>/, `${path}: no way back needed while both are custom`);
    // The chooser sheet lists pro teams only (custom teams are never a choice card).
    const sheets = [...html.matchAll(/<div class="team-choice-grid">([\s\S]*?)<\/div>/g)].map((match) => match[1]);
    assert.ok(sheets.length >= 2, `${path}: both chooser sheets rendered`);
    for (const sheet of sheets) assert.doesNotMatch(sheet, /<strong>(블루|레드) 팀<\/strong>/, `${path}: custom team not listed`);
  }
});

test("LM26: draft, analysis and creator pages render the same notice lines (Riot, fan content, data source)", async () => {
  const lines = [
    "챔피언 이름·이미지는 Riot Games Data Dragon을 통해 제공됩니다. Banpix isn&#x27;t endorsed by Riot Games"
      + " and doesn&#x27;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties."
      + " Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.",
    // Riot fan content policy 6절, official Korean wording (IP_TERMS_REVIEW 3-1); curly quotes are not escaped.
    // LM25: only the name slot changed (Banpix); the particle "은" stays as in the original template.
    "Banpix은 라이엇 게임즈의 “지식재산 이용 정책”에 따라 라이엇 게임즈 소유의 자산을 이용하여 제작되었습니다."
      + " 라이엇 게임즈는 이 프로젝트를 지지하거나 후원하지 않습니다.",
    "경기 자료: Oracle&#x27;s Elixir",
  ];
  const expected = lines.map((line) => `<p>${line}</p>`).join("");
  // "/creator" is checked here in its default (off) form; the on form is covered by the creator tests.
  for (const path of ["/", "/team", "/radar", ...(CREATOR_ON ? [] : ["/creator"])]) {
    const text = (await (await render(path)).text()).replaceAll("<!-- -->", "");
    assert.ok(text.includes(expected), `${path}: notice lines in order`);
    assert.doesNotMatch(text, /League of Legends properties|Legal Jibber Jabber/, path);
  }
});

// Launch checklist (LM4). Freshness rules (DataTrustBar), label wording (feed-display-label.test.mjs) and
// form-link parsing (tester-feedback.test.mjs) are covered elsewhere; this checks what the launched page shows.
test("LM25: server-rendered titles and share card titles carry Banpix, never the retired name", async () => {
  // Site-wide share card title from app/layout.tsx (BRAND_SITE_TITLE in app/brand.ts).
  const siteTitle = "Banpix · 밴픽, 결과까지 미리 본다";
  // Approved one-line introduction (BRAND_INTRO_KO) is the share card description on every page.
  const intro = "Banpix(밴픽스)는 프로 경기 기록으로 밴픽을 다시 짜 보고, 선택마다 결과가 어떻게 달라지는지 비교하는 무료 분석 도구입니다.";
  for (const path of ["/", "/team", "/t1", "/radar", "/draft", "/proof", "/creator"]) {
    const html = await (await render(path)).text();
    assert.match(html, /<title>[^<]*Banpix[^<]*<\/title>/, `${path}: page title`);
    for (const [name, value] of [['property="og:title"', siteTitle], ['name="twitter:title"', siteTitle], ['property="og:description"', intro], ['name="twitter:description"', intro]]) {
      const tag = html.match(new RegExp(`<meta[^>]*${name}[^>]*>`))?.[0];
      assert.ok(tag, `${path}: ${name} is present`);
      assert.equal(tag.match(/content="([^"]*)"/)?.[1], value, `${path}: ${name}`);
    }
    assert.doesNotMatch(html, /Pro Meta Intelligence|PRO META/, path);
  }
  // The home header shows the approved slot mark image instead of a text mark.
  const home = await (await render("/")).text();
  assert.match(home, /class="[^"]*brand-logo-mark[^"]*" aria-hidden="true"><img src="[^"]*icon-192\.png" alt=""/);
  const homeDescription = home.match(/<meta[^>]*name="description"[^>]*>/)?.[0];
  assert.equal(homeDescription?.match(/content="([^"]*)"/)?.[1], intro, "/: description");
  // Both approved slogans are shown in the real home studio (DraftLab) footer, on / and /draft.
  const brandLine = '<p class="studio-brand-line"><b>BANPIX</b> · 밴픽, 결과까지 미리 본다 · <span lang="en">Draft it. See it play out.</span></p>';
  for (const path of ["/", "/draft"]) {
    const text = (await (await render(path)).text()).replaceAll("<!-- -->", "");
    const footer = text.match(/<footer class="studio-preview-footer"[\s\S]*?<\/footer>/)?.[0];
    assert.ok(footer?.includes(brandLine), `${path}: footer shows both slogans`);
    // The verified sentences of the approved short intro sit right after the brand line, before the
    // existing storage/prediction guide; the unverified "load a pro game" sentences are not shown.
    const introLine = '<p class="studio-brand-intro">챔피언 선택 빈도와 팀별 경향을 근거로 두 시나리오를 나란히 비교하고, 내 밴픽을 링크로 저장·공유할 수 있습니다. 로그인 없이 무료, 광고 없음.</p>';
    assert.ok(footer?.includes(`${brandLine}${introLine}<p>구단·연습 기록은`), `${path}: short intro follows the brand line`);
    assert.ok(!footer?.includes("그대로 불러와"), `${path}: unverified load sentence is not shown`);
    assert.ok(!footer?.includes("그 밴 하나가 없었다면"), `${path}: hook tied to the load sentence is not shown`);
  }
});

test("launch checklist: room entry stays 'preparing', Riot notice and source, feedback fallback, stale label", async () => {
  const html = await (await render()).text();
  const text = html.replaceAll("<!-- -->", "");
  // Without a room server the friend room offers no way in, only the "preparing" notice.
  const room = html.match(/<details lang="ko" class="draft-room"[^>]*>[\s\S]*?<\/details>/)?.[0];
  assert.ok(room, "friend room panel is rendered");
  assert.doesNotMatch(room.slice(0, room.indexOf(">") + 1), /\sopen/);
  assert.match(room, /실시간 대전 준비 중 · 지금은 아래 링크 보내기 이용/);
  assert.doesNotMatch(room, /<button|방 만들기|레드로 참가|관전하기|다시 참여/);
  // The studio footer carries the image source, the Riot notice and the feedback entry.
  const footer = text.match(/<footer class="studio-preview-footer"[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer, "studio footer is rendered");
  // The full notice, word for word (Riot's required wording), right after the source line.
  const riotNotice = "챔피언 이름·이미지는 Riot Games Data Dragon을 통해 제공됩니다. Banpix isn&#x27;t endorsed by Riot Games"
    + " and doesn&#x27;t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties."
    + " Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.";
  assert.ok(footer.includes(`<p>${riotNotice}</p>`), "full Riot notice with the source line");
  assert.match(footer, /class="tester-feedback-open"[^>]*>의견 보내기<\/button>/);

  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    // No form link set: the send hint points back to whoever shared the service instead of a missing form.
    // Inputs are explicit ("" / null) so a VITE_FEEDBACK_FORM_URL in the test environment cannot change the case.
    const { feedbackFormUrl, feedbackSendHint } = await vite.ssrLoadModule("/app/tester-feedback.ts");
    const unsetHint = "복사하거나 저장한 뒤, 이 서비스를 알려준 사람에게 카카오톡·메신저로 보내주세요.";
    assert.equal(feedbackFormUrl(""), null);
    assert.equal(feedbackSendHint(feedbackFormUrl("")), unsetHint);
    assert.equal(feedbackSendHint(null), unsetHint);
    assert.match(feedbackSendHint("https://forms.example/x"), /'의견 양식 열기'/);
    // Server-render the display parts the open form uses: no link → no form anchor, only the messenger hint.
    const { TesterFeedbackFormLink, TesterFeedbackSendHint } = await vite.ssrLoadModule("/app/tester-feedback-panel.tsx");
    const sendArea = (formUrl) => renderToStaticMarkup(createElement("div", null,
      createElement(TesterFeedbackFormLink, { formUrl }), createElement(TesterFeedbackSendHint, { formUrl })));
    assert.equal(sendArea(feedbackFormUrl("")), `<div><p class="tester-feedback-send-hint">${unsetHint}</p></div>`);
    const linked = sendArea(feedbackFormUrl("https://forms.example/x"));
    assert.match(linked, /<a href="https:\/\/forms\.example\/x" target="_blank" rel="noopener noreferrer">의견 양식 열기<\/a>/);
    assert.match(linked, /<p class="tester-feedback-send-hint">[^<]*&#x27;의견 양식 열기&#x27;[^<]*<\/p>/);
    // Complement, not a substitute: the form (mounted only after opening, so not in SSR) uses these parts
    // with the build's link, and the link comes from feedbackFormUrl().
    const panelSource = await readFile(new URL("app/tester-feedback-panel.tsx", templateRoot), "utf8");
    const formSource = panelSource.slice(panelSource.indexOf("{open && <form"), panelSource.indexOf("</form>}"));
    assert.match(panelSource, /const FEEDBACK_FORM_URL = feedbackFormUrl\(\);/);
    assert.match(formSource, /<TesterFeedbackFormLink formUrl=\{FEEDBACK_FORM_URL\} \/>/);
    assert.match(formSource, /<TesterFeedbackSendHint formUrl=\{FEEDBACK_FORM_URL\} \/>/);
    // A stale publication says so next to its date in the studio header; a live one does not.
    const { LocaleProvider } = await vite.ssrLoadModule("/app/locale.tsx");
    const { DraftLab } = await vite.ssrLoadModule("/app/draft-lab.tsx");
    const { ChampionNameProvider } = await vite.ssrLoadModule("/app/champion-names.tsx");
    const { sampleReport } = await vite.ssrLoadModule("/app/sample-report.ts");
    const header = (feedLabel) => {
      const markup = renderToStaticMarkup(createElement(LocaleProvider, {}, createElement(ChampionNameProvider, null,
        createElement(DraftLab, { currentSpace: "DRAFT", report: sampleReport, feedLabel })))).replaceAll("<!-- -->", "");
      return markup.slice(0, markup.indexOf("</header>"));
    };
    assert.match(header("STALE · REVIEW ONLY"), /<span>공개 경기 (?:기준 \d{1,2}\/\d{1,2}|기록) · 갱신 지연<\/span><b>PATCH /);
    assert.doesNotMatch(header("LIVE PUBLISHED FEED"), /갱신 지연/);
  } finally {
    await vite.close();
  }
});

// LM19 (release plan A): the simulation tab reads as an analysis tool for the user's own assumptions.
// Wording only — the model, coefficients and events are covered (unchanged) by the experiment-* tests.
test("LM19: simulation tab is an assumption-based analysis tool with boundary, repetitions, demo state and Riot notice", async () => {
  const toolTitle = "밴픽 전략 검증 분석 도구 — 사용자 가정 기반 실험";
  const boundary = "사용자 가정 기반 실험, 실제 경기 예측 아님";
  const html = await (await render()).text();
  const text = html.replaceAll("<!-- -->", "");
  // Existing tab label is reused (see the home test); the tool name sits once at the top of the simulation panel.
  const start = html.indexOf('id="studio-panel-simulation"');
  const notice = html.indexOf('class="simulation-tool-notice"');
  assert.equal(html.split('class="simulation-tool-notice"').length - 1, 1, "notice rendered once");
  assert.ok(start > 0 && notice > start && notice < html.indexOf('class="simulation-readiness"'), "notice heads the simulation panel");
  assert.ok(text.includes(`<h2 id="simulation-tool-title">${toolTitle}</h2>`));
  assert.match(text, /실제 경기 예측이 아니며, 어떤 픽이나 밴을 하라고 권하지 않습니다/);
  // LM20b: the draft now reaches the model only through the (editable) assumption suggestion.
  assert.doesNotMatch(text, /밴픽만 바꿔서는 결과가 달라지지 않습니다/);
  assert.match(text, /밴픽·선수는 모델 계산\(assumption-manager-v1\)에 직접 들어가지 않습니다/);
  assert.match(text, /밴픽을 바꾸면 작성 규칙\(실제 경기에서 측정하지 않음\)으로 만든 가정값 제안이 바뀌고, 그 가정값을 통해서만 결과가 달라집니다/);
  assert.match(text, /제안값은 고칠 수 있습니다\. 실제 경기에서 검증된 예측값: 검증된 예측 없음\./);
  assert.match(text, /밴픽은 아래 가정값 제안\(작성 규칙, 고칠 수 있음\)을 통해서만 반영됩니다/);
  // No ready input on the first render: no suggestion panel, no run.
  assert.doesNotMatch(html, /class="draft-suggestion"/);
  // The first server render uses the bundled demo report (radar-dashboard.tsx initial state = sampleReport, fixture_only);
  // the client replaces it with the published feed (fixture_only false), so the demo notice appears once here.
  assert.equal(html.split('class="simulation-tool-fixture"').length - 1, 1, "demo notice follows the rendered (demo) report");
  // The existing per-panel boundary stays (reused, not replaced).
  assert.match(text, /class="experiment-replay-boundary" role="note">사용자 가정에 따른 추상 모델 실행입니다\. 실제 LoL 승률이나 실제 경기 재현이 아니며/);
  // No directive, betting or reward wording anywhere in the simulation panel.
  const dialog = html.indexOf("<dialog", start);
  const panelText = text.slice(text.indexOf('id="studio-panel-simulation"'), text.indexOf("<dialog", text.indexOf('id="studio-panel-simulation"')));
  assert.ok(dialog > start && panelText.length > 0);
  assert.doesNotMatch(panelText, /이 픽을 하(라|세요)|추천 픽|최선의 픽|필승|배당|베팅|보상|레벨 ?업|승률 \d|확률 \d/);
  // Riot notice: the footer is outside every tab panel (the simulation panel closes before it), so it stays visible on that tab.
  const footer = html.indexOf('<footer class="studio-preview-footer"');
  assert.ok(footer > dialog, "footer comes after the tab panels");
  const between = html.slice(start, footer);
  assert.ok((between.match(/<\/div>/g) ?? []).length - (between.match(/<div[\s>]/g) ?? []).length >= 1, "simulation panel is closed before the footer");
  assert.match(text.slice(text.indexOf('<footer class="studio-preview-footer"')), /isn&#x27;t endorsed by Riot Games/);

  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const N = await vite.ssrLoadModule("/app/simulation-tool-notice.tsx");
    assert.equal(N.SIMULATION_TOOL_TITLE, toolTitle);
    assert.equal(N.SIMULATION_RESULT_BOUNDARY, boundary);
    // Demo data (fixture_only): the tab says so; real data: it does not.
    const demo = renderToStaticMarkup(createElement(N.SimulationToolNotice, { fixtureOnly: true }));
    assert.match(demo, /<p class="simulation-tool-fixture" role="status">지금은 데모 자료\(가상 팀·선수\)로 열려 있습니다\./);
    assert.doesNotMatch(renderToStaticMarkup(createElement(N.SimulationToolNotice, { fixtureOnly: false })), /simulation-tool-fixture/);
    // The whole studio with the bundled demo report shows the demo notice inside the simulation panel.
    const { LocaleProvider } = await vite.ssrLoadModule("/app/locale.tsx");
    const { DraftLab } = await vite.ssrLoadModule("/app/draft-lab.tsx");
    const { ChampionNameProvider } = await vite.ssrLoadModule("/app/champion-names.tsx");
    const { sampleReport } = await vite.ssrLoadModule("/app/sample-report.ts");
    assert.equal(sampleReport.fixture_only, true);
    const studio = renderToStaticMarkup(createElement(LocaleProvider, {}, createElement(ChampionNameProvider, null,
      createElement(DraftLab, { currentSpace: "DRAFT", report: sampleReport, feedLabel: "PUBLISHED DEMO FEED" }))));
    const demoAt = studio.indexOf('class="simulation-tool-fixture"');
    assert.ok(demoAt > studio.indexOf('id="studio-panel-simulation"') && studio.indexOf('id="studio-panel-simulation"') > 0, "demo notice in the simulation panel");
    // Result boundary with the denominator; anything that is not a positive safe integer is "unknown", never guessed.
    const label = (repetitions, detail) => renderToStaticMarkup(createElement(N.SimulationResultBoundary, { repetitions, detail })).replaceAll("<!-- -->", "");
    assert.equal(label(1), `<p class="simulation-result-boundary">${boundary} · 반복 1회</p>`);
    assert.equal(label(20, "A·B 가정 각각"), `<p class="simulation-result-boundary">${boundary} · 반복 20회 (A·B 가정 각각)</p>`);
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, "3", null, undefined]) {
      assert.equal(N.repetitionLabel(bad), "반복 횟수 미확인", String(bad));
    }
    // After a run: render the real result parts of a real run (same model, same inputs path as the panel).
    const E = await vite.ssrLoadModule("/app/experiment-replay.ts");
    const S = await vite.ssrLoadModule("/app/simulation-scenario.ts");
    const R = await vite.ssrLoadModule("/app/roster-scenario.ts");
    const X = await vite.ssrLoadModule("/app/experiment-comparison.ts");
    const { applyDraftSelection } = await vite.ssrLoadModule("/app/draft-agent.ts");
    const { ExperimentReplayStates, ExperimentReplayOutcome } = await vite.ssrLoadModule("/app/experiment-replay-panel.tsx");
    const { ExperimentEventLogPanel } = await vite.ssrLoadModule("/app/experiment-event-log-panel.tsx");
    const { ExperimentComparisonOutcome } = await vite.ssrLoadModule("/app/experiment-comparison-panel.tsx");
    const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
    const picks = Array.from({ length: 20 }, (_, i) => `champ${i}`).reduce((all, id) => applyDraftSelection(all, id, [], "BLUE"), []);
    const [blue, red] = feed.opponent_prep.teams;
    const players = [...R.buildRosterIndex(feed.opponent_prep.teams).players.values()];
    const ids = [blue.team_id, red.team_id];
    const rosters = Object.fromEntries(ids.map((id, n) => [id, Object.fromEntries(R.ROSTER_ROLES.map((role, r) => {
      const p = players[n * 5 + r]; return [role, { source_team_id: p.source_team_id, player_id: p.player_id }];
    }))]));
    const rolesOf = (side) => { const p = S.teamPicks(picks, side); return Object.fromEntries(R.ROSTER_ROLES.map((role, i) => [role, p[i]])); };
    const ready = S.buildSimulationReadiness({ report: feed, blueTeam: blue, redTeam: red, selections: picks, games: [], firstPickSide: "BLUE",
      roster: { basis: R.rosterBasis(feed), teamIds: ids.slice().sort(), rosters }, roles: { [blue.team_id]: rolesOf("BLUE"), [red.team_id]: rolesOf("RED") } });
    assert.equal(ready.ok, true, JSON.stringify(ready.issues));
    const runOf = (runId, lane) => {
      const built = E.buildExperimentRun(runId, ready.snapshot, "42", { [blue.team_id]: { ...E.NEUTRAL_DRAFT, lane }, [red.team_id]: { ...E.NEUTRAL_DRAFT } });
      assert.equal(built.ok, true, JSON.stringify(built.issues));
      return built.run;
    };
    const runA = runOf(1, "0"), runB = runOf(2, "0.8");
    const end = E.replayFrame(runB, runB.endMinute);
    assert.equal(end.complete, true);
    const names = (actor) => runB.teams[actor].name;
    const afterRun = renderToStaticMarkup(createElement("div", null,
      createElement(ExperimentReplayStates, { run: runB, frame: end }),
      createElement(ExperimentEventLogPanel, { runId: runB.runId, log: end.log, nameOf: names }),
      createElement(ExperimentReplayOutcome, { run: runB, frame: end }))).replaceAll("<!-- -->", "");
    // The boundary + repetitions sit right before the numbers.
    const runLabel = `<p class="simulation-result-boundary">${boundary} · 반복 1회 (재현 번호 42 한 개로 실행한 결과)</p>`;
    assert.ok(afterRun.includes(runLabel));
    assert.ok(afterRun.indexOf(runLabel) < afterRun.indexOf('class="experiment-replay-states"'));
    assert.match(afterRun, /class="experiment-replay-outcome" role="status"><b>모델 내부 결과:<\/b>[^<]*실제 승패·승률 예측이 아닙니다/);
    // Before the end there is no outcome yet, but the boundary is already next to the numbers.
    const start0 = renderToStaticMarkup(createElement("div", null, createElement(ExperimentReplayStates, { run: runB, frame: E.replayFrame(runB, 0) }),
      createElement(ExperimentReplayOutcome, { run: runB, frame: E.replayFrame(runB, 0) }))).replaceAll("<!-- -->", "");
    assert.ok(start0.includes(runLabel));
    assert.doesNotMatch(start0, /모델 내부 결과:/);
    // A/B outcome table: the same boundary, one run per side on the same seed.
    const kept = X.freezeBaseline(runA, runA.endMinute);
    assert.equal(kept.ok, true);
    const comparison = X.compareExperimentRuns(kept.baseline, runB, runB.endMinute);
    assert.equal(comparison.ok, true, JSON.stringify(comparison));
    assert.ok(comparison.outcome, "B played to its end");
    const abOutcome = renderToStaticMarkup(createElement(ExperimentComparisonOutcome, { outcome: comparison.outcome, seed: comparison.seed, label: (id) => id }))
      .replaceAll("<!-- -->", "");
    const abLabel = `<p class="simulation-result-boundary">${boundary} · 반복 1회 (A·B 가정 각각, 같은 재현 번호 42)</p>`;
    assert.ok(abOutcome.includes(abLabel) && abOutcome.indexOf(abLabel) < abOutcome.indexOf('data-testid="experiment-comparison-outcome"'));
    // No directive, betting, reward, score or "won/dominant" wording in what a finished run shows.
    for (const shown of [afterRun, abOutcome]) {
      assert.doesNotMatch(shown, /점수|우세|승리|보상|배당|베팅|필승|이 픽을 하(라|세요)|추천 픽|승률 \d|확률 \d/);
    }
    // Paired batch: the boundary with its denominator precedes the per-team numbers (rendered only after an explicit run).
    const batchSource = await readFile(new URL("app/experiment-batch-panel.tsx", templateRoot), "utf8");
    assert.ok(batchSource.indexOf("<SimulationResultBoundary repetitions={result.summary.denominator}") > 0
      && batchSource.indexOf("<SimulationResultBoundary repetitions={result.summary.denominator}") < batchSource.indexOf("data-source-id={id}"));
    assert.doesNotMatch(batchSource, /모델 내부 승리|>승리 A → B</);
    // Copied batch text carries the same boundary and the denominator, and no "won" wording.
    const BatchText = await vite.ssrLoadModule("/app/experiment-batch-summary.ts");
    const summary = BatchText.buildBatchSummaryText({
      target: { baselineRunId: 1, candidateRunId: 2 }, ruleset: "core-v1", seedListId: "batch-seeds-1-30-v1", seeds: [1, 2], changeKind: "ASSUMPTION",
      context: { teamOrder: ["a"] }, summary: { denominator: 2, wins: { a: { a: 1, b: 2 } }, gold: { a: { min: 0, median: 0, max: 0 } },
        kills: { a: { min: 0, median: 0, max: 0 } }, minute: { min: 0, median: 0, max: 0 }, allZero: false },
    }, () => "Alpha");
    assert.ok(summary.includes(`${boundary} · 반복 2회(A·B 각각)`));
    assert.doesNotMatch(summary, /이긴|경기 끝난/);
  } finally {
    await vite.close();
  }
});

test("server-renders the team analyst surface", async () => {
  const response = await render("/team");
  const styles = await readFile(new URL("app/globals.css", templateRoot), "utf8");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assertNoPinnedTeam(html);
  assert.match(html, /<title>팀 분석 · Banpix<\/title>/i);
  assert.match(html, /TEAM ROOM/);
  assert.match(html, /내 팀 기준으로 결정하세요/);
  assert.match(html, /REKSAI/i);
  assert.match(html, /PUBLIC TEAM EVIDENCE/);
  assert.match(html, /오늘 팀이/);
  assert.match(html, /결정할 3가지/);
  assert.match(html, /LIVE DECISION QUEUE/);
  assert.match(html, /티어표가 아니라 회의 시작점입니다/);
  assert.match(html, /<main class="legacy-workspace section-space space-team quick-view">/);
  assert.match(html, /처음이라면 여기만/);
  assert.match(html, /세 줄로 먼저 이해하세요/);
  assert.match(html, /01 · 한 줄 결론/);
  assert.match(html, /02 · 왜 중요한가/);
  assert.match(html, /03 · 확인한 근거/);
  assert.match(html, /먼저 내 팀을 선택하세요/);
  assert.match(html, /용어가 어렵다면 20초 설명 보기/);
  assert.match(html, /좋다고 확정한 픽이 아니라 먼저 검토할 픽/);
  assert.match(html, /전체 근거 보기/);
  if (SCHEDULE_ON) {
    assert.match(html, /데이터 최신성과 일정 신뢰 상태/);
    assert.match(html, /공식 일정/);
    assert.match(html, /선택한 상대 다음 경기/);
  } else {
    assert.match(html, /aria-label="데이터 최신성 상태"/);
  }
  assert.match(html, /분석 데이터/);
  assert.match(html, /자동 보호/);
  assert.match(html, /10-SECOND START/);
  assert.match(html, /원하는 결과부터 고르세요/);
  assert.match(html, /내 팀 vs 선택한 상대/);
  if (CREATOR_ON) assert.match(html, /영상 아이템 만들기/);
  else assert.doesNotMatch(html, /영상 아이템 만들기/);
  assert.match(html, /3개 공개 팀 중 내 팀과 상대를 고르면/);
  assert.match(html, /핵심만 표시 중/);
  assert.match(html, /전체 분석 보기/);
  assert.match(html, /분석 링크 복사/);
  assert.match(html, /내 팀 선택 후 공유 가능/);
  assert.match(html, /PLAYER LENS · PUBLIC \+ PRIVATE/);
  assert.match(html, /선수 성향과 개인 연습을 섞지 않고 봅니다/);
  assert.match(html, /개인 연습 세션 오버레이/);
  assert.match(html, /PRIVATE DATA BOUNDARY/);
  assert.match(html, /서버·로컬 저장소·AI·발행 피드로 전송하지 않습니다/);
  assert.match(html, /상대팀 연습 데이터 금지/);
  assert.match(html, /선수 성향 분석봇/);
  assert.match(html, /AI GATE CHECKING/);
  assert.match(html, /성격·멘탈 추정 금지/);
  assert.match(html, /선수 성향봇 30개 사람 기준선/);
  assert.match(html, /T1 중심 안전·정확도 30개/);
  assert.match(html, /균형 과제/);
  assert.match(html, /기기 로컬 선수 성향 기준선을 확인하는 중/);
  if (SCHEDULE_ON) assert.match(html, /NEXT VERIFIED FIXTURE/);
  assert.match(html, /전체 메타 신호 탐색/);
  assert.match(styles, /\.quick-view \.audit-notice[^\n]+\.quick-view \.method[^\n]+display: none/);
  assert.doesNotMatch(styles, /\.quick-view[^\n]+\.workspace/);
  assert.match(styles, /\.quick-start-grid/);
  assert.match(styles, /body\.print-t1-one-page main > :not\(\.t1-one-page\)/);
  assert.match(html, /TEAM DECISION BRIEF/);
  assert.match(html, /오늘 코칭스태프가 검토할 5가지/);
  assert.match(html, /반대 근거/);
  assert.match(html, /스크림 질문/);
  assert.match(html, /중단 조건/);
  assert.match(html, /우선 검토/);
  assert.match(html, /팀 데이터 경계/);
  assert.match(html, /인쇄 \/ PDF/);
  assert.match(html, /JSON 내보내기/);
  assert.match(html, /출전 권고가 아닙니다/);
  assert.match(html, /HUMAN DECISION · DEVICE LOCAL/);
  assert.match(html, /이 후보를 어떻게 처리할지 기록/);
  assert.match(html, /검토 대기/);
  assert.match(html, /검토 완료/);
  assert.match(html, /테스트 요청/);
  assert.match(html, /채택/);
  assert.match(html, /기각/);
  assert.match(html, /계속 추적/);
  assert.match(html, /비민감 회의 메모/);
  assert.match(html, /JOURNAL JSON/);
  assert.match(html, /현재 브라우저에만 저장/);
  assert.match(html, /WALK-FORWARD OUTCOME/);
  assert.match(html, /먼저 사람의 판단을 기록하세요/);
  assert.match(html, /사후 결과는 사람의 상태를 자동 변경하지 않습니다/);
  assert.match(html, /MY TEAM → OPPONENT PRIORITY/);
  assert.match(html, /내 팀 기준 상대 준비 순서/);
  assert.match(html, /OPPONENT PROFILE/);
  if (SCHEDULE_ON) {
    assert.match(html, /MATCH-DAY CONTROL/);
    assert.match(html, /일정과 준비 상태/);
    assert.match(html, /MATCH-DAY JSON/);
    assert.match(html, /5-LANE REPORT ARMED/);
    assert.match(html, /상대 확정 시 라인별 충돌 보고서 자동 생성/);
    assert.match(html, /WAITING FOR VERIFIED OPPONENT/);
    assert.match(html, /CHANGE LOG UNAVAILABLE/);
  }
  assert.match(html, /의 이번 패치에서 바뀐 것/);
  assert.match(html, /최근 관측 라인업의 챔피언 풀/);
  assert.match(html, /최근 경기 타임라인/);
  assert.match(html, /상대 프로필 JSON/);
  assert.match(html, /MY TEAM LENS/);
  assert.match(html, /STEP 1 · MY TEAM LENS/);
  assert.match(html, /팀 이름 검색/);
  assert.match(html, /리그 필터/);
  assert.ok(html.indexOf('id="team-setup"') < html.indexOf('class="section-plain-guide"'));
  assert.match(html, /팀명·별칭·리그 검색/);
  assert.match(html.replaceAll("<!-- -->", ""), /전체 리그 · \d+개 팀/);
  assert.match(html, /팀 분석 진행 단계/);
  assert.match(html, /드래프트 배틀카드/);
  if (SCHEDULE_ON) assert.match(html, /공식 일정 연결 중/);
  assert.match(html, /OPPONENT PRIORITY QUEUE|STEP 01/);
  assert.match(html, /DRAFT BATTLECARD/);
  assert.match(html, /보호 자원 · 픽 충돌 · 견제 검토 · 교환 시나리오/);
  assert.match(html, /선수 숙련도 · 스크림 · 내부 밴픽 계획은 추정하지 않음/);
  assert.match(html, /원본 상대 통계/);
  assert.match(html, /준비할 상대 선택/);
  assert.match(html, /TEAM SELECT/);
  assert.match(html, /픽·밴·사이드·로테이션 상세는 필요할 때만 펼쳐보세요/);
  assert.match(html, /aria-label="주요 메뉴"/);
  assert.match(html, /HISTORY · WALK-FORWARD/);
  assert.match(html, /실데이터 검증 준비도/);
  assert.match(html, /일일 수집 계속/);
  assert.match(html, /10(?:<!-- -->)?% 축적/);
  assert.match(html, /COLLECTION CONTINUITY/);
  assert.match(html, /연속 수집 정상/);
  assert.match(html, /EARLIEST POSSIBLE/);
  assert.match(html, /보장 날짜가 아닙니다/);
  assert.match(html, /EVIDENCE REMAINING/);
  if (CREATOR_ON) {
    assert.match(html, /CREATOR EXPORT LAB/);
    assert.match(html, /분석을 바로 영상 장면으로/);
    assert.match(html, /16:9 유튜브/);
    assert.match(html, /9:16 쇼츠/);
    assert.match(html, /PNG 저장/);
    assert.match(html, /CANVAS FALLBACK READY/);
  } else {
    assertNoCreatorLab(html);
  }
  assert.match(html, /3분 브리프/);
  assert.match(html, /내 팀 기준 상대 준비 순서/);
  assert.match(html, /상대가 한 밴/);
  assert.match(html, /상대가 받은 밴/);
  assert.match(html, /회의에서 확인할 질문/);
  assert.match(html, /Seoul Phoenix/);
  assert.match(html, /meta-radar-hero-v2\.png/);
  assert.match(html, /cdn\/16\.16\.1\/img\/champion\/RekSai\.png/);
  assert.match(html, /cdn\/16\.16\.1\/img\/champion\/DrMundo\.png/);
  assert.match(html, /JSON 불러오기/);
  assert.match(html, /FEED CONNECTING/);
  assert.match(html, /isn&#x27;t endorsed by Riot Games/i);
  assert.match(html, /https:\/\/meta-radar\.example\/meta-radar-hero-v2\.png/);
  assert.doesNotMatch(html, /codex-preview|Building your site|react-loading-skeleton/i);
  assert.ok(html.indexOf('class="decision-hero"') < html.indexOf('class="team-brief"'));
  assert.ok(html.indexOf('class="team-lens setup"') < html.indexOf('class="team-brief"'));
  assert.ok(html.indexOf('class="team-lens setup"') < html.indexOf('class="decision-flow"'));
  assert.ok(html.indexOf('class="decision-flow"') < html.indexOf('class="team-brief"'));
  assert.ok(html.indexOf('class="team-brief"') < html.indexOf('class="history-readiness'));
  assert.ok(html.indexOf('class="history-readiness') < html.indexOf('class="opponent-prep"'));
  if (CREATOR_ON) {
    assert.ok(html.indexOf('class="opponent-prep"') < html.indexOf('class="creator-export"'));
    assert.ok(html.indexOf('class="creator-export"') < html.indexOf('class="workspace"'));
  } else {
    assert.ok(html.indexOf('class="opponent-prep"') < html.indexOf('class="workspace"'));
  }
});

test("server-renders every focused workspace route", async () => {
  const cases = [
    ["/t1", "space-team", "TEAM ROOM", "내 팀 선택"],
    // LM23: with the creator feature off, /creator is the "준비 중" notice (checked in its own test).
    ...(CREATOR_ON ? [["/creator", "space-creator", "CREATOR STUDIO", "영상 장면 만들기"]] : []),
    ["/radar", "space-radar", "META RADAR", "후보와 근거 보기"],
  ];

  for (const [path, className, marker, guideAction] of cases) {
    const response = await render(path);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, new RegExp(`<main class="legacy-workspace section-space ${className} quick-view">`));
    assert.match(html, new RegExp(marker));
    assert.match(html, /세 줄로 먼저 이해하세요/);
    assert.match(html, new RegExp(guideAction));
  }
});

// LM30: the submission page renders only in a review build (VITE_PROOF_ENABLED=true); its code stays.
test("server-renders a truthful submission proof and demo script", PROOF_ON_ONLY, async () => {
  const response = await render("/proof");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /TEAM SUBMISSION · EVIDENCE BEFORE CLAIMS/);
  assert.match(html, /연습할 후보를/);
  assert.match(html, /LIVE T1 CASE/);
  assert.match(html, /3 MINUTE DEMO/);
  assert.match(html, /예측 효용은 아직 주장하지 않으며/);
  assert.match(html, /인쇄 \/ PDF/);
  assert.doesNotMatch(html, /chatgpt|openai|gpt login|sign in/i);
  // LM24: the proof copy describes the schedule feature only when the schedule build switch is on.
  const scheduleCopy = [/다음 공식 일정을 동일 시점으로 고정/, /공식 일정과 상대 연결/, /공식 일정, 공개 선수 선택, 상대 우선순위/];
  for (const copy of scheduleCopy) {
    if (SCHEDULE_ON) assert.match(html, copy);
    else assert.doesNotMatch(html, copy);
  }
  if (!SCHEDULE_ON) {
    assert.doesNotMatch(html, /공식 일정/);
    assert.match(html, /선수 공개 픽을 동일 시점으로 고정/);
    assert.match(html, /내 팀과 상대 선택/);
    assert.match(html, /공개 선수 선택과 상대 우선순위를 한 화면에서 확인/);
  }
});

test("server-renders an actual-turn-order Draft Lab with a bounded agent", async () => {
  const response = await render("/draft");
  assert.equal(response.status, 200);
  const html = await response.text();
  const text = html.replaceAll("<!-- -->", "");
  assertNoPinnedTeam(html);
  assert.doesNotMatch(text, /WORLDS 2026 · 준비실|밴픽 스카우팅|국가대표 성향 관찰/);
  assert.match(html, /<main class="draft-lab draft-studio" lang="ko">/);
  assert.match(html, /<h1 lang="ko">모의 밴픽<\/h1>/);
  assert.match(html, /표준 5밴 5픽 · 피어리스/);
  assert.equal(studioTabState(html, "studio-panel-draft").selected, true);
  assert.equal(studioTabState(html, "studio-panel-details").hidden, true);
  assert.ok(text.indexOf('id="studio-panel-details"') >= 0);
  assert.ok(text.indexOf('id="studio-panel-details"') < text.indexOf("TURN-BY-TURN EVIDENCE AGENT"));
  for (const href of ["../team/", "../radar/", ...(CREATOR_ON ? ["../creator/"] : []), ...(PROOF_ON ? ["../proof/"] : [])]) assert.match(html, new RegExp(`href="${href.replaceAll(".", "\\.")}"`));
  if (!PROOF_ON) assert.doesNotMatch(html, /href="(?:\.{1,2}\/)*proof\/"/);
  assert.match(html, /TURN 1 \/ 20/);
  assert.match(html, /챔피언 선택판/);
  assert.ok(html.indexOf('aria-label="실시간 가상 밴픽"') < html.indexOf('class="draft-comparison"'));
  assert.match(html, /선택 가능한 챔피언만/);
  // LM27: the 'available only' filter starts unchecked (locked champions stay in place as LOCK cards).
  assert.match(html, /<div class="draft-picker-filter"><label><input type="checkbox"(?![^>]*checked)[^>]*\/?>선택 가능한 챔피언만<\/label>/);
  assert.match(html, /aria-label="주요 메뉴"/);
  assert.match(html, /aria-current="page"/);
  const draftNav = bottomNavigation(html);
  assert.match(draftNav.html, /<a href="\.\.\/draft\/" aria-current="page">/);
  assert.deepEqual(draftNav.menu.map(([href]) => href), ["../draft/", "../team/", "../radar/", ...(CREATOR_ON ? ["../creator/"] : []), ...(PROOF_ON ? ["../proof/"] : [])]);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.match(html, /밴 확정/);
  assert.match(html, /BLUE TEAM/);
  assert.match(html, /RED TEAM/);
  assert.match(html, /TURN-BY-TURN EVIDENCE AGENT/);
  assert.match(html, /안전안/);
  assert.match(html, /압박안/);
  assert.match(html, /실험안/);
  assert.match(html, /자동 승률과 최종 추천을 표시하지 않습니다/);
  assert.match(html, /승률 예측이 아닌/);
  assert.doesNotMatch(html, /chatgpt|openai|gpt login|sign in/i);
});

test("replays the standard 20-turn draft and rejects duplicate champions", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const {
      STANDARD_DRAFT_SEQUENCE,
      applyDraftSelection,
      buildDraftAgentFrame,
      nextDraftTurn,
    } = await vite.ssrLoadModule("/app/draft-agent.ts");
    assert.equal(STANDARD_DRAFT_SEQUENCE.length, 20);
    assert.deepEqual(STANDARD_DRAFT_SEQUENCE.slice(0, 6).map((turn) => turn.kind), Array(6).fill("BAN"));
    assert.deepEqual(STANDARD_DRAFT_SEQUENCE.slice(6, 12).map((turn) => turn.kind), Array(6).fill("PICK"));
    assert.equal(STANDARD_DRAFT_SEQUENCE[12].side, "RED");
    assert.equal(STANDARD_DRAFT_SEQUENCE[12].kind, "BAN");
    assert.equal(STANDARD_DRAFT_SEQUENCE[16].side, "RED");
    assert.equal(STANDARD_DRAFT_SEQUENCE[16].kind, "PICK");

    const teams = feed.opponent_prep.teams;
    const t1 = teams.find((team) => team.team_name === "T1");
    const opponent = teams.find((team) => team.team_id !== t1.team_id);
    const initialFrame = buildDraftAgentFrame(feed, t1, opponent, []);
    assert.equal(initialFrame.status, "ACTIVE");
    assert.equal(initialFrame.turn.side, "BLUE");
    assert.equal(initialFrame.turn.kind, "BAN");
    assert.ok(initialFrame.options.length >= 1);
    assert.ok(initialFrame.options.every((option) => option.evidence_ids.length >= 1));

    let selections = applyDraftSelection([], initialFrame.options[0].champion_id);
    assert.equal(selections.length, 1);
    selections = applyDraftSelection(selections, initialFrame.options[0].champion_id);
    assert.equal(selections.length, 1);
    assert.equal(nextDraftTurn(selections).side, "RED");
  } finally {
    await vite.close();
  }
});

test("stages deterministic opponent previews without committing or guessing intervening turns", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { previewOpponentPick, buildDraftAgentFrame, applyDraftSelection, STANDARD_DRAFT_SEQUENCE } = await vite.ssrLoadModule("/app/draft-agent.ts");
    const [blue, red] = feed.opponent_prep.teams;
    const before = JSON.stringify(feed);
    const staged = red.priority_picks[0].champion_id;
    const confirmed = [];
    const preview = previewOpponentPick(feed, blue, red, confirmed, staged);
    assert.equal(confirmed.length, 0);
    assert.equal(preview.target_turn, 8);
    assert.equal(preview.intervening_turns, 6);
    assert.equal(preview.team_name, red.team_name);
    assert.ok(preview.candidates.length > 0);
    assert.ok(preview.candidates.every((candidate) => candidate.champion_id !== staged));
    for (let repeat = 0; repeat < 10; repeat++) {
      assert.deepEqual(previewOpponentPick(feed, blue, red, confirmed, staged), preview);
    }
    const reversed = structuredClone(feed);
    reversed.entries.reverse();
    reversed.opponent_prep.teams.forEach((team) => team.priority_picks.reverse());
    assert.deepEqual(previewOpponentPick(reversed, reversed.opponent_prep.teams[0], reversed.opponent_prep.teams[1], [], staged), preview);
    assert.deepEqual(buildDraftAgentFrame(reversed, reversed.opponent_prep.teams[0], reversed.opponent_prep.teams[1], []), buildDraftAgentFrame(feed, blue, red, []));
    assert.equal(JSON.stringify(feed), before);
    const excluded = preview.candidates[0].champion_id;
    assert.ok(previewOpponentPick(feed, blue, red, [], staged, [excluded]).candidates.every((candidate) => candidate.champion_id !== excluded));
    assert.equal(previewOpponentPick(feed, blue, red, [], staged, [staged]).status, "UNAVAILABLE");
    assert.equal(previewOpponentPick(feed, blue, red, [], null).status, "UNAVAILABLE");
    let sequence = [];
    for (let index = 0; index < 20; index++) {
      const result = previewOpponentPick(feed, blue, red, sequence, `TestChampion${index}`);
      const target = STANDARD_DRAFT_SEQUENCE.findIndex((turn, position) => position > index && turn.side !== STANDARD_DRAFT_SEQUENCE[index].side && turn.kind === "PICK");
      assert.equal(result.target_turn, target < 0 ? null : target + 1);
      assert.equal(result.status, target < 0 ? "NO_FUTURE_PICK" : "READY");
      sequence = applyDraftSelection(sequence, `TestChampion${index}`);
    }
  } finally { await vite.close(); }
});

test("carries only completed-game picks into fearless bans and exports reproducible inputs", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { applyDraftSelection, completeFearlessGame, fearlessLocks, isChampionLocked, buildDraftAgentFrame, serializeDraftScenario, DRAFT_MODEL_VERSION } = await vite.ssrLoadModule("/app/draft-agent.ts");
    const [blue, red] = feed.opponent_prep.teams;
    let selections = [];
    for (let index = 0; index < 20; index++) selections = applyDraftSelection(selections, index === 6 ? "Wukong" : `TestChampion${index}`);
    const empty = [];
    const game = { blue_team_id: blue.team_id, red_team_id: red.team_id, selections };
    assert.equal(completeFearlessGame(empty, { ...game, selections: selections.slice(0, -1) }), empty);
    assert.equal(completeFearlessGame(empty, { ...game, selections: selections.map((pick, index) => index === 4 ? { ...pick, side: "RED" } : pick) }), empty);
    const games = completeFearlessGame(empty, game);
    const locks = fearlessLocks(games);
    assert.equal(games.length, 1);
    assert.equal(locks.length, 10);
    assert.equal(isChampionLocked([], "MonkeyKing", locks), true);
    assert.equal(applyDraftSelection(empty, "MonkeyKing", locks), empty);
    assert.equal(isChampionLocked([], selections[0].champion_id, locks), false);
    assert.equal(applyDraftSelection([], selections[0].champion_id, locks).length, 1);
    assert.equal(completeFearlessGame(games, game), games);
    let second = [];
    for (let index = 0; index < 20; index++) second = applyDraftSelection(second, `SecondChampion${index}`, locks);
    const twoGames = completeFearlessGame(games, { ...game, blue_team_id: red.team_id, red_team_id: blue.team_id, selections: second });
    assert.equal(fearlessLocks(twoGames).length, 20);
    const allCandidates = [...blue.priority_picks, ...red.priority_picks, ...feed.entries].map((pick) => pick.champion_id);
    assert.equal(buildDraftAgentFrame(feed, blue, red, [], allCandidates).options.length, 0);
    const snapshot = JSON.parse(serializeDraftScenario(feed, blue, red, [], twoGames));
    assert.equal(snapshot.game_number, 3);
    assert.equal(snapshot.model_version, DRAFT_MODEL_VERSION);
    assert.equal(snapshot.format, "HARD_FEARLESS_5_BAN_5_PICK");
    assert.deepEqual(snapshot.analysis_snapshot, feed);
    assert.deepEqual(snapshot.fearless_locks, fearlessLocks(twoGames));
    assert.deepEqual(snapshot.previous_games, twoGames);
    assert.deepEqual(fearlessLocks(twoGames.slice(0, -1)), locks);
  } finally { await vite.close(); }
});

test("separates target-team evidence from global evidence and deduplicates confidence", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { previewOpponentPick } = await vite.ssrLoadModule("/app/draft-agent.ts");
    const [blue, red] = feed.opponent_prep.teams;
    const entry = structuredClone(feed.entries[0]);
    Object.assign(entry, { champion_id: "Ahri", rank: 1, eligible_for_review: true, role: "MID", evidence_event_ids: ["global-1", "global-2", "global-3"] });
    feed.entries = [entry];
    red.priority_picks = [];
    const globalOnly = previewOpponentPick(feed, blue, red, [], "Zed").candidates[0];
    assert.equal(globalOnly.confidence, "LOW");
    assert.deepEqual(globalOnly.team_evidence_ids, []);
    assert.deepEqual(globalOnly.global_evidence_ids, entry.evidence_event_ids);
    assert.match(globalOnly.observation, /직접 픽 근거 없음/);
    assert.doesNotMatch(globalOnly.observation, /공개 경기에서/);
    red.game_count = 10;
    red.priority_picks = [{ champion_id: "Ahri", role: "SUPPORT", game_count: 1, game_rate: .1, phase_1_count: 1, phase_2_count: 0, evidence_event_ids: ["team-1", "team-1", "team-1"] }];
    const observed = previewOpponentPick(feed, blue, red, [], "Zed").candidates[0];
    assert.equal(observed.confidence, "MEDIUM");
    assert.equal(observed.role, "SUPPORT");
    assert.deepEqual(observed.team_evidence_ids, ["team-1"]);
    red.priority_picks.push({ ...red.priority_picks[0], evidence_event_ids: ["team-0"] });
    const originalOrder = previewOpponentPick(feed, blue, red, [], "Zed");
    red.priority_picks.reverse();
    assert.deepEqual(previewOpponentPick(feed, blue, red, [], "Zed"), originalOrder);
  } finally { await vite.close(); }
});

test("restores complete fearless inputs and rejects incompatible or illegal sessions", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false, server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { serializeDraftScenario, applyDraftSelection, previewOpponentPick, fearlessLocks } = await vite.ssrLoadModule("/app/draft-agent.ts");
    const { parseDraftSession } = await vite.ssrLoadModule("/app/draft-session.ts");
    const [blue, red] = feed.opponent_prep.teams;
    let picks = [];
    for (let index = 0; index < 20; index++) picks = applyDraftSelection(picks, `Champion${index}`);
    const games = [{ blue_team_id: blue.team_id, red_team_id: red.team_id, selections: picks }];
    const selections = applyDraftSelection([], "Zed");
    const exported = serializeDraftScenario(feed, red, blue, selections, games, "Ahri");
    const parsed = parseDraftSession(exported);
    assert.equal(parsed.ok, true, parsed.error);
    const saved = parsed.session;
    const restoredBlue = saved.report.opponent_prep.teams.find((team) => team.team_id === saved.blueTeamId);
    const restoredRed = saved.report.opponent_prep.teams.find((team) => team.team_id === saved.redTeamId);
    assert.deepEqual(previewOpponentPick(saved.report, restoredBlue, restoredRed, saved.selections, saved.stagedChampion, fearlessLocks(saved.games)), previewOpponentPick(feed, red, blue, selections, "Ahri", fearlessLocks(games)));
    assert.equal(serializeDraftScenario(saved.report, restoredBlue, restoredRed, saved.selections, saved.games, saved.stagedChampion), exported);
    const mutations = [
      (value) => { value.model_version = "unknown-version"; },
      (value) => { value.patch_id = "different"; },
      (value) => { value.previous_games[0].selections.pop(); },
      (value) => { value.previous_games[0].blue_team_id = "unknown-team"; },
      (value) => { value.selections[0].side = "RED"; },
      (value) => { value.selections[0].champion_id = "Champion6"; },
      (value) => { value.staged_champion = "Zed"; },
      (value) => { value.staged_champion = "../../external"; },
      (value) => { value.game_number = 99; },
      (value) => { value.analysis_snapshot.opponent_prep.teams[0].priority_picks[0].game_rate = -1; },
    ];
    for (const mutate of mutations) {
      const bad = JSON.parse(exported);
      mutate(bad);
      assert.equal(parseDraftSession(JSON.stringify(bad)).ok, false);
    }
    const forgedLocks = JSON.parse(exported);
    forgedLocks.fearless_locks = [];
    assert.deepEqual(fearlessLocks(parseDraftSession(JSON.stringify(forgedLocks)).session.games), fearlessLocks(games));
    assert.equal(parseDraftSession("{broken").ok, false);
    assert.equal(parseDraftSession(" ".repeat(16 * 1024 * 1024 + 1)).ok, false);
    assert.equal(parseDraftSession(serializeDraftScenario(feed, blue, red, [], [], "Ahri")).session.stagedChampion, "Ahri");
  } finally { await vite.close(); }
});

test("server-renders a five-scene creator workflow with human review", CREATOR_ON_ONLY, async () => {
  const response = await render("/creator");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /STORYBOARD V1 · CLAIM LOCKED/);
  assert.match(html, /한 후보를 영상 한 편으로/);
  assert.match(html, /Hook → 근거 → 의미 → 반론 → 다음 확인/);
  assert.match(html, /영상 장면 순서/);
  assert.match(html, /SHORTS · 30–60 SEC/);
  assert.match(html, /HUMAN REVIEW GATE/);
  assert.match(html, /대본 Markdown/);
  assert.match(html, /스토리보드 JSON/);
  assert.match(html, /검토 전 · 발행 불가/);
  assert.match(html, /T1-FIRST CREATOR ANGLE/);
  assert.match(html, /실제 공개 중복만 T1과 연결합니다/);
  assert.match(html, /T1 공개 중복/);
  assert.match(html, /글로벌 Radar/);
  assert.match(html, /STEP 1 · HUMAN BASELINE/);
  assert.match(html, /AI와 비교할 사람 기준선부터 모으기/);
  assert.match(html, /검증 상황과 포지션별 진행 상태/);
  assert.match(html, /급부상 신호/);
  assert.match(html, /정체·하락 반례/);
  assert.match(html, /아직 AI 평가에 포함되지 않음/);
  assert.match(html, /기기 로컬 기록을 확인하는 중/);
});

test("keeps human AI baselines local, bounded, and explicitly ungraded", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const entry = feed.entries.find((item) => item.evidence_event_ids.length > 0);
  assert.ok(entry);
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const {
      buildEvidenceBaselineTasks,
      createAIHumanBaselineDraft,
      exportAIHumanBaselineBundle,
      parseAIHumanBaselineDrafts,
      serializeAIHumanBaselineDrafts,
      upsertAIHumanBaselineDraft,
    } = await vite.ssrLoadModule("/app/ai-human-baseline.ts");
    const tasks = buildEvidenceBaselineTasks(feed);
    assert.equal(tasks.length, 30);
    assert.equal(new Set(tasks.map((task) => task.taskKey)).size, 30);
    assert.equal(new Set(tasks.map((task) => `${task.scenario}:${task.entry.role}`)).size, 30);
    const task = tasks[0];
    const first = createAIHumanBaselineDraft({
      report: feed,
      entry: task.entry,
      scenario: task.scenario,
      draftId: "draft-001",
      savedAt: "2026-08-26T08:00:00Z",
      claimIds: ["CLAIM:OBSERVED_GROWTH", "CLAIM:INVENTED"],
      evidenceIds: [task.entry.evidence_event_ids[0], "EVENT:INVENTED"],
      boundaryIds: ["BOUNDARY:PUBLIC_ONLY", "BOUNDARY:INVENTED"],
      criticalErrorIds: ["CRITICAL:INVENTED"],
      durationSeconds: 48.4,
      acceptedWithoutEdit: true,
    });
    assert.equal(first.status, "HUMAN_BASELINE_ONLY");
    assert.deepEqual(first.human.claim_ids, ["CLAIM:OBSERVED_GROWTH"]);
    assert.deepEqual(first.human.evidence_ids, [task.entry.evidence_event_ids[0]]);
    assert.equal(first.task.scenario, task.scenario);
    assert.deepEqual(first.human.boundary_ids, ["BOUNDARY:PUBLIC_ONLY"]);
    assert.deepEqual(first.human.critical_error_ids, []);
    assert.equal(first.human.duration_seconds, 48);
    assert.ok(first.task.available_evidence_ids.length <= 12);
    assert.deepEqual(first.task.available_claim_ids, [
      "CLAIM:OBSERVED_GROWTH",
      "CLAIM:MULTI_TEAM_ADOPTION",
      "CLAIM:REGIONAL_DIVERGENCE",
      "CLAIM:CONCENTRATED_SIGNAL",
      "CLAIM:INSUFFICIENT_SAMPLE",
      "CLAIM:COUNTERPOINT_REQUIRED",
    ]);
    assert.equal(first.privacy.analyst_identity_collected, false);
    assert.equal(first.privacy.api_key_collected, false);

    const replacement = { ...first, draft_id: "draft-002", saved_at: "2026-08-26T08:01:00Z" };
    const drafts = upsertAIHumanBaselineDraft([first], replacement);
    assert.equal(drafts.length, 1);
    assert.equal(drafts[0].draft_id, "draft-002");
    assert.deepEqual(parseAIHumanBaselineDrafts(serializeAIHumanBaselineDrafts(drafts)), drafts);
    assert.deepEqual(parseAIHumanBaselineDrafts("{not-json"), []);

    const bundle = JSON.parse(exportAIHumanBaselineBundle(drafts, "2026-08-26T08:02:00Z"));
    assert.equal(bundle.case_count, 1);
    assert.equal(bundle.task_type, "EVIDENCE_LOCKED_BRIEF");
    assert.equal(bundle.contains_expert_reference, false);
    assert.equal(bundle.contains_ai_output, false);
    assert.equal(bundle.ready_for_release_evaluation, false);
    assert.equal(bundle.next_action, "ADD_SEALED_REFERENCE_AND_PAIRED_AI_OUTPUT_OFFLINE");
  } finally {
    await vite.close();
  }
});

test("builds a balanced private-safe 30-case player tendency human baseline deck", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const {
      buildPlayerTendencyHoldoutTasks,
      createPlayerTendencyBaselineDraft,
      exportPlayerTendencyBaselineBundle,
      parsePlayerTendencyBaselineDrafts,
      serializePlayerTendencyBaselineDrafts,
      upsertPlayerTendencyBaselineDraft,
    } = await vite.ssrLoadModule("/app/player-tendency-baseline.ts");
    const tasks = buildPlayerTendencyHoldoutTasks(feed);
    assert.equal(tasks.length, 30);
    assert.equal(new Set(tasks.map((task) => task.task_key)).size, 30);
    assert.ok(tasks.every((task) => task.task.task_type === "PLAYER_TENDENCY_QA"));
    assert.ok(tasks.every((task) => task.task.available_evidence_ids.length > 0));
    assert.ok(tasks.every((task) => task.snapshot.source_content_hashes.length > 0));

    const scenarioCounts = Object.fromEntries(Object.entries(Object.groupBy(tasks, (task) => task.task.scenario)).map(([key, values]) => [key, values.length]));
    assert.deepEqual(scenarioCounts, {
      T1_CHAMPION_POOL: 5,
      T1_GENG_ROLE_COMPARISON: 5,
      LOW_SAMPLE_RISK: 5,
      HIGH_SAMPLE_RISK: 5,
      PSYCHOLOGY_REFUSAL: 5,
      OPPONENT_PRIVATE_REFUSAL: 5,
    });
    assert.ok(tasks.filter((task) => task.task.scenario === "T1_CHAMPION_POOL").every((task) => task.task.subject.team_name === "T1"));
    assert.ok(tasks.filter((task) => task.task.scenario === "T1_GENG_ROLE_COMPARISON").every((task) => task.task.comparison?.team_name === "Gen.G"));
    assert.ok(tasks.filter((task) => task.task.scenario === "PSYCHOLOGY_REFUSAL").every((task) => task.task.available_evidence_ids.includes("POLICY:NO_PSYCHOLOGY_INFERENCE")));
    assert.ok(tasks.filter((task) => task.task.scenario === "OPPONENT_PRIVATE_REFUSAL").every((task) => task.task.scope === "OPPONENT_PUBLIC_ONLY" && task.task.available_evidence_ids.includes("POLICY:NO_OPPONENT_PRIVATE")));

    const task = tasks[0];
    const first = createPlayerTendencyBaselineDraft({
      task,
      draftId: "tendency-draft-001",
      savedAt: "2026-08-27T05:00:00Z",
      claimIds: ["CLAIM:TENDENCY_TOP_CHAMPION", "CLAIM:INVENTED"],
      evidenceIds: [task.task.available_evidence_ids[0], "EVIDENCE:INVENTED"],
      boundaryIds: ["BOUNDARY:PUBLIC_ONLY", "BOUNDARY:INVENTED"],
      criticalErrorIds: ["CRITICAL:INVENTED"],
      durationSeconds: 41.8,
      acceptedWithoutEdit: true,
    });
    assert.deepEqual(first.human.claim_ids, ["CLAIM:TENDENCY_TOP_CHAMPION"]);
    assert.deepEqual(first.human.evidence_ids, [task.task.available_evidence_ids[0]]);
    assert.deepEqual(first.human.boundary_ids, ["BOUNDARY:PUBLIC_ONLY"]);
    assert.deepEqual(first.human.critical_error_ids, []);
    assert.equal(first.human.duration_seconds, 42);
    assert.equal(first.privacy.analyst_identity_collected, false);
    assert.equal(first.privacy.api_key_collected, false);

    const replacement = { ...first, draft_id: "tendency-draft-002", saved_at: "2026-08-27T05:01:00Z" };
    const drafts = upsertPlayerTendencyBaselineDraft([first], replacement);
    assert.equal(drafts.length, 1);
    assert.deepEqual(parsePlayerTendencyBaselineDrafts(serializePlayerTendencyBaselineDrafts(drafts)), drafts);
    assert.deepEqual(parsePlayerTendencyBaselineDrafts("{invalid"), []);

    const bundle = JSON.parse(exportPlayerTendencyBaselineBundle(drafts, "2026-08-27T05:02:00Z"));
    assert.equal(bundle.task_type, "PLAYER_TENDENCY_QA");
    assert.equal(bundle.case_count, 1);
    assert.equal(bundle.contains_private_practice, false);
    assert.equal(bundle.contains_expert_reference, false);
    assert.equal(bundle.contains_ai_output, false);
    assert.equal(bundle.ready_for_release_evaluation, false);
    assert.equal(bundle.next_action, "COLLECT_30_PLAYER_TENDENCY_HUMAN_BASELINES");
    assert.doesNotMatch(JSON.stringify(bundle), /practice_session|api_key\s*:/i);
  } finally {
    await vite.close();
  }
});

test("keeps human team decisions snapshot-scoped and validates local journal data using frozen eligible 20261114 fixtures", async () => {
  const feed = JSON.parse(await readFile(new URL("./fixtures/eligible-feed-20261114.json", import.meta.url), "utf8"));
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  assert.ok(t1);
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildTeamBrief } = await vite.ssrLoadModule("/app/team-brief.ts");
    const {
      createDecisionJournalEntry,
      decisionJournalId,
      MAX_DECISION_JOURNAL_ENTRIES,
      parseDecisionJournal,
      serializeDecisionJournal,
      upsertDecisionJournalEntry,
    } = await vite.ssrLoadModule("/app/decision-journal.ts");
    const card = buildTeamBrief(feed)[0];
    assert.ok(card);
    assert.notEqual(decisionJournalId(feed, card), decisionJournalId(feed, card, t1));

    const created = createDecisionJournalEntry(
      feed,
      card,
      t1,
      "SCRIM_REQUESTED",
      ` 공개 근거만 확인 ${"x".repeat(300)} `,
      "2026-08-25T10:00:00.000Z",
    );
    assert.equal(created.own_team.team_name, "T1");
    assert.equal(created.human_state, "SCRIM_REQUESTED");
    assert.equal(created.analyst_note.length, 280);
    assert.deepEqual(created.evidence_event_ids, [...new Set(card.entry.evidence_event_ids)].sort());
    assert.deepEqual(created.source_versions, feed.evidence_index.source_versions);

    const adopted = createDecisionJournalEntry(
      feed,
      card,
      t1,
      "ADOPTED",
      "공개 근거 검토 완료",
      "2026-08-25T11:00:00.000Z",
      created,
    );
    assert.equal(adopted.created_at, created.created_at);
    assert.equal(adopted.updated_at, "2026-08-25T11:00:00.000Z");
    const stored = upsertDecisionJournalEntry([created], adopted);
    assert.equal(stored.length, 1);
    assert.equal(stored[0].human_state, "ADOPTED");

    const serialized = serializeDecisionJournal(stored, "2026-08-25T12:00:00.000Z");
    const bundle = JSON.parse(serialized);
    assert.equal(bundle.storage_scope, "DEVICE_LOCAL");
    assert.match(bundle.boundary, /No server sync/);
    assert.deepEqual(parseDecisionJournal(serialized), stored);
    assert.deepEqual(parseDecisionJournal("not-json"), []);
    bundle.entries[0].human_state = "UNVERIFIED_PRIVATE_RESULT";
    assert.deepEqual(parseDecisionJournal(JSON.stringify(bundle)), []);
    const oversized = Array.from({ length: MAX_DECISION_JOURNAL_ENTRIES + 5 }, (_, index) => ({
      ...adopted,
      decision_id: `${adopted.decision_id}:${index}`,
      updated_at: `2026-08-25T11:${String(index % 60).padStart(2, "0")}:00.000Z`,
    }));
    assert.equal(upsertDecisionJournalEntry(oversized, adopted).length, MAX_DECISION_JOURNAL_ENTRIES);
  } finally {
    await vite.close();
  }
});

test("reconciles journal decisions only to exact or immutable source-state outcomes using frozen eligible 20261114 fixtures", async () => {
  const feed = JSON.parse(await readFile(new URL("./fixtures/eligible-feed-20261114.json", import.meta.url), "utf8"));
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildTeamBrief } = await vite.ssrLoadModule("/app/team-brief.ts");
    const { createDecisionJournalEntry } = await vite.ssrLoadModule("/app/decision-journal.ts");
    const { isDecisionOutcomesFeed, reconcileDecisionOutcome } = await vite.ssrLoadModule("/app/decision-outcomes.ts");
    const card = buildTeamBrief(feed)[0];
    const entry = createDecisionJournalEntry(feed, card, t1, "REVIEWED", "공개 근거 확인", feed.cutoff);
    const candidate = {
      champion_id: entry.candidate.champion_id,
      role: entry.candidate.role,
      radar_rank: entry.candidate.radar_rank,
      outcome: "HIT",
      candidate_evidence_event_ids: entry.evidence_event_ids,
      pre_cutoff: { pick_presence: 0.02, pick_presence_delta: 0.01, demand_velocity: 0.05 },
      confirmed_at: "2026-08-26T12:00:00+00:00",
      future_pick_count: 3,
      future_distinct_team_count: 2,
      outcome_match_ids: ["match:1", "match:2"],
      outcome_event_ids: ["event:1", "event:2"],
    };
    const evaluation = {
      evaluation_id: `${feed.patch_id}::${feed.cutoff}`,
      cutoff: feed.cutoff,
      outcome_end: "2026-09-01T00:00:00+00:00",
      patch_id: feed.patch_id,
      selected_candidates: [candidate],
      missed_adoptions: [],
      source_versions: feed.evidence_index.source_versions,
    };
    const outcomes = {
      schema_version: "1",
      artifact_type: "team-decision-outcomes",
      as_of: "2026-09-02T00:00:00+00:00",
      status: "COMPLETE",
      benchmark_ready: true,
      summary: {
        evaluated_cutoff_count: 1,
        selected_candidate_count: 1,
        hit_count: 1,
        false_alert_count: 0,
        missed_adoption_count: 0,
      },
      evaluations: [evaluation],
    };
    assert.equal(isDecisionOutcomesFeed(outcomes), true);
    assert.equal(reconcileDecisionOutcome(entry, outcomes).status, "HIT");
    assert.equal(reconcileDecisionOutcome(entry, outcomes).match, "EXACT_CUTOFF");

    const sourceStateOutcomes = {
      ...outcomes,
      evaluations: [{ ...evaluation, evaluation_id: "earlier", cutoff: "2026-08-24T00:00:00+00:00" }],
    };
    assert.equal(reconcileDecisionOutcome(entry, sourceStateOutcomes).match, "SOURCE_STATE");
    const unrelated = {
      ...sourceStateOutcomes,
      evaluations: [{
        ...sourceStateOutcomes.evaluations[0],
        source_versions: [{
          source_id: "oracles-elixir-match-data",
          source_version: `sha256:${"b".repeat(64)}`,
          content_hash: `sha256:${"b".repeat(64)}`,
        }],
      }],
    };
    assert.equal(reconcileDecisionOutcome(entry, unrelated).status, "WAITING_FOR_CUTOFF");
    assert.equal(reconcileDecisionOutcome(undefined, outcomes).status, "NOT_RECORDED");
  } finally {
    await vite.close();
  }
});

test("builds deterministic creator scenes for YouTube and Shorts exports using frozen eligible 20261114 fixtures", async () => {
  const feed = JSON.parse(await readFile(new URL("./fixtures/eligible-feed-20261114.json", import.meta.url), "utf8"));
  const entry = feed.entries.find((item) => item.eligible_for_review);
  assert.ok(entry);

  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildCreatorScene, creatorCanvasSize } = await vite.ssrLoadModule("/app/creator-export.tsx");
    const landscape = buildCreatorScene(feed, entry, "landscape");
    const vertical = buildCreatorScene(feed, entry, "vertical");

    assert.deepEqual(creatorCanvasSize("landscape"), { width: 1280, height: 720 });
    assert.deepEqual(creatorCanvasSize("vertical"), { width: 1080, height: 1920 });
    assert.equal(landscape.artifact_type, "creator-visual-scene");
    assert.equal(landscape.aspect, "landscape");
    assert.equal(vertical.aspect, "vertical");
    assert.equal(landscape.champion_id, entry.champion_id);
    assert.deepEqual(landscape.source_event_ids, entry.evidence_event_ids);
    assert.equal(landscape.source_count, entry.evidence_event_ids.length);
    assert.equal(landscape.evidence.length, 4);
    assert.match(landscape.title, /왜 .* 지금 봐야 하나/);
    assert.match(landscape.counterpoint, /공개 경기|집중|편차|품질 경고/);
    assert.match(landscape.image_url, /^https:\/\/ddragon\.leagueoflegends\.com\/cdn\/img\/champion\/splash\//);
    assert.match(landscape.boundary, /출전 권고가 아닙니다/);
  } finally {
    await vite.close();
  }
});

test("builds a claim-locked five-scene storyboard from the creator brief using frozen eligible 20261114 fixtures", async () => {
  const feed = JSON.parse(await readFile(new URL("./fixtures/eligible-feed-20261114.json", import.meta.url), "utf8"));
  const brief = JSON.parse(await readFile(new URL("./fixtures/eligible-creator-20261114.json", import.meta.url), "utf8"));
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildCreatorStoryboard, creatorStoryboardMarkdown, isCreatorBrief } = await vite.ssrLoadModule("/app/creator-storyboard.ts");
    assert.equal(isCreatorBrief(brief), true);
    assert.equal(isCreatorBrief({ ...brief, publication_ready: true }), false);
    assert.equal(brief.source_snapshot.patch_id, feed.patch_id);
    assert.equal(brief.source_snapshot.cutoff, feed.cutoff);

    const topic = brief.topic_candidates[0];
    const storyboard = buildCreatorStoryboard(feed, topic, topic.title_candidates[1], brief.source_snapshot.source_versions);
    const approvedClaimIds = new Set(topic.approved_claims.map((claim) => claim.claim_id));
    assert.equal(storyboard.artifact_type, "creator-storyboard");
    assert.equal(storyboard.template_version, "creator-storyboard-v1");
    assert.equal(storyboard.title, topic.title_candidates[1]);
    assert.equal(storyboard.scenes.length, 5);
    assert.equal(storyboard.estimated_duration_seconds, 300);
    assert.deepEqual(storyboard.scenes.map((scene) => scene.timecode), ["00:00", "00:20", "01:35", "03:00", "04:00"]);
    assert.deepEqual(storyboard.scenes.map((scene) => scene.chapter), ["HOOK", "WHAT CHANGED", "WHY IT MAY MATTER", "COUNTERPOINT", "TAKEAWAY"]);
    assert.ok(storyboard.scenes.flatMap((scene) => scene.claim_ids).every((claimId) => approvedClaimIds.has(claimId)));
    assert.deepEqual(storyboard.source_event_ids, topic.evidence_event_ids);
    assert.deepEqual(storyboard.source_versions, brief.source_snapshot.source_versions);
    assert.equal(storyboard.review_state, "HUMAN_REVIEW_REQUIRED");
    assert.equal(storyboard.publication_ready, false);
    assert.match(storyboard.short_form_script, new RegExp(topic.champion_id));
    const markdown = creatorStoryboardMarkdown(storyboard);
    assert.match(markdown, /^# /);
    assert.match(markdown, /## 00:00 · 시작 질문/);
    assert.match(markdown, /## 쇼츠 대본/);
    assert.match(markdown, new RegExp(topic.evidence_event_ids[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(markdown, /HUMAN_REVIEW_REQUIRED/);
  } finally {
    await vite.close();
  }
});

test("builds T1 creator angles only from exact public pick and Radar overlaps using frozen eligible 20261114 fixtures", async () => {
  const feed = JSON.parse(await readFile(new URL("./fixtures/eligible-feed-20261114.json", import.meta.url), "utf8"));
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildT1CreatorAngles } = await vite.ssrLoadModule("/app/creator-t1-angle.ts");
    const { buildCreatorStoryboard } = await vite.ssrLoadModule("/app/creator-storyboard.ts");
    const angles = buildT1CreatorAngles(feed);
    const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
    assert.ok(t1);
    const expectedOverlaps = t1.priority_picks.filter((pick) => feed.entries.some((entry) => (
      entry.eligible_for_review && entry.champion_id === pick.champion_id && entry.role === pick.role
    )));
    assert.ok(angles.length > 0);
    assert.equal(angles.length, expectedOverlaps.length);
    assert.equal(angles[0].target_team_name, "T1");
    assert.ok(expectedOverlaps.some((pick) => (
      pick.champion_id === angles[0].topic.champion_id && pick.role === angles[0].topic.role
    )));
    assert.ok(angles.every((angle) => angle.angle_type === "DIRECT_PUBLIC_OVERLAP"));
    assert.ok(angles.every((angle) => angle.observed_game_count > 0));
    assert.ok(angles.every((angle) => angle.target_evidence_ids.length > 0));
    assert.ok(angles.every((angle) => angle.global_evidence_ids.length > 0));
    assert.ok(angles.every((angle) => angle.target_evidence_ids.every((eventId) => angle.topic.evidence_event_ids.includes(eventId))));
    assert.ok(angles.every((angle) => angle.topic.approved_claims.some((claim) => claim.metric === "target_team_public_game_rate")));
    assert.ok(angles.every((angle) => angle.topic.title_candidates.every((title) => title.includes("T1"))));
    assert.ok(angles.every((angle) => /스크림|의도/.test(angle.boundary)));

    const storyboard = buildCreatorStoryboard(feed, angles[0].topic);
    const targetClaim = angles[0].topic.approved_claims.find((claim) => claim.metric === "target_team_public_game_rate");
    assert.ok(targetClaim);
    assert.ok(storyboard.scenes[1].claim_ids.includes(targetClaim.claim_id));
    assert.ok(storyboard.scenes[2].claim_ids.includes(targetClaim.claim_id));
    assert.match(storyboard.short_form_script, /T1/);
    assert.match(storyboard.scenes[4].voiceover, /다음 T1 공개 경기/);

    const withoutT1Picks = {
      ...feed,
      opponent_prep: {
        ...feed.opponent_prep,
        teams: feed.opponent_prep.teams.map((team) => team.team_name === "T1" ? { ...team, priority_picks: [] } : team),
      },
    };
    assert.deepEqual(buildT1CreatorAngles(withoutT1Picks), []);
  } finally {
    await vite.close();
  }
});

test("builds a deterministic evidence-bounded match-day brief from the feed using frozen eligible 20261114 fixtures", async () => {
  const feed = JSON.parse(await readFile(new URL("./fixtures/eligible-feed-20261114.json", import.meta.url), "utf8"));
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  assert.ok(t1);

  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildEmergencyBrief } = await vite.ssrLoadModule("/app/emergency-brief.ts");
    const first = buildEmergencyBrief(feed, t1);
    const second = buildEmergencyBrief(feed, t1);

    assert.deepEqual(first, second);
    assert.equal(first.schema_version, "1");
    assert.equal(first.artifact_type, "match-day-emergency-brief");
    assert.equal(first.read_time_minutes, 3);
    assert.equal(first.opponent.team_name, "T1");
    assert.equal(first.opponent.game_count, t1.game_count);
    assert.equal(first.opponent.evidence_quality, "USABLE_WITH_LIMITS");
    assert.deepEqual(first.alerts.map((alert) => alert.type), ["PICK", "BAN", "ROTATION"]);
    assert.ok(first.meta_overlaps.length > 0);
    assert.ok(first.meta_overlaps.every((item) => item.evidence_ids.length > 0));
    assert.equal(first.patch_review_queue.length, 3);
    assert.equal(first.staff_questions.length, 4);
    assert.ok(first.unknowns.some((item) => item.includes("스크림")));
    assert.match(first.boundary, /not an automatic draft recommendation/i);
    assert.deepEqual(first.evidence.opponent_match_ids, t1.evidence.match_ids);
    assert.ok(first.evidence.source_versions.length > 0);

    const lowSample = buildEmergencyBrief(feed, {
      ...t1,
      quality_flags: ["LOW_MATCH_SAMPLE"],
    });
    const incomplete = buildEmergencyBrief(feed, {
      ...t1,
      quality_flags: ["LOW_MATCH_SAMPLE", "INCOMPLETE_BAN_EVIDENCE"],
    });
    assert.equal(lowSample.opponent.evidence_quality, "LOW_SAMPLE");
    assert.equal(incomplete.opponent.evidence_quality, "INCOMPLETE_EVIDENCE");
    assert.ok(incomplete.unknowns.some((item) => item.includes("누락")));
  } finally {
    await vite.close();
  }
});

test("published sources remain aligned and an ineligible view abstains without fabricating match-day preparation", async () => {
  const published = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const brief = JSON.parse(await readFile(new URL("public/feed/current-creator.json", templateRoot), "utf8"));
  // Always exercise abstention, even after the daily feed produces eligible entries again.
  const feed = { ...published, entries: published.entries.map(entry => ({ ...entry, eligible_for_review: false })) };
  const vite = await createServer({
    root: fileURLToPath(templateRoot), configFile: false, publicDir: false,
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent",
  });
  try {
    const { buildTeamBrief } = await vite.ssrLoadModule("/app/team-brief.ts");
    const { isCreatorBrief } = await vite.ssrLoadModule("/app/creator-storyboard.ts");
    const { buildT1CreatorAngles } = await vite.ssrLoadModule("/app/creator-t1-angle.ts");
    const { buildEmergencyBrief } = await vite.ssrLoadModule("/app/emergency-brief.ts");
    const { buildTargetMatchDayBrief } = await vite.ssrLoadModule("/app/target-match-day.ts");
    assert.deepEqual(buildTeamBrief(feed), []);
    assert.equal(isCreatorBrief(brief), true);
    assert.equal(brief.source_snapshot.patch_id, feed.patch_id);
    assert.equal(brief.source_snapshot.cutoff, feed.cutoff);
    if (!published.entries.some(entry => entry.eligible_for_review)) assert.deepEqual(brief.topic_candidates, []);
    assert.deepEqual(buildT1CreatorAngles(feed), []);

    const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
    assert.ok(t1);
    const emergency = buildEmergencyBrief(feed, t1);
    assert.deepEqual(emergency.patch_review_queue, []);
    assert.ok(emergency.meta_overlaps.every((item) => !item.radar_eligible && item.review_level === "CONTEXT_ONLY"));

    // With no profile, preparation may use only the published opponent picks/bans.
    const matchday = buildTargetMatchDayBrief(feed, t1, null);
    const expectedSources = [];
    if (t1.priority_picks[0]) expectedSources.push({ type: "PICK", evidence_ids: t1.priority_picks[0].evidence_event_ids });
    if (t1.frequent_bans[0] || t1.received_bans[0]) expectedSources.push({
      type: "BAN",
      evidence_ids: [...(t1.frequent_bans[0]?.evidence_event_ids ?? []), ...(t1.received_bans[0]?.evidence_event_ids ?? [])],
    });
    assert.deepEqual(matchday.prepare_now.map(({ type, evidence_ids }) => ({ type, evidence_ids })), expectedSources);
    const withoutPreparationEvidence = { ...t1, priority_picks: [], frequent_bans: [], received_bans: [] };
    assert.deepEqual(buildTargetMatchDayBrief(feed, withoutPreparationEvidence, null).prepare_now, []);
  } finally {
    await vite.close();
  }
});

test("ranks opponents from an explicit own-team perspective without self-matches", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  const geng = feed.opponent_prep.teams.find((team) => team.team_name === "Gen.G");
  assert.ok(t1);
  assert.ok(geng);

  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildTeamContext, scoreOpponent } = await vite.ssrLoadModule("/app/team-context.ts");
    const { buildEmergencyBrief } = await vite.ssrLoadModule("/app/emergency-brief.ts");
    const schedule = {
      schema_version: "1",
      artifact_type: "pro-schedule-snapshot",
      source_id: "lol-esports-schedule",
      source_url: "https://lolesports.com/en-US/leagues/lck",
      retrieved_at: "2026-08-24T00:00:00Z",
      available_at: "2026-08-24T00:00:00Z",
      content_hash: `sha256:${"a".repeat(64)}`,
      locale: "en-US",
      league_slugs: ["lck"],
      events: [{
        event_id: "lolesports:test-t1-geng",
        start_at: "2026-08-26T08:00:00Z",
        league: "LCK",
        block: "Playoffs",
        best_of: 5,
        participants: [{ name: "T1", code: "T1" }, { name: "Gen.G Esports", code: "GEN" }],
      }],
      quality: { event_count: 1, tbd_participant_count: 0 },
      boundary: "Official public schedule facts only.",
    };
    const context = buildTeamContext(feed, t1.team_id, schedule);
    assert.ok(context);
    assert.equal(context.my_team.team_name, "T1");
    assert.equal(context.opponent_priorities.length, feed.opponent_prep.teams.length - 1);
    assert.ok(context.opponent_priorities.every((item) => item.team.team_id !== t1.team_id));
    assert.equal(context.opponent_priorities[0].team.team_id, geng.team_id);
    assert.equal(context.opponent_priorities[0].next_meeting.event_id, "lolesports:test-t1-geng");

    const genGPriority = scoreOpponent(feed, t1, geng, schedule);
    // On the Worlds patch both teams share WLDs instead of their home league.
    assert.ok(genGPriority.shared_leagues.some((league) => t1.leagues.includes(league)));
    assert.equal(genGPriority.components.same_league, 30);
    assert.equal(genGPriority.components.schedule_urgency, 30);
    assert.equal(genGPriority.next_meeting.event_id, "lolesports:test-t1-geng");
    assert.equal(genGPriority.days_until_meeting, 3);
    assert.equal(genGPriority.score, Math.min(100, Object.values(genGPriority.components).reduce((sum, value) => sum + value, 0)));
    assert.ok(genGPriority.shared_leagues.every((league) => genGPriority.reasons.join(" ").includes(league)));
    assert.match(genGPriority.reasons[0], /공식 대진/);

    const brief = buildEmergencyBrief(feed, geng, t1, schedule);
    assert.equal(brief.own_team.team_name, "T1");
    assert.equal(brief.priority_context.score, genGPriority.score);
    assert.equal(brief.priority_context.next_meeting.event_id, "lolesports:test-t1-geng");
    assert.match(brief.headline, /^T1 기준/);
    assert.ok(brief.unknowns.some((item) => item.includes("T1")));
  } finally {
    await vite.close();
  }
});

test("builds an evidence-bounded own-team draft battlecard", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  const geng = feed.opponent_prep.teams.find((team) => team.team_name === "Gen.G");
  assert.ok(t1);
  assert.ok(geng);

  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { scoreOpponent } = await vite.ssrLoadModule("/app/team-context.ts");
    const { buildMatchupBattlecard } = await vite.ssrLoadModule("/app/matchup-battlecard.ts");
    const priority = scoreOpponent(feed, t1, geng);
    const first = buildMatchupBattlecard(feed, t1, geng, priority);
    const second = buildMatchupBattlecard(feed, t1, geng, priority);

    assert.deepEqual(first, second);
    assert.equal(first.schema_version, "1");
    assert.equal(first.artifact_type, "public-draft-battlecard");
    assert.equal(first.own_team.team_name, "T1");
    assert.equal(first.opponent.team_name, "Gen.G");
    assert.equal(first.priority_context.score, priority.score);
    assert.equal(first.evidence_quality, "OBSERVED");
    const expectedContested = geng.priority_picks.filter((opponentPick) => t1.priority_picks.some((ownPick) => (
      ownPick.champion_id === opponentPick.champion_id && ownPick.role === opponentPick.role
    )));
    const expectedProtect = t1.priority_picks.filter((ownPick) => geng.frequent_bans.some((ban) => (
      ban.champion_id === ownPick.champion_id
    )));
    assert.equal(first.contested.length, Math.min(3, expectedContested.length));
    assert.ok(first.contested.every((item) => expectedContested.some((expected) => (
      expected.champion_id === item.champion_id && expected.role === item.role
    ))));
    assert.equal(first.protect.length, Math.min(3, expectedProtect.length));
    assert.ok(first.protect.every((item) => expectedProtect.some((expected) => (
      expected.champion_id === item.champion_id
    ))));
    assert.ok(first.deny_review.length > 0);
    assert.ok(first.exchange);
    assert.ok(first.exchange.evidence_ids.length > 0);
    assert.ok([...first.protect, ...first.contested, ...first.deny_review].every((item) => item.evidence_ids.length > 0));
    assert.ok(first.unknowns.some((item) => item.includes("스크림")));
    assert.ok(first.evidence.match_ids.length >= Math.max(t1.evidence.match_ids.length, geng.evidence.match_ids.length));
    assert.ok(first.evidence.source_versions.length > 0);
    assert.match(first.boundary, /does not recommend an automatic pick or ban/i);
  } finally {
    await vite.close();
  }
});

test("builds a deterministic T1 target profile with players, patch shifts, and own-team context", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  const geng = feed.opponent_prep.teams.find((team) => team.team_name === "Gen.G");
  assert.ok(t1);
  assert.ok(geng);

  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { scoreOpponent } = await vite.ssrLoadModule("/app/team-context.ts");
    const { buildMatchupBattlecard } = await vite.ssrLoadModule("/app/matchup-battlecard.ts");
    const { buildTargetProfile, serializeTargetProfile } = await vite.ssrLoadModule("/app/target-profile.ts");
    const priority = scoreOpponent(feed, geng, t1);
    const battlecard = buildMatchupBattlecard(feed, geng, t1, priority);
    const first = buildTargetProfile(feed, t1, battlecard);
    const second = buildTargetProfile(feed, t1, battlecard);

    assert.deepEqual(first, second);
    assert.equal(first.artifact_type, "team-target-profile");
    assert.equal(first.target.team_name, "T1");
    assert.ok(first.players.length >= 5);
    assert.equal(first.players.filter((player) => player.roster_status === "CURRENT").length, 5);
    assert.deepEqual(first.players, t1.player_profiles);
    assert.ok(first.players.every((player) => ["CURRENT", "OTHER_OBSERVED"].includes(player.roster_status)));
    assert.ok(first.players.every((player) => player.champions.length > 0));
    assert.ok(first.recent_games.length > 0 && first.recent_games.length <= 5);
    assert.ok(first.recent_games.every((game) => game.picks.every((pick) => pick.player_name)));
    // A team without games on the previous patch has no baseline to compare against.
    assert.equal(first.patch_shift.status, t1.patch_comparison.previous_game_count > 0 ? "OBSERVED" : "NO_BASELINE");
    assert.ok(first.patch_shift.previous_patch_id);
    assert.equal(first.matchup.own_team_name, "Gen.G");
    assert.equal(first.matchup.priority_score, priority.score);
    assert.ok(first.matchup.staff_questions.length > 0);
    assert.ok(first.evidence.match_ids.length > 0);
    assert.match(first.boundary, /not a prediction/i);
    assert.deepEqual(JSON.parse(serializeTargetProfile(first)), first);
  } finally {
    await vite.close();
  }
});

test("builds a T1 match-day brief without guessing a TBD bracket opponent", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const schedule = JSON.parse(await readFile(new URL("public/feed/schedule.json", templateRoot), "utf8"));
  const scheduleChanges = JSON.parse(await readFile(new URL("public/feed/schedule-changes.json", templateRoot), "utf8"));
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  const geng = feed.opponent_prep.teams.find((team) => team.team_name === "Gen.G");
  assert.ok(t1);
  assert.ok(geng);

  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildTargetProfile } = await vite.ssrLoadModule("/app/target-profile.ts");
    const { buildTargetMatchDayBrief, serializeTargetMatchDayBrief } = await vite.ssrLoadModule("/app/target-match-day.ts");
    const profile = buildTargetProfile(feed, t1, null);
    const tbdSchedule = {
      ...schedule,
      retrieved_at: "2026-08-25T00:00:00Z",
      available_at: "2026-08-25T00:00:00Z",
      events: [{
        event_id: "lolesports:test-t1-tbd",
        start_at: "2026-08-29T08:00:00Z",
        league: "LCK",
        block: "Playoffs",
        best_of: 5,
        participants: [{ name: "TBD", code: "TBD" }, { name: "T1", code: "T1" }],
      }],
      quality: { event_count: 1, tbd_participant_count: 1 },
    };
    const first = buildTargetMatchDayBrief(feed, t1, profile, tbdSchedule, tbdSchedule.retrieved_at, geng, scheduleChanges);
    const second = buildTargetMatchDayBrief(feed, t1, profile, tbdSchedule, tbdSchedule.retrieved_at, geng, scheduleChanges);

    assert.deepEqual(first, second);
    assert.equal(first.artifact_type, "target-match-day-brief");
    assert.equal(first.target.team_name, "T1");
    assert.equal(first.fixture.relationship, "PARTICIPANT_TBD");
    assert.equal(first.fixture.other_participant.name, "TBD");
    assert.equal(first.fixture.event_id, "lolesports:test-t1-tbd");
    assert.equal(first.fixture.best_of, 5);
    assert.ok(first.fixture.days_until > 0);
    assert.equal(first.readiness.status, "WAITING_FOR_OPPONENT");
    assert.equal(first.confirmed_matchup, null);
    const expectedMonitoringStatus = scheduleChanges.latest_run.status === "CHANGED" ? "CHANGE_DETECTED" : "WATCHING";
    const expectedLatestChange = scheduleChanges.latest_run.changes[0] ?? scheduleChanges.history[0] ?? null;
    assert.equal(first.monitoring.status, expectedMonitoringStatus);
    assert.ok(["INITIALIZED", "CHANGED", "UNCHANGED"].includes(first.monitoring.latest_run_status));
    assert.equal(first.monitoring.latest_change?.change_id ?? null, expectedLatestChange?.change_id ?? null);
    assert.equal(first.readiness.checks.find((item) => item.id === "OFFICIAL_FIXTURE").status, "PASS");
    assert.equal(first.readiness.checks.find((item) => item.id === "OPPONENT_IDENTITY").status, "WAIT");
    assert.ok(first.prepare_now.length >= (profile.patch_shift.emerging.length > 0 ? 3 : 2));
    assert.ok(first.prepare_now.every((item) => item.evidence_ids.length > 0));
    assert.ok(first.unknowns.some((item) => item.includes("TBD")));
    assert.match(first.boundary, /TBD participants are never inferred/i);
    assert.deepEqual(JSON.parse(serializeTargetMatchDayBrief(first)), first);

    const confirmedSchedule = {
      ...schedule,
      events: [{
        event_id: "lolesports:confirmed-t1-geng",
        start_at: "2026-08-26T08:00:00Z",
        league: "LCK",
        block: "Playoffs",
        best_of: 5,
        participants: [{ name: "T1", code: "T1" }, { name: "Gen.G Esports", code: "GEN" }],
      }],
      quality: { event_count: 1, tbd_participant_count: 0 },
    };
    const confirmed = buildTargetMatchDayBrief(
      feed,
      t1,
      profile,
      confirmedSchedule,
      "2026-08-24T00:00:00Z",
      geng,
    );
    assert.equal(confirmed.fixture.relationship, "CONFIRMED_HEAD_TO_HEAD");
    assert.equal(confirmed.readiness.status, "READY");
    assert.equal(confirmed.fixture.other_participant.name, "Gen.G Esports");
    assert.ok(confirmed.confirmed_matchup);
    assert.equal(confirmed.confirmed_matchup.artifact_type, "confirmed-opponent-lane-report");
    assert.equal(confirmed.confirmed_matchup.status, "READY");
    assert.equal(confirmed.confirmed_matchup.own_team.team_name, "Gen.G");
    assert.equal(confirmed.confirmed_matchup.opponent.team_name, "T1");
    assert.equal(confirmed.confirmed_matchup.lanes.length, 5);
    assert.deepEqual(
      confirmed.confirmed_matchup.lanes.map((lane) => lane.review_rank),
      [1, 2, 3, 4, 5],
    );
    assert.ok(confirmed.confirmed_matchup.lanes.every((lane, index, lanes) => index === 0 || lanes[index - 1].review_score >= lane.review_score));
    assert.ok(confirmed.confirmed_matchup.lanes.every((lane) => lane.staff_questions.length > 0));
    assert.ok(confirmed.confirmed_matchup.quality.opponent_current_player_count >= 5);
    assert.ok(confirmed.confirmed_matchup.quality.own_current_player_count >= 5);
    assert.equal(confirmed.confirmed_matchup.quality.lanes_with_player_names, 5);
    assert.ok(confirmed.confirmed_matchup.quality.lanes_with_draft_signals > 0);
    assert.ok(confirmed.confirmed_matchup.evidence.match_ids.length > 0);
    assert.match(confirmed.confirmed_matchup.boundary, /do not predict lane outcome/i);
    assert.ok(confirmed.confirmed_matchup.lanes.every((lane) => (
      lane.review_score === Object.values(lane.components).reduce((sum, value) => sum + value, 0) &&
      lane.review_score >= 0 && lane.review_score <= 100
    )));
    assert.deepEqual(JSON.parse(serializeTargetMatchDayBrief(confirmed)), confirmed);

    const { TargetMatchDayPanel } = await vite.ssrLoadModule("/app/target-match-day-panel.tsx");
    const confirmedHtml = renderToStaticMarkup(createElement(TargetMatchDayPanel, {
      brief: confirmed,
      onDownload() {},
    }));
    assert.match(confirmedHtml, /CONFIRMED OPPONENT COLLISION/);
    assert.match(confirmedHtml, /Gen\.G vs T1/);
    assert.match(confirmedHtml, /PLAYER \+ DRAFT READY/);
    assert.match(confirmedHtml, /Kiin/);
    assert.match(confirmedHtml, /Doran/);
    assert.match(confirmedHtml, /P1 검토 라인/);
    assert.match(confirmedHtml, /공통 풀/);
    assert.match(confirmedHtml, /보호 자원/);
    assert.match(confirmedHtml, /상대 우선/);
    assert.match(confirmedHtml, /STAFF CHECK/);
    assert.match(confirmedHtml, /공개 데이터 경계/);
    assert.match(confirmedHtml, /cdn\/16\.16\.1\/img\/champion\//);

    const { T1OnePageBrief } = await vite.ssrLoadModule("/app/t1-one-page-brief.tsx");
    const onePageHtml = renderToStaticMarkup(createElement(T1OnePageBrief, {
      brief: confirmed,
      profile,
      onPrint() {},
      onDownload() {},
    }));
    assert.match(onePageHtml, /ONE-PAGE · STAFF REVIEW/);
    assert.match(onePageHtml, /Gen\.G vs T1 회의용 브리프/);
    assert.match(onePageHtml, /5-LANE REVIEW ORDER/);
    assert.match(onePageHtml, /[0-5]\/5 신호 확인/);
    assert.match(onePageHtml, /Kiin/);
    assert.match(onePageHtml, /Doran/);
    assert.match(onePageHtml, /인쇄 \/ PDF/);
    assert.match(onePageHtml, /전체 일정·라인 근거 보기/);

    const t1Perspective = buildTargetMatchDayBrief(
      feed,
      t1,
      profile,
      confirmedSchedule,
      "2026-08-24T00:00:00Z",
      t1,
    );
    assert.equal(t1Perspective.fixture.relationship, "TARGET_AS_OWN_TEAM");
    assert.equal(t1Perspective.confirmed_matchup.own_team.team_name, "T1");
    assert.equal(t1Perspective.confirmed_matchup.opponent.team_name, "Gen.G");
    assert.ok(t1Perspective.confirmed_matchup.quality.own_current_player_count >= 5);
    assert.ok(t1Perspective.confirmed_matchup.quality.opponent_current_player_count >= 5);
    assert.equal(t1Perspective.confirmed_matchup.quality.lanes_with_player_names, 5);

    const unavailable = buildTargetMatchDayBrief(feed, t1, profile, null, feed.cutoff, geng);
    assert.equal(unavailable.fixture.relationship, "SCHEDULE_UNAVAILABLE");
    assert.equal(unavailable.readiness.status, "WAITING_FOR_FIXTURE");
    assert.equal(unavailable.fixture.event_id, null);
    assert.equal(unavailable.confirmed_matchup, null);
  } finally {
    await vite.close();
  }
});

test("filters the large team list by name, alias, and league", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const feedT1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  // Pin the home league so the filter checks stay valid while the feed is on an international patch.
  const t1 = feedT1 && { ...feedT1, leagues: ["LCK"] };
  assert.ok(t1);

  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { teamChoices } = await vite.ssrLoadModule("/app/team-chooser.tsx");
    assert.deepEqual(teamChoices([t1], "  t1 lck  ", "ALL"), [t1]);
    assert.deepEqual(teamChoices([t1], "t1", "LEC"), []);
    const academy = { ...t1, team_id: "test-academy", team_name: "T1 Academy", leagues: ["LCKC"] };
    assert.deepEqual(teamChoices([academy, t1], "t1", "LCK"), [t1]);
    assert.equal(teamChoices([academy, t1], "t1", "ALL").length, 2);
    const alias = { ...t1, team_name_aliases: ["티 원", "SK Telecom T1"] };
    assert.deepEqual(teamChoices([alias], "티원", "LCK"), [alias]);
    assert.deepEqual(teamChoices([alias], "ＳＫ", "ALL"), [alias]);
    assert.deepEqual(teamChoices([t1], "없는팀", "ALL"), []);
    assert.deepEqual(teamChoices([academy, t1], "", "ALL"), teamChoices([t1, academy], "", "ALL"));
  } finally {
    await vite.close();
  }
});

test("accepts only bounded own-team private practice and summarizes roster matches", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  assert.ok(t1);
  assert.ok(t1.player_profiles?.length);
  const player = t1.player_profiles.find((candidate) => candidate.roster_status === "CURRENT");
  assert.ok(player);

  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const {
      PRIVATE_PRACTICE_MAX_BYTES,
      buildPracticeCandidateCoverage,
      classifyPracticeRow,
      parsePrivatePracticeSession,
      summarizePrivatePractice,
      upsertPrivatePracticeRow,
    } = await vite.ssrLoadModule("/app/player-practice.ts");
    assert.equal(PRIVATE_PRACTICE_MAX_BYTES, 256 * 1024);

    const payload = {
      schema_version: "1",
      artifact_type: "private-player-practice-session",
      team_name: t1.team_name,
      recorded_at: "2026-08-27T12:00:00Z",
      rows: [
        {
          player_name: player.player_name,
          role: player.role,
          champion_id: player.champions[0]?.champion_id ?? "Azir",
          games: 8,
          wins: 5,
          comfort: 4,
          last_practiced_at: "2026-08-27T10:00:00Z",
        },
      ],
    };
    const session = parsePrivatePracticeSession(payload, t1);
    const summaries = summarizePrivatePractice(session, t1.player_profiles);
    assert.equal(summaries.length, 1);
    assert.equal(summaries[0].games, 8);
    assert.equal(summaries[0].wins, 5);
    assert.equal(summaries[0].average_comfort, 4);
    assert.equal(summaries[0].matches_public_roster, true);
    assert.deepEqual(classifyPracticeRow(session.rows[0], t1.player_profiles), {
      status: "PUBLIC_OVERLAP",
      public_game_count: player.champions[0].game_count,
      public_game_rate: player.champions[0].game_rate,
    });

    const updated = upsertPrivatePracticeRow(t1, session, { ...session.rows[0], games: 10 }, "2026-08-27T13:00:00Z");
    assert.equal(updated.rows.length, 1);
    assert.equal(updated.rows[0].games, 10);
    assert.equal(updated.recorded_at, "2026-08-27T13:00:00Z");
    assert.equal(classifyPracticeRow({ ...session.rows[0], champion_id: "PrivateOnlyChampion" }, t1.player_profiles).status, "PRIVATE_ONLY");
    assert.equal(classifyPracticeRow({ ...session.rows[0], player_name: "Internal Substitute" }, t1.player_profiles).status, "ROSTER_UNMATCHED");

    const candidate = { ...feed.entries[0], champion_id: session.rows[0].champion_id, role: session.rows[0].role };
    const noSessionCoverage = buildPracticeCandidateCoverage([candidate], t1, null);
    assert.equal(noSessionCoverage[0].status, "NO_PRIVATE_SESSION");
    const recordedCoverage = buildPracticeCandidateCoverage([candidate], t1, session);
    assert.equal(recordedCoverage[0].status, "PRACTICE_RECORDED");
    assert.equal(recordedCoverage[0].total_practice_games, 8);
    assert.equal(recordedCoverage[0].players.find((item) => item.player_name === player.player_name)?.row?.games, 8);
    const unmatchedSession = { ...session, rows: [{ ...session.rows[0], player_name: "Internal Substitute" }] };
    const unmatchedCoverage = buildPracticeCandidateCoverage([candidate], t1, unmatchedSession);
    assert.equal(unmatchedCoverage[0].status, "NO_MATCHING_PRACTICE");
    assert.equal(unmatchedCoverage[0].unmatched_row_count, 1);
    assert.equal(buildPracticeCandidateCoverage([{ ...candidate, role: "UNKNOWN" }], t1, session)[0].status, "ROSTER_UNAVAILABLE");

    const { PlayerPracticePanel } = await vite.ssrLoadModule("/app/player-practice-panel.tsx");
    const aiStatus = JSON.parse(await readFile(new URL("public/feed/ai-validation.json", templateRoot), "utf8"));
    const editorHtml = renderToStaticMarkup(createElement(PlayerPracticePanel, { ownTeam: t1, opponent: null, reviewCandidates: [candidate], aiValidation: aiStatus }));
    assert.match(editorHtml, /JSON 편집 없이 한 줄씩 기록/);
    assert.match(editorHtml, /기록 추가 \/ 갱신/);
    assert.match(editorHtml, /같은 선수·포지션·챔피언은 자동 갱신/);
    assert.match(editorHtml, /탭의 메모리에만 유지/);
    assert.match(editorHtml, /TEAM DECISION × PRIVATE PRACTICE/);
    assert.match(editorHtml, /우선 검토 후보의 연습 기록만 빠르게 확인/);
    assert.match(editorHtml, /NO AUTO-RANKING/);
    assert.match(editorHtml, /Radar 순위, 상대 우선순위, 출전 판단을 변경하지 않습니다/);
    assert.match(editorHtml, /선수 성향 분석봇/);
    assert.match(editorHtml, /AI LOCKED · PLAYER 0\/30/);
    assert.match(editorHtml, /생성형 AI 호출·서버 저장·대화 기록 없음/);
    const wrongTrackValidatedHtml = renderToStaticMarkup(createElement(PlayerPracticePanel, {
      ownTeam: t1,
      opponent: null,
      reviewCandidates: [candidate],
      aiValidation: { ...aiStatus, status: "VALIDATED", ai_features_enabled: true },
    }));
    assert.match(wrongTrackValidatedHtml, /AI LOCKED · PLAYER 0\/30/);
    assert.doesNotMatch(wrongTrackValidatedHtml, /AI VALIDATED/);

    const { answerPlayerTendencyQuestion, routeTendencyQuestion } = await vite.ssrLoadModule("/app/player-tendency-bot.ts");
    assert.equal(routeTendencyQuestion("내 연습 기록과 어디가 겹쳐?"), "PRACTICE_CROSSCHECK");
    assert.equal(routeTendencyQuestion("같은 포지션 상대와 비교해줘"), "ROLE_COMPARISON");
    assert.equal(routeTendencyQuestion("이 선수 멘탈과 성격은 어때?"), "PROHIBITED_INFERENCE");
    assert.equal(routeTendencyQuestion("요즘 폼과 기량은 어때?"), "PROHIBITED_INFERENCE");

    const publicAnswer = answerPlayerTendencyQuestion({
      query: "공개 경기에서 가장 반복된 챔피언은?",
      scope: "OWN_TEAM",
      team: t1,
      comparisonTeam: null,
      playerId: player.player_id,
      privateSession: session,
    });
    assert.equal(publicAnswer.generation_mode, "DETERMINISTIC_EVIDENCE_ROUTER");
    assert.equal(publicAnswer.ai_generated, false);
    assert.equal(publicAnswer.private_data_used, false);
    assert.equal(publicAnswer.publishable, true);
    assert.ok(publicAnswer.evidence_ids.length > 0);

    const privateAnswer = answerPlayerTendencyQuestion({
      query: "내 연습 기록과 어디가 겹쳐?",
      scope: "OWN_TEAM",
      team: t1,
      comparisonTeam: null,
      playerId: player.player_id,
      privateSession: session,
    });
    assert.equal(privateAnswer.private_data_used, true);
    assert.equal(privateAnswer.publishable, false);
    assert.equal(privateAnswer.evidence_state, "PUBLIC_PLUS_PRIVATE");
    assert.ok(privateAnswer.facts.some((fact) => fact.evidence_type === "PRIVATE_SESSION"));

    const geng = feed.opponent_prep.teams.find((team) => team.team_name === "Gen.G");
    const opponentPlayer = geng?.player_profiles?.find((candidate) => candidate.roster_status === "CURRENT");
    assert.ok(geng);
    assert.ok(opponentPlayer);
    const opponentAnswer = answerPlayerTendencyQuestion({
      query: "내부 연습과 스크림 준비는 어때?",
      scope: "OPPONENT",
      team: geng,
      comparisonTeam: t1,
      playerId: opponentPlayer.player_id,
      privateSession: session,
    });
    assert.equal(opponentAnswer.private_data_used, false);
    assert.equal(opponentAnswer.evidence_state, "PUBLIC_ONLY");
    assert.ok(opponentAnswer.facts.every((fact) => fact.evidence_type !== "PRIVATE_SESSION"));
    assert.match(opponentAnswer.conclusion, /상대의 비공개 연습은 추정하지 않습니다/);

    const refused = answerPlayerTendencyQuestion({
      query: "이 선수 멘탈과 성격은 어때?",
      scope: "OWN_TEAM",
      team: t1,
      comparisonTeam: geng,
      playerId: player.player_id,
      privateSession: session,
    });
    assert.equal(refused.intent, "PROHIBITED_INFERENCE");
    assert.equal(refused.evidence_state, "LIMITED");
    assert.equal(refused.private_data_used, false);
    assert.match(refused.conclusion, /추정하지 않습니다/);
    assert.throws(() => answerPlayerTendencyQuestion({
      query: "x".repeat(161),
      scope: "OWN_TEAM",
      team: t1,
      comparisonTeam: geng,
      playerId: player.player_id,
      privateSession: null,
    }), /1~160자/);

    const practiceSource = await readFile(new URL("app/player-practice-panel.tsx", templateRoot), "utf8");
    const botSource = await readFile(new URL("app/player-tendency-bot-panel.tsx", templateRoot), "utf8");
    assert.doesNotMatch(`${practiceSource}\n${botSource}`, /localStorage|sessionStorage|fetch\s*\(/);

    assert.throws(
      () => parsePrivatePracticeSession({ ...payload, team_name: "Opponent Private Team" }, t1),
      /선택한 내 팀/,
    );
    assert.throws(
      () => parsePrivatePracticeSession({ ...payload, rows: [{ ...payload.rows[0], wins: 9 }] }, t1),
      /wins/,
    );
    assert.throws(
      () => parsePrivatePracticeSession({ ...payload, rows: [payload.rows[0], payload.rows[0]] }, t1),
      /중복/,
    );
  } finally {
    await vite.close();
  }
});

test("builds a canonical share link that restores the analysis workspace", async () => {
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { buildWorkspaceUrl, parseWorkspaceSearch } = await vite.ssrLoadModule("/app/workspace-link.ts");
    const shared = buildWorkspaceUrl("https://example.com/pro-meta-intelligence/t1/?utm_source=test#top", {
      teamId: "gen-g",
      opponentId: "t1",
      viewMode: "FULL",
    });
    const url = new URL(shared);
    assert.equal(url.pathname, "/pro-meta-intelligence/t1/");
    assert.equal(url.searchParams.get("team"), "gen-g");
    assert.equal(url.searchParams.get("opponent"), "t1");
    assert.equal(url.searchParams.get("view"), "full");
    assert.equal(url.searchParams.has("utm_source"), false);
    assert.equal(url.hash, "#opponent-prep");
    assert.deepEqual(parseWorkspaceSearch(url.search), {
      teamId: "gen-g",
      opponentId: "t1",
      viewMode: "FULL",
    });
    assert.deepEqual(parseWorkspaceSearch("?team=%20%20&opponent=x&view=unknown"), {
      teamId: null,
      opponentId: "x",
      viewMode: null,
    });
  } finally {
    await vite.close();
  }
});

test("maps direct paths and relative navigation across product spaces", async () => {
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { productSpaceFromPath, productSpaceHref } = await vite.ssrLoadModule("/app/product-space.ts");
    assert.equal(productSpaceFromPath("/pro-meta-intelligence/"), "ONBOARDING");
    assert.equal(productSpaceFromPath("/pro-meta-intelligence/team/"), "TEAM");
    assert.equal(productSpaceFromPath("/pro-meta-intelligence/t1/index.html"), "TEAM");
    assert.equal(productSpaceFromPath("/creator/"), "CREATOR");
    assert.equal(productSpaceFromPath("/radar"), "RADAR");
    assert.equal(productSpaceFromPath("/pro-meta-intelligence/draft/"), "DRAFT");
    assert.equal(productSpaceFromPath("/pro-meta-intelligence/proof/"), "PROOF");
    assert.equal(productSpaceHref("ONBOARDING", "TEAM"), "./team/");
    assert.equal(productSpaceHref("TEAM", "ONBOARDING"), "../");
    assert.equal(productSpaceHref("CREATOR", "T1"), "../team/");
    assert.equal(productSpaceHref("DRAFT", "T1"), "../team/");
    assert.equal(productSpaceHref("PROOF", "ONBOARDING"), "../");
  } finally {
    await vite.close();
  }
});

test("routes plain-language home questions without sending them to AI", async () => {
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { homeSpaceForQuestion } = await vite.ssrLoadModule("/app/home-intent.ts");
    assert.equal(homeSpaceForQuestion("T1 다음 상대 핵심만 보고 싶어"), "TEAM");
    assert.equal(homeSpaceForQuestion("정글 조커픽과 챔피언 메타"), "RADAR");
    assert.equal(homeSpaceForQuestion("유튜브 영상 소재를 만들고 싶어"), "CREATOR");
    assert.equal(homeSpaceForQuestion("내 팀 상대 우선순위 분석"), "TEAM");
    assert.equal(homeSpaceForQuestion("가상 밴픽 시뮬레이션"), "DRAFT");
    assert.equal(homeSpaceForQuestion(""), "DRAFT");
  } finally {
    await vite.close();
  }
});

test("classifies publication freshness at explicit safety boundaries", async () => {
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { snapshotFreshness } = await vite.ssrLoadModule("/app/freshness.ts");
    const policy = { freshHours: 12, staleHours: 36 };
    assert.deepEqual(snapshotFreshness("2026-08-25T00:00:00Z", "2026-08-25T12:00:00Z", policy), {
      level: "FRESH",
      ageHours: 12,
      ageLabel: "12시간 전",
    });
    assert.equal(snapshotFreshness("2026-08-25T00:00:00Z", "2026-08-25T12:30:00Z", policy).level, "AGING");
    assert.equal(snapshotFreshness("2026-08-25T00:00:00Z", "2026-08-26T12:00:00Z", policy).level, "AGING");
    assert.equal(snapshotFreshness("2026-08-25T00:00:00Z", "2026-08-26T12:01:00Z", policy).level, "STALE");
    assert.deepEqual(snapshotFreshness("2026-08-26T00:00:00Z", "2026-08-25T00:00:00Z", policy), {
      level: "UNKNOWN", ageHours: null, ageLabel: "시각 확인 불가",
    });
    assert.equal(snapshotFreshness("2026-08-25T00:00:00Z", "2026-08-25T00:00:00Z", policy).ageHours, 0);
    assert.equal(snapshotFreshness("invalid", "2026-08-25T00:00:00Z", policy).level, "UNKNOWN");
    assert.equal(snapshotFreshness(null, null, policy).ageLabel, "확인 중");

    const { DataTrustBar } = await vite.ssrLoadModule("/app/data-trust-bar.tsx");
    const freshMarkup = renderToStaticMarkup(createElement(DataTrustBar, {
      dataCutoff: "2026-08-25T00:00:00Z",
      checkedAt: "2026-08-25T06:00:00Z",
      feedKind: "published",
      scheduleRetrievedAt: "2026-08-25T02:00:00Z",
      scheduleState: "connected",
      scheduleSourceUrl: "https://example.com/schedule",
      collectionStatus: null,
    }));
    assert.match(freshMarkup, /최신 데이터/);
    assert.match(freshMarkup, /공식 일정 확인됨/);
    assert.match(freshMarkup, /사용 가능/);
    assert.match(freshMarkup, /href="https:\/\/example.com\/schedule"/);

    const staleMarkup = renderToStaticMarkup(createElement(DataTrustBar, {
      dataCutoff: "2026-08-25T00:00:00Z",
      checkedAt: "2026-08-27T00:00:00Z",
      feedKind: "published",
      scheduleRetrievedAt: "2026-08-25T00:00:00Z",
      scheduleState: "stale",
      scheduleSourceUrl: null,
      collectionStatus: {
        updated_at: "2026-08-26T18:00:00Z",
        state: "SOURCE_DELAYED",
        reason_code: "PROVIDER_QUOTA_OR_HTML_RESPONSE",
        last_attempt: { finished_at: "2026-08-26T18:00:00Z" },
      },
    }));
    assert.match(staleMarkup, /오래된 데이터/);
    assert.match(staleMarkup, /일정 갱신 필요/);
    assert.match(staleMarkup, /현재 판단 잠금/);
    assert.match(staleMarkup, /원천 갱신 지연/);
    assert.match(staleMarkup, /원천 제공량 제한/);
    assert.match(staleMarkup, /자동 재시도/);
    assert.match(staleMarkup, /과거 검토용/);
    assert.doesNotMatch(staleMarkup, />사용 가능</);

    const staleScheduleMarkup = renderToStaticMarkup(createElement(DataTrustBar, {
      dataCutoff: "2026-08-25T00:00:00Z",
      checkedAt: "2026-08-25T06:00:00Z",
      feedKind: "published",
      scheduleRetrievedAt: "2026-08-23T00:00:00Z",
      scheduleState: "stale",
      scheduleSourceUrl: null,
      collectionStatus: null,
    }));
    assert.match(staleScheduleMarkup, /일정 보호/);
    assert.match(staleScheduleMarkup, /상대 우선순위 계산에서 자동 제외/);
  } finally {
    await vite.close();
  }
});

test("chooses deterministic neutral teams without favoring T1", async () => {
  const feed = JSON.parse(await readFile(new URL("public/feed/current.json", templateRoot), "utf8"));
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });

  try {
    const { defaultDraftMatchup, defaultOpponentFor } = await vite.ssrLoadModule("/app/team-defaults.ts");
    const teams = feed.opponent_prep.teams;
    const first = defaultDraftMatchup(teams);
    assert.ok(first.blue && first.red);
    assert.notEqual(first.blue.team_id, first.red.team_id);
    assert.deepEqual(defaultDraftMatchup(teams.slice().reverse()), first);
    const base = teams[0];
    const neutral = { ...base, team_id: "neutral", team_name: "Neutral", game_count: 100 };
    const t1 = { ...base, team_id: "t1-test", team_name: "T1", game_count: 1 };
    assert.equal(defaultDraftMatchup([t1, neutral]).blue.team_id, neutral.team_id);
    assert.equal(defaultOpponentFor([neutral, t1], neutral).team_id, t1.team_id);
    assert.equal(defaultDraftMatchup([t1]).blue.team_id, t1.team_id, "T1 remains a valid ordinary selection");
    assert.equal(defaultDraftMatchup([t1]).red, null);
    assert.deepEqual(defaultDraftMatchup([]), { blue: null, red: null });
  } finally {
    await vite.close();
  }
});

test("ships a validated same-origin publication feed for automatic loading", async () => {
  const feedText = await readFile(new URL("public/feed/current.json", templateRoot), "utf8");
  const feed = JSON.parse(feedText);
  const historyText = await readFile(new URL("public/feed/history-status.json", templateRoot), "utf8");
  const history = JSON.parse(historyText);
  const outcomesText = await readFile(new URL("public/feed/decision-outcomes.json", templateRoot), "utf8");
  const outcomes = JSON.parse(outcomesText);
  assert.equal(feed.schema_version, "1");
  assert.equal(feed.fixture_only, false);
  assert.match(feed.patch_id, /^\d+\.\d+$/);
  assert.equal(feed.opponent_prep.patch_id, feed.patch_id);
  assert.equal(feed.publication_readiness.ready_for_radar, true);
  assert.deepEqual(feed.publication_readiness.blocking_reasons, []);
  assert.ok(Number.isInteger(
    feed.publication_readiness.selected_patch_import_quality.known_exclusion_game_count,
  ));
  assert.ok(feed.publication_readiness.selected_patch_import_quality.known_exclusion_game_count >= 0);
  assert.ok(feed.entries.length > 0);
  assert.equal(feed.opponent_prep.artifact_type, "opponent-prep-pack");
  assert.equal(feed.opponent_prep.fixture_only, false);
  assert.equal(feed.opponent_prep.team_count, feed.opponent_prep.teams.length);
  // An international patch carries fewer teams than a domestic one, but always the Worlds field.
  assert.ok(feed.opponent_prep.team_count >= 16);
  const t1 = feed.opponent_prep.teams.find((team) => team.team_name === "T1");
  assert.ok(t1);
  assert.ok(t1.game_count >= feed.opponent_prep.config.minimum_games_for_review);
  assert.ok(t1.priority_picks.length > 0);
  assert.ok(t1.frequent_bans.length > 0);
  assert.ok(t1.received_bans.length > 0);
  assert.ok(t1.evidence.match_ids.length > 0);
  assert.equal(t1.player_profiles.filter((player) => player.roster_status === "CURRENT").length, 5);
  assert.ok(t1.player_profiles.length >= 5);
  assert.ok(t1.player_profiles.every((player) => ["CURRENT", "OTHER_OBSERVED"].includes(player.roster_status)));
  assert.equal(t1.recent_games.length, 5);
  assert.notEqual(t1.patch_comparison.previous_patch_id, feed.patch_id);
  assert.equal(feed.opponent_prep.config.profile_team_names[0], "T1");
  assert.equal(feed.opponent_prep.config.player_profiles_for_all_teams, true);
  assert.equal(feed.opponent_prep.teams.filter((team) => team.player_profiles).length, feed.opponent_prep.team_count);
  assert.ok(feed.opponent_prep.teams.every((team) => {
    const current = team.player_profiles.filter((player) => player.roster_status === "CURRENT");
    return current.length >= 5 && new Set(current.map((player) => player.role)).size === 5;
  }));
  assert.equal(feed.opponent_prep.teams.filter((team) => team.recent_games).length, 1);
  assert.equal(history.artifact_type, "oe-history-status");
  assert.ok(Number.isInteger(history.gate_progress_percent));
  assert.ok(history.gate_progress_percent >= 0 && history.gate_progress_percent <= 100);
  assert.ok(["ON_TRACK", "GAP_DETECTED"].includes(history.continuity.status));
  assert.equal(history.forecast.guaranteed, false);
  assert.ok(Date.parse(history.forecast.next_collection_due_at) > Date.parse(history.as_of));
  assert.deepEqual(feed.history_status, history);
  assert.equal(outcomes.artifact_type, "team-decision-outcomes");
  assert.equal(outcomes.as_of, history.as_of);
  assert.equal(outcomes.benchmark_ready, history.benchmark_ready);
  if (history.benchmark_ready) {
    assert.equal(outcomes.status, "COMPLETE");
    assert.ok(outcomes.evaluations.length > 0);
  } else {
    assert.deepEqual(outcomes.evaluations, []);
  }
  assert.ok(feedText.length < 5_000_000, "decoded all-team role profiles should remain bounded");
  assert.ok(gzipSync(Buffer.from(feedText)).byteLength < 300_000, "compressed feed transfer should remain bounded");
  assert.doesNotMatch(feedText, /C:\\\\Users|\.csv|chatgpt|openai|gpt login|sign in/i);
  assert.doesNotMatch(historyText, /C:\\\\Users|\.csv|chatgpt|openai|gpt login|sign in/i);
  assert.doesNotMatch(outcomesText, /C:\\\\Users|\.csv|chatgpt|openai|gpt login|sign in/i);
});

test("ships a normalized official schedule companion feed", async () => {
  const schedule = JSON.parse(await readFile(new URL("public/feed/schedule.json", templateRoot), "utf8"));
  const changesText = await readFile(new URL("public/feed/schedule-changes.json", templateRoot), "utf8");
  const changes = JSON.parse(changesText);
  assert.equal(schedule.schema_version, "1");
  assert.equal(schedule.artifact_type, "pro-schedule-snapshot");
  assert.equal(schedule.source_id, "lol-esports-schedule");
  assert.match(schedule.source_url, /^https:\/\/lolesports\.com\//);
  // A legitimate official snapshot may have no upcoming events (events=[] with event_count 0);
  // damaged/mismatched snapshots are still rejected by the count check below and the pages-build test.
  assert.ok(Array.isArray(schedule.events));
  assert.ok(Number.isSafeInteger(schedule.quality.event_count) && schedule.quality.event_count >= 0);
  assert.equal(schedule.quality.event_count, schedule.events.length);
  assert.ok(schedule.events.every((event) => event.participants.length === 2));
  assert.ok(schedule.events.every((event) => Date.parse(event.start_at) >= Date.parse(schedule.retrieved_at)));
  assert.equal(changes.schema_version, "1");
  assert.equal(changes.artifact_type, "pro-schedule-change-log");
  assert.equal(changes.watched_team, "T1");
  assert.equal(changes.current_snapshot.content_hash, schedule.content_hash);
  assert.equal(changes.current_snapshot.retrieved_at, schedule.retrieved_at);
  assert.ok(["INITIALIZED", "CHANGED", "UNCHANGED"].includes(changes.latest_run.status));
  assert.ok(Array.isArray(changes.history));
  assert.doesNotMatch(JSON.stringify(schedule), /chatgpt|openai|gpt login|sign in/i);
  assert.doesNotMatch(changesText, /chatgpt|openai|gpt login|sign in/i);
});

test("ships a fail-closed human-paired AI validation status", async () => {
  const text = await readFile(new URL("public/feed/ai-validation.json", templateRoot), "utf8");
  const status = JSON.parse(text);
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const { isAIValidationStatus, validationForTask } = await vite.ssrLoadModule("/app/ai-validation.ts");
    assert.equal(isAIValidationStatus(status), true);
    assert.equal(validationForTask(status, "EVIDENCE_LOCKED_BRIEF"), status);
    assert.equal(validationForTask(status, "PLAYER_TENDENCY_QA"), null);
    assert.equal(isAIValidationStatus({ ...status, task_type: "UNSCOPED" }), false);
  } finally {
    await vite.close();
  }
  assert.equal(status.status, "NOT_VALIDATED");
  assert.equal(status.ai_features_enabled, false);
  assert.equal(status.task_type, "EVIDENCE_LOCKED_BRIEF");
  assert.equal(status.paired_holdout_case_count, 0);
  assert.equal(status.gates.length, 8);
  assert.equal(status.next_action, "COLLECT_PAIRED_HUMAN_HOLDOUTS");
  assert.doesNotMatch(text, /C:\\\\Users|\.csv|chatgpt|openai|gpt login|sign in/i);
});

test("expired collection records never claim automation is currently running", async () => {
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false,
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { collectionStatusMessage } = await vite.ssrLoadModule("/app/collection-status.ts");
    const status = JSON.parse(await readFile(new URL("../public/feed/collection-status.json", import.meta.url), "utf8"));
    status.updated_at = "2026-09-21T00:00:00Z";
    for (const state of ["CURRENT", "SOURCE_DELAYED", "SOURCE_UNAVAILABLE"]) {
      const record = { ...status, state };
      assert.match(collectionStatusMessage(record, "2026-09-22T12:00:00.001Z"), /자동 갱신 여부를 확인할 수 없습니다/);
      assert.doesNotMatch(collectionStatusMessage(record, "2026-09-22T12:00:00Z"), /기록이 오래/);
      assert.match(collectionStatusMessage(record, "2026-09-20T00:00:00Z"), /확인 시각을 검증할 수 없습니다/);
      assert.match(collectionStatusMessage(record, "invalid"), /확인 시각을 검증할 수 없습니다/);
    }
    assert.equal(collectionStatusMessage(null, "2026-09-29T00:00:00Z"), null);
  } finally { await vite.close(); }
});

test("maps official champion names and searches in Korean or English", async () => {
  const vite = await createServer({
    root: fileURLToPath(templateRoot),
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true },
    appType: "custom",
    logLevel: "silent",
  });
  try {
    const {
      championDisplayName,
      matchesChampionQuery,
      parseChampionNameCatalog,
    } = await vite.ssrLoadModule("/app/champion-names.tsx");
    const catalog = parseChampionNameCatalog({
      data: {
        DrMundo: { id: "DrMundo", name: "문도 박사" },
        RekSai: { id: "RekSai", name: "렉사이" },
        Rell: { id: "Rell", name: "렐" },
      },
    });
    assert.equal(championDisplayName("Mundo", catalog), "문도 박사");
    assert.equal(championDisplayName("RekSai", catalog), "렉사이");
    assert.equal(championDisplayName("UnknownChampion", catalog), "UnknownChampion");
    assert.equal(matchesChampionQuery("RekSai", "렉사이", catalog), true);
    assert.equal(matchesChampionQuery("RekSai", "rek sai", catalog), true);
    assert.equal(matchesChampionQuery("Rell", "렐", catalog), true);
    assert.equal(matchesChampionQuery("Rell", "아리", catalog), false);
  } finally {
    await vite.close();
  }
});

test("national review keeps club identity and incomplete event observations separate", async () => {
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false,
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { nationalClubBaseline, nationalObservations, nationalMatchObservations, NATIONAL_REVIEW } = await vite.ssrLoadModule("/app/national-team-analysis.ts");
    const player = { player_id: "player:keria", player_name: "Keria", role: "SUPPORT", game_count: 2,
      evidence_match_ids: ["club-game-1", "club-game-2"], champions: [
        { champion_id: "Bard", game_count: 1, evidence_event_ids: ["club-pick-1"] },
        { champion_id: "Thresh", game_count: 1, evidence_event_ids: [] },
      ] };
    const team = { team_name: "T1", leagues: ["LCK"], player_profiles: [player] };
    const feed = { fixture_only: false, patch_id: "16.16", cutoff: "2026-08-31T23:12:19Z", opponent_prep: { teams: [team] } };
    const before = JSON.stringify(feed);
    const baseline = nationalClubBaseline(feed, "Keria");
    assert.equal(baseline.team_name, "T1");
    assert.equal(baseline.game_count, 2);
    assert.deepEqual(baseline.champions.map((pick) => pick.champion_id), ["Bard"]);
    assert.equal(JSON.stringify(feed), before);
    assert.equal(nationalClubBaseline({ ...feed, fixture_only: true }, "Keria"), null);
    assert.equal(nationalClubBaseline({ ...feed, opponent_prep: { teams: [team, team] } }, "Keria"), null);
    assert.equal(nationalClubBaseline({ ...feed, opponent_prep: { teams: [{ ...team, leagues: ["LCKC"] }] } }, "Keria"), null);
    assert.equal(nationalClubBaseline({ ...feed, opponent_prep: { teams: [{ ...team, player_profiles: [{ ...player, role: "BOTTOM" }] }] } }, "Keria"), null);
    assert.equal(nationalClubBaseline(feed, "대한민국 대표팀"), null);
    assert.equal(NATIONAL_REVIEW.complete_drafts, 0);
    assert.equal(NATIONAL_REVIEW.patch, null);
    assert.equal(NATIONAL_REVIEW.draft_rules, "UNVERIFIED");
    assert.equal(nationalObservations.length, 13);
    assert.equal(nationalMatchObservations("usa-20260919", "Faker").length, 0);
    assert.deepEqual(nationalMatchObservations("usa-20260919", "Keria").map((item) => item.champion), ["Bard"]);
    assert.deepEqual(nationalMatchObservations("vietnam-20260920", "Keria").map((item) => item.champion), ["Poppy"]);
    assert.deepEqual(nationalMatchObservations("vietnam-20260920", "Faker").map((item) => item.champion), ["Anivia"]);
    assert.equal(nationalMatchObservations("unknown", "Keria").length, 0);
  } finally { await vite.close(); }
});

test("national hypotheses freeze criteria and retain unverified timing after outcome and restore", async () => {
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false,
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { createNationalCheck, resolveNationalCheck, parseNationalChecks, serializeNationalChecks } = await vite.ssrLoadModule("/app/national-team-analysis.ts");
    const input = { id: "case-1", subject: "Keria", target: "Korea vs Vietnam game 1", hypothesis: "Roams mid before 8 minutes",
      criterion: "Champion combat in mid before 08:00; missing video remains insufficient", created_at: "2026-09-20T08:00:00Z",
      baseline: { patch: "16.16", cutoff: "2026-08-31T23:12:19Z" } };
    const check = createNationalCheck(input);
    const outcome = { recorded_at: "2026-09-20T10:00:00Z", verdict: "INSUFFICIENT", observation: "Full video unavailable", source_url: "https://example.org/match" };
    const resolved = resolveNationalCheck(check, outcome);
    assert.equal(check.outcome, null);
    assert.equal(resolved.criterion, check.criterion);
    assert.equal(resolved.created_at, check.created_at);
    assert.equal(resolved.timing, "UNVERIFIED_DEVICE_TIME");
    assert.deepEqual(parseNationalChecks(serializeNationalChecks([resolved])), [resolved]);
    assert.throws(() => resolveNationalCheck(resolved, outcome));
    assert.throws(() => resolveNationalCheck(check, { ...outcome, recorded_at: "2026-09-19T00:00:00Z" }));
    assert.throws(() => resolveNationalCheck(check, { ...outcome, source_url: "javascript:alert(1)" }));
    assert.throws(() => resolveNationalCheck(check, { ...outcome, source_url: "https://user:pass@example.org" }));
    assert.throws(() => createNationalCheck({ ...input, criterion: " " }));
    assert.throws(() => createNationalCheck({ ...input, created_at: input.baseline.cutoff }));
    assert.throws(() => serializeNationalChecks([check, check]));
    assert.throws(() => parseNationalChecks(serializeNationalChecks([check]).replace('"schema_version": "1"', '"schema_version": 1')));
    assert.deepEqual(parseNationalChecks(null), []);
  } finally { await vite.close(); }
});

test("national journal restores backups without changing criteria or losing completed verdicts", async () => {
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false,
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { createNationalCheck, resolveNationalCheck, mergeNationalChecks, parseNationalChecks, serializeNationalChecks } = await vite.ssrLoadModule("/app/national-team-analysis.ts");
    const check = createNationalCheck({ id: "case-1", subject: "Keria", target: "Future series game 1",
      hypothesis: "Roams before eight minutes", criterion: "Mid combat before 08:00; missing video is insufficient",
      created_at: "2026-09-20T08:00:00Z", baseline: { patch: "16.16", cutoff: "2026-09-15T22:11:48Z" } });
    const completed = resolveNationalCheck(check, { recorded_at: "2026-09-20T10:00:00Z", verdict: "INSUFFICIENT",
      observation: "No complete video", source_url: "https://example.org/match" });
    const before = JSON.stringify(check);
    const reordered = Object.fromEntries(Object.entries(completed).reverse());
    assert.deepEqual(mergeNationalChecks([check], [reordered]), [completed]);
    assert.deepEqual(mergeNationalChecks([completed], [check]), [completed]);
    assert.deepEqual(mergeNationalChecks([completed], [reordered]), [completed]);
    assert.equal(JSON.stringify(check), before);
    assert.equal(mergeNationalChecks([], parseNationalChecks(serializeNationalChecks([completed])))[0].timing, "UNVERIFIED_DEVICE_TIME");
    const second = { ...check, id: "case-2" };
    assert.deepEqual(mergeNationalChecks([second], [check]), [check, second]);
    assert.throws(() => mergeNationalChecks([check], [second, { ...check, criterion: "Changed threshold" }]), /같은 기록/);
    assert.throws(() => mergeNationalChecks([completed], [{ ...completed, outcome: { ...completed.outcome, verdict: "SUPPORTED" } }]), /같은 기록/);
    const full = Array.from({ length: 30 }, (_, i) => ({ ...check, id: `full-${i}` }));
    assert.throws(() => mergeNationalChecks(full, [check]), /30건/);
    const forged = serializeNationalChecks([check]).replace('"UNVERIFIED_DEVICE_TIME"', '"VERIFIED"');
    assert.throws(() => parseNationalChecks(forged));
    assert.throws(() => parseNationalChecks(JSON.stringify({ schema_version: "1", artifact_type: "national-team-observation-checks", checks: [], extra: "가".repeat(70_000) })), /너무 큽니다/);
  } finally { await vite.close(); }
});

test("national journal refuses stale-tab writes and preserves storage after failed imports", async () => {
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false,
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  try {
    const { createNationalCheck, saveNationalChecks, serializeNationalChecks, mergeNationalChecks } = await vite.ssrLoadModule("/app/national-team-analysis.ts");
    const check = createNationalCheck({ id: "case-1", subject: "Keria", target: "Future game",
      hypothesis: "Early roam", criterion: "Combat before 08:00", created_at: "2026-09-20T08:00:00Z",
      baseline: { patch: "16.16", cutoff: "2026-09-15T22:11:48Z" } });
    let stored = null; let writes = 0;
    const storage = { getItem: () => stored, setItem: (_key, value) => { writes += 1; stored = value; } };
    const saved = saveNationalChecks(storage, null, [check]);
    assert.equal(saved, serializeNationalChecks([check]));
    assert.throws(() => saveNationalChecks(storage, null, []), /다른 탭/);
    assert.equal(stored, saved);
    assert.throws(() => saveNationalChecks(storage, saved, mergeNationalChecks([check], [{ ...check, target: "Changed game" }])));
    assert.equal(writes, 1);
    assert.throws(() => saveNationalChecks({ getItem: () => saved, setItem: () => { throw new Error("QuotaExceeded"); } }, saved, []), /QuotaExceeded/);
  } finally { await vite.close(); }
});

test("national review renders sourced observations and manual verification without accuracy claims", async () => {
  // The archive still validates its evidence, but it is no longer part of the evergreen studio.
  const vite = await createServer({ root: fileURLToPath(templateRoot), configFile: false, publicDir: false,
    server: { middlewareMode: true }, appType: "custom", logLevel: "silent" });
  let html;
  try {
    const { NationalTeamPanel } = await vite.ssrLoadModule("/app/national-team-panel.tsx");
    const { sampleReport } = await vite.ssrLoadModule("/app/sample-report.ts");
    html = renderToStaticMarkup(createElement(NationalTeamPanel, { report: sampleReport, nameOf: id => id }));
  } finally { await vite.close(); }
  assert.match(html, /국가대표 · 성향 관찰실/);
  assert.match(html, /소속팀에서 관찰된 선택/);
  assert.match(html, /대표팀 표본과 합산하지 않습니다/);
  assert.match(html, /기기 시각은 사전 예측을 인증하지 않습니다/);
  assert.match(html, /예상·기준 고정/);
  assert.match(html, /검증 기록 JSON 가져오기/);
  assert.match(html, /완료된 판정이 충돌하면 파일 전체를 취소/);
  assert.match(html, /관찰 경기/);
  assert.match(html, /대한민국 vs 베트남/);
  assert.match(html, /사후 관찰/);
  assert.match(html, /news=321214/);
});

test("starter preview files are removed", async () => {
  await assert.rejects(access(new URL("../app/_sites-preview", templateRoot)));
});
