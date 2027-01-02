/**
 * 2026.12.22. 공포 개정세법 「개정 미반영」 고지 — **입력 화면**(계산 전) 발동 조건 (계획서 transfer-2027-amendment §6.1 PR-1)
 *
 * 「결과와 같다」 절은 같은 폼을 ④ → route → 엔진으로 계산한 결과의 `lawChangeNotices`와 견준다 — 입력 화면과 결과가 갈리면 여기서 깨진다.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { amendment2027FormNotices } from "@/lib/calc/amendment-2027-form-notices";
import { collectStepWarnings } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { captureBody, postTransfer } from "./_helpers/redev-one-house-route";

const GANGNAM = "1168010600"; // 조정대상지역 · 수도권
const JEJU = "5011010100";

type Over = Partial<Omit<TransferFormData, "assets">> & { asset?: Record<string, unknown>; more?: Record<string, unknown>[] };
function form(transferDate: string, { asset, more = [], ...o }: Over = {}): TransferFormData {
  const base = {
    assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2014-12-01", fixedAcquisitionPrice: "1000000000",
    addressJibun: "테스트동 1-1", regionCode: JEJU, residenceInputMode: "direct", residencePeriodMonthsAsset: "120",
  };
  return {
    ...createDefaultTransferFormData(),
    transferDate, contractTotalPrice: "2000000000", isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true,
    ...o,
    assets: [{ ...base, ...asset }, ...more.map((m) => ({ ...base, ...m }))].map((a, i) => ({ ...makeDefaultAsset(i + 1), noResidenceDeclared: true, ...a })),
  } as unknown as TransferFormData;
}
const ids = (f: TransferFormData) => amendment2027FormNotices(f).map((n) => n.id);
/** 다른 주택 1채(2016년 취득 — 일시적 2주택 기간 밖) */
const twoHouses = (d: string, regionCode: string, newHouseDate = "2016-03-01") =>
  form(d, {
    householdHousingCount: "2", householdNoOtherHousesConfirmed: false,
    houses: [{ ...createHouseEntry("h1"), acquisitionOrigin: "general", acquisitionDate: newHouseDate, officialPrice: "900000000" }],
    asset: { regionCode, residencePeriodMonthsAsset: "0", noResidenceDeclared: true },
  });
const land = (d: string, asset: Record<string, unknown> = {}) => form(d, { asset: { assetKind: "land", landNature: "standalone", ...asset } });

describe("장기거주 1주택", () => {
  it("기본공제 2,500만원은 반영됐다 — 고지가 아니라 요건 질문(`long-residence-scope.ts`)으로 안내한다", () => {
    expect(ids(form("2026-12-31"))).toEqual([]);
    expect(ids(form("2027-01-01"))).toEqual([]);
  });
  it("수도권 주택이면 수도권 밖 이주 감면도 고지한다", () => {
    expect(ids(form("2027-06-01", { asset: { regionCode: GANGNAM } }))).toEqual(["capital_area_relocation", "purchased_rental_apartment"]);
  });
  it("거주기간 미입력 · 119개월 · 30억 초과 · 미등기는 기본공제 고지가 없다", () => {
    expect(ids(form("2027-06-01", { asset: { residencePeriodMonthsAsset: "" } }))).toEqual([]);
    expect(ids(form("2027-06-01", { asset: { residencePeriodMonthsAsset: "119" } }))).toEqual([]);
    expect(ids(form("2027-06-01", { contractTotalPrice: "3000000001" }))).toEqual([]);
    expect(ids(form("2027-06-01", { isUnregistered: true }))).toEqual([]);
  });
  it("고가주택 기준 이하이거나 양도가액을 모르면 고지하지 않는다", () => {
    expect(ids(form("2028-06-01", { contractTotalPrice: "1200000000" }))).toEqual([]);
    expect(ids(form("2028-06-01", { contractTotalPrice: "1200000001" }))).toContain("long_residence_deduction");
    expect(ids(form("2028-06-01", { contractTotalPrice: "" }))).toEqual([]);
  });
  it("겸용주택의 1세대1주택 항목은 결과 화면에 맡긴다", () => {
    // 상가분의 기업승계 고지는 1세대1주택 항목이 아니다(D-1 · 결정 Q-10)
    expect(ids(form("2028-06-01", { asset: { isMixedUseHouse: true } }))).toEqual(["business_succession"]);
  });
});

describe("다주택 · 조정대상지역", () => {
  it("2026-05-09 없음 → 2026-11-30 부칙 → 2027년 완화", () => {
    expect(ids(twoHouses("2026-05-09", GANGNAM))).toEqual([]);
    expect(ids(twoHouses("2026-11-30", GANGNAM))).toEqual(["surcharge_relief"]);
    expect(ids(twoHouses("2027-01-01", GANGNAM))).toEqual(["surcharge_relief", "purchased_rental_apartment"]);
  });
  it("조정대상지역이 아니면 중과 고지가 없고 2028년부터 공제 개편만 고지한다", () => {
    expect(ids(twoHouses("2026-11-30", JEJU))).toEqual([]);
    expect(ids(twoHouses("2028-01-01", JEJU))).toEqual(["long_residence_deduction"]);
  });
  it("주택 1채 + 분양권 1개도 합해 2로 본다", () => {
    const presaleRights = [{ id: "r1", type: "presale_right", acquisitionDate: "2022-01-01", region: "capital" }] as unknown as TransferFormData["presaleRights"];
    expect(ids(form("2026-11-30", { asset: { regionCode: GANGNAM }, presaleRights }))).toEqual(["surcharge_relief"]);
    expect(ids(form("2026-11-30", { asset: { regionCode: GANGNAM } }))).toEqual([]);
  });
  it("처분기한 3년 안의 일시적 2주택은 중과로 보지 않고, 기한이 지나면 중과로 본다", () => {
    expect(ids(twoHouses("2026-11-30", GANGNAM, "2023-12-01"))).toEqual([]);
    expect(ids(twoHouses("2026-11-30", GANGNAM, "2023-11-01"))).toEqual(["surcharge_relief"]);
  });
  it("§155 의제(합가) 세대는 1세대1주택으로 본다 — 중과 고지 없음", () => {
    expect(ids({ ...twoHouses("2026-11-30", GANGNAM), marriageDate: "2024-01-01" })).toEqual([]);
  });
});

describe("주택이 아닌 자산 · 감면", () => {
  it("상가는 2028년부터 기업승계 고지만 있다", () => {
    for (const assetKind of ["commercial_building", "general_building", "building"]) {
      expect(ids(form("2027-06-01", { asset: { assetKind } }))).toEqual([]);
      expect(ids(form("2028-06-01", { asset: { assetKind } }))).toEqual(["business_succession"]);
    }
  });
  it("일반건물 주택→상가 용도변경은 2028년부터 고지한다", () => {
    expect(ids(form("2028-01-01", { asset: { assetKind: "general_building", gbHouseToCommercialConversion: true } }))).toEqual(["business_succession", "usage_conversion"]);
  });
  it("비사업용 토지 표지는 2028년부터 · 정밀판정 중이면 결과 화면에 맡긴다", () => {
    expect(ids(land("2027-12-31", { isNonBusinessLand: true }))).toEqual([]);
    expect(ids(land("2028-01-01", { isNonBusinessLand: true }))).toEqual(["nbl_designated_area"]);
    expect(ids(land("2028-01-01", { isNonBusinessLand: true, nblUseDetailedJudgment: true }))).toEqual([]);
  });
  it("세액감면 · §97의3은 고지하고 차감형(§99의3)은 고지하지 않는다", () => {
    const withReduction = (type: string, asset = {}) => ids(form("2027-06-01", { householdHousingCount: "3", asset: { reductions: [{ type }], ...asset } }));
    // 지방소득세 감면 고지는 2030.1.1. 이후 양도부터(지특법 §167의2 — 2029.12.31.까지)
    expect(ids(land("2027-06-01", { reductions: [{ type: "self_farming" }] }))).toEqual([]);
    expect(ids(land("2030-01-01", { reductions: [{ type: "self_farming" }] }))).toContain("local_tax_reduction");
    expect(ids(land("2030-01-01", { reductions: [{ type: "public_rental_land" }] }))).toContain("local_tax_reduction");
    expect(withReduction("rental_97_3")).toEqual(["purchased_rental_apartment_97_3"]);
    expect(withReduction("new_99_3")).toEqual([]);
    expect(withReduction("unsold_98_3")).toEqual([]);
  });
  it("분양권 · 입주권(비과세 선언 여부)", () => {
    expect(ids(form("2027-01-01", { asset: { assetKind: "presale_right" } }))).toEqual(["compensation_presale_right_asset"]);
    const right = (yes: string, contractTotalPrice: string) => ids(form("2028-01-01", { contractTotalPrice, asset: { assetKind: "right_to_move_in", redevExemptionEligibleAtApproval: yes } }));
    expect(right("no", "1000000000")).toEqual(["long_residence_deduction"]);
    expect(right("yes", "1000000000")).toEqual([]);
    expect(right("yes", "2000000000")).toEqual(["long_residence_deduction"]);
  });
  it("함께 양도 — 자산마다 보고 같은 항목은 한 번만 싣는다", () => {
    const f = form("2028-06-01", {
      assetSplitMode: "companion", bundledSaleMode: "actual", contractTotalPrice: "2600000000",
      asset: { actualSalePrice: "2000000000" },
      more: [{ assetKind: "land", isNonBusinessLand: true, actualSalePrice: "300000000" }, { assetKind: "land", isNonBusinessLand: true, actualSalePrice: "300000000" }],
    });
    expect(ids(f)).toEqual(["long_residence_deduction", "nbl_designated_area"]);
  });
  it("양도일이 비었거나 국외 부동산이면 없다", () => {
    expect(ids(form(""))).toEqual([]);
    expect(ids(form("2027-06-01", { assetLocation: "foreign" }))).toEqual([]);
  });
});

describe("같은 폼의 계산 결과와 같다 (④ → route → 엔진)", () => {
  it.each<[string, TransferFormData]>([
    ["장기거주 1주택 2027", form("2027-06-01", { asset: { regionCode: GANGNAM } })],
    ["1주택 비과세 2028", form("2028-06-01", { contractTotalPrice: "1100000000" })],
    ["1주택 고가 2028", form("2028-06-01")],
    ["조정대상지역 2주택 2026-11-30", twoHouses("2026-11-30", GANGNAM)],
    ["일시적 2주택(기한 안) 2026-11-30", twoHouses("2026-11-30", GANGNAM, "2023-12-01")],
    ["비조정 2주택 2028", twoHouses("2028-06-01", JEJU)],
    ["비사업용 토지 2028", land("2028-06-01", { isNonBusinessLand: true, acquisitionArea: "100", transferArea: "100" })],
    ["건물 2027", form("2027-06-01", { asset: { assetKind: "building" } })],
    ["분양권 2027", form("2027-06-01", { asset: { assetKind: "presale_right" } })],
  ])("%s", async (_n, f) => {
    const { status, json, result } = await postTransfer(await captureBody(f));
    expect(status, JSON.stringify(json)).toBe(200);
    // 기본공제 2,500만원 판정은 결과에만 있다 — 화면은 요건을 묻는다.
    expect(ids(f)).toEqual(((result.lawChangeNotices ?? []) as { id: string }[]).map((n) => n.id).filter((id) => id !== "basic_deduction"));
  });
});

describe("collectStepWarnings — 양도일 단계 한 줄", () => {
  const PREFIX = "2026.12.22. 공포 개정세법 중 다음 항목은 아직 계산에 반영되지 않았습니다: ";
  const messages = (step: number, f: TransferFormData) => collectStepWarnings(step, f).map((w) => w.message).filter((m) => m.startsWith("2026.12.22."));
  it("항목 이름을 「 · 」로 잇는다", () => {
    expect(messages(0, form("2028-06-01", { asset: { regionCode: GANGNAM } }))[0]).toContain(" · ");
    expect(messages(0, form("2027-06-01", { asset: { regionCode: GANGNAM } }))).toEqual([`${PREFIX}수도권 밖 이주 시 수도권주택 감면 · 조정대상지역 매입임대아파트 특례`]);
  });
  it("중과 완화는 반영된 항목이라 미반영 목록이 아니라 질문 안내로 알린다", () => {
    for (const d of ["2026-11-30", "2027-06-01"]) {
      // 2027년부터 매입임대아파트 특례(D-1)는 미반영 목록에 남는다 — 중과 완화는 이름을 싣지 않는다
      expect(messages(0, twoHouses(d, GANGNAM))).toEqual(d < "2027" ? [] : [`${PREFIX}조정대상지역 매입임대아파트 특례`]);
      expect(collectStepWarnings(0, twoHouses(d, GANGNAM)).some((w) => w.message.includes("가산율 완화 대상일 수 있습니다"))).toBe(true);
    }
  });
  it("미래 양도일 경고는 그대로 있고 그 뒤에 붙는다", () => {
    const w = collectStepWarnings(0, form("2098-06-01")).map((x) => x.message);
    expect(w).toHaveLength(2);
    expect(w[0]).toContain("오늘 이후");
    expect(w[1].startsWith(PREFIX)).toBe(true);
  });
  it("다른 단계 · 해당 항목 없음 · 국외는 없다", () => {
    expect(messages(1, twoHouses("2026-11-30", GANGNAM))).toEqual([]);
    expect(messages(0, form("2025-06-01"))).toEqual([]);
    expect(messages(0, form("2027-06-01", { assetLocation: "foreign" }))).toEqual([]);
  });
});
