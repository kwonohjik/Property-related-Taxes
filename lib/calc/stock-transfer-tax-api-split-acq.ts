/**
 * 주식 양도세 ④⑬ — 분할로 취득한 주식의 1주당 취득원가(소득세법 시행령 §163①5호) body 조립
 *
 * 노출 범위는 `isSplitAcqOn`/`isSplitAcqLotOn` 하나다(④·⑤·⑧ 공유). 술어를 통과하고 토글이 ON일 때만 키를 싣는다 —
 * 카드가 숨은 뒤(또는 환산·매매사례로 되돌린 뒤) 남은 값(stale)은 보내지 않는다.
 *
 * `perShareAcquisitionPrice`는 입력 6필드에서 산출한 **파생 표시값**을 싣는다 — Zod·단건 refine이 1주당 단가를 요구하고
 * ⑧의 lot 단가 검사가 읽기 때문이다. 엔진은 이 값을 믿지 않고 항상 `splitAcquisition` 6필드에서 다시 산출해 대체한다
 * (산출 불가 입력은 0 — ⑧·⑫가 `splitAcquisition` 값 오류로 먼저 막는다).
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import { isSplitAcqLotOn, isSplitAcqOn, splitAcqInputFromFields, splitAcqPerShareFromFields } from "./stock-split-acquisition-form";

/** 단건 — ④ body 조립 후반(취득가액 분기가 모두 실린 뒤)에 한 줄 호출 */
export function appendSplitAcquisitionBody(body: Record<string, unknown>, form: StockTransferFormData): void {
  if (!isSplitAcqOn(form)) return;
  body.splitAcquisition = splitAcqInputFromFields(form);
  // 분할 취득은 1주당 산출이 정본 — 합계 입력 방식·합계 값은 보내지 않는다(엔진도 무시한다)
  body.acquisitionActualInputMode = "per_share";
  delete body.acquisitionTotalPrice;
  body.perShareAcquisitionPrice = splitAcqPerShareFromFields(form) ?? 0;
}

/** lot — `mapAcquisitionLotToBody`에서 한 줄 호출 */
export function appendSplitAcquisitionLotBody(
  o: Record<string, unknown>,
  form: StockTransferFormData,
  lot: AcquisitionLotForm,
): void {
  if (!isSplitAcqLotOn(form, lot)) return;
  o.splitAcquisition = splitAcqInputFromFields(lot);
  o.perShareAcquisitionPrice = splitAcqPerShareFromFields(lot) ?? 0;
}
