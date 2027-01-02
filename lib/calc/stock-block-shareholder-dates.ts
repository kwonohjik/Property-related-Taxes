/**
 * 과점주주(다목) 입력의 날짜가 서로 맞는가 — ⑧(검증)·⑤(화면 안내) 공용
 *
 * 매도 건과 「합산기간 최초 양도일」은 ⑫와 같은 leaf(`judgeBlockShareholderSaleDates`)로 본다.
 * 「누적 양도가 50% 이상이 된 날」은 body에 `transferDate`로만 실려 여기서만 본다.
 */
import { toOptionalDate } from "@/lib/api/date-coerce";
import { judgeBlockShareholderSaleDates } from "@/lib/tax-engine/stock-transfer/block-shareholder-gate";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-form";
import { asksBlockShareholderCrossingDate } from "./stock-effective-transfer-date";
import { effectiveTransferDate, type EffectiveTransferDateFields } from "./stock-effective-transfer-date";
import { isBlockShareholderCrossingDateMissing } from "./stock-effective-transfer-date";
import { isBlockShareholderInputShown, type OtherAssetScopeForm } from "./stock-other-asset-scope";

/** 처음 걸리는 모순 하나와 고칠 칸. 다목 칸이 없거나 도달일이 비었으면 보지 않는다 */
export function blockShareholderDateConflict(
  form: OtherAssetScopeForm & EffectiveTransferDateFields & Pick<StockTransferFormData, "aggregationFirstTransferDate">,
): { field: string; message: string } | undefined {
  if (!isBlockShareholderInputShown(form) || isBlockShareholderCrossingDateMissing(form)) return undefined;
  const split = form.lotsMode === "split";
  const transferDate = toOptionalDate(effectiveTransferDate(form));
  if (!transferDate) return undefined;

  const conflict = judgeBlockShareholderSaleDates({
    saleDates: split ? (form.transferLots ?? []).map((l) => toOptionalDate(l.transferDate)) : [transferDate],
    firstTransferDate: toOptionalDate(form.aggregationFirstTransferDate),
    transferDate,
  });
  if (conflict) {
    return {
      field: conflict.code === "outside_window" ? `transferLots[${conflict.saleIndex}].transferDate` : "aggregationFirstTransferDate",
      message: conflict.message,
    };
  }

  const crossing = asksBlockShareholderCrossingDate(form) ? (form.blockShareholderCrossingDate ?? "") : "";
  if (crossing && form.aggregationFirstTransferDate && crossing < form.aggregationFirstTransferDate) {
    return {
      field: "blockShareholderCrossingDate",
      message:
        `「누적 양도가 50% 이상이 된 날」이 「합산기간 최초 양도일」(${form.aggregationFirstTransferDate})보다 앞설 수 없습니다 — ` +
        "두 날짜를 확인하세요 (소득세법 시행령 §158②·§162①10호)",
    };
  }
  return undefined;
}

/**
 * 본인이 판 주식만으로 이미 50% 이상이 된 날 — 적은 도달일이 그보다 늦을 때만.
 * 과점주주에게 판 주식은 누적에서 빠지므로 틀렸다고 단정하지 않고 확인만 안내한다.
 */
export function ownHalfSoldBeforeCrossing(
  form: OtherAssetScopeForm & EffectiveTransferDateFields & Pick<StockTransferFormData, "totalIssuedShares">,
): string | undefined {
  if (!asksBlockShareholderCrossingDate(form) || !form.blockShareholderCrossingDate) return undefined;
  const num = (v: string | undefined) => Number((v ?? "").replace(/,/g, "")) || 0;
  const issued = num(form.totalIssuedShares);
  if (issued <= 0) return undefined;
  let sold = 0;
  const sales = (form.transferLots ?? []).filter((l) => l.transferDate);
  for (const lot of [...sales].sort((a, b) => a.transferDate.localeCompare(b.transferDate))) {
    sold += num(lot.shareCount);
    if (sold * 2 >= issued) return lot.transferDate < form.blockShareholderCrossingDate ? lot.transferDate : undefined;
  }
  return undefined;
}
