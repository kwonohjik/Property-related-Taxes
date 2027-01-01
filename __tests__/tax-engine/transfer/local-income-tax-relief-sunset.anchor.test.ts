/**
 * 「지방세특례제한법」 §167의2① 적용기한(2026.12.31.) — 양도일로 가른다.
 * 2027.1.1. 이후 양도분은 지특법에 자체 감면 조문이 있는 감면만 지방소득세에서 뺀다.
 */
import { describe, expect, it } from "vitest";
import { localReducibleAmount, resolveLocalIncomeTax } from "@/lib/tax-engine/transfer-local-income-tax";

const BEFORE = new Date("2026-12-31");
const AFTER = new Date("2027-01-01");
const run = (date: Date, type: string) =>
  resolveLocalIncomeTax({
    localBasisTax: 100_000_000,
    determinedTax: 90_000_000,
    reductionAmount: 10_000_000,
    localReducible: localReducibleAmount(date, [{ type, amount: 10_000_000 }], 10_000_000),
  });

describe("감면세액의 개인지방소득세 감면 기한", () => {
  it("2026.12.31. 양도는 수용 감면을 지방에서도 뺀다", () => {
    expect(run(BEFORE, "public_expropriation")).toEqual({ localIncomeTax: 9_000_000, basisDelta: 0 });
  });
  it("2027.1.1. 양도는 수용 감면(§132 · 2018년 종료)을 빼지 않는다", () => {
    const r = run(AFTER, "public_expropriation");
    expect(r.localIncomeTax).toBe(10_000_000);
    expect(r.detail).toMatchObject({ reductionAmount: 0, reliefSunset: true });
  });
  it.each(["self_farming", "rental_97_5", "rental_97_main"])("2027.1.1. 양도라도 자체 조문이 있는 %s은 뺀다", (type) => {
    expect(run(AFTER, type).localIncomeTax).toBe(9_000_000);
  });
  it("여러 감면은 유형별로 가르고 국세 최종 감면액을 넘지 않는다", () => {
    const parts = [{ type: "self_farming", amount: 7_000_000 }, { type: "public_expropriation", amount: 5_000_000 }];
    expect(localReducibleAmount(AFTER, parts, 10_000_000)).toBe(7_000_000);
    expect(localReducibleAmount(AFTER, parts, 6_000_000)).toBe(6_000_000);
    expect(localReducibleAmount(BEFORE, parts, 10_000_000)).toBe(10_000_000);
  });
});
