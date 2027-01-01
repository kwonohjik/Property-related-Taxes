/**
 * 주식 양도 — 분할로 취득한 주식의 1주당 취득원가(소득세법 시행령 §163①5호 · 집행기준 97-163-9) **폼 술어·헬퍼** (④·⑤·⑧ 공유 단일 소스)
 *
 * 노출(⑤)·전송(④)·검증(⑧)이 **같은 술어**를 쓴다 — 한 곳이라도 다른 조건이면 「화면은 ON인데 body는 미전송」 또는
 * 「안 보이는 값이 ⑧을 막는」 어긋남이 생긴다(3중 패턴). 값 판정은 엔진 leaf `splitAcquisitionInputIssue` 하나다.
 *
 * 술어 통과 조건
 *   · 단건 — 국내 시장 ∧ 단건 취득원인 합병·분할 ∧ 취득가액 실가 ∧ 단건 취득(분할·다건 lot 아님)
 *   · lot  — 국내 시장 ∧ 분할·다건 lot 모드 ∧ 그 lot의 취득원인 합병·분할 ∧ 취득가액 실가
 * 통과하지 못하면 폼에 남은 값은 inert다(④ 미전송 · ⑧ 미검증).
 *
 * 순수 함수 — 스토어·DOM·네트워크 없음.
 */

import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";
import type { AcquisitionLotForm } from "@/lib/stores/calc-wizard-stock-types";
import type { StockSplitAcqFields } from "@/lib/stores/calc-wizard-stock-split-acq";
import type { SplitAcquisitionInput, SplitAcquisitionIssue } from "@/lib/tax-engine/stock-transfer/types/stock-split-acquisition.types";
import { splitAcquisitionInputIssue, trySplitAcquisitionPerShare } from "@/lib/tax-engine/stock-transfer/stock-split-acquisition";
import { effectiveSingleAcquisitionCause } from "./stock-acquisition-cause";
import { isStockFbDomesticMarket } from "./stock-family-business";
import { isLotsModeForm } from "./stock-transfer-section94-4-form";
import { parseIntOrUndef } from "./stock-transfer-tax-api-parse";

type SplitAcqForm = StockTransferFormData;
type SplitAcqFieldSlice = Partial<StockSplitAcqFields>;

// ── 단건 술어 ──

/** 카드를 보이는 조건 — 국내 시장 ∧ 단건 취득원인이 합병·분할(분할·일자별 다건은 lot 원인이 정본이라 「매매」로 파생 → 안 보임) */
export function isSplitAcqCardVisible(form: SplitAcqForm): boolean {
  return isStockFbDomesticMarket(form.marketType) && effectiveSingleAcquisitionCause(form) === "merger_split";
}

/** ④·⑤·⑧ 공유 술어 — 이 폼에서 분할 취득 입력을 받고 보내고 검증하는가 */
export function allowsSplitAcquisition(form: SplitAcqForm): boolean {
  return (
    isSplitAcqCardVisible(form) &&
    (form.acquisitionMode || "actual") === "actual" && // 3중 패턴 default
    !isLotsModeForm(form)
  );
}

/** 술어 통과 + 토글 ON — 「분할 취득 입력이 실제로 쓰이는 상태」 */
export function isSplitAcqOn(form: SplitAcqForm): boolean {
  return form.splitAcqOn === true && allowsSplitAcquisition(form);
}

// ── lot 술어 ──

/** lot 카드에 칸이 보이는 조건 — 국내 시장 ∧ 분할·다건 lot 모드 ∧ 이 lot의 취득원인이 합병·분할 */
export function isSplitAcqLotCardVisible(form: SplitAcqForm, lot: AcquisitionLotForm): boolean {
  return isStockFbDomesticMarket(form.marketType) && isLotsModeForm(form) && lot.acquisitionCause === "merger_split";
}

/** ④·⑤·⑧ 공유 술어 — 이 lot에서 분할 취득 입력을 받고 보내고 검증하는가 */
export function allowsSplitAcqLot(form: SplitAcqForm, lot: AcquisitionLotForm): boolean {
  return isSplitAcqLotCardVisible(form, lot) && (form.acquisitionMode || "actual") === "actual"; // 3중 패턴 default
}

/** 술어 통과 + 토글 ON */
export function isSplitAcqLotOn(form: SplitAcqForm, lot: AcquisitionLotForm): boolean {
  return lot.splitAcqOn === true && allowsSplitAcqLot(form, lot);
}

/** 쓰이는 분할 취득 lot이 하나라도 있는가 */
export function hasSplitAcqLotOn(form: SplitAcqForm): boolean {
  return (form.acquisitionLots ?? []).some((l) => isSplitAcqLotOn(form, l));
}

// ── 폼 문자열 → 엔진 입력 ──

/**
 * 폼 6필드 → 엔진 입력(부분). 필수 4종은 빈칸이면 키를 싣지 않는다(자동 0 금지 — `splitAcquisitionInputIssue`가 막는다).
 * 의제배당·금전 등은 빈칸이면 키를 싣지 않는다 = 「해당 없음」(0)으로 엔진이 읽는다.
 */
export function splitAcqInputFromFields(f: SplitAcqFieldSlice): Partial<SplitAcquisitionInput> {
  const out: Partial<SplitAcquisitionInput> = {};
  const set = <K extends keyof SplitAcquisitionInput>(key: K, v: string | undefined) => {
    const n = parseIntOrUndef(v ?? "");
    if (n !== undefined) out[key] = n as SplitAcquisitionInput[K];
  };
  set("preSplitTotalCost", f.splitAcqPreSplitTotalCost);
  set("preSplitShares", f.splitAcqPreSplitShares);
  set("reducedShares", f.splitAcqReducedShares);
  set("deliveredShares", f.splitAcqDeliveredShares);
  set("deemedDividendAmount", f.splitAcqDeemedDividendAmount);
  set("cashReceived", f.splitAcqCashReceived);
  return out;
}

/** 폼 입력으로 1주당 취득원가를 산출할 수 있으면 값, 아니면 undefined — ④가 body의 `perShareAcquisitionPrice`로, ⑥ 미리보기가 쓴다 */
export function splitAcqPerShareFromFields(f: SplitAcqFieldSlice): number | undefined {
  return trySplitAcquisitionPerShare(splitAcqInputFromFields(f));
}

/** 엔진 leaf 판정을 폼 필드명으로 옮긴다 — ⑧ 오류 필드 */
export const SPLIT_ACQ_FORM_FIELD: Record<keyof SplitAcquisitionInput, keyof StockSplitAcqFields> = {
  preSplitTotalCost: "splitAcqPreSplitTotalCost",
  preSplitShares: "splitAcqPreSplitShares",
  reducedShares: "splitAcqReducedShares",
  deliveredShares: "splitAcqDeliveredShares",
  deemedDividendAmount: "splitAcqDeemedDividendAmount",
  cashReceived: "splitAcqCashReceived",
};

/** 폼 6필드 판정 — 정상이면 null(엔진·⑫와 같은 `splitAcquisitionInputIssue`) */
export function splitAcqFieldsIssue(f: SplitAcqFieldSlice): SplitAcquisitionIssue | null {
  return splitAcquisitionInputIssue(splitAcqInputFromFields(f));
}
