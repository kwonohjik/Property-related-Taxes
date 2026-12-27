/**
 * anchor — SR1225-44: 세컨드홈(「소득세법 시행령」 §167의3①12호 다목 2) · 라목 2))의 비교 주택이 조합원입주권·분양권으로 취득한 주택이면
 * 「해당 주택 취득 전에 조합원 입주권 또는 분양권을 보유한 경우에는 해당 조합원 입주권 또는 분양권을 통해 공급하는 주택」 괄호에 따라
 * 권리를 보유한 날부터 「취득 전에 보유한 주택」으로 본다. 권리 취득 경위·날짜를 모르면 특례는 그대로 두고 확인 필요만 단다(결정 Q-24 (가)).
 *
 * ④ 명부 행 → 엔진: 권리 취득일(`supplyingRightAcquisitionDate`) · 「권리로 취득했는지 모름」(`acquiredViaRightUnconfirmed`).
 * 기존주택 원조합원 · 자가 재건축은 이미 싣는 종전 주택 취득일(`predecessorHouseAcquisitionDate`)을 쓴다.
 *
 * 공통 시료: 강남 주택(2014-11-01 취득 3억 → 20억) · 2026-09-18 양도 · 삼척 후보 c(2026-03-01 취득 4억) +
 * 삼척 비교 주택 p(2026-06-01 완공 · 공시 2.5억 — 1호로 주택 수에서 빠진다). c가 빠지면 1주택 582,598,500, 산입되면 2주택 1,141,178,500.
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-property-payload";
import { calcForm, menuForm, runCalc, runMenu, secondHome, SAMCHEOK } from "./_helpers/sr1225-twelve-ho-forms";
import type { Obj } from "./_helpers/sr1225-twelve-ho-forms";

const T = { transferDate: "2026-09-18", price: "2000000000", asset: { acquisitionDate: "2014-11-01", fixedAcquisitionPrice: "300000000" } };
const ONE = 582_598_500;
const TWO = 1_141_178_500;
const RIGHT_DATE_UNKNOWN = /권리 취득일이 비교 기준입니다\. 권리 취득일을 확인하세요/;

const cand = () => secondHome("c", SAMCHEOK);
/** 삼척 비교 주택 — 2026-06-01 완공(후보보다 늦다) · 공시 2.5억 */
const p = (o: Obj) => secondHome("p", SAMCHEOK, { officialPrice: "250000000", acquisitionOfficialPrice: "", acquisitionDate: "2026-06-01", ...o });
const form = (o: Obj) => calcForm({ ...T, houses: [cand(), p(o)] });
const cExcluded = (r: { excluded: string[] }) => r.excluded.includes("c:population_decline_second_home");
const rowOf = (body: { houses?: Obj[] }) => (body.houses ?? []).find((h) => h.id === "p")!;

describe("SR1225-44 권리로 취득한 비교 주택은 권리 취득일부터 「취득 전 보유」", () => {
  it("VR-1 분양권 2024-01-01 취득 → 완공 2026-06-01 — 후보 불성립(582,598,500 → 1,141,178,500)", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "presale", rightAcquisitionDate: "2024-01-01" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, false]);
    expect(rowOf(r.body)).toMatchObject({ supplyingRightAcquisitionDate: "2024-01-01" });
    // 다주택 중과 판정 메뉴도 같은 사실을 싣는다
    const m = await runMenu(menuForm({ ...T, houses: [cand(), p({ acquisitionOrigin: "presale", rightAcquisitionDate: "2024-01-01" })] }));
    expect([m.effectiveHouseCount, cExcluded(m)]).toEqual([2, false]);
  });

  it("VR-2 승계 입주권 2024-01-01 — 후보 불성립", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "successor_right", rightAcquisitionDate: "2024-01-01" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, false]);
  });

  it("VR-3 주택 출자 원조합원(기존주택 2010-01-01) — 종전 주택 취득일로 후보 불성립", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "original_member_house", rightAcquisitionDate: "2010-01-01" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, false]);
  });

  it("VR-4 분양권 취득일 2026-04-01(후보보다 늦다) — 후보 특례 유지 · 고지 없음", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "presale", rightAcquisitionDate: "2026-04-01" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([1, ONE, true]);
    expect(r.notices.join("\n")).not.toMatch(RIGHT_DATE_UNKNOWN);
  });

  it("VR-5 일반 취득 2026-06-01 — 후보 특례 유지 · 고지 없음", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "general" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([1, ONE, true]);
    expect(r.notices.join("\n")).not.toMatch(RIGHT_DATE_UNKNOWN);
    expect(rowOf(r.body)).not.toHaveProperty("acquiredViaRightUnconfirmed");
  });

  it("VR-6 경위 「모름」 — 특례 유지 + 확인 필요(결정 Q-24 (가))", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "unknown" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([1, ONE, true]);
    expect(r.notices.filter((n) => RIGHT_DATE_UNKNOWN.test(n))).toHaveLength(1);
  });

  it("VR-7 (대조) 일반 취득 2024-01-01 — 후보 불성립", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "general", acquisitionDate: "2024-01-01" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, false]);
  });

  it("VR-9 상가·토지 출자 원조합원 · 관리처분계획 인가일 2024-01-01 — 후보 불성립", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "original_member_non_house", rightAcquisitionDate: "2024-01-01" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, false]);
  });

  it("VR-10 상가·토지 출자 원조합원 · 인가일 2026-04-01(후보보다 늦다) — 종전 부동산 취득일을 몰라 특례 유지 + 확인 필요", async () => {
    const r = await runCalc(form({ acquisitionOrigin: "original_member_non_house", rightAcquisitionDate: "2026-04-01" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([1, ONE, true]);
    expect(r.notices.filter((n) => RIGHT_DATE_UNKNOWN.test(n))).toHaveLength(1);
  });

  it("VR-8 VR-1을 다건(합산 계산)으로 — 명부 행이 단건과 같고 주택 수도 같다", async () => {
    const f = form({ acquisitionOrigin: "presale", rightAcquisitionDate: "2024-01-01" });
    const single = await runCalc(f);
    const body = JSON.parse(JSON.stringify(buildPropertyPayload(f))) as { houses: Obj[] };
    expect(rowOf(body)).toEqual(rowOf(single.body));
    const res = await MULTI(
      new NextRequest("http://localhost/api/calc/transfer/multi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taxYear: 2026, annualBasicDeductionUsed: 0, basicDeductionAllocation: "EARLIEST_TRANSFER", properties: [{ propertyId: "p1", propertyLabel: "p1", ...body }] }),
      }),
    );
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const json = (await res.json()) as any;
    expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
    const prop = json.data.properties[0];
    const d = prop.multiHouseSurchargeDetail ?? prop.multiHouseSurchargeEvaluation ?? prop.multiHouseSurcharge;
    expect(d.effectiveHouseCount).toBe(single.effectiveHouseCount);
  });
});

describe("SR1225-44 경위 질문이 닫힌 행(양도 주택보다 먼저 취득) — 경위를 모르니 특례 유지 + 확인 필요(결정 Q-24 (가))", () => {
  /** 양도 주택(강남)을 2026-08-01에 취득 — c(2026-03-01) · p(2026-06-01)가 모두 먼저 취득돼 ⑤ 경위 질문이 닫힌다. 2028-09-18 양도 */
  const LATE = { transferDate: "2028-09-18", price: "2000000000", asset: { acquisitionDate: "2026-08-01", fixedAcquisitionPrice: "300000000" } };
  const lateForm = (o: Obj) => calcForm({ ...LATE, houses: [cand(), p(o)] });
  const LATE_ONE = 767_728_500;
  const LATE_TWO = 1_141_178_500;

  it("VR-11 분양권 2024-01-01로 적어 두어도 질문이 닫혀 싣지 않는다 — 특례 유지 + 확인 필요 1건 · 판정 메뉴도 같다", async () => {
    const o = { acquisitionOrigin: "presale", rightAcquisitionDate: "2024-01-01" };
    const r = await runCalc(lateForm(o));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([1, LATE_ONE, true]);
    expect(r.notices.filter((n) => RIGHT_DATE_UNKNOWN.test(n))).toHaveLength(1);
    expect(rowOf(r.body)).toMatchObject({ acquiredViaRightUnconfirmed: true });
    expect(rowOf(r.body)).not.toHaveProperty("supplyingRightAcquisitionDate");
    const m = await runMenu(menuForm({ ...LATE, houses: [cand(), p(o)] }));
    expect([m.effectiveHouseCount, cExcluded(m)]).toEqual([1, true]);
    expect(m.notices.filter((n) => RIGHT_DATE_UNKNOWN.test(n))).toHaveLength(1);
  });

  it("VR-12 경위 미답 — 같다", async () => {
    const r = await runCalc(lateForm({ acquisitionOrigin: undefined }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([1, LATE_ONE, true]);
    expect(r.notices.filter((n) => RIGHT_DATE_UNKNOWN.test(n))).toHaveLength(1);
  });

  it("VR-13 (대조) 일반 취득 2024-01-01 — 후보 불성립", async () => {
    const r = await runCalc(lateForm({ acquisitionDate: "2024-01-01" }));
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, LATE_TWO, false]);
    // 2026.1.2. 전에 취득한 닫힌 행에는 표지를 싣지 않는다
    expect(rowOf(r.body)).not.toHaveProperty("acquiredViaRightUnconfirmed");
  });

  it("VR-14 VR-11을 다건(합산 계산)으로 — 명부 행이 단건과 같다", async () => {
    const f = lateForm({ acquisitionOrigin: "presale", rightAcquisitionDate: "2024-01-01" });
    const single = await runCalc(f);
    const body = JSON.parse(JSON.stringify(buildPropertyPayload(f))) as { houses: Obj[] };
    expect(rowOf(body)).toEqual(rowOf(single.body));
  });
});

describe("SR1225-44 양도 주택이 비교 주택일 때도 이미 양도 행에 실리는 권리 취득 사실로 비교한다(A3-V4 · 명부 행 VR-3과 같은 규칙)", () => {
  /** 삼척 양도 주택 — 2026-06-01 완공(후보 c보다 늦다). 2028-09-18 양도 */
  const SELL = { transferDate: "2028-09-18", price: "500000000" };
  const sellAsset = (o: Obj) => ({ acquisitionDate: "2026-06-01", fixedAcquisitionPrice: "300000000", regionCode: SAMCHEOK, addressJibun: "강원특별자치도 삼척시 남양동 1", ...o });
  const menuOf = (o: Obj) => runMenu(menuForm({ ...SELL, asset: sellAsset(o), houses: [cand()] }));

  it("VR-15 원조합원(기존주택 2010-01-01 · 주택 출자) — 후보 불성립(주택 수 1 → 2)", async () => {
    const m = await menuOf({ sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2010-01-01" });
    expect([m.effectiveHouseCount, cExcluded(m)]).toEqual([2, false]);
    expect(((m.body as unknown as { property: { houses: Obj[] } }).property.houses).find((h) => h.id === "selling")).toMatchObject({ originalMemberHouseAcquisitionDate: "2010-01-01" });
    // 계산기도 같은 주택 수 — 이 시료는 1세대1주택 판정으로 세액 0이라 주택 수만 바뀐다(0 → 0)
    const r = await runCalc(calcForm({ ...SELL, asset: sellAsset({ sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2010-01-01" }), houses: [cand()] }));
    expect([r.effectiveHouseCount, cExcluded(r), r.totalTax]).toEqual([2, false, 0]);
  });

  it("VR-16 상가·토지 출자 원조합원 · 관리처분계획 인가일 2024-01-01 — 후보 불성립", async () => {
    const m = await menuOf({ sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2024-01-01" });
    expect([m.effectiveHouseCount, cExcluded(m)]).toEqual([2, false]);
  });

  it("VR-17 상가·토지 출자 원조합원 · 인가일 없음 — 특례 유지 + 확인 필요(명부 행 VR-10과 같다)", async () => {
    const m = await menuOf({ sellingHouseRebuildKind: "original_member_non_house" });
    expect([m.effectiveHouseCount, cExcluded(m)]).toEqual([1, true]);
    expect(m.notices.filter((n) => RIGHT_DATE_UNKNOWN.test(n))).toHaveLength(1);
  });

  it("VR-18 (대조) 일반 취득 2026-06-01 — 후보 특례 유지 · 고지 없음", async () => {
    const m = await menuOf({});
    expect([m.effectiveHouseCount, cExcluded(m)]).toEqual([1, true]);
    expect(m.notices.join("\n")).not.toMatch(RIGHT_DATE_UNKNOWN);
  });
});
