/**
 * anchor(폼 → ⑧ → ④ → ⑫ → Route → 엔진) — 겸용주택 3-시점 환산(§164⑦)의 주택건물 기준시가 3칸은 필수다.
 * 비우면 ④가 0원으로 보내 막힘 없이 틀린 세액이 나왔다(결정세액 290,605,460 → 취득시 306,878,757 · 최초공시일 272,298,000 · 양도시 283,631,189).
 *
 * 시료: 매매 환산 · 취득 2000-01-01 · 최초공시 2005-04-30 2억 · 양도 2024-03-01 15억(주택분 7.5억) · 주택부수토지 100㎡ · 세율은 mock.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { allIssues } from "./_helpers/redev-one-house-route";
import { captureBody } from "./_helpers/redev-one-house-route";
import { postTransfer } from "./_helpers/redev-one-house-route";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const asset = (over: Loose = {}): AssetForm =>
  ({
    ...makeDefaultAsset(1), assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2000-01-01", isMixedUseHouse: true,
    addressJibun: "서울특별시 용산구 보광동 1", actualSalePrice: "1500000000",
    residentialFloorArea: "100", nonResidentialFloorArea: "100", mixedUseTotalLandArea: "200", buildingFootprintArea: "100",
    mixedTransferHousingPrice: "600000000", mixedTransferLandPricePerSqm: "5000000", mixedTransferCommercialBuildingPrice: "100000000",
    mixedAcqLandPricePerSqm: "1000000", mixedAcqCommercialBuildingPrice: "50000000",
    mixedIsMetropolitanArea: true, mixedBuildingUnit: "dong", mixedCommercialBaseArea: "99999",
    useEstimatedAcquisition: true, usePreHousingDisclosure: true, phdHousingType: "individual",
    phdFirstDisclosureDate: "2005-04-30", phdFirstDisclosureHousingPrice: "200000000",
    phdLandPricePerSqmAtAcq: "1000000", phdLandPricePerSqmAtFirst: "1400000",
    phdBuildingStdPriceAtAcq: "40000000", phdBuildingStdPriceAtFirst: "45000000", phdBuildingStdPriceAtTransfer: "100000000",
    ...over,
  }) as unknown as AssetForm;
const form = (over: Loose = {}): TransferFormData =>
  ({
    ...createDefaultTransferFormData(), assets: [asset(over)], transferDate: "2024-03-01", filingDate: "2024-05-31", contractTotalPrice: "1500000000",
    isOneHousehold: false, householdHousingCount: "2", householdNoPresaleRightsConfirmed: true,
  }) as unknown as TransferFormData;
/** 자산 단계(0단계) 오류만 — 세대 주택 수 확인은 이 시험의 대상이 아니다 */
const issues = (over: Loose = {}) => (allIssues(form(over)) as Loose[]).filter((i) => i.step === 0);
const send = async (over: Loose = {}) => postTransfer((await captureBody(form(over))) as never);
const find = (o: unknown, k: string): any => { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!o || typeof o !== "object") return undefined;
  if (k in o) return (o as Loose)[k];
  for (const v of Object.values(o)) {
    const x = find(v, k);
    if (x !== undefined) return x;
  }
  return undefined;
};

const FIELDS = [
  ["phdBuildingStdPriceAtAcq", "취득시"],
  ["phdBuildingStdPriceAtFirst", "최초공시일"],
  ["phdBuildingStdPriceAtTransfer", "양도시"],
] as const;
const BLANKS = FIELDS.flatMap(([f, w]) => ["", "0"].map((v) => [f, v, w] as const));

describe("겸용주택 3-시점 환산 — 주택건물 기준시가 필수", () => {
  it("세 칸을 채우면 막지 않고 손계산과 같다", async () => {
    expect(issues()).toEqual([]);
    const r = await send();
    expect(r.status).toBe(200);
    const h = find(r.json, "housingPart") as Loose;
    // 취득당시 주택가액 = 2억 × (1억 + 4천만) ÷ (1.4억 + 4.5천만) = 151,351,351 → 7.5억 × 151,351,351 ÷ 6억
    expect(h.estimatedAcquisitionPrice).toBe(189_189_188);
    // 양도시 토지 5억 : 건물 1억
    expect([h.landTransferPrice, h.buildingTransferPrice]).toEqual([625_000_000, 125_000_000]);
    expect(find(r.json, "determinedTax")).toBe(290_605_460);
  });

  it.each(BLANKS)("%s = 「%s」 → 그 칸으로 보내고, 서버도 400", async (field, value, word) => {
    const hit = issues({ [field]: value });
    expect(hit.map((i) => i.field)).toEqual([field]);
    expect(hit[0].message).toContain(`${word} 주택건물 기준시가를 입력하세요`);
    const r = await send({ [field]: value });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toContain("preHousingDisclosure");
  });

  it("환산을 끄면 이 세 칸을 요구하지 않는다", () => {
    const blank = Object.fromEntries(FIELDS.map(([f]) => [f, ""]));
    const fields = issues({ ...blank, usePreHousingDisclosure: false }).map((i) => i.field);
    for (const [f] of FIELDS) expect(fields).not.toContain(f);
  });

  it.each(FIELDS)("상속받은 겸용주택의 부담부증여도 같다 — %s", (field) => {
    const bg = {
      acquisitionCause: "inheritance", inheritanceStartDate: "2000-01-01", decedentAcquisitionDate: "1990-01-01", useEstimatedAcquisition: false,
      transferType: "burdened_gift", bgValuationMode: "sangjeungbeop_market", bgMarketValueAtTransfer: "1500000000", bgMortgageDebtAmount: "600000000",
      bgLendingDepositTotal: "0", bgDonorRelation: "lineal_descendant", bgHousingAppraisalDeclared: "none", bgMortgageAttribution: "unallocated", bgAcquisitionMethod: "",
    };
    expect(issues(bg).map((i) => i.field)).not.toContain(field);
    expect(issues({ ...bg, [field]: "" }).map((i) => i.field)).toContain(field);
  });
});
