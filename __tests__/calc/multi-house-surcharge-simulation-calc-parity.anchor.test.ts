/**
 * anchor — 다주택 중과 판정 ⑤ 세부담 시뮬레이션 A(판정대로) ↔ 같은 사실의 양도세 계산기 route 대조 (MHS2612-MS-70 · P-09-d).
 *
 * - 판정 쪽: ④ 본문 `{ ...buildMultiHouseSurchargeApiBody(f), simulation: toSurchargeSimulationPayload(입력, f) }` — 화면 ④⑬과 같은 함수를 거친다(날것 본문 금지).
 * - 계산기 쪽: `toTransferFormPatch` → 취득가액·필요경비·소재지를 채운 폼 → `runCalc`. 소재지를 채워 계산기 ⑧ 이슈(`5:` 접두 제외) 0건을 함께 단언한다(P-09-V11).
 * - 범위 밖 사실: 상속 취득·비거주자는 `simulation.status === "unsupported"`, 잔금 전 멸실은 판정 `scope`가 막아 `simulation` 자체가 없다(P-01-a).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/multi-house-surcharge-judgment/route";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { toSurchargeSimulationPayload } from "@/lib/calc/surcharge-simulation-input";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";
import { runCalc } from "./_one-house-pr3a-calc-route";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(new Map());
});

const GANGNAM = "1168010100";
const ACQ = 500_000_000;
const EXP = 10_000_000;
const SIM_FORM = { acquisitionPrice: String(ACQ), expenses: String(EXP) };
const share = (pct: string) => ({ ownershipRemainderThirdParty: "yes", ownershipNumerator: pct, ownershipDenominator: "100" });

function form(
  otherHouses: number,
  transferDate: string,
  asset: Record<string, unknown> = {},
  top: Record<string, unknown> = {},
  price = "1000000000",
): OneHouseJudgmentFormData {
  return buildCaseForm({
    id: "sim", docNo: "", docDate: "", basis: "current", today: "2026-12-06", summary: "", bucket: "match",
    form: {
      transferDate,
      contractTotalPrice: price,
      isOneHousehold: true,
      ...top,
      asset: { assetKind: "housing", acquisitionDate: "2015-01-01", regionCode: GANGNAM, standardPriceAtTransfer: "500000000", ...asset },
      houses: Array.from({ length: otherHouses }, (_, i) => ({
        id: `h${i + 1}`, regionCode: GANGNAM, officialPrice: "500000000", acquisitionDate: "2015-01-01",
      })),
    },
  } as unknown as RulingCase);
}

async function judgmentData(f: OneHouseJudgmentFormData) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/multi-house-surcharge-judgment", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ ...buildMultiHouseSurchargeApiBody(f), simulation: toSurchargeSimulationPayload(SIM_FORM, f) }),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  expect(res.status, JSON.stringify(json?.error)).toBe(200);
  return json.data as { scope: unknown; simulation?: unknown };
}
async function judgmentSim(f: OneHouseJudgmentFormData) {
  const data = await judgmentData(f);
  return data.simulation as { status: string; reason?: string; withSurcharge?: { totalTax: number }; withoutSurcharge?: { totalTax: number } };
}

async function calculator(f: OneHouseJudgmentFormData) {
  const patch = toTransferFormPatch(f, undefined, undefined, "surcharge");
  const tf = { ...createDefaultTransferFormData(), ...patch } as ReturnType<typeof createDefaultTransferFormData>;
  // 계산기 ⑧이 요구하는 소재지까지 채운다 — 제출할 수 없는 폼으로 「A = 계산기」를 고정하지 않는다(L09).
  tf.assets = tf.assets.map((a, i) =>
    i === 0 ? { ...a, fixedAcquisitionPrice: String(ACQ), directExpenses: String(EXP), addressJibun: "서울특별시 강남구 역삼동 1-1" } : a,
  );
  const c = await runCalc(tf);
  return { status: c.status, totalTax: c.totalTax as number, issues: c.issues.filter((i: string) => !i.startsWith("5:")) };
}

async function parity(f: OneHouseJudgmentFormData, expected: number) {
  const s = await judgmentSim(f);
  const c = await calculator(f);
  expect(c.issues, "계산기 ⑧ 이슈 0건").toEqual([]);
  expect(c.status).toBe(200);
  expect(s.status).toBe("computed");
  expect(s.withSurcharge!.totalTax).toBe(c.totalTax);
  expect(c.totalTax).toBe(expected);
}

describe("MHS2612-MS-70 ⑤ A ↔ 계산기 route 대조", () => {
  it("[PA-1] 3주택 2021-06-01", async () => parity(form(2, "2021-06-01"), 347_435_000));
  it("[PA-2] 2주택 2021-06-01", async () => parity(form(1, "2021-06-01"), 293_810_000));
  it("[PA-3] 1주택 고가 15억 2023-06-01 거주 5년", async () =>
    parity(form(0, "2023-06-01", { residenceInputMode: "direct", residencePeriodMonthsAsset: "60" }, {}, "1500000000"), 18_643_900));
  it("[PA-4] 3주택 한시 유예 창 2023-06-01", async () => parity(form(2, "2023-06-01"), 151_470_000));
  it("[PA-5] 3주택 보유 1년 반 2021-06-01(단기)", async () => parity(form(2, "2021-06-01", { acquisitionDate: "2020-01-01" }), 347_435_000));
  it("[PA-6] 3주택 유예 창 안 보유 1년 반 2023-06-01", async () => parity(form(2, "2023-06-01", { acquisitionDate: "2022-01-01" }), 346_841_000));
  it("[PA-7] 2주택 2019-06-01(+10%p 연혁)", async () => parity(form(1, "2019-06-01"), 240_185_000));
  it("[PA-8] 3주택 · 50% (S-11)", async () => parity(form(2, "2021-06-01", share("50")), 160_050_000));
  it("[PA-9] 3주택 · 30% (S-12)", async () => parity(form(2, "2021-06-01", share("30")), 86_927_500));
  it("[PA-10] 2주택 · 50% (S-13)", async () => parity(form(1, "2021-06-01", share("50")), 133_375_000));
  it("[PA-11] 1주택 20억 2023-06-01 · 50% (S-14)", async () =>
    parity(form(0, "2023-06-01", share("50"), {}, "2000000000"), 81_654_760));
  it("[PA-12] 3주택 한시 유예 창 · 50% (S-15)", async () => parity(form(2, "2023-06-01", share("50")), 63_045_000 + 400));

  it("[PA-13] 상속 취득 → unsupported(not_purchase_housing)", async () => {
    const s = await judgmentSim(form(2, "2021-06-01", { acquisitionCause: "inheritance", decedentAcquisitionDate: "2005-01-01" }));
    expect(s).toEqual({ status: "unsupported", reason: "not_purchase_housing" });
  });
  it("[PA-14] 비거주자 → unsupported(non_resident)", async () => {
    const s = await judgmentSim(form(2, "2021-06-01", {}, { transferorNonResident: true }));
    expect(s).toEqual({ status: "unsupported", reason: "non_resident" });
  });
  it("[PA-15] 잔금 전 멸실 → 판정 scope 범위 밖 · simulation 없음", async () => {
    const d = await judgmentData(
      form(2, "2023-06-01", {}, { demolishedBeforeBalance: true, demolishedBeforeBalanceContractDate: "2023-01-10" }),
    );
    expect(d.scope).toEqual({ supported: false, reason: "demolished_before_balance" });
    expect(d.simulation).toBeUndefined();
  });
});
