/**
 * anchor — 계산기 「주택」 양도의 원조합원 기존주택(`original_member_house`)도 「소득세법 시행령」 §154①의 보유·거주를 헐기 전 주택과 통산한다(사용자 결정).
 * 자가 재건축과 달리 기존주택의 연장이라 공사기간을 포함해 헐기 전 취득일부터 센다(`redev-apt-judgment-input.ts`와 같은 규칙).
 *  - 거주: 헐린 주택 거주 개월은 §154① 거주요건에만 더하고 표2 「거주기간 2년」 대상 판정에는 더하지 않는다(대법원 2025두34147) → 갈리면 확인 필요
 *  - 청산금을 내고 늘어난 부수토지는 사용승인일부터라는 해석(재산세과-3271) → 늘었는지 입력에 없어 갈리면 확인 필요
 *  - 장기보유특별공제·세율의 취득일은 바꾸지 않는다
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));

import { loadFallbackTransferRates, preloadTaxRates } from "@/lib/db/tax-rates";
import { NextRequest } from "next/server";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { calcResidenceJudgmentDate } from "@/lib/calc/effective-regulated-at-acquisition";
import { selfRebuildIssue } from "@/lib/calc/selling-house-origin-scope";
import { buildResidenceReqInput } from "@/lib/calc/transfer-tax-api";
import { meetsOneHouseResidenceRequirement } from "@/lib/tax-engine/transfer-tax-exemption-holding";
import { ONE_HOUSE_RESIDENCE } from "@/lib/tax-engine/legal-codes/transfer-one-house";
import { HOUSE, LAND, blockedFields, mkForm, run, type J } from "./_helpers/sr1225-mixed-forms";
import { buildCaseForm } from "../calc/one-house-rulings/harness";
import { mkCase } from "../calc/_one-house-pr3a-judge-route";
import { withToday, runJudgment, handoff } from "../calc/_one-house-pr6a-routes";
import { runCalc } from "../calc/_one-house-pr3a-calc-route";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, d) => loadFallbackTransferRates(d as Date) as never);
});

const MEMBER = { sellingHouseRebuildKind: "original_member_house", sellingHouseExistingAcquisitionDate: "2012-05-01", acquisitionDate: "2022-01-01" };
const SELF = { sellingHouseRebuildKind: "self_rebuild", sellingHouseExistingAcquisitionDate: "2012-05-01", selfRebuildDemolitionDate: "2017-01-01", acquisitionDate: "2019-01-01" };
const base = { transferDate: "2023-05-01", form: { isRegulatedArea: false }, n: 0 };
const plain = (house: J, o: J = {}) => mkForm({ ...base, ...o, assets: [HOUSE({ actualSalePrice: "800000000", ...house })] });

async function go(f: ReturnType<typeof mkForm>) {
  expect(blockedFields(f)).toEqual([]);
  const r = await run(f);
  return { ...r, text: JSON.stringify(r.result), warn: r.warnings.join("\n") };
}

describe("원조합원 기존주택 — 보유·거주 통산", () => {
  it("공사기간을 포함해 헐기 전 취득일부터 센다 — 1년 4개월 → 11년", async () => {
    expect((await go(plain({ acquisitionDate: "2022-01-01" }))).tax).toBeGreaterThan(0);
    expect((await go(plain(MEMBER))).tax).toBe(0);
  }, 60_000);

  it("「취득 당시」는 헐기 전 취득일(⑤⑧ · Step4 거주 안내와 엔진이 같은 날)", async () => {
    expect(calcResidenceJudgmentDate(HOUSE(MEMBER) as never)).toBe("2012-05-01");
    for (const house of [MEMBER, SELF]) {
      const req = buildResidenceReqInput(plain(house));
      expect(meetsOneHouseResidenceRequirement(req, ONE_HOUSE_RESIDENCE)).toBe(true);
    }
  });

  it("거주 — 헐린 주택 거주를 새 주택 거주에 더한다", async () => {
    const regulated = { ...MEMBER, sellingHouseExistingAcquisitionDate: "2018-01-01", residencePeriodMonthsAsset: "12" };
    expect((await go(plain(regulated))).tax).toBeGreaterThan(0);
    expect((await go(plain({ ...regulated, selfRebuildPriorResidenceMonths: "12" }))).tax).toBe(0);
  }, 60_000);

  it("대조 — 「취득일」에 헐기 전 날짜를 넣은 입력(판정 메뉴 규약)은 싣지 않는다", async () => {
    expect((await go(plain({ ...MEMBER, acquisitionDate: "2012-05-01" }))).text).not.toContain("selfRebuil");
  }, 60_000);

  it("⑧ — 거주 개월 초과 · 헐기 전 취득일이 사용승인일보다 늦음(명부가 없어도)", async () => {
    const asset = { assetKind: "housing", ...MEMBER } as NonNullable<Parameters<typeof selfRebuildIssue>[0]>;
    expect(selfRebuildIssue(asset)).toBeNull();
    expect(selfRebuildIssue({ ...asset, selfRebuildPriorResidenceMonths: "200" })?.field).toBe("selfRebuildPriorResidenceMonths");
    expect(selfRebuildIssue({ ...asset, sellingHouseExistingAcquisitionDate: "2022-06-01" })?.field).toBe("sellingHouseExistingAcquisitionDate");
    expect(blockedFields(plain({ ...MEMBER, selfRebuildPriorResidenceMonths: "200" }))).toContain("selfRebuildPriorResidenceMonths");
  });

  it("다건 — ⑭가 원조합원 표시를 옮긴다", async () => {
    const one = { ...buildPropertyPayload(plain(MEMBER)), propertyId: "p1", propertyLabel: "p1" } as J;
    const res = await MULTI(new NextRequest("http://localhost/api/calc/transfer/multi", {
      method: "POST",
      headers: { "content-type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify({ taxYear: 2023, properties: [one, { ...one, propertyId: "p2", propertyLabel: "p2", householdHousingCount: 2 }] }),
    }));
    const json = (await res.json()) as J;
    expect(res.status).toBe(200);
    const items = json.data.properties;
    expect(items.find((p: J) => p.propertyId === "p1").isExempt).toBe(true);
  }, 60_000);
});

/** 고가주택 — 새 주택 보유 4년 4개월(사용승인 2019-01-01) · 새 주택 거주 12개월 · 헐린 주택 거주 24개월 */
describe("원조합원 — 표2 「거주기간 2년」 대상 판정에는 헐린 주택 거주를 더하지 않는다", () => {
  const NOTICE = "2025두34147";
  const HIGH = { ...MEMBER, acquisitionDate: "2019-01-01", actualSalePrice: "2000000000", residencePeriodMonthsAsset: "12" };
  const PRIOR = { selfRebuildPriorResidenceMonths: "24" };

  it("헐린 주택 거주를 넣어도 세액은 그대로 · 확인 필요 1건", async () => {
    const without = await go(plain(HIGH));
    const withPrior = await go(plain({ ...HIGH, ...PRIOR }));
    expect(without.tax).toBeGreaterThan(0);
    expect(withPrior.tax).toBe(without.tax);
    expect(withPrior.warnings.filter((w) => w.includes(NOTICE) && w.includes("확인 필요"))).toHaveLength(1);
    expect(without.warn).not.toContain(NOTICE);
  }, 60_000);

  it("대조 — 자가 재건축은 종전대로 더한다 · 새 주택 거주만으로 2년이면 말하지 않는다", async () => {
    const self = { ...SELF, actualSalePrice: "2000000000", residencePeriodMonthsAsset: "12" };
    expect((await go(plain({ ...self, ...PRIOR }))).tax).toBeLessThan((await go(plain(self))).tax);
    expect((await go(plain({ ...HIGH, ...PRIOR, residencePeriodMonthsAsset: "30" }))).warn).not.toContain(NOTICE);
  }, 60_000);
});

describe("원조합원 늘어난 부수토지 — 확인 필요", () => {
  const INCREASED = "재산세과-3271";

  it("사용승인일부터 1년 4개월 — 비과세 유지 + 확인 필요", async () => {
    const r = await go(plain(MEMBER));
    expect(r.tax).toBe(0);
    expect(r.warnings.filter((w) => w.includes(INCREASED) && w.includes("확인 필요"))).toHaveLength(1);
  }, 60_000);

  const PROVISOS: [string, J][] = [
    ["해외이주", { provisoReason: "overseas_migration", provisoDepartureDate: "2022-06-01", provisoDepartureOnlyHouse: "yes" }],
    ["수용", { provisoReason: "expropriation", provisoBusinessApprovalDate: "2023-01-01", provisoExpropriationDate: "2023-03-01" }],
    ["임대 5년 거주", { provisoReason: "rental_5yr_residence", provisoRentalLeaseResidenceMonths: "72", provisoRentalLeaseStartDate: "2000-01-01" }],
  ];
  it.each(PROVISOS)("대조 — §154① 단서(%s)로 보유기간 제한을 받지 않으면 말하지 않는다", async (_n, proviso) => {
    const r = await go(plain(MEMBER, { form: { isRegulatedArea: false, ...proviso } }));
    expect(r.warn).not.toContain(INCREASED);
  }, 60_000);

  it("대조 — 사용승인일부터도 2년이거나 자가 재건축이면 말하지 않는다", async () => {
    expect((await go(plain(MEMBER, { transferDate: "2024-05-01" }))).warn).not.toContain(INCREASED);
    expect((await go(plain(SELF))).warn).not.toContain(INCREASED);
  }, 60_000);
});

describe("원조합원 — 헐기 전 주택을 산 뒤의 부수토지는 토지 취득일부터(공사기간 포함)", () => {
  const SEP = (l: string): J => ({
    hasSeperateLandAcquisitionDate: true, landAcquisitionDate: l, landAcquisitionPrice: "100000000", buildingAcquisitionPrice: "400000000",
  });
  const single = (house: J, land: string) =>
    plain({ ...SEP(land), standardPricePerSqmAtTransfer: "1000000", acquisitionArea: "100", transferArea: "100", buildingStandardPriceAtTransfer: "300000000", ...house });
  const card = (house: J, land: string) =>
    mkForm({
      ...base,
      assets: [
        HOUSE({ actualSalePrice: "600000000", buildingFootprintArea: "100", ...house }),
        LAND({ landNature: "appurtenant", acquisitionDate: land, actualSalePrice: "200000000", appurtenantLandZone: "metropolitan_residential" }),
      ],
    });
  const GENERAL_2012 = { acquisitionDate: "2012-05-01" };

  it("단건 · 토지 2021-09-01 — 1년 8개월 · 토지분 과세(일반 2012년 주택과 같다)", async () => {
    const r = await go(single(MEMBER, "2021-09-01"));
    expect(r.tax).toBe((await go(single(GENERAL_2012, "2021-09-01"))).tax);
    expect(r.tax).toBeGreaterThan(0);
    expect(r.text).toContain("헐기 전 주택 취득 후 취득한 부수토지(보유 1년 8개월)");
  }, 60_000);

  it("공사기간을 빼지 않는다 — 토지 2020-01-01은 3년 4개월(0)", async () => {
    expect((await go(single(MEMBER, "2020-01-01"))).tax).toBe(0);
  }, 60_000);

  it.each(["2021-09-01", "2021-12-31", "2022-01-01", "2022-01-02"])("카드 · 토지 %s — 토지 카드만 과세", async (land) => {
    const r = await go(card(MEMBER, land));
    expect(r.cards.map((c: J) => c.isExempt)).toEqual([true, false]);
    expect(r.tax).toBe((await go(card(GENERAL_2012, land))).tax);
  }, 60_000);
});

describe("원조합원 — 1세대1주택 판정 메뉴 → 계산기", () => {
  it("「취득일」에 사용승인일을 넣고 헐기 전 취득일을 따로 넣으면 통산해 비과세", async () => {
    const TODAY = "2026-06-10";
    const form = buildCaseForm(
      mkCase(TODAY, {
        isOneHousehold: true, transferDate: "2023-05-01", contractTotalPrice: "800000000",
        asset: {
          assetKind: "housing", addressJibun: "서울특별시 종로구 청운동 1", regionCode: "1111010100", fixedAcquisitionPrice: "500000000",
          ...MEMBER,
        },
      }),
    );
    const judged = await withToday(TODAY, () => runJudgment(form));
    expect(judged.status).toBe(200);
    expect(judged.data.judgment.isExempt).toBe(true);
    expect((await withToday(TODAY, () => runCalc(handoff(form)))).isExempt).toBe(true);
  }, 60_000);
});
