/**
 * anchor — 재개발 상세명세서의 장특 「보유 기간분」·「거주 기간분」 = 같은 화면 신고서 표의 분기별 합 (교재 사례 45 · 2026-12-23).
 *
 * 종전: 재개발 오버라이드가 두 항목을 「보유/거주 분리 미적용」으로 두어 범용 항목이 합계를 전액 보유분(표1)·거주분 0으로 적었다.
 * 신고서 표는 분기별 엔진 분해(`lthdHoldingPart`·`lthdResidencePart`)의 합이라 같은 화면에서 값이 갈렸다(사례 45 실측 76,530,693 / 0 ↔ 53,773,640 / 22,757,053).
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { case45RedevelopmentInfo } from "../tax-engine/transfer-tax/redevelopment/_helpers";

const run = (priorMonths: number) =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "redevelopment_apt",
      transferPrice: 1_500_000_000,
      transferDate: new Date("2026-02-16"),
      acquisitionDate: new Date("2007-04-09"),
      acquisitionPrice: 450_000_000,
      expenses: 0,
      useEstimatedAcquisition: false,
      isOneHousehold: true,
      householdHousingCount: 1,
      residencePeriodMonths: priorMonths,
      redevelopment: { ...case45RedevelopmentInfo(), priorHouseResidenceMonths: priorMonths, postApprovalExpenses: 0, transferExpense: 9_000_000 },
    }),
    makeMockRates(),
  );

const fd = () => ({ ...createDefaultTransferFormData(), contractTotalPrice: "1500000000" });
type Row = { label: string; values: Record<string, number | string | null> };
const filing = (r: ReturnType<typeof run>) => {
  const rows = buildRows(r, "redev-4split", fd()) as never as Row[];
  const get = (label: string) => rows.find((x) => x.label === label)!.values.total as number;
  return { holding: get(" 보유 기간분 장특"), residence: get(" 거주 기간분 장특") };
};
const statement = (r: ReturnType<typeof run>) => {
  const items = buildStatementItems(r, fd(), undefined, undefined, undefined);
  return { hold: items.get("ltHoldingPart")!, res: items.get("ltResidencePart")! };
};

describe("재개발 상세명세서 장특 보유분·거주분 = 신고서 표", () => {
  it("사례 45 — 거주 66개월: 거주기간분이 있고 두 카드가 같다", () => {
    const r = run(66);
    const f = filing(r);
    const s = statement(r);
    expect(f.residence).toBeGreaterThan(0);
    expect(s.hold.value).toBe(f.holding);
    expect(s.res.value).toBe(f.residence);
    expect(f.holding + f.residence).toBe(r.longTermHoldingDeduction);
    expect(s.hold.note ?? "").not.toContain("분리 미적용");
  });

  it("분기별 행 — 청산금분은 신축 거주가 없어 거주기간분 0(표1), 인가 전 분은 거주기간분 > 0", () => {
    const s = statement(run(66));
    const res = s.res.perAsset!;
    expect(res.length).toBe(3);
    expect(res[0].value).toBeGreaterThan(0);
    expect(res[2].value).toBe(0);
    expect(s.hold.perAsset!.reduce((a, b) => a + (b.value as number), 0)).toBe(s.hold.value);
    expect(res.reduce((a, b) => a + (b.value as number), 0)).toBe(s.res.value);
  });

  it("거주 0 — 전 분기 표1: 거주기간분 0 · 보유분 = 장특 합계", () => {
    const r = run(0);
    const f = filing(r);
    const s = statement(r);
    expect(f.residence).toBe(0);
    expect(s.res.value).toBe(0);
    expect(s.hold.value).toBe(r.longTermHoldingDeduction);
  });
});
