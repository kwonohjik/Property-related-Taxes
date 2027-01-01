/**
 * 단기재상속세액공제 (상증법 §30)
 *
 * 상속 개시 후 10년 이내에 다시 상속이 발생한 경우
 * 전(前) 상속 때의 산출세액 중 재상속분 상당액의 일정 비율을 공제.
 *
 * 산식(§30②1호 약분): 전의 산출세액 × (재상속분 재산가액 ÷ 전의 상속재산가액) × 공제율
 * 재산별 구분 계산(집행기준 30-22-1 ②): 재상속 재산을 종류별로 각각 floor 계산 후 합산.
 *
 * 공제율(§30②2호 — 경과 구간별):
 *   1년 이내 100% / 2년 이내 90% / 3년 이내 80% / … / 10년 이내 10% / 10년 초과 0%
 *
 * 시기 구분(2차 상속개시일 기준):
 *   2003.1.1.~2019.12.31. — 구 §30③(법률 제6780호 신설·부칙 §2) 「재상속분의 재산가액은 전의
 *     상속재산가액에서 전의 상속세 상당액을 차감한 것」. 법률 제16846호(2019.12.31.)가 ③을 바꾸고
 *     부칙 §2로 2020.1.1. 이후 상속개시분부터 적용 → 그 전 상속개시분은 상당액을 뺀다.
 *     납부 여부·납부 재원과 관계없이 전액 차감(조심2015부0091).
 *   2002.12.31. 이전 — 계산 범위 밖(validate 차단).
 */

import { parseISO } from "../utc-date";
import { periodEndFrom } from "../civil-period";
import { TAX_CREDIT } from "../legal-codes";
import { applyRate, safeMultiplyThenDivide } from "../tax-utils";
import type { CalculationStep } from "../types/inheritance-gift.types";
import type {
  InheritanceTaxCreditInput,
  ShortTermReinheritAsset,
  ShortTermReinheritPerAsset,
  ShortTermReinheritPriorDetail,
  TaxCreditResult,
} from "../types/inheritance-tax-credit.types";

// ============================================================
// 경과 구간별 공제율 테이블 (§30②2호)
// ============================================================

/** 단기재상속 공제율 (구간(band) → 비율, 0.0 ~ 1.0) */
const SHORT_TERM_CREDIT_RATES: { maxYears: number; rate: number }[] = [
  { maxYears: 1, rate: 1.0 },
  { maxYears: 2, rate: 0.9 },
  { maxYears: 3, rate: 0.8 },
  { maxYears: 4, rate: 0.7 },
  { maxYears: 5, rate: 0.6 },
  { maxYears: 6, rate: 0.5 },
  { maxYears: 7, rate: 0.4 },
  { maxYears: 8, rate: 0.3 },
  { maxYears: 9, rate: 0.2 },
  { maxYears: 10, rate: 0.1 },
];

// ============================================================
// 시기 구분 (2차 상속개시일)
// ============================================================

/** 구 §30③(상속세 상당액 차감)이 적용되는 2차 상속개시일 첫날 — 법률 제6780호 시행일 */
export const SHORT_TERM_REINH_PRE2020_START = "2003-01-01";
/** 구 §30③이 적용되는 2차 상속개시일 마지막 날 — 법률 제16846호 부칙 §2(2020.1.1. 이후 상속개시분부터 현행) */
export const SHORT_TERM_REINH_PRE2020_END = "2019-12-31";

/** 2차 상속개시일이 구 §30③(전의 상속세 상당액 차감) 구간인지 */
export function isShortTermReinheritPre2020Regime(deathDate: string | undefined): boolean {
  return (
    !!deathDate &&
    deathDate >= SHORT_TERM_REINH_PRE2020_START &&
    deathDate <= SHORT_TERM_REINH_PRE2020_END
  );
}

// ============================================================
// 공제율 조회
// ============================================================

/**
 * 공제율 구간(band)에 해당하는 단기재상속 공제율 반환. 10년 초과 시 0.
 *
 * @param band 공제율 구간 정수 (deriveShortTermReinheritBand 결과 또는 legacy 수동 입력).
 *   "N년 이내" = band N. band 0(동일일) → 100%.
 */
export function getShortTermReinheritRate(band: number): number {
  // 같은 날 이어서 사망한 재상속: 1년 이내 = 100%. 동시에 사망한 것으로 추정되면(민법 §30) 서로 상속하지 않아 재상속이 아니다
  if (band <= 0) return 1.0;
  for (const { maxYears, rate } of SHORT_TERM_CREDIT_RATES) {
    if (band <= maxYears) return rate;
  }
  return 0; // 10년 초과
}

/** 공제율 구간 표시 — 같은 날 재상속(band 0)도 §30②2호 첫 구간 「1년 이내」다 */
export function shortTermReinheritBandLabel(band: number): string {
  return `${Math.max(1, band)}년 이내`;
}

// ============================================================
// 공제율 구간 자동 도출 (1차·2차 상속개시일)
// ============================================================

/**
 * 1차·2차 상속개시일로 §30②2호 공제율 구간(band)을 도출.
 *
 * 법령 "N년 이내" = 1차 상속개시일부터 N년의 만료일까지(당일 포함). 만료일은 국세기본법 §4 → 민법 §157·§160
 *   (초일불산입 — `civil-period`의 `periodEndFrom`)이라 2.28. 개시의 만료 연도가 윤년이면 2.29.까지다. 올림 banding:
 *   - (N-1년 만료일, N년 만료일]이면 band N.
 *
 * 예: 2020-07-05 → 2022-10-10 = 2년 3개월 → band 3 ("3년 이내") → 80%.
 *     2020-07-05 → 2022-07-05 = 정확히 2년 → band 2 ("2년 이내") → 90%.
 *     2019-02-28 → 2020-02-29 = 1년 만료일 당일 → band 1 ("1년 이내") → 100%.
 *     동일일 → band 0 → 100%.
 *
 * @param priorDeathDate 1차 상속개시일 (YYYY-MM-DD)
 * @param currentDeathDate 2차(현재) 상속개시일 (YYYY-MM-DD)
 */
export function deriveShortTermReinheritBand(
  priorDeathDate: string,
  currentDeathDate: string,
): number {
  const prior = parseISO(priorDeathDate);
  const current = parseISO(currentDeathDate);
  if (current <= prior) return 0;
  const years = current.getUTCFullYear() - prior.getUTCFullYear(); // 만료일이 이 연도 안에 있는 연수
  return current > periodEndFrom(prior, years) ? years + 1 : years;
}

// ============================================================
// 세액공제 계산
// ============================================================

export interface ShortTermReinheritInput {
  /** 전의 상속세 산출세액 (§30②1호 계수, 1차 상속 전체). */
  priorTaxPaid: number;
  /** 공제율 구간(band) — deriveShortTermReinheritBand 결과 또는 legacy 수동 입력. */
  elapsedYears: number;
  /** 당해 상속세산출세액(§26, 세대생략 할증 제외) — §30① 「상속세산출세액에서 공제」 보조 한도. 실제 상한은 calcLimitedShortTermReinheritCredit. */
  currentComputedTax: number;
  /**
   * 재상속분 재산 배열 (재산별 구분 — 집행기준 30-22-1 ②).
   * 1건+ AND 전의 상속재산가액(분모) > 0 이면 재산별 floor 계산·합산.
   */
  assets?: ShortTermReinheritAsset[];
  /**
   * legacy 단일 분자 — 재상속분의 재산가액 (§30②1호). assets 미입력 시 fallback.
   */
  shortTermReinheritAssetValue?: number;
  /**
   * 전의 상속재산가액 = 1차 총상속재산(채무공제 전) — §30②1호 분모.
   * 미입력/0 시 전부재상속(분수=1) fallback.
   */
  shortTermReinheritPriorEstateValue?: number;
  /** 2차(현재) 상속개시일 — 구 §30③ 시기 구분용 */
  currentDeathDate?: string;
  /**
   * 전의 상속세 상당액 — 구 §30③(2차 상속개시일 2003.1.1.~2019.12.31.)에서
   * 재상속분 재산가액 합계에서 뺀다. 그 밖의 시기에는 쓰지 않는다.
   */
  priorTaxEquivalent?: number;
}

export interface ShortTermReinheritResult {
  /** §30② 한도(보조) 적용 후 공제세액 합. orchestrator가 §30③ remainingTax로 추가 클램핑. */
  creditAmount: number;
  creditRate: number;
  /** 적용 공제율 구간 (= elapsedYears echo). */
  band: number;
  /** 재산별 표 (legacy lump·전부재상속 = 1행). */
  perAsset: ShortTermReinheritPerAsset[];
  /** 안분 분수 적용 여부 (전부재상속=false). */
  prorationApplied: boolean;
  /** 구 §30③ 적용 시 차감 내역 (2차 상속개시일 2003.1.1.~2019.12.31.) */
  pre2020Deduction?: {
    /** 재상속분 재산가액 합계(차감 전) */
    grossValue: number;
    /** 전의 상속세 상당액 */
    priorTaxEquivalent: number;
    /** 차감 후 재상속분 재산가액 (0 미만이면 0) */
    netValue: number;
  };
  breakdown: CalculationStep[];
}

/**
 * 단기재상속세액공제 계산 (§30)
 *
 * 재산별: credit_i = floor(전의 산출세액 × priorValue_i / 전의 상속재산가액) × 공제율, 합산.
 * legacy lump(assets 미입력): 단일 분자 shortTermReinheritAssetValue 사용.
 * 전부재상속(분자·분모 미입력): 분수=1 → credit = floor(전의 산출세액 × 공제율).
 *
 * floor 일관(D5): safeMultiplyThenDivide(BigInt floor) + applyRate(floor). 교재 round 표기와 ±1~수원 차이는
 * 정책상 허용(Math.round 금지). anchor는 엔진 floor 값으로 고정.
 */
export function calcShortTermReinheritCredit(
  input: ShortTermReinheritInput,
): ShortTermReinheritResult {
  const {
    priorTaxPaid,
    elapsedYears,
    currentComputedTax,
    assets,
    shortTermReinheritAssetValue,
    shortTermReinheritPriorEstateValue,
    currentDeathDate,
    priorTaxEquivalent,
  } = input;

  const creditRate = getShortTermReinheritRate(elapsedYears);

  // 해당 없음: 10년 초과 또는 전 산출세액 없음
  if (creditRate === 0 || priorTaxPaid <= 0) {
    return {
      creditAmount: 0,
      creditRate: 0,
      band: elapsedYears,
      perAsset: [],
      prorationApplied: false,
      breakdown: [
        {
          label: "단기재상속세액공제 — 해당 없음 (10년 초과 또는 전 산출세액 없음)",
          amount: 0,
          lawRef: TAX_CREDIT.SHORT_TERM_REINH,
        },
      ],
    };
  }

  const priorEstateValue = shortTermReinheritPriorEstateValue;
  const hasPriorEstate = priorEstateValue !== undefined && priorEstateValue > 0;

  // ── 재상속분 재산 목록 정규화 ────────────────────────────────────────
  // 1) assets 배열(재산별 구분) — 분모 > 0
  // 2) legacy 단일 분자(shortTermReinheritAssetValue) — 분모 > 0
  // 3) 둘 다 없거나 분모 0 → 전부재상속(분수=1)
  let normalizedAssets: ShortTermReinheritAsset[] = [];
  let prorationApplied = false;

  if (assets && assets.length > 0 && hasPriorEstate) {
    normalizedAssets = assets.filter((a) => a.priorValue > 0);
    prorationApplied = normalizedAssets.length > 0;
  } else if (
    shortTermReinheritAssetValue !== undefined &&
    shortTermReinheritAssetValue > 0 &&
    hasPriorEstate
  ) {
    normalizedAssets = [{ priorValue: shortTermReinheritAssetValue }];
    prorationApplied = true;
  }

  const perAsset: ShortTermReinheritPerAsset[] = [];
  let creditAmount = 0;
  let pre2020Deduction: ShortTermReinheritResult["pre2020Deduction"];

  if (isShortTermReinheritPre2020Regime(currentDeathDate) && hasPriorEstate) {
    // 구 §30③: 재상속분 재산가액 = 전의 상속재산가액 − 전의 상속세 상당액.
    // 상당액 = 1차 때 실제 부담한 상속세(신고세액공제 등 차감 후) 중 재상속 재산 몫(조심2015중3571).
    // 합계에서 한 번 뺀다 — 산식이 선형이라 재산별로 나눠 빼도 절사 차이(몇 원)만 난다.
    const grossValue = prorationApplied
      ? normalizedAssets.reduce((s, a) => s + a.priorValue, 0)
      : priorEstateValue!;
    const equivalent = priorTaxEquivalent ?? 0;
    const netValue = Math.max(0, grossValue - equivalent);
    const base = safeMultiplyThenDivide(priorTaxPaid, netValue, priorEstateValue!);
    const credit = applyRate(base, creditRate);
    creditAmount = credit;
    prorationApplied = true;
    pre2020Deduction = { grossValue, priorTaxEquivalent: equivalent, netValue };
    perAsset.push({
      name: "재상속분 합계 − 전의 상속세 상당액",
      priorValue: netValue,
      base,
      credit,
    });
  } else if (prorationApplied) {
    // §30②1호 약분: 재산별 floor(전 산출세액 × priorValue / 전 상속재산가액) × 공제율
    normalizedAssets.forEach((a, i) => {
      const base = safeMultiplyThenDivide(priorTaxPaid, a.priorValue, priorEstateValue!);
      const credit = applyRate(base, creditRate);
      creditAmount += credit;
      perAsset.push({
        name: a.name?.trim() || `재상속재산 ${i + 1}`,
        priorValue: a.priorValue,
        base,
        credit,
      });
    });
  } else {
    // 분수=1 전부재상속: base = priorTaxPaid
    const credit = applyRate(priorTaxPaid, creditRate);
    creditAmount = credit;
    perAsset.push({
      name: "재상속재산(전부)",
      priorValue: priorEstateValue ?? 0, // 미입력이면 0 — 화면은 「미입력(전부 재상속)」으로 적는다
      base: priorTaxPaid,
      credit,
    });
  }

  const rawCredit = creditAmount;
  // §30① 보조 한도(당해 상속세산출세액) — 실제 상한(§30③)은 calcLimitedShortTermReinheritCredit에서 다시 적용.
  const finalCredit = Math.min(rawCredit, currentComputedTax);

  // ── breakdown ─────────────────────────────────────────────────
  const breakdown: CalculationStep[] = [
    {
      label: "전의 상속세 산출세액",
      amount: priorTaxPaid,
      lawRef: TAX_CREDIT.SHORT_TERM_REINH,
    },
  ];

  if (pre2020Deduction) {
    breakdown.push({
      label: `재상속분 재산가액 ${pre2020Deduction.grossValue.toLocaleString("ko-KR")} − 전의 상속세 상당액 ${pre2020Deduction.priorTaxEquivalent.toLocaleString("ko-KR")} = ${pre2020Deduction.netValue.toLocaleString("ko-KR")} (2019.12.31. 이전 상속개시분)`,
      amount: pre2020Deduction.netValue,
      lawRef: TAX_CREDIT.SHORT_TERM_REINH_PRE2020,
    });
  }

  if (prorationApplied) {
    breakdown.push({
      // 구 §30③ 구간은 합계 한 줄(perAsset 1행)이라 입력한 재산 수로 센다
      label: `재상속분 안분 (재산 ${normalizedAssets.length || perAsset.length}건, 전의 상속재산가액 ${priorEstateValue!.toLocaleString("ko-KR")}) — §30②1호`,
      amount: rawCredit,
      lawRef: TAX_CREDIT.SHORT_TERM_REINH,
    });
  }

  breakdown.push({
    label: `단기재상속 공제율 (경과 구간 ${shortTermReinheritBandLabel(elapsedYears)} → ${creditRate * 100}%)`,
    amount: rawCredit,
    lawRef: TAX_CREDIT.SHORT_TERM_REINH,
  });

  if (rawCredit > currentComputedTax) {
    breakdown.push({
      label: `당해 산출세액 한도 적용 (${TAX_CREDIT.SHORT_TERM_REINH}① 「상속세산출세액에서 공제」 — 세대생략 할증 제외)`,
      amount: finalCredit,
      note: `원래 공제액 ${rawCredit.toLocaleString("ko-KR")} → 한도 초과로 ${currentComputedTax.toLocaleString("ko-KR")} 적용`,
    });
  }

  return {
    creditAmount: finalCredit,
    creditRate,
    band: elapsedYears,
    perAsset,
    prorationApplied,
    pre2020Deduction,
    breakdown,
  };
}

// ============================================================
// 상한 적용 (§30③ · 2003~2019 개시분은 §30① + 서일46014-10996)
// ============================================================

export interface LimitedShortTermReinheritInput {
  creditInput: InheritanceTaxCreditInput;
  /** 2차(현재) 상속개시일 */
  deathDate?: string;
  /** 상속세산출세액(§26) — §27 세대생략 할증 제외 */
  computedTax: number;
  /** 먼저 공제한 증여세액공제(§28) + 조특 §30의5⑩·§30의6 특례 증여세액 */
  giftTaxCredit: number;
  /** 먼저 공제한 외국납부세액공제(§29) */
  foreignTaxCredit: number;
  /** 할증 포함 잔액(산출세액 + 할증 − 선행 공제) — 결정세액 음수 방지 클램프 */
  remainingTax: number;
  /** 영리법인 사전증여분 증여세액공제(§28) — 요약 잔액(remainingTax)에는 아직 빠지지 않은 금액 */
  corporatePriorGiftCredit?: number;
  /** 영리법인 면제분(유증 면제·사전증여분 공제 초과액) — 한도에서 함께 뺀다(Q-8) */
  corporateExemptedTax?: number;
}

export interface LimitedShortTermReinheritResult {
  credit: number;
  /** 면제분을 한도에서 빼서 공제액이 줄었는가 */
  cutByExemption: boolean;
  /** 상한 때문에 공제하지 않은 금액 */
  cutByCap: number;
  detail: TaxCreditResult["shortTermReinheritDetail"];
  breakdown: CalculationStep[];
  appliedLaws: string[];
}

/** 1차 상속 순번 표시 — 화면·검증 문구·계산 단계가 같은 표기를 쓴다 */
export function shortTermReinheritOrdinal(index: number): string {
  return "①②③④⑤⑥⑦⑧⑨⑩"[index] ?? `${index + 1}번째`;
}

/** 결과 echo의 1차 상속별 계산 — 한 건이면(옛 저장 결과 포함) 최상위 값이 그 한 건이다 */
export function shortTermReinheritBlocks(
  detail: NonNullable<TaxCreditResult["shortTermReinheritDetail"]>,
): ShortTermReinheritPriorDetail[] {
  return detail.priors ?? [detail];
}

/**
 * 전의 상속재산가액 없이 계산한 건 — 분수를 1(전부 재상속)로 봤다. 안분은 전의 상속재산가액이 있어야만 하므로 이 값으로 가린다
 * (옛 저장 결과도 같다). 공제율 0(10년 초과)인 건은 계산한 것이 없어 해당하지 않는다.
 */
export function isWholeReinheritBlock(block: ShortTermReinheritPriorDetail): boolean {
  return block.priorEstateValue <= 0 && block.creditRate > 0 && block.perAsset.length > 0;
}

/** 어느 한 건이라도 전부 재상속으로 계산했는가 — 「주의 사항」이 쓴다 */
export function isWholeReinheritDetail(detail: TaxCreditResult["shortTermReinheritDetail"]): boolean {
  return detail !== undefined && shortTermReinheritBlocks(detail).some(isWholeReinheritBlock);
}

export const WHOLE_REINHERIT_NOTICE =
  "단기재상속세액공제(§30): 전의 상속재산가액과 재상속분 재산을 입력하지 않아, 1차에서 상속받은 재산이 전부 다시 상속된 것으로 보고 전의 상속세 산출세액 전체에 공제율을 적용했습니다. 일부만 다시 상속됐으면 두 항목을 모두 입력하세요 — 공제액이 달라집니다.";

/** 「주의 사항」에 싣는 전부 재상속 안내 — 1차 상속이 둘 이상이면 어느 건인지 적는다. 해당이 없으면 undefined */
export function wholeReinheritNotice(detail: TaxCreditResult["shortTermReinheritDetail"]): string | undefined {
  if (!detail || !isWholeReinheritDetail(detail)) return undefined;
  const blocks = shortTermReinheritBlocks(detail);
  if (blocks.length === 1) return WHOLE_REINHERIT_NOTICE;
  const which = blocks.flatMap((b, i) => (isWholeReinheritBlock(b) ? [shortTermReinheritOrdinal(i)] : [])).join("·");
  return WHOLE_REINHERIT_NOTICE.replace("단기재상속세액공제(§30): ", `단기재상속세액공제(§30) 1차 상속 ${which}: `);
}

/**
 * 단기재상속공제(§30)에 상한을 적용한다.
 *   상한 = max(0, 상속세 산출세액(§26) − 증여세액공제 − 외국납부세액공제) — §30③은 §69①과 달리 「(제27조에 따라
 *   산출세액에 가산하는 금액을 포함한다)」 괄호가 없어 세대생략 할증을 넣지 않는다(사용자 결정 A 2026-12-09).
 *   2003~2019 개시분은 §30③ 한도 조항이 없지만 §30① 정의어와 서일46014-10996으로 같은 상한(배지는 붙이지 않는다).
 * 영리법인 사전증여분 증여세액공제도 「제28조에 따라 공제되는 증여세액」(상속증여세과-544 · 재산세제과-470)이라 상한에서
 *   뺀다 — 안 빼면 공제 합계가 산출세액을 넘고(별지9호 ㉘ > ㉕), 세대생략 할증까지 §30으로 지워진다(세액공제 리뷰 N-10).
 * 영리법인 면제분(유증 면제·사전증여분 공제 초과액)도 상한에서 뺀다(사용자 결정 2026-12-29 Q-8 — 법령 문언에는 없음 · 확인 필요).
 *   이때 계산 단계 라벨과 산식은 조문 번호 없이 「공제 한도」로 적는다.
 * 상한 때문에 0원이 되어도 사유 표시용 detail을 남긴다.
 */
export function calcLimitedShortTermReinheritCredit(
  input: LimitedShortTermReinheritInput,
): LimitedShortTermReinheritResult {
  const { creditInput: ci, deathDate, computedTax, giftTaxCredit, foreignTaxCredit, remainingTax } = input;
  const corporateCredit = input.corporatePriorGiftCredit ?? 0;
  const corporateExempted = input.corporateExemptedTax ?? 0;
  // 첫 번째 1차 상속은 평면 필드, 두 번째부터는 `shortTermReinheritExtraPriors` — 건마다 §30②를 적용해 더한다(상증령 §22)
  const extras = ci.shortTermReinheritExtraPriors ?? [];
  const multiple = extras.length > 0;
  const sources = [
    {
      priorDeathDate: ci.shortTermReinheritPriorDeathDate,
      legacyBand: ci.shortTermReinheritYears,
      taxPaid: ci.shortTermReinheritTaxPaid,
      assets: ci.shortTermReinheritAssets,
      assetValue: ci.shortTermReinheritAssetValue,
      priorEstateValue: ci.shortTermReinheritPriorEstateValue,
      priorTaxEquivalent: ci.shortTermReinheritPriorTaxEquivalent,
      priorTaxableValue: ci.shortTermReinheritPriorTaxableValue,
    },
    // 추가 건에는 옛 필드(경과 연수·단일 분자)가 없다
    ...extras.map((p) => ({ ...p, legacyBand: undefined, assetValue: undefined })),
  ];
  const computed = sources.flatMap((src, i) => {
    const band =
      src.priorDeathDate && deathDate ? deriveShortTermReinheritBand(src.priorDeathDate, deathDate) : src.legacyBand;
    if (band === undefined || src.taxPaid === undefined) return [];
    const r = calcShortTermReinheritCredit({
      priorTaxPaid: src.taxPaid,
      elapsedYears: band,
      // 1차 상속이 둘 이상이면 건별로 산출세액에서 자르지 않는다 — 한도는 합계에 한 번(아래 limit)
      currentComputedTax: multiple ? Number.MAX_SAFE_INTEGER : computedTax,
      // 재산별 구분(집행 30-22-1②) — assets 우선, 미입력 시 legacy 단일 분자 / 전부재상속 fallback
      assets: src.assets,
      shortTermReinheritAssetValue: src.assetValue,
      shortTermReinheritPriorEstateValue: src.priorEstateValue,
      currentDeathDate: deathDate,
      priorTaxEquivalent: src.priorTaxEquivalent,
    });
    const block: ShortTermReinheritPriorDetail = {
      ...(multiple && src.priorDeathDate ? { priorDeathDate: src.priorDeathDate } : {}),
      band: r.band,
      creditRate: r.creditRate,
      priorComputedTax: src.taxPaid,
      priorEstateValue: src.priorEstateValue ?? 0,
      ...(src.priorTaxableValue ? { priorTaxableValue: src.priorTaxableValue } : {}),
      perAsset: r.perAsset,
      pre2020Deduction: r.pre2020Deduction,
      creditAmount: r.perAsset.reduce((s, p) => s + p.credit, 0),
    };
    const prefix = multiple ? `1차 상속 ${shortTermReinheritOrdinal(i)}(${src.priorDeathDate ?? "날짜 미입력"}) — ` : "";
    return [{ r, block, breakdown: r.breakdown.map((step) => ({ ...step, label: `${prefix}${step.label}` })) }];
  });
  if (computed.length === 0) {
    return { credit: 0, cutByCap: 0, cutByExemption: false, detail: undefined, breakdown: [], appliedLaws: [] };
  }
  const totalCredit = computed.reduce((s, c) => s + c.r.creditAmount, 0);
  // remainingTax가 음수(§28② 상속인별 한도 합 > 산출세액)여도 한도·공제는 0 아래로 가지 않는다
  const beforeCorporate = Math.min(remainingTax, computedTax - giftTaxCredit - foreignTaxCredit);
  const limit = Math.max(0, beforeCorporate - corporateCredit - corporateExempted);
  const corporateBound = limit < Math.max(0, beforeCorporate);
  const credit = Math.min(totalCredit, limit);
  const cutByExemption = credit < Math.min(totalCredit, Math.max(0, beforeCorporate - corporateCredit));
  const pre2020 = isShortTermReinheritPre2020Regime(deathDate);
  const breakdown = computed.flatMap((c) => c.breakdown);
  const appliedLaws: string[] = [];
  // 영리법인 면제를 뺀 한도는 §30③ 문언에 없는 계산이라 근거를 §30으로만 적는다
  const limitRef = corporateExempted > 0 ? TAX_CREDIT.SHORT_TERM_REINH : TAX_CREDIT.SHORT_TERM_REINH_LIMIT;
  if (credit < totalCredit) {
    breakdown.push({
      label: `${pre2020 || corporateExempted > 0 ? "공제 한도" : `${TAX_CREDIT.SHORT_TERM_REINH_LIMIT} 한도`} 적용 — 산출세액(세대생략 할증 제외) − 증여세액공제${
        corporateBound && corporateCredit > 0 ? "(영리법인 사전증여분 포함)" : ""
      } − 외국납부세액공제${corporateExempted > 0 ? " − 영리법인 면제" : ""}`,
      amount: credit,
      ...(pre2020 ? {} : { lawRef: limitRef }),
      note: `한도 ${limit.toLocaleString("ko-KR")}${pre2020 ? " (2019.12.31. 이전 상속개시분 — §30① 「상속세산출세액에서 공제」·서일46014-10996)" : ""}`,
    });
    if (!pre2020) appliedLaws.push(limitRef);
  }
  if (credit > 0) appliedLaws.push(TAX_CREDIT.SHORT_TERM_REINH);
  const perAssetTotal = computed.reduce((s, c) => s + c.block.creditAmount, 0);
  const first = computed[0].block;
  const detail: TaxCreditResult["shortTermReinheritDetail"] =
    perAssetTotal > 0
      ? {
          band: first.band,
          creditRate: first.creditRate,
          priorComputedTax: first.priorComputedTax,
          priorEstateValue: first.priorEstateValue,
          priorTaxableValue: first.priorTaxableValue,
          perAsset: first.perAsset,
          pre2020Deduction: first.pre2020Deduction,
          creditAmount: perAssetTotal,
          ...(corporateBound && corporateCredit > 0 ? { corporatePriorGiftCredit: corporateCredit } : {}),
          ...(corporateBound && corporateExempted > 0 ? { corporateExemptedTax: corporateExempted } : {}),
          limit,
          computedTax,
          ...(multiple ? { priors: computed.map((c) => c.block) } : {}),
        }
      : undefined;
  // 한 건의 종전 기준(산출세액까지의 공제액 − 실제 공제액)을 합계에도 그대로 쓴다
  return { credit, cutByCap: Math.min(totalCredit, computedTax) - credit, cutByExemption, detail, breakdown, appliedLaws };
}
