/**
 * 유사상장법인 자동 선정 — 평가심의위원회 운영규정 §19(요건)·§20(선정방법)
 *
 * 근거: 국세청 「평가심의위원회 운영 규정」(훈령 제2752호, 2026.7.7. 시행 — KoreanLaw MCP 2026-12-17 조회)
 *   §19①1호  일반기준 가~바목 (바목 = 1주당 경상이익·1주당 순자산가액 양수)
 *   §19①2호  업종기준 — 같은 중분류 이내, 도·소매 및 소비자용품 수리업은 소분류 이내
 *   §19①3호  규모기준 — 총자산가액·매출액이 평가대상의 5배를 초과하지 않을 것
 *   §19④     선정 불가 법인(집합투자기구·기업인수목적회사·지주회사 등)
 *   §20①     기준 충족 법인 중 세세분류 같은 2개 이상 → 세분류·소분류·중분류 순, 끝까지 2개 미달이면 1개
 *   §20②     자본이익률이 가장 근접한 상위 2개·하위 2개
 *   §20③④   자본이익률 = 당기순이익 ÷ 자산총계 (1년 미만 사업연도는 × 12 ÷ 월수)
 *            — 산식은 규정에 이미지로만 있어 별지 제4호 서식 부표2 작성요령 2의 텍스트로 확인
 *   §18①4호  유사상장법인이 1개 이상 있을 것 (2017 서식의 「최소 2개」가 아니라 규정 본문을 따름)
 *
 * 사용자 결정(2026-12-17, docs/00-pm/similar-listed-company-selection.plan.md §4):
 *   Q-1 규정 순서 — 기준으로 먼저 거르고 업종 단계를 정한 뒤 자본이익률로 고른다.
 *   Q-2 동률(평가대상과 같은 값 · 순위 경계 동률)이면 자동 선정을 멈춘다.
 *   Q-4 업종코드 앞 2자리 45·46·47·95 → 소분류에서 멈춘다(95는 확인 필요).
 *
 * total 함수 — 어떤 입력에도 throw하지 않는다(blocked 결과로 돌려준다). 클라이언트 합계 경로가
 * try/catch 없이 엔진을 부르기 때문이다(property-valuation.ts의 evaluateAllEstateItems).
 * 자본이익률은 십진 문자열을 ×10⁸ BigInt로 바꿔 교차곱으로 비교한다(부동소수 금지).
 */

import type { SimilarListedCompany } from "./similar-listed-comparison";

/** 운영규정 §19①3호 — 「5배를 초과하지 않을 것」(5배는 통과) */
export const SIMILAR_LISTED_SCALE_MULTIPLE = 5;
/** 후보 입력 한도 — 근거 규정 없음(화면 길이 제한, 계획서 D-6) */
export const SIMILAR_LISTED_MAX_CANDIDATES = 30;
/** 소분류에서 멈추는 중분류 — 도매 및 소매업(45·46·47)·소비자용품 수리업(95, 확인 필요) (Q-4) */
export const SIMILAR_LISTED_CAP_DIVISIONS: readonly string[] = ["45", "46", "47", "95"];
/** 「소비자용품 수리업」이 중분류 95인지 확인하지 못했다 — 결과 화면에 「확인 필요」 */
export const SIMILAR_LISTED_UNVERIFIED_DIVISION = "95";

/** 평가대상 — 평가기준일이 속하는 사업연도의 직전 사업연도 기준 (§19②③·§20③) */
export interface SimilarListedSelectionTarget {
  /** 세세분류 5자리 숫자 */
  industryCode: string;
  /** 자산총계(원) > 0 */
  totalAssets: number;
  /** 매출액(원) > 0 */
  sales: number;
  /** 당기순이익(원) — 음수 허용 */
  netIncome: number;
  /** 직전 사업연도 월수 1~12 (1개월 미만은 1개월) */
  fiscalMonths: number;
}

/** 후보 — 유사상장법인 비교요소일람표에서 옮겨 적은 값 */
export interface SimilarListedCandidate {
  name: string;
  /** 세세분류 5자리 숫자 */
  industryCode: string;
  /** 자본이익률 십진 문자열 (예: "0.0645") — 정수부 1~2자리, 소수 8자리 이하, 음수 허용 */
  roe: string;
  /** 직전 사업연도 자산총계(원) */
  totalAssets: number;
  /** 직전 사업연도 매출액(원) */
  sales: number;
  /** 1주당 경상이익 — §19①1호 바목 판정 + 선정 시 §21 비교평가 입력 */
  perShareOrdinaryIncome: number;
  /** 1주당 순자산가액 — 위와 같음 */
  perShareNetAsset: number;
  /** 평가기준일 이전 2개월간 종가평균액 — 선정된 법인만 필수 */
  avgClosingPrice?: number;
  /** §19①1호 가~마목 충족(사용자 확인) */
  generalCriteriaMet: boolean;
  /** §19④ 선정 불가 법인 */
  excludedEntity: boolean;
}

export interface SimilarListedSelectionInput {
  target: SimilarListedSelectionTarget;
  candidates: SimilarListedCandidate[];
}

export type SimilarListedPrefixLen = 5 | 4 | 3 | 2;

/** 후보별 첫 번째로 걸린 탈락 사유 (판정 순서 = 나열 순서) */
export type SimilarListedRejectCode =
  | "excluded_entity"
  | "general_criteria"
  | "non_positive_metrics"
  | "scale_assets"
  | "scale_sales"
  | "industry"
  | "not_in_level"
  | "rank_out"
  | "tie_blocked";

export interface SimilarListedCandidateVerdict {
  index: number;
  name: string;
  roeText: string;
  /** 평가대상과 일치하는 업종코드 접두 길이 (0 = 중분류도 다름) */
  matchedPrefixLen: 0 | 2 | 3 | 4 | 5;
  entityOk: boolean;
  generalOk: boolean;
  positiveOk: boolean;
  scaleAssetsOk: boolean;
  scaleSalesOk: boolean;
  industryOk: boolean;
  qualified: boolean;
  inLevelGroup: boolean;
  side?: "upper" | "lower";
  /** side 안 근접 순위 (1 = 가장 근접) */
  rank?: number;
  selected: boolean;
  rejectCode?: SimilarListedRejectCode;
}

export type SimilarListedBlockedReason =
  | "invalid_input"
  | "no_candidate"
  | "tie_equal_to_target"
  | "tie_at_boundary";

export interface SimilarListedSelectionResult {
  status: "selected" | "blocked";
  blockedReason?: SimilarListedBlockedReason;
  blockedMessage?: string;
  tiedNames?: string[];
  appliedPrefixLen?: SimilarListedPrefixLen;
  appliedLevelLabel?: "세세분류" | "세분류" | "소분류" | "중분류";
  /** §20① 단서 — 1개 선정 */
  singleSelection: boolean;
  /** 도·소매·소비자용품 수리업 소분류 상한 적용 (Q-4) */
  capApplied: boolean;
  /** 평가대상 업종이 중분류 95 → 「확인 필요」 */
  unverifiedDivision95: boolean;
  /** 평가대상 자본이익률 = numerator ÷ denominator (BigInt 문자열) · roeText = 소수 6자리 절사 */
  target: { numerator: string; denominator: string; roeText: string };
  /** 입력 순서 */
  verdicts: SimilarListedCandidateVerdict[];
  /** 자본이익률 내림차순 (별지 제4호 서식 작성요령 4 — 높은 법인 상단) · 비교평가 입력 */
  selectedCompanies: SimilarListedCompany[];
}

const PREFIX: SimilarListedPrefixLen[] = [5, 4, 3, 2];
const LEVEL_LABEL = { 5: "세세분류", 4: "세분류", 3: "소분류", 2: "중분류" } as const;
const MSG_HEAD = "유사상장법인 비교평가 — ";
const ROE_RE = /^-?\d{1,2}(\.\d{1,8})?$/;
const CODE_RE = /^\d{5}$/;
const ROE_SCALE = 100_000_000n;

const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);
const isPosInt = (v: unknown): v is number => isInt(v) && v > 0;
const isNonNegInt = (v: unknown): v is number => isInt(v) && v >= 0;
const label = (i: number, name: string) => `${i + 1}번째 후보${name.trim() ? `(${name.trim()})` : ""}`;

/** "0.0645" → 6_450_000n (×10⁸). 형식은 호출 전에 ROE_RE로 확인한다. */
function roeScaled(roe: string): bigint {
  const neg = roe.startsWith("-");
  const [intPart, frac = ""] = (neg ? roe.slice(1) : roe).split(".");
  const v = BigInt(intPart) * ROE_SCALE + BigInt((frac + "00000000").slice(0, 8));
  return neg ? -v : v;
}

/** 분수 → 부호 보존 소수 6자리 절사 문자열 */
function fractionText(num: bigint, den: bigint): string {
  const neg = num < 0n !== den < 0n && num !== 0n;
  const n = num < 0n ? -num : num;
  const d = den < 0n ? -den : den;
  const scaled = (n * 1_000_000n) / d;
  const intPart = scaled / 1_000_000n;
  const frac = (scaled % 1_000_000n).toString().padStart(6, "0");
  return `${neg ? "-" : ""}${intPart}.${frac}`;
}

function scaledText(v: bigint): string {
  return fractionText(v, ROE_SCALE);
}

/** 형식 검증 — 오류 문구 또는 null. throw 없음. */
export function similarListedSelectionShapeError(s: SimilarListedSelectionInput): string | null {
  const t = s.target;
  if (
    !t ||
    typeof t.industryCode !== "string" ||
    !CODE_RE.test(t.industryCode) ||
    !isPosInt(t.totalAssets) ||
    !isPosInt(t.sales) ||
    !isInt(t.netIncome) ||
    !isInt(t.fiscalMonths) ||
    t.fiscalMonths < 1 ||
    t.fiscalMonths > 12
  ) {
    return `${MSG_HEAD}평가대상 법인의 업종코드(세세분류 5자리 숫자)·직전 사업연도 자산총계·매출액을 양수로, 월수를 1~12 정수로, 당기순이익을 정수로 입력하세요. (평가심의위원회 운영규정 §19①2·3호·§20③·④)`;
  }
  const cs = s.candidates;
  if (!Array.isArray(cs) || cs.length < 1 || cs.length > SIMILAR_LISTED_MAX_CANDIDATES) {
    return `${MSG_HEAD}후보 법인을 1개 이상 ${SIMILAR_LISTED_MAX_CANDIDATES}개 이하로 입력하세요. (화면 입력 한도)`;
  }
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (
      typeof c.industryCode !== "string" ||
      !CODE_RE.test(c.industryCode) ||
      typeof c.roe !== "string" ||
      !ROE_RE.test(c.roe.trim()) ||
      !isNonNegInt(c.totalAssets) ||
      !isNonNegInt(c.sales) ||
      !isInt(c.perShareOrdinaryIncome) ||
      !isInt(c.perShareNetAsset) ||
      (c.avgClosingPrice !== undefined && !Number.isFinite(c.avgClosingPrice))
    ) {
      return `${MSG_HEAD}${label(i, c.name ?? "")}의 업종코드(5자리)·자본이익률(소수 8자리 이하 숫자)·자산총계·매출액·1주당 경상이익·1주당 순자산가액을 확인하세요. (평가심의위원회 운영규정 §19①·§20③)`;
    }
  }
  return null;
}

function matchedLen(a: string, b: string): 0 | 2 | 3 | 4 | 5 {
  for (const k of PREFIX) if (a.slice(0, k) === b.slice(0, k)) return k;
  return 0;
}

function emptyTarget() {
  return { numerator: "0", denominator: "1", roeText: "0.000000" };
}

/** 유사상장법인 자동 선정 — total 함수 */
export function selectSimilarListedCompanies(s: SimilarListedSelectionInput): SimilarListedSelectionResult {
  const shapeErr = similarListedSelectionShapeError(s);
  if (shapeErr) {
    return {
      status: "blocked",
      blockedReason: "invalid_input",
      blockedMessage: shapeErr,
      singleSelection: false,
      capApplied: false,
      unverifiedDivision95: false,
      target: emptyTarget(),
      verdicts: [],
      selectedCompanies: [],
    };
  }

  const t = s.target;
  const division = t.industryCode.slice(0, 2);
  const capApplied = SIMILAR_LISTED_CAP_DIVISIONS.includes(division);
  const minLen: SimilarListedPrefixLen = capApplied ? 3 : 2;
  const unverifiedDivision95 = division === SIMILAR_LISTED_UNVERIFIED_DIVISION;

  // 평가대상 자본이익률 r_T = (NI × 12) ÷ (TA × 월수)
  const tNum = BigInt(t.netIncome) * 12n;
  const tDen = BigInt(t.totalAssets) * BigInt(t.fiscalMonths);
  const target = { numerator: tNum.toString(), denominator: tDen.toString(), roeText: fractionText(tNum, tDen) };
  const tTA5 = BigInt(t.totalAssets) * BigInt(SIMILAR_LISTED_SCALE_MULTIPLE);
  const tSales5 = BigInt(t.sales) * BigInt(SIMILAR_LISTED_SCALE_MULTIPLE);

  // 1. 후보별 기준 판정 (§19)
  const verdicts: SimilarListedCandidateVerdict[] = s.candidates.map((c, index) => {
    const matchedPrefixLen = matchedLen(c.industryCode, t.industryCode);
    const entityOk = !c.excludedEntity;
    const generalOk = c.generalCriteriaMet === true;
    const positiveOk = c.perShareOrdinaryIncome > 0 && c.perShareNetAsset > 0;
    const scaleAssetsOk = BigInt(c.totalAssets) <= tTA5;
    const scaleSalesOk = BigInt(c.sales) <= tSales5;
    const industryOk = matchedPrefixLen >= minLen;
    const checks: Array<[boolean, SimilarListedRejectCode]> = [
      [entityOk, "excluded_entity"],
      [generalOk, "general_criteria"],
      [positiveOk, "non_positive_metrics"],
      [scaleAssetsOk, "scale_assets"],
      [scaleSalesOk, "scale_sales"],
      [industryOk, "industry"],
    ];
    const firstFail = checks.find(([ok]) => !ok);
    return {
      index,
      name: c.name,
      roeText: scaledText(roeScaled(c.roe.trim())),
      matchedPrefixLen,
      entityOk,
      generalOk,
      positiveOk,
      scaleAssetsOk,
      scaleSalesOk,
      industryOk,
      qualified: !firstFail,
      inLevelGroup: false,
      selected: false,
      ...(firstFail ? { rejectCode: firstFail[1] } : {}),
    };
  });

  const base = { capApplied, unverifiedDivision95, target, verdicts };
  const qualified = verdicts.filter((v) => v.qualified);

  // 2. 업종 단계 (§20①) — 처음으로 2개 이상인 단계
  const level = PREFIX.filter((k) => k >= minLen).find(
    (k) => qualified.filter((v) => v.matchedPrefixLen >= k).length >= 2,
  );
  const toCompany = (v: SimilarListedCandidateVerdict): SimilarListedCompany => {
    const c = s.candidates[v.index];
    return {
      name: c.name,
      avgClosingPrice: c.avgClosingPrice ?? 0,
      perShareOrdinaryIncome: c.perShareOrdinaryIncome,
      perShareNetAsset: c.perShareNetAsset,
    };
  };
  const markNotInLevel = (k: number) => {
    for (const v of qualified) {
      if (v.matchedPrefixLen >= k) v.inLevelGroup = true;
      else v.rejectCode = "not_in_level";
    }
  };

  if (level === undefined) {
    if (qualified.length === 1) {
      // §20① 단서 — 가장 넓은 단계에서도 1개 → 그 1개
      markNotInLevel(minLen);
      const only = qualified[0];
      only.selected = true;
      return {
        status: "selected",
        ...base,
        appliedPrefixLen: minLen,
        appliedLevelLabel: LEVEL_LABEL[minLen],
        singleSelection: true,
        selectedCompanies: [toCompany(only)],
      };
    }
    return {
      status: "blocked",
      blockedReason: "no_candidate",
      blockedMessage: `${MSG_HEAD}자동 선정 불가 — 일반·업종·규모기준을 모두 충족하는 후보가 없습니다(유사상장법인 1개 이상 필요). 후보 입력을 확인하거나 「직접 입력」으로 선정하세요. (평가심의위원회 운영규정 §18①4호·§20①)`,
      ...base,
      singleSelection: false,
      selectedCompanies: [],
    };
  }

  markNotInLevel(level);
  const group = qualified.filter((v) => v.inLevelGroup);

  // 3. 자본이익률 비교 (§20②) — r_c vs r_T 교차곱
  const scaledOf = new Map(group.map((v) => [v.index, roeScaled(s.candidates[v.index].roe.trim())]));
  const cmp = (v: SimilarListedCandidateVerdict) => {
    const lhs = scaledOf.get(v.index)! * tDen;
    const rhs = tNum * ROE_SCALE;
    return lhs > rhs ? 1 : lhs < rhs ? -1 : 0;
  };
  const levelInfo = { appliedPrefixLen: level, appliedLevelLabel: LEVEL_LABEL[level] };

  const equal = group.filter((v) => cmp(v) === 0);
  if (equal.length > 0) {
    for (const v of equal) v.rejectCode = "tie_blocked";
    const names = equal.map((v) => v.name.trim() || `${v.index + 1}번째 후보`);
    return {
      status: "blocked",
      blockedReason: "tie_equal_to_target",
      blockedMessage: `${MSG_HEAD}후보 ${names.join("·")}의 자본이익률이 평가대상(${target.roeText})과 같아 상위·하위를 정할 수 없습니다. 「직접 입력」으로 유사상장법인을 고르세요. (평가심의위원회 운영규정 §20②)`,
      tiedNames: names,
      ...base,
      ...levelInfo,
      singleSelection: false,
      selectedCompanies: [],
    };
  }

  const sc = (v: SimilarListedCandidateVerdict) => scaledOf.get(v.index)!;
  const upper = group.filter((v) => cmp(v) > 0).sort((a, b) => (sc(a) < sc(b) ? -1 : sc(a) > sc(b) ? 1 : 0));
  const lower = group.filter((v) => cmp(v) < 0).sort((a, b) => (sc(a) > sc(b) ? -1 : sc(a) < sc(b) ? 1 : 0));

  for (const [list, side, sideLabel] of [
    [upper, "upper", "상위"],
    [lower, "lower", "하위"],
  ] as const) {
    if (list.length >= 3 && sc(list[1]) === sc(list[2])) {
      const tied = list.filter((v) => sc(v) === sc(list[1]));
      for (const v of tied) v.rejectCode = "tie_blocked";
      const names = tied.map((v) => v.name.trim() || `${v.index + 1}번째 후보`);
      return {
        status: "blocked",
        blockedReason: "tie_at_boundary",
        blockedMessage: `${MSG_HEAD}${sideLabel} 2번째 순위에 자본이익률이 같은 후보 ${names.join("·")}가 있어 어느 쪽을 뽑을지 정할 수 없습니다. 「직접 입력」으로 유사상장법인을 고르세요. (평가심의위원회 운영규정 §20②)`,
        tiedNames: names,
        ...base,
        ...levelInfo,
        singleSelection: false,
        selectedCompanies: [],
      };
    }
    list.forEach((v, i) => {
      v.side = side;
      v.rank = i + 1;
      if (i < 2) v.selected = true;
      else v.rejectCode = "rank_out";
    });
  }

  const selected = [...upper.slice(0, 2).reverse(), ...lower.slice(0, 2)];
  return {
    status: "selected",
    ...base,
    ...levelInfo,
    singleSelection: false,
    selectedCompanies: selected.map(toCompany),
  };
}
