/**
 * anchor — 뒤 회차가 §47② 1천만원 미달로 합산하지 않은 앞 회차의 세액도 §58 납부세액공제에 넣는다(2026-12-27).
 *
 * 상증법 §58① 「가산한 증여재산의 가액(둘 이상의 증여가 있을 때에는 그 가액을 합친 금액을 말한다)에 대하여 납부하였거나 납부할
 * 증여세액」 · 재산세과-602 Σ(회차 산출세액 − 그 회차 납부세액공제) · 재산상속46014-1276.
 * 수정 전(6e0ddf503 실측): 가장 최근 회차 ⑦만 공제 → [A] 공제 50,000,000 · 결정세액 21,320,600.
 * 대조 기준은 상속세 사전증여 자동 세액(`autoComputePriorGiftTaxInList`) — 회차별 세액을 따로 더한다.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { POST } from "@/app/api/calc/gift/route";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { r6PriorInputDates } from "@/lib/calc/gift-r6-prior-input-dates";
import { autoComputePriorGiftTaxInList } from "@/lib/calc/prior-gift-auto-tax";
import { SEPARATE_ROUND_STALE_MESSAGE, resolveRoundComputedTax } from "@/lib/calc/prior-gift-round-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { bgR6PriorGiftFieldIssue } from "@/lib/calc/transfer-bg-r6-gate";
import { nomineeAggregationGate } from "@/lib/tax-engine/gift-nominee-trust-era";
import type { EstateItem, GiftTaxResult, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";

const M = 1_000_000;
/** d 증여일 · g 가액 · b 과세표준 ⑤ · t 산출세액 ⑦ · v 그 회차 과세가액 · c 그 회차 납부세액공제 */
type Row = { d: string; g: number; b: number; t: number; v?: number; c?: number; barred?: true; donor?: PriorGift["donor"]; died?: string; farm?: number };

const prior = (r: Row, donor: PriorGift["donor"] = "other"): PriorGift =>
  ({
    giftDate: r.d,
    giftAmount: r.g,
    donor: r.donor ?? donor,
    ...(donor === "other" ? { sameDonorAsCurrent: true } : {}),
    giftTaxBase: r.b,
    computedTax: r.t,
    giftTaxPaid: r.t,
    isHeir: false,
    ...(r.v !== undefined ? { roundGiftTaxableValue: r.v } : {}),
    ...(r.c !== undefined ? { roundPriorTaxCredit: r.c } : {}),
    ...(r.died ? { donorDeceasedDate: r.died } : {}),
    ...(r.farm !== undefined ? { farmlandReductionApplied: true, farmlandReductionAmount: r.t, farmlandTaxablePortion: r.farm } : {}),
    ...(r.barred ? { giftTaxTimeBarred: true } : {}),
  }) as PriorGift;

function formOf(date: string, amount: number, rows: Row[], donor: PriorGift["donor"] = "other"): FormState {
  const item = { id: "c", category: "cash", name: "c", marketValue: amount } as EstateItem;
  return { ...INITIAL_FORM, giftDate: date, donor, giftItems: [item], priorGifts: rows.map((r) => prior(r, donor)) } as FormState;
}
const blockers = (f: FormState) => [0, 1, 2, 3, 4, 5].map((s) => validateStep(s, f)).filter((m): m is string => !!m);
const schemaMessages = (f: FormState) => {
  const r = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(buildGiftTaxInput(f))));
  return r.success ? [] : r.error.issues.map((i) => i.message);
};
function run(f: FormState): GiftTaxResult {
  expect(blockers(f)).toEqual([]);
  expect(schemaMessages(f)).toEqual([]);
  return calcGiftTax(buildGiftTaxInput(f));
}
const credit = (r: GiftTaxResult) => r.priorGiftCreditDetail!;

const SMALL: Row = { d: "2018-03-01", g: 9_900_000, b: 9_900_000, t: 990_000, c: 0 };
const BIG: Row = { d: "2020-03-01", g: 300 * M, b: 300 * M, t: 50 * M, v: 300 * M };

describe("§58① — 합산하지 않은 앞 회차 세액도 공제한다", () => {
  it("[A] 990만 → 3억(미합산) → 1억: 공제 50,990,000 · 한도 분자 309,900,000 · 결정세액 20,360,300", () => {
    const r = run(formOf("2022-03-01", 100 * M, [SMALL, BIG]));
    expect(r.computedTax).toBe(71_980_000);
    expect(credit(r)).toMatchObject({
      priorComputedTax: 50_990_000,
      priorAddedTaxBase: 309_900_000,
      creditLimit: 54_419_619,
      priorPaidCredit: 50_990_000,
      roundNetTaxesBelowThreshold: true,
      roundNetTaxes: [
        { giftDate: "2018-03-01", computedTax: 990_000, priorTaxCredit: 0 },
        { giftDate: "2020-03-01", computedTax: 50 * M, priorTaxCredit: 0 },
      ],
    });
    expect(r.finalTax).toBe(20_360_300);
  });

  it("[A] 상속세 사전증여 자동 세액과 같은 회차 세액 — 990,000 · 50,000,000 · 20,990,000(합 = 합산 산출세액)", () => {
    const list = [SMALL, BIG, { d: "2022-03-01", g: 100 * M }].map(
      (r) => ({ giftDate: r.d, giftAmount: r.g, giftTaxPaid: 0, isHeir: false, doneeId: "x", doneeRelation: "none" }) as PriorGift,
    );
    list.forEach((g, i) => (g.giftTaxPaid = autoComputePriorGiftTaxInList(list, i)));
    expect(list.map((g) => g.giftTaxPaid)).toEqual([990_000, 50 * M, 20_990_000]);
    const r = run(formOf("2022-03-01", 100 * M, [SMALL, BIG]));
    expect(r.computedTax - credit(r).priorPaidCredit).toBe(20_990_000);
  });

  it("[A] 라우트 — 화면이 보내는 body로 같은 세액", async () => {
    const body = JSON.stringify(buildGiftTaxInput(formOf("2022-03-01", 100 * M, [SMALL, BIG])));
    const res = await POST(new NextRequest("http://localhost/api/calc/gift", { method: "POST", body, headers: { "content-type": "application/json", "x-forwarded-for": "10.9.8.7" } }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect((json.data?.result ?? json.result ?? json.data ?? json).finalTax).toBe(20_360_300);
  });

  it("[D] 소액 회차 둘(600만·600만) → 1억: 공제 1,200,000 · 결정세액 10,864,000", () => {
    const rows: Row[] = [
      { d: "2016-03-01", g: 6 * M, b: 6 * M, t: 600_000, c: 0 },
      { d: "2017-03-01", g: 6 * M, b: 6 * M, t: 600_000, v: 6 * M },
    ];
    const r = run(formOf("2022-03-01", 100 * M, rows));
    expect(credit(r)).toMatchObject({ priorComputedTax: 1_200_000, priorAddedTaxBase: 12 * M });
    expect(r.finalTax).toBe(10_864_000);
  });

  it("[E] 소액 회차가 합산기간 밖 3억을 합산했던 경우 — 그 회차 순세액 1,980,000 · 과세표준은 그 회차 가액 990만까지만", () => {
    const rows: Row[] = [{ d: "2018-03-01", g: 9_900_000, b: 309_900_000, t: 51_980_000, c: 50 * M }, { ...BIG, d: "2020-06-01" }];
    const r = run(formOf("2022-03-01", 100 * M, rows));
    expect(credit(r)).toMatchObject({ priorComputedTax: 51_980_000, priorAddedTaxBase: 309_900_000 });
    expect(r.finalTax).toBe(19_400_000);
  });

  it("[F] 같은 날 두 행(누적 ⑤·⑦ 같은 값) — 앞 소액 회차는 한 번만 더한다", () => {
    const half = { ...BIG, g: 150 * M };
    expect(credit(run(formOf("2022-03-01", 100 * M, [SMALL, half, half]))).priorComputedTax).toBe(50_990_000);
    const twin = { d: "2018-03-01", g: 4_950_000, b: 9_900_000, t: 990_000, c: 0 };
    expect(credit(run(formOf("2022-03-01", 100 * M, [twin, twin, BIG])))).toMatchObject({ priorComputedTax: 50_990_000, priorAddedTaxBase: 309_900_000 });
  });

  it("[B4] 소액 회차 하나는 합산기간 밖 — 합산기간 안 400만의 세액만 더한다", () => {
    const rows: Row[] = [
      { d: "2013-06-01", g: 4 * M, b: 4 * M, t: 400_000 },
      { d: "2016-03-01", g: 4 * M, b: 4 * M, t: 400_000, c: 0 },
      { ...BIG, d: "2019-03-01" },
    ];
    const r = run(formOf("2025-06-01", 1000 * M, rows));
    expect(credit(r)).toMatchObject({ priorComputedTax: 50_400_000, priorAddedTaxBase: 304 * M });
    expect(r.finalTax).toBe(301_864_000);
  });
});

describe("탈락 회차가 더 이른 소액 회차를 합산하지 않은 경우 — 직전 ⑦에서 둘 다 뺀다", () => {
  const rows: Row[] = [
    { ...SMALL, d: "2010-03-01" },
    { ...BIG, d: "2014-03-01" },
    { d: "2018-03-01", g: 100 * M, b: 409_900_000, t: 71_980_000 },
  ];
  it("[B] ⑭ = 71,980,000 − 50,000,000 − 990,000 = 20,990,000 · 결정세액 251,239,700(수정 전 250,279,400)", () => {
    const r = run(formOf("2025-06-01", 1000 * M, rows));
    expect(credit(r).priorComputedTax).toBe(20_990_000);
    expect(r.finalTax).toBe(251_239_700);
  });
  it("[B] 탈락 회차 과세가액이 비면 그 회차 값을 요구하고 칸을 연다", () => {
    const f = formOf("2025-06-01", 1000 * M, [rows[0], { ...rows[1], v: undefined }, rows[2]]);
    expect(blockers(f).some((m) => m.includes("앞 회차(2014-03-01)") && m.includes("그 회차 증여세 과세가액"))).toBe(true);
    expect(r6PriorInputDates("2025-06-01", "other", buildGiftTaxInput(f).priorGiftsWithin10Years).taxableValueDates).toEqual(["2014-03-01"]);
  });
});

describe("§58① 단서 — 부과제척기간 만료", () => {
  const LAST: Row = { d: "2021-03-01", g: 100 * M, b: 409_900_000, t: 71_980_000, barred: true };
  it("[C] 만료 회차 대신 쓰는 회차가 소액 회차를 합산하지 않았으면 그 세액도 더한다 — 50,990,000", () => {
    const r = run(formOf("2022-03-01", 100 * M, [SMALL, BIG, LAST]));
    expect(credit(r)).toMatchObject({ priorComputedTax: 50_990_000, priorAddedTaxBase: 409_900_000 });
    expect(r.finalTax).toBe(40_720_600);
  });
  it("[C′] 소액 회차가 만료면 그 세액은 공제하지 않고 한도 분자에는 남긴다", () => {
    expect(credit(run(formOf("2022-03-01", 100 * M, [{ ...SMALL, barred: true }, BIG])))).toMatchObject({
      priorComputedTax: 50 * M,
      priorAddedTaxBase: 309_900_000,
    });
  });
  it("[C4] 대신 쓰는 회차의 합산 여부를 모르면 지원 불가가 아니라 그 회차 과세가액을 요구한다", () => {
    const rows = (v?: number): Row[] => [{ ...SMALL, d: "2013-06-01" }, { ...BIG, d: "2019-03-01", v }, { d: "2020-03-01", g: 100 * M, b: 409_900_000, t: 71_980_000, barred: true }];
    const f = formOf("2025-06-01", 100 * M, rows());
    expect(blockers(f)[0]).toContain("앞 회차(2019-03-01)");
    expect(r6PriorInputDates("2025-06-01", "other", buildGiftTaxInput(f).priorGiftsWithin10Years).taxableValueDates).toContain("2019-03-01");
    expect(credit(run(formOf("2025-06-01", 100 * M, rows(300 * M)))).priorComputedTax).toBe(50 * M);
  });
});

describe("합산 여부·납부세액공제를 모르면 추정하지 않고 요구한다 (⑧ = ⑫)", () => {
  const noValue = formOf("2022-03-01", 100 * M, [SMALL, { ...BIG, v: undefined }]);
  const noCredit = formOf("2022-03-01", 100 * M, [{ ...SMALL, c: undefined }, BIG]);
  it("가장 최근 회차 과세가액 요구 — 칸도 그 회차에 연다", () => {
    for (const messages of [blockers(noValue), schemaMessages(noValue)]) {
      expect(messages.some((m) => m.includes("가장 최근 회차(2020-03-01)"))).toBe(true);
    }
    expect(r6PriorInputDates("2022-03-01", "other", noValue.priorGifts)).toEqual({
      roundCreditDates: [],
      taxableValueDates: ["2020-03-01"],
      unresolvedValueDate: "2020-03-01",
    });
  });
  it("소액 회차 납부세액공제 요구 — 칸도 그 회차에 연다", () => {
    for (const messages of [blockers(noCredit), schemaMessages(noCredit)]) {
      expect(messages.some((m) => m.includes("앞 회차(2018-03-01)") && m.includes("그 회차 납부세액공제"))).toBe(true);
    }
    expect(r6PriorInputDates("2022-03-01", "other", noCredit.priorGifts).roundCreditDates).toEqual(["2018-03-01"]);
  });
  it("과세가액이 그 회차 가액보다 크면 합산했다 — 종전대로 그 회차 ⑦ 하나(51,980,000)", () => {
    const merged: Row = { d: "2020-03-01", g: 300 * M, b: 309_900_000, t: 51_980_000, v: 309_900_000 };
    const d = credit(run(formOf("2022-03-01", 100 * M, [{ ...SMALL, c: undefined }, merged])));
    expect(d.priorComputedTax).toBe(51_980_000);
    expect(d.roundNetTaxes).toBeUndefined();
  });
  it("공제 안에서 끝난 소액 회차(⑤·⑦ 0)는 아무것도 요구하지 않고 세액도 그대로 19,400,000", () => {
    const rows: Row[] = [
      { d: "2018-03-01", g: 9_900_000, b: 0, t: 0 },
      { d: "2020-03-01", g: 300 * M, b: 259_900_000, t: 41_980_000 },
    ];
    expect(run(formOf("2022-03-01", 100 * M, rows, "father")).finalTax).toBe(19_400_000);
  });
});

describe("같은 판정을 읽는 다른 경로", () => {
  const nominee = [{ category: "deemed_gift", deemedGiftType: "nominee_trust" } as unknown as EstateItem];
  const gate = (giftDate: string, rows: Row[]) =>
    nomineeAggregationGate({ giftItems: nominee, priorGifts: rows.map((r) => prior(r)), giftDate, donor: "other", specialTreatment: undefined, grossUp: false });
  it("명의신탁 — 정상 신고를 ⑤ 불일치로 막지 않는다(가산 회차 C4 · 탈락 회차 C12)", () => {
    expect(gate("2016-06-01", [{ ...SMALL, d: "2012-03-01" }, { ...BIG, d: "2014-03-01" }])).toBeUndefined();
    expect(
      gate("2016-06-01", [
        { ...SMALL, d: "2005-03-01" },
        { ...BIG, d: "2005-09-01" },
        { d: "2010-03-01", g: 100 * M, b: 409_900_000, t: 71_980_000 },
      ]),
    ).toBeUndefined();
  });

  const history = (rows: Row[]) => ({ donor: "other", giftDate: "2022-03-01", priorGifts: rows.map((r) => prior(r)) }) as Record<string, unknown>;
  const saved = (creditValue: number) =>
    ({ computedTax: 71_980_000, taxBase: 409_900_000, creditDetail: { giftTaxCredit: creditValue }, priorGiftCreditDetail: { priorComputedTax: creditValue } }) as Record<string, unknown>;
  it("이력 불러오기 — 고친 뒤 이력은 그 회차 세액 20,990,000 · 과세표준 1억", () => {
    expect(resolveRoundComputedTax(history([SMALL, BIG]), saved(50_990_000), "inheritance", true, 100 * M)).toMatchObject({
      kind: "ok",
      roundComputedTax: 20_990_000,
      roundTaxBase: 100 * M,
    });
  });
  it("이력 불러오기 — 이번 회차가 공제를 받았으면 과세표준은 그 회차 몫만(50,000,000, 수정 전 59,900,000)", () => {
    const result = { ...saved(50_990_000), taxBase: 359_900_000 };
    expect(resolveRoundComputedTax(history([SMALL, BIG]), result, "inheritance", true, 100 * M)).toMatchObject({ roundTaxBase: 50 * M });
  });
  it("이력 불러오기 — 고치기 전 이력(공제 50,000,000)·합산 여부를 모르는 이력은 다시 계산하게 한다", () => {
    for (const rows of [[SMALL, BIG], [SMALL, { ...BIG, v: undefined }]]) {
      for (const mode of ["gift", "inheritance"] as const) {
        expect(resolveRoundComputedTax(history(rows), saved(50 * M), mode, true, 100 * M)).toMatchObject({
          kind: "excluded",
          message: SEPARATE_ROUND_STALE_MESSAGE,
        });
      }
    }
  });
});

describe("반박 검토(2026-12-27) — 이번 규칙이 손대면 안 되는 경우", () => {
  // 부는 2004-10-01 사망 — 2006·2012 회차 합산에 든 적이 없다(재산-58). 1천만원 미만 회차는 없다
  const withFather: Row[] = [
    { d: "2004-03-01", g: 500 * M, b: 470 * M, t: 84 * M, v: 500 * M, c: 0, donor: "father", died: "2004-10-01" },
    { d: "2006-03-01", g: 100 * M, b: 100 * M, t: 10 * M, v: 100 * M, c: 0 },
    { d: "2012-03-01", g: 300 * M, b: 370 * M, t: 64 * M, v: 400 * M, c: 10 * M },
  ];
  const mother = (rows: Row[]) => {
    const f = formOf("2017-06-01", 100 * M, rows, "mother");
    return { ...f, priorUsedDeduction: "0" } as FormState;
  };
  it("사망한 증여자의 회차는 직전 ⑦에서 빼지 않는다 — 그 행이 없는 입력과 같은 ⑭ 54,000,000", () => {
    const ofRows = (rows: Row[]) => credit(calcGiftTax(buildGiftTaxInput(mother(rows)))).priorComputedTax;
    expect(ofRows(withFather)).toBe(54 * M);
    expect(ofRows(withFather.slice(1))).toBe(54 * M);
  });
  it("앞 회차가 §71 감면 농지(㉯ < 가액)면 농지 전액 기준 ⑦을 더하지 않는다(종전대로 50,000,000)", () => {
    const farm: Row = { d: "2018-03-01", g: 584 * M, b: 534 * M, t: 100_200_000, farm: 1_165_669 };
    expect(credit(calcGiftTax(buildGiftTaxInput(formOf("2022-03-01", 100 * M, [farm, BIG], "father")))).priorComputedTax).toBe(50 * M);
  });
  it("만료 회차가 낀 신고 — 공제에 쓰지 않는 값은 요구하지 않는다", () => {
    const bare = { ...SMALL, c: undefined };
    const bigBare = { ...BIG, v: undefined };
    expect(run(formOf("2022-03-01", 100 * M, [{ ...bare, barred: true }, bigBare])).finalTax).toBe(21_320_600);
    expect(run(formOf("2022-03-01", 100 * M, [bare, { ...bigBare, barred: true }])).finalTax).toBe(68_860_300);
  });
  it("탈락한 소액 회차가 만료면 직전 ⑦에서 빼지 않는다 — ⑭ 1,730,000 = 750,000 + 980,000(재산세과-602)", () => {
    const rows: Row[] = [
      { d: "2005-01-16", g: 9_400_000, b: 4_400_000, t: 440_000, v: 9_400_000, c: 0, barred: true },
      { d: "2006-12-04", g: 20 * M, b: 20 * M, t: 2 * M, v: 20 * M, c: 0 },
      { d: "2012-04-07", g: 3_100_000, b: 27_500_000, t: 2_750_000, v: 32_500_000, c: 2 * M },
      { d: "2014-09-03", g: 9_800_000, b: 37_300_000, t: 3_730_000, v: 42_300_000, c: 2_750_000 },
    ];
    expect(credit(calcGiftTax(buildGiftTaxInput(formOf("2016-12-18", 5_700_000, rows)))).priorComputedTax).toBe(1_730_000);
  });
  it("과세최저한 소액 회차(⑦ 0)만 있으면 요구하지 않는다 — 19,477,600", () => {
    const tiny: Row = { d: "2018-03-01", g: 400_000, b: 400_000, t: 0 };
    expect(run(formOf("2022-03-01", 100 * M, [tiny, { ...BIG, v: undefined }])).finalTax).toBe(19_477_600);
  });
});

describe("앞뒤가 맞지 않는 「그 회차 증여세 과세가액」은 막는다 (⑧ = ⑫)", () => {
  const both = (big: Row) => {
    const f = formOf("2022-03-01", 100 * M, [SMALL, big]);
    return [blockers(f), schemaMessages(f)];
  };
  it("그 회차 가액보다 작음(0 포함)", () => {
    for (const v of [0, 299 * M]) for (const m of both({ ...BIG, v })) expect(m.some((x) => x.includes("가액 합계보다 작습니다"))).toBe(true);
  });
  it("⑤·⑦은 앞 증여를 합산한 값인데 과세가액에는 빠짐 — 앞 회차 세액 이중 공제(수정 중 실측 52,970,000)를 막는다", () => {
    for (const m of both({ ...BIG, b: 309_900_000, t: 51_980_000 })) expect(m.some((x) => x.includes("과세표준 ⑤에는 그 앞 증여 가액이 더해져"))).toBe(true);
  });
  it("양도세 부담부증여 — 같은 날 행의 과세가액이 다르면 그 회차 과세가액 칸으로 보낸다", () => {
    const bg = (giftDate: string, amount: number, tax: number, value?: number) => ({
      giftDate, giftAmount: String(amount), giftTaxPaid: "0", giftTaxBase: String(amount), computedTax: String(tax),
      ...(value !== undefined ? { roundGiftTaxableValue: String(value) } : {}),
    });
    const issue = bgR6PriorGiftFieldIssue("2022-03-01", {
      bgDonorRelation: "other_relative",
      bgIsGenerationSkip: false,
      bgPriorGifts: [bg("2018-03-01", 9_900_000, 990_000), bg("2020-03-01", 150 * M, 50 * M, 300 * M), bg("2020-03-01", 150 * M, 50 * M, 150 * M)],
    } as Parameters<typeof bgR6PriorGiftFieldIssue>[1]);
    expect(issue?.field).toBe("bgPriorGifts.1.roundGiftTaxableValue");
  });
});
