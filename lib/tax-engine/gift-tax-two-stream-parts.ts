/**
 * 증여세 조특법 특례 2-스트림(`gift-tax-two-stream.ts`)의 앞뒤 조각 — 800줄 정책으로 분리(2026-12-26).
 *   · evaluateTwoStreamItems: 자산별 평가·가업자산상당액·귀속별 인수 채무 (특례 세액 계산 전)
 *   · specialStreamResultFields: 특례 스트림 결과 echo 필드
 */

import { GIFT as GIFT_LAW, TAX_CREDIT } from "./legal-codes";
import type { CalculationStep, EstateItem, GiftTaxInput } from "./types/inheritance-gift.types";
import { evaluateAllEstateItems, COLLATERAL_DEBT_NOTICE } from "./property-valuation";
import { applyFamilyBusinessAssetEquivalent } from "./gift-family-business-asset-equivalent";
import type { calcSpecialTreatmentStream, partitionGiftItems } from "./gift-special-stream";

type Partition = ReturnType<typeof partitionGiftItems>;

/** @param twoStreamItems 합산배제증여재산을 뺀 증여재산 */
export function evaluateTwoStreamItems(input: GiftTaxInput, twoStreamItems: EstateItem[], partition: Partition) {
  const breakdown: CalculationStep[] = [];
  const warnings: string[] = [];
  const laws: string[] = [];

  const allValuationResults = evaluateAllEstateItems(twoStreamItems, input.giftDate);
  for (const vr of allValuationResults)
    warnings.push(...vr.warnings.filter((w) => w !== COLLATERAL_DEBT_NOTICE)); // §14 상속세 전용 제외

  // 자산 ID → 평가액 매핑 (id 없으면 인덱스 기반)
  const valuationMap = new Map<EstateItem, number>();
  twoStreamItems.forEach((item, idx) => {
    valuationMap.set(item, allValuationResults[idx]?.valuatedAmount ?? 0);
  });

  const specialItemsGrossValue = partition.specialItems.reduce(
    (s, item) => s + (valuationMap.get(item) ?? 0),
    0,
  );
  // U-17: §30의6① 특례·한도는 「가업자산상당액」(조특령 §27의6⑩ → 상증령 §15⑤2호 준용, 기준일=증여일)에만 건다.
  //   사업무관자산 비율분은 특례 적격 시 일반 스트림에 합산(§30의5⑬ — §30의6⑤ 준용). 창업자금은 해당 없음.
  const fbEquivalent =
    input.creditInput?.specialTreatment === "family_business"
      ? applyFamilyBusinessAssetEquivalent(
          partition.specialItems,
          (item) => valuationMap.get(item) ?? 0,
          input.giftDate,
        )
      : null;
  const specialItemsValue = fbEquivalent ? fbEquivalent.specialValue : specialItemsGrossValue;
  if (fbEquivalent && fbEquivalent.detail.length > 0) {
    laws.push(TAX_CREDIT.FAMILY_BUSINESS_ASSET_EQUIVALENT);
    breakdown.push({
      label: "가업자산상당액 = 주식가액 × (법인 총자산 − 사업무관자산) ÷ (법인 총자산)",
      amount: specialItemsValue,
      lawRef: TAX_CREDIT.FAMILY_BUSINESS_ASSET_EQUIVALENT,
      note: `주식 평가액 ${specialItemsGrossValue.toLocaleString("ko-KR")} 중 사업무관자산 비율분 ${fbEquivalent.nonBusinessPortion.toLocaleString("ko-KR")}은 특례 대상 아님`,
    });
  }
  const ordinaryItemsGrossValue = partition.ordinaryItems.reduce(
    (s, item) => s + (valuationMap.get(item) ?? 0),
    0,
  );

  // §47① 부담부증여 채무 — 자산 귀속별 분리 합산 (특례 자산 / 일반 자산)
  //   특례 자산 채무: 특례 스트림 과세가액(한도)에서 차감 (specialItemsNetValue)
  //   일반 자산 채무: 일반 스트림에서 차감 (STEP 2)
  const specialItemsDebt = Math.max(
    0,
    partition.specialItems.reduce((s, item) => s + (item.assumedDebtForGift ?? 0), 0),
  );
  const ordinaryItemsDebt = Math.max(
    0,
    partition.ordinaryItems.reduce((s, item) => s + (item.assumedDebtForGift ?? 0), 0),
  );
  // §47① — "증여세 과세가액 = 증여재산가액 − 인수 채무". 조특법 §30의5⑬(§30의6⑤ 준용) 보충 적용으로
  //   특례 과세가액(한도) 산정도 채무 차감 후 순가액 기준. (법문 해석 기준, 예규 미확보 — warnings 안내)
  const specialItemsNetValue = Math.max(0, specialItemsValue - specialItemsDebt);
  // 특례 과세가액을 넘는 인수 채무 — §47①은 채무 전액을 빼므로 버리지 않고 일반 스트림에서 뺀다(적격일 때만 쓴다).
  //   ⑧이 자산별 「채무 > 평가액(gross)」을 막으므로 화면 경로에서 이 초과분은 사업무관자산 비율분 이하다
  //   (직접 API 호출로 넘어가면 일반 스트림 순가액이 0에서 멈춘다).
  const specialDebtExcess = Math.max(0, specialItemsDebt - specialItemsValue);
  if (specialItemsDebt > 0 && specialItemsValue > 0) {
    breakdown.push({
      label: "가업승계 특례 자산 채무 인수 차감 (§47①)",
      amount: -Math.min(specialItemsDebt, specialItemsValue),
      lawRef: GIFT_LAW.TAXABLE_VALUE,
      note: "특례 과세가액에서 차감 후 한도·공제 적용",
    });
    warnings.push(
      "가업승계 과세특례와 부담부증여(§47① 채무 인수)가 동시 적용되는 경우, 특례 과세가액의 채무 차감 적용 범위에 대해 과세관청 해석을 확인하시기 바랍니다.",
    );
  }

  return {
    allValuationResults,
    valuationMap,
    specialItemsGrossValue,
    fbEquivalent,
    specialItemsValue,
    ordinaryItemsGrossValue,
    specialItemsDebt,
    ordinaryItemsDebt,
    specialItemsNetValue,
    specialDebtExcess,
    breakdown,
    warnings,
    laws,
  };
}

export function specialStreamResultFields(args: {
  specialStream: ReturnType<typeof calcSpecialTreatmentStream>;
  partition: Partition;
  itemValues: ReturnType<typeof evaluateTwoStreamItems>;
  specialDebtExcessToOrdinary: number;
}) {
  const { specialStream, partition, itemValues, specialDebtExcessToOrdinary } = args;
  return {
    specialStreamTax: specialStream.finalTax,
    specialStreamAggregatedValue: specialStream.aggregatedValue,
    // 결과 ⑦ 특례 세액 산식 줄 — 한도 안 과세가액·종전 특례 기납부세액(엔진 산식 그대로 echo)
    specialStreamEligibleValue: specialStream.eligibleValue,
    specialStreamPriorTaxPaid: specialStream.priorSpecialTaxPaid || undefined,
    // §58② 한도(gift-special-prior-credit.ts) — 낸 세액이 있을 때만. 결과 ⑦이 「한도까지만 공제」를 손계산되게 보인다
    specialStreamPriorTaxCreditLimit: specialStream.priorSpecialTaxCreditLimit,
    specialStreamPriorAddedTaxBase: specialStream.priorSpecialAddedTaxBase,
    specialStreamComputedTax: specialStream.priorSpecialTaxCreditLimit !== undefined ? specialStream.grossSpecialTax : undefined,
    specialStreamTaxBase: specialStream.priorSpecialTaxCreditLimit !== undefined ? specialStream.taxBase : undefined,
    // 가업승계 연도 걸친 합산 — 회차별 세율 몫(결과 ⑦ 회차별 산식 줄)
    specialStreamRatePortions: specialStream.ratePortions,
    specialStreamAppraisalFee: specialStream.appraisalFee,
    // 특례분 §54 재해손실공제 — 별지 제10호의2서식 ㉓
    specialStreamDisasterLoss: specialStream.disasterLoss,
    // 특례 자산 §47① 인수 채무 (한도 차감분) — 2-스트림 카드 표시용
    specialStreamDebt: Math.min(itemValues.specialItemsDebt, itemValues.specialItemsValue) || undefined,
    // 특례 과세가액을 넘어 일반 스트림에서 뺀 인수 채무 (§47① 전액 차감 — 적격일 때만)
    specialStreamDebtExcessToOrdinary: specialDebtExcessToOrdinary || undefined,
    // 특례 스트림 자산 id (적격일 때만) — 부표1 본문에서 뺀다(별지 제10호의2서식 부표 대상, RO2612 B2-04)
    specialStreamItemIds: specialStream.isEligible ? partition.specialItems.map((i) => i.id) : undefined,
    // U-17 가업자산상당액 echo — 특례 적격 + 총자산 입력 자산이 있을 때만 (결과 ⑦ 자산별 산식 줄)
    ...(specialStream.isEligible && itemValues.fbEquivalent && itemValues.fbEquivalent.detail.length > 0
      ? {
          familyBusinessAssetEquivalent: itemValues.specialItemsValue,
          familyBusinessNonBusinessPortion: itemValues.fbEquivalent.nonBusinessPortion,
          familyBusinessAssetEquivalentDetail: itemValues.fbEquivalent.detail,
        }
      : {}),
  };
}
