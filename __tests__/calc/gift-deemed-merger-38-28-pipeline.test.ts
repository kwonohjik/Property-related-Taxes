/**
 * 합병 §38 교재 대조 후속 — 폼 → ④ payload → ⑫ Zod 통과(침묵 stripping 방지) · 숨은 매트릭스 값.
 */
import { describe, it, expect } from "vitest";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import {
  buildDeemedGiftInput,
  forProfitDoneeToggleVisible,
  incomeTaxedRosterNotice,
  incomeTaxedToggleVisible,
} from "@/lib/calc/gift-deemed-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";

const D = (patch: Partial<DeemedFormState>): DeemedFormState =>
  ({ ...INITIAL_DEEMED, type: "merger", giftDate: "2025-03-15", ...patch }) as DeemedFormState;

const stock = D({
  mrgOvervaluedPrice: "15000",
  mrgPreShares: "100000",
  mrgExchangedShares: "100000",
  mrgMergedPrice: "20000",
  mrgMajorShares: "100000",
});
const nonStock = D({ mrgCaseType: "non_stock", mrgFaceValue: "10000", mrgOvervaluedPrice: "5000", mrgMajorShares: "100000" });
const matrix = D({
  mrgUseShareholders: true,
  mrgOvervaluedPrice: "10000",
  mrgUnderSharePrice: "50000",
  mrgPostMergerTotalShares: "300000",
  mrgExchangeNumer: "1",
  mrgExchangeDenom: "2",
  mrgOverShareholders: [{ name: "갑", shares: "140000", deemedDividend: "100000000" }],
  mrgUnderShareholders: [{ name: "을", shares: "200000" }],
});

const parsed = (f: DeemedFormState) => deemedGiftInputSchema.parse(buildDeemedGiftInput(f)) as unknown as Record<string, unknown>;

describe("의제배당 금액 — ④⑫ 통과", () => {
  it.each([
    ["주식 교부", stock],
    ["주식 외 재산 교부", nonStock],
  ])("%s", (_l, f) => {
    expect(parsed({ ...f, mrgDeemedDividend: "100,000,000" })).toMatchObject({ deemedDividendAmount: 100_000_000 });
    expect(parsed(f)).not.toHaveProperty("deemedDividendAmount");
  });

  it("매트릭스는 수증자 행 값 · 단일 칸의 남은 값은 싣지 않는다", () => {
    const p = parsed({ ...matrix, mrgDeemedDividend: "999" });
    expect(p).not.toHaveProperty("deemedDividendAmount");
    expect(p).toMatchObject({ shareholders: { overvalued: [{ deemedDividendAmount: 100_000_000 }] } });
  });
});

describe("특수관계 토글 — 주식 외 재산 교부에도 실린다", () => {
  it.each([
    ["주식 교부", stock],
    ["주식 외 재산 교부", nonStock],
    ["주주 매트릭스", matrix],
  ])("%s", (_l, f) => {
    expect(parsed({ ...f, mrgIsRelatedCompany: false })).toMatchObject({ isRelatedCompany: false });
  });
});

describe("매트릭스를 켠 뒤 주식 외 교부로 바꾼 폼 — 명부 모드가 아니다", () => {
  const stale = { ...nonStock, mrgUseShareholders: true, doneeIncomeTaxed: true };

  it("영리법인·§4의2③ 토글이 보이고 명부 안내는 없다", () => {
    expect(forProfitDoneeToggleVisible(stale)).toBe(true);
    expect(incomeTaxedToggleVisible(stale)).toBe(true);
    expect(incomeTaxedRosterNotice(stale)).toBe(false);
    expect(parsed(stale)).toMatchObject({ doneeIncomeOrCorporateTaxed: true });
  });

  it("주식 교부 매트릭스는 종전대로 명부 모드", () => {
    expect(forProfitDoneeToggleVisible(matrix)).toBe(false);
    expect(incomeTaxedRosterNotice(matrix)).toBe(true);
  });
});
