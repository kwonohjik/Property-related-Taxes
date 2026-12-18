/**
 * 비상장주식 PDF 자동 입력 — 첫 화면 입력(D-19)과 질문 답(D-3·D-18). 「모름」은 없다(D-11) — 답이 없으면 종목을 만들지 않는다.
 * 답은 질문 id(`PendingItem.id`)로 붙인다. 공용 타입(화면·서버).
 */
import type { CorpTaxReservedTreatment } from "@/lib/tax-engine/property-valuation/corp-tax-reserved";
import type { BookFloorJustification } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import type { StockPremiumExclusionReason, UnlistedNetAssetOnlyReason } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { Section53_8_2Input } from "@/lib/tax-engine/types/stock-premium-exclusion.types";
import type { FyAmountField } from "./mapping-dictionary";
import type { DraftCapitalChange } from "./map-net-asset";

/** J-22 「값을 고침」 — 종류는 고치지 않는다(계획 V-3) */
export type CapitalChangeOverride = Partial<Pick<DraftCapitalChange, "changeDate" | "sharesIssued" | "pricePerShare">>;

/** 첫 화면(업로드와 함께) — 문서에 없는 법인·주주 사실(D-19) */
export type UnlistedAiBasics = {
  purpose: "inheritance" | "gift";
  /** YYYY-MM-DD */
  evaluationDate: string;
  ownedShares: number;
  isMaxShareholder: boolean;
  /** 평가기준일 2000.1.1.~2019.12.31. + 최대주주일 때만(`isOver50InputRequired`) */
  isMaxShareholderOver50?: boolean;
  premiumExclusionReason: StockPremiumExclusionReason;
  section53_8_2?: Section53_8_2Input;
  companySize: "small" | "medium" | "large";
};

/** 답으로 더하는 평가차액 행(J-11 예금 미수이자 · J-16 재평가·미계상 계정) */
export type ExtraDeltaRow = { category: "asset" | "liability"; accountName: string; evaluationAmount: number; bookAmount: number };

export type UnlistedAiAnswer =
  | { code: "J-1"; treatment: CorpTaxReservedTreatment }
  | { code: "J-2"; statutoryBookAmount: number; justification: BookFloorJustification }
  /** 지분 10% 이하 — 고른 방법의 평가액(시가 · 이동평균법 취득가액 · 보충적) */
  | { code: "J-3"; method: "market" | "acquisition" | "supplementary"; amount: number }
  | { code: "J-3b"; crossHolding: true }
  | { code: "J-3b"; crossHolding: false; perShare: number }
  /** 제15호 행 — 차감 칸 또는 「차감 대상 아님」. 인쇄 오기 행(금액 null)은 amount 필수 */
  | { code: "J-4"; target: FyAmountField | "none"; amount?: number }
  /** 충당금 행마다 평가기준일 현재 비용 확정분인가(키 = `PendingItem.rows[].key`) */
  | { code: "J-5"; confirmed: Record<string, boolean> }
  | { code: "J-6"; amount: number }
  /** 평가기간 내 시가가 있는 자산(빈 목록 = 없음) */
  | { code: "J-7"; rows: { rowId: string; marketValue: number }[] }
  | { code: "J-8"; securedAmount: number }
  /** ⑳ = 시인부족액 − §32① 추인액 · ⑥㉑ 외화환산손익 미반영분 (빈 목록 = 없음) */
  | { code: "J-9"; years: { fiscalYearEnd: string; shortage: number; reversal: number; forexGain: number; forexLoss: number }[] }
  /** 경정·수정신고 후 세액(빈 목록 = 없음) — ⑧·⑨를 바꾼다 */
  | { code: "J-10"; years: { fiscalYearEnd: string; corporateTax: number; additionalTaxes: number }[] }
  | { code: "J-11"; prepaidConfirmed: number; rows: ExtraDeltaRow[] }
  /** 인쇄 오기·검산 불일치 — 값 하나 · 여러 값(키 = 문서 경로) · 재무상태표 금액 채택 여부 */
  | { code: "J-12"; value: number }
  | { code: "J-12"; overrides: Record<string, number> }
  | { code: "J-12"; useBalanceSheet: boolean }
  | { code: "J-13"; section25: boolean }
  | { code: "J-14"; amount: number }
  | { code: "J-15"; years: { fiscalYearEnd: string; amount: number }[] }
  | { code: "J-16"; rows: ExtraDeltaRow[] }
  | { code: "J-17"; amount: number }
  | { code: "J-18"; corporateTax: number; farmSurtax: number; localIncomeTax: number }
  | { code: "J-19"; amount: number }
  | { code: "J-20"; amount: number }
  | { code: "J-21"; amount: number }
  /** 문서 행 그대로(doc) · 행마다 고친 칸을 덮음(fix — 키 = `capitalRows` 번호) · 변동 없음(none) */
  | { code: "J-22"; mode: "doc" | "none" }
  | { code: "J-22"; mode: "fix"; overrides: Record<number, CapitalChangeOverride> }
  | { code: "J-23"; amount: number }
  | { code: "J-24"; applies: false }
  | { code: "J-24"; applies: true; personalAmounts: (number | null)[] }
  | { code: "F-4"; isRealEstateHeavy: boolean }
  | { code: "F-6"; reason: UnlistedNetAssetOnlyReason | "none" }
  | { code: "F-7"; date: string }
  | { code: "F-8"; amount: number }
  | { code: "missing_amount"; amount: number };

export type UnlistedAiAnswers = Partial<Record<string, UnlistedAiAnswer>>;
