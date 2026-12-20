/**
 * VWorld 국가중점데이터 「토지이동이력속성조회」(`ned/data/getLandMoveAttr`) — 「토지등급 조회」의 분할·합병 경고용.
 *
 * 계획서: docs/02-design/features/pre1990-land-grade-lookup.plan.md §12
 *
 * 응답 형식(2026-12-20 실측, 전부 HTTP 200):
 *   정상     `{landMoves:{field:[…], totalCount:"3", resultCode:"", resultMsg:""}}` — 1행이어도 배열
 *   자료 없음 `{response:{totalCount:"0", resultCode:"", resultMsg:""}}`
 *   키 오류   `{landMoves:{resultCode:"INVALID_KEY", resultMsg:"등록되지 않은 인증키입니다."}}`
 * 한 행 = 그 날(`ladMvmnDe`)의 이동 사유(`ladMvmnPrvonshCode`·`…CodeNm`)와 그 뒤 상태. 호근동 실측 코드:
 *   20 「분할되어 본번에 -N을 부함」(이 필지에서 떼어 냄) · 21 「604번에서 분할」(이 필지가 분할로 생김) ·
 *   30 「608 번과 합병」(다른 필지를 합침) · 31 「609-1번과 합병되어 말소」 · 40 지목변경 · 51 행정관할구역변경.
 * 등급 이력이 취득 당시 필지의 것이 아니게 되는 것은 21(분할 전 이력 없음 — 604-2)·30(남은 필지 이력만 — 609-1)뿐이다.
 */
import { vworldErrorMessage } from "@/lib/address/vworld-status";
import type { ParcelChangeEvent } from "@/lib/address/pre1990-land-grade-pick";

const LAND_MOVE_URL = "https://api.vworld.kr/ned/data/getLandMoveAttr";
const PAGE_SIZE = 100;
/** 21 = 분할로 생긴 필지 · 30 = 다른 필지를 합병한 필지 */
const PARCEL_CHANGE_CODES = new Set(["21", "30"]);

interface LandMoveRow {
  ladMvmnDe?: string;
  ladMvmnPrvonshCode?: string;
  ladMvmnPrvonshCodeNm?: string;
}
interface LandMoveContainer {
  field?: LandMoveRow | LandMoveRow[];
  totalCount?: string;
  resultCode?: string;
  resultMsg?: string;
}

export type LandMoveFetchResult = { ok: true; events: ParcelChangeEvent[] } | { ok: false; reason: string };

export async function fetchParcelChangeEvents(
  pnu: string,
  apiKey: string,
  domain: { origin: string; host: string },
): Promise<LandMoveFetchResult> {
  const rows: LandMoveRow[] = [];
  for (let pageNo = 1; ; pageNo++) {
    const params = new URLSearchParams({
      key: apiKey, pnu, format: "json",
      numOfRows: String(PAGE_SIZE), pageNo: String(pageNo), domain: domain.host,
    });
    let data: { landMoves?: LandMoveContainer; response?: LandMoveContainer };
    try {
      const res = await fetch(`${LAND_MOVE_URL}?${params}`, {
        cache: "no-store",
        headers: { Accept: "application/json", Referer: domain.origin },
      });
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      data = await res.json();
    } catch (err) {
      console.warn("[getLandMoveAttr] fetch failed", err);
      return { ok: false, reason: "연결 실패" };
    }
    const container = data.landMoves ?? data.response;
    if (!container) return { ok: false, reason: "응답 형식 오류" };
    if (container.resultCode) {
      return {
        ok: false,
        reason: vworldErrorMessage("토지이동 이력 조회 서비스", { code: container.resultCode, text: container.resultMsg || `resultCode=${container.resultCode}` }),
      };
    }
    const raw = container.field;
    const page = raw ? (Array.isArray(raw) ? raw : [raw]) : [];
    rows.push(...page);
    const total = parseInt(container.totalCount ?? "0", 10);
    if (page.length < PAGE_SIZE || (total > 0 && rows.length >= total)) break;
  }

  const events: ParcelChangeEvent[] = [];
  for (const r of rows) {
    const code = r.ladMvmnPrvonshCode ?? "";
    if (!PARCEL_CHANGE_CODES.has(code)) continue;
    // 날짜를 읽지 못하는 행을 버리면 경고가 조용히 사라진다 — 조회 실패로 올린다.
    if (!r.ladMvmnDe || !/^\d{4}-\d{2}-\d{2}$/.test(r.ladMvmnDe)) return { ok: false, reason: `이동일 형식 오류(${r.ladMvmnDe ?? "없음"})` };
    events.push({ date: r.ladMvmnDe, kind: code === "21" ? "split_from" : "merged", reason: (r.ladMvmnPrvonshCodeNm ?? "").replace(/\s+/g, " ").trim() });
  }
  events.sort((a, b) => a.date.localeCompare(b.date));
  return { ok: true, events };
}
