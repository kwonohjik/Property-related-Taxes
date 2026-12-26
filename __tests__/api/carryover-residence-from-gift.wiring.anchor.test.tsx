// @vitest-environment jsdom
/**
 * anchor(배선): 이월과세(「소득세법」 §97의2①) 주택의 거주기간 칸 — 증여 등기접수일부터 센다(표2 거주분은 증여받은 날부터 기산: 사전-2025-법규재산-1126). 폼 → ⑧ → ④ → ⑫ → 엔진.
 *
 * 증여 등기접수일 전 거주는 일반 증여처럼 ⑧이 막고, 증여자와 계속 같은 세대였으면 「증여 전 동일세대 거주기간」 칸으로 안내한다. ⑫도 같은 상한이라 ⑧을 통과한 폼은 400이 나지 않는다.
 * 배우자 증여는 그 칸의 개월을 공제율에도 더한다(사전-2022-법규재산-0523 — `carryover-spouse-residence-0523.wiring.anchor.test.tsx`).
 * 2011-05-01 증여자 취득(6억) · 2024-03-02 증여 · 2027-09-15 18.5억 양도 — 증여 뒤 만 42개월. 세액은 §55① 누진 손계산이다(각 줄 주석).
 */
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn(() => ({ allowed: true, limit: 999, remaining: 999, resetAt: 0 })),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));

import { POST as SINGLE } from "@/app/api/calc/transfer/route";
import { POST as MULTI } from "@/app/api/calc/transfer/multi/route";
import { buildPropertyPayload } from "@/lib/calc/multi-transfer-tax-api";
import { buildTransferTaxRequestBody } from "@/lib/calc/transfer-tax-api";
import { collectStepIssues } from "@/lib/calc/transfer-tax-validate";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import { createDefaultTransferFormData, type TransferFormData } from "@/lib/stores/calc-wizard-store";
import { redevAptForm } from "../calc/_helpers/redev-one-house-route";
import { aAsset, aForm } from "../calc/_helpers/split-carryover-a-form";
import { bAsset, bForm } from "../calc/_helpers/split-carryover-b-form";
import { cAsset, cForm } from "../calc/_helpers/split-carryover-c-form";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;
const GIFT = "2024-03-02";
const NO = { donorRelation: "lineal", donorSameHousehold: "no" };
const YES = { donorRelation: "spouse", donorSameHousehold: "yes", donorHouseholdHoldingStartDate: "2011-05-01" };

async function post(handler: (r: NextRequest) => Promise<Response>, body: unknown): Promise<{ status: number; json: J }> {
  const res = await handler(new NextRequest("http://localhost/api/calc/transfer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
  return { status: res.status, json: await res.json() };
}
const months = (n: number) => ({ residenceInputMode: "direct", residencePeriodMonthsAsset: String(n) });
const lived = (...p: [string, string][]) => ({ residenceInputMode: "interval", residencePeriods: p.map(([moveInDate, moveOutDate]) => ({ moveInDate, moveOutDate })) });
const carried = (c: J, over: J = {}): J => ({
  acquisitionCause: "carryover_gift", acquisitionDate: "",
  carryover: { ...(makeDefaultAsset(1) as J).carryover, giftRegistryDate: GIFT, donorAcquisitionDate: "2011-05-01", donorAcquisitionPrice: "600000000", giftTaxAmount: "30000000", giftDateValuation: "1600000000", ...c },
  ...over,
});
const HOUSE = { assetKind: "housing", actualSalePrice: "1850000000", addressJibun: "제주시 2-2", regionCode: "5011010100", longResidenceFacts: { relatedBuyer: "no", nonResident: "no" } };
function form(assets: J[], over: J = {}): TransferFormData {
  return {
    ...createDefaultTransferFormData(), transferDate: "2027-09-15", contractTotalPrice: String(assets.reduce((s, a) => s + Number(a.actualSalePrice ?? HOUSE.actualSalePrice), 0)), isOneHousehold: true, householdHousingCount: "1",
    householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, bundledSaleMode: "actual", ...(assets.length > 1 ? { assetSplitMode: "companion" } : {}), ...over,
    assets: assets.map((a, i) => ({ ...makeDefaultAsset(i + 1), ...HOUSE, ...a })),
  } as unknown as TransferFormData;
}
const issuesOf = (f: TransferFormData) => [0, 1, 2, 3, 4].flatMap((s) => collectStepIssues(s, f));
const messages = (f: TransferFormData) => issuesOf(f).map((i) => i.message);
const single = (f: TransferFormData) => post(SINGLE, buildTransferTaxRequestBody(f));
const multi = (f: TransferFormData) => post(MULTI, { taxYear: 2027, annualBasicDeductionUsed: 0, properties: [{ ...buildPropertyPayload(f), propertyId: "p1", propertyLabel: "p1" }] });
const field = (j: J) => Object.keys(j.error?.fieldErrors ?? {});
const taxOf = (d: J) => (d.result ?? d.aggregated ?? d).calculatedTax;

const LAND = { assetKind: "land", landNature: "standalone", acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "150000000", actualSalePrice: "150000000", addressJibun: "제주시 9-9", longResidenceFacts: undefined, residenceInputMode: "direct" };

describe("⑧ — 증여 등기접수일 전 거주", () => {
  it("구간 입력 — 오류 1건, 증여 등기접수일과 근거를 적는다. 다른 세대였으면 칸 안내가 없다", () => {
    const m = messages(form([carried(NO, lived(["2011-06-01", "2024-03-01"]))]));
    expect(m).toHaveLength(1);
    expect(m[0]).toContain("거주 구간 #1: 입주일이 증여 등기접수일(2024-03-02)보다 빠릅니다");
    expect(m[0]).toContain("사전-2025-법규재산-1126");
    expect(m[0]).not.toContain("취득 전 임차");
    expect(m[0]).not.toContain("증여 전 동일세대 거주기간");
  });
  it("계속 같은 세대였으면 「증여 전 동일세대 거주기간」 칸으로 안내한다(구간 · 개월)", () => {
    for (const r of [lived(["2011-06-01", "2026-09-01"]), months(183)]) {
      const m = messages(form([carried(YES, r)]));
      expect(m).toHaveLength(1);
      expect(m[0]).toContain("「증여 전 동일세대 거주기간」 칸에 개월 수로 입력하세요");
    }
  });
  it("증여자 관계마다 기산일과 근거를 적는다 — 배우자는 0523, 별도세대 직계는 1126, 회신을 찾지 못한 두 경우는 「확인 필요」", async () => {
    const LINEAL_SAME = { ...YES, donorRelation: "lineal" };
    // [확인 필요, 0523, 1126, 공제율에도 더함]
    for (const [c, expected] of [
      [YES, [false, true, false, true]],
      [{ ...NO, donorRelation: "spouse" }, [true, true, false, false]],
      [LINEAL_SAME, [true, false, false, false]],
      [NO, [false, false, true, false]],
    ] as const) {
      const forms = [form([carried(c, lived(["2011-06-01", "2026-09-01"]))]), form([carried(c, months(100))])];
      const texts = [...forms.flatMap(messages), JSON.stringify((await single(forms[1])).json)];
      expect(texts).toHaveLength(3);
      for (const t of texts) {
        expect(t).toContain("증여 등기접수일 이후 거주만 입력하세요");
        expect(t).not.toContain("엇갈");
        expect([t.includes("확인 필요"), t.includes("사전-2022-법규재산-0523"), t.includes("사전-2025-법규재산-1126"), t.includes("표2 거주기간별 공제율에도 더합니다")], JSON.stringify(c)).toEqual(expected);
      }
    }
  });
  it("개월 직접 입력 — 증여 등기접수일부터 양도일까지가 상한이다", () => {
    const [m, ...rest] = messages(form([carried(NO, months(43))]));
    expect(rest).toEqual([]);
    expect(m).toContain("43개월이 증여 등기접수일(2024-03-02)부터 양도일까지의 42개월을 넘습니다");
    expect(messages(form([carried(NO, months(42))]))).toEqual([]);
  });
  it("칸이 없는 옛 취득일 잔재(매매로 입력했던 날짜)가 기준일이 되지 않는다", () => {
    expect(messages(form([carried(NO, { ...lived(["2011-06-01", "2024-03-01"]), acquisitionDate: "2010-01-01" })]))).toHaveLength(1);
    expect(messages(form([carried(NO, { ...lived(["2024-03-02", "2026-09-01"]), acquisitionDate: "2026-01-01" })]))).toEqual([]);
  });
  it("오류는 고칠 칸으로 이동한다", () => {
    expect(issuesOf(form([carried(NO, lived([GIFT, "2025-03-01"], ["2020-01-01", "2021-01-01"]))])).map((i) => i.field)).toEqual(["residencePeriods.1.moveInDate"]);
    expect(issuesOf(form([carried(NO, months(43))])).map((i) => i.field)).toEqual(["residencePeriodMonthsAsset"]);
  });
});

describe("안내대로 고친 세액(단건 · 다건)", () => {
  it.each([
    // 12.2억 × 6.5/18.5 = 428,648,648 − 표1 30%(보유 16년) 128,594,594 = 300,054,054 − 2,500,000 = 297,554,054 × 38% − 19,940,000
    ["증여 뒤 거주 0개월", NO, months(0), 93_130_540],
    // 표2 보유 40% + 거주 2년 8% = 48% → 222,897,297 − 2,500,000 = 220,397,297 × 38% − 19,940,000
    ["증여 뒤 30개월", NO, lived([GIFT, "2026-09-01"]), 63_810_972],
    ["직계 — 증여 전 같은 세대 150개월은 거주분에 더하지 않는다", { ...YES, donorRelation: "lineal", donorPriorHouseholdResidenceMonths: "150" }, lived([GIFT, "2026-09-01"]), 63_810_972],
    // 배우자 — 30 + 150 = 180개월(15년) → 표2 80% → 85,729,730 − 2,500,000 = 83,229,730 × 24% − 5,760,000
    ["배우자 — 증여 전 같은 세대 150개월을 거주분에 더한다", { ...YES, donorPriorHouseholdResidenceMonths: "150" }, lived([GIFT, "2026-09-01"]), 14_215_135],
  ] as [string, J, J, number][])("%s", async (_n, c, r, tax) => {
    const f = form([carried(c, r)]);
    expect(messages(f)).toEqual([]);
    const [s, m] = [await single(f), await multi(f)];
    expect([s.status, m.status, taxOf(s.json.data), taxOf(m.json.data)]).toEqual([200, 200, tax, tax]);
  });
});

describe("⑧ 통과 ⇔ ⑫ 통과 — 같은 기준일", () => {
  it.each([42, 43, 120, 183, 196, 197])("%i개월 — 단건 · 다건 · 함께 양도(주택이 둘째 자산 포함)", async (n) => {
    const ok = n <= 42;
    const house = carried(NO, months(n));
    const [one, first, second] = [form([house]), form([house, LAND]), form([LAND, house])];
    expect([one, first, second].map((f) => messages(f).length), "⑧").toEqual(ok ? [0, 0, 0] : [1, 1, 1]);
    const r = [await single(one), await multi(one), await single(first), await single(second)];
    expect(r.map((x) => x.status), "⑫").toEqual(ok ? [200, 200, 200, 200] : [400, 400, 400, 400]);
    if (ok) return;
    expect(field(r[0].json)).toEqual(["residencePeriodMonths"]);
    expect(JSON.stringify(r[0].json)).toContain("증여 등기접수일(2024-03-02)부터 양도일까지의 42개월");
    expect(field(r[3].json)).toEqual(["companionAssets.0.residencePeriodMonths"]);
  });
  it("⑫도 계속 같은 세대면 증여 전 거주 칸을 안내한다", async () => {
    const yes = await single(form([carried(YES, months(100))]));
    const no = await single(form([carried(NO, months(100))]));
    expect([yes.status, no.status]).toEqual([400, 400]);
    expect(JSON.stringify(yes.json)).toContain("증여 전 동일세대 거주기간");
    expect(JSON.stringify(no.json)).not.toContain("증여 전 동일세대 거주기간");
  });
  it("파트 이월과세 — 건물을 증여받았으면(토지 · 건물 모두 · 건물만) 같은 규칙이다", async () => {
    // 증여 2023-03-01 · 양도 2025-06-30 = 만 28개월(첫날을 넣는다 — 영 §154⑥)
    const one = { householdHousingCount: "1", isOneHousehold: true };
    for (const [n, count] of [[28, 0], [29, 1]] as const)
      for (const f of [cForm(one, cAsset(months(n))), bForm(one, bAsset(months(n)))]) {
        expect(messages(f).filter((m) => m.includes("거주기간")), String(n)).toHaveLength(count);
        const r = await single(f);
        expect([r.status, field(r.json)]).toEqual(count ? [400, ["residencePeriodMonths"]] : [200, []]);
      }
  });
  it("대조 — 토지만 이월과세면 주택(건물)은 본인이 샀다: 건물 취득일부터 센다", async () => {
    // 건물 매매 2021-03-01 · 양도 2025-06-30 = 만 52개월(토지 증여는 2023-03-01)
    for (const [n, count] of [[52, 0], [53, 1]] as const) {
      const f = aForm("purchase", { householdHousingCount: "1", isOneHousehold: true }, aAsset("purchase", months(n)));
      const m = messages(f).filter((x) => x.includes("거주기간"));
      expect(m, String(n)).toHaveLength(count);
      if (count) expect(m[0]).toContain("취득일(2021-03-01)부터 양도일까지의 52개월");
      expect((await single(f)).status).toBe(count ? 400 : 200);
    }
  });
  it("토지만 본인 — 증여받은 날과 세대 합가일 중 늦은 날부터다", async () => {
    const own = (merge: string) => carried(NO, {
      ...months(30), selfOwns: "land_only", buildingOwnerSameHousehold: true, landOnlyBuildingSoldTogether: true, buildingOwnerHouseholdMerged: true, buildingOwnerHouseholdMergeDate: merge, saleSplitMode: "actual",
      landTransferPrice: "1000000000", buildingTransferPrice: "850000000", landStandardPriceAtTransfer: "1000000000", buildingStandardPriceAtTransfer: "850000000",
      acquisitionArea: "100", transferArea: "100", standardPricePerSqmAtAcq: "2400000", standardPricePerSqmAtTransfer: "10000000", standardPriceAtAcq: "480000000", buildingStandardPriceAtAcq: "240000000", standardPriceAtTransfer: "1850000000",
    });
    const residence = (merge: string) => messages(form([own(merge)])).filter((m) => m.includes("거주기간"));
    expect(residence("2020-01-01")).toEqual([]);
    expect(residence("2025-06-01")[0]).toContain("세대 합가일(2025-06-01)");
    expect((await single(form([own("2020-01-01")]))).status).toBe(200);
    expect((await single(form([own("2025-06-01")]))).status).toBe(400);
    const over = messages(form([{ ...own("2020-01-01"), ...months(43) }])).filter((m) => m.includes("거주기간"));
    expect(over[0]).toContain("증여 등기접수일(2024-03-02)");
  });
});

describe("재개발 완공주택 — 거주를 종전주택 · 신축주택으로 나눠 입력한다", () => {
  const PRE = { redevPriorResidenceStartDate: "2008-06-01", redevPriorResidenceEndDate: "2021-05-31", redevPriorHouseResidenceMonths: "156" };
  const POST = { redevPriorResidenceStartDate: "2020-01-02", redevPriorResidenceEndDate: "2021-05-31", redevPriorHouseResidenceMonths: "16" };
  const apt = (over: J, c: J = NO) =>
    redevAptForm({
      kind: "redevelopment_apt", price: "2000000000",
      assetOver: {
        ...carried({ giftRegistryDate: "2020-01-02", donorAcquisitionDate: "2008-01-01", donorAcquisitionPrice: "400000000", giftTaxAmount: "0", giftDateValuation: "700000000", ...c }), fixedAcquisitionPrice: "", regionCode: "5011010100",
        addressJibun: "제주시 1-1", residenceInputMode: "direct", residencePeriodMonthsAsset: "0", residencePeriods: [], redevApprovalDate: "2021-06-01", redevCompletionDate: "2025-06-01", redevPriorHouseResidenceMonths: "0",
        redevNewHouseResidenceMonths: "0", redevOriginalAssetType: "housing", redevIsSuccessorMember: "no", ...over,
      } as never,
      formOver: { transferDate: "2027-06-15", filingDate: "2027-08-31", residencePeriodMonths: "0" } as never,
    });
  it("종전주택 입주일이 증여 등기접수일보다 빠르면 ⑧ · ⑫가 막는다 — 증여 전 156개월이 표2 거주분으로 들어가 45,990,000이었다", async () => {
    const m = issuesOf(apt(PRE));
    expect(m.map((i) => i.field)).toEqual(["redevPriorResidenceStartDate"]);
    expect(m[0].message).toContain("증여 등기접수일(2020-01-02)보다 앞섭니다");
    expect(m[0].message).toContain("이월과세 카드의 「증여 전 동일세대 거주기간」");
    const r = await single(apt(PRE));
    expect([r.status, field(r.json)]).toEqual([400, ["redevelopment.priorResidenceStartDate"]]);
    // 증여 뒤 거주 16개월은 종전대로 받는다(2년 미만이라 표1 · 세액도 종전과 같다)
    expect(messages(apt(POST))).toEqual([]);
    expect(taxOf((await single(apt(POST))).json.data)).toBe(138_500_000);
  });
  it("종전주택 거주 칸도 증여자 관계마다 같은 문장을 쓴다(⑧ · ⑫)", async () => {
    const SAME = { ...YES, donorHouseholdHoldingStartDate: "2008-01-01" };
    for (const [c, expected] of [[SAME, [false, true, false]], [{ ...SAME, donorRelation: "lineal" }, [true, false, false]], [NO, [false, false, true]]] as const) {
      const f = apt(PRE, c);
      const texts = [...issuesOf(f).map((i) => i.message), JSON.stringify((await single(f)).json)];
      expect(texts).toHaveLength(2);
      for (const t of texts) expect([t.includes("확인 필요"), t.includes("사전-2022-법규재산-0523"), t.includes("사전-2025-법규재산-1126")]).toEqual(expected);
    }
  });
  it("지분 분할 — 첫 카드는 막고, 둘째 이후 증여 지분 카드는 종전 기준(증여자 취득일)을 유지한다", () => {
    const half = { ownershipNumerator: "1", ownershipDenominator: "2" };
    const [gifted, bought] = [apt({ ...PRE, ...half }).assets[0], { ...apt({ ...PRE, ...half }).assets[0], acquisitionCause: "purchase", acquisitionDate: "2008-01-01" }];
    const blocked = (assets: J[]) => messages({ ...apt(PRE), assetSplitMode: "fractional", assets } as unknown as TransferFormData).filter((m) => m.includes("증여 등기접수일(2020-01-02)보다"));
    expect(blocked([gifted, bought])).toHaveLength(1);
    expect(blocked([bought, gifted])).toEqual([]);
  });
  it("거주기간 칸(나눠 입력하지 않음)도 증여 등기접수일부터이고, 같은 세대였으면 칸을 안내한다", () => {
    const direct = { redevPriorHouseResidenceMonths: "", redevNewHouseResidenceMonths: "", redevPriorResidenceStartDate: "", redevPriorResidenceEndDate: "", residencePeriodMonthsAsset: "100" };
    const m = messages(apt(direct, { ...YES, donorHouseholdHoldingStartDate: "2008-01-01" }));
    expect(m).toHaveLength(1);
    expect(m[0]).toContain("증여 등기접수일(2020-01-02)부터 양도일까지의 89개월");
    expect(m[0]).toContain("「증여 전 동일세대 거주기간」 칸에 개월 수로 입력하세요");
  });
});

describe("같은 주택의 지분 분할", () => {
  const half = { ownershipNumerator: "1", ownershipDenominator: "2" };
  const bought = (date: string) => ({ ...half, acquisitionCause: "purchase", acquisitionDate: date, fixedAcquisitionPrice: "300000000" });
  const shares = (a: J, b: J) => form([a, b], { assetSplitMode: "fractional", contractTotalPrice: "1850000000" });
  it("첫 카드가 증여 지분이면 같은 규칙이고, 먼저 취득한 지분이 있으면 그 지분을 첫 카드로 두라고 안내한다", () => {
    const r = lived(["2015-01-01", "2027-09-01"]);
    const m = messages(shares(carried(NO, { ...half, ...r }), bought("2015-01-01")));
    expect(m).toHaveLength(1);
    expect(m[0]).toContain("증여 등기접수일(2024-03-02)");
    expect(m[0]).toContain("먼저 취득한 지분을 첫 번째 카드로");
    const same = messages(shares(carried(NO, { ...half, ...r }), carried(NO, half)));
    expect(same).toHaveLength(1);
    expect(same[0]).not.toContain("첫 번째 카드로");
  });
  it("대조 — 먼저 산 지분이 첫 카드면 막지 않고, 배우자 증여 지분의 거주는 증여 전 · 후로 나눠 싣는다(합은 배우자 취득일부터)", async () => {
    const f = shares({ ...bought("2010-01-01"), ...lived(["2012-01-01", "2027-09-01"]) }, carried({ ...YES, donorAcquisitionDate: "2015-01-01", donorHouseholdHoldingStartDate: "2015-01-01" }, half));
    expect(messages(f)).toEqual([]);
    const body = buildTransferTaxRequestBody(f) as J;
    // 2015-01-01 ~ 2027-09-01 = 만 152개월 = 증여 전 110개월(2024-03-01까지) + 증여 뒤 42개월
    expect([body.companionAssets[0].residencePeriodMonths, body.companionAssets[0].carryoverTaxation.donorPriorHouseholdResidenceMonths]).toEqual([42, 110]);
    // 직계는 종전 기준(증여자 취득일부터 센 합계)을 유지한다
    const lineal = { ...f, assets: [f.assets[0], { ...f.assets[1], carryover: { ...f.assets[1].carryover, donorRelation: "lineal" } }] } as TransferFormData;
    const lb = buildTransferTaxRequestBody(lineal) as J;
    expect([lb.companionAssets[0].residencePeriodMonths, lb.companionAssets[0].carryoverTaxation.donorPriorHouseholdResidenceMonths]).toEqual([152, undefined]);
    expect((await post(SINGLE, body)).status).toBe(200);
  });
});

describe("대조 — 이월과세가 아니면 종전대로", () => {
  it("일반 증여 — 취득일(증여일) 문구 · 칸 안내", () => {
    const gift = { acquisitionCause: "gift", acquisitionDate: GIFT, donorAcquisitionDate: "2011-05-01", giftDonorRelation: "spouse", giftSameHousehold: "yes", giftHouseholdHoldingStartDate: "2011-05-01", publishedValueAtInheritance: "1600000000", fixedAcquisitionPrice: "1600000000" };
    const m = messages(form([{ ...gift, ...lived(["2011-06-01", "2024-03-01"]) }])).filter((x) => x.includes("거주 구간"));
    expect(m).toHaveLength(1);
    expect(m[0]).toContain("취득일(2024-03-02)보다 빠릅니다");
    expect(m[0]).toContain("증여 전 동일세대 거주기간");
    expect(m[0]).not.toContain("증여 등기접수일");
  });
  it("매매 — 취득일 문구", () => {
    const m = messages(form([{ acquisitionCause: "purchase", acquisitionDate: "2020-01-01", fixedAcquisitionPrice: "600000000", ...months(93) }]));
    expect(m).toHaveLength(1);
    expect(m[0]).toContain("취득일(2020-01-01)부터 양도일까지의 92개월");
    expect(m[0]).toContain("취득 전 임차 거주");
  });
});
