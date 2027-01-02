/**
 * 1단계(단건) 취득 입력 → 첫 매수 건 (⑤ 전용 순수 함수)
 *
 * 부르는 곳: Step2 「일자별 다건」 첫 선택(매수 행 0건) · Step1 단일 → 분할 전환.
 * 매수 건이 생기면 1단계 취득원인·보조 칸은 쓰지 않으므로(`effectiveSingleAcquisitionCause`) 옮기지 않으면
 * 안내 없이 「매매」로 계산된다(ST-25). 행이 이미 있으면 부르지 않는다 — 덮어쓰지 않는다.
 *
 * 옮기지 않는 값
 *   · `transferredAssetValue` — 매수 건은 매도 주식수 × 증여 당시 평가액으로 계산한다
 *   · 증여자 환산·매매사례 입력 — 매수 건은 증여자 실지거래가액만 받는다
 *   · 「합계 직접 입력」의 1주당 단가 — 화면에 없는 옛 값이다. 비워 두어 ⑧이 입력을 요구하게 한다
 *   · 자본조정(증자·감자)이 있을 때의 주식수·1주당 금액 — 1단계는 증자·감자 «뒤» 주식수 기준이고 매수 건은 «매수 당시» 기준이다.
 *     그대로 옮기면 자본조정이 한 번 더(또는 덜) 걸리므로 비워 두어 ⑧이 입력을 요구하게 한다
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { TransferLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { createEmptyAcquisitionLot, type AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { normalizeStockSplitAcqFields } from "@/lib/stores/calc-wizard-stock-split-acq";
import { effectiveAcquisitionActualInputMode, effectiveTransferActualInputMode } from "./stock-transfer-input-mode";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";

/** 주식수·1주당 금액을 바꾸는 자본조정이 입력돼 있는가 — 의제배당 유형과 발생일이 빈 행은 계산에 쓰이지 않는다 */
export function hasShareChangingAdjustment(form: Pick<StockTransferFormData, "capitalAdjustments">): boolean {
  return (form.capitalAdjustments ?? []).some(
    (a) => !!a.eventDate && (a.type === "bonus_capital_reserve" || a.type === "reduction_proportional"),
  );
}

/** 1단계 1주당 양도가액 → 첫 매도 건 — 「합계 직접 입력」·교환이면 화면에 없는 옛 값이라 비운다 */
export function seedSalePriceFromSingle(form: StockTransferFormData): string {
  return form.transferPriceMode === "exchange" || effectiveTransferActualInputMode(form) === "total" ? "" : form.perShareTransferPrice;
}

export function seedAcquisitionLotFromSingle(form: StockTransferFormData): AcquisitionLotForm {
  const rebased = hasShareChangingAdjustment(form);
  const donorActual = (form.donorAcquisitionMethod || "actual") === "actual"; // 3중 패턴 default
  return {
    ...createEmptyAcquisitionLot(),
    acquisitionDate: form.acquisitionDate,
    shareCount: rebased ? "" : form.shareCount,
    perShareAcquisitionPrice:
      rebased || effectiveAcquisitionActualInputMode(form) === "total" ? "" : form.perShareAcquisitionPrice,
    acquisitionCause: form.acquisitionCause || "purchase", // 3중 패턴 default
    decedentAcquisitionDate: form.decedentAcquisitionDate || undefined,
    preMergerAcquisitionDate: form.preMergerAcquisitionDate || undefined,
    // §97의2① — 증여세 두 칸은 매수 건의 키 이름이 다르다
    donorAcquisitionDate: form.donorAcquisitionDate || undefined,
    donorRelation: form.donorRelation || undefined,
    donorDeceased: form.donorDeceased || undefined,
    donorAcquisitionPrice: donorActual && !rebased ? form.donorAcquisitionPrice || undefined : undefined,
    donorCapitalExpenditure: form.donorCapitalExpenditure || undefined,
    donorGiftTaxAmount: form.giftTaxAmount || undefined,
    donorGiftTaxableValue: form.giftTaxableValue || undefined,
    // §97의2④ 가업상속 7칸
    familyBusinessInheritance: form.familyBusinessInheritance === true,
    fbDecedentPerSharePrice: rebased ? "" : form.fbDecedentPerSharePrice ?? "",
    fbDecedentCapitalExpenditure: form.fbDecedentCapitalExpenditure ?? "",
    fbDeductionAmount: form.fbDeductionAmount ?? "",
    fbBusinessEstateValue: form.fbBusinessEstateValue ?? "",
    fbCorpTotalAssets: form.fbCorpTotalAssets ?? "",
    fbCorpNonBusinessAssets: form.fbCorpNonBusinessAssets ?? "",
    // 분할 취득(영 §163①5호) 7칸
    ...normalizeStockSplitAcqFields({ ...form }),
  };
}

/**
 * 분할 → 단일 — 첫 매수 건의 증여자·가업상속 값을 1단계 칸으로 되돌린다 (위 함수의 역방향).
 * 옮기지 않으면 매수 건에서 고친 값이 사라지고, 화면 밖에 남은 옛 단일 값이 다시 쓰인다.
 *
 * 매수 건의 총액(자본적지출)은 매수 주식 전체 금액이고 1단계는 «양도한 주식» 몫이다. 첫 매도 건이 일부만 팔았으면
 * 엔진이 매수 건을 안분하는 식(매도 주식수 ÷ 매수 주식수)으로 줄인다. 「양도한 해당 자산가액」도 엔진이 매수 건에 쓰는
 * 매도 주식수 × 증여 당시 1주당 평가액으로 채운다 — 옛 단일 값을 남기지 않는다.
 * 자본조정이 있으면 주식수 기준이 달라 환산할 수 없으므로 1주당 금액과 자산가액을 비운다.
 */
export function restoreSingleCauseFromLot(
  form: StockTransferFormData,
  lot: AcquisitionLotForm,
  sale: TransferLotForm | undefined,
): Partial<StockTransferFormData> {
  const rebased = hasShareChangingAdjustment(form);
  const donorPrice = rebased ? "" : lot.donorAcquisitionPrice ?? "";
  const lotShares = parseIntOrUndef(lot.shareCount) ?? 0;
  const soldShares = parseIntOrUndef(sale?.shareCount ?? "") ?? lotShares;
  const giftValuePerShare = parseIntOrUndef(lot.perShareAcquisitionPrice) ?? 0;
  const soldPart = (total: string | undefined): string => {
    const v = parseIntOrUndef(total ?? "");
    if (v === undefined || rebased || soldShares <= 0 || soldShares >= lotShares) return total ?? "";
    return String((BigInt(v) * BigInt(soldShares)) / BigInt(lotShares));
  };
  const donorActual = (form.donorAcquisitionMethod || "actual") === "actual"; // 3중 패턴 default
  return {
    perShareAcquisitionPrice: rebased ? "" : lot.perShareAcquisitionPrice,
    acquisitionActualInputMode: "per_share", // 첫 매수 건의 1주당 단가를 쓴다
    transferredAssetValue:
      !rebased && lot.donorGiftTaxAmount && soldShares * giftValuePerShare > 0 ? String(soldShares * giftValuePerShare) : "",
    donorAcquisitionDate: lot.donorAcquisitionDate ?? "",
    donorRelation: lot.donorRelation ?? "",
    donorDeceased: lot.donorDeceased === true,
    donorCapitalExpenditure: soldPart(lot.donorCapitalExpenditure),
    giftTaxAmount: lot.donorGiftTaxAmount ?? "",
    giftTaxableValue: lot.donorGiftTaxableValue ?? "",
    // 매수 건 단가는 실지거래가액이다. 비어 있고 1단계가 환산·매매사례였으면 그 방식의 입력은 그대로 둔다
    ...(lot.donorAcquisitionPrice
      ? { donorAcquisitionMethod: "actual" as const, donorAcquisitionPrice: donorPrice }
      : donorActual
        ? { donorAcquisitionPrice: "" }
        : {}),
    familyBusinessInheritance: lot.familyBusinessInheritance === true,
    fbDecedentPerSharePrice: rebased ? "" : lot.fbDecedentPerSharePrice ?? "",
    fbDecedentCapitalExpenditure: soldPart(lot.fbDecedentCapitalExpenditure),
    fbDeductionAmount: lot.fbDeductionAmount ?? "",
    fbBusinessEstateValue: lot.fbBusinessEstateValue ?? "",
    fbCorpTotalAssets: lot.fbCorpTotalAssets ?? "",
    fbCorpNonBusinessAssets: lot.fbCorpNonBusinessAssets ?? "",
  };
}
