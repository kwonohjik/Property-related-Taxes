/**
 * 조특법 §30의5(창업자금)·§30의6(가업승계) 증여세 과세특례 — 증여일 기준 연혁표 (단일 소스)
 *
 * 증여세 2-스트림(gift-special-stream.ts — 한도·공제·세율, 한도 초과 이관 excessToOrdinary)·가산세 서식 판정
 * (gift-special-stream-spill.ts → gift-penalty-streams.ts)·가업자산상당액(gift-family-business-asset-equivalent.ts)·
 * 상속세 사전증여 과세표준 자동 도출(inheritance-prior-gift-taxbase.ts)·⑤ 입력 화면·⑧·⑫가 모두 이 표를 읽는다.
 * 각 구간은 그 날짜 「이후 증여하는(증여받는) 분」부터다 — 개정 법률마다 부칙 일반 적용례(§2④)가 증여일 기준이고,
 * 2023·2024 개정은 경과조치(그 전 증여는 종전 규정)까지 두었다.
 *
 * 2026-12-09 KoreanLaw MCP로 각 시행본 본문과 부칙 원문을 읽었다.
 *   §30의5① — 공제 5억·세율 10%는 전 구간 같다.
 *     2006.1.1. 법률 제7839호(MST 72568) 신설 — 「증여세과세가액 30억원을 한도로 한다」
 *     2016.1.1. 제13560호(MST 177204) — 「30억원(창업을 통하여 10명 이상을 신규 고용한 경우에는 50억원)」
 *               부칙 §2④ 「이 법 시행 이후 상속이 개시되거나 증여받는 경우부터」(§48은 ②항 경과조치뿐)
 *     2023.1.1. 제19199호(MST 247473) — 「50억원(…100억원)」, 부칙 §34① 그 전 창업자금 증여는 종전 규정
 *   §30의6①
 *     2008.1.1. 제8827호(MST 82345) 신설 — 주식등 「증여세 과세가액 30억원을 한도로 한다」·5억 공제·10%
 *     2014.1.1. 제12173호(MST 149368, 부칙 §2④) — 「그 주식등의 가액 중 … 가업자산상당액에 대한 증여세 과세가액
 *               (30억원을 한도로 한다)」. 2013.12.31. 이전 증여에는 가업자산상당액 개념이 없다(주식등 전체가 대상).
 *               ※ 정의 조문 조특령 §27의6⑨(현행 ⑩)은 대통령령 제25211호로 2014.2.21. 신설 — 부칙 §2④ 「이 영 시행 후
 *                 … 증여하는 분부터」. 2014.1.1.~2.20. 증여분의 가업자산상당액 산정 근거는 확인 필요(법률 시행일 기준으로 둔다).
 *     2015.1.1. 제12853호(MST 165311, 부칙 §2④) — 「(100억원을 한도로 한다)에서 5억원을 공제하고 세율을 100분의 10
 *               (과세표준이 30억원을 초과하는 경우 그 초과금액에 대해서는 100분의 20)」 — 2022.12.31. 시행본까지 같다.
 *     2023.1.1. 제19199호 — 영위기간 10년 300억·20년 400억·30년 600억 한도, 10억 공제, 60억 초과분 20%.
 *               부칙 §35① 그 전 증여는 종전 규정.
 *     2024.1.1. 제19936호(MST 257993) — 120억 초과분 20%. 부칙 §38① 「이 법 시행 전에 증여를 받은 경우에 대한 증여세
 *               세율의 적용에 관하여는 … 종전의 규정에 따른다」(세율만).
 *     2027.7.1. 제22152호(MST 292831, 2027-01-02 실독) — 가업 = 상증법 §18의2①1호(20년 이상), 한도 20년 이상 50년 미만
 *               「경영 연수(年數, 1년 미만의 기간은 산입하지 아니한다) × 20억원」·50년 이상 1천억원. 공제·세율 불변.
 *               부칙 §49 그 전 증여는 종전 규정. ⑦ 업종 안분(대통령령 위임)은 반영하지 않는다.
 *   가업 영위 10년 이상 요건은 2027.6.30.까지 전 구간에 있다(2008~2014 본문 「10년 이상 계속하여 경영한」, 2015~ 상증법 §18② 가업).
 *
 * 표 첫 구간보다 앞선 증여일(신설 전)은 ⑧·⑫가 막는다(lib/calc/special-treatment-era-rule.ts). 엔진을 직접 부르면
 * 첫 구간 값을 쓴다.
 *
 * Pure Engine: DB 호출 없음. 날짜는 "YYYY-MM-DD" 문자열 비교.
 */

export interface StartupFundEra {
  /** 이 날 이후 증여분부터 */
  from: string;
  /** 증여세 과세가액 한도 */
  limit: number;
  /** 창업을 통하여 10명 이상 신규 고용한 경우의 한도 — 없으면 고용 분기 없음 */
  limitHighHires?: number;
  /** 증여세 과세가액에서 빼는 공제 */
  deduction: number;
  /** 세율 (단일) */
  rate: number;
}

export interface FamilyBusinessEra {
  from: string;
  /** 한도 — 영위기간과 무관 (limitByYears가 없을 때) */
  limit?: number;
  /** 영위기간별 한도 (긴 기간부터) — 2023.1.1. 이후 */
  limitByYears?: readonly { minYears: number; limit: number }[];
  /** 영위기간을 비운 입력을 10년으로 보지 않는다 — 2027.7.1. 이후(한도가 연수마다 다르다) */
  yearsRequired?: boolean;
  /** 표 행을 나열하지 않고 쓰는 한도 문구 — 2027.7.1. 이후 */
  limitRuleText?: string;
  deduction: number;
  lowRate: number;
  /** 과세표준이 이 금액을 넘으면 넘는 부분에 highRate — 없으면 단일 세율 */
  highRateThreshold?: number;
  highRate?: number;
  /** 「가업자산상당액」에만 특례·한도를 거는가 (2014.1.1. 이후) */
  assetEquivalent: boolean;
}

const BILLION = 100_000_000;

export const STARTUP_FUND_ERAS: readonly StartupFundEra[] = [
  { from: "2006-01-01", limit: 30 * BILLION, deduction: 5 * BILLION, rate: 0.1 },
  { from: "2016-01-01", limit: 30 * BILLION, limitHighHires: 50 * BILLION, deduction: 5 * BILLION, rate: 0.1 },
  { from: "2023-01-01", limit: 50 * BILLION, limitHighHires: 100 * BILLION, deduction: 5 * BILLION, rate: 0.1 },
];

const LIMIT_BY_YEARS_2023 = [
  { minYears: 30, limit: 600 * BILLION },
  { minYears: 20, limit: 400 * BILLION },
  { minYears: 10, limit: 300 * BILLION },
] as const;

/** 2027.7.1. 이후 — 50년 이상 1,000억, 20~49년은 연수 × 20억 (1년 미만은 「이상」 비교라 버려진다) */
const LIMIT_BY_YEARS_2027 = [
  { minYears: 50, limit: 1_000 * BILLION },
  ...Array.from({ length: 30 }, (_, i) => ({ minYears: 49 - i, limit: (49 - i) * 20 * BILLION })),
];

export const FAMILY_BUSINESS_ERAS: readonly FamilyBusinessEra[] = [
  { from: "2008-01-01", limit: 30 * BILLION, deduction: 5 * BILLION, lowRate: 0.1, assetEquivalent: false },
  { from: "2014-01-01", limit: 30 * BILLION, deduction: 5 * BILLION, lowRate: 0.1, assetEquivalent: true },
  {
    from: "2015-01-01", limit: 100 * BILLION, deduction: 5 * BILLION,
    lowRate: 0.1, highRateThreshold: 30 * BILLION, highRate: 0.2, assetEquivalent: true,
  },
  {
    from: "2023-01-01", limitByYears: LIMIT_BY_YEARS_2023, deduction: 10 * BILLION,
    lowRate: 0.1, highRateThreshold: 60 * BILLION, highRate: 0.2, assetEquivalent: true,
  },
  {
    from: "2024-01-01", limitByYears: LIMIT_BY_YEARS_2023, deduction: 10 * BILLION,
    lowRate: 0.1, highRateThreshold: 120 * BILLION, highRate: 0.2, assetEquivalent: true,
  },
  {
    from: "2027-07-01", limitByYears: LIMIT_BY_YEARS_2027, deduction: 10 * BILLION,
    lowRate: 0.1, highRateThreshold: 120 * BILLION, highRate: 0.2, assetEquivalent: true,
    yearsRequired: true, limitRuleText: "경영 연수 × 20억원(50년 이상 1000억원)",
  },
];

/** 증여일이 속하는 구간 — 첫 구간 전이면 첫 구간(신설 전 증여는 ⑧·⑫가 막는다) */
function eraAt<T extends { from: string }>(eras: readonly T[], giftDate: string): T {
  let found = eras[0];
  for (const era of eras) if (giftDate >= era.from) found = era;
  return found;
}

export function startupFundEraAt(giftDate: string): StartupFundEra {
  return eraAt(STARTUP_FUND_ERAS, giftDate);
}

export function familyBusinessEraAt(giftDate: string): FamilyBusinessEra {
  return eraAt(FAMILY_BUSINESS_ERAS, giftDate);
}

/** 창업자금 한도 — 고용 분기가 없는 구간이면 10명 이상 신규 고용 여부를 보지 않는다 */
export function startupFundLimit(era: StartupFundEra, newHiresAtLeast10: boolean | undefined): number {
  return newHiresAtLeast10 && era.limitHighHires !== undefined ? era.limitHighHires : era.limit;
}

/** 특례 요건인 가업 영위 최소 햇수 — 표의 가장 짧은 기간(2027.7.1. 이후 20년), 표가 없는 구간은 10년 */
export function familyBusinessMinYears(era: FamilyBusinessEra): number {
  return Math.min(...(era.limitByYears ?? [{ minYears: 10 }]).map((r) => r.minYears));
}

/** 가업승계 한도 — 최소 햇수 미만(특례 불가)은 호출부가 먼저 거른다 */
export function familyBusinessLimit(era: FamilyBusinessEra, businessYears: number): number {
  if (era.limitByYears) {
    const row = era.limitByYears.find((r) => businessYears >= r.minYears);
    return (row ?? era.limitByYears[era.limitByYears.length - 1]).limit;
  }
  return era.limit as number;
}

/** 특례 공제액 — 상속세 사전증여 과세표준 자동 도출과 증여세 특례 스트림이 같이 쓴다 */
export function specialTreatmentDeductionAt(type: "startup" | "family_business", giftDate: string): number {
  return type === "startup" ? startupFundEraAt(giftDate).deduction : familyBusinessEraAt(giftDate).deduction;
}

/** 가업자산상당액(§30의6①)을 적용하는 증여일인가 — 2014.1.1. 이후 */
export function familyBusinessAssetEquivalentApplies(giftDate: string): boolean {
  return familyBusinessEraAt(giftDate).assetEquivalent;
}

// ============================================================
// 연령 요건 연혁표 — 금액 표와 따로 둔다(2008.1.1. 경계는 금액이 바뀌지 않는다)
// ============================================================
//
// 2026-12-09 KoreanLaw MCP 실독. 각 구간은 그 날짜 이후 증여분부터(부칙 일반 적용례 §2④가 증여일 기준).
//   §30의5① 2006.1.1. 제7839호 신설(MST 72568)·2007.6.1. 시행본(MST 79214) —
//     「30세 이상이거나 혼인한 거주자가 창업을 목적으로 65세 이상의 부모 … 로부터」
//   §30의5① 2008.1.1. 제8827호(MST 82345, <개정 2007.12.31>) 이후 — 「18세 이상인 거주자가 … 60세 이상의 부모」.
//     2016.1.1.(MST 177204)·2023.1.1.(MST 247473)·현행(2026.9.18. 시행본)도 같다.
//     제8827호 부칙 §2④ 「이 법 시행 후 최초로 상속이 개시되거나 증여하는 분부터 적용한다」 — 연령 요건의 별도 경과조치 없음.
//   §30의6① 2008.1.1. 신설 이후 「18세 이상인 거주자가 … 60세 이상의 부모」 — 2015.1.1.(MST 165311)·2023.1.1.·현행 같음.
//   나이는 만 나이(민법 §158). 판정 기준일은 증여일로 읽었다(법문 「…세 이상인 거주자가 … 증여받는 경우」 — 해석례 확인 필요).

export interface SpecialTreatmentAgeEra {
  from: string;
  /** 수증자 최저 만 나이 */
  minDoneeAge: number;
  /** 최저 나이 미만이어도 「혼인한 거주자」면 충족하는가 (2006.1.1.~2007.12.31. 창업자금) */
  marriedDoneeQualifies: boolean;
  /** 증여자(부모) 최저 만 나이 */
  minDonorAge: number;
}

export const STARTUP_FUND_AGE_ERAS: readonly SpecialTreatmentAgeEra[] = [
  { from: "2006-01-01", minDoneeAge: 30, marriedDoneeQualifies: true, minDonorAge: 65 },
  { from: "2008-01-01", minDoneeAge: 18, marriedDoneeQualifies: false, minDonorAge: 60 },
];

export const FAMILY_BUSINESS_AGE_ERAS: readonly SpecialTreatmentAgeEra[] = [
  { from: "2008-01-01", minDoneeAge: 18, marriedDoneeQualifies: false, minDonorAge: 60 },
];

export function specialTreatmentAgeEraAt(
  type: "startup" | "family_business",
  giftDate: string,
): SpecialTreatmentAgeEra {
  return eraAt(type === "startup" ? STARTUP_FUND_AGE_ERAS : FAMILY_BUSINESS_AGE_ERAS, giftDate);
}

/** 증여일 현재 연령 사실 — 만 나이(정수) */
export interface SpecialTreatmentAgeFacts {
  doneeAge?: number;
  donorAge?: number;
  /** 수증자가 혼인한 거주자인가 — 혼인 요건이 있는 구간에서만 읽는다(미입력 = 아니오) */
  doneeMarried?: boolean;
}

/**
 * 증여일 시행본 연령 요건 판정 — 엔진 게이트(gift-special-stream.ts)·⑤·⑧·⑫가 같이 쓴다.
 * 이미 아는 사실 하나로 요건을 못 갖추면 "unmet", 그 밖에 빠진 나이가 있으면 "missing", 모두 갖추면 "met".
 */
export function specialTreatmentAgeMet(
  type: "startup" | "family_business",
  giftDate: string,
  facts: SpecialTreatmentAgeFacts,
): "met" | "unmet" | "missing" {
  const era = specialTreatmentAgeEraAt(type, giftDate);
  const marriedOk = era.marriedDoneeQualifies && facts.doneeMarried === true;
  const donee =
    marriedOk || (facts.doneeAge !== undefined && facts.doneeAge >= era.minDoneeAge)
      ? "met"
      : facts.doneeAge === undefined ? "missing" : "unmet";
  const donor =
    facts.donorAge === undefined ? "missing" : facts.donorAge >= era.minDonorAge ? "met" : "unmet";
  if (donee === "unmet" || donor === "unmet") return "unmet";
  return donee === "met" && donor === "met" ? "met" : "missing";
}

/** 「혼인한 거주자」 질문이 판정에 쓰이는가 — 혼인 요건 구간 + 수증자 나이 미상 또는 최저 나이 미만 */
export function specialTreatmentMarriedQuestionApplies(
  type: "startup" | "family_business",
  giftDate: string,
  doneeAge: number | undefined,
): boolean {
  const era = specialTreatmentAgeEraAt(type, giftDate);
  return era.marriedDoneeQualifies && (doneeAge === undefined || doneeAge < era.minDoneeAge);
}

/** 증여일 시행본 연령 요건 문구 (화면·경고 공용) */
export function specialTreatmentAgeRequirementText(
  type: "startup" | "family_business",
  giftDate: string,
): string {
  const era = specialTreatmentAgeEraAt(type, giftDate);
  const donee = era.marriedDoneeQualifies
    ? `수증자 만 ${era.minDoneeAge}세 이상이거나 혼인한 거주자`
    : `수증자 만 ${era.minDoneeAge}세 이상`;
  return `${donee}, 부모 만 ${era.minDonorAge}세 이상`;
}
