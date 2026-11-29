"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { DraftComparisonExport, DraftComparisonReplay } from "./draft-comparison";
import {
  COMPARISON_LIMIT,
  comparisonErrorText,
  createComparisonLibrary,
  type ComparisonEntry,
  type ComparisonLibrary,
} from "./draft-comparison-library";
import { validatePracticeName } from "./draft-practice-library";

const defaultLibrary = createComparisonLibrary();
const NAME_TEXT: Record<string, string> = {
  NAME_EMPTY: "비교 이름을 입력하세요.",
  NAME_TOO_LONG: "비교 이름은 50자 이하로 입력하세요.",
  NAME_INVALID_CHARS: "이름에 쓸 수 없는 문자가 있습니다.",
  NAME_DUPLICATE: "같은 이름의 비교가 이미 있습니다.",
};

/**
 * "이 기기 비교 보관함": saves the current A/B comparison (the same text as the JSON export) under a name and
 * reopens it after a reload through the same read-only replay as a JSON file. Saving, listing, opening and
 * deleting never change the current draft, roster, baseline A, assumption values/seed or a room.
 */
export function DraftComparisonLibraryPanel({ exportText, canSave, beginOpen, onOpen, library = defaultLibrary }: {
  /** The current comparison export, or null while there is nothing complete to save. */
  exportText: () => DraftComparisonExport | null;
  canSave: boolean;
  /** Reserves the replay view for one open request (null while a file is being read). */
  beginOpen: () => number | null;
  /** Shows a replayed saved comparison in the read-only replay view; false when the request was superseded. */
  onOpen: (ticket: number, label: string, replay: Extract<DraftComparisonReplay, { ok: true }>) => boolean;
  library?: ComparisonLibrary;
}) {
  const [entries, setEntries] = useState<ComparisonEntry[] | null>(null);
  const [damaged, setDamaged] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: "status" | "alert"; text: string } | null>(null);
  // A failed list read is not an empty library: the last known list stays and a retry is offered.
  const [listFailed, setListFailed] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const generation = useRef(0);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; generation.current++; }, []);
  const begin = () => { const token = ++generation.current; setBusy(true); return token; };
  const current = (token: number) => mounted.current && token === generation.current;

  const refresh = useCallback(async (token?: number) => {
    const own = token ?? ++generation.current;
    if (token === undefined) setBusy(true);
    try {
      const result = await library.list();
      if (!mounted.current || own !== generation.current) return;
      setEntries(result.entries); setDamaged(result.damaged); setListFailed(false);
    } catch (error) {
      if (mounted.current && own === generation.current) { setListFailed(true); setStatus({ tone: "alert", text: `보관함 목록을 읽지 못했습니다. ${comparisonErrorText(error)}` }); }
    } finally { if (mounted.current && own === generation.current) setBusy(false); }
  }, [library]);
  useEffect(() => { const timer = window.setTimeout(() => void refresh(), 0); return () => window.clearTimeout(timer); }, [refresh]);

  const total = (entries?.length ?? 0) + damaged.length;
  const nameCheck = useMemo(() => validatePracticeName(name, entries?.map((entry) => entry.name) ?? []), [name, entries]);
  const full = total >= COMPARISON_LIMIT;

  async function save() {
    if (!canSave || busy || !nameCheck.ok || full || entries === null || listFailed) return;
    const built = exportText();
    if (!built) return;
    if (!built.ok) { setStatus({ tone: "alert", text: built.message }); return; }
    const token = begin();
    setStatus(null); setConfirmDelete(null);
    try {
      const entry = await library.save(name, built.text);
      if (!current(token)) return;
      setName("");
      setStatus({ tone: "status", text: `“${entry.name}” 비교를 이 기기에 보관했습니다. 새로고침 후에도 읽기 전용으로 다시 열 수 있습니다.` });
    } catch (error) {
      if (current(token)) setStatus({ tone: "alert", text: comparisonErrorText(error) });
    }
    if (current(token)) await refresh(token);
  }

  async function open(entry: ComparisonEntry) {
    if (busy) return;
    const ticket = beginOpen();
    if (ticket === null) { setStatus({ tone: "alert", text: "비교 파일을 확인하는 중이라 열지 않았습니다. 확인이 끝난 뒤 다시 여세요." }); return; }
    const token = begin();
    setStatus(null); setConfirmDelete(null);
    try {
      const result = await library.open(entry.id);
      if (!current(token)) return;
      const shown = onOpen(ticket, `보관함 · ${result.entry.name}`, result.replay);
      setStatus(shown
        ? { tone: "status", text: `“${result.entry.name}”을(를) 다시 계산했고 기록과 일치합니다. 아래 재현 결과에 읽기 전용으로 표시합니다.` }
        : { tone: "status", text: `여는 사이 재현 결과를 닫았거나 다른 비교를 열어 “${result.entry.name}”은(는) 표시하지 않았습니다.` });
    } catch (error) {
      if (current(token)) setStatus({ tone: "alert", text: comparisonErrorText(error) });
    } finally { if (current(token)) setBusy(false); }
  }

  async function remove(id: string) {
    if (busy) return;
    const token = begin();
    setStatus(null); setConfirmDelete(null);
    try {
      await library.remove(id);
      if (current(token)) setStatus({ tone: "status", text: "보관한 비교를 삭제했습니다." });
    } catch (error) {
      if (current(token)) setStatus({ tone: "alert", text: comparisonErrorText(error) });
    }
    if (current(token)) await refresh(token);
  }

  return <section className="draft-comparison-library" aria-labelledby="draft-comparison-library-title">
    <h3 id="draft-comparison-library-title">이 기기 비교 보관함 · {entries === null ? listFailed ? "읽지 못함" : "확인 중" : `${total}/${COMPARISON_LIMIT}`}</h3>
    <p>지금의 기준 A·현재 B 비교를 이름을 붙여 이 브라우저에만 보관합니다(JSON 저장과 같은 내용). 새로고침 후 열면 저장된 분석 데이터로 다시 계산해 읽기 전용으로 보여 주며, 진행 중인 밴픽·가상 로스터·기준 A·가정값은 바뀌지 않습니다.</p>
    <div className="draft-comparison-actions">
      <label className="draft-comparison-library-name">
        <span>비교 이름</span>
        <input value={name} maxLength={120} onChange={(event) => setName(event.currentTarget.value)} disabled={busy} />
      </label>
      <button type="button" disabled={!canSave || busy || !nameCheck.ok || full || entries === null || listFailed} onClick={() => void save()}>이 비교 보관</button>
    </div>
    {!canSave && <p>기준 A와 현재 B를 비교할 수 있을 때 보관할 수 있습니다.</p>}
    {canSave && name.trim() !== "" && !nameCheck.ok && <p role="alert">{NAME_TEXT[nameCheck.code] ?? "이름을 확인하세요."}</p>}
    {full && <p>보관함이 가득 찼습니다. 기존 비교를 삭제한 뒤 보관하세요.</p>}
    {status && <p role={status.tone}>{status.text}</p>}
    {listFailed && <button type="button" disabled={busy} onClick={() => { setStatus(null); void refresh(); }}>보관함 다시 불러오기</button>}
    {entries !== null && !listFailed && total === 0 && <p>보관한 비교가 없습니다.</p>}
    {(entries?.length ?? 0) > 0 && <ul className="draft-comparison-library-list">{entries!.map((entry) => <li key={entry.id}>
      <div><strong>{entry.name}</strong><small>블루 {entry.summary.blue} · 레드 {entry.summary.red} · {entry.summary.game_number}세트 · 패치 {entry.summary.patch_id} · 기준 {entry.summary.cutoff.slice(0, 10)} · 보관 {entry.created_at.slice(0, 10)}</small></div>
      <button type="button" disabled={busy} onClick={() => void open(entry)} aria-label={`${entry.name} 비교 열기`}>열기</button>
      {confirmDelete === entry.id
        ? <button type="button" disabled={busy} onClick={() => void remove(entry.id)} aria-label={`${entry.name} 비교 삭제 확인`}>삭제 확인</button>
        : <button type="button" disabled={busy} onClick={() => setConfirmDelete(entry.id)} aria-label={`${entry.name} 비교 삭제`}>삭제</button>}
    </li>)}</ul>}
    {damaged.length > 0 && <ul className="draft-comparison-library-list">{damaged.map((id, index) => <li key={id || `damaged-${index}`}>
      <div><strong>손상된 항목</strong><small>읽을 수 없어 열지 않습니다. 삭제하면 자리가 비워집니다.</small></div>
      {id && <button type="button" disabled={busy} onClick={() => void remove(id)} aria-label={`손상된 비교 ${index + 1} 삭제`}>삭제</button>}
    </li>)}</ul>}
  </section>;
}
