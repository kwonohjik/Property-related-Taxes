/**
 * 비거주 기간과 주택 외 용도 기간을 함께 빼기 — 종전에는 비거주 일수만큼 기산일을 먼저 민 뒤 그 날짜 앞의 점포 기간을 잘라 버려
 * 덜 뺐다(2020.1.1. 취득 · 2024.6.1. 양도 · 점포 2020.2.~2021.8. · 비거주 2022.1.~2023.6. → 보유 1년 6개월인데 비과세).
 */
import { describe, it, expect } from "vitest";
import { judge } from "./_one-house-pr11-helpers";
import { resolveExemptionHoldingStartDate } from "@/lib/tax-engine/transfer-tax-exemption-holding";

const D = (s: string) => new Date(s);
const DAY = 86_400_000;
const days = (a: string, b: string) => (D(b).getTime() - D(a).getTime()) / DAY;
const startOf = (use: [string, string], nr: [string, string], residedAtConversion?: boolean) =>
  resolveExemptionHoldingStartDate({
    acquisitionDate: D("2020-01-01"),
    transferDate: D("2024-06-01"),
    nonHousingUsePeriod: { startDate: D(use[0]), endDate: D(use[1]) },
    nonResidentHoldingPeriod: { startDate: D(nr[0]), endDate: D(nr[1]), residedAtConversion },
  } as never);
const shifted = (n: number) => new Date(D("2020-01-01").getTime() + n * DAY);
const USE: [string, string] = ["2020-02-01", "2021-08-01"];
const NR: [string, string] = ["2022-01-01", "2023-06-01"];

describe("비거주 × 주택 외 용도 기간", () => {
  it("겹치지 않는 두 기간은 모두 뺀다", () => {
    expect(startOf(USE, NR)).toEqual(shifted(days(...USE) + days(...NR)));
  });
  it("겹치는 날은 한 번만 뺀다(API 직접 입력)", () => {
    expect(startOf(["2020-02-01", "2022-07-01"], NR)).toEqual(shifted(days("2020-02-01", "2023-06-01")));
  });
  it("§154⑧2호로 비거주 기간을 통산하면 점포 기간만 뺀다", () => {
    expect(startOf(["2023-04-01", "2023-10-01"], ["2023-01-01", "2023-05-01"], true)).toEqual(shifted(days("2023-04-01", "2023-10-01")));
  });

  it("판정 — 보유 약 1년 6개월은 과세", async () => {
    const run = async (top: Record<string, unknown>) =>
      (await judge({ regionCode: "4182025021", acq: "2020-01-01", transfer: "2024-06-01", top })).isExempt;
    const nr = { nonResidentPeriod: true, nonResidentStartDate: NR[0], residentFromDate: NR[1] };
    const use = { nonHousingUse: true, nonHousingUseStartDate: USE[0], nonHousingUseEndDate: USE[1] };
    expect(await run(nr)).toBe(true);
    expect(await run(use)).toBe(true);
    expect(await run({ ...nr, ...use })).toBe(false);
  }, 60_000);
});
