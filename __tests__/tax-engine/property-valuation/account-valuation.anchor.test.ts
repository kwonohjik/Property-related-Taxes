/**
 * 평가차액 계정과목별 평가액 계산 — 교재 「1) 평가차액」 자산 ①~⑫·부채 ①~⑤
 * 계획서: docs/00-pm/unlisted-eval-delta-account-methods.plan.md §3
 */
import { describe, expect, it } from "vitest";
import {
  ACCOUNT_CALC_KINDS,
  evaluateAccountCalc,
  isAccountCalcFloorKind,
  type AccountCalc,
} from "@/lib/tax-engine/property-valuation/account-valuation";
import { resolveEvaluationDelta, type EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

const DATE = "2026-06-30";
const value = (calc: AccountCalc, date = DATE) => {
  const out = evaluateAccountCalc(calc, date);
  if (out.status !== "computed") throw new Error(out.message);
  return out.value;
};
const problem = (calc: AccountCalc, date: string | undefined = DATE) => {
  const out = evaluateAccountCalc(calc, date);
  return out.status === "incomplete" ? out.field : null;
};
const row = (category: "asset" | "liability", calc: AccountCalc, over: Partial<EvaluationDeltaRow> = {}): EvaluationDeltaRow => ({
  rowId: "r", category, accountName: "계정", evaluationAmount: 0, bookAmount: 0, calc, ...over,
});
const resolve = (r: EvaluationDeltaRow, strict = true, valuationDate = DATE) =>
  resolveEvaluationDelta({
    assetDeltaRows: r.category === "asset" ? [r] : [],
    liabilityDeltaRows: r.category === "liability" ? [r] : [],
    valuationDate,
    strict,
  });

describe("교재 사례", () => {
  it("자산 ③ 대손충당금: 매출채권 10,000,000 · 충당금 100,000 → 평가액 10,000,000 · 차액 +100,000", () => {
    const out = resolve(row("asset", { kind: "receivable", principal: 10_000_000 }, { bookAmount: 9_900_000, assetValuationBasis: "unset" }));
    expect(out.assetRows[0].evaluationAmount).toBe(10_000_000);
    expect(out.evaluationDelta).toBe(100_000);
  });
  it("부채 ② 사채할인발행차금: 액면 5,000,000 · 장부 4,650,000 → 부채 차액 +350,000", () => {
    const out = resolve(row("liability", { kind: "bond", principal: 5_000_000 }, { bookAmount: 4_650_000 }));
    expect(out.liabilityDelta).toBe(350_000);
    expect(out.evaluationDelta).toBe(-350_000);
  });
});

describe("계정별 산식", () => {
  it("예금 = 예입총액 + 미수이자 − 원천징수세액", () => {
    expect(value({ kind: "deposit", principal: 100_000_000, accruedInterest: 1_000_000, withholdingTax: 154_000 })).toBe(100_846_000);
  });
  it("채권 = 원본 − 회수불가능 + 미수이자 · 전액 회수불가능이면 0", () => {
    expect(value({ kind: "receivable", principal: 10_000_000, uncollectible: 3_000_000, accruedInterest: 50_000 })).toBe(7_050_000);
    expect(value({ kind: "receivable", principal: 10_000_000, uncollectible: 10_000_000 })).toBe(0);
  });
  it("토지 = 공시지가 × 면적(소수 2자리) — 1원 과소 없음", () => {
    expect(value({ kind: "land", unitPrice: 5_000_000, area: 8.04 })).toBe(40_200_000);
  });
  it("구축물 = 재취득가액등 − 감가상각비상당액 / 산정이 어려우면 시가표준액", () => {
    const base = { kind: "structure" as const, replacementCost: 50_000_000, depreciation: 20_000_000, localStandardValue: 12_000_000 };
    expect(value(base)).toBe(30_000_000);
    expect(value({ ...base, useLocalStandard: true })).toBe(12_000_000);
  });
  it("분양 중 건물 = 분양가액 × 작업진행률 — 57.38%도 정확", () => {
    expect(value({ kind: "presale_building", saleAmount: 1_000_000_000, progressPct: 57.38 })).toBe(573_800_000);
    expect(value({ kind: "presale_building", saleAmount: 999, progressPct: 33.33 })).toBe(332);
    expect(value({ kind: "presale_land", saleAmount: 700_000_000 })).toBe(700_000_000);
  });
  it("무체재산권 = 취득가액 − 상각비와 장래이익 평가액 중 큰 금액 (법 §64)", () => {
    const base = { kind: "intangible" as const, acquisitionCost: 10_000_000, depreciation: 4_000_000 };
    expect(value(base)).toBe(6_000_000);
    expect(value({ ...base, futureIncomeValue: 8_000_000 })).toBe(8_000_000);
    expect(value({ ...base, futureIncomeValue: 5_000_000 })).toBe(6_000_000);
  });
  it("외화 = 외화 × 환율 (부동소수 과소 없음)", () => {
    expect(value({ kind: "fx_asset", foreignAmount: 400_000, exchangeRate: 1300.1 })).toBe(520_040_000);
    expect(value({ kind: "fx_liability", foreignAmount: 1_000.5, exchangeRate: 1400 })).toBe(1_400_700);
  });
  it("차입금·분양수입금액", () => {
    expect(value({ kind: "loan", principal: 1_000_000, accruedInterest: 30_000 })).toBe(1_030_000);
    expect(value({ kind: "presale_income", recognizedPrior: 200, recognizedCurrent: 300 })).toBe(500);
  });
});

describe("장기채권 현재가치", () => {
  it("5년 간주 1억 · 8% → 68,058,320 (부채 입회금 anchor와 같은 값)", () => {
    expect(value({ kind: "receivable_pv", termUndetermined: true, principal: 100_000_000 })).toBe(68_058_320);
  });
  it("회수기간 5년은 차단 · 5년 하루 초과는 계산 · 5년 이내라도 내용이 변경된 채권이면 계산", () => {
    const at = (recoverDate: string, over: Partial<AccountCalc> = {}): AccountCalc => ({
      kind: "receivable_pv", schedule: [{ recoverDate, amount: 100_000_000 }], ...over,
    });
    expect(problem(at("2031-06-30"))).toBe("schedule");
    expect(value(at("2031-07-01"))).toBe(63_016_963);
    expect(value(at("2031-06-30", { contentChanged: true }))).toBe(68_058_320);
  });
  it("시기: 2003년은 3년 초과 · 2000년은 규정 없음 · 5년 간주는 2004년부터 · 평가기준일 없으면 차단", () => {
    const four: AccountCalc = { kind: "receivable_pv", schedule: [{ recoverDate: "2007-06-30", amount: 1_000_000 }] };
    expect(problem(four, "2003-06-30")).toBeNull();
    expect(problem(four, "2004-06-30")).toBe("schedule");
    expect(problem(four, "2000-12-31")).toBe("schedule");
    expect(problem({ kind: "receivable_pv", termUndetermined: true, principal: 1 }, "2003-12-31")).toBe("termUndetermined");
    expect(evaluateAccountCalc(four, undefined).status).toBe("incomplete");
  });
});

describe("담보 채권액 등(법 §66)·임대료 환산가액(법 §61⑤) 비교", () => {
  it("큰 금액을 쓴다 · 부채 계정과 임대 비교 대상이 아닌 계정은 무시한다", () => {
    const land = { kind: "land" as const, unitPrice: 1_000, area: 100 };
    expect(value({ ...land, securedAmount: 150_000 })).toBe(150_000);
    expect(value({ ...land, securedAmount: 90_000 })).toBe(100_000);
    expect(value({ ...land, rentalValue: 120_000, securedAmount: 110_000 })).toBe(120_000);
    expect(value({ kind: "building", standardValue: 100, rentalValue: 200 })).toBe(200);
    expect(value({ kind: "structure", replacementCost: 100, rentalValue: 200 })).toBe(200);
    expect(value({ kind: "deposit", principal: 100, securedAmount: 300, rentalValue: 900 })).toBe(300);
    expect(value({ kind: "loan", principal: 100, securedAmount: 300 })).toBe(100);
  });
});

describe("장부가액 하한(§55① 후단)", () => {
  const floor = { bookFloor: { statutoryBookAmount: 500_000 } };
  it("하한 계정은 토지·건물·구축물·외화자산뿐", () => {
    expect(ACCOUNT_CALC_KINDS.filter(isAccountCalcFloorKind)).toEqual(["land", "building", "structure", "fx_asset"]);
  });
  it("토지: 장부가액보다 적으면 장부가액 · 정당한 사유가 있으면 계산값 · 저장된 「시가」는 보지 않는다", () => {
    const calc: AccountCalc = { kind: "land", unitPrice: 1_000, area: 100 };
    const applied = resolve(row("asset", calc, { ...floor, assetValuationBasis: "market" })).assetRows[0];
    expect(applied).toMatchObject({ evaluationAmount: 500_000, bookFloorApplied: true, enteredEvaluationAmount: 100_000 });
    const justified = { bookFloor: { statutoryBookAmount: 500_000, justification: "justified" as const } };
    expect(resolve(row("asset", calc, justified)).assetRows[0].evaluationAmount).toBe(100_000);
  });
  it("예금·장기채권·채권: 장부가액보다 적어도 계산값 — 저장된 「보충적」·하한 입력이 남아 있어도 같다", () => {
    const stale = { ...floor, assetValuationBasis: "supplementary" as const };
    const at = (calc: AccountCalc) => resolve(row("asset", calc, stale)).assetRows[0].evaluationAmount;
    expect(at({ kind: "deposit", principal: 400_000 })).toBe(400_000);
    expect(at({ kind: "receivable_pv", termUndetermined: true, principal: 500_000 })).toBe(340_292);
    expect(at({ kind: "receivable", principal: 500_000, uncollectible: 200_000 })).toBe(300_000);
  });
});

describe("장부가액 하한 — 나머지 계정·시기", () => {
  const at = (calc: AccountCalc, valuationDate = DATE) =>
    resolve(row("asset", calc, { bookFloor: { statutoryBookAmount: 500_000 } }), true, valuationDate).assetRows[0].evaluationAmount;
  it("건물·구축물·외화자산은 장부가액까지 올라간다", () => {
    expect(at({ kind: "building", standardValue: 300_000 })).toBe(500_000);
    expect(at({ kind: "structure", replacementCost: 400_000, depreciation: 100_000 })).toBe(500_000);
    expect(at({ kind: "fx_asset", foreignAmount: 100, exchangeRate: 1300 })).toBe(500_000);
    expect(at({ kind: "building", standardValue: 700_000 })).toBe(700_000);
  });
  it("분양 중 자산·무체재산권은 장부가액보다 적어도 계산값", () => {
    expect(at({ kind: "presale_building", saleAmount: 1_000_000, progressPct: 30 })).toBe(300_000);
    expect(at({ kind: "presale_land", saleAmount: 200_000 })).toBe(200_000);
    expect(at({ kind: "intangible", acquisitionCost: 400_000, depreciation: 100_000 })).toBe(300_000);
  });
  it("후단 시행(2004.1.1.) 전이면 하한이 없다", () => {
    const calc: AccountCalc = { kind: "building", standardValue: 300_000 };
    expect(at(calc, "2003-12-31")).toBe(300_000);
    expect(at(calc, "2004-01-01")).toBe(500_000);
  });
});

describe("미완성·불일치 입력", () => {
  it("모든 계정이 빈 입력이면 미완성 — 던지지 않는다", () => {
    for (const kind of ACCOUNT_CALC_KINDS) expect(evaluateAccountCalc({ kind }, DATE).status, kind).toBe("incomplete");
  });
  it("엔진(strict)은 throw · 표시는 0이고 장부가액 하한으로 채우지 않는다", () => {
    const r = row("asset", { kind: "land" }, { bookFloor: { statutoryBookAmount: 500_000 } });
    expect(() => resolve(r)).toThrow("토지 면적");
    expect(resolve(r, false).assetRows[0]).toMatchObject({ evaluationAmount: 0, calcIncomplete: true });
    expect(() => resolve(row("liability", { kind: "deposit", principal: 1 }))).toThrow("구분");
  });
  it("차감액이 원금보다 크거나 진행률·환율 자릿수가 넘치면 막는다", () => {
    expect(problem({ kind: "deposit", principal: 1, accruedInterest: 1, withholdingTax: 2 })).toBe("withholdingTax");
    expect(problem({ kind: "receivable", principal: 1, uncollectible: 2 })).toBe("uncollectible");
    expect(problem({ kind: "structure", replacementCost: 1, depreciation: 2 })).toBe("depreciation");
    expect(problem({ kind: "intangible", acquisitionCost: 1, depreciation: 2 })).toBe("depreciation");
    expect(problem({ kind: "presale_building", saleAmount: 1, progressPct: 100.01 })).toBe("progressPct");
    expect(problem({ kind: "presale_building", saleAmount: 1, progressPct: 33.333 })).toBe("progressPct");
    expect(problem({ kind: "fx_asset", foreignAmount: 1, exchangeRate: 1.00001 })).toBe("exchangeRate");
  });
  it("계산을 고르지 않은 행은 입력값 그대로", () => {
    const manual: EvaluationDeltaRow = { rowId: "m", category: "asset", accountName: "재고", evaluationAmount: 7, bookAmount: 3 };
    expect(resolve(manual).assetRows[0]).toEqual({ ...manual, delta: 4 });
  });
});
