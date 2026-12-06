/**
 * anchor — 다주택 중과 판정 ⑤ 세부담 시뮬레이션(계획서 §4.7 · MH-P6 · P8): 폼 → ④ 본문 + `simulation` → route(Zod·엔진 2회) → 응답.
 *
 * 강남 양도 주택(2015-01-01 취득, 양도가액 10억 · 취득가액 5억 · 필요경비 1천만) 공통.
 * - S-1 3주택 이상 중과(2021-06-01) — A 347,435,000 / B 160,688,000 · 장특 A 0 · B 58,800,000(12%) · 가산 30%p
 * - S-2 2주택 중과 — A 293,810,000 / B 160,688,000
 * - S-3 한시 유예(2023-06-01) — A = B 151,470,000 · S-4 1주택(2021) — 중과 없음이라 A = B
 * - S-5 1주택 비과세(2023-06-01 · 12억 이하) — 두 쪽 모두 비과세 · 0
 * - S-6 `simulation` 없음 → 응답에 없다(판정만) · S-7 판정 범위 밖(2018.4.1. 전) → 싣지 않는다
 * - S-8 상속 취득(본문에 원인이 실린다) → route가 `unsupported` · S-9 Zod — 취득가액 0은 400
 * - MHS2612-MS-26 S-10~S-17 공동명의 지분 — ④ 본문(`toSurchargeSimulationPayload(SIM, form)`)을 거쳐 route가 계산기와 같은 leaf로 안분한다.
 *   기대값 = 같은 사실을 양도세 계산기 route에 넣은 totalTax(P09M-01 실측). S-16·S-17은 ⑫ 날것 본문.
 */
import { describe, it, expect } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { toSurchargeSimulationPayload } from "@/lib/calc/surcharge-simulation-input";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { MultiHouseSurchargeJudgmentResponse } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const GANGNAM = "1168010100";
const SIM = { acquisitionPrice: 500_000_000, expenses: 10_000_000 };

function form(otherHouses: number, transferDate: string, asset: Record<string, unknown> = {}): OneHouseJudgmentFormData {
  return buildCaseForm({
    id: "sim", docNo: "", docDate: "", basis: "current", today: "2026-10-23", summary: "", bucket: "match",
    form: {
      transferDate,
      contractTotalPrice: "1000000000",
      isOneHousehold: true,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000", ...asset },
      houses: Array.from({ length: otherHouses }, (_, i) => ({
        id: `h${i + 1}`, regionCode: GANGNAM, officialPrice: "500000000", acquisitionDate: "2015-01-01",
      })),
    },
  } as unknown as RulingCase);
}

async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}
async function simulate(f: OneHouseJudgmentFormData, simulation: unknown = SIM): Promise<MultiHouseSurchargeJudgmentResponse> {
  const r = await post({ ...buildMultiHouseSurchargeApiBody(f), simulation });
  expect(r.status, JSON.stringify(r.json?.error)).toBe(200);
  return r.json.data;
}
function computed(d: MultiHouseSurchargeJudgmentResponse) {
  const s = d.simulation;
  if (s?.status !== "computed") throw new Error(`simulation not computed: ${JSON.stringify(s)}`);
  return s;
}

describe("MH-P6 세부담 시뮬레이션", () => {
  it("[S-1] 3주택 이상 중과 — A 판정대로 · B 중과 없는 세대 구성 · 차액", async () => {
    const d = await simulate(form(2, "2021-06-01"));
    expect(d.headline!.result.surchargeType).toBe("multi_house_3plus");
    const s = computed(d);
    expect([s.withSurcharge.totalTax, s.withoutSurcharge.totalTax, s.difference]).toEqual([347_435_000, 160_688_000, 186_747_000]);
    expect([s.withSurcharge.longTermHoldingDeduction, s.withoutSurcharge.longTermHoldingDeduction]).toEqual([0, 58_800_000]);
    expect([s.withSurcharge.surchargeRate, s.withoutSurcharge.surchargeRate]).toEqual([0.3, null]);
    expect([s.withSurcharge.transferGain, s.withoutSurcharge.transferGain]).toEqual([490_000_000, 490_000_000]);
  });
  it("[S-2] 2주택 중과 — 가산 20%p", async () => {
    const s = computed(await simulate(form(1, "2021-06-01")));
    expect([s.withSurcharge.totalTax, s.withoutSurcharge.totalTax]).toEqual([293_810_000, 160_688_000]);
    expect(s.withSurcharge.surchargeRate).toBe(0.2);
  });
  it("[S-3] 한시 유예 — 중과 유형은 남아도 A = B", async () => {
    const d = await simulate(form(2, "2023-06-01"));
    expect(d.headline!.result.isSurchargeSuspended).toBe(true);
    const s = computed(d);
    expect([s.withSurcharge.totalTax, s.withoutSurcharge.totalTax, s.difference]).toEqual([151_470_000, 151_470_000, 0]);
  });
  it("[S-4] 1주택 — 중과 없음이라 A = B", async () => {
    const d = await simulate(form(0, "2021-06-01"));
    expect(d.headline!.result.surchargeType).toBe("none");
    const s = computed(d);
    expect([s.withSurcharge.totalTax, s.difference]).toEqual([160_688_000, 0]);
  });
  it("[S-5] 1주택 비과세 — 두 쪽 모두 비과세 · 0", async () => {
    const s = computed(await simulate(form(0, "2023-06-01")));
    expect([s.withSurcharge.isExempt, s.withoutSurcharge.isExempt, s.withSurcharge.totalTax, s.difference]).toEqual([true, true, 0, 0]);
  });
  it("[S-6] simulation 없음 → 응답에 싣지 않는다", async () => {
    const r = await post(buildMultiHouseSurchargeApiBody(form(2, "2021-06-01")));
    expect(r.status).toBe(200);
    expect(r.json.data.simulation).toBeUndefined();
    expect(r.json.data.headline.result.surchargeType).toBe("multi_house_3plus");
  });
  it("[S-7] 판정 범위 밖(2018.4.1. 전) → 싣지 않는다", async () => {
    const d = await simulate(form(2, "2018-03-01"));
    expect(d.scope).toEqual({ supported: false, reason: "before_2018_04_01" });
    expect(d.simulation).toBeUndefined();
  });
  it("[S-8] 상속 취득 — route가 본문의 원인을 보고 계산하지 않는다", async () => {
    const d = await simulate(form(2, "2021-06-01", { acquisitionCause: "inheritance", decedentAcquisitionDate: "2005-01-01" }));
    expect(d.simulation).toEqual({ status: "unsupported", reason: "not_purchase_housing" });
  });
  it("[S-9] Zod — 취득가액 0은 400", async () => {
    const r = await post({ ...buildMultiHouseSurchargeApiBody(form(2, "2021-06-01")), simulation: { acquisitionPrice: 0, expenses: 0 } });
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.error.fieldErrors)).toContain("simulation.acquisitionPrice");
  });
});

// MHS2612-MS-26 — 공동명의 지분. ④ 변환을 거친 본문으로 보낸다(금액은 100% 기준 그대로, 지분율만 따로).
const share = (pct: string) => ({ ownershipRemainderThirdParty: "yes", ownershipNumerator: pct, ownershipDenominator: "100" });
const withPrice = (f: OneHouseJudgmentFormData, price: string): OneHouseJudgmentFormData => ({ ...f, contractTotalPrice: price });
async function simulateViaPayload(f: OneHouseJudgmentFormData) {
  const d = await simulate(f, toSurchargeSimulationPayload(SIM_FORM, f));
  const s = computed(d);
  return [s.withSurcharge.totalTax, s.withoutSurcharge.totalTax];
}
const SIM_FORM = { acquisitionPrice: "500000000", expenses: "10000000" };

describe("MHS2612-MS-26 공동명의 지분 — ⑤ A·B가 계산기와 같다", () => {
  it("[S-10] 단독(대조군) — 본문에 ownershipRatio 키가 없고 값 불변", async () => {
    const f = form(2, "2021-06-01");
    expect(toSurchargeSimulationPayload(SIM_FORM, f)).toEqual(SIM);
    expect(await simulateViaPayload(f)).toEqual([347_435_000, 160_688_000]);
  });
  it("[S-11] 3주택 · 50%", async () => {
    const f = form(2, "2021-06-01", share("50"));
    expect(toSurchargeSimulationPayload(SIM_FORM, f)).toEqual({ ...SIM, ownershipRatio: 0.5 });
    expect(await simulateViaPayload(f)).toEqual([160_050_000, 67_735_800]);
  });
  it("[S-12] 3주택 · 30%", async () => {
    expect(await simulateViaPayload(form(2, "2021-06-01", share("30")))).toEqual([86_927_500, 32_451_100]);
  });
  it("[S-13] 2주택 · 50%", async () => {
    expect(await simulateViaPayload(form(1, "2021-06-01", share("50")))).toEqual([133_375_000, 67_735_800]);
  });
  it("[S-14] 1주택 20억 · 2023-06-01 · 50% — 12억 안분 분모는 주택 전체 가액", async () => {
    const [a, b] = await simulateViaPayload(withPrice(form(0, "2023-06-01", share("50")), "2000000000"));
    expect([a, b]).toEqual([81_654_760, 81_654_760]);
  });
  it("[S-15] 3주택 한시 유예 창 · 50%", async () => {
    expect(await simulateViaPayload(form(2, "2023-06-01", share("50")))).toEqual([63_045_400, 63_045_400]);
  });
  it("[S-16] ⑫ 가드 — 본문에 ownershipRatio를 직접 실으면 route가 받는다", async () => {
    const s = computed(await simulate(form(2, "2021-06-01"), { ...SIM, ownershipRatio: 0.5 }));
    expect(s.withSurcharge.totalTax).toBe(160_050_000);
  });
  it.each([1, 0])("[S-17] ⑫ 범위 — ownershipRatio %s는 400", async (ratio) => {
    const r = await post({ ...buildMultiHouseSurchargeApiBody(form(2, "2021-06-01")), simulation: { ...SIM, ownershipRatio: ratio } });
    expect(r.status).toBe(400);
    expect(Object.keys(r.json.error.fieldErrors)).toContain("simulation.ownershipRatio");
  });
  it("[S-18] P-09-V1 — ⑤ 값 고정(필요경비 합계 하나에 지분율 한 번) · 30%·3,333,333+1,000,001 시료는 계산기(자본적지출·양도비 따로 안분) 값과 같다", async () => {
    // 계산기 쪽 값은 같은 엔진 입력에 expenses = floor(3,333,333×0.3)+floor(1,000,001×0.3) = 1,299,999를 넣은 실측(합 1,300,000과도 같음). 이 테스트가 단언하는 것은 ⑤ 값이다.
    const f = form(2, "2021-06-01", share("30"));
    const s = computed(await simulate(f, toSurchargeSimulationPayload({ acquisitionPrice: "500000000", expenses: String(3_333_333 + 1_000_001) }, f)));
    expect(s.withSurcharge.totalTax).toBe(88_143_000);
  });
  it("[S-19] P-09-V1 남은 한계 — 자본적지출 3,333,336이면 ⑤(합계에 한 번 안분)는 계산기식(따로 안분)과 원 단위로 갈린다", async () => {
    // ⑤ 입력은 필요경비 한 칸이라 계산기처럼 항목별 floor를 흉내 낼 수 없다(구조적 차이). 계산기식 경비는 floor(3,333,336×0.3)+floor(1,000,001×0.3)=1,300,000(A 88,143,000, 지적 보고 실측)이고 ⑤는 floor(4,333,337×0.3)=1,300,001이라 A가 88,142,997이다.
    const f = form(2, "2021-06-01", share("30"));
    const s = computed(await simulate(f, toSurchargeSimulationPayload({ acquisitionPrice: "500000000", expenses: String(3_333_336 + 1_000_001) }, f)));
    expect(s.withSurcharge.totalTax).toBe(88_142_997);
  });
});
