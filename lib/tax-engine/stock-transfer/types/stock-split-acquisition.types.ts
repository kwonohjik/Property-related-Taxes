/**
 * 주식 양도세 — 분할로 취득한 주식의 1주당 취득원가 (소득세법 시행령 §163①5호 · 집행기준 97-163-9) 타입
 *
 * 계산·판정: `../stock-split-acquisition.ts`. 합병(§163①4호)·물적분할은 대상이 아니다(계획서 Q-2).
 * 엔진은 분할의 적격 여부·의제배당을 계산하지 않는다 — 의제배당액·금전 등은 사용자 입력이다(Q-5).
 */

/** 입력 6필드 — 금액은 원, 주식수는 주. 필수 4종은 빈칸이면 막는다(자동 0 금지) */
export interface SplitAcquisitionInput {
  /** 분할 전 보유하던 분할법인 주식의 취득 소요 총금액 (원) */
  preSplitTotalCost: number;
  /** 분할 전 보유 주식수 (주) */
  preSplitShares: number;
  /** 분할로 감소한(소각 등) 주식수 (주). 소멸분할이면 분할 전 보유 주식수와 같다 */
  reducedShares: number;
  /** 분할로 교부받은 주식수 (주) */
  deliveredShares: number;
  /** 분할 시 과세된 의제배당액(법인세법 §16①6호 금액) — 가산. 미입력 = 0 */
  deemedDividendAmount?: number;
  /** 분할대가 중 금전이나 그 밖의 재산가액의 합계액 — 차감. 미입력 = 0 */
  cashReceived?: number;
}

/** 산출 결과 — 단건 echo는 이 모양 그대로, lot echo는 `lotId`·`lotIndex`를 더한다 */
export interface SplitAcquisitionResult {
  /** 감소분 취득비용 = floor(분할 전 취득비용 × 감소 주식수 ÷ 분할 전 보유 주식수) */
  reducedPartCost: number;
  /** 총금액 = 감소분 취득비용 + 의제배당액 − 금전 등 */
  totalCost: number;
  /** 1주당 취득원가 = floor(총금액 ÷ 교부받은 주식수) */
  perShareCost: number;
  /** 끝수가 남았는가(감소분 취득비용 또는 1주당 나눗셈) — 끝수 처리의 법령 근거는 확인 필요 */
  hasRemainder: boolean;
  appliedRules: string[];
}

export interface SplitAcquisitionDetail extends SplitAcquisitionResult {
  input: Required<SplitAcquisitionInput>;
  /** lot echo에서만 — 매수 lot id */
  lotId?: string;
  /** lot echo에서만 — 입력 `acquisitionLots` 배열의 0-기준 순번(화면 「매수 #n」 = lotIndex + 1) */
  lotIndex?: number;
}

export type SplitAcquisitionIssueCode =
  | "pre_split_total_cost"
  | "pre_split_shares"
  | "reduced_shares"
  | "delivered_shares"
  | "deemed_dividend_amount"
  | "cash_received"
  | "reduced_over_pre_split"
  | "negative_total_cost";

export interface SplitAcquisitionIssue {
  code: SplitAcquisitionIssueCode;
  /** 고칠 입력 칸 — `splitAcquisition.<field>` (⑫ issue path · ⑧ 필드의 단건 형태) */
  field: keyof SplitAcquisitionInput;
  message: string;
}
