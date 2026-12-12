/**
 * ⑧ 주식 양도 — 분할로 취득한 주식의 1주당 취득원가(소득세법 시행령 §163①5호 · 집행기준 97-163-9) 입력 검증
 *
 * 값 판정은 엔진 leaf `splitAcquisitionInputIssue` **하나**다(엔진 throw · ⑫ refine · 이 ⑧이 같은 함수) —
 * 「UI 통과 ↔ 서버 차단」 모순이 구조적으로 생기지 않는다. 필수 4종 빈칸은 자동 0이 아니라 차단이다.
 * 술어(`isSplitAcqOn`/`isSplitAcqLotOn`)를 통과하지 못한 폼·lot은 검증하지 않는다 — 잔존값 inert.
 */
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { StockValidationError } from "./stock-transfer-tax-validate";
import {
  SPLIT_ACQ_FORM_FIELD,
  isSplitAcqLotOn,
  isSplitAcqOn,
  splitAcqFieldsIssue,
  splitAcqPerShareFromFields,
} from "./stock-split-acquisition-form";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";
import { splitLotSharesExceedDelivered, splitLotSharesExceedMessage } from "@/lib/tax-engine/stock-transfer/stock-split-acquisition";

export function validateSplitAcquisition(form: StockTransferFormData): StockValidationError[] {
  if (!isSplitAcqOn(form)) return [];
  const issue = splitAcqFieldsIssue(form);
  if (!issue) return [];
  return [{ field: SPLIT_ACQ_FORM_FIELD[issue.field], message: `분할 취득 주식 취득원가 — ${issue.message}`, severity: "error" }];
}

/** 취득 lot 축 — 분할(Step1)·일자별 다건(Step2) 두 화면이 같은 함수를 부른다 */
export function validateSplitAcquisitionLots(form: StockTransferFormData): StockValidationError[] {
  const errors: StockValidationError[] = [];
  (form.acquisitionLots ?? []).forEach((lot, i) => {
    if (!isSplitAcqLotOn(form, lot)) return;
    const label = `매수 lot #${i + 1} (분할 취득)`;
    const issue = splitAcqFieldsIssue(lot);
    if (issue) {
      errors.push({ field: `acquisitionLots[${i}].${SPLIT_ACQ_FORM_FIELD[issue.field]}`, message: `${label}: ${issue.message}`, severity: "error" });
      return;
    }
    // lot 주식수 ≤ 교부주식수(일부 양도 후 잔량 lot 허용) — 엔진·⑫와 같은 leaf 판정. lot 주식수 미입력은 일반 lot 검증이 막는다
    const delivered = parseIntOrUndef(lot.splitAcqDeliveredShares ?? "");
    const lotShares = parseIntOrUndef(lot.shareCount);
    if (delivered !== undefined && lotShares !== undefined && splitLotSharesExceedDelivered(lotShares, delivered)) {
      errors.push({
        field: `acquisitionLots[${i}].splitAcqDeliveredShares`,
        message: `${label}: ${splitLotSharesExceedMessage(lotShares, delivered)}`,
        severity: "error",
      });
    }
    // lot 단가는 0보다 커야 한다(C-22 — Zod `positive()`와 같은 조건) — 일반 lot은 폼 단가 칸을 보지만 이 lot은 산출값을 본다
    if ((splitAcqPerShareFromFields(lot) ?? 0) <= 0) {
      errors.push({
        field: `acquisitionLots[${i}].splitAcqPreSplitTotalCost`,
        message: `${label}: 산출한 1주당 취득원가가 0원이라 lot 단가를 만들 수 없습니다 (C-22)`,
        severity: "error",
      });
    }
  });
  return errors;
}
