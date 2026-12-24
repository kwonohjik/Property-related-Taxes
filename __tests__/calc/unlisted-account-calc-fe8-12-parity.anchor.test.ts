/**
 * 평가차액 행 계정과목별 계산 — ⑧(validateUnlistedStockV2) · 도구 빌더 · ⑫(unlistedStockValuationV2Schema) 같은 판정·같은 문구,
 * ⑫가 `calc`를 지우지 않는지, 엔진까지 닿아 순자산가액이 바뀌는지.
 */
import { describe, expect, it } from "vitest";
import { toDate } from "@/lib/api/date-coerce";
import { ACCOUNT_CALC_PV_CONFLICT_MESSAGE, ACCOUNT_CALC_SIDE_MESSAGE } from "@/lib/calc/account-calc-validate";
import { BOOK_FLOOR_JUSTIFICATION_MISSING_MESSAGE } from "@/lib/calc/book-floor-validate";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import type { AccountCalc } from "@/lib/tax-engine/property-valuation/account-valuation";
import { BOOK_FLOOR_AMOUNT_MISSING_MESSAGE, type EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { evaluateUnlistedStockV2 } from "@/lib/tax-engine/property-valuation/unlisted-orchestrator";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";

const DATE = "2024-01-20";
const fy = (y: number) => ({
  fiscalYearLabel: String(y),
  fiscalYearEndDate: toDate(`${y}-12-31`, "fiscalYearEndDate"),
  taxableIncome: 0,
});
const makeV2 = (rows: EvaluationDeltaRow[]): UnlistedStockValuationInput => ({
  corpName: "A법인",
  businessStartDate: toDate("1990-01-01", "businessStartDate"),
  evaluationDate: toDate(DATE, "evaluationDate"),
  faceValuePerShare: 5_000,
  totalShares: 100_000,
  ownedShares: 10_000,
  isRealEstateHeavy: false,
  fiscalYears: [fy(2023), fy(2022), fy(2021)],
  capitalChanges: [],
  netAssetValueRaw: {
    bsTotalAssets: 1_000_000_000, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
    prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 200_000_000, corporateTaxPayable: 0, farmingSurtax: 0,
    localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
    allowanceExcluded: 0, deferredTaxAdjustment: 0, evaluationDeltaRows: rows,
  },
  isContinuousLossLastThreeYears: false,
  capitalizationRate: 0.1,
  isMaxShareholder: false,
  companySize: "small",
});
const item = (v2: UnlistedStockValuationInput) =>
  ({ id: "u", category: "unlisted_stock", name: "A법인 주식", unlistedValuationMode: "formal", unlistedStockValuationV2: v2 }) as unknown as EstateItem;
const row = (calc: AccountCalc, over: Partial<EvaluationDeltaRow> = {}): EvaluationDeltaRow => ({
  rowId: "r1", category: "asset", accountName: "계정", evaluationAmount: 0, bookAmount: 9_900_000, assetValuationBasis: "unset", calc, ...over,
});
const LAND: AccountCalc = { kind: "land", unitPrice: 1_000_000, area: 100 };

const GRID: Array<[string, EvaluationDeltaRow, string | null]> = [
  ["채권 — 평가 방법 미선택(unset)이어도 통과", row({ kind: "receivable", principal: 10_000_000 }), null],
  ["예금 미완성", row({ kind: "deposit" }), "예입총액을 입력하세요."],
  ["토지 미완성 — 하한 문구가 겹치지 않는다", row({ kind: "land", area: 100 }), "개별공시지가를 입력하세요."],
  ["토지 — 장부가액 미입력", row(LAND), BOOK_FLOOR_AMOUNT_MISSING_MESSAGE],
  ["토지 — 계산값 < 장부가액 · 사유 미선택", row(LAND, { bookFloor: { statutoryBookAmount: 100_000_001 } }), BOOK_FLOOR_JUSTIFICATION_MISSING_MESSAGE],
  ["토지 — 계산값 ≥ 장부가액이면 사유를 묻지 않는다(입력 평가액 0과 비교하지 않는다)", row(LAND, { bookFloor: { statutoryBookAmount: 100_000_000 } }), null],
  ["장기채권 회수기간 5년 이내", row({ kind: "receivable_pv", schedule: [{ recoverDate: "2028-01-20", amount: 1 }] }), "회수기간이 5년을 넘지 않으면 현재가치로 할인하지 않습니다 — 「매출채권·대여금 등」으로 바꾸거나, 회사정리 등으로 내용이 변경된 채권이면 그 항목을 켜세요."],
  ["장기채권 5년 간주", row({ kind: "receivable_pv", termUndetermined: true, principal: 1_000_000 }), null],
  ["장기채권 내용 변경 — 5년 이내여도 통과", row({ kind: "receivable_pv", contentChanged: true, schedule: [{ recoverDate: "2028-01-20", amount: 1 }] }), null],
  ["건물 — 장부가액 미입력", row({ kind: "building", standardValue: 1 }), BOOK_FLOOR_AMOUNT_MISSING_MESSAGE],
  ["구축물 시가표준액 미입력", row({ kind: "structure", useLocalStandard: true, replacementCost: 1 }), "지방세 시가표준액을 입력하세요."],
  ["분양 중인 건물 진행률 100% 초과", row({ kind: "presale_building", saleAmount: 1, progressPct: 101 }), "작업진행률은 100% 이하여야 합니다."],
  ["분양 중인 건물의 부수토지", row({ kind: "presale_land", saleAmount: 1 }), null],
  ["무체재산권", row({ kind: "intangible", acquisitionCost: 1 }), null],
  ["외화자산 — 장부가액 충족", row({ kind: "fx_asset", foreignAmount: 100.5, exchangeRate: 1300.5 }, { bookFloor: { statutoryBookAmount: 1 } }), null],
  ["익금산입 분양수입금액", { ...row({ kind: "presale_income", recognizedPrior: 1 }), category: "liability", assetValuationBasis: undefined }, null],
  ["자산 행에 부채 계정", row({ kind: "bond", principal: 1 }), ACCOUNT_CALC_SIDE_MESSAGE],
  ["부채 행 — 현재가치 할인과 함께", { ...row({ kind: "loan", principal: 1 }), category: "liability", assetValuationBasis: undefined, valuationMethod: "deemed_5y", payablePrincipal: 1 }, ACCOUNT_CALC_PV_CONFLICT_MESSAGE],
  ["사채", { ...row({ kind: "bond", principal: 5_000_000 }), category: "liability", assetValuationBasis: undefined }, null],
];

describe("⑧↔⑫↔도구 — 계정과목별 계산 격자", () => {
  it.each(GRID)("%s", (_name, r, expected) => {
    const v2 = makeV2([r]);
    const fe8 = validateUnlistedStockV2(item(v2), { evaluationDateFallback: DATE });
    const tool = buildStockValuationResult([item(v2)], DATE).errors.map((e) => e.message);
    const zod = unlistedStockValuationV2Schema.safeParse(v2);
    const zodMessages = zod.success ? [] : zod.error.issues.map((i) => i.message);
    const message = expected && `비상장주식 "A법인 주식" — ${r.category === "asset" ? "자산" : "부채"} 평가차액 "계정": ${expected}`;
    expect(fe8).toBe(message);
    expect(tool).toEqual(message ? [message] : []);
    expect(zodMessages).toEqual(expected ? [expected] : []);
  });

  it("⑫를 지난 입력으로 계산해도 순자산가액에 차액이 반영된다(침묵 strip 없음)", () => {
    const calc: AccountCalc = { kind: "receivable", principal: 10_000_000, uncollectible: 1_000_000, accruedInterest: 50_000, securedAmount: 1 };
    const parsed = unlistedStockValuationV2Schema.parse(makeV2([row(calc)]));
    expect(parsed.netAssetValueRaw.evaluationDeltaRows?.[0].calc).toEqual(calc);
    const net = (v2: UnlistedStockValuationInput) => evaluateUnlistedStockV2(v2).netAssetTotal;
    expect(net(parsed as UnlistedStockValuationInput) - net(makeV2([]))).toBe(9_050_000 - 9_900_000);
  });
});
