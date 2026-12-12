/**
 * 주식 양도세 — 분할로 취득한 주식의 1주당 취득원가 입력 슬라이스 (①②③) · 소득세법 시행령 §163①5호 · 집행기준 97-163-9
 *
 * 계획서: docs/00-pm/stock-acq-cost-97-163.plan.md §2-5
 * - ① `StockTransferFormData`(단건)가 이 슬라이스를 extends 하고, `AcquisitionLotForm`(lot)이 `Partial`로 같은 이름을 받는다 — 정의는 여기가 단일 소스다.
 * - ② `STOCK_SPLIT_ACQ_DEFAULTS`를 `createInitialStockFormData`·`createEmptyAcquisitionLot`이 spread 한다.
 * - ③ `normalizeStockSplitAcqFields`를 `normalizeStockFormData`·`normalizeAcquisitionLots`가 spread 한다(구 sessionStorage·이력 호환).
 *
 * 3중 패턴 — 토글 기본값은 `false`다(initial = normalize = ④ 미전송 = ⑧ 미검증 = UI). 문자열 칸의 빈칸은 「미입력」이다:
 *   필수 4종(취득비용·보유·감소·교부주식수)은 ⑧이 차단하고(자동 0 금지), 의제배당·금전 등 두 칸만 빈칸 = 0(「해당 없음」이 명확).
 * 노출·전송·검증 술어 = `lib/calc/stock-split-acquisition-form.ts` (④⑤⑧ 공유).
 */

export interface StockSplitAcqFields {
  /** 분할로 취득한 주식의 취득가액을 입력 6필드로 계산 — 취득원인 합병·분할 ∧ 실가 모드에서만 유효, 그 밖은 inert */
  splitAcqOn: boolean;
  /** 분할 전 보유하던 분할법인 주식의 취득 소요 총금액 (원) */
  splitAcqPreSplitTotalCost: string;
  /** 분할 전 보유 주식수 (주) */
  splitAcqPreSplitShares: string;
  /** 분할로 감소한 주식수 (주) — 소멸분할이면 분할 전 보유 주식수와 같다 */
  splitAcqReducedShares: string;
  /** 분할로 교부받은 주식수 (주) — lot 축은 lot 주식수와 같아야 한다 */
  splitAcqDeliveredShares: string;
  /** 분할 시 과세된 의제배당액 (원, 가산) — 빈칸 = 0 */
  splitAcqDeemedDividendAmount: string;
  /** 분할대가 중 금전이나 그 밖의 재산가액의 합계액 (원, 차감) — 빈칸 = 0 */
  splitAcqCashReceived: string;
}

export const STOCK_SPLIT_ACQ_DEFAULTS: StockSplitAcqFields = {
  splitAcqOn: false,
  splitAcqPreSplitTotalCost: "",
  splitAcqPreSplitShares: "",
  splitAcqReducedShares: "",
  splitAcqDeliveredShares: "",
  splitAcqDeemedDividendAmount: "",
  splitAcqCashReceived: "",
};

// 숫자(·콤마)만 — 변조·손상된 저장값은 빈칸으로 돌려 ⑤ 렌더·⑧이 던지지 않게 한다
const numStr = (v: unknown): string => (typeof v === "string" && /^[\d,]*$/.test(v) ? v : "");

/** sessionStorage·이력에서 누락·오염된 값을 기본값으로 채운다(③) — 단건·lot 공용 */
export function normalizeStockSplitAcqFields(d: Record<string, unknown>): StockSplitAcqFields {
  return {
    splitAcqOn: d.splitAcqOn === true,
    splitAcqPreSplitTotalCost: numStr(d.splitAcqPreSplitTotalCost),
    splitAcqPreSplitShares: numStr(d.splitAcqPreSplitShares),
    splitAcqReducedShares: numStr(d.splitAcqReducedShares),
    splitAcqDeliveredShares: numStr(d.splitAcqDeliveredShares),
    splitAcqDeemedDividendAmount: numStr(d.splitAcqDeemedDividendAmount),
    splitAcqCashReceived: numStr(d.splitAcqCashReceived),
  };
}
