/**
 * 증여세 부표1(별지 제10호서식 부표 1) 계 영역 산식·코드 라벨 — 화면·PDF 단일 출처.
 *
 * 소비처:
 *   - 화면: components/calc/results/GiftTaxValuationFormTable.tsx
 *   - PDF : lib/pdf/GiftValuationFormPdfDocument.tsx (PR-B2)
 * dual-truth 0: ⑩·⑭ 산식과 ② 재산종류코드 라벨을 한 곳에서 도출.
 *
 * KoreanLaw MCP 검증 (2026-05-20): ② 재산종류코드 14종 (시행규칙 별지 제10호서식 부표 1 뒷면 §2).
 */

import { computePriorGiftAddition } from "@/lib/tax-engine/gift-tax-filing-form-besshi10";
import { safeMultiply } from "@/lib/tax-engine/tax-utils";
import { priorAggregatedValue } from "@/lib/tax-engine/gift-prior-round-rules";
import { farmlandAggregationExclusionLawRef } from "@/lib/tax-engine/gift-prior-round-rules";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FilingFormRow } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PropertyValuationResult } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * ② 재산종류코드 14종 라벨.
 * 결과 화면/PDF 표시는 가독성을 위해 약식 (예: "공동주택 (부수토지 포함)" → "공동주택").
 */
export const PROPERTY_TYPE_LABEL: Record<string, string> = {
  "01": "현금",
  "02": "토지",
  "03": "토지(부수)",
  "04": "개별주택",
  "05": "공동주택",
  "06": "오피스텔ㆍ상업용",
  "07": "일반건물",
  "08": "부동산 취득권리",
  "09": "상장주식",
  "10": "비상장주식",
  "11": "금융재산",
  "12": "기타재산",
  "13": "가상자산",
  "14": "서화ㆍ골동품",
};

/**
 * ⑩ 비과세재산가액 표시값 (음수 가드) — exemptAmount > ⑪+⑫+⑬ 일 때 차이 표시.
 *   ⑩ = max(0, 비과세 − ⑪ 공익법인 − ⑫ 공익신탁 − ⑬ 장애인신탁)
 */
export function computeRow10(
  exemptAmount: number,
  excl11: number,
  excl12: number,
  excl13: number,
): number {
  return Math.max(0, exemptAmount - excl11 - excl12 - excl13);
}

/**
 * ⑭ 증여재산가산액 표시값 (사전증여 가산분) — 별지10호 ㉓와 단일 산식 공유(H-48 dual-truth 제거).
 * §47① 채무인수(debtAssumed)·§36 대납가산(donorPaidTax)을 차감해야 별지10호 ㉓와 정합.
 * (종전: 이 둘을 미차감해 부담부증여·대납 병존 시 부표1 ⑭ ≠ 별지10호 ㉓.)
 */
export function computeRow14(
  aggregated: number,
  gross: number,
  exempt: number,
  debtAssumed: number = 0,
  donorPaidTax: number = 0,
): number {
  return computePriorGiftAddition(aggregated, gross, exempt, debtAssumed, donorPaidTax);
}

/**
 * ⑭ 표시값 — 별지10호 ㉓ 엔진 행이 있으면 그 값을 그대로 쓴다(RO2612 B2-02).
 * 엔진 `grossGiftValue`는 합산배제증여재산(§47①)까지 더한 combined라 역산에 넣으면 ⑭가 0으로 무너진다.
 * 별지10호는 일반 스트림 값으로 ㉓를 만든다(H-45) — 같은 행을 읽어야 부표1 ⑭ = 별지10호 ㉓(H-48).
 * 행이 없는 저장 결과만 종전 역산(computeRow14)으로 둔다.
 */
export function resolveRow14(
  besshi10Rows: FilingFormRow[] | undefined,
  aggregated: number,
  gross: number,
  exempt: number,
  debtAssumed: number = 0,
  donorPaidTax: number = 0,
): number {
  const row23 = besshi10Rows?.find((r) => r.number === "㉓")?.amount;
  return row23 ?? computeRow14(aggregated, gross, exempt, debtAssumed, donorPaidTax);
}

/**
 * 본문 당기 증여재산 행 — 조특법 특례 스트림 자산은 뺀다(RO2612 B2-04).
 * 특례 자산은 별지 제10호의2서식(부표)에 적고 기본세율 신고용 부표1에는 일반 증여재산만 적는다.
 * 가업승계 주식의 기본세율 적용분(사업무관자산 비율분 + 한도 초과분)은 별지 제10호의2서식 부표 2
 * ⑬ 「증여재산가액 (① - ⑫)」으로 계산해 같은 부표 2 작성방법 7에 따라 별지 제10호서식 ⑰에 적는다 —
 * 그래서 부표1 ⑨에는 들어가지 않는다(RO2612 서식 대조).
 * `specialStreamItemIds`는 엔진 echo(특례 적격일 때만) — 미적격이면 전 자산이 일반 과세라 그대로 둔다.
 */
export function buppyo1CurrentGiftResults(
  valuationResults: PropertyValuationResult[],
  specialStreamItemIds?: string[],
): PropertyValuationResult[] {
  if (!specialStreamItemIds || specialStreamItemIds.length === 0) return valuationResults;
  const special = new Set(specialStreamItemIds);
  return valuationResults.filter((vr) => !special.has(vr.estateItemId));
}

/** ⑨ 증여재산가액 = 본문 당기 증여재산 행(A11·A14) ⑦ 합 (RO2612 B2-02·04 — 합산배제·특례 자산 제외). */
export function computeRow9(currentGiftResults: PropertyValuationResult[]): number {
  return currentGiftResults.reduce((sum, vr) => sum + vr.valuatedAmount, 0);
}

/**
 * ⑮ 합계 = max(0, ⑨ − ⑩ − ⑪ − ⑫ − ⑬) + ⑭ — 부표1 계 영역 산식(docs/02-design/features/gift-tax-valuation-besshi-10-buppyo.engine.design.md:48).
 * 부표1 계 영역에는 채무 행이 없다 — §47① 인수채무(㉒)·§36 대납 재차증여 가산은 별지10호 ㉔에서만 반영한다(RO2612 B2-06).
 * 서식 작성방법에 ⑮ 산식 문언은 없다 — 국세청 작성 예시 대조는 확인 필요.
 */
export function computeRow15(
  row9: number,
  row10: number,
  excl11: number,
  excl12: number,
  excl13: number,
  row14: number,
): number {
  return Math.max(0, row9 - row10 - excl11 - excl12 - excl13) + row14;
}

/**
 * ① 재산구분코드 — 조특법 §71 영농자녀 증여 감면 농지(`isFarmlandGiftReduction`)는 A14 「증여재산(영농농지)」,
 * 그 밖은 A11 「증여재산」(「상증칙」 별지 제10호서식 부표1 작성방법 1, RO2612 B2-11).
 * 「영농농지 = §71 감면 농지」는 코드표 문언에서 읽은 것이다 — 국세청 작성 예시 대조는 확인 필요.
 */
export function buppyo1PropertyClassCode(item: EstateItem | undefined): "A11" | "A14" {
  // 감면 토글은 토지에만 노출된다 — 카테고리를 바꾼 뒤 남은 플래그는 엔진도 보지 않는다(RO2612 서식 대조)
  return item?.category === "real_estate_land" && item.isFarmlandGiftReduction ? "A14" : "A11";
}

/**
 * ⑤ 수량(면적) — 상장주식은 주식수, 부동산은 면적(㎡). 그 밖에는 공란(#101).
 *
 * · 부동산 면적은 증여 마법사에서도 입력된다(동·호 조회 자동채움 · 부담부증여 면적). 상속 부표2
 *   (`besshi-buppyo-2-data.ts`)는 이미 ⑤에 싣는데 증여 부표1만 버렸다.
 *   카테고리가 부동산일 때만 읽는다 — 카테고리를 바꿔도 `areaSqm`이 남을 수 있다.
 * · `quantityCount`는 읽지 않는다 — 입력 위젯(`EstateValuationMetaSection`)이 상속 모드 전용이라
 *   증여에는 입력 경로가 없다.
 * · §39 등 증여의제 이관 항목은 공란이 정답이다 — 「상증법」§39①은 「그 이익에 상당하는 **금액**」을
 *   증여재산가액으로 하고, 「상증칙」 별지 제10호서식 부표1 작성방법에 ⑤·⑥ 기재 지시가 없다.
 *   엔진 산출근거(1주당 이익 × 이익 귀속 주식수)를 여기에 주입하지 말 것.
 */
export function buppyo1QuantityOrArea(item: EstateItem | undefined): number | undefined {
  if (!item) return undefined;
  // 상장주식일 때만 — 카테고리를 바꿔도 `listedStockShares`가 남는다(RO2612 서식 대조)
  if (item.category === "listed_stock") return item.listedStockShares || undefined;
  if (item.category.startsWith("real_estate") && item.areaSqm) return item.areaSqm;
  return undefined;
}

/**
 * ⑥ 단가 — 상장주식만, 엔진이 실제로 쓴 1주당 종가평균(할증 전 · 상장주식 평가조서 ⑨) echo.
 * 입력칸 `listedStockAvgPrice`는 쓰지 않는다 — 일별 그룹 입력이 있으면 엔진은 그 평균을 쓰고,
 * 카테고리를 바꾼 뒤에도 값이 남는다. 시가·감정가로 평가한 행은 echo가 없어 공란이다.
 * 서식 작성방법에 ⑥ 정의 문언은 없다 — 할증 전 값은 사용자 결정(2026-12-08).
 */
export function buppyo1UnitPrice(
  item: EstateItem | undefined,
  vr: PropertyValuationResult,
): number | undefined {
  if (item?.category !== "listed_stock") return undefined;
  return vr.listedStockClosingAvg || undefined;
}

/**
 * ⑥ 단가 각주 대상 — ⑤ × ⑥ ≠ ⑦인 상장주식 행(§63③ 최대주주 할증·§63②3호 증자 신주 배당차액이 ⑦에 반영).
 */
export function buppyo1UnitPriceDiffers(
  item: EstateItem | undefined,
  vr: PropertyValuationResult,
): boolean {
  const qty = buppyo1QuantityOrArea(item);
  const unit = buppyo1UnitPrice(item, vr);
  return qty !== undefined && unit !== undefined && safeMultiply(qty, unit) !== vr.valuatedAmount;
}

/**
 * A24 ⑦(= `priorAggregatedValue`, §47② 합산 금액)이 증여 당시 가액보다 작은 §71 감면 농지 행의 표 밖 주석 — 화면·PDF 공용.
 * ⑦에 무엇을 적는지 말하는 작성방법은 없다. 계 ⑭·⑮와 본문 행 합을 맞추는 합산 금액을 적기로 했다(사용자 결정 2026-12-30).
 * @param giftDate 금번 증여일 — 조특법 §71 합산 배제 항 번호가 갈린다
 */
export function buppyo1PriorExclusionNotes(priorGifts: readonly PriorGift[], giftDate: string | undefined): string[] {
  const won = (n: number) => n.toLocaleString("ko-KR");
  return priorGifts.flatMap((pg) => {
    const value = priorAggregatedValue(pg);
    if (value >= pg.giftAmount) return [];
    return [
      `A24 ${pg.giftDate} 증여분의 ⑦은 가액 ${won(pg.giftAmount)}원에서 감면분 ${won(pg.giftAmount - value)}원을 뺀 ` +
        `합산 금액 ${won(value)}원입니다(${farmlandAggregationExclusionLawRef(giftDate ?? pg.giftDate)}).`,
    ];
  });
}

/**
 * 사전증여 행의 평가기준코드 — 증여 부표 1 ⑧ · 상속 부표 1 ⑧ · 부표 2 ⑯ 공용. 이력에서 불러온 행은 당초 증여 때의 코드,
 * 직접 입력·옛 저장분은 현금이면 06(「현금 등 가액」) 아니면 08. 가산 행을 따로 정한 작성방법은 없다(코드 01~08 표 하나 ·
 * 국세청 작성사례의 현금 가산 행 06). 직접 입력 행의 08은 평가방법을 알 수 없어 둔 값이다 — 확인 필요.
 */
export function priorGiftValuationMethodCode(pg: Pick<PriorGift, "propertyCategory" | "valuationMethodCode">): string {
  // 저장 코드가 먼저다 — 행의 재산 종류는 이력의 첫 재산(특례 재산 포함) 것이라 그 행의 재산과 다를 수 있다
  return pg.valuationMethodCode ?? (pg.propertyCategory === "cash" ? "06" : "08");
}

