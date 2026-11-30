/**
 * 비사업용 토지(NBL) 자동조회 헬퍼 — vWorld 개별공시지가·용도지역(도시지역 여부)
 *
 * 토지가액(당해·직전) = 개별공시지가(원/㎡) × 면적 × 지분.
 * 도시편입일 자체는 vWorld가 제공하지 않으므로(토지이용계획 registDt는 실제
 * 고시일이 아닌 데이터 적재·갱신일) 자동입력하지 않고, 용도지역명으로
 * 도시지역 "여부"만 판정해 편입일 입력 보조 안내에 사용한다.
 */

import { recommendLandPriceYear } from "@/lib/utils/land-price-year";
import { currentYearNoticeDate } from "@/lib/hooks/useStandardPriceLookup";
import { isNoticeAfterReference } from "@/lib/hooks/useStandardPriceLookup";

/**
 * 수입금액비율 토지가액(당해·직전) 조회 연도 — NBL2611-V6-PU07.
 *
 * 「소득세법 시행령」 §168의11④: 당해 과세기간의 토지가액 = 당해 과세기간 종료일(과세기간 중 양도 시 양도일)의 기준시가.
 * 직전 과세기간의 토지가액은 같은 정의를 직전 과세기간에 적용한 직전 과세기간 종료일(전년 12.31.)의 기준시가다.
 * 새로운 기준시가가 고시되기 전에 양도하면 직전의 기준시가에 의하고(「소득세법 시행령」 §164③), 개별공시지가는 매년
 * 5월 31일까지 결정·공시되므로(「부동산 가격공시에 관한 법률 시행령」 §21①) 12.31.의 기준시가는 그 해 공시분이다
 * → 직전 공시연도 = 양도연도 − 1.
 * 종전에는 직전을 「당해 − 1」로 잡아, 양도일이 1~5월이면(당해 = 전년 공시) 전전년 공시지가를 채웠다.
 *
 * @param transferDate 양도일 `YYYY-MM-DD`
 */
export function resolveNblLandValueYears(transferDate: string): { currentYear: number; priorYear: number } {
  const currentYear = recommendLandPriceYear(transferDate);
  const transferYear = Number.parseInt(transferDate.slice(0, 4), 10);
  const priorYear = recommendLandPriceYear(`${transferYear - 1}-12-31`);
  return { currentYear, priorYear };
}

export interface LandLookupResult {
  /** 개별공시지가 (원/㎡) */
  pricePerSqm: number;
  /** 적용 연도 (응답 stdrYear) */
  year: string;
  /** 용도지역명 (예: "일반상업지역") — vWorld 토지특성정보 prposArea1Nm */
  zoneName?: string;
  /** 응답의 실제 공시일 `YYYYMMDD`(NED `pblntfDe`) — 응답에 없으면 생략(추정하지 않는다) */
  announcedDate?: string;
}

/** 응답 공시일 → `YYYYMMDD` — NED `pblntfDe`는 "YYYY-MM-DD"(`currentYearNoticeDate` 주석). 형식이 아니면 undefined. */
function noticeOf(json: { announcedDate?: unknown }): string | undefined {
  const d = String(json.announcedDate ?? "").replace(/-/g, "");
  return /^\d{8}$/.test(d) ? d : undefined;
}

/**
 * 국토계획법 용도지역 4분류 중 도시지역(주거·상업·공업·녹지) 여부.
 * 관리지역·농림지역·자연환경보전지역은 비도시지역.
 * 비도시 키워드를 먼저 배제해 "보전녹지지역"(녹지=도시) 등 충돌을 방지한다.
 */
export function isUrbanZone(zoneName: string): boolean {
  if (!zoneName) return false;
  if (/관리지역|농림지역|자연환경보전지역/.test(zoneName)) return false;
  return /주거|상업|공업|녹지/.test(zoneName);
}

/** standard-price land 프록시 응답 원문 */
async function fetchLandPriceJson(jibun: string, year: string) {
  const params = new URLSearchParams({ jibun, propertyType: "land", year });
  const res = await fetch(`/api/address/standard-price?${params}`);
  return { res, json: await res.json() };
}

/** 개별공시지가·용도지역 1회 조회 (standard-price land 프록시). */
export async function lookupLandPrice(jibun: string, year: string): Promise<LandLookupResult> {
  const { res, json } = await fetchLandPriceJson(jibun, year);
  if (!res.ok || json.error) {
    throw new Error(json.error?.message ?? "조회 실패");
  }
  const price = Number(json.price) || 0;
  if (price <= 0) throw new Error(`${year}년 공시지가 없음`);
  return {
    pricePerSqm: price,
    year: String(json.year ?? year),
    zoneName: typeof json.zoneName === "string" ? json.zoneName : undefined,
    announcedDate: noticeOf(json),
  };
}

/**
 * 당해 토지가액용 공시지가 — 양도일 현재 공시된 개별공시지가(§168의11④ 「양도일의 기준시가」 · 토지 기준시가 =
 * 개별공시지가 「소득세법」 §99①1호가 · 새 기준시가 고시 전 양도는 직전 기준시가 「소득세법 시행령」 §164③).
 *
 * 고정 경계(`resolveNblLandValueYears().currentYear` = 5/31 전이면 전년도)로 조회한 뒤, 그 연도가 양도연도보다 앞이면
 * 양도연도분을 다시 조회해 **실제** 공시일 ≤ 양도일로 확인될 때만 그 값을 쓴다 — 같은 양도일의 양도시 토지 공시지가 칸
 * (`LandPriceLookupField` 자동 모드 · 리뷰 G-1 (나))과 같은 판정(`currentYearNoticeDate`·`isNoticeAfterReference` 단일 소스)이라
 * 두 곳이 같은 연도를 고른다(사용자 결정 2026-11-30 · 결정 5를 이 경로에 적용). 공시일을 모르거나 재조회가 실패하면 고정 경계 값.
 * 직전 토지가액(직전 과세기간 종료일 = 전년 12.31. 기준시가)은 양도일과 무관해 여기서 다루지 않는다.
 * 고정 경계 연도가 양도연도와 같으면(5/31 이후 양도) 공시일을 확인하지 않고 채운다 — 공시가 5/31보다 늦은 해의 공시 전
 * 양도분은 양도시 칸과 같은 값이고, 화면이 돌려준 실제 공시일(`announcedDate`)로 같은 경고를 한다(사용자 결정 2026-11-30).
 *
 * 당해분 확인 조회의 실제 공시일은 채우지 않았어도 `probe`로 돌려준다(`LandPriceLookupField` `LookupInfo.probe`와 같다) —
 * 화면이 양도일이 바뀐 뒤 지금 적용될 연도를 조회 없이 다시 판정하는 근거다.
 *
 * @param transferDate 양도일 `YYYY-MM-DD`
 */
export async function lookupNblCurrentLandPrice(
  jibun: string,
  transferDate: string,
): Promise<LandLookupResult & { probe?: { year: string; notice: string } }> {
  const { currentYear } = resolveNblLandValueYears(transferDate);
  const base = await lookupLandPrice(jibun, String(currentYear));
  const refYear = transferDate.slice(0, 4);
  if (!(currentYear < Number(refYear))) return base;
  try {
    const cur = await fetchLandPriceJson(jibun, refYear);
    const d = currentYearNoticeDate(cur.res.ok, cur.json, refYear);
    if (d && !isNoticeAfterReference(d, transferDate)) {
      return {
        pricePerSqm: Number(cur.json.price),
        year: refYear,
        zoneName: typeof cur.json.zoneName === "string" ? cur.json.zoneName : undefined,
        announcedDate: d,
        probe: { year: refYear, notice: d },
      };
    }
    if (d) return { ...base, probe: { year: refYear, notice: d } };
  } catch { /* 당해분 확인 실패 — 고정 경계 값을 그대로 쓴다 */ }
  return base;
}
