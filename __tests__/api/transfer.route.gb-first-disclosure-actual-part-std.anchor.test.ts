/**
 * ⑫ route — §99-164-10 최초공시가 실리면 **실가 파트의 취득시 기준시가도 필수**다 (F-1).
 *
 * 폼 → ④ `callTransferTaxAPI` 본문 → route POST. 계산기 UI가 아닌 직접 호출(다른 클라이언트·구형 저장값)도
 * 환산주택가격 분자의 한 항이 0으로 도달하지 못하게 서버가 막는다.
 * 클라이언트 쪽 anchor: `__tests__/calc/gb-first-disclosure-actual-part-std.anchor.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { POST } from "@/app/api/calc/transfer/route";
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { allIssues, captureBody } from "../calc/_one-house-pr3a-calc-route";
import { GB_SAMPLES, T, asset, form } from "../components/_helpers/gb-bundled-blocks-fixtures";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates() as never);
});

const INH = GB_SAMPLES.INH[0][0];
const HALF = { ownershipNumerator: "50", ownershipDenominator: "100" };
/** 분리 ON · 토지 환산 + 건물 실가 (2010 매매). */
const LAND_EST_BUILDING_ACTUAL: Partial<AssetForm> = {
  acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", hasSeperateLandAcquisitionDate: true,
  landAcquisitionDate: "2005-05-01", acquisitionDate: "2010-05-01", landAcqMode: "estimated", buildingAcqMode: "actual",
  useEstimatedAcquisition: false, buildingAcquisitionPrice: "200000000",
};
const PURCHASE_EST: Partial<AssetForm> = {
  acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", hasSeperateLandAcquisitionDate: false,
  landAcquisitionDate: "2010-05-01", acquisitionDate: "2010-05-01", landAcqMode: "estimated", buildingAcqMode: "estimated",
  useEstimatedAcquisition: true,
};
const FD: Partial<AssetForm> = {
  gbHasFirstDisclosure: true, gbFirstDisclosurePrice: "300000000",
  gbFirstDisclosureLandPricePerSqm: "3000000", gbFirstDisclosureBuildingStdPrice: "25000000",
};

type Valuation = Record<string, unknown>;
async function post(body: unknown) {
  const res = await POST(
    new NextRequest("http://localhost/api/calc/transfer", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { status: res.status, json: (await res.json()) as any };
}
const bodyOf = async (f: TransferFormData) => JSON.parse(JSON.stringify(await captureBody(f)));
const fieldErrors = (j: { error?: { fieldErrors?: Record<string, string[]> } }) => Object.keys(j.error?.fieldErrors ?? {});

describe("단건 — 토지 환산 + 건물 실가 + 최초공시 ON", () => {
  const f = () => form(T, [asset(1, INH, LAND_EST_BUILDING_ACTUAL, FD)]);

  it("대조군: 값이 다 있으면 ⑧ 0건 · 200 · 최초공시가 실린다", async () => {
    expect(allIssues(f())).toEqual([]);
    const b = await bodyOf(f());
    expect(b.generalBuildingValuation.hasFirstDisclosure).toBe(true);
    expect(typeof b.generalBuildingValuation.acquisitionBuildingStdPrice).toBe("number");
    expect((await post(b)).status).toBe(200);
  });

  it("실가 파트(건물) 취득시 기준시가가 빠지면 400", async () => {
    const b = await bodyOf(f());
    delete (b.generalBuildingValuation as Valuation).acquisitionBuildingStdPrice;
    const r = await post(b);
    expect(r.status).toBe(400);
    expect(fieldErrors(r.json)).toContain("generalBuildingValuation.acquisitionBuildingStdPrice");
  });

  it("최초공시를 함께 지우면(OFF) 종전대로 통과한다 — 실가 파트 값은 요구하지 않는다", async () => {
    const b = await bodyOf(f());
    const v = b.generalBuildingValuation as Valuation;
    delete v.acquisitionBuildingStdPrice;
    for (const k of ["hasFirstDisclosure", "firstDisclosurePrice", "firstDisclosureLandStdPrice", "firstDisclosureBuildingStdPrice"]) delete v[k];
    const r = await post(b);
    expect(fieldErrors(r.json)).not.toContain("generalBuildingValuation.acquisitionBuildingStdPrice");
  });
});

describe("지분 분할 — 환산 지분(토지 환산 + 건물 실가)에서도 같다", () => {
  const f = () => form(T, [asset(1, INH, FD, HALF), asset(2, INH, LAND_EST_BUILDING_ACTUAL, HALF)]);

  it("대조군: ⑧ 0건 · 200", async () => {
    expect(allIssues(f())).toEqual([]);
    expect((await post(await bodyOf(f()))).status).toBe(200);
  });

  it("그 지분의 실가 파트 취득시 기준시가가 빠지면 400 (지분 경로 ⑫)", async () => {
    const b = await bodyOf(f());
    const shares = b.generalBuildingShares as { valuation: Valuation }[];
    expect(shares[1].valuation.hasFirstDisclosure).toBe(true);
    delete shares[1].valuation.acquisitionBuildingStdPrice;
    const r = await post(b);
    expect(r.status).toBe(400);
    expect(fieldErrors(r.json)).toContain("generalBuildingShares.1.valuation.acquisitionBuildingStdPrice");
  });

  it("⑧: 둘째 지분의 건물 취득시 기준시가를 비우면 폼 단계에서 차단한다 (주 자산 플래그가 물건-수준으로 적용)", () => {
    const g = form(T, [
      asset(1, INH, FD, HALF),
      asset(2, INH, LAND_EST_BUILDING_ACTUAL, HALF, { gbAcqBuildingValue: "" }),
    ]);
    expect(allIssues(g).join("\n")).toMatch(/취득시 건물기준시가/);
  });

  it("⑧ 대조군: 같은 지분이 최초공시 OFF면 차단하지 않는다", () => {
    const g = form(T, [
      asset(1, INH, HALF),
      asset(2, INH, LAND_EST_BUILDING_ACTUAL, HALF, { gbAcqBuildingValue: "" }),
    ]);
    expect(allIssues(g).join("\n")).not.toMatch(/취득시 건물기준시가/);
  });
});

describe("지분 분할 — 실가 두 파트 지분은 최초공시가 있어도 영향 없다 (FD 4칸이 실리지 않는다)", () => {
  it("환산 지분 + 환산 지분(주 자산 최초공시 ON) → 200 · ⑧ 0건", async () => {
    const f = form(T, [asset(1, INH, FD, HALF), asset(2, INH, PURCHASE_EST, HALF)]);
    expect(allIssues(f)).toEqual([]);
    expect((await post(await bodyOf(f))).status).toBe(200);
  });
});
