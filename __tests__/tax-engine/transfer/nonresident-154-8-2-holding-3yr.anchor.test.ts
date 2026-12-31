/**
 * anchor — 「소득세법」 시행령 §154① 괄호: 「보유기간이 2년(제8항제2호에 해당하는 거주자의 주택인 경우는 3년) 이상」.
 *
 * ⑧2호(비거주자가 3년 이상 보유·거주한 상태로 거주자 전환)는 비거주 기간을 통산한다. 주택 외 용도 기간을 빼고 남는
 * 주택 보유기간이 2~3년이면 2년 요건이 아니라 3년 요건에 걸린다. 종전에는 2년으로 봐 비과세했다.
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";

const D = (s: string) => new Date(s);
const rates = makeMockRates();
/** 취득 2018-01-01 · 거주자 전환 2021-02-01 · 양도 2022-06-01. 점포 18개월을 빼면 주택 보유 약 2.9년 */
const run = (over: Partial<TransferTaxInput>) =>
  calculateTransferTax(
    baseTransferInput({ transferPrice: 800_000_000, acquisitionDate: D("2018-01-01"), transferDate: D("2022-06-01"), ...over }),
    rates,
  );
const converted = { nonResidentHoldingPeriod: { endDate: D("2021-02-01"), residedAtConversion: true } };
const shop = (endDate: string) => ({ nonHousingUsePeriod: { startDate: D("2019-06-01"), endDate: D(endDate) } });

describe("§154① 괄호 — ⑧2호 거주자의 주택은 보유 3년", () => {
  it("통산을 받고 주택 보유가 3년 미만이면 과세한다", () => {
    const r = run({ ...converted, ...shop("2020-12-01") });
    expect(r.isExempt).toBe(false);
    expect((r.warnings ?? []).join(" ")).toContain("보유기간 3년 이상 미충족");
  });
  it("통산을 받고 주택 보유가 3년 이상이면 비과세", () => {
    expect(run(converted).isExempt).toBe(true);
    expect(run({ ...converted, ...shop("2019-09-01") }).isExempt).toBe(true);
  });
  it("⑧2호가 아니면 같은 점포 기간이어도 2년 요건이라 비과세", () => {
    expect(run(shop("2020-12-01")).isExempt).toBe(true);
  });
});
