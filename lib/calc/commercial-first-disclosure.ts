/**
 * 상가·오피스텔 자산별 최초고시일(`cbFirstDisclosureDate`) — 화면(⑤)·④ 변환·⑧ 검증이 **같이 읽는** 단일 소스 (리뷰 2026-11 G-12 (b)).
 *
 * 근거 영 §164⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」 — 최초고시일은 자산마다 다르다(지방은 2023-01-01부터).
 * 주택 선례(`phdFirstDisclosureDate` · `house-first-disclosure.ts`)와 같은 구조: ① store 필드 하나 ② 엔진 leaf(`lib/tax-engine/commercial-first-disclosure.ts`) 판정
 * ③ 파생값은 store에 쓰지 않는다(useEffect → store 미러링 금지).
 *
 * ⚠️ 3중 패턴 — 비어 있는 값은 **미입력**이다. 화면은 빈 칸으로 두고 ④는 payload를 만들지 않으며(`buildCommercialBuildingValuation` undefined) ⑧은 차단한다.
 *    2005-01-01로 대신 채우지 않는다. 값 대체가 있는 곳은 둘뿐이고 둘 다 「종전 의미」다:
 *    ① `migrateAsset`(필드 신설 전 저장분 — 아래 `legacyCommercialFirstDisclosureDate`) ② 상속 §163⑨2호 경계(`commercialFirstDisclosureBoundaryOf` — 하한 이전 상속은 어느 날짜든 구간 안).
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import {
  COMMERCIAL_FIRST_DISCLOSURE_AFTER_ACQUISITION_MESSAGE,
  COMMERCIAL_FIRST_DISCLOSURE_FLOOR,
  COMMERCIAL_FIRST_DISCLOSURE_RANGE_MESSAGE,
  commercialFirstDisclosureBoundary,
  commercialFirstDisclosureDateInRange,
  isCommercialFirstDisclosureIsoDate,
  isCommercialPreFirstDisclosure,
} from "@/lib/tax-engine/commercial-first-disclosure";

type CbDateScope = Pick<AssetForm, "cbFirstDisclosureDate">;

/** 유효한 ISO 날짜(YYYY-MM-DD, 달력상 존재)면 그 값, 아니면 "" — 형식이 틀린 값은 ④가 보내지 않는다(⑧이 「유효하지 않습니다」로 먼저 막는다). */
export function commercialFirstDisclosureDateOf(asset: Partial<CbDateScope>): string {
  const d = asset.cbFirstDisclosureDate?.slice(0, 10) ?? "";
  return isCommercialFirstDisclosureIsoDate(d) ? d : "";
}

/** 상속·증여 §163⑨2호 구간의 끝 — 입력한 날짜(하한 이상)가 있으면 그 날짜, 없으면 2005-01-01(그 전 상속은 어떤 자산의 최초고시일보다도 앞선다). 엔진과 같은 leaf. */
export function commercialFirstDisclosureBoundaryOf(asset: Partial<CbDateScope>): string {
  return commercialFirstDisclosureBoundary(asset.cbFirstDisclosureDate);
}

/**
 * 라벨 꼬리표 — 「최초고시」 뒤에 붙인다. 비면 ""(날짜 미입력 — 2005로 단정하지 않는다) · 2005-01-01이면 「(2005)」(종전 문구와 같다) · 그 밖은 「(날짜)」.
 * 예) `최초고시${tag} ㎡당 호별고시가` · `최초고시시${tag} 건물 기준시가`.
 */
export function commercialFirstTag(date: string): string {
  if (!date) return "";
  return date === COMMERCIAL_FIRST_DISCLOSURE_FLOOR ? "(2005)" : `(${date})`;
}

/** 일괄 계산기 첫 시점 연도 — 날짜가 없으면 undefined(그 시점은 계산에서 빠진다 · 2005로 대신 채우지 않는다). */
export function commercialFirstYear(date: string): number | undefined {
  return date ? Number(date.slice(0, 4)) : undefined;
}

export type CommercialFirstDisclosureIssue = "missing" | "invalid" | "range" | "ineligible";

/**
 * ⑧ — 양도 환산(pre_disclosure) 경로의 최초고시일 사유. 없으면 null. 같은 판정을 ⑫(`refineCommercialFirstDisclosureDate`)가 쓴다 — 「⑧ 통과 ⇒ ⑫ 200」.
 *  · missing    — 미입력
 *  · invalid    — 형식·달력 오류
 *  · range      — 2005-01-01 전 · 양도일 뒤
 *  · ineligible — 취득일이 최초고시일과 같거나 뒤(취득 당시 이미 고시 — §164⑥ 대상 아님)
 * `transferDate`가 비면 상한은 보지 않는다.
 */
export function commercialFirstDisclosureIssue(
  asset: Partial<CbDateScope> & { acquisitionDate?: string },
  transferDate: string | undefined,
): CommercialFirstDisclosureIssue | null {
  const raw = asset.cbFirstDisclosureDate?.slice(0, 10) ?? "";
  if (!raw) return "missing";
  if (!isCommercialFirstDisclosureIsoDate(raw)) return "invalid";
  if (!commercialFirstDisclosureDateInRange(raw, transferDate)) return "range";
  if (!isCommercialPreFirstDisclosure(asset.acquisitionDate, raw)) return "ineligible";
  return null;
}

/** 상속·증여 경로 — 입력된 날짜의 형식·범위만 본다(상속개시일과의 순서는 오류가 아니다 — 날짜 ≤ 기준일이면 §164⑥ 대상이 아닐 뿐). 미입력은 통과. */
export function commercialInheritanceFirstDisclosureIssue(
  asset: Partial<CbDateScope>,
  transferDate: string | undefined,
): "invalid" | "range" | null {
  const raw = asset.cbFirstDisclosureDate?.slice(0, 10) ?? "";
  if (!raw) return null;
  if (!isCommercialFirstDisclosureIsoDate(raw)) return "invalid";
  return commercialFirstDisclosureDateInRange(raw, transferDate) ? null : "range";
}

export const COMMERCIAL_FIRST_DISCLOSURE_MISSING_MESSAGE =
  "이 자산의 기준시가 최초 고시일(해당 자산에 대하여 국세청장이 최초로 고시한 날)을 입력하세요 (소득세법 시행령 제164조 제6항)";
export const COMMERCIAL_FIRST_DISCLOSURE_INVALID_MESSAGE = "이 자산의 기준시가 최초 고시일이 유효하지 않습니다 (YYYY-MM-DD)";

/** 사유 → 문구 — ⑤ 경고와 ⑧이 같은 문자열을 쓴다(UI 통과 ↔ validate 차단 모순 금지). */
export function commercialFirstDisclosureMessage(issue: CommercialFirstDisclosureIssue): string {
  switch (issue) {
    case "missing": return COMMERCIAL_FIRST_DISCLOSURE_MISSING_MESSAGE;
    case "invalid": return COMMERCIAL_FIRST_DISCLOSURE_INVALID_MESSAGE;
    case "range": return COMMERCIAL_FIRST_DISCLOSURE_RANGE_MESSAGE;
    case "ineligible": return COMMERCIAL_FIRST_DISCLOSURE_AFTER_ACQUISITION_MESSAGE;
  }
}

/**
 * ③ migrate 전용 — 이 필드가 생기기 전에 저장된(키가 없는) 상가 자산이 종전 의미로 읽히게 하는 값.
 *
 * 종전 엔진은 최초고시일을 2005-01-01로 고정해 C(취득일~2005-01-01)를 계산했다. 그 값이 **실제로 계산에 쓰인 경우는 취득일 < 2005-01-01뿐**이다
 * (취득이 2005-01-01 이후면 C ≤ 0이라 준용이 빠졌다). 그 경우 「2005-01-01」을 명시로 채우면 옛 계산과 같은 C를 만든다(회귀 0).
 * 취득 ≥ 2005-01-01의 수동 pre_disclosure(옛 C가 조용히 빠지던 경로)는 **채우지 않는다** — 그 값이 이 필드를 만든 이유(오값)라 재현하지 않고, ⑧이 최초고시일을 묻는다.
 * 주택 선례: `inhHouseValFirstDisclosureDate`는 기본값 2005-04-30을 migrate가 채웠고(옛 입력 payload 불변), 매매 `phdFirstDisclosureDate`는 처음부터 필수였다.
 */
export function legacyCommercialFirstDisclosureDate(a: { assetKind?: string; acquisitionDate?: string }): string {
  const acq = a.acquisitionDate?.slice(0, 10);
  return a.assetKind === "commercial_building" && !!acq && acq < COMMERCIAL_FIRST_DISCLOSURE_FLOOR ? COMMERCIAL_FIRST_DISCLOSURE_FLOOR : "";
}
