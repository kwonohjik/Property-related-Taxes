/**
 * anchor — MHS2612-MS-23 (P-07-d 보완) · ⑭ `employeeHousingInUse` 매핑 도달 — 판정 메뉴 route 결론·세액.
 *
 * 계획 §5 MS-23 #2·#3·#12 시료(P07-02): 양도일 2021-06-01, 양도 강남 5억 + 명부 서초 5억 사원용, 양도가 10억·취득가 5억·경비 1천만.
 * ④ `buildMultiHouseSurchargeApiBody` → route POST(⑫⑭) → 엔진. `transfer-route-multi-house.ts`의 `employeeHousingInUse` 매핑 줄을
 * 지우면 #2가 `multi_house_2`로 바뀌어 실패한다(뮤테이션 가드).
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST as surchargePOST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm } from "./one-house-rulings/harness";
import type { RulingCase } from "./one-house-rulings/harness";

const TD = "2021-06-01";
const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const SIM = { acquisitionPrice: 500_000_000, expenses: 10_000_000 };

function form(rowOver: Record<string, unknown>): OneHouseJudgmentFormData {
  const c = {
    id: "ms23", docNo: "", docDate: "", basis: "current", today: "2026-10-22", summary: "", bucket: "match",
    form: {
      transferDate: TD,
      contractTotalPrice: "1000000000",
      isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000" },
      houses: [{ id: "emp", acquisitionDate: "2015-01-01", regionCode: SEOCHO, officialPrice: "500000000", ...rowOver }],
    },
  } as unknown as RulingCase;
  return buildCaseForm(c);
}

async function judge(rowOver: Record<string, unknown>) {
  const res = await surchargePOST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ ...buildMultiHouseSurchargeApiBody(form(rowOver)), simulation: SIM }),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  expect(res.status, JSON.stringify(json?.error)).toBe(200);
  const d = json.data as MultiHouseSurchargeJudgmentResponse;
  return { d, type: d.headline!.result.surchargeType };
}
const emp = (over: Record<string, unknown> = {}) => ({ isEmployeeHousing: true, freeProvisionYears: "3", ...over });

describe("MHS2612-MS-23 ⑭ 도달 — 판정 메뉴 route 결론 (P07-02 시료)", () => {
  it("R1 #1 사실 없음 → multi_house_2", async () => {
    expect((await judge({})).type).toBe("multi_house_2");
  });
  it("R2 #2 3년 · 제공 중 → none(④ 의제) + §167의3⑤ 경고", async () => {
    const r = await judge(emp({ employeeHousingInUse: true }));
    expect(r.type).toBe("none");
    expect(r.d.headline!.result.surchargeApplicable).toBe(false);
    expect(JSON.stringify(r.d.headline!.result.warnings)).toMatch(/§167의3⑤/);
    expect(JSON.stringify(r.d.headline!.result.exclusionReasons)).toContain("양도일 현재 무상 제공 중");
  });
  it("R3 #3 3년 · 종료일 2020-01-01 → multi_house_2", async () => {
    expect((await judge(emp({ employeeHousingEndDate: "2020-01-01" }))).type).toBe("multi_house_2");
  });
  it("R4 #12 3년 · 종료일 = 양도일 → 「종료」로 읽어 multi_house_2", async () => {
    expect((await judge(emp({ employeeHousingEndDate: TD }))).type).toBe("multi_house_2");
  });
  it("R5 #5 12년 → none(10년 이상 경로)", async () => {
    expect((await judge({ isEmployeeHousing: true, freeProvisionYears: "12" })).type).toBe("none");
  });
  it("R6 세액 — #3 중과 A 293,810,000 / B 160,688,000, #2 제공 중 A = B = 160,688,000", async () => {
    const sims = async (over: Record<string, unknown>) => {
      const { d } = await judge(over);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const s = d.simulation as any;
      return [s.withSurcharge.totalTax, s.withoutSurcharge.totalTax];
    };
    expect(await sims(emp({ employeeHousingEndDate: "2020-01-01" }))).toEqual([293_810_000, 160_688_000]);
    expect(await sims(emp({ employeeHousingEndDate: TD }))).toEqual([293_810_000, 160_688_000]);
    expect(await sims(emp({ employeeHousingInUse: true }))).toEqual([160_688_000, 160_688_000]);
  });
  it("R7 #7 9.99년 · 제공 중 → none", async () => {
    expect((await judge(emp({ freeProvisionYears: "9.99", employeeHousingInUse: true }))).type).toBe("none");
  });
});
