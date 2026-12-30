/**
 * §24 공제 적용의 한도 (상증법 §24)
 *
 * inheritance-deductions.ts 에서 800줄 정책에 따라 분리 (2026-06-07, §23 재해손실공제 통합 시).
 * applyDeductionLimit / SECTION24_GIFT_DEDUCTION_THRESHOLD / computePriorGiftDeductionForLimit 를
 * inheritance-deductions.ts 가 re-export 하므로 기존 import 사이트는 무변경.
 *
 * §24 본문(KoreanLaw mst 276123): "제18조, 제18조의2, 제18조의3, 제19조부터 제23조까지 및
 *   제23조의2에 따라 공제할 금액은 상속세 과세가액에서 다음 각 호의 가액을 뺀 금액을 한도로 한다."
 *   3호: 사전증여 가산가액(§53·§53의2·§54 공제액 차감 후). 단서: 과세가액 5억 초과 시에만 적용(2016.1.1. 이후 개시분).
 */

import type { DonorRelation, PriorGift } from "../types/inheritance-gift.types";
import type {
  DeductionLimitCeilingDetail,
  OriginalReturnForRecapture,
  RecaptureRecalculation,
} from "../types/inheritance-deduction-detail.types";
import { sequentialRelationDeductions } from "./gift-deductions";
import { isWithin13Cutoff } from "../inheritance-gift-common";
import { marriageBirthDeductionsByDate } from "@/lib/calc/prior-gift-marriage-birth-cap";
import { isDoneeMinorAtGift } from "@/lib/calc/prior-gift-deduction-perspective";
import { toGiftDeductionDonorRelation } from "@/lib/calc/prior-gift-deduction-perspective";
import { recordedGiftDeduction } from "@/lib/calc/prior-gift-tax-base-rule";

/**
 * §24 종합한도 계산 (Phase D — PDF 책 1864 표 산식)
 *
 * 한도 = 상속세 과세가액
 *      − 상속인 외 자에게 유증한 금액
 *      − [모든 사전증여 가산가액 (영리법인·legatee 포함) − (증여재산공제 + 신고기한내 재해손실공제)]
 *
 * legacy 호출 (priorGiftToHeirTotal만 제공): 분자 = taxableEstateValue − priorGiftToHeirTotal
 *
 * E4: ceilingDetail: DeductionLimitCeilingDetail 반환 추가.
 *
 * @param rawTotalDeduction 공제 합계 (한도 적용 전)
 * @param taxableEstateValue 상속세 과세가액
 * @param priorGiftToHeirTotal 상속인 사전증여 가산가액 (legacy fallback용)
 * @param params Phase D 보정 입력 — totalPriorGiftAmount(모든 수증자) + priorGiftDeductionTotal + legateeAmountNonHeir + disasterLossDeduction
 * @param deathDate 상속개시일(YYYY-MM-DD) — 3호 단서 시기 판정. 미전달 = 현행 규정
 */
export function applyDeductionLimit(
  rawTotalDeduction: number,
  taxableEstateValue: number,
  priorGiftToHeirTotal: number,
  params?: {
    totalPriorGiftAmount?: number;
    priorGiftDeductionTotal?: number;
    legateeAmountNonHeir?: number;
    heirWaiverAmount?: number;
    disasterLossDeduction?: number;
  },
  deathDate?: string,
): {
  limitedDeduction: number;
  ceiling: number;
  wasCapped: boolean;
  ceilingDetail: DeductionLimitCeilingDetail;
} {
  let ceiling: number;
  let legateeNonHeir: number;
  let heirWaiver: number;
  let totalGift: number;
  let giftDeductions: number;
  let netPriorGiftDeducted: number;
  const skipPriorGift = isPriorGiftSkippedBySection24Proviso(taxableEstateValue, deathDate);

  if (params && params.totalPriorGiftAmount !== undefined) {
    // Phase D 정확 산식
    totalGift = params.totalPriorGiftAmount;
    giftDeductions =
      (params.priorGiftDeductionTotal ?? 0) +
      (params.disasterLossDeduction ?? 0);
    legateeNonHeir = params.legateeAmountNonHeir ?? 0;
    // §24 2호 — 선순위 상속포기로 후순위가 받은 재산 (단서 무관 — 항상 차감). (H-19)
    heirWaiver = params.heirWaiverAmount ?? 0;
    // §24 단서: 제3호(사전증여 가산가액)는 상속세 과세가액 5억원 초과 시에만 차감 (2016.1.1. 이후 개시분).
    // (1·2호 유증·포기는 단서 무관 — 항상 차감.)
    netPriorGiftDeducted = skipPriorGift ? 0 : Math.max(0, totalGift - giftDeductions);
    ceiling = Math.max(
      0,
      taxableEstateValue - legateeNonHeir - heirWaiver - netPriorGiftDeducted,
    );
  } else {
    // legacy fallback — §24 단서(제3호 사전증여는 과세가액 5억 초과 시에만 차감)를 Phase D와 동일 적용.
    totalGift = priorGiftToHeirTotal;
    giftDeductions = 0;
    legateeNonHeir = 0;
    heirWaiver = 0;
    netPriorGiftDeducted = skipPriorGift ? 0 : priorGiftToHeirTotal;
    ceiling = Math.max(0, taxableEstateValue - netPriorGiftDeducted);
  }

  const limitedDeduction = Math.min(rawTotalDeduction, ceiling);
  const wasCapped = rawTotalDeduction > ceiling;

  const ceilingDetail: DeductionLimitCeilingDetail = {
    taxableEstateValue,
    legateeAmountNonHeir: legateeNonHeir,
    heirWaiverAmount: heirWaiver, // §24 2호 선순위 상속포기→후순위 수령 (H-19)
    totalPriorGiftAmount: totalGift,
    priorGiftDeductionTotal: params?.priorGiftDeductionTotal ?? 0,
    disasterLossDeduction: params?.disasterLossDeduction ?? 0,
    netPriorGiftDeducted,
    ...(skipPriorGift && totalGift - giftDeductions > 0 ? { priorGiftSkippedByProviso: true } : {}),
    ceiling,
    rawTotalDeduction,
    wasCapped,
    limitedDeduction,
  };

  return { limitedDeduction, ceiling, wasCapped, ceilingDetail };
}

/**
 * 가업·영농 사후관리 추징 — 산입액을 과세가액에 더한 뒤 §24 한도를 다시 계산한 과세표준.
 *
 * 한도에서 빼는 금액(§24 각 호 합계)은 **당초 판정을 유지**하므로
 * 산입 후 한도 = 당초 한도 + 산입액 (= max(0, 과세가액 + 산입액 − 차감액)).
 * 당초 한도가 0이면 이 식이 성립하지 않는다 — 호출부가 산입액 0으로만 부른다(「공제받은 금액 없음」).
 * 3호의 5억원 단서를 다시 판정하지 않는다 — §28① 단서(증여세액공제)가 같은 금액의 짝이라 한쪽만 바꾸면 세액이 과대해진다.
 */
export function recalcAfterAddback(
  original: OriginalReturnForRecapture,
  addback: number,
): RecaptureRecalculation {
  const { taxableEstateValue, rawTotalDeduction, deductionLimit, appraisalFee } = original;
  const estateValueAfter = taxableEstateValue + addback;
  const deductionLimitAfter = deductionLimit + addback;
  const deductionAfter = Math.min(rawTotalDeduction, deductionLimitAfter);
  const crossed =
    taxableEstateValue <= SECTION24_GIFT_DEDUCTION_THRESHOLD &&
    estateValueAfter > SECTION24_GIFT_DEDUCTION_THRESHOLD;
  return {
    originalTaxBase: Math.max(0, taxableEstateValue - Math.min(rawTotalDeduction, deductionLimit) - appraisalFee),
    estateValueAfter,
    deductionLimitAfter,
    deductionAfter,
    taxBaseAfter: Math.max(0, estateValueAfter - deductionAfter - appraisalFee),
    ...(crossed ? { section24ThresholdCrossed: true as const } : {}),
  };
}

// ============================================================
// §24 사전증여 증여재산공제 자동 도출 (§24 3호 — §53·§53의2·§54 공제 차감)
// ============================================================

/** §24 단서 — 제3호(사전증여 가산가액)는 상속세 과세가액이 이 금액을 초과할 때만 차감 (KoreanLaw mst 276123). */
export const SECTION24_GIFT_DEDUCTION_THRESHOLD = 500_000_000;

/**
 * §24 단서 적용 시작 상속개시일. 단서는 2015.12.15. 개정(법률 제13557호)으로 신설됐고 부칙 제2조가
 * 「이 법 시행 이후 상속이 개시되거나 증여받는 경우부터」로 정한다. 그 전 개시분은 과세가액과 관계없이 3호를 뺀다.
 */
export const SECTION24_PROVISO_FROM = "2016-01-01";

/** §24 단서 — 상속세 과세가액이 5억원 이하라 제3호(사전증여 가산가액)를 빼지 않는가. */
function isPriorGiftSkippedBySection24Proviso(taxableEstateValue: number, deathDate?: string): boolean {
  if (deathDate && deathDate < SECTION24_PROVISO_FROM) return false;
  return taxableEstateValue <= SECTION24_GIFT_DEDUCTION_THRESHOLD;
}

/**
 * 사전증여를 `doneeRelation`(피상속인 관점)별로 묶어 §53 공제를 도출한다 — §24 3호와 화면 제안의 공용 산식.
 * 묶음 안에서 **각 사전증여일**의 한도로 날짜순 순차 공제하며, 관계는 수증자 관점으로 바꿔 넣는다.
 * `doneeRelation`이 없는 건은 빠진다.
 *
 * @param consumedOnly 공제 한도를 소비만 하고 결과 합계에는 넣지 않는 건 — 과세표준이 명시된 사전증여(그 공제 실액은 호출측이
 *   `가액 − 과세표준`으로 따로 센다). 순차 공제에서 빼면 뒤 회차가 같은 공제를 다시 받는다(2026-12-14 사전증여 리뷰 확정 4번).
 */
export function priorGiftRelationDeductions(
  gifts: PriorGift[],
  consumedOnly: PriorGift[] = [],
): Map<DonorRelation, { giftAmount: number; deduction: number }> {
  const groups = new Map<DonorRelation, { g: PriorGift; counted: boolean }[]>();
  for (const [list, counted] of [[gifts, true], [consumedOnly, false]] as const) {
    for (const g of list) {
      if (!g.doneeRelation) continue;
      groups.set(g.doneeRelation, [...(groups.get(g.doneeRelation) ?? []), { g, counted }]);
    }
  }
  return new Map(
    [...groups]
      .filter(([, rows]) => rows.some((r) => r.counted))
      .map(([relation, rows]) => {
        const deductions = sequentialRelationDeductions(
          rows.map(({ g, counted }) => ({
            giftDate: g.giftDate,
            donorRelation: toGiftDeductionDonorRelation(
              relation,
              isDoneeMinorAtGift({ giftDate: g.giftDate, doneeWasMinorAtGift: g.doneeWasMinorAtGift }),
            ),
            giftAmount: g.giftAmount,
            // 소비만 하는 건 = Min(규칙값, 실제 공제 합계 가액 − 과세표준) — §53 후단 「공제받은 금액」(§53의2 공제분 제외)
            ...(!counted && g.giftTaxBase !== undefined ? { deductionCap: recordedGiftDeduction({ ...g, giftTaxBase: g.giftTaxBase }) } : {}),
          })),
        );
        return [
          relation,
          {
            giftAmount: rows.reduce((s, r) => s + (r.counted ? r.g.giftAmount : 0), 0),
            deduction: deductions.reduce((s, d, k) => s + (rows[k].counted ? d : 0), 0),
          },
        ];
      }),
  );
}

/**
 * §24 3호: 상속세 과세가액에서 차감할 「가산 증여재산가액 − 증여재산공제(§53·§53의2·§54)」 중
 * **증여재산공제 합계**를 사전증여 내역에서 자동 도출한다.
 *
 * 배우자 법정상속분 분자(inheritance-tax.ts:263~)와 동일한 건별 우선순위:
 *   1. giftTaxBase 명시 → giftAmount − giftTaxBase − 감정평가수수료(`recordedGiftDeduction`)  (그 증여의 실제 공제 실액)
 *   2. giftTaxBase 없고 doneeRelation 있음 → 관계별 묶음에 각 사전증여일 한도로 순차 공제
 *      (`priorGiftRelationDeductions` — 화면 제안과 공용)
 *   3. 둘 다 없음 → 0 (보수적 — 화면에 안 보이는 미입력 건의 과대공제 차단)
 *
 * §13 cutoff(상속인 10년·비상속인 5년) 통과 건만 — totalPriorGiftAmount(가산가액)와 동일 모집단.
 * 영리법인 사전증여는 통상 giftTaxBase=giftAmount → 공제 0 (정합).
 *
 * 수동 입력(deductionInput.priorGiftDeductionTotal)이 명시되면 호출측에서 그 값을 우선(override).
 *
 * @param preGifts 사전증여 내역
 * @param deathDate 상속개시일 (§13 cutoff 판정)
 */
export function computePriorGiftDeductionForLimit(
  preGifts: PriorGift[] | undefined,
  deathDate: string,
): number {
  if (!preGifts || preGifts.length === 0) return 0;

  let explicitTotal = 0; // giftTaxBase 명시 건의 공제 합
  const derivable: PriorGift[] = []; // giftTaxBase 미명시 + 관계 있는 건
  const explicitRows: PriorGift[] = []; // giftTaxBase 명시 건 — 같은 관계 묶음의 §53 한도를 소비(합계에는 실액으로 따로 셈)

  // 조특법 §30의5⑨ 단서·§30의6⑤: 특례 prior는 §24 3호 분모 대상에서 제외
  // "제24조제3호를 적용할 때에는 상속세 과세가액에 가산한 증여재산가액으로 보지 아니한다"
  const counted = preGifts.filter((g) => isWithin13Cutoff(g, deathDate) && g.specialTreatmentType === undefined);
  // §53의2 (직계존속 혼인·출산) — branch 2(giftTaxBase 미설정)에서만 가산. branch 1(giftTaxBase 명시)은 과세표준에 이미 반영 →
  // 무시(이중차감 금지). 수증자별 합산 1억 캡 §53의2③ — 증여일 순.
  const mbDeductions = marriageBirthDeductionsByDate(counted, (g) => g.giftTaxBase === undefined && Boolean(g.doneeRelation));

  counted.forEach((g, i) => {
    if (g.giftTaxBase !== undefined) {
      explicitTotal += recordedGiftDeduction({ ...g, giftTaxBase: g.giftTaxBase });
      explicitRows.push(g);
    } else if (g.doneeRelation) {
      derivable.push(g);
      explicitTotal += mbDeductions[i];
    }
    // 둘 다 미입력 → 공제 0 (보수적)
  });

  const groupedTotal = [...priorGiftRelationDeductions(derivable, explicitRows).values()].reduce(
    (s, group) => s + group.deduction,
    0,
  );

  return explicitTotal + groupedTotal;
}
