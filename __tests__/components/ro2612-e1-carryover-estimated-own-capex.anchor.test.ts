/**
 * anchor RO2612 r2-transfer-new-01 — 이월과세 A · 증여자 취득가액 **환산** · §97②2호 **본문(개산공제)** 에 본인 자본적지출을 넣은 경우.
 *
 * 「소득세법」 §97②2호 본문: 환산취득가액을 쓰면 필요경비 = 환산취득가액 + 개산공제(영 §163⑥) — 자본적지출은 단서(나목)를 고를 때만 필요경비다.
 * 엔진은 본문이면 본인 자본적지출을 차감하지 않는다(필요경비 = 개산공제 + 증여세 상당액). 그런데 표시층이 이월과세 A이기만 하면
 * 본인 자본적지출을 취득가액 칸으로 옮겨 신고서·명세서의 취득가액이 부풀고 필요경비가 줄었다(명세서 「개산공제 0 = 404,000,000 × 3%」).
 *
 * 손계산(양도 700,000,000 · 환산 404,000,000/636,000,000 · 증여세 10,000,000):
 *   환산취득가 = 700,000,000 × 404/636 = 444,654,088 · 개산공제 = 404,000,000 × 3% = 12,120,000 · 필요경비 = 12,120,000 + 10,000,000 = 22,120,000
 *   양도차익 = 700,000,000 − 444,654,088 − 22,120,000 = 233,225,912 (본인 자본적지출 0 · 2천만 · 3억 모두 같다 — 본문이라 차감 안 함)
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { calculateTransferTaxAggregate } from "@/lib/tax-engine/transfer-tax-aggregate";
import { buildRows, deriveColumns } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";

const rates = makeMockRates();
const TRANSFER = 700_000_000;

function flatten(node: unknown): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(flatten).join("");
  const n = node as { type?: unknown; props?: Record<string, unknown> };
  if (typeof n.type === "function") {
    const p = n.props ?? {};
    if ("top" in p) return `(${String(p.top)})/(${String(p.bottom)})`;
    return flatten((n.type as (x: unknown) => unknown)(p));
  }
  return n.props ? flatten(n.props.children) : "";
}

const inputOf = (capEx: number) => baseTransferInput({
  propertyType: "housing", transferPrice: TRANSFER, transferDate: new Date("2026-02-16"), acquisitionPrice: 0,
  acquisitionDate: new Date("2006-05-21"), capitalExpenditure: capEx, transferExpense: 0, expenses: capEx,
  useEstimatedAcquisition: true, isOneHousehold: false, householdHousingCount: 1, acquisitionCause: "carryover_gift",
  carryoverTaxation: { giftRegistryDate: new Date("2021-06-19"), donorAcquisitionDate: new Date("2006-05-21"), useEstimatedAcquisition: true, giftTaxAmount: 10_000_000, giftDateValuation: 666_000_000 },
  standardPriceAtAcquisition: 404_000_000, standardPriceAtTransfer: 636_000_000,
} as Partial<TransferTaxInput>);

function run(capEx: number) {
  const r = calculateTransferTax(inputOf(capEx), rates);
  const asset = {
    ...makeDefaultAsset(1), acquisitionCause: "carryover_gift", acquisitionDate: "2021-06-19", capitalExpenditure: String(capEx),
    carryover: { donorAcquisitionDate: "2006-05-21", giftRegistryDate: "2021-06-19", useEstimatedAcquisition: true, giftTaxAmount: "10000000" },
  } as unknown as TransferFormData["assets"][number];
  const fd = { transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: String(TRANSFER), assets: [asset] } as unknown as TransferFormData;
  const { mode } = deriveColumns(r);
  const rows = buildRows(r, mode, fd, asset, TRANSFER) as { label: string; values: Record<string, number | string | null> }[];
  const cell = (l: string) => rows.find((x) => x.label === l)?.values.total;
  const items = buildStatementItems(r, fd, asset, undefined, TRANSFER);
  return { r, cell, items };
}

describe("RO2612 r2-transfer-new-01 — 증여자 환산 · 본문(개산공제) × 본인 자본적지출", () => {
  it.each([0, 20_000_000, 300_000_000])("본인 자본적지출 %d — 엔진은 차감하지 않는다(양도차익·필요경비 불변)", (capEx) => {
    const { r } = run(capEx);
    expect(r.carryoverTaxationDetail?.adoptedScenario).toBe("A");
    expect(r.carryoverTaxationDetail?.scenarioA.necessaryExpenseIsLumpDeduction).toBe(true);
    expect(r.transferGain).toBe(233_225_912);
    expect(r.expenses).toBe(22_120_000);
  });

  it.each([0, 20_000_000, 300_000_000])("본인 자본적지출 %d — 신고서 취득가액 = 환산취득가 · 필요경비 = 개산공제 + 증여세 · 항등식 성립", (capEx) => {
    const { cell } = run(capEx);
    expect(cell("취득가액")).toBe(444_654_088);
    expect(cell("필요경비")).toBe(22_120_000);
    expect(cell("전체 양도차익")).toBe(233_225_912);
    expect(TRANSFER - 444_654_088 - 22_120_000).toBe(233_225_912);
  });

  it("명세서 — 취득가액 행에 「+ 자본적지출」 꼬리가 없고, 필요경비 행은 개산공제 12,120,000 전액을 적는다", () => {
    const { items } = run(20_000_000);
    expect(items.get("acquisitionPrice")?.value).toBe(444_654_088);
    expect(flatten(items.get("acquisitionPrice")?.formula)).not.toContain("자본적지출");
    expect(items.get("expenses")?.value).toBe(22_120_000);
    const exp = flatten(items.get("expenses")?.formula);
    expect(exp).toContain("12,120,000");
    expect(exp).not.toContain("개산공제 0");
  });
});

describe("RO2612 r2-transfer-new-01 — 다건(aggregate) 자산 열도 같은 leaf", () => {
  it("이월과세 자산 + 일반 토지 — 이월과세 자산 열 취득가액 = 환산취득가 · 필요경비 = 개산공제 + 증여세 · 항등식", () => {
    const plain = baseTransferInput({
      propertyType: "land", transferPrice: 300_000_000, acquisitionPrice: 100_000_000, transferDate: new Date("2026-02-16"),
      acquisitionDate: new Date("2015-01-01"), isOneHousehold: false, householdHousingCount: 0, expenses: 0,
    } as Partial<TransferTaxInput>);
    const r = calculateTransferTaxAggregate({
      taxYear: 2026, annualBasicDeductionUsed: 0,
      properties: [{ ...inputOf(20_000_000), propertyId: "A1", propertyLabel: "A1" }, { ...plain, propertyId: "A2", propertyLabel: "A2" }],
    } as never, rates);
    const asset = { ...makeDefaultAsset(1) } as unknown as TransferFormData["assets"][number];
    const fd = { transferDate: "2026-02-16", filingDate: "2026-04-30", contractTotalPrice: String(TRANSFER), assets: [asset] } as unknown as TransferFormData;
    const meta = { properties: r.properties, aggregated: r } as never;
    const rows = buildRows(r as never, "aggregate", fd, asset, undefined, undefined, undefined, meta) as unknown as { label: string; values: Record<string, number | string | null> }[];
    const cell = (label: string, col: string) => Number(rows.find((x) => x.label === label)?.values[col] ?? 0);
    expect(r.properties[0].transferGain).toBe(233_225_912);
    expect(cell("취득가액", "A1")).toBe(444_654_088);
    expect(cell("필요경비", "A1")).toBe(22_120_000);
    expect(cell("양도가액", "A1") - cell("취득가액", "A1") - cell("필요경비", "A1")).toBe(cell("전체 양도차익", "A1"));
  });
});
