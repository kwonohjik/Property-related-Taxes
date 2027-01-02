/**
 * anchor PR12-1 (⑧ · ⑫ · ④⑬) — 2028.1.1. 이후 양도는 **모든 주택**이 거주기간을 밝혀야 계산한다.
 *
 * 근거: 「소득세법」 §95②(법률 제22151호, 2029.1.1. 시행본) 주택 표1 = 거주 연 2%(최대 30%), 보유분 없음.
 *
 * 시료: 함께 양도 2주택(비조정 — 중과 아님), 각 양도 10억 · 취득 5억 · 2014-01-01 취득, 2029-06-01 양도, 1세대 2주택.
 *   손계산: 거주 10년 → 표1 20% → 장특 1억 / 거주 0년 → 0% → 0원.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";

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
import { POST } from "@/app/api/calc/transfer/route";
import { callTransferTaxAPI } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { propertySchema, propertyItemSchema } from "@/lib/api/transfer-tax-schema";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-property-payload";
import { burdenedGiftTransferError } from "@/components/calc/gift-tax-form-validate-burdened";
import { toTransferFormPatch } from "@/lib/calc/one-house-judgment-handoff";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { RESIDENCE_DECLARATION_MESSAGE, isResidenceDeclarationSubject } from "@/lib/tax-engine/lthd-residence-declaration";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(loadFallbackTransferRates(new Date("2029-06-01")) as never);
});
afterEach(() => vi.unstubAllGlobals());

type Asset = ReturnType<typeof makeDefaultAsset>;

const house = (n: number, over: Partial<Asset> = {}): Asset =>
  ({
    ...makeDefaultAsset(n),
    assetKind: "housing",
    acquisitionCause: "purchase",
    acquisitionDate: "2014-01-01",
    actualSalePrice: "1,000,000,000",
    fixedAcquisitionPrice: "500,000,000",
    addressJibun: `경기도 성남시 중원구 중앙동 ${n}`,
    ...over,
  }) as Asset;

const residedTenYears: Partial<Asset> = { residenceInputMode: "direct", residencePeriods: [], residencePeriodMonthsAsset: "120" };
const declaredNone: Partial<Asset> = { residenceInputMode: "direct", residencePeriods: [], noResidenceDeclared: true };

function twoHouses(second: Partial<Asset>, transferDate = "2029-06-01"): TransferFormData {
  return {
    ...createDefaultTransferFormData(),
    transferDate,
    filingDate: "2029-08-31",
    contractTotalPrice: "2000000000",
    bundledSaleMode: "actual",
    assets: [house(1, residedTenYears), house(2, second)],
    houses: [],
    presaleRights: [],
    householdNoOtherHousesConfirmed: true,
    householdNoPresaleRightsConfirmed: true,
    isOneHousehold: false,
    householdHousingCount: "1",
  } as unknown as TransferFormData;
}

const declarationIssues = (form: TransferFormData) => collectStepIssues(1, form).filter((i) => i.message.includes(RESIDENCE_DECLARATION_MESSAGE));

async function call(form: TransferFormData) {
  const bodies: Record<string, unknown>[] = [];
  const statuses: number[] = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    bodies.push(JSON.parse(init.body) as Record<string, unknown>);
    const res = await POST(new NextRequest(`http://localhost${url}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: init.body }));
    statuses.push(res.status);
    return res;
  });
  const result = await callTransferTaxAPI(form).catch((e: Error) => e);
  return { result, body: bodies[0], status: statuses[0] };
}

const post = async (body: unknown) =>
  (await POST(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }))).status;

type Aggregated = { properties: { longTermHoldingDeduction: number }[] };
const deductions = (r: unknown) => (r as { aggregated: Aggregated }).aggregated.properties.map((p) => p.longTermHoldingDeduction);

describe("PR12-1 함께 양도 2주택 — 2029 거주 10년 / 0년", () => {
  it("둘째 카드가 거주를 밝히지 않으면 ⑧이 막고 ⑫도 400", async () => {
    const form = twoHouses({});
    expect(declarationIssues(form)).toEqual([expect.objectContaining({ assetIndex: 1 })]);
    const { status } = await call(form);
    expect(status).toBe(400);
  });

  it("「거주한 적 없음」이면 통과 — 공제 20% / 0%, 둘째 카드의 거주가 본문에 실린다", async () => {
    const form = twoHouses(declaredNone);
    expect(collectStepIssues(1, form)).toEqual([]);
    const { result, body, status } = await call(form);
    expect(status).toBe(200);
    expect((body.companionAssets as Record<string, unknown>[])[0]).toMatchObject({ residencePeriodMonths: 0, noResidenceDeclared: true });
    expect(deductions(result)).toEqual([100_000_000, 0]);
  });

  it("둘째 카드의 거주 구간은 그 카드 것으로 계산한다", async () => {
    const form = twoHouses({ residenceInputMode: "interval", residencePeriods: [{ moveInDate: "2014-01-01", moveOutDate: "2018-12-31" }] });
    expect(collectStepIssues(1, form)).toEqual([]);
    const { result, body } = await call(form);
    expect((body.companionAssets as Record<string, unknown>[])[0].residencePeriodMonths).toBe(60);
    expect(deductions(result)).toEqual([100_000_000, 50_000_000]);
  });

  it("2027.12.31.까지는 요구하지 않고 본문도 그대로다 / 2028.1.1.부터 요구한다", async () => {
    const before = twoHouses({}, "2027-12-31");
    expect(declarationIssues(before)).toEqual([]);
    const { body, status } = await call(before);
    expect(status).toBe(200);
    expect((body.companionAssets as Record<string, unknown>[])[0].residencePeriodMonths).toBeUndefined();
    expect(declarationIssues(twoHouses({}, "2028-01-01"))).toHaveLength(1);
  });

  it("단건 — 1세대1주택이 아닌 주택도 요구한다(빈 구간 1개 기본값 포함)", async () => {
    const form = { ...twoHouses({}), assets: [house(1)], contractTotalPrice: "1000000000" } as TransferFormData;
    expect(collectStepIssues(1, form).map((i) => i.message)).toEqual([RESIDENCE_DECLARATION_MESSAGE]);
    const { body, status } = await call(form);
    expect(status).toBe(400);
    expect(await post({ ...body, noResidenceDeclared: true })).toBe(200);
  });

  it("판정 메뉴가 같이 쓰는 스키마(propertySchema)는 요구하지 않고, 다건 항목 스키마는 요구한다", async () => {
    const { body } = await call({ ...twoHouses({}), assets: [house(1)], contractTotalPrice: "1000000000" } as TransferFormData);
    expect(propertySchema.safeParse(body).success).toBe(true);
    const item = propertyItemSchema.safeParse({ ...body, propertyId: "p1", propertyLabel: "건 1" });
    expect(item.error?.issues.map((i) => i.message)).toContain(RESIDENCE_DECLARATION_MESSAGE);
  });

  it("술어 — 상가·토지·다른 세대 건물의 토지·승계 입주권·미등기는 묻지 않는다", () => {
    const base = { transferDate: "2029-06-01" };
    expect(isResidenceDeclarationSubject({ ...base, propertyType: "housing" })).toBe(true);
    expect(isResidenceDeclarationSubject({ ...base, propertyType: "mixed-use-house" })).toBe(true);
    expect(isResidenceDeclarationSubject({ ...base, propertyType: "right_to_move_in", originalAssetType: "housing" })).toBe(true);
    for (const f of [
      { propertyType: "building" },
      { propertyType: "land" },
      { propertyType: "presale_right" },
      { propertyType: "housing", isUnregistered: true },
      { propertyType: "housing", selfOwns: "land_only", buildingOwnerSameHousehold: false },
      { propertyType: "right_to_move_in", isSuccessorRight: true },
      { propertyType: "right_to_move_in", originalAssetType: "land" },
    ])
      expect(isResidenceDeclarationSubject({ ...base, ...f }), JSON.stringify(f)).toBe(false);
  });
});

describe("부담부증여 · 판정 메뉴 인계", () => {
  const item = (residencePeriodMonths: number | undefined) =>
    ({
      id: "1",
      category: "real_estate_apartment",
      standardPrice: 800_000_000,
      assumedDebtForGift: 500_000_000,
      burdenedGiftTransferTax: { acquisitionDate: "2014-01-01", standardPriceAtAcquisition: 300_000_000, residencePeriodMonths },
    }) as unknown as Parameters<typeof buildGiftBurdenedTransferBody>[0];
  const form = (giftDate: string) => ({ giftDate }) as unknown as Parameters<typeof buildGiftBurdenedTransferBody>[1];

  it("④ 거주 0을 직접 적은 2028+ 주택만 「거주한 적 없음」을 싣는다", () => {
    expect(buildGiftBurdenedTransferBody(item(0), form("2028-01-01")).noResidenceDeclared).toBe(true);
    expect(buildGiftBurdenedTransferBody(item(undefined), form("2028-01-01")).noResidenceDeclared).toBeUndefined();
    expect(buildGiftBurdenedTransferBody(item(0), form("2027-12-31")).noResidenceDeclared).toBeUndefined();
  });

  it("판정 메뉴의 거주 입력은 계산기로 이어진다", () => {
    const judgment = { ...createInitialOneHouseJudgmentForm(), transferDate: "2029-06-01", assets: [house(1, residedTenYears)] };
    const patch = toTransferFormPatch(judgment);
    expect(patch.assets![0]).toMatchObject({ residenceInputMode: "direct", residencePeriodMonthsAsset: "120" });
    expect(declarationIssues({ ...createDefaultTransferFormData(), ...patch } as TransferFormData)).toEqual([]);
  });
});

describe("④⑧ 단건 · 다건 본문과 증여 마법사 ⑧ · 입주권", () => {
  const single = (over: Partial<Asset>) => ({ ...twoHouses({}), assets: [house(1, over)], contractTotalPrice: "1000000000" }) as TransferFormData;

  it("「거주한 적 없음」은 단건 ④와 다건 ④가 본문에 싣는다(빠지면 ⑧ 통과 뒤 ⑫ 400)", async () => {
    const { body, status } = await call(single(declaredNone));
    expect(status).toBe(200);
    expect(body.noResidenceDeclared).toBe(true);
    expect((buildPropertyPayload(single(declaredNone)) as Record<string, unknown>).noResidenceDeclared).toBe(true);
  });

  it("증여 마법사 ⑧ — 2028+ 주택의 거주 빈칸은 막고 0은 통과, 2027년은 묻지 않는다", () => {
    const error = (giftDate: string, residencePeriodMonths: number | undefined) =>
      burdenedGiftTransferError({
        giftDate,
        giftItems: [{
          id: "1", name: "집", category: "real_estate_apartment", standardPrice: 800_000_000, assumedDebtForGift: 500_000_000,
          burdenedGiftTransferTax: { acquisitionDate: "2014-01-01", standardPriceAtAcquisition: 300_000_000, householdHousingCount: 2, residencePeriodMonths },
        }],
      } as unknown as Parameters<typeof burdenedGiftTransferError>[0]) ?? "";
    expect(error("2028-01-01", undefined)).toContain(RESIDENCE_DECLARATION_MESSAGE);
    expect(error("2028-01-01", 0)).not.toContain(RESIDENCE_DECLARATION_MESSAGE);
    expect(error("2027-12-31", undefined)).not.toContain(RESIDENCE_DECLARATION_MESSAGE);
  });

  it("입주권의 종전주택 거주(판정 메뉴에서 넘겨받은 값)가 있으면 다시 묻지 않는다", () => {
    const right = (redevPriorHouseResidenceMonths: string) =>
      single({ assetKind: "redevelopment_apt", redevSubject: "right", redevPriorHouseResidenceMonths });
    expect(declarationIssues(right(""))).toHaveLength(1);
    expect(declarationIssues(right("60"))).toEqual([]);
  });
});
