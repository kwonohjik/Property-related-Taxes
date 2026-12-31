/**
 * N-08 anchor — §155의2② 장기저당담보주택 동거봉양 합가를 칩으로만 넣어도(합가일 없이) §154① 단서를 고를 수 있다.
 *
 * 법령: 「소득세법 시행령」 제155조의2제2항 「…먼저 양도하는 주택에 대하여는 국내에 1개의 주택을 소유하고 있는 것으로 보아
 *   제154조제1항의 규정을 적용하되…」 — §155④⑤와 같은 구조라 단서(3호 부득이 등)가 함께 적용된다.
 * 경로: 판정 메뉴(⑧ → ④ → route) + 「계산기로 보내기」 → 계산기(⑧ → ④ → route).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { judgmentProvisoMode } from "@/lib/calc/one-house-judgment-section-scope";
import { buildCaseForm } from "./one-house-rulings/harness";
import { mkCase } from "./_one-house-pr3a-judge-route";
import { handoff, runJudgment, withToday } from "./_one-house-pr6a-routes";
import { runCalc } from "./_one-house-pr3a-calc-route";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(
    async () => loadFallbackTransferRates(new Date("2024-06-01")) as Awaited<ReturnType<typeof preloadTaxRates>>,
  );
});

const TODAY = "2024-06-10";
/** 보유 1년 5개월 · 거주 14개월 — §154① 단서 3호(1년 이상 거주 + 부득이한 사유)가 있어야만 비과세 */
const base = {
  isOneHousehold: true,
  transferDate: "2024-06-01",
  contractTotalPrice: "900000000",
  asset: { assetKind: "housing", acquisitionDate: "2023-01-01", residenceInputMode: "direct", residencePeriodMonthsAsset: "14", addressJibun: "서울특별시 종로구 청운동 1", fixedAcquisitionPrice: "500000000" },
  houses: [{ id: "parent", region: "capital", acquisitionDate: "2005-01-01" }],
  longTermMortgageSpecial: true,
  longTermMortgageContractDate: "2023-02-01",
  longTermMortgageBorrowerAge: "70",
  longTermMortgageContractYears: "15",
  longTermMortgageMaturityLumpSum: true,
  longTermMortgageTransferredBeforeMaturity: false,
  longTermMortgageIsTransferredHouseMortgaged: false,
  longTermMortgageParentalCareMerge: true,
  isFirstTransferredInMerge: true,
};
const REASON = { provisoReason: "unavoidable" };
const HINT = "「§154① 단서 — 보유·거주 요건 면제 사유」에서 고르세요";
const form = (over: Record<string, unknown> = {}) => buildCaseForm(mkCase(TODAY, { ...base, ...over }));
const judge = (over: Record<string, unknown> = {}) => withToday(TODAY, () => runJudgment(form(over)));
const errorsOf = (ve: string[]) => ve.filter((x) => x.startsWith("error"));

describe("N-08 — §155의2② 칩만으로도 §154① 단서가 열린다", () => {
  it("게이트 — 합가일 없이 칩만 → deemed_one_house", () => {
    expect(judgmentProvisoMode(form())).toBe("deemed_one_house");
  });

  it("게이트 — 특례 토글을 끄면 남은 칩 값은 카드를 열지 않는다", () => {
    expect(judgmentProvisoMode(form({ longTermMortgageSpecial: false }))).toBeNull();
  });

  it("판정 메뉴 — 칩 + 3호 부득이 → 비과세", async () => {
    const r = await judge(REASON);
    expect(errorsOf(r.ve)).toEqual([]);
    expect(r.data.judgment.isExempt).toBe(true);
  });

  it("[대조] 사유를 고르지 않으면 과세", async () => {
    const r = await judge();
    expect(r.data.judgment.isExempt).toBe(false);
  });

  it("과세 사유에 단서 선택 안내 — 사유를 고르면 사라진다", async () => {
    const reasonsOf = async (over: Record<string, unknown>) => {
      const r = await judge(over);
      return (r.data.judgment.unmetExceptions as { id: string; reasons: string[] }[])
        .find((u) => u.id === "155-2-2-long-term-mortgage-merge")
        ?.reasons.join(" ");
    };
    expect(await reasonsOf({})).toContain(HINT);
    // 거주 6개월 — 3호(1년 이상 거주)를 골라도 여전히 미충족이지만 「고르세요」는 말하지 않는다
    const chosen = await reasonsOf({ ...REASON, asset: { ...base.asset, residencePeriodMonthsAsset: "6" } });
    expect(chosen).toContain("요건을 충족하지 않습니다");
    expect(chosen).not.toContain(HINT);
  });

  it("계산기로 보낸 뒤에도 비과세", async () => {
    const r = await runCalc(handoff(form(REASON)));
    expect(r.issues).toEqual([]);
    expect(r).toMatchObject({ status: 200, isExempt: true });
  });
});
