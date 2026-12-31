/**
 * 조정대상지역 다주택 중과 가산율 — 시행일별 역사 데이터 (소득세법 §104⑦).
 *
 * 개정 없는 확정 역사 데이터(정적 상수). 양도일 기준 적용.
 *   ~2018.3.31      : §104⑦ 시행 전. 구 §104④ 지정지역 가산(2017.8.3.~)은 미반영 — 고지만(SR1225-112)
 *   2018.4.1~2021.5.31 : 2주택 +10%p / 3주택+ +20%p
 *   2021.6.1~          : 2주택 +20%p / 3주택+ +30%p (현행)
 *
 * 근거: 소득세법 §104⑦ 현행(KoreanLaw MST285523 본문 +20/+30 확인) + 시행일별 변천
 *       (국세청 양도세 세율 안내·다출처 일치). 한시 유예(2022.5.10~2026.5.9)는 본 가산율과
 *       별개로 isSurchargeSuspended가 처리.
 *
 * 2026.5.10.~12.31. 양도분도 2027.1.1. 이후 예정신고 · 확정신고하면 2027년 가산율이다(같은 법 부칙 §14②).
 * §104⑧(법률 제22151호 · 2026.12.22. 공포) — 「보유기간 등을 고려하여 대통령령으로 정하는 주택」은 2027 · 2028년 양도분의 가산율이 낮다.
 * 대상 주택을 정하는 시행령이 없어 사용자의 답(`SurchargeReliefAnswer`)을 받는다. 유예와 달리 장기보유특별공제 배제는 그대로다.
 */

/** 시행일 내림차순 — 첫 매칭(transferDate >= from) 적용. */
export const MULTI_HOUSE_SURCHARGE_RATE_HISTORY = [
  { from: "2021-06-01", multi_house_2: 0.2, multi_house_3plus: 0.3 },
  { from: "2018-04-01", multi_house_2: 0.1, multi_house_3plus: 0.2 },
] as const;

/** §104⑦ 시행일 — 이 날짜 이전 양도분은 §104⑦ 시행 전. 구 §104④ 지정지역 가산은 미반영(SR1225-112 — 고지만). */
export const MULTI_HOUSE_SURCHARGE_START_DATE = "2018-04-01";

/** 로컬 달력 기준 일자 키(UTC 성분) — `sec104-5-2-proviso-era.ts`와 같은 규약 */
const dayKey = (d: Date): string =>
  `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;

/**
 * SR1225-30 — 가산율 개정 시행일이 낀 과세기간(2021년)의 **시행일 전** 양도면 그때의 §104⑦ 가산율, 아니면 `undefined`.
 * 같은 과세기간에 가산율이 다른 중과 주택은 과세표준을 합산하지 않고 가산율별로 따로 계산해 더한다(사용자 결정 Q-16).
 * 가산율이 하나뿐인 과세기간(2018.4.1.~2020년 · 2022년~)은 나눌 이유가 없어 `undefined`다 — 합산 식별자 · 통산 키가 그대로다.
 * 지방세법 §103의3⑩의 가산율도 같은 날(2021.6.1.) 바뀌었다(`local-surcharge-rate-history.ts`).
 */
export function surchargeEraSplitRate(
  transferDate: Date,
  surchargeType: "multi_house_2" | "multi_house_3plus",
): number | undefined {
  const rate = resolveSurchargeAddonRate(transferDate, surchargeType, undefined);
  if (rate === null) return undefined;
  const day = dayKey(transferDate);
  const laterInSameYear = MULTI_HOUSE_SURCHARGE_RATE_HISTORY.some((t) => t.from.slice(0, 4) === day.slice(0, 4) && day < t.from);
  return laterInSameYear ? rate : undefined;
}

/** 「대통령령으로 정하는 주택」(§104⑧)인가에 대한 자산별 답 */
export type SurchargeReliefAnswer = "yes" | "no" | "unknown";

/** §104⑧ 완화 가산율 — `[from, until)` 양도분 */
const SURCHARGE_RELIEF_TIERS = [
  { from: "2028-01-01", until: "2029-01-01", multi_house_2: 0.1, multi_house_3plus: 0.15 },
  { from: "2027-01-01", until: "2028-01-01", multi_house_2: 0.05, multi_house_3plus: 0.1 },
  // 부칙 §14② — 2027.1.1. 이후 예정신고 · 확정신고하는 경우에만(`resolveSurchargeReliefAnswer`)
  { from: "2026-05-10", until: "2027-01-01", multi_house_2: 0.05, multi_house_3plus: 0.1 },
] as const;

/** 완화 대상일 때의 가산율. 완화 기간이 아닌 양도는 `null` — 이 값이 있는 양도에만 완화 대상 여부를 묻는다. */
export function resolveSurchargeReliefRate(
  transferDate: Date,
  surchargeType: "multi_house_2" | "multi_house_3plus",
): number | null {
  const t = SURCHARGE_RELIEF_TIERS.find((x) => transferDate >= new Date(x.from) && transferDate < new Date(x.until));
  return t ? t[surchargeType] : null;
}

/** 부칙 §14②의 양도인가(2026.5.10.~12.31.) — 완화 대상 주택이어도 2027.1.1. 이후 예정신고 · 확정신고를 해야 한다. */
export const isRetroSurchargeReliefPeriod = (transferDate: Date): boolean =>
  transferDate >= new Date("2026-05-10") && transferDate < new Date("2027-01-01");

/**
 * 완화 여부 — 주택 요건(§104⑧)과, 2026년 양도분이면 신고 시기 요건(부칙 §14②)을 합친 답.
 * 하나라도 «아님»이면 아님이고, 모두 «예»일 때만 완화한다. 그 밖은 모름이다(원칙 가산율 + 병기).
 */
export function resolveSurchargeReliefAnswer(
  transferDate: Date,
  house: SurchargeReliefAnswer | undefined,
  filedFrom2027: SurchargeReliefAnswer | undefined,
): SurchargeReliefAnswer {
  const answers = isRetroSurchargeReliefPeriod(transferDate) ? [house, filedFrom2027] : [house];
  if (answers.includes("no")) return "no";
  return answers.every((a) => a === "yes") ? "yes" : "unknown";
}

/** 완화 기간(2026.5.10.~2028.12.31.)의 양도인가 — 완화 대상 여부를 묻는 범위 */
export const isSurchargeReliefPeriod = (transferDate: Date): boolean => resolveSurchargeReliefRate(transferDate, "multi_house_2") !== null;

/**
 * 양도일·중과유형에 해당하는 중과 가산율을 반환한다.
 * @param relief 완화 여부(`resolveSurchargeReliefAnswer`가 합친 답) — `"yes"`만 완화한다(모르면 원칙 가산율 · 계획서 Q-1). 빠뜨리면 완화가 조용히 사라지므로 필수 인자다.
 * @returns 가산율(0.05~0.3). 2018.4.1 이전 양도분은 `null`(§104⑦ 시행 전. 구 §104④ 지정지역 가산은 미반영 — SR1225-112).
 */
export function resolveSurchargeAddonRate(
  transferDate: Date,
  surchargeType: "multi_house_2" | "multi_house_3plus",
  relief: SurchargeReliefAnswer | undefined,
): number | null {
  const reliefRate = relief === "yes" ? resolveSurchargeReliefRate(transferDate, surchargeType) : null;
  if (reliefRate !== null) return reliefRate;
  for (const tier of MULTI_HOUSE_SURCHARGE_RATE_HISTORY) {
    if (transferDate >= new Date(tier.from)) return tier[surchargeType];
  }
  return null;
}
