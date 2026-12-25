/**
 * anchor — 산출세액 계산 단계의 근거 조문과 가산율 표기(폼 → ④ → route).
 *
 * SR1225-132: 근거를 가산율 유무가 아니라 세율 호(rateClause)로 고른다 — 비사업용 토지(§104①8호)는 「소득세법 §104 ①」,
 *   다주택 중과(§104⑦)는 「소득세법 §104 ⑦」. 재개발 완공 아파트 경로도 같은 조립 함수를 써서 가산율과 근거가 나온다.
 * SR1225-135: 가산율은 기본세율에 더하는 값이라 「(+중과 30%)」 대신 「(중과 30%p 포함)」으로 적는다(다건 화면과 같은 표기).
 * 세액은 바뀌지 않는다. 금액은 지방소득세 포함.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { NextRequest } from "next/server";
import { POST } from "@/app/api/calc/transfer/route";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { redevAptForm } from "../calc/_helpers/redev-one-house-route";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { otherHouse, regionForm } from "./_helpers/sr1225-region-form";

const GANGNAM = "1168010100";

async function run(f: TransferFormData) {
  const issues = [0, 1, 2, 3].flatMap((s) => collectStepIssues(s, f).map((i) => `${i.field}: ${i.message}`));
  if (issues.length > 0) throw new Error(`⑧ ${issues.join(" / ")}`);
  const body = JSON.parse(JSON.stringify(buildTransferTaxRequestBody(f)));
  const res = await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const json = (await res.json()) as any;
  if (res.status !== 200) throw new Error(`${res.status} ${JSON.stringify(json).slice(0, 400)}`);
  const r = json.data.result ?? json.data;
  const step = (r.steps as { label: string; formula: string; legalBasis?: string }[]).find((s) => s.label === "산출세액")!;
  return { totalTax: r.totalTax as number, rateClause: r.rateClause as string, step };
}

describe("SR1225-132 산출세액 단계의 근거 조문", () => {
  it("SR132-1 비사업용 나대지 2014-01-01 3억 → 2026-09-18 8억 — 세액 그대로 · §104 ① · 「중과 10%p 포함」", async () => {
    const land = {
      ...makeDefaultAsset(1), assetKind: "land", landNature: "land", isNonBusinessLand: true, acquisitionCause: "purchase",
      acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "300000000", actualSalePrice: "800000000", acquisitionArea: "300",
      transferArea: "300", standardPriceAtTransfer: "500000000", addressJibun: "경기도 테스트동 1",
    };
    const f = regionForm({ asset: {}, houses: [], transferDate: "2026-09-18" });
    const r = await run({ ...f, assets: [land] } as unknown as TransferFormData);
    expect([r.totalTax, r.rateClause]).toEqual([179_091_000, "104-1-8"]);
    expect(r.step.legalBasis).toBe("소득세법 §104 ①");
    expect(r.step.formula).toContain("× 세율 50% (중과 10%p 포함)");
  });
  it("SR132-2 재개발 완공 아파트 강남 3주택 · 2026-12-01 양도 — §104 ⑦ · 「중과 30%p 포함」", async () => {
    const r = await run(
      redevAptForm({
        count: "3",
        houses: [otherHouse("h1"), otherHouse("h2")] as unknown as HouseEntry[],
        assetOver: { regionCode: GANGNAM, addressJibun: "서울특별시 강남구 신사동 1", residenceInputMode: "direct", residencePeriods: [], standardPriceAtTransfer: "1500000000" },
        formOver: { transferDate: "2026-12-01", filingDate: "" },
      }),
    );
    // 세액은 고치기 전과 같다(실측 1,162,903,500 — 고치기 전 산식 「× 세율 75% - 누진공제 65,940,000」 · §104 ①)
    expect([r.totalTax, r.rateClause]).toEqual([1_162_903_500, "104-7-3"]);
    expect(r.step.legalBasis).toBe("소득세법 §104 ⑦");
    expect(r.step.formula).toBe("과세표준 1,497,500,000 × 세율 75% (중과 30%p 포함) - 누진공제 65,940,000");
  });
  /**
   * 검증 지적 B3-V3 — 파트별 세율 경로는 `rateClause`가 없어 `surchargeType`으로 근거를 고른다. 그 갈래를 지키는 시료다
   * (갈래를 지우면 근거가 「소득세법 §104 ①」로 바뀐다 — 실측).
   */
  it("SR132-3 토지·건물 별개 취득(건물 2014-01-01 · 토지 2025-12-01) 강남 3주택 명부 · 2026-09-18 양도 — rateClause 없음 · §104 ⑦", () => {
    const TD = new Date("2026-09-18");
    const house = (id: string) => ({
      id, acquisitionDate: new Date("2014-01-01"), officialPrice: 500_000_000, region: "capital", regionCode: GANGNAM,
      isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false,
    });
    const r = calculateTransferTax(
      baseTransferInput({
        transferDate: TD, acquisitionDate: new Date("2014-01-01"), landAcquisitionDate: new Date("2025-12-01"),
        transferPrice: 1_000_000_000, acquisitionPrice: 500_000_000, expenses: 0,
        landTransferPrice: 600_000_000, buildingTransferPrice: 400_000_000,
        landStandardPriceAtTransfer: 600_000_000, buildingStandardPriceAtTransfer: 400_000_000,
        landAcquisitionPrice: 300_000_000, buildingAcquisitionPrice: 200_000_000,
        landAcqMode: "actual", buildingAcqMode: "actual", isSeparateAcquisition: true,
        isOneHousehold: true, householdHousingCount: 3, isRegulatedArea: true, wasRegulatedAtAcquisition: true, residencePeriodMonths: 0,
        houses: [house("selling"), house("h2"), house("h3")], sellingHouseId: "selling",
      } as Parameters<typeof baseTransferInput>[0]),
      loadFallbackTransferRates(TD),
    );
    const step = r.steps.find((s) => s.label === "산출세액")!;
    expect([r.totalTax, r.rateClause, r.surchargeType]).toEqual([356_741_000, undefined, "multi_house_3plus"]);
    expect(step.formula).toContain("파트별 세율(소득세법 §104⑤2호)");
    expect(step.legalBasis).toBe("소득세법 §104 ⑦");
  });
});

describe("SR1225-135 가산율 표기 「%p」", () => {
  it("SR135-1 강남 3주택 2014-01-01 5억 → 2026-09-18 10억 — 세액 그대로 · 「(중과 30%p 포함)」", async () => {
    const r = await run(
      regionForm({
        asset: { regionCode: GANGNAM, addressJibun: "서울특별시 강남구 신사동 1", acquisitionDate: "2014-01-01", fixedAcquisitionPrice: "500000000", actualSalePrice: "1000000000" },
        houses: [otherHouse("h2"), otherHouse("h3")],
        transferDate: "2026-09-18",
      }),
    );
    expect([r.totalTax, r.rateClause]).toEqual([354_541_000, "104-7-3"]);
    expect(r.step.formula).toBe("과세표준 497,500,000 × 세율 70% (중과 30%p 포함) - 누진공제 25,940,000");
    expect(r.step.legalBasis).toBe("소득세법 §104 ⑦");
  });
});
