/**
 * VWorld 국가중점데이터 「토지등급목록조회」(`ned/data/ladgrdList`) — 토지대장 등급 이력 수집.
 *
 * 계획서: docs/02-design/features/pre1990-land-grade-lookup.plan.md §4·§5.2
 *
 * 응답 형식(2026-12-20 실측, 전부 HTTP 200):
 *   정상     `{ladgrdVOList:{ladgrdVOList:[…], totalCount:"9", error:"", message:""}}`
 *   자료 없음 `{response:{totalCount:"0", error:"", message:""}}`
 *   키 오류   `{ladgrdVOList:{error:"INVALID_KEY", message:"등록되지 않은 인증키입니다."}}`
 * 공시가격 NED(`resultCode`)와 오류 필드 이름이 다르다.
 *
 * 같은 행이 두 번씩·순서 없이 올 때가 있다(인천 제물포구 내동 6-20: 13행 × 2) — 중복 제거·정렬은
 * `normalizeGradeHistory`가 한다. 행정구역 개편 지역도 **현행 PNU로만** 나온다(옛 PNU 0건 — 공시가격과 반대).
 */
import { vworldErrorMessage } from "@/lib/address/vworld-status";
import { normalizeGradeHistory, type LandGradeRecord } from "@/lib/address/pre1990-land-grade-pick";

const LADGRD_URL = "https://api.vworld.kr/ned/data/ladgrdList";
const PAGE_SIZE = 100;
/** 「토지등급」 — 다른 구분(있다면)은 고르지 않고 이름만 알린다(계획서 V-3) */
const LAND_GRADE_SE_CODE = "1";

interface LadgrdRow {
  ladGradChangeDe?: string;
  ladGrad?: string;
  ladGradSeCode?: string;
  ladGradSeCodeNm?: string;
}
interface LadgrdContainer {
  ladgrdVOList?: LadgrdRow | LadgrdRow[];
  totalCount?: string;
  error?: string;
  message?: string;
}

export interface LandGradeFetchResult {
  records: LandGradeRecord[];
  /** 「토지등급」 외 구분명 */
  otherKinds: string[];
  /** 수집이 중단됐다 — 부분 이력을 정상으로 쓰면 안 된다 */
  failed: boolean;
  /** VWorld가 요청을 거부한 원문(인증키 오류 등) */
  rejection?: string;
}

export async function fetchLandGradeHistory(
  pnu: string,
  apiKey: string,
  domain: { origin: string; host: string },
): Promise<LandGradeFetchResult> {
  const rows: LadgrdRow[] = [];
  for (let pageNo = 1; ; pageNo++) {
    const params = new URLSearchParams({
      key: apiKey, pnu, format: "json",
      numOfRows: String(PAGE_SIZE), pageNo: String(pageNo), domain: domain.host,
    });
    let data: { ladgrdVOList?: LadgrdContainer; response?: LadgrdContainer };
    try {
      const res = await fetch(`${LADGRD_URL}?${params}`, {
        cache: "no-store",
        headers: { Accept: "application/json", Referer: domain.origin },
      });
      if (!res.ok) {
        console.warn(`[ladgrdList] HTTP ${res.status}`);
        return { records: [], otherKinds: [], failed: true };
      }
      data = await res.json();
    } catch (err) {
      console.warn("[ladgrdList] fetch failed", err);
      return { records: [], otherKinds: [], failed: true };
    }
    const container = data.ladgrdVOList ?? data.response;
    if (container?.error) {
      const rejection = vworldErrorMessage("토지등급 조회 서비스", {
        code: container.error,
        text: container.message || `ladgrdList error=${container.error}`,
      });
      console.warn(`[ladgrdList] ${rejection}`);
      return { records: [], otherKinds: [], failed: true, rejection };
    }
    const raw = container?.ladgrdVOList;
    const page = raw ? (Array.isArray(raw) ? raw : [raw]) : [];
    rows.push(...page);
    const total = parseInt(container?.totalCount ?? "0", 10);
    if (page.length < PAGE_SIZE || (total > 0 && rows.length >= total)) break;
  }

  const records: LandGradeRecord[] = [];
  const otherKinds = new Set<string>();
  for (const r of rows) {
    if (r.ladGradSeCode !== LAND_GRADE_SE_CODE) {
      otherKinds.add(r.ladGradSeCodeNm || `구분코드 ${r.ladGradSeCode ?? "(없음)"}`);
      continue;
    }
    const grade = Number(r.ladGrad);
    // 형식이 틀린 행을 버리고 나머지로 고르면 그 행이 가리던 등급이 조용히 바뀐다 — 조회 실패로 올린다.
    if (!r.ladGradChangeDe || !/^\d{4}-\d{2}-\d{2}$/.test(r.ladGradChangeDe) || !/^\d+$/.test(r.ladGrad ?? "")) {
      const rejection = `토지등급 조회 서비스 응답 형식 오류: 변동일 ${r.ladGradChangeDe ?? "(없음)"} · 등급 ${r.ladGrad ?? "(없음)"}`;
      console.warn(`[ladgrdList] ${rejection}`);
      return { records: [], otherKinds: [], failed: true, rejection };
    }
    records.push({ changeDate: r.ladGradChangeDe, grade });
  }
  return { records: normalizeGradeHistory(records), otherKinds: [...otherKinds], failed: false };
}
