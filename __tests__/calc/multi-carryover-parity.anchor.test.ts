/**
 * anchor(④·⑧·⑫·⑭ 다건) — 배우자등 이월과세(소득세법 §97의2) 자산을 연간 합산에 넣을 수 있다
 * (계획서 `docs/00-pm/multi-carryover-bg-gb-shares.plan.md` 트랙 CO · Q-1 a).
 *
 * 합산 엔진은 이월과세를 이미 계산한다 — 단건 route가 만든 엔진 입력을 그대로 넣으면 단건과 같았다(계획서 §2:
 * 155,166,000 · 시나리오 A). 막던 것은 ⑧·⑫와 ④·⑭의 `carryoverTaxation` 배관뿐이었다.
 *
 * 연간 합산은 확정신고 1건이라 §97의2②3호 비교가 **그 해 전체 결정세액**으로 한다(§92③2호 — memory
 * `project_transfer_carryover_filing_unit_scope`). 그래서 다른 자산과 함께면 단건과 채택 시나리오가 **갈릴 수 있고
 * 그것이 정상이다** — CO-3이 그 시료(엔진 N1-01과 같은 물건)를 고정한다.
 *
 * 당초 증여 때 인수한 채무 부분(매입분 · CO-4a 트랙 CO-DEBT)도 단건과 같다 — 집계가 조각으로 나누고, 예정신고 세액은 카드 1장짜리 집계로 한다.
 * 파트 이월과세(토지만·건물만·증여자 분리 · CO-4c · 트랙 CO-PART · Q-4 b)도 1건은 단건과 같다 — 파트 A/B는 엔진이 그 자산의 결정세액으로 정하므로
 * 다른 자산과 함께 신고하면 «확인 필요»를 싣는다(연간 합산의 다른 이월과세는 그 해 전체 결정세액으로 비교).
 * 일반건물 이월과세는 트랙 G 펼침이 단건과 같은 카드로 옮겨 막지 않는다(CO-5).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeMockRates } from "../tax-engine/_helpers/mock-rates";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { validateMultiSupportedMode } from "@/lib/calc/multi-transfer-tax-validate";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import {
  MULTI_SPLIT_CARRYOVER_ASSET_SCOPE_NOTICE,
} from "@/lib/calc/multi-transfer-support-messages";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { CarryoverTaxationForm } from "@/lib/stores/calc-wizard-asset-carryover";
import { runSingle, buildMultiBody, postMulti } from "./_helpers/single-multi-route-parity";
import { groupMultiResultRows } from "@/components/calc/results/transfer/multi-result-groups";
import { aForm } from "./_helpers/split-carryover-a-form";
import { bForm } from "./_helpers/split-carryover-b-form";
import { cForm } from "./_helpers/split-carryover-c-form";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates());
});

type Obj = Record<string, unknown>;

function form(asset: Partial<AssetForm>, over: Obj = {}): TransferFormData {
  const f = createDefaultTransferFormData();
  Object.assign(f, {
    transferDate: "2024-06-01", isOneHousehold: false, residencePeriodMonths: "0", contractTotalPrice: "1000000000",
    householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: true, ...over,
  });
  f.assets = [{ ...makeDefaultAsset(1), ...asset } as AssetForm];
  return f;
}

const carryover = (over: Partial<CarryoverTaxationForm> = {}): CarryoverTaxationForm => ({
  ...CARRYOVER_DEFAULTS,
  giftRegistryDate: "2021-06-01",
  donorAcquisitionDate: "2005-01-01",
  donorAcquisitionPrice: "300000000",
  useEstimatedAcquisition: false,
  giftTaxAmount: "60000000",
  donorCapitalExpenditure: "40000000",
  giftDateValuation: "600000000",
  donorRelation: "spouse",
  donorSameHousehold: "no",
  ...over,
});

/** 배우자 증여 주택(계획서 §2 시료) — 단건 155,166,000 · 시나리오 A. */
const CO_HOUSE: Partial<AssetForm> = {
  assetKind: "housing", acquisitionCause: "carryover_gift", acquisitionDate: "2021-06-01", actualSalePrice: "1000000000",
  standardPriceAtTransfer: "800000000", addressJibun: "테스트 3", regionCode: "2826010100", carryover: carryover(),
};

/** 같은 해 나중에 양도한 아파트(단건 87,373,000). */
const APT = form(
  { assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2018-02-01", actualSalePrice: "900000000", fixedAcquisitionPrice: "600000000", addressJibun: "테스트 2", regionCode: "2826010100" },
  { contractTotalPrice: "900000000", transferDate: "2024-09-01" },
);

async function single(f: TransferFormData) {
  const s = await runSingle(f);
  expect(s.status, JSON.stringify(s.json).slice(0, 400)).toBe(200);
  return s;
}
async function multi(forms: TransferFormData[]) {
  const m = await postMulti(await buildMultiBody(forms));
  expect(m.status, JSON.stringify(m.json).slice(0, 400)).toBe(200);
  return m;
}
const adopted = (p: Obj | undefined) => (p?.carryoverTaxationDetail as { adoptedScenario?: string } | undefined)?.adoptedScenario;

describe("다건 — 배우자등 이월과세(§97의2)", () => {
  it("[CO-0] ⑧ — 자산 단위 이월과세는 막지 않는다", () => {
    expect(validateMultiSupportedMode(form(CO_HOUSE))).toBeNull();
  });

  it("[CO-0b] ④ — 다건 페이로드의 `carryoverTaxation`이 단건 ④와 같다", async () => {
    const f = form(CO_HOUSE);
    const s = await single(f);
    expect((buildPropertyPayload(f) as Obj).carryoverTaxation).toEqual(s.body.carryoverTaxation);
  });

  it("[CO-1] 🔴 1건 — 단건과 같은 세액 · 같은 채택 시나리오(155,166,000 · A)", async () => {
    const f = form(CO_HOUSE);
    const s = await single(f);
    const m = await multi([f]);
    expect(s.totalTax).toBe(155_166_000);
    expect(m.totalTax).toBe(s.totalTax);
    expect(adopted(m.props[0])).toBe("A");
    expect(adopted(m.props[0])).toBe(adopted(s.r as Obj));
  }, 60_000);

  it("[CO-2] 🔴 아파트와 함께 — 이월과세 자산 양도차익 그대로 · 신고단위 비교 근거가 실린다", async () => {
    const m = await multi([form(CO_HOUSE), APT]);
    expect(m.props[0].transferGain).toBe(600_000_000);
    // 자산 단위 이월과세는 그 해 전체로 비교한다 — 파트 이월과세 고지(그 자산 기준)를 싣지 않는다(CO-4c 짝)
    expect((m.json.data as Obj).warnings).not.toContain(MULTI_SPLIT_CARRYOVER_ASSET_SCOPE_NOTICE);
    expect(adopted(m.props[0])).toBe("A");
    expect((m.props[0].carryoverTaxationDetail as Obj).filingUnitComparison).toEqual({
      determinedTaxWithCarryover: 250_290_000,
      determinedTaxWithout: 231_810_000,
    });
    expect(m.totalTax).toBe(275_319_000);
  }, 60_000);

  it("[CO-3] 신고단위 비교는 단건과 갈릴 수 있다 — 토지 이월과세(증여 9개월 전) + 장기 보유 토지: 단건 B · 합산 A", async () => {
    const coLand = form(
      {
        assetKind: "land", acquisitionCause: "carryover_gift", acquisitionDate: "2025-09-01", actualSalePrice: "1000000000",
        addressJibun: "테스트 5", regionCode: "2826010100",
        carryover: carryover({ giftRegistryDate: "2025-09-01", donorAcquisitionDate: "2010-01-01", donorAcquisitionPrice: "100000000", giftTaxAmount: "0", donorCapitalExpenditure: "", giftDateValuation: "500000000" }),
      },
      { transferDate: "2026-06-01" },
    );
    const longLand = form(
      { assetKind: "land", acquisitionCause: "purchase", acquisitionDate: "2012-03-01", actualSalePrice: "1000000000", fixedAcquisitionPrice: "500000000", addressJibun: "테스트 6", regionCode: "2826010100" },
      { transferDate: "2026-06-01" },
    );
    const s = await single(coLand);
    const m = await multi([coLand, longLand]);
    expect(adopted(s.r as Obj)).toBe("B");
    expect(adopted(m.props[0])).toBe("A");
  }, 60_000);

  /**
   * 일반건물 이월과세 — 값은 `generalBuildingValuation` 안(`landCarryoverTaxation`·`buildingCarryoverTaxation`)에 실리고 트랙 G 펼침
   * (`multi-gb-expansion.ts`)이 단건과 같은 카드로 옮긴다. 「건물만」은 트랙 G 머지 뒤부터 이미 열려 있었다(실측 단건 = 다건).
   * 증여자 취득가액(1천만)을 매매 건물 취득가액(1억)과 다르게 둬야 이월과세가 세액을 움직인다(같으면 A가 매매와 같아 판별력 0).
   */
  it("[CO-5] 일반건물 — 전체 이월과세 276,243,000 · 건물만 247,137,000(매매 218,031,000) · 단건과 같다", async () => {
    const gbCo = carryover({ donorAcquisitionPrice: "10000000", giftTaxAmount: "0", donorCapitalExpenditure: "", giftDateValuation: "300000000" });
    const GB: Partial<AssetForm> = {
      assetKind: "general_building", acquisitionCause: "purchase", gbBuildingAcquisitionCause: "purchase", acquisitionDate: "2009-03-01",
      useEstimatedAcquisition: false, landAcqMode: "actual", buildingAcqMode: "actual", gbLandArea: "100", gbBuildingArea: "200",
      gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000",
      gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000", gbZoneType: "general_residential", actualSalePrice: "1000000000",
      addressJibun: "테스트 7", regionCode: "2826010100", fixedAcquisitionPrice: "200000000", landAcquisitionPrice: "100000000", buildingAcquisitionPrice: "100000000",
    } as Partial<AssetForm>;
    const cases: [Partial<AssetForm>, number][] = [
      [{ ...GB, acquisitionCause: "carryover_gift", gbBuildingAcquisitionCause: "carryover_gift", acquisitionDate: "2021-06-01", carryover: gbCo } as Partial<AssetForm>, 276_243_000],
      [{ ...GB, gbBuildingAcquisitionCause: "carryover_gift", buildingCarryover: gbCo, gbBuildingAcquisitionDate: "2021-06-01" } as Partial<AssetForm>, 247_137_000],
      [GB, 218_031_000],
    ];
    for (const [asset, tax] of cases) {
      const f = form(asset);
      expect(validateMultiSupportedMode(f)).toBeNull();
      const s = await runSingle(f);
      expect(s.status).toBe(200);
      const m = await multi([f]);
      expect(((s.json.data as Obj).aggregated as Obj).totalTax).toBe(tax);
      expect(m.totalTax).toBe(tax);
    }
  }, 60_000);
});

describe("다건 — 이월과세 하위 모드: 채무 인수분(연다) · 파트 이월과세(⑧·⑫ 같은 문구로 막는다)", () => {
  it("[CO-4a] 🔴 채무 인수분(매입분) — 단건과 같은 세액·조각 · 무신고 가산세 1회(조각마다 아님) · 아파트와 함께", async () => {
    // A 채택(채무 1억 — 증여분·매입분 두 조각) · B 채택(채무 3억 — 조각 없음)
    const cases: Array<[string, number, number, string, number]> = [
      ["100000000", 146_806_000, 176_167_200, "A", 2],
      ["300000000", 135_806_000, 162_967_200, "B", 1],
    ];
    for (const [debt, tax, taxWithPenalty, scenario, rows] of cases) {
      const f = form({ ...CO_HOUSE, carryover: carryover({ giftDebtAssumed: true, giftAssumedDebt: debt }) });
      const body = await buildMultiBody([f]);
      // 화면이 채무를 실었는지부터 — 실리지 않으면 이 시료는 채무 경우가 아니다.
      expect(((body.properties as Obj[])[0].carryoverTaxation as Obj | undefined)?.giftAssumedDebt).toBe(Number(debt));
      expect(validateMultiSupportedMode(f)).toBeNull();
      const s = await single(f);
      const sAgg = (s.json.data as Obj).aggregated as Obj;
      const m = await multi([f]);
      expect([sAgg.totalTax, m.totalTax], debt).toEqual([tax, tax]);
      expect(m.props.map((p) => p.transferGain)).toEqual((sAgg.properties as Obj[]).map((p) => p.transferGain));
      expect([adopted(m.props[0]), m.props.length]).toEqual([scenario, rows]);
      // 무신고 가산세 — 자산 1건 = 신고 1건(조각마다 부과하면 두 배)
      const fp = form({ ...CO_HOUSE, carryover: carryover({ giftDebtAssumed: true, giftAssumedDebt: debt }) }, { enablePenalty: true, filingType: "none" });
      const sp = (await single(fp)).json.data as Obj;
      const mp = await multi([fp]);
      expect([((sp.aggregated as Obj).totalTax), mp.totalTax, (mp.json.data as Obj).penaltyTax], debt).toEqual([taxWithPenalty, taxWithPenalty, (sp.aggregated as Obj).penaltyTax]);
    }
    // 아파트와 함께 — 채무 인수분 조각 양도차익 그대로
    const f1 = form({ ...CO_HOUSE, carryover: carryover({ giftDebtAssumed: true, giftAssumedDebt: "100000000" }) });
    const both = await multi([f1, APT]);
    expect(both.props.map((p) => [p.propertyId, p.transferGain])).toEqual([["p1", 483_333_333], ["p2", 300_000_000], ["p1__purchased", 66_666_667]]);
    // ⑦ 결과 행 — 매입분 꼬리 카드는 그 자산(폼 항목 p1)의 행으로 묶인다(종전엔 폼 항목이 없는 별도 행)
    expect(groupMultiResultRows(both.props as Array<Obj & { propertyId: string }>).map((g) => [g.formPropertyId, g.rows.map((r) => r.propertyId)]))
      .toEqual([["p1", ["p1", "p1__purchased"]], ["p2", ["p2"]]]);
  }, 120_000);

  it("[CO-4a2] 채무 인수분 × 같은 날 취득 분양권 — 같은 날 권리 고지 판정도 단건 엔진 대신 카드 1장짜리 집계로(종전 경로면 채무 키에서 멈춘다)", async () => {
    const right = { id: "r1", type: "presale_right", acquisitionDate: "2024-06-01", region: "capital" } as unknown as TransferFormData["presaleRights"][number];
    const f = form({ ...CO_HOUSE, carryover: carryover({ giftDebtAssumed: true, giftAssumedDebt: "100000000" }) }, { presaleRights: [right], householdNoPresaleRightsConfirmed: false });
    const body = await buildMultiBody([f]);
    expect(((body.properties as Obj[])[0].presaleRights as unknown[] | undefined)?.length).toBe(1);
    const s = await single(f);
    const sAgg = (s.json.data as Obj).aggregated as Obj;
    const m = await multi([f]);
    const notice = (w: unknown) => (w as string[]).some((x) => x.includes("같은 날"));
    expect([m.totalTax, notice((m.json.data as Obj).warnings)]).toEqual([sAgg.totalTax, notice(sAgg.warnings)]);
  }, 60_000);

  it("[CO-4b] 🔴 일반건물 토지 파트 이월과세 × 채무 인수분 + 무신고 — 가산세 1회(종전 매입분 조각에도 부과돼 56,784,000 · 단건 28,392,000)", async () => {
    // 일반건물은 파트 카드에 채무가 실려 트랙 G 펼침으로 이미 연간 합산에 들어왔다 — 세액은 같았고 가산세만 두 배였다.
    const gb: Partial<AssetForm> = {
      addressJibun: "서울 강남구 테스트동 1-1", regionCode: "1168010100", assetKind: "general_building", acquisitionCause: "carryover_gift", gbBuildingAcquisitionCause: "purchase",
      acquisitionDate: "2021-03-01", useEstimatedAcquisition: true, landAcqMode: "estimated", buildingAcqMode: "estimated",
      gbLandArea: "100", gbBuildingArea: "200", gbBuildingFootprintArea: "50", gbTransferLandPricePerSqm: "2,000,000", gbTransferBuildingValue: "200,000,000",
      gbZoneType: "general_residential", gbAcqLandPricePerSqm: "1,000,000", gbAcqBuildingValue: "100,000,000",
      carryover: {
        ...CARRYOVER_DEFAULTS, giftRegistryDate: "2021-03-01", donorAcquisitionDate: "2005-06-15", donorAcquisitionPrice: "150,000,000", giftDateValuation: "400,000,000",
        giftTaxCalculated: "30,000,000", giftTaxBase: "1,000,000,000", donorRelation: "lineal", donorSameHousehold: "no", giftDebtAssumed: true, giftAssumedDebt: "100,000,000",
      } as CarryoverTaxationForm,
    };
    const f = form(gb, { transferDate: "2026-03-01", contractTotalPrice: "1,000,000,000", enablePenalty: true, filingType: "none" });
    expect(validateMultiSupportedMode(f)).toBeNull();
    const sAgg = ((await single(f)).json.data as Obj).aggregated as Obj;
    const m = await multi([f]);
    const data = m.json.data as Obj;
    expect(sAgg.penaltyTax).toBe(28_392_000);
    expect([m.totalTax, data.penaltyTax]).toEqual([sAgg.totalTax, 28_392_000]);
    expect(m.props.map((p) => p.propertyId)).toEqual(["land#p1", "building#p1", "land__purchased#p1"]);
  }, 60_000);

  it("[CO-4c] 파트 이월과세 — 1건은 단건과 같다(A 토지만 189,486,000 · B 건물만 287,331,000 · C 증여자 분리 330,019,800) · 다른 자산과 함께면 «확인 필요»(Q-4 b)", async () => {
    // 주택 split 파트 이월과세 격자의 대표 폼(`_helpers/split-carryover-*-form.ts`) — 다건 화면이 읽는 기본값을 깐다.
    const full = (f: TransferFormData) => ({ ...createDefaultTransferFormData(), ...f, householdNoPresaleRightsConfirmed: true, householdNoOtherHousesConfirmed: true }) as TransferFormData;
    const cases: Array<[string, TransferFormData, number]> = [
      ["A", full(aForm("purchase")), 189_486_000],
      ["B", full(bForm()), 287_331_000],
      ["C", full(cForm()), 330_019_800],
    ];
    const aptLate = form(
      { assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2018-02-01", actualSalePrice: "900000000", fixedAcquisitionPrice: "600000000", addressJibun: "테스트 2", regionCode: "2826010100" },
      { contractTotalPrice: "900000000", transferDate: "2025-12-01" },
    );
    for (const [name, f, tax] of cases) {
      expect(validateMultiSupportedMode(f), name).toBeNull();
      const s = await single(f);
      const m = await multi([f]);
      expect([s.totalTax, m.totalTax], name).toEqual([tax, tax]);
      expect((m.json.data as Obj).warnings, name).not.toContain(MULTI_SPLIT_CARRYOVER_ASSET_SCOPE_NOTICE);
      // 아파트와 함께 — 파트 A/B는 그 자산 기준이라는 사실을 고지한다(세액은 엔진 그대로)
      const both = await multi([f, aptLate]);
      expect((both.json.data as Obj).warnings, name).toContain(MULTI_SPLIT_CARRYOVER_ASSET_SCOPE_NOTICE);
    }
  }, 120_000);
});

/**
 * [CO-6] 이월과세 「증여자 취득가액 모름 · 일반 기준시가 환산」 — 다건 ④가 단건 ④의 `isCarryoverGeneral` 갈래를 같은 순서로 싣는다
 * (계획서 `docs/00-pm/multi-carryover-estimated.plan.md` Q-1 a · Q-2 a — 사용자 결정 2026-12-23).
 * 수정 전: 자산 환산 플래그가 꺼진 화면 정상 경로는 ⑧ 통과 · 다건 route 400(「이월과세 환산취득가액은 … 기준시가가 필요합니다」),
 *   숨은 자산 환산 잔재가 있으면 그 잔재 기준시가로 계산(단건과 다른 세액). 파트 B + 잔재도 400.
 */
const GEN = carryover({
  giftRegistryDate: "2021-06-01", donorAcquisitionDate: "2010-05-20", donorAcquisitionPrice: "", useEstimatedAcquisition: true, estimationMode: "general",
  donorStandardPriceAtAcquisition: "200000000", donorStandardPriceAtTransfer: "600000000", giftDateValuation: "700000000",
  giftTaxAmount: "0", donorCapitalExpenditure: "",
});
const GEN_HOUSE: Partial<AssetForm> = {
  assetKind: "housing", acquisitionCause: "carryover_gift", acquisitionDate: "", actualSalePrice: "1500000000",
  addressJibun: "테스트 6", regionCode: "2826010100", carryover: GEN,
};
const genForm = (asset: Partial<AssetForm>) => form(asset, { transferDate: "2026-02-16", contractTotalPrice: "1500000000" });

describe("[CO-6] 다건 — 이월과세 일반 환산(증여자 기준시가)", () => {
  it("[CO-6a] 🔴 주택 · 자산 환산 플래그 꺼짐(화면 정상 경로) — 다건 200 · 단건과 같은 세액 299,343,000 · 본문 2키 = 증여자 값", async () => {
    const f = genForm(GEN_HOUSE);
    expect(validateMultiSupportedMode(f)).toBeNull();
    const body = buildPropertyPayload(f) as Obj;
    expect([body.useEstimatedAcquisition, body.standardPriceAtAcquisition, body.standardPriceAtTransfer]).toEqual([true, 200_000_000, 600_000_000]);
    const s = await single(f);
    expect(s.totalTax).toBe(299_343_000);
    const m = await multi([f]);
    expect(m.totalTax).toBe(s.totalTax);
  }, 60_000);

  it("[CO-6b] 숨은 자산 환산 잔재(1억/5억) — 잔재가 아니라 증여자 값으로 계산(단건과 같은 세액)", async () => {
    const f = genForm({ ...GEN_HOUSE, useEstimatedAcquisition: true, standardPriceAtAcq: "100000000", standardPriceAtTransfer: "500000000" });
    const s = await single(f);
    const m = await multi([f]);
    expect(m.totalTax).toBe(s.totalTax);
    expect(s.totalTax).toBe(299_343_000);
  }, 60_000);

  it("[CO-6c] 지분 50% · 상업용건물 · 건물(토지 제외) — 다건 200 · 단건과 같은 세액", async () => {
    const cases: Partial<AssetForm>[] = [
      { ...GEN_HOUSE, ownershipNumerator: "50", ownershipDenominator: "100" },
      { ...GEN_HOUSE, assetKind: "commercial_building", addressJibun: "테스트 6-1" },
      { ...GEN_HOUSE, assetKind: "building", addressJibun: "테스트 6-2" },
    ];
    for (const c of cases) {
      const f = genForm(c);
      const s = await single(f);
      const m = await multi([f]);
      expect(m.totalTax, String(c.assetKind) + String(c.ownershipNumerator ?? "")).toBe(s.totalTax);
    }
  }, 120_000);

  it("[CO-6d] 파트 B(건물만 이월과세) + 자산 환산 잔재 — 다건 200 · 단건과 같은 세액 (수정 전 400 「환산취득가 사용 시 취득시 기준시가 필수」)", async () => {
    const f = bForm({}, { ...bForm().assets[0], useEstimatedAcquisition: true, standardPriceAtAcq: "300000000", standardPriceAtTransfer: "800000000" } as AssetForm);
    const s = await single(f);
    const m = await multi([f]);
    expect(m.totalTax).toBe(s.totalTax);
  }, 60_000);

  it("[CO-6e] 아파트와 2건 합산 — 400 없이 계산된다", async () => {
    const m = await multi([genForm(GEN_HOUSE), { ...APT, transferDate: "2026-09-01" } as TransferFormData]);
    expect(m.props).toHaveLength(2);
  }, 60_000);
});
