/**
 * 상속세 세액공제 리뷰(2026-12-25) medium 묶음 — 라우트 파이프라인·자동 세액 anchor
 * 보고서: docs/review/inheritance-tax-credit-2026-12/report.md
 *
 *   N-10  영리법인 사전증여의 §28 공제도 §30③ 상한에서 뺀다 (상증법 §30③ · 상속증여세과-544 · 재산세제과-470)
 *   N-11  외국납부세액공제는 음수가 되지 않는다 (서일46014-10996 — 공제 합계 중 산출세액을 넘는 부분은 없는 것으로)
 *   N-22  1차 상속개시일 없이 §30 값만 있으면 막는다 (⑧·⑫)
 *   N-27  §30②2호 「N년 이내」 = 국세기본법 §4 → 민법 §157·§160 만료일까지
 *   N-29  달력에 없는 날짜는 막는다 (⑧·⑫)
 *   N-31  순서가 뒤집히면 새 앞 회차부터 다시 계산한 값으로 이 회차 세액을 정한다
 *   N-33  앞 증여 합계 1천만원 미만은 합산하지 않는다 (상증법 §47②)
 */
import { describe, it, expect, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(false),
}));

import { POST } from "@/app/api/calc/inheritance/route";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { priorGiftDateIssue } from "@/lib/calc/prior-gift-date-rule";
import { autoComputeEditedPriorGiftTax } from "@/lib/calc/prior-gift-auto-tax";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { refreshAggregatedPriorGiftTaxes } from "@/lib/calc/prior-gift-auto-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { shortTermReinheritAssetsInput } from "@/lib/calc/inheritance-required-inputs";
import { WHOLE_REINHERIT_NOTICE } from "@/lib/tax-engine/credits/short-term-reinheritance";
import { deriveShortTermReinheritBand } from "@/lib/tax-engine/credits/short-term-reinheritance";
import type { Heir, InheritanceTaxInput, InheritanceTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const SON = { id: "son", relation: "child", name: "아들", birthDate: "1970-04-04" };
const DAU = { id: "dau", relation: "child", name: "딸", birthDate: "1973-07-07" };
const GK = { id: "gk", relation: "legatee", name: "손녀", isHeir: false, isGenerationSkipBeneficiary: true, birthDate: "1995-09-09" };
const CO = { id: "co", relation: "corporate", name: "주식회사 갑", isHeir: false, isForProfit: true };
const cash = (alloc: Record<string, number>) => [
  {
    id: "x1",
    category: "cash",
    name: "예금",
    marketValue: Object.values(alloc).reduce((a, b) => a + b, 0),
    heirAllocations: Object.entries(alloc).map(([heirId, amount]) => ({ heirId, amount })),
  },
];
const body = (o: { death: string; heirs: object[]; items: object[]; gifts?: object[]; credit?: object; extra?: object }) => ({
  decedentType: "resident",
  deathDate: o.death,
  estateItems: o.items,
  preGiftsWithin10Years: o.gifts ?? [],
  heirs: o.heirs,
  deductionInput: { heirs: o.heirs },
  creditInput: { priorGifts: o.gifts ?? [], isFiledOnTime: true, ...o.credit },
  ...o.extra,
});
async function run(b: object) {
  const v8 = validateInheritanceTaxInput(b as unknown as InheritanceTaxInput);
  const res = await POST(
    new NextRequest("http://localhost/api/calc/inheritance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(b),
    }),
  );
  const json = await res.json();
  return { v8, status: res.status, json, r: json.result as InheritanceTaxResult };
}
const sum15 = (r: InheritanceTaxResult) =>
  Object.values(r.heirAllocationResult!.perHeir).reduce((s, h) => s + h.finalTax, 0);

/** 전의 산출세액 전부 재상속 — 1차 상속개시일 뒤 1년 이내(100%) */
const s30 = (paid: number, prior: string) => ({
  shortTermReinheritPriorDeathDate: prior,
  shortTermReinheritTaxPaid: paid,
  shortTermReinheritPriorEstateValue: 5e9,
  shortTermReinheritAssets: [{ name: "예금", priorValue: 5e9 }],
});
const corpGift = { giftDate: "2022-05-01", isHeir: false, beneficiaryType: "corporate", doneeId: "co", giftAmount: 7e8, giftTaxPaid: 0, corporateGiftComputedTax: 1.5e8 };

describe("N-10 — 영리법인 사전증여의 §28 공제와 §30③ 상한", () => {
  const base = { death: "2024-03-10", heirs: [SON, GK, CO], items: cash({ son: 2e9, gk: 8e8 }), gifts: [corpGift] };

  it("🔴 상한 = 산출세액 1,038,000,000 − 영리법인 증여세액공제 150,000,000 = 888,000,000 → 결정세액 86,456,672 (종전 0)", async () => {
    const { v8, status, r } = await run(body({ ...base, credit: s30(3e9, "2023-09-01") }));
    expect([v8, status]).toEqual([null, 200]);
    expect(r.computedTax).toBe(1_038_000_000);
    expect(r.generationSkipSurcharge).toBe(89_130_590);
    expect(r.creditDetail.shortTermReinheritCredit).toBe(888_000_000);
    expect(r.creditDetail.shortTermReinheritDetail).toMatchObject({ limit: 888_000_000, corporatePriorGiftCredit: 150_000_000 });
    // 남는 세액 = 세대생략 할증 89,130,590 − 신고세액공제 3% 2,673,918
    expect(r.finalTax).toBe(86_456_672);
    expect(sum15(r)).toBe(r.finalTax);
  });

  it("상한에 못 미치는 §30은 그대로다 (1억 → 결정 850,816,672)", async () => {
    const { r } = await run(body({ ...base, credit: s30(1e8, "2023-09-01") }));
    expect(r.creditDetail.shortTermReinheritCredit).toBe(100_000_000);
    expect(r.finalTax).toBe(850_816_672);
  });

  it("할증만 남는 구성에서 배부표 합계도 결정세액과 같다 — 상한 627,200,000 − 237,600,000 − 137,800,000", async () => {
    // 남는 세액 = 할증 18,631,011 − 신고세액공제 3% 558,930. 배부표에 줄이기 전 §30 금액을 넘기면 ⑮ 합계가 0으로 어긋난다
    const { r } = await run(
      body({
        death: "2020-07-07",
        heirs: [SON, DAU, GK, CO],
        items: cash({ dau: 1e8, gk: 1.41e8 }),
        gifts: [
          { giftDate: "2015-03-01", isHeir: true, beneficiaryType: "heir", doneeId: "dau", doneeRelation: "lineal_descendant", giftAmount: 1.188e9, giftTaxPaid: 2.376e8 },
          { ...corpGift, giftDate: "2018-05-05", giftAmount: 6.89e8, corporateGiftComputedTax: 1.378e8 },
        ],
        credit: {
          shortTermReinheritPriorDeathDate: "2018-06-01",
          shortTermReinheritTaxPaid: 5.85e8,
          shortTermReinheritPriorEstateValue: 9e8,
          shortTermReinheritAssets: [{ name: "예금", priorValue: 7.9e8 }],
        },
        extra: { deductionInput: { heirs: [SON, DAU, GK, CO], legateeAmountNonHeir: 1.41e8 } },
      }),
    );
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([627_200_000, 18_631_011]);
    expect(r.creditDetail.shortTermReinheritCredit).toBe(251_800_000);
    expect(r.finalTax).toBe(18_072_081);
    expect(sum15(r)).toBe(r.finalTax);
  });

  it("영리법인 증여가 없으면 상한은 종전대로 산출세액이고 echo도 없다", async () => {
    const { r } = await run(body({ ...base, heirs: [SON, GK], gifts: [], credit: s30(3e9, "2023-09-01") }));
    expect(r.creditDetail.shortTermReinheritCredit).toBe(r.computedTax);
    expect(r.creditDetail.shortTermReinheritDetail).not.toHaveProperty("corporatePriorGiftCredit");
  });
});

describe("N-11 — 외국납부세액공제 0 하한", () => {
  const gift = { giftDate: "2020-03-01", isHeir: true, beneficiaryType: "heir", doneeId: "dau", doneeRelation: "lineal_descendant", giftAmount: 8e8, giftTaxBase: 7.5e8, giftTaxPaid: 1.65e8, priorGiftTaxBaseInputMode: "manual" };
  const mk = (extra: object, credit: object = {}) =>
    body({
      death: "2025-07-01",
      heirs: [DAU],
      items: [{ id: "l1", category: "real_estate_land", name: "토지", appraisedValue: 3e8, valuationMethod: "appraisal" }],
      gifts: [gift],
      credit,
      extra,
    });
  const fee = { appraisalFee: { realEstateAppraisalFee: 5_000_000 } };

  it.each([
    ["외국세액 없음", {}],
    ["외국세액 1천만", { foreignTaxPaid: 1e7, foreignInheritanceTaxBase: 1e8 }],
  ])("🔴 감정평가수수료로 과세표준이 증여 과세표준보다 작아져도 음수가 아니다 — %s", async (_n, credit) => {
    const { status, json, r } = await run(mk(fee, credit));
    expect(status, JSON.stringify(json).slice(0, 400)).toBe(200);
    expect(r.taxBase).toBe(745_000_000);
    expect(r.computedTax).toBe(163_500_000);
    // §28 상속인별 한도 합 164,597,315 > 산출세액 — 넘는 부분은 없는 것으로(서일46014-10996)
    expect(r.creditDetail.giftTaxCredit).toBe(163_500_000);
    expect(r.creditDetail.foreignTaxCredit).toBe(0);
    expect(r.finalTax).toBe(0);
    // 별지 제9호 — ㉚·㉘은 ㉕를 넘지 않고 ㉕ − ㉘ = ㊲
    const v = buildFilingForm9Data(r, [DAU] as unknown as Heir[]).values;
    expect([v["㉕"], v["㉚"], v["㉜"], v["㉘"], v["㊲"]]).toEqual([163_500_000, 163_500_000, 0, 163_500_000, 0]);
    // 그 전에 저장된 결과(음수 외국납부세액공제)도 같은 칸 값이다
    const old = { ...r, creditDetail: { ...r.creditDetail, giftTaxCredit: 164_597_315, foreignTaxCredit: -1_097_315 } };
    const o = buildFilingForm9Data(old, [DAU] as unknown as Heir[]).values;
    expect([o["㉚"], o["㉜"], o["㉘"]]).toEqual([163_500_000, 0, 163_500_000]);
  });

  it("수수료가 없으면 종전과 같다 (§28 165,000,000 · 결정 0)", async () => {
    const { r } = await run(mk({}));
    expect(r.creditDetail.giftTaxCredit).toBe(165_000_000);
    expect(r.creditDetail.foreignTaxCredit).toBe(0);
    expect(r.finalTax).toBe(0);
  });
});

describe("N-27 — 경과 구간의 만료일", () => {
  it.each([
    ["2019-02-28", "2020-02-29", 1],
    ["2019-02-28", "2020-03-01", 2],
    ["2010-02-28", "2020-02-29", 10],
    ["2010-02-28", "2020-03-01", 11],
    ["2020-02-29", "2021-02-28", 1],
    ["2020-02-29", "2021-03-01", 2],
    ["2019-03-01", "2020-03-01", 1],
    ["2020-12-31", "2021-12-31", 1],
    ["2020-12-31", "2021-01-01", 1],
    ["2020-12-31", "2022-01-01", 2],
    ["2024-05-05", "2024-05-05", 0],
  ])("%s → %s = %d년 이내", (prior, current, band) => {
    expect(deriveShortTermReinheritBand(prior, current)).toBe(band);
  });
});

describe("N-22 — 1차 상속개시일 필수", () => {
  const mk = (credit: object) => body({ death: "2025-05-06", heirs: [SON], items: cash({ son: 3e9 }), credit });
  const full = { shortTermReinheritTaxPaid: 5e8, shortTermReinheritPriorEstateValue: 3e9, shortTermReinheritAssets: [{ name: "토지", priorValue: 1.2e9 }] };

  it("날짜가 있으면 §30 180,000,000 · 결정 638,260,000", async () => {
    const { v8, r } = await run(mk({ ...full, shortTermReinheritPriorDeathDate: "2023-09-09" }));
    expect(v8).toBeNull();
    expect(r.creditDetail.shortTermReinheritCredit).toBe(180_000_000);
    expect(r.finalTax).toBe(638_260_000);
  });

  it.each([
    ["모두 입력", full],
    ["산출세액만", { shortTermReinheritTaxPaid: 5e8 }],
    ["재산만", { shortTermReinheritAssets: [{ name: "토지", priorValue: 1.2e9 }] }],
  ])("🔴 날짜만 비면 ⑧·⑫가 같은 문구로 막는다 — %s", async (_n, credit) => {
    const { v8, status, json } = await run(mk(credit));
    expect(v8).toMatch(/1차\(전의\) 상속개시일을 입력하세요/);
    expect(status).toBe(400);
    expect(json.issues.map((i: { message: string }) => i.message)).toContain(v8);
  });

  it("2019.12.31. 이전 개시분도 날짜부터 묻는다(상당액 칸은 날짜를 넣어야 보인다)", async () => {
    const { v8 } = await run(body({ death: "2018-05-06", heirs: [SON], items: cash({ son: 3e9 }), credit: full }));
    expect(v8).toMatch(/1차\(전의\) 상속개시일을 입력하세요/);
  });

  it("아무 값도 없으면 막지 않는다", async () => {
    expect((await run(mk({}))).v8).toBeNull();
  });

  it("🔴 N-23 옛 「경과 연수」만 있는 이력도 날짜를 요구한다 — ⑧·⑫ 같은 문구", async () => {
    const { v8, status, json } = await run(mk({ shortTermReinheritTaxPaid: 1e8, shortTermReinheritYears: 2 }));
    expect(v8).toMatch(/1차\(전의\) 상속개시일을 입력하세요 — 예전 입력의 「경과 연수 2년」/);
    expect(status).toBe(400);
    expect(json.issues.map((i: { message: string }) => i.message)).toContain(v8);
  });

  it("N-23 날짜를 넣으면 남은 「경과 연수」는 쓰지 않는다 (2년 3개월 → 3년 이내 80%)", async () => {
    const { v8, r } = await run(mk({ shortTermReinheritPriorDeathDate: "2022-12-10", shortTermReinheritTaxPaid: 1e8, shortTermReinheritYears: 2 }));
    expect(v8).toBeNull();
    expect(r.creditDetail.shortTermReinheritCredit).toBe(80_000_000);
  });
});

describe("N-21 — 재상속분 가액을 비운 입력 (사용자 결정 2026-12-28)", () => {
  // 보고서 재현: 2024-09-10 · 예금 40억 · 자녀 1 · 1차 2021-03-05 · 전의 산출세액 3억
  const mk = (credit: object) =>
    body({ death: "2024-09-10", heirs: [SON], items: cash({ son: 4e9 }), credit: { shortTermReinheritPriorDeathDate: "2021-03-05", shortTermReinheritTaxPaid: 3e8, ...credit } });
  const rows = (...r: [string, string][]) => ({ shortTermReinheritAssets: shortTermReinheritAssetsInput(r.map(([name, value]) => ({ name, value }))) });

  it("④ 이름만 적은 행은 남기고 완전히 빈 행만 뺀다", () => {
    expect(rows(["임야 절반", ""], ["", ""], ["", "1,000"]).shortTermReinheritAssets).toEqual([
      { name: "임야 절반", priorValue: 0 },
      { name: undefined, priorValue: 1000 },
    ]);
    expect(rows(["", ""]).shortTermReinheritAssets).toBeUndefined();
  });

  it.each([
    ["분모 없음", {}],
    ["분모 있음", { shortTermReinheritPriorEstateValue: 2.5e9 }],
  ])("🔴 이름만 적은 행 → ⑧·⑫가 같은 문구로 막는다 (종전 공제 210,000,000) — %s", async (_n, extra) => {
    const { v8, status, json } = await run(mk({ ...rows(["토지", "500,000,000"], ["임야 절반", ""]), ...extra }));
    expect(v8).toContain("「임야 절반」의 가액(1차 상속 당시 평가액)을 입력하세요");
    expect(status).toBe(400);
    expect(json.issues).toContainEqual(expect.objectContaining({ message: v8, path: ["creditInput", "shortTermReinheritAssets", "1", "priorValue"] }));
  });

  it("가액을 다 넣으면 84,000,000 · 결정 1,167,395,000 · 전부 재상속 안내 없음", async () => {
    const { v8, r } = await run(mk({ ...rows(["임야 절반", "1,000,000,000"]), shortTermReinheritPriorEstateValue: 2.5e9 }));
    expect(v8).toBeNull();
    expect(r.creditDetail.shortTermReinheritCredit).toBe(84_000_000);
    expect(r.finalTax).toBe(1_167_395_000);
    expect(r.warnings).not.toContain(WHOLE_REINHERIT_NOTICE);
  });

  it("모두 비우면 종전대로 전부 재상속(210,000,000 · 1,045,175,000)으로 계산하고 알린다 — 산출세액을 재산가액 자리에 넣지 않는다", async () => {
    const { v8, r } = await run(mk(rows(["", ""])));
    expect(v8).toBeNull();
    expect(r.creditDetail.shortTermReinheritCredit).toBe(210_000_000);
    expect(r.finalTax).toBe(1_045_175_000);
    expect(r.warnings.filter((w: string) => w === WHOLE_REINHERIT_NOTICE)).toHaveLength(1);
    expect(r.creditDetail.shortTermReinheritDetail).toMatchObject({ priorEstateValue: 0, perAsset: [{ priorValue: 0, base: 300_000_000 }] });
  });
});

describe("N-28 — 외국세액만 있고 국외 과세표준이 없는 입력 (사용자 결정 2026-12-28)", () => {
  // 보고서 재현: 2025-07-01 · 토지 25억 · 외국세액 1.5억
  const LAND = [{ id: "a", category: "real_estate_land", name: "토지", marketValue: 2.5e9 }];
  const mk = (credit: object) => body({ death: "2025-07-01", heirs: [SON], items: LAND, credit });

  it.each([
    ["빈칸", {}],
    ["0", { foreignInheritanceTaxBase: 0 }],
  ])("🔴 국외 과세표준 %s → ⑧·⑫가 같은 문구로 막는다 (종전 618,860,000 · 경고 0건)", async (_n, base) => {
    const { v8, status, json } = await run(mk({ foreignTaxPaid: 1.5e8, ...base }));
    expect(v8).toMatch(/외국납부세액공제 §29: 국외 상속재산 과세표준을 입력하세요/);
    expect(status).toBe(400);
    expect(json.issues).toEqual([expect.objectContaining({ message: v8, path: ["creditInput", "foreignInheritanceTaxBase"] })]);
  });

  it("국외 과세표준 6억을 넣으면 473,360,000 · 외국세액이 없으면 618,860,000", async () => {
    const full = await run(mk({ foreignTaxPaid: 1.5e8, foreignInheritanceTaxBase: 6e8 }));
    expect(full.v8).toBeNull();
    expect(full.r.creditDetail.foreignTaxCredit).toBe(150_000_000);
    expect(full.r.finalTax).toBe(473_360_000);
    for (const none of [{}, { foreignTaxPaid: 0 }]) {
      const { v8, r } = await run(mk(none));
      expect(v8).toBeNull();
      expect(r.finalTax).toBe(618_860_000);
    }
  });

  it("비거주자는 거주자 요건만 알린다 — 과세표준을 넣으라고 하지 않는다", async () => {
    const { v8, status, json } = await run({ ...mk({ foreignTaxPaid: 1.5e8 }), decedentType: "non_resident" });
    expect(v8).toMatch(/거주자가 사망한 경우에만/);
    expect(status).toBe(400);
    expect(json.issues.map((i: { message: string }) => i.message)).toEqual([v8]);
  });
});

describe("N-29 — 달력에 없는 날짜", () => {
  const gift = (giftDate: string) => ({ giftDate, isHeir: true, beneficiaryType: "heir", doneeId: "son", doneeRelation: "lineal_descendant", giftAmount: 4e8, giftTaxPaid: 6e7 });
  const mk = (o: object) => body({ death: "2025-03-10", heirs: [SON], items: cash({ son: 2e9 }), ...o });

  it.each(["2013-00-07", "2021-02-30", "2021-06-00"])("🔴 증여일 %s — ⑧·⑫ 차단", async (d) => {
    const { v8, status, json } = await run(mk({ gifts: [gift(d)] }));
    expect(v8).toContain("달력에 없는 날짜");
    expect(status).toBe(400);
    expect(JSON.stringify(json.issues)).toContain("달력에 없는 날짜");
  });

  it("10년 밖의 실제 날짜는 가산하지 않는다 (2013-01-07 → 결정 424,860,000)", async () => {
    const { v8, r } = await run(mk({ gifts: [gift("2013-01-07")] }));
    expect(v8).toBeNull();
    expect(r.finalTax).toBe(424_860_000);
  });

  it("🔴 1차 상속개시일 · 상속개시일도 막는다", async () => {
    const st = await run(mk({ credit: s30(1e8, "2021-00-07") }));
    expect(st.v8).toContain("달력에 없는 날짜");
    expect(st.status).toBe(400);
    const death = await run(mk({ death: "2025-00-10" }));
    expect(death.v8).toContain("달력에 없는 날짜");
    expect(death.status).toBe(400);
  });

  it("증여세 사전증여 행도 같은 술어다 · 윤년 2.29.은 실제 날짜다", () => {
    expect(priorGiftDateIssue("2021-02-30", "2025-01-01", "gift")).toContain("달력에 없는 날짜");
    expect(priorGiftDateIssue("2020-02-29", "2025-01-01", "gift")).toBeNull();
  });
});

const row = (giftDate: string, giftAmount: number, extra: Partial<PriorGift> = {}): PriorGift => ({
  giftDate,
  giftAmount,
  giftTaxPaid: 0,
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "c1",
  doneeRelation: "lineal_descendant",
  priorGiftTaxSource: "auto",
  ...extra,
});
/** 증여일 순서로 처음부터 채운 목록 */
function fresh(rows: PriorGift[]): PriorGift[] {
  const out = rows.map((r) => ({ ...r }));
  out
    .map((_, i) => i)
    .sort((a, b) => out[a].giftDate.localeCompare(out[b].giftDate) || a - b)
    .forEach((i) => {
      const tax = autoComputePriorGiftTaxInList(out, i);
      out[i] = out[i].beneficiaryType === "corporate" ? { ...out[i], corporateGiftComputedTax: tax } : { ...out[i], giftTaxPaid: tax };
    });
  return out;
}

describe("N-33 — §47② 1천만원 미만", () => {
  const friend = { doneeId: "f1", isHeir: false, doneeRelation: "none" as const };
  const second = (first: number, extra: Partial<PriorGift>) => fresh([row("2022-04-01", first, extra), row("2023-04-01", 7e8, extra)])[1];

  it("🔴 공제 없는 지인: 앞 800만원은 합산하지 않는다 → 150,000,000 (종전 151,600,000)", () => {
    expect(second(8e6, friend).giftTaxPaid).toBe(150_000_000);
  });
  it("경계: 9,999,999원은 미합산 · 1천만원은 합산(710,000,000 × 30% − 6천만 − 1,000,000 = 152,000,000)", () => {
    expect(second(9_999_999, friend).giftTaxPaid).toBe(150_000_000);
    expect(second(1e7, friend).giftTaxPaid).toBe(152_000_000);
  });
  it("앞 증여가 쓴 §53 공제는 되살아나지 않는다 — 자녀 800만 + 7억: (7억 − 남은 공제 4,200만) → 137,400,000", () => {
    expect(second(8e6, {}).giftTaxPaid).toBe(137_400_000);
  });
  it("미만인 앞 증여가 여럿이면 합계로 판정한다 (600만 + 600만 → 합산)", () => {
    const g = fresh([row("2021-04-01", 6e6, friend), row("2022-04-01", 6e6, friend), row("2023-04-01", 7e8, friend)]);
    // 앞 회차 세액 600,000 × 2 · 합산 (712,000,000 × 30% − 60,000,000) = 153,600,000
    expect(g.map((x) => x.giftTaxPaid)).toEqual([600_000, 600_000, 152_400_000]);
  });
  it("🔴 영리법인도 같다 — 800만 + 7억 → 150,000,000", () => {
    const corp = { doneeId: "co", isHeir: false, beneficiaryType: "corporate" as const, doneeRelation: undefined };
    expect(second(8e6, corp).corporateGiftComputedTax).toBe(150_000_000);
    expect(second(1e7, corp).corporateGiftComputedTax).toBe(152_000_000);
  });
});

describe("N-33 — 같은 날 증여는 1천만원 판정과 관계없이 함께 과세한다 (상증법 §47①)", () => {
  const friend = { doneeId: "f1", isHeir: false, doneeRelation: "none" as const };
  const corp = { doneeId: "co", isHeir: false, beneficiaryType: "corporate" as const, doneeRelation: undefined };
  const D = "2023-04-01";
  const taxOf = (g: PriorGift) => g.corporateGiftComputedTax ?? g.giftTaxPaid;
  const total = (rows: PriorGift[]) => fresh(rows).reduce((s, g) => s + taxOf(g), 0);

  it.each([["지인", friend], ["영리법인", corp]])("🔴 %s 같은 날 800만 + 7억 = 708,000,000 × 30%% − 6천만 = 152,400,000 (입력 순서 무관)", (_n, extra) => {
    expect(total([row(D, 8e6, extra), row(D, 7e8, extra)])).toBe(152_400_000);
    expect(total([row(D, 7e8, extra), row(D, 8e6, extra)])).toBe(152_400_000);
  });

  it.each([["지인", friend], ["영리법인", corp]])("%s 앞선 날 500만(미합산) + 같은 날 800만 + 7억 — 그 날 증여끼리만 합친다", (_n, extra) => {
    const g = fresh([row("2022-04-01", 5e6, extra), row(D, 8e6, extra), row(D, 7e8, extra)]);
    expect(g.map(taxOf)).toEqual([500_000, 800_000, 151_600_000]);
  });

  it("자녀 — 앞선 날 500만이 쓴 공제는 같은 날 증여에서 되살아나지 않는다", () => {
    const g = fresh([row("2022-04-01", 5e6), row(D, 8e6), row(D, 7e8)]);
    // (708,000,000 − 남은 공제 45,000,000) × 30% − 60,000,000 = 138,900,000
    expect(g.map(taxOf)).toEqual([0, 0, 138_900_000]);
  });
});

describe("N-31 — 증여일 수정으로 순서가 뒤집힐 때", () => {
  const init = fresh([row("2017-02-10", 4e8), row("2017-08-20", 1e8)]);

  it("🔴 ① 2월 → 11월: ① 75,000,000 · ② 5,000,000 — 처음부터 입력한 값과 같다 (종전 ① 71,111,112)", () => {
    expect(init.map((g) => g.giftTaxPaid)).toEqual([60_000_000, 20_000_000]);
    const edited = { ...init[0], giftDate: "2017-11-10" };
    const tax = autoComputeEditedPriorGiftTax(init, 0, edited);
    const next = refreshAggregatedPriorGiftTaxes(init, [{ ...edited, giftTaxPaid: tax }, init[1]]);
    expect(next.map((g) => g.giftTaxPaid)).toEqual([75_000_000, 5_000_000]);
    expect(next.map((g) => g.giftTaxPaid)).toEqual(fresh([row("2017-11-10", 4e8), row("2017-08-20", 1e8)]).map((g) => g.giftTaxPaid));
  });

  it("직접 친 앞 회차 값은 다시 계산하지 않고 그 값을 뺀다", () => {
    const manual = [init[0], { ...init[1], giftTaxPaid: 3_000_000, priorGiftTaxSource: "manual" as const }];
    // 합산 산출세액 80,000,000 − 앞 회차 3,000,000
    expect(autoComputeEditedPriorGiftTax(manual, 0, { ...init[0], giftDate: "2017-11-10" })).toBe(77_000_000);
  });
});
