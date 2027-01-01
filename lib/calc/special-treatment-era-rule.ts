/**
 * 조특법 §30의5(창업자금)·§30의6(가업승계) 증여세 과세특례 — 신설 전 증여일 차단 (⑧·⑫ 단일 소스)
 *
 * 두 조문은 각각 신설 법률의 일반 적용례(부칙 §2④ 「이 법 중 상속세 및 증여세에 관한 개정규정은 이 법 시행 후
 * 최초로 상속이 개시되거나 증여하는 분부터 적용한다」)를 따른다. 조문별 적용례는 없다. 그 전 증여에는 특례가 없어
 * 일반 증여다 — 증여세는 일반 세율·공제로, 상속세는 상증법 §13①1호의 10년 합산기간 안에서만 가산한다.
 *   - §30의5 — 법률 제7839호(2005.12.31. 공포, 2006.1.1. 시행, MST 72568) 신설. 직전 시행본(MST 70281)에는 조문 없음.
 *   - §30의6 — 법률 제8827호(2007.12.31. 공포, 2008.1.1. 시행, MST 82345) 신설. 직전 시행본(MST 79043)에는 조문 없음.
 *   (2026-12-09 KoreanLaw MCP 본문·부칙 원문 실독)
 *
 * 사전증여 행: 상속 ⑧ `validatePriorGift` · 증여 ⑧ `priorGiftRowsError`·`giftDeductionEraError` · ⑫ `priorGiftSchema`.
 * 금번 증여: ⑧ `giftDeductionEraError`(주 건·동시증여 추가 건) · ⑫ `refineGiftDateEraInputs`.
 * 값을 바꾸지 않고 막는다(특례 표시를 몰래 일반 증여로 바꾸면 입력과 계산이 달라진다).
 */
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { FAMILY_BUSINESS_GIFT_AMENDED_FROM } from "@/lib/calc/family-business-gift-amendment";
import { FAMILY_BUSINESS_GIFT_AMENDED_MESSAGE } from "@/lib/calc/family-business-gift-amendment";
import { familyBusinessMinYears } from "@/lib/tax-engine/special-treatment-eras";
import { format, localTodayAsUtc } from "@/lib/tax-engine/utc-date";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { exclusionClause } from "@/lib/tax-engine/gift-special-exclusion-gate";
import { STARTUP_FUND_ERAS } from "@/lib/tax-engine/special-treatment-eras";
import { FAMILY_BUSINESS_ERAS } from "@/lib/tax-engine/special-treatment-eras";
import { startupFundEraAt } from "@/lib/tax-engine/special-treatment-eras";
import { familyBusinessEraAt } from "@/lib/tax-engine/special-treatment-eras";
import { familyBusinessLimit } from "@/lib/tax-engine/special-treatment-eras";
import { startupFundLimit } from "@/lib/tax-engine/special-treatment-eras";
import { specialTreatmentAgeMet } from "@/lib/tax-engine/special-treatment-eras";
import { specialTreatmentAgeEraAt } from "@/lib/tax-engine/special-treatment-eras";
import { specialTreatmentAgeRequirementText } from "@/lib/tax-engine/special-treatment-eras";
import { specialTreatmentAgeLaw } from "@/lib/tax-engine/gift-special-age-gate";
import { specialTreatmentDonorIssue } from "@/lib/tax-engine/gift-special-donor-gate";
import type { SpecialTreatmentDonorFacts } from "@/lib/tax-engine/gift-special-donor-gate";

type SpecialTreatmentKind = "startup" | "family_business";

/** 신설 법률 시행일 — 이 날 이후 증여분부터 특례 적용(연혁표 첫 구간 — 엔진과 같은 표) */
const ENACTED_FROM: Record<SpecialTreatmentKind, string> = {
  startup: STARTUP_FUND_ERAS[0].from,
  family_business: FAMILY_BUSINESS_ERAS[0].from,
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 특례를 골랐는데 증여일이 그 조문 신설 전인가. 증여일 공란·형식 오류는 증여일 검증이 따로 막는다. */
export function specialTreatmentBeforeEnactment(
  type: SpecialTreatmentKind | "" | undefined,
  giftDate: string | undefined,
): boolean {
  if (type !== "startup" && type !== "family_business") return false;
  if (!giftDate || !ISO_DATE.test(giftDate)) return false;
  return giftDate < ENACTED_FROM[type];
}

const MESSAGES: Record<SpecialTreatmentKind, string> = {
  startup:
    `창업자금 증여세 과세특례(${TAX_CREDIT.STARTUP_FUND})는 2006.1.1. 시행 후 최초로 증여하는 분부터 적용합니다 ` +
    `(${TAX_CREDIT.STARTUP_FUND_ENACTMENT_ADDENDA}). 증여일을 확인하고, 그 전 증여는 일반 증여로 입력하세요.`,
  family_business:
    `가업승계 증여세 과세특례(${TAX_CREDIT.FAMILY_BUSINESS})는 2008.1.1. 시행 후 최초로 증여하는 분부터 적용합니다 ` +
    `(${TAX_CREDIT.FAMILY_BUSINESS_ENACTMENT_ADDENDA}). 증여일을 확인하고, 그 전 증여는 일반 증여로 입력하세요.`,
};

/** 2027.7.1. 개정 §30의6 구간의 가업승계 특례인가 */
function familyBusinessAmendedGift(type: SpecialTreatmentKind | "" | undefined, giftDate: string | undefined): boolean {
  return type === "family_business" && !!giftDate && ISO_DATE.test(giftDate) && giftDate >= FAMILY_BUSINESS_GIFT_AMENDED_FROM;
}

/** 금번 증여 — 신설 전이거나 2027.7.1. 개정 가업승계이면 차단 문구, 아니면 null */
export function specialTreatmentEraMessage(
  type: SpecialTreatmentKind | "" | undefined,
  giftDate: string | undefined,
): string | null {
  if (specialTreatmentBeforeEnactment(type, giftDate)) return MESSAGES[type as SpecialTreatmentKind];
  return familyBusinessAmendedGift(type, giftDate) ? FAMILY_BUSINESS_GIFT_AMENDED_MESSAGE : null;
}

/** 사전증여 1회차 — 상속 ⑧ `validatePriorGift`와 ⑫ `priorGiftSchema` 공용. 2027.7.1. 개정 구간 회차는 막지 않는다 */
export function checkSpecialTreatmentEraRule(gift: {
  giftDate?: string;
  specialTreatmentType?: SpecialTreatmentKind;
}): string | null {
  return specialTreatmentBeforeEnactment(gift.specialTreatmentType, gift.giftDate)
    ? MESSAGES[gift.specialTreatmentType as SpecialTreatmentKind]
    : null;
}

/** 증여세 사전증여 목록 — 첫 위반 회차를 「사전증여 N: …」으로. ⑫는 회차마다 `priorGiftSchema`가 같은 문구를 낸다. */
export function priorGiftsSpecialTreatmentEraError(
  priorGifts: readonly { giftDate?: string; specialTreatmentType?: SpecialTreatmentKind }[],
): string | null {
  for (let i = 0; i < priorGifts.length; i++) {
    const m = checkSpecialTreatmentEraRule(priorGifts[i]);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}

// ─── 사전증여 특례 행 — 같은 수증자·같은 유형 앞 회차(2020.1.1. 이후 가업승계는 수증자 무관)와 한도 초과 차단 (⑧·⑫ 단일 소스 · RO2612 확인 필요 2·별건 2) ───

interface SpecialPriorRow {
  giftDate?: string;
  giftAmount?: number;
  specialTreatmentType?: SpecialTreatmentKind;
  doneeId?: string;
  /** 「상속인에게 증여」 토글 — 수증자 필수 범위(`checkSpecialTreatmentDoneeRule`) */
  isHeir?: boolean;
  beneficiaryType?: "heir" | "legatee" | "corporate";
  /** 가업승계 행 — 그 회차 증여일 현재 부모 가업 영위기간(년). 2023.1.1. 이후 증여분 한도(§30의6① 각 호)에만 쓴다 */
  familyBusinessYears?: number;
  /** 창업자금 행 — 창업을 통하여 10명 이상 신규 고용했는가. 2016.1.1. 이후 증여분 한도(§30의5① 괄호)에만 쓴다 */
  startupNewHiresAtLeast10?: boolean;
}

/** 특례로 셀 수 있는 회차 — 특례 표시·증여일 형식·신설 후·가액 있음(그 밖은 다른 검사가 막는다) */
function isCountableSpecialRow(g: SpecialPriorRow): boolean {
  return (
    (g.specialTreatmentType === "startup" || g.specialTreatmentType === "family_business") &&
    Boolean(g.giftDate && ISO_DATE.test(g.giftDate)) &&
    !specialTreatmentBeforeEnactment(g.specialTreatmentType, g.giftDate) &&
    (g.giftAmount ?? 0) > 0
  );
}

/**
 * 같은 수증자·같은 특례 유형의 앞 회차(증여일 순, 같은 날이면 입력 순). 수증자 구분은 doneeId
 * (없으면 그 회차만 — `familyBusinessMultiDoneeAutoTaxBase`와 같은 관례. 수증자 미선택 특례 행은 자동값을 계산하지 않는다 —
 * prior-gift-auto-tax.ts `specialPriorGiftDirectTaxReason`. 「상속인에게 증여」 켜진 미선택 행은 ⑧·⑫가 먼저 막는다 —
 * `checkSpecialTreatmentDoneeRule`. 토글 꺼진 행(상속인이 아닌 사람)은 이 함수에서 혼자 센다 — 한계, 행 안내로 알린다.
 * 한도 검사는 2020.1.1. 이후 가업승계 행에 한해 수증자와 관계없이 더 넣는다 — `checkSpecialTreatmentLimitRule`. 이 함수는
 * 기납부 자동값(`specialPriorGiftTaxAt`)도 쓰므로 같은 수증자만 둔다).
 * 창업자금은 §30의5① 후단 「창업자금을 2회 이상 증여받거나 부모로부터 각각 증여받는 경우에는 각각의 증여세 과세가액을
 * 합산하여 적용한다」. 가업승계는 증여세 계산기 특례 스트림(gift-special-stream.ts)과 같이 합산한다 — §30의6⑤는
 * §30의5 ⑧~⑬만 준용해 ① 후단은 근거가 아니다. 실무 근거는 별지 제10호의2서식 부표 2 ⑦(「해당 증여일 전에 동일
 * 과세특례를 적용받은 증여재산에 대한 과세가액」)·재산세과-2392 — 합산 근거 조문은 확인 필요.
 */
export function earlierSameDoneeSpecialIndices(gifts: readonly SpecialPriorRow[], index: number): number[] {
  const t = gifts[index];
  if (!isCountableSpecialRow(t)) return [];
  const sameDonee = (g: SpecialPriorRow) => t.doneeId !== undefined && g.doneeId === t.doneeId;
  return gifts
    .map((_, i) => i)
    .filter((i) => {
      const g = gifts[i];
      if (i === index || !isCountableSpecialRow(g) || g.specialTreatmentType !== t.specialTreatmentType || !sameDonee(g)) return false;
      return (g.giftDate as string) < (t.giftDate as string) || (g.giftDate === t.giftDate && i < index);
    });
}

/** 증여일 구간에서 가능한 가장 큰 한도 — 창업은 10명 이상 신규 고용 한도, 가업은 영위기간 가장 긴 구간 한도 */
export function specialTreatmentMaxLimit(type: SpecialTreatmentKind, giftDate: string): number {
  if (type === "startup") {
    const era = startupFundEraAt(giftDate);
    return era.limitHighHires ?? era.limit;
  }
  const era = familyBusinessEraAt(giftDate);
  return era.limitByYears ? Math.max(...era.limitByYears.map((r) => r.limit)) : (era.limit as number);
}

/**
 * 조특법 §30의6②(수증자 2명 이상 1인 의제) 적용 시작일 — 법률 제16835호(2019.12.31. 신설, 2020.1.1. 시행, MST 212779)
 * 부칙 §2④ 「이 법 중 상속세 및 증여세에 관한 개정규정은 이 법 시행 이후 상속이 개시되거나 증여받는 경우부터 적용한다」.
 * 그 전 시행본 §30의6에는 이 조항이 없다(2026-12-09 KoreanLaw MCP 원문). 그 전 2인 이상 증여의 처리는 확인 필요.
 * 기납부 자동값(prior-gift-auto-tax.ts)·한도 검사(`checkSpecialTreatmentLimitRule`)·증여세 ⑤ 안내가 같은 상수를 쓴다.
 */
export const FAMILY_BUSINESS_MULTI_DONEE_FROM = "2020-01-01";

/** §30의6② 1인 의제 누적 대상 — 셀 수 있는 가업승계 특례 행, 증여일 2020.1.1. 이후, 영리법인 행 아님(②는 「거주자」) */
function isMultiDoneeFamilyBusinessRow(g: SpecialPriorRow): boolean {
  return (
    isCountableSpecialRow(g) &&
    g.specialTreatmentType === "family_business" &&
    (g.giftDate as string) >= FAMILY_BUSINESS_MULTI_DONEE_FROM &&
    g.beneficiaryType !== "corporate"
  );
}

/**
 * 2020.1.1. 이후 가업승계 행의 1인 의제 앞 회차 — 수증자와 관계없이(토글 꺼진 행·수증자 미선택 행 포함) 증여일이 2020.1.1.
 * 이후인 앞 가업승계 특례 행(증여일 순, 같은 날이면 입력 순). 2020.1.1. 전 다른 수증자 행은 넣지 않는다(사용자 결정 2-1 —
 * 포함 여부 해석례 없음, `familyBusinessPre2020OtherDoneeNotice`로 알린다). 회사(가업) 구분 칸은 없다 — 법규과-1077
 * (회사·부모가 달라도 1인 의제, 해석례 1건).
 */
function earlierMultiDoneeFamilyBusinessIndices(gifts: readonly SpecialPriorRow[], index: number): number[] {
  const t = gifts[index];
  if (!isMultiDoneeFamilyBusinessRow(t)) return [];
  return gifts
    .map((_, i) => i)
    .filter((i) => {
      const g = gifts[i];
      if (i === index || !isMultiDoneeFamilyBusinessRow(g)) return false;
      return (g.giftDate as string) < (t.giftDate as string) || (g.giftDate === t.giftDate && i < index);
    });
}

/** 2023.1.1.~2027.6.30. 가업승계 행 영위기간을 비웠을 때 보는 햇수 — 이번 증여 칸(gift-special-stream-by-type.ts `?? 10`)과 같다(사용자 결정 2026-12-21) */
const FAMILY_BUSINESS_YEARS_BLANK = 10;
/**
 * 그 회차 한도가 행 입력(영위기간·신규 고용)에 달린 증여일인가 — 가업승계 2023.1.1. 이후 · 창업자금 2016.1.1. 이후
 * (연혁표 special-treatment-eras.ts — 각 시행본 §30의6① 각 호·§30의5① 괄호).
 */
function rowDependentLimit(type: SpecialTreatmentKind, giftDate: string): boolean {
  return type === "family_business"
    ? Boolean(familyBusinessEraAt(giftDate).limitByYears)
    : startupFundEraAt(giftDate).limitHighHires !== undefined;
}

/**
 * 그 회차 한도와 문구용 기준 — 가업승계 2023.1.1. 이후 행은 그 행의 영위기간(§30의6① 각 호, 비우면 10년),
 * 창업자금 2016.1.1. 이후 행은 그 행의 「10명 이상 신규 고용」 표시(§30의5① 괄호, 꺼져 있으면 낮은 한도 — 이번 증여 토글과 같다),
 * 그 밖은 증여일 구간의 단일 한도.
 */
function specialRowLimit(g: SpecialPriorRow): { limit: number; basis: string } {
  const type = g.specialTreatmentType as SpecialTreatmentKind;
  const date = g.giftDate as string;
  if (type === "family_business") {
    const era = familyBusinessEraAt(date);
    if (!era.limitByYears) return { limit: era.limit as number, basis: "" };
    // 빈칸이 필수인 구간(2027.7.1.~)의 빈 행은 그 행 검사가 막는다 — 같은 날 다른 행의 한도를 고를 때는 빼 둔다
    if (era.yearsRequired && g.familyBusinessYears === undefined) return { limit: Infinity, basis: "" };
    const years = g.familyBusinessYears ?? FAMILY_BUSINESS_YEARS_BLANK;
    return {
      limit: familyBusinessLimit(era, years),
      basis: g.familyBusinessYears === undefined ? "영위기간을 비워 10년 기준" : `영위기간 ${years}년 기준`,
    };
  }
  const era = startupFundEraAt(date);
  if (era.limitHighHires === undefined) return { limit: era.limit, basis: "" };
  return {
    limit: startupFundLimit(era, g.startupNewHiresAtLeast10),
    basis: g.startupNewHiresAtLeast10 ? "10명 이상 신규 고용 기준" : "10명 이상 신규 고용 표시 없음 기준",
  };
}

/**
 * 사전증여 1회차 — 같은 수증자·같은 유형 특례 증여를 증여일 순으로 더한 금액이 그 회차 증여일의 한도를 넘으면
 * 차단 문구(사용자 결정 2-1 ①). 한도를 넘는 부분은 특례가 아니라 일반 증여다(§30의5①·§30의6① 「…을 한도로 한다」).
 * 2016.1.1. 이후 창업자금 행은 그 행의 「10명 이상 신규 고용」 표시로 한도를 정한다(§30의5① 괄호 — 꺼져 있으면 낮은 한도).
 * 2023.1.1. 이후 가업승계 행은 그 행의
 * 영위기간으로 한도를 정한다(§30의6① 각 호 — 비우면 10년 300억, 10년 미만이면 특례가 없어 막는다).
 * 1인 의제(②)로 다른 수증자 행을 더할 때도 한도는 검사하는 행(증여일이 가장 늦은 행)의 영위기간이다. 같은 날 함께 더해지는 행이
 * 여럿이면 그 행들의 한도 중 가장 작은 것으로 검사한다(입력 순서에 따라 막힘 여부가 갈리지 않게 — 문구는 입력 순서상 뒤 행에 붙는다).
 * 앞 회차 행의 영위기간을 뒤 회차 행에 옮겨 채우지 않는다(자동 채움 없음 — 행마다 그 증여일 기준으로 입력).
 * 증여일 2020.1.1. 이후 가업승계 행은 §30의6② 「제1항을 적용할 때 … 1인이 모두 증여받은 것으로 보아」에 따라 수증자와 관계없이
 * 2020.1.1. 이후 앞 가업승계 특례 행도 더한다(RO2612 별건 2 사용자 결정 2-1 — 같은 수증자의 2020 전 앞 회차는 종전대로 더한다).
 * 같은 날 2인 이상이면 어느 행이 막히는지가 입력 순서에 달려 있어 같은 날 증여분 전체를 신고서대로 나누라고 알린다(자동 안분 없음).
 */
export function checkSpecialTreatmentLimitRule(gifts: readonly SpecialPriorRow[], index: number): string | null {
  const g = gifts[index];
  if (!isCountableSpecialRow(g)) return null;
  const type = g.specialTreatmentType as SpecialTreatmentKind;
  const fbEra = type === "family_business" ? familyBusinessEraAt(g.giftDate as string) : undefined;
  if (fbEra?.yearsRequired && g.familyBusinessYears === undefined) {
    return (
      `2027.7.1. 이후 가업승계 특례 증여는 영위기간에 따라 요건(20년 이상)과 한도(${fbEra.limitRuleText})가 정해집니다` +
      `(${TAX_CREDIT.FAMILY_BUSINESS}①) — 이 행의 「부모 가업 영위기간」을 입력하세요.`
    );
  }
  if (fbEra?.limitByYears && g.familyBusinessYears !== undefined && g.familyBusinessYears < familyBusinessMinYears(fbEra)) {
    return (
      `가업승계 증여세 과세특례(${TAX_CREDIT.FAMILY_BUSINESS}①)는 부모가 ${familyBusinessMinYears(fbEra)}년 이상 계속하여 경영한 가업에만 적용합니다 — ` +
      `영위기간 ${g.familyBusinessYears}년이면 특례가 적용되지 않았으므로 이 증여를 「일반 증여」 행으로 입력하세요.`
    );
  }
  const sameDonee = earlierSameDoneeSpecialIndices(gifts, index);
  const otherDonee = earlierMultiDoneeFamilyBusinessIndices(gifts, index).filter((i) => !sameDonee.includes(i));
  // 같은 날 함께 더해지는 행(입력 순서와 무관 — 이 행 뒤에 입력한 같은 날 행 포함)의 한도 중 가장 작은 것으로 검사한다.
  //   한도가 행마다 같으면(2023 전·창업자금·영위기간이 같은 행) 종전과 같다. 2023 이후 가업 행의 영위기간이 서로 다르면 입력 순서에 따라
  //   막힘 여부가 갈리지 않게 한다(어느 행에 문구가 붙는지는 종전처럼 입력 순서상 뒤 행).
  const sameDayGroup = gifts
    .map((_, j) => j)
    .filter(
      (j) =>
        j !== index &&
        gifts[j].giftDate === g.giftDate &&
        (sameDonee.includes(j) ||
          otherDonee.includes(j) ||
          earlierSameDoneeSpecialIndices(gifts, j).includes(index) ||
          earlierMultiDoneeFamilyBusinessIndices(gifts, j).includes(index)),
    );
  const picked = [index, ...sameDayGroup]
    .map((i) => ({ i, ...specialRowLimit(gifts[i]) }))
    .reduce((a, b) => (b.limit < a.limit ? b : a));
  const limit = picked.limit;
  const basis = picked.i === index ? picked.basis : `같은 날 사전증여 ${picked.i + 1}의 ${picked.basis}`;
  const cumulative = [...sameDonee, ...otherDonee].reduce((s, i) => s + (gifts[i].giftAmount ?? 0), g.giftAmount ?? 0);
  if (cumulative <= limit) return null;
  const [name, law] =
    type === "startup" ? ["창업자금", TAX_CREDIT.STARTUP_FUND] : ["가업승계", TAX_CREDIT.FAMILY_BUSINESS];
  const byYears = type === "family_business" && rowDependentLimit(type, g.giftDate as string);
  const byHires = type === "startup" && rowDependentLimit(type, g.giftDate as string);
  const over =
    byYears || byHires
      ? `${cumulative.toLocaleString("ko-KR")}원으로, 이 증여일의 한도 ${eok(limit)}(${basis})을 넘습니다. `
      : `${cumulative.toLocaleString("ko-KR")}원으로, 이 증여일의 한도 ${eok(limit)}을 넘습니다. `;
  const tiers =
    familyBusinessEraAt(g.giftDate as string).limitRuleText ??
    (familyBusinessEraAt(g.giftDate as string).limitByYears ?? [])
      .filter((r) => r.limit > limit)
      .slice()
      .reverse()
      .map((r) => `${r.minYears}년 이상 ${eok(r.limit)}`)
      .join(" · ");
  const yearsHint =
    byYears && limit < specialTreatmentMaxLimit(type, g.giftDate as string)
      ? picked.i !== index
        ? `같은 날 증여한 가업승계 행의 「부모 가업 영위기간」이 서로 달라 가장 작은 한도로 검사합니다 — 사전증여 ${picked.i + 1}의 영위기간이 그 증여일 기준으로 맞는지 확인하세요(${TAX_CREDIT.FAMILY_BUSINESS}① 각 호 — ${tiers}). `
        : g.familyBusinessYears === undefined
        ? `부모가 더 오래 경영했으면 이 행의 「부모 가업 영위기간」을 그 증여일 기준으로 입력하세요(${TAX_CREDIT.FAMILY_BUSINESS}① 각 호 — ${tiers}). `
        : `이 행의 「부모 가업 영위기간」이 그 증여일 기준으로 맞는지 확인하세요(${TAX_CREDIT.FAMILY_BUSINESS}① 각 호 — ${tiers}). `
      : "";
  const highHires = startupFundEraAt(g.giftDate as string).limitHighHires;
  const hiresHint =
    byHires && highHires !== undefined && limit < highHires
      ? picked.i !== index
        ? `같은 날 증여한 창업자금 행의 「10명 이상 신규 고용」 표시가 서로 달라 가장 작은 한도로 검사합니다 — 사전증여 ${picked.i + 1}의 표시가 맞는지 확인하세요(${TAX_CREDIT.STARTUP_FUND}① — 10명 이상 신규 고용 시 ${eok(highHires)}). `
        : `창업을 통하여 10명 이상을 신규 고용했으면 이 행의 「10명 이상 신규 고용」을 켜세요(${TAX_CREDIT.STARTUP_FUND}① — 한도 ${eok(highHires)}). `
      : "";
  const split = `${yearsHint}${hiresHint}한도를 넘는 부분은 일반 증여이므로 그 금액을 「일반 증여」 행으로 나눠 입력하세요.`;
  if (otherDonee.length === 0) {
    return (
      `${name} 증여세 과세특례(${law}①)는 증여일 시행본의 증여세 과세가액 한도 안에서만 적용합니다. ` +
      `같은 수증자가 받은 ${name} 특례 증여를 증여일 순서로 더하면 ${over}${split}`
    );
  }
  const sameDay = otherDonee.some((i) => gifts[i].giftDate === g.giftDate);
  return (
    `${name} 증여세 과세특례(${law}①)는 증여일 시행본의 증여세 과세가액 한도 안에서만 적용합니다. ` +
    `2020.1.1. 이후 가업승계 특례 증여는 수증자가 달라도 1인이 모두 받은 것으로 보므로(${TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE}) ` +
    `다른 수증자가 받은 가업승계 특례 증여까지 증여일 순서로 더하면 ${over}${split}` +
    (sameDay
      ? " 같은 날 2인 이상이 받은 증여는 이 계산기가 나누지 않으므로 이 행만 줄이지 말고 같은 날 증여분 전체를 증여세 신고서대로 나눠 입력하세요(신고서와 다르게 나눠도 막지 못합니다)."
      : "") +
    " 이 목록에는 피상속인이 한 증여만 들어가므로 다른 부모가 한 가업승계 특례 증여는 더하지 못합니다."
  );
}

/**
 * ⑤ 2020.1.1. 이후 가업승계 행 — 2020.1.1. 전 다른 수증자(수증자를 모르는 행 포함)의 가업승계 특례 행이 있으면 막지 않고 알린다
 * (사용자 결정 2-1 — 1인 의제 누적에 넣지 않는다).
 */
export function familyBusinessPre2020OtherDoneeNotice(gifts: readonly SpecialPriorRow[], index: number): string | null {
  const t = gifts[index];
  if (!t || !isMultiDoneeFamilyBusinessRow(t)) return null;
  const sameDonee = earlierSameDoneeSpecialIndices(gifts, index);
  const hasPre2020Other = gifts.some(
    (g, i) =>
      i !== index &&
      !sameDonee.includes(i) &&
      isCountableSpecialRow(g) &&
      g.specialTreatmentType === "family_business" &&
      (g.giftDate as string) < FAMILY_BUSINESS_MULTI_DONEE_FROM,
  );
  return hasPre2020Other ? FAMILY_BUSINESS_PRE_2020_OTHER_DONEE_NOTE : null;
}

export const FAMILY_BUSINESS_PRE_2020_OTHER_DONEE_NOTE =
  `2020.1.1. 전에 다른 수증자가 받은 가업승계 특례 증여를 1인 의제 합계(${TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE})에 넣는지는 ` +
  "해석례가 없습니다 — 확인 필요. 이 계산기는 넣지 않고 한도를 검사합니다.";

/**
 * 증여세 사전증여 목록 — 행이 모두 이번 수증자의 증여다(수증자 칸 없음). 같은 한도 규칙(`checkSpecialTreatmentLimitRule`)을
 * 같은 수증자로 놓고 부른다 — ⑧ priorGiftRowsError·⑫ refineGiftRequiredInputs 공용. 한도를 넘는 특례 행이 엔진에 들어가면
 * 가업승계 연도 걸친 합산(gift-family-business-cross-era-tax.ts)이 넘는 부분까지 그 증여일 구간 특례 세율로 나눈다.
 */
export function giftPriorSpecialLimitIssue(priors: readonly SpecialPriorRow[], index: number): string | null {
  return checkSpecialTreatmentLimitRule(
    priors.map((p) => ({ ...p, doneeId: "donee" })),
    index,
  );
}

/** 상속세 사전증여 목록 — 첫 한도 초과 회차를 「사전증여 N: …」으로 (⑧). ⑫는 회차 경로마다 같은 문구 */
export function priorGiftsSpecialTreatmentLimitError(gifts: readonly SpecialPriorRow[]): string | null {
  for (let i = 0; i < gifts.length; i++) {
    const m = checkSpecialTreatmentLimitRule(gifts, i);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}

// ─── 사전증여 특례 행 — 「상속인에게 증여」 켜진 행의 수증자 필수 (⑧·⑫ 단일 소스 · RO2612 별건 3 사용자 결정 3) ───

/**
 * 한도·합산을 수증자별로 적용하므로(§30의5① 「…한도로 하며…」·후단 「2회 이상 증여받거나 … 합산하여 적용한다」,
 * §30의6① 각 호 한도·② 2인 이상 1인 의제) 수증자를 모르면 같은 사람의 앞 특례 증여를 가릴 수 없다.
 * 범위는 「상속인에게 증여」(isHeir) 켜진 특례 행뿐이다 — 영리법인 행은 prior-gift-corporate-rule.ts가 doneeId를 따로 요구하고,
 * 토글 꺼진 행(상속인이 아닌 사람 — 증여 뒤 피상속인보다 먼저 사망한 자녀 등)은 상속인 목록에 넣을 수 없어 막지 않는다
 * (`specialTreatmentNonHeirLimitNotice`). 값을 자동으로 배정하지 않는다(미입력은 검증 오류).
 * 가업승계 문구에는 §30의5① 후단 합산을 인용하지 않는다 — §30의6⑤는 §30의5 ⑧~⑬만 준용(위 `earlierSameDoneeSpecialIndices`).
 */
const DONEE_REQUIRED_MESSAGES: Record<SpecialTreatmentKind, string> = {
  startup:
    "창업자금 증여세 과세특례는 증여받은 사람별로 한도를 적용하고 같은 사람이 2회 이상 받으면 합산합니다" +
    `(${TAX_CREDIT.STARTUP_FUND}①) — 수증자를 선택하세요.`,
  family_business:
    `가업승계 증여세 과세특례는 특례 한도·2인 이상 수증 여부(${TAX_CREDIT.FAMILY_BUSINESS}①·②) 판정에 수증자가 필요합니다 — 수증자를 선택하세요.`,
};

/** 셀 수 있는 특례 행인데 수증자를 고르지 않았고 영리법인 행이 아닌가 — 토글 켜짐 여부는 호출부가 가른다 */
function isNoDoneeSpecialRow(g: SpecialPriorRow): boolean {
  return isCountableSpecialRow(g) && !g.doneeId && g.beneficiaryType !== "corporate";
}

/** 상속세 사전증여 1회차 — 「상속인에게 증여」 켜진 특례 행에 수증자가 없으면 차단 문구 */
export function checkSpecialTreatmentDoneeRule(gift: SpecialPriorRow): string | null {
  if (!isNoDoneeSpecialRow(gift) || gift.isHeir !== true) return null;
  return DONEE_REQUIRED_MESSAGES[gift.specialTreatmentType as SpecialTreatmentKind];
}

/** 상속세 사전증여 목록 — 첫 위반 회차를 「사전증여 N: …」으로 (⑧). ⑫는 회차 경로(doneeId)마다 같은 문구 */
export function priorGiftsSpecialTreatmentDoneeError(gifts: readonly SpecialPriorRow[] | undefined): string | null {
  const list = gifts ?? [];
  for (let i = 0; i < list.length; i++) {
    const m = checkSpecialTreatmentDoneeRule(list[i]);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}

/** ⑤ 토글 꺼진 특례 행(수증자 없음) — 막지 않고 알린다(창업자금·2020.1.1. 전 가업승계 행) */
export const SPECIAL_PRIOR_NON_HEIR_LIMIT_NOTE =
  "상속인이 아닌 사람의 특례 증여는 한도 누적 검사를 할 수 없습니다 — 확인 필요.";

/** ⑤ 토글 꺼진 2020.1.1. 이후 가업승계 특례 행 — 1인 의제 누적에는 들어가고 같은 사람의 2020.1.1. 전 특례 증여만 더하지 못한다 */
export const SPECIAL_PRIOR_NON_HEIR_FB_MULTI_DONEE_LIMIT_NOTE =
  `상속인이 아닌 사람의 가업승계 특례 증여도 2020.1.1. 이후 증여분은 1인 의제(${TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE})로 ` +
  "다른 2020.1.1. 이후 가업승계 특례 증여와 더해 한도를 검사합니다. 같은 사람이 2020.1.1. 전에 받은 특례 증여는 더하지 못합니다 — 확인 필요.";

export function specialTreatmentNonHeirLimitNotice(gift: SpecialPriorRow): string | null {
  if (!isNoDoneeSpecialRow(gift) || gift.isHeir === true) return null;
  return isMultiDoneeFamilyBusinessRow(gift) ? SPECIAL_PRIOR_NON_HEIR_FB_MULTI_DONEE_LIMIT_NOTE : SPECIAL_PRIOR_NON_HEIR_LIMIT_NOTE;
}

/** ⑤ 상속세 사전증여 특례 행 — 기납부 증여세 자동값 산식 안내(prior-gift-auto-tax.ts `specialPriorGiftTaxAt`) */
export const SPECIAL_PRIOR_AUTO_TAX_NOTE =
  `🧮 자동계산 (증여일 시행본의 특례 공제·세율 — ${TAX_CREDIT.STARTUP_FUND}①·${TAX_CREDIT.FAMILY_BUSINESS}①, 그 증여일에 가능한 가장 큰 한도 기준 · ` +
  `같은 수증자의 앞 특례 증여가 있으면 합산 세액 − 앞 회차 세액(${GIFT.PRIOR_TAX_CREDIT_LIMIT_FORMULA} 한도 안)). 직접 입력 시 자동 갱신 중지.`;

/**
 * ⑤ 증여세 계산기 — 가업승계 특례 + 증여일 2020.1.1. 이후면 안내 1줄(RO2612 별건 2 사용자 결정 2-2 — 안내만, 엔진·입력 칸 불변).
 * 조특령 §27의6②2호는 「다른 거주자가 해당 가업의 주식등을 증여받고」라 같은 가업으로 한정한다 — 다른 가업·같은 날(1호)은 확인 필요.
 */
export function familyBusinessMultiDoneeGiftNotice(type: SpecialTreatmentKind | "" | undefined, giftDate: string | undefined): string | null {
  if (type !== "family_business" || !giftDate || !ISO_DATE.test(giftDate) || giftDate < FAMILY_BUSINESS_MULTI_DONEE_FROM) return null;
  return (
    "앞서 다른 자녀가 같은 가업의 주식을 가업승계 특례로 받았으면 " +
    `${TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE_TAX_METHOD}2호에 따라 그 사람을 수증자로 보아 계산합니다 — ` +
    "그 증여를 사전증여 목록에 가업승계 행으로 넣고 그 사람이 낸 특례세액을 입력하세요. " +
    "다른 가업 주식이거나 같은 날 2인 이상이 받은 경우(같은 항 1호)는 이 계산기가 계산하지 않습니다 — 확인 필요. " +
    // 증여세 목록은 모두 이번 수증자의 증여로 본다(⑧·⑫ 기록 행 공존 차단) — 본인 창업 행과 형제 가업 행을 함께 넣으면 막힌다
    `이 수증자 본인이 앞서 창업자금 특례를 받았으면 가업승계 특례가 적용되지 않으므로(${exclusionClause("startup", giftDate)}) ` +
    "다른 자녀의 가업승계 행을 넣지 마세요."
  );
}

/** ⑤ §30의6② 가업승계 수증자 2명 이상 — 자동값을 채우지 않는 이유 */
export const SPECIAL_PRIOR_MULTI_DONEE_NOTE =
  `가업승계 특례 증여를 받은 수증자가 2명 이상이면 1인이 모두 증여받은 것으로 보아 과세하고 각자 세액은 대통령령으로 정하는 방법으로 나누므로(${TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE}) ` +
  "기납부 증여세를 자동 계산하지 않습니다. 증여세 신고서의 산출세액을 직접 입력하세요(각자 세액 계산 방법은 확인 필요).";

/** ⑤·⑧·⑫ 수증자를 고르지 않은 특례 행 — 자동값을 채우지 않는 이유 */
export const SPECIAL_PRIOR_NO_DONEE_NOTE =
  "수증자를 선택하지 않은 창업자금·가업승계 특례 증여는 같은 수증자의 앞 특례 증여(합산 대상)를 가릴 수 없어 기납부 증여세를 " +
  "자동 계산하지 않습니다. 상속인에게 한 증여는 수증자를 선택해야 계산할 수 있고, 상속인이 아닌 사람에게 한 증여는 " +
  "증여세 신고서의 산출세액을 직접 입력하세요.";

/**
 * ⑤·결과 — 세액을 자동 계산하지 않는 특례 행에 사용자가 직접 친 0 (사용자 결정 2027-01-01). 계산은 받고 신고서 확인만 알린다.
 * 산출세액이 0원인 회차: 과세표준 50만원 미만(상증법 §55②)·재해손실공제(§54) — 조특법 §30의5①·§30의6①이 배제하는 조문에 없다.
 */
export const SPECIAL_PRIOR_ZERO_TAX_NOTE =
  "증여세 신고서의 산출세액이 0원인지 확인하세요. 0원이면 이 증여에 대해 공제하는 증여세액이 없습니다. " +
  `특례 증여에 과세최저한(${GIFT.TAX_BASE}②)이나 재해손실공제(${GIFT.DISASTER_DEDUCTION})를 적용해 0원이 되는지 직접 다룬 해석례는 찾지 못했습니다(확인 필요).`;

// ─── ⑤ 입력 화면 안내 — 증여일 구간의 한도·공제·세율(엔진 special-treatment-eras.ts와 같은 표) ───

const eok = (amount: number): string => `${amount / 100_000_000}억원`;
const isoOrNull = (giftDate: string | undefined): string | null => (giftDate && ISO_DATE.test(giftDate) ? giftDate : null);

/** 창업자금 — 이 증여일에 10명 이상 신규 고용 한도 분기가 있는가(2016.1.1. 이후). 증여일 미입력이면 현행 기준으로 본다. */
export function startupHasHiringBranch(giftDate: string | undefined): boolean {
  const d = isoOrNull(giftDate);
  return (d ? startupFundEraAt(d) : STARTUP_FUND_ERAS[STARTUP_FUND_ERAS.length - 1]).limitHighHires !== undefined;
}

/** 창업자금 한도 안내 문구 */
export function startupLimitNotice(giftDate: string | undefined): string {
  const d = isoOrNull(giftDate);
  const era = d ? startupFundEraAt(d) : STARTUP_FUND_ERAS[STARTUP_FUND_ERAS.length - 1];
  return era.limitHighHires !== undefined
    ? `창업자금 증여세 과세특례 적용 한도: 10명 이상 신규 고용 시 ${eok(era.limitHighHires)}, 그 외 ${eok(era.limit)} (${TAX_CREDIT.STARTUP_FUND}① — 증여일 시행본).`
    : `이 증여일(2016.1.1. 전)의 창업자금 과세특례 한도는 고용 인원과 관계없이 ${eok(era.limit)}입니다 (${TAX_CREDIT.STARTUP_FUND}① — 증여일 시행본).`;
}

/** 증여일이 비었을 때의 구간 — 오늘 시행 중인 것(연혁표 마지막 행은 시행 전일 수 있다) */
const familyBusinessEraOrToday = (giftDate: string | undefined, today: string) =>
  familyBusinessEraAt(isoOrNull(giftDate) ?? today);
const todayIso = (): string => format(localTodayAsUtc(), "yyyy-MM-dd");

/** 가업승계 영위기간 칸 안내 문구 — 2023.1.1. 전 증여는 한도가 영위기간과 무관하다 */
export function familyBusinessYearsHint(giftDate: string | undefined, today: string = todayIso()): string {
  const era = familyBusinessEraOrToday(giftDate, today);
  if (era.limitRuleText) {
    return `부모가 계속하여 경영한 기간(년). 20년 이상일 때만 특례 대상이며 과세가액 한도는 ${era.limitRuleText}입니다.`;
  }
  const tail = "10년 미만 입력 시 특례 미적용(일반 증여세)으로 계산합니다.";
  if (era.limitByYears) {
    const [y30, y20, y10] = era.limitByYears;
    return `부모가 계속하여 경영한 기간(년). 과세가액 한도: 10년 이상 ${eok(y10.limit)} / 20년 이상 ${eok(y20.limit)} / 30년 이상 ${eok(y30.limit)}. 비워두면 10년(${eok(y10.limit)} 한도)으로 계산하며, ${tail}`;
  }
  return `부모가 계속하여 경영한 기간(년). 이 증여일(2023.1.1. 전)의 과세가액 한도는 영위기간과 관계없이 ${eok(era.limit as number)}입니다. 비워두면 10년으로 계산하며, ${tail}`;
}

/**
 * 사전증여 가업승계 행에 「부모 가업 영위기간」 칸을 보이는가 — 그 회차 증여일이 영위기간별 한도 구간(2023.1.1. 이후)일 때만.
 * 그 전 증여는 한도가 영위기간과 무관하다(§30의6① 2022.12.31. 이전 시행본).
 */
export function priorFamilyBusinessYearsApplies(
  type: SpecialTreatmentKind | "" | undefined,
  giftDate: string | undefined,
): boolean {
  const d = isoOrNull(giftDate);
  return type === "family_business" && d !== null && Boolean(familyBusinessEraAt(d).limitByYears);
}

/**
 * 사전증여 창업자금 행에 「10명 이상 신규 고용」 토글을 보이는가 — 그 회차 증여일에 고용 분기가 있을 때만(2016.1.1. 이후).
 * 그 전 증여는 한도가 고용 인원과 무관하다(§30의5① 2015.12.31. 이전 시행본).
 */
export function priorStartupNewHiresApplies(
  type: SpecialTreatmentKind | "" | undefined,
  giftDate: string | undefined,
): boolean {
  const d = isoOrNull(giftDate);
  return type === "startup" && d !== null && startupFundEraAt(d).limitHighHires !== undefined;
}

/** 사전증여 창업자금 행 신규 고용 토글 안내 — 한도 검사 기준(꺼져 있으면 낮은 한도) */
export function priorStartupNewHiresHint(giftDate: string | undefined): string {
  const d = isoOrNull(giftDate);
  const era = d ? startupFundEraAt(d) : STARTUP_FUND_ERAS[STARTUP_FUND_ERAS.length - 1];
  return (
    `그 증여의 창업을 통하여 10명 이상을 신규 고용했으면 켜세요. 과세가액 한도(${TAX_CREDIT.STARTUP_FUND}①): ` +
    `10명 이상 신규 고용 시 ${eok(era.limitHighHires ?? era.limit)}, 그 외 ${eok(era.limit)}. 꺼져 있으면 ${eok(era.limit)} 한도로 검사합니다.`
  );
}

/** 사전증여 가업승계 행 영위기간 칸 안내 — 한도 검사 기준(비우면 10년, 10년 미만은 특례 없음) */
export function priorFamilyBusinessYearsHint(giftDate: string | undefined, today: string = todayIso()): string {
  const era = familyBusinessEraOrToday(giftDate, today);
  if (era.limitRuleText) {
    return (
      `그 증여일 현재 부모가 계속 경영한 기간(완성된 햇수, 필수). 과세가액 한도: ${era.limitRuleText}. ` +
      "20년 미만이면 일반 증여 행으로 입력하세요."
    );
  }
  const tiers = (era.limitByYears ?? []).slice().reverse();
  return (
    `그 증여일 현재 부모가 계속하여 경영한 기간(완성된 햇수). 과세가액 한도(${TAX_CREDIT.FAMILY_BUSINESS}① 각 호): ` +
    tiers.map((r) => `${r.minYears}년 이상 ${eok(r.limit)}`).join(" / ") +
    `. 비워두면 10년(${eok(tiers[0]?.limit ?? 0)} 한도)으로 검사합니다. 10년 미만이면 특례가 적용되지 않으므로 일반 증여 행으로 입력하세요.`
  );
}

/**
 * ⑦ 결과 카드 특례 스트림 세액 줄 — 증여일 구간의 공제·세율을 한국어로 풀어 쓴다.
 * 엔진 산식(gift-special-stream.ts) 그대로: (한도 안 과세가액 − 공제) × 세율 − 종전 특례 기납부세액 공제(0 미만이면 0).
 * §58② 한도 echo가 있는 결과(`priorCreditLimited`)는 공제 = 낸 세액과 한도 중 작은 금액(gift-special-prior-credit.ts) —
 * echo 전에 저장된 결과는 낸 세액 전액을 뺐으므로 종전 문구를 쓴다.
 * 증여일·특례 종류·한도 안 과세가액 echo가 없으면(이전 저장 결과) null — 산식 대신 종전 표기.
 */
export function specialStreamFormulaLabel(
  type: SpecialTreatmentKind | undefined,
  giftDate: string | undefined,
  echo: {
    eligibleValue?: number;
    priorTaxPaid?: number;
    /** §58② 한도 echo가 있는 결과 — 공제는 낸 세액과 한도 중 작은 금액(gift-special-prior-credit.ts) */
    priorCreditLimited?: boolean;
    appraisalFee?: number;
    disasterLoss?: number;
    priorEraRates?: boolean;
  },
): string | null {
  const d = isoOrNull(giftDate);
  if (!d || !type || echo.eligibleValue === undefined) return null;
  const prior =
    (echo.priorTaxPaid ?? 0) > 0
      ? echo.priorCreditLimited
        ? " − 종전 특례 기납부세액 공제(§58② 한도 안) (0 미만이면 0)"
        : " − 종전 특례 기납부세액 (0 미만이면 0)"
      : "";
  // 특례가 맡은 감정평가수수료(엔진 echo `specialStreamAppraisalFee`) — 별지 제10호의2서식 ㉕ = ㉑ − ㉒ − ㉓ − ㉔
  // 특례 자산 몫의 §54 재해손실공제(엔진 echo `specialStreamDisasterLoss`) — ㉓은 수수료(㉔)보다 먼저 뺀다
  const loss = (echo.disasterLoss ?? 0) > 0 ? " − 재해손실공제" : "";
  const fee = loss + ((echo.appraisalFee ?? 0) > 0 ? " − 감정평가수수료" : "");
  if (type === "startup") {
    const era = startupFundEraAt(d);
    return `(창업자금 한도 안 과세가액 − 공제 ${eok(era.deduction)}${fee}) × ${era.rate * 100}%${prior}`;
  }
  const era = familyBusinessEraAt(d);
  // 세율 구간이 다른 종전 특례분 — 과세표준을 회차 몫으로 나눠 회차마다 그 증여일 시행본 세율(엔진 echo `specialStreamRatePortions`,
  //   개정 부칙 경과조치). 회차별 몫·세액은 카드가 이 줄 위에 한 줄씩 보인다
  if (echo.priorEraRates) {
    return `회차별 산출세액 합계(과세표준 = 가업승계 한도 안 과세가액 − 공제 ${eok(era.deduction)}${fee}, 증여일 순 회차 몫으로 나눔)${prior}`;
  }
  const base = `(가업승계 한도 안 과세가액 − 공제 ${eok(era.deduction)}${fee}) × ${era.lowRate * 100}%`;
  return era.highRateThreshold !== undefined && era.highRate !== undefined
    ? `${base}, 과세표준 ${eok(era.highRateThreshold)} 초과분은 ${era.highRate * 100}%${prior}`
    : `${base}${prior}`;
}

// ─── 금번 증여 특례 연령 요건(§30의5①·§30의6①) — 특례 선택 시 나이 미입력 차단 (⑧·⑫ 단일 소스 · RO2612 확인 필요 4) ───

/** 엔진 creditInput과 같은 모양의 연령 사실(④ `buildSpecialTreatmentFacts` 결과·⑫ 파싱 결과) */
export interface SpecialTreatmentAgeInput {
  specialTreatmentDoneeAge?: number;
  specialTreatmentDonorAge?: number;
  specialTreatmentDoneeMarried?: boolean;
}

/**
 * 특례를 골랐는데 증여일 시행본 연령 요건을 판정할 나이가 비었거나 0 이상의 정수가 아니면 차단 문구와 칸.
 * 미충족(나이가 문턱 미만)은 막지 않는다 — 엔진이 특례 불성립(일반 증여세)으로 계산하고 경고한다(영위기간 10년 미만과 같은 정책).
 * 증여자 요건(§30의5①·§30의6① — `specialTreatmentDonorIssue`) 불충족도 막지 않는다 — 엔진이 연령보다 먼저 불성립으로
 * 판정해 나이가 세액에 쓰이지 않는다(가업자산상당액 총자산 필수 차단과 같은 술어). `donor`는 ④와 같은 변환
 * (`buildSpecialTreatmentDonorFacts`)의 결과이고, null(증여자 미선택)이면 다른 검사가 먼저 막으므로 나이만 본다.
 * 증여일 공란·형식 오류·신설 전은 다른 검사가 막는다.
 */
export function specialTreatmentAgeInputIssue(
  type: SpecialTreatmentKind | "" | undefined,
  giftDate: string | undefined,
  facts: SpecialTreatmentAgeInput,
  donor: SpecialTreatmentDonorFacts | null,
): { field: "specialTreatmentDoneeAge" | "specialTreatmentDonorAge"; message: string } | null {
  if (type !== "startup" && type !== "family_business") return null;
  if (!giftDate || !ISO_DATE.test(giftDate) || specialTreatmentBeforeEnactment(type, giftDate)) return null;
  if (donor && specialTreatmentDonorIssue(type, donor.donor, donor.isSubstituteGift, giftDate)) return null;
  const law = specialTreatmentAgeLaw(type, giftDate);
  for (const field of ["specialTreatmentDoneeAge", "specialTreatmentDonorAge"] as const) {
    const v = facts[field];
    // ⑫ giftTaxCreditInputSchema int().min(0)과 같은 범위 — 주민등록번호 출생일이 증여일보다 뒤면 자동 나이가 음수다
    if (v !== undefined && (!Number.isInteger(v) || v < 0)) {
      return {
        field,
        message:
          `과세특례 연령 요건(${law})의 만 나이는 0 이상의 정수(세)로 입력하세요` +
          (field === "specialTreatmentDoneeAge" ? " (주민등록번호로 계산한 나이가 0 미만이면 주민등록번호와 증여일을 확인하세요)." : "."),
      };
    }
  }
  const status = specialTreatmentAgeMet(type, giftDate, {
    doneeAge: facts.specialTreatmentDoneeAge,
    donorAge: facts.specialTreatmentDonorAge,
    doneeMarried: facts.specialTreatmentDoneeMarried,
  });
  if (status !== "missing") return null;
  const name = type === "startup" ? "창업자금" : "가업승계";
  const requirement = specialTreatmentAgeRequirementText(type, giftDate);
  // 「missing」이면 문턱 미만인 나이는 없다 — 수증자 쪽이 비었는지(혼인한 거주자로 충족한 구간 제외)만 가린다
  const marriedOk =
    specialTreatmentAgeEraAt(type, giftDate).marriedDoneeQualifies && facts.specialTreatmentDoneeMarried === true;
  const doneeMissing = facts.specialTreatmentDoneeAge === undefined && !marriedOk;
  return !doneeMissing
    ? {
        field: "specialTreatmentDonorAge",
        message: `${name} 증여세 과세특례의 연령 요건(${law} — ${requirement})을 확인하려면 증여자(부모)의 증여일 현재 만 나이를 입력하세요.`,
      }
    : {
        field: "specialTreatmentDoneeAge",
        message:
          `${name} 증여세 과세특례의 연령 요건(${law} — ${requirement})을 확인하려면 수증자의 증여일 현재 만 나이를 입력하세요 ` +
          "(수증자 주민등록번호를 입력하면 자동으로 계산합니다).",
      };
}

/**
 * ⑤ 사전증여 특례 행 — 그 증여일 시행본의 연령 요건이 지금과 다른 창업자금 행(2006.1.1.~2007.12.31.)에만 안내 1줄.
 * 과거에 과세특례를 받은 사실을 기록하는 행이라 나이를 다시 묻지 않는다(입력 칸 없음).
 */
export function priorSpecialTreatmentAgeNotice(gift: {
  giftDate?: string;
  specialTreatmentType?: SpecialTreatmentKind;
}): string | null {
  const type = gift.specialTreatmentType;
  if (type !== "startup" || !gift.giftDate || !ISO_DATE.test(gift.giftDate)) return null;
  if (specialTreatmentBeforeEnactment(type, gift.giftDate)) return null;
  if (!specialTreatmentAgeEraAt(type, gift.giftDate).marriedDoneeQualifies) return null;
  return (
    `이 증여일(2008.1.1. 전) 시행본의 창업자금 특례 연령 요건은 ${specialTreatmentAgeRequirementText(type, gift.giftDate)}입니다 ` +
    `(${TAX_CREDIT.STARTUP_FUND_AGE_PRE_2008}). 그 요건으로 과세특례를 받은 증여만 특례로 입력하세요.`
  );
}
