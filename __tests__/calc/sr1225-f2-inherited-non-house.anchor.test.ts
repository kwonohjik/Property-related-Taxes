/**
 * SR1225-35 — 토지 · 상가를 상속받아 출자해 완공된 주택을 「상속받은 주택」으로 보던 결함.
 * 영 §155② 「상속받은 주택[조합원입주권 또는 분양권을 상속받아 사업시행 완료 후 취득한 신축주택을 포함하며 …]」 ·
 * 영 §167의3①7호 「제155조제2항에 해당하는 상속받은 주택」 — 토지 · 상가를 상속받아 출자한 주택은 문언에 없다.
 * 상속개시일이 관리처분계획 인가일 앞이면 토지 · 상가를 상속받은 것(`inheritedAsNonHouse: "yes"`), 인가일이 비면 판정할 수 없다(`"unknown"`).
 *
 * 폼 → ⑧ → ④ → ⑫ → route → 엔진(시드 세율). 수정 전 관측(계획서 F §3.4 · probe 05 · 13):
 *  · F2-35-1 재개발 토지 출자 상속 — 산출 272,130,000(7호 배제)
 *  · F2-35-2 보유 행 상가 · 토지 출자 상속 — 비과세(§155② 상속주택 특례)
 *  · F2-35-4 · 35-5 「주택」 상가 원조합원 상속 — 산출 318,330,000(7호 배제)
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { NextRequest } from "next/server";
import { POST as JUDGE_ONE } from "@/app/api/calc/one-house-exemption/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createInitialOneHouseJudgmentForm } from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";
import { RH_ANSWERED_NO } from "./_helpers/phrp-154-10-answer";
import { LAND, redevForm, runRedevForm, type J } from "./_helpers/sr1225-redev-route";

const TD = "2026-07-20";
const NOTICE = "출자한 자산을 주택으로 입력하세요";
const APPROVAL_HINT = "관리처분계획 인가일을 입력하면 상속받은 것이 토지 · 상가인지 조합원입주권인지 판정합니다";
const INH = (d: string): J => ({
  acquisitionCause: "inheritance",
  acquisitionDate: d,
  inheritanceDate: d,
  decedentAcquisitionDate: "2000-01-01",
  fixedAcquisitionPrice: "",
  publishedValueAtInheritance: "600000000",
  redevActualAcquisitionPrice: "600000000",
});
const row = (over: J = {}): J => ({
  ...createHouseEntry("h1"),
  acquisitionOrigin: "general",
  acquisitionDate: "2003-03-01",
  officialPrice: "900000000",
  region: "capital",
  regionCode: "1168010600",
  ...over,
});
const inhRow = (over: J = {}): J =>
  row({ isInherited: true, inheritedDate: "2022-08-02", acquisitionDate: "2022-08-02", decedentHouseholdSeparate: true, decedentHousehold: "separate", isSelectedInheritedHouse: true, ...over });
const NON_HOUSE_ROW = { acquisitionOrigin: "original_member_non_house", rightAcquisitionDate: "2023-01-02", acquisitionDate: "2025-06-01" };

async function run(f: J) {
  const o = await runRedevForm(f);
  expect(o.issues, o.issues.join(" / ")).toEqual([]);
  expect(o.status, JSON.stringify(o.json).slice(0, 300)).toBe(200);
  const ev: J = o.result.multiHouseSurchargeEvaluation ?? {};
  const warnings = [...new Set([...(o.warnings ?? []), ...((ev.warnings ?? []) as string[])])];
  return { ...o, has: (s: string) => warnings.filter((w) => w.includes(s)).length };
}
const sellGeneral = (houses: J[]): J => {
  const f = redevForm(TD, { actualSalePrice: "1100000000", residencePeriodMonthsAsset: "60" }, 1, { contractTotalPrice: "1100000000" });
  return { ...f, houses };
};

describe("SR1225-35 토지 · 상가를 상속받아 출자한 주택 — 상속받은 주택이 아니다", () => {
  it("F2-35-1: 재개발 APT 토지 출자, 상속 2021-08-02 < 인가 2022-03-02 → 7호 배제 없음(산출 458,510,000)", async () => {
    const o = await run(redevForm(TD, { ...LAND, ...INH("2021-08-02"), redevApprovalDate: "2022-03-02", redevCompletionDate: "2023-12-01" }, 1));
    expect(o.body.houses.find((h: J) => h.id === "selling").inheritedAsNonHouse).toBe("yes");
    expect(o.result.calculatedTax).toBe(458_510_000);
    expect(o.result.totalTax).toBe(504_361_000);
    expect(o.has(NOTICE)).toBe(1);
  });
  it("F2-35-2: 보유 행 「상가 · 토지 등 출자」 상속 2022-08-02 < 인가 2023-01-02 → §155② 상속주택 특례 없음(산출 396,510,000)", async () => {
    const o = await run(sellGeneral([inhRow(NON_HOUSE_ROW)]));
    expect(o.body.houses.find((h: J) => h.id === "h1").inheritedAsNonHouse).toBe("yes");
    expect(o.result.isExempt).toBe(false);
    expect(o.result.calculatedTax).toBe(396_510_000);
    expect(o.result.totalTax).toBe(436_161_000);
    // 1주택 불성립 사유(상속주택 주택 수 제외)와 중과 판정 경고에 같은 문장이 한 번씩 나온다
    expect(o.warnings.filter((w) => w.startsWith("상속주택 주택 수 제외") && w.includes(NOTICE))).toHaveLength(1);
    expect(o.has(NOTICE)).toBe(2);
  });
  it("F2-35-3: 같은 행, 상속개시 2024-02-01 ≥ 인가 2023-01-02(입주권 상속 — 괄호에 든다) → 비과세 그대로", async () => {
    const o = await run(sellGeneral([inhRow({ ...NON_HOUSE_ROW, inheritedDate: "2024-02-01" })]));
    expect(o.body.houses.find((h: J) => h.id === "h1").inheritedAsNonHouse).toBeUndefined();
    expect(o.result.isExempt).toBe(true);
    expect(o.result.calculatedTax).toBe(0);
    expect(o.has(NOTICE)).toBe(0);
  });
  it("F2-35-2 대조: 보유 행 일반 상속 → 비과세 그대로", async () => {
    const o = await run(sellGeneral([inhRow()]));
    expect(o.body.houses.find((h: J) => h.id === "h1").inheritedAsNonHouse).toBeUndefined();
    expect(o.result.isExempt).toBe(true);
  });
  it("F2-35-4: 「주택」 상가 원조합원 상속 2022-08-02 < 인가 2023-01-02 → 7호 배제 없음(산출 520,510,000)", async () => {
    const o = await run(redevForm(TD, { ...INH("2022-08-02"), sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2023-01-02" }, 1));
    expect(o.body.houses.find((h: J) => h.id === "selling").inheritedAsNonHouse).toBe("yes");
    expect(o.result.calculatedTax).toBe(520_510_000);
    expect(o.result.totalTax).toBe(572_561_000);
    expect(o.has(NOTICE)).toBe(1);
    expect(o.has(APPROVAL_HINT)).toBe(0);
  });
  it("F2-35-5: F2-35-4에서 인가일 빈칸 → 「모름」 — 7호 배제 없음 + 인가일 안내", async () => {
    const o = await run(redevForm(TD, { ...INH("2022-08-02"), sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "" }, 1));
    expect(o.body.houses.find((h: J) => h.id === "selling").inheritedAsNonHouse).toBe("unknown");
    expect(o.result.calculatedTax).toBe(520_510_000);
    expect(o.has(APPROVAL_HINT)).toBe(1);
  });
  it("F2-35-4 대조: 상속개시가 인가일 뒤(입주권 상속) → 7호 배제 그대로(산출 318,330,000)", async () => {
    const o = await run(redevForm(TD, { ...INH("2023-02-01"), sellingHouseRebuildKind: "original_member_non_house", sellingHouseApprovalDate: "2023-01-02" }, 1));
    expect(o.body.houses.find((h: J) => h.id === "selling").inheritedAsNonHouse).toBeUndefined();
    expect(o.result.multiHouseSurchargeEvaluation.exclusionReasons.map((e: J) => e.type)).toContain("inherited_house_5years");
    expect(o.has(NOTICE)).toBe(0);
  });
});

describe("SR1225-35 1세대1주택 판정 메뉴 — 본문에도 싣는다", () => {
  const judge = async (rowOver: J) => {
    const base = createInitialOneHouseJudgmentForm() as J;
    const f: J = {
      ...base,
      isOneHousehold: true,
      transferDate: TD,
      contractTotalPrice: "1100000000",
      isRegulatedArea: false,
      wasRegulatedAtAcquisition: false,
      assets: [{ ...base.assets[0], ...makeDefaultAsset(1), rentalHousingException: RH_ANSWERED_NO, residenceInputMode: "direct", residencePeriods: [], assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2005-01-01" }],
      houses: [makeHouse("h1", { officialPrice: "900000000", isInherited: true, inheritedDate: "2022-08-02", decedentHouseholdSeparate: true, decedentHousehold: "separate", isSelectedInheritedHouse: true, ...rowOver } as never)],
      presaleRights: [],
    };
    const body = buildOneHouseExemptionApiBody(f) as J;
    const res = await JUDGE_ONE(
      new NextRequest("http://localhost/api/calc/one-house-exemption", { method: "POST", headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" }, body: JSON.stringify(body) }),
    );
    const json = await res.json();
    expect(res.status, JSON.stringify(json).slice(0, 300)).toBe(200);
    return { row: body.houses.find((h: J) => h.id === "h1"), data: json.data };
  };
  it("F2-35-6: 보유 행 「상가 · 토지 등 출자」 상속 2022-08-02 < 인가 2023-01-02 → 본문 `inheritedAsNonHouse: yes` · 상속주택 특례 불성립 사유", async () => {
    const { row, data } = await judge({ ...NON_HOUSE_ROW });
    expect(row.inheritedAsNonHouse).toBe("yes");
    expect(data.judgment.isExempt).toBe(false);
    expect(JSON.stringify(data)).toContain(NOTICE);
  });
  it("F2-35-6 대조: 같은 행 일반 상속 → 싣지 않고 비과세", async () => {
    const { row, data } = await judge({ acquisitionDate: "2022-08-02" });
    expect(row.inheritedAsNonHouse).toBeUndefined();
    expect(data.judgment.isExempt).toBe(true);
    expect(JSON.stringify(data)).not.toContain(NOTICE);
  });
});
