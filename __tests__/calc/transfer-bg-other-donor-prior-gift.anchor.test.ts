/**
 * anchor — 양도세 계산기 부담부증여: 「이번 증여자와 다른 사람의 증여」(조부모 등) 행 (2027-01-02).
 *
 * 증여재산공제(상증법 §53)는 수증자 기준으로 같은 구분의 증여를 통산하므로, 앞 회차가 그때 받은 공제는 그 전 10년 안의 조부모 증여에
 * 따라 달라진다. 이 화면에는 그 증여를 적을 칸이 없어 같은 사실을 넣어도 증여세 계산기와 세액이 달랐다.
 */
import { describe, expect, it } from "vitest";
import { burdenedGiftInfoSchema } from "@/lib/api/transfer-tax-burdened-gift-schema";
import { refineBgPriorGiftDates } from "@/lib/api/transfer-tax-schema-required-refines";
import { bgDonorChangePatch } from "@/lib/calc/transfer-bg-prior-gifts";
import { bgR6InfoFromAsset } from "@/lib/calc/transfer-bg-prior-gifts";
import { bgR6PriorGiftFieldIssue } from "@/lib/calc/transfer-bg-r6-gate";
import { bgRoundMarriageBirthIssue } from "@/lib/calc/transfer-bg-round-marriage-birth";
import { validateBgPriorGifts } from "@/lib/calc/transfer-tax-validate-bg-priors";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { buildBurdenedGiftGiftTax } from "@/lib/tax-engine/burdened-gift-gift-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { EstateItem, GiftDonorRelation, GiftTaxInput, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const MAN = 10_000;
const TODAY = "2025-06-01";
const DEBT = 10_000 * MAN;
type Row = AssetForm["bgPriorGifts"][number];

/** 금액은 만원 단위 */
const won = (man: number) => String(Math.round(man * MAN));
const own = (giftDate: string, amount: number, base: number, tax: number, extra: Partial<Row> = {}): Row => ({
  giftDate, giftAmount: won(amount), giftTaxPaid: "0", giftTaxBase: won(base), computedTax: won(tax), ...extra,
});
const other = (giftDate: string, amount: number, extra: Partial<Row> = {}): Row => ({
  giftDate, giftAmount: String(amount * MAN), giftTaxPaid: "", fromOtherDonor: true, ...extra,
});
const asset = (rows: Row[], over: Partial<AssetForm> = {}) =>
  ({ ...makeDefaultAsset(1), bgDonorRelation: "lineal_ascendant_adult", bgPriorUsedDeduction: "0", bgPriorGifts: rows, ...over }) as AssetForm;

/** 화면 행 → ⑧ → ④ → ⑫ → 엔진 */
function screen(a: AssetForm, amount: number) {
  expect(validateBgPriorGifts(a, "자산", TODAY)).toBeNull();
  const info = bgR6InfoFromAsset(a);
  const rows = burdenedGiftInfoSchema.shape.priorGiftsWithin10Years.parse(JSON.parse(JSON.stringify(info.priorGiftsWithin10Years)));
  const r = buildBurdenedGiftGiftTax({
    info: { ...info, priorGiftsWithin10Years: rows, priorUsedDeduction: Number(a.bgPriorUsedDeduction) || undefined } as never,
    giftDate: new Date(TODAY), giftValuationMax: amount * MAN + DEBT, assumedDebtAmount: DEBT, gratuitousPortion: amount * MAN,
  })!;
  return [r.taxBase, r.finalTax];
}
/** 증여세 계산기와 같은 엔진 입력 — 행마다 증여자를 직접 싣는다 */
function gift(donor: GiftDonorRelation, donorRelation: GiftTaxInput["deductionInput"]["donorRelation"], amount: number, used: number, rows: Partial<PriorGift>[]) {
  const r = calcGiftTax({
    giftDate: TODAY, donor, donorRelation, isGenerationSkip: donor === "grandparent", isMinorDonee: false,
    giftItems: [{ id: "a", category: "real_estate_building", name: "a", marketValue: amount * MAN + DEBT, assumedDebtForGift: DEBT } as EstateItem],
    priorGiftsWithin10Years: rows.map((p) => ({ isHeir: false, giftTaxPaid: 0, ...p })) as PriorGift[],
    deductionInput: { donorRelation, priorUsedDeduction: used * MAN }, creditInput: { isFiledOnTime: true },
  } as GiftTaxInput);
  return [r.taxBase, r.finalTax];
}
const engineRow = (donor: GiftDonorRelation, giftDate: string, amount: number, base?: number, tax?: number, extra: Partial<PriorGift> = {}): Partial<PriorGift> => ({
  donor, giftDate, giftAmount: amount * MAN, ...(base === undefined ? {} : { giftTaxBase: base * MAN, computedTax: tax! * MAN }), ...extra,
});

describe("조부모 증여 행을 넣으면 증여세 계산기와 세액이 같다", () => {
  // 부 2014-03 3천만(공제 3천만) → 조부 2014-12 1억(공제 2천만) → 부 2017-02 10억(남은 한도 0 → 과세표준 10억)
  // 이번 3천만 = 새 한도 5천만 안 → 과세표준은 2017 회차의 미공제분 10억 그대로
  const father = [own("2014-03-01", 3000, 0, 0), own("2017-02-01", 100_000, 100_000, 24_000)];
  it("부 2014·2017, 조부 2014 → 이번 부 3천만: 1,000,000,000 / 6,780,584 (행이 없으면 980,000,000 / 2,316,124)", () => {
    for (const rows of [[...father, other("2014-12-01", 10_000)], [other("2014-12-01", 10_000), ...father]])
      expect(screen(asset(rows), 3000)).toEqual([1_000_000_000, 6_780_584]);
    expect(
      gift("father", "lineal_ascendant_adult", 3000, 0, [
        engineRow("father", "2014-03-01", 3000, 0, 0), engineRow("grandparent", "2014-12-01", 10_000, 8000, 800), engineRow("father", "2017-02-01", 100_000, 100_000, 24_000),
      ]),
    ).toEqual([1_000_000_000, 6_780_584]);
    expect(screen(asset(father), 3000)).toEqual([980_000_000, 2_316_124]);
  });

  it("세대생략(이번 조부) · 기타 친족도 「다른 사람」 행이 증여세 계산기와 같다", () => {
    const g = asset([own("2014-03-01", 3000, 0, 0, { surcharge: "0" }), other("2014-12-01", 10_000), own("2017-02-01", 100_000, 100_000, 24_000, { surcharge: "72000000" })], { bgIsGenerationSkip: true });
    const gRows = [
      engineRow("grandparent", "2014-03-01", 3000, 0, 0, { additionalGenerationSkipSurcharge: 0, sameDonorAsCurrent: true }),
      engineRow("father", "2014-12-01", 10_000, 8000, 800),
      engineRow("grandparent", "2017-02-01", 100_000, 100_000, 24_000, { additionalGenerationSkipSurcharge: 72_000_000, sameDonorAsCurrent: true }),
    ];
    const g1 = screen(g, 3000);
    expect(g1).toEqual(gift("grandparent", "lineal_ascendant_adult", 3000, 0, gRows));
    expect(g1[0]).toBe(1_000_000_000);

    // 기타 친족 한도 2016 전 5백만 · 이후 1천만: 삼촌 2014-03 300만 → 고모 2014-12 200만 → 삼촌 2017-02 2천만(남은 500만) → 이번 1천만
    const r = asset([own("2014-03-01", 300, 0, 0), other("2014-12-01", 200), own("2017-02-01", 2000, 1500, 150)], { bgDonorRelation: "other_relative" });
    const rel = (d: string, a: number, b: number, t: number, same: boolean) => engineRow("other_relative", d, a, b, t, { sameDonorAsCurrent: same });
    expect(screen(r, 1000)).toEqual(
      gift("other_relative", "other_relative", 1000, 0, [rel("2014-03-01", 300, 0, 0, true), rel("2014-12-01", 200, 0, 0, false), rel("2017-02-01", 2000, 1500, 150, true)]),
    );
  });
});

describe("조부모 증여 때 수증자가 미성년", () => {
  // 조부 2015-05 1억(미성년 공제 2천만) → 부 2020-03 2억(성년, 남은 3천만 공제 → 1.7억) → 이번 부 3천만
  // 조부 공제를 성년 한도 5천만으로 보면 2020 회차 공제가 0이 되어 과세표준이 2천만 커진다
  const rows = (minor: boolean) => [other("2015-05-01", 10_000, minor ? { doneeWasMinorAtGift: true } : {}), own("2020-03-01", 20_000, 17_000, 2400)];
  it("표시하면 180,000,000 / 1,940,000 — 증여세 엔진에 같은 사실을 넣은 값", () => {
    expect(screen(asset(rows(true)), 3000)).toEqual([180_000_000, 1_940_000]);
    expect(
      gift("father", "lineal_ascendant_adult", 3000, 0, [
        engineRow("grandparent", "2015-05-01", 10_000, 8000, 800, { doneeWasMinorAtGift: true }), engineRow("father", "2020-03-01", 20_000, 17_000, 2400),
      ]),
    ).toEqual([180_000_000, 1_940_000]);
    expect(screen(asset(rows(false)), 3000)).toEqual([200_000_000, 5_820_000]);
  });
  it("이번 증여자 본인의 앞 증여에도 표시할 수 있다 — 합산기간이 지난 2014 회차가 쓴 공제가 달라진다", () => {
    // 부 2014-03 3억(미성년 2천만 공제) → 부 2016-03 2억(미성년, 남은 한도 0) → 이번(성년) 부 1억
    // 2014 회차는 합산기간 밖, 2016 회차는 공제 없이 2억이 합산된다 → 이번 공제 5천만 → 과세표준 2.5억
    const mine = (minor: boolean) => {
      const m = minor ? { doneeWasMinorAtGift: true } : {};
      return [own("2014-03-01", 30_000, 28_000, 4600, { ...m, roundGiftTaxableValue: won(30_000) }), own("2016-03-01", 20_000, 48_000, 8600, { ...m, roundGiftTaxableValue: won(50_000) })];
    };
    const viaGift = gift("father", "lineal_ascendant_adult", 10_000, 0, [
      engineRow("father", "2014-03-01", 30_000, 28_000, 4600, { doneeWasMinorAtGift: true, roundGiftTaxableValue: 30_000 * MAN }),
      engineRow("father", "2016-03-01", 20_000, 48_000, 8600, { doneeWasMinorAtGift: true, roundGiftTaxableValue: 50_000 * MAN }),
    ]);
    expect(screen(asset(mine(true)), 10_000)).toEqual(viaGift);
    expect(viaGift[0]).toBe(250_000_000);
    // 더 늦은 회차에만 표시해도 그 전 회차까지 미성년으로 본다
    const rows = mine(true);
    expect(screen(asset([{ ...rows[0], doneeWasMinorAtGift: undefined }, rows[1]]), 10_000)).toEqual(viaGift);
  });
  it("지금도 미성년이면 앞 증여도 미성년 한도로 보아 「그 회차 증여세 과세가액」을 묻지 않는다", () => {
    // 부 2014-03 3억(미성년 공제 2천만) → 부 2020-03 2억 → 이번 부
    const rows = [own("2014-03-01", 30_000, 28_000, 4600), own("2020-03-01", 20_000, 48_000, 8600)];
    expect(validateBgPriorGifts(asset(rows), "자산", TODAY)).toContain("「그 회차 증여세 과세가액」");
    expect(validateBgPriorGifts(asset(rows, { bgDonorRelation: "lineal_ascendant_minor" }), "자산", TODAY)).toBeNull();
  });
  it("지금 성년인 직계존속 관계에서만 싣는다", () => {
    const sent = (over: Partial<AssetForm>) => bgR6InfoFromAsset(asset(rows(true), over)).priorGiftsWithin10Years?.[0];
    expect(sent({})).toHaveProperty("doneeWasMinorAtGift", true);
    for (const bgDonorRelation of ["lineal_ascendant_minor", "other_relative"] as const) expect(sent({ bgDonorRelation })).not.toHaveProperty("doneeWasMinorAtGift");
  });
});

describe("이번 증여자를 바꾸면 「다른 사람의 증여」 답을 지운다", () => {
  const a = asset([other("2024-03-01", 50_000, { doneeWasMinorAtGift: true })]);
  it("부모 → 조부모(세대생략) · 다른 관계: 표시가 지워지고(수증자가 미성년이었다는 답은 남는다) ⑧이 그 회차 산출세액을 요구한다", () => {
    for (const change of [{ bgIsGenerationSkip: true }, { bgDonorRelation: "other_relative" as const }]) {
      const next = { ...a, ...bgDonorChangePatch(a, change) } as AssetForm;
      expect([next.bgPriorGifts[0].fromOtherDonor, next.bgPriorGifts[0].doneeWasMinorAtGift]).toEqual([undefined, true]);
      expect(validateBgPriorGifts(next, "자산", TODAY)).toContain("당시 산출세액을 입력하세요");
    }
  });
  it("수증자 성년·미성년만 바뀌면 그대로 둔다", () => {
    expect(bgDonorChangePatch(a, { bgDonorRelation: "lineal_ascendant_minor" })).toEqual({ bgDonorRelation: "lineal_ascendant_minor" });
  });
});

describe("⑧·④·⑫", () => {
  const grandpa = other("2020-03-01", 5000);
  it("다른 사람의 행은 증여일·가액만 요구하고, 숨은 칸에 남은 값은 싣지 않는다", () => {
    const stale = { ...own("2024-03-01", 5000, 1, 1, { roundMarriageBirthDeduction: "999", donorDeceasedDate: "", giftTaxTimeBarred: true, surcharge: "5" }), fromOtherDonor: true };
    const a = asset([stale]);
    expect(validateBgPriorGifts(a, "자산", TODAY)).toBeNull();
    expect(bgR6InfoFromAsset(a).priorGiftsWithin10Years).toEqual([{ giftDate: "2024-03-01", giftAmount: 5000 * MAN, giftTaxPaid: 0, fromOtherDonor: true }]);
    expect(bgRoundMarriageBirthIssue([stale], TODAY, "lineal_ascendant_adult")).toBeUndefined();
    expect(validateBgPriorGifts(asset([{ ...grandpa, giftAmount: "" }]), "자산", TODAY)).toContain("증여재산가액이 0입니다");
  });

  it("10년 안 다른 사람의 증여·합산되지 않는 1천만원 미만 증여가 있는데 기사용 공제가 공란이면 그 칸을 묻는다(0은 통과)", () => {
    const blank = { bgPriorUsedDeduction: "" };
    expect(validateBgPriorGifts(asset([grandpa], blank), "자산", TODAY)).toContain("다른 사람(같은 공제 구분)에게서 10년 내 받은 사전증여 50,000,000원");
    expect(validateBgPriorGifts(asset([own("2020-03-01", 900, 0, 0)], blank), "자산", TODAY)).toContain("사전증여 합계 9,000,000원이 1천만원 미만이라");
    expect(validateBgPriorGifts(asset([other("2014-03-01", 5000)], blank), "자산", TODAY)).toBeNull(); // 10년이 지났다
    for (const rows of [[grandpa], [own("2020-03-01", 900, 0, 0)]]) expect(validateBgPriorGifts(asset(rows), "자산", TODAY)).toBeNull();
  });

  it("함께 양도 묶음의 둘째 자산은 기사용 공제 공란을 묻지 않는다(첫 자산 값으로 계산)", () => {
    expect(validateBgPriorGifts(asset([grandpa], { bgPriorUsedDeduction: "" }), "자산 2", TODAY, true)).toBeNull();
  });

  it("이번 증여와 같은 날 다른 사람의 증여는 행 대신 공제 칸에 적게 한다", () => {
    expect(validateBgPriorGifts(asset([other(TODAY, 5000)]), "자산", TODAY)).toContain("이번 증여와 같은 날 다른 사람에게서 받은 증여");
  });

  it("같은 날 이번 증여자 행끼리 부과제척기간 만료 표시가 다르면 막는다", () => {
    const pair = (second: boolean) => asset([own("2021-03-01", 5000, 5000, 500, { giftTaxTimeBarred: true }), own("2021-03-01", 5000, 5000, 500, second ? { giftTaxTimeBarred: true } : {})]);
    expect(validateBgPriorGifts(pair(false), "자산", TODAY)).toContain("「증여세 부과제척기간 만료」 표시가 다릅니다");
    expect(validateBgPriorGifts(pair(true), "자산", TODAY)).toBeNull();
  });

  it("같은 날 다른 사람의 행이 앞에 있어도 이동할 칸은 이번 증여자의 행이다", () => {
    // 겹쳐 쌓이지 않는 합산(재산세과-602) — 2016 · 2018 회차의 「그 회차 납부세액공제」를 묻는다
    const mine = [own("2003-12-26", 11_209.4, 8209.4, 820.94), own("2011-06-30", 1523, 9732.4, 973.24), own("2016-12-23", 5734, 2257, 225.7), own("2018-11-02", 5850.9, 8107.9, 810.79)];
    expect(bgR6PriorGiftFieldIssue("2025-12-11", asset(mine))?.field).toBe("bgPriorGifts.2.roundPriorTaxCredit");
    expect(bgR6PriorGiftFieldIssue("2025-12-11", asset([other("2016-12-23", 100), ...mine]))?.field).toBe("bgPriorGifts.3.roundPriorTaxCredit");
  });

  it("관계가 배우자면 남은 표시를 무시하고 합산하며, ⑫는 표시를 거부한다", () => {
    const a = asset([own("2020-03-01", 5000, 0, 0, { fromOtherDonor: true })], { bgDonorRelation: "spouse" });
    expect(bgR6InfoFromAsset(a).priorGiftsWithin10Years?.[0]).not.toHaveProperty("fromOtherDonor");
    const issues = (donorRelation: string) => {
      const out: string[] = [];
      refineBgPriorGiftDates(
        { transferDate: TODAY, burdenedGiftInfo: { donorRelation, priorGiftsWithin10Years: [{ giftDate: "2020-03-01", giftAmount: 1, fromOtherDonor: true }] } } as never,
        { addIssue: (i: { message?: string }) => out.push(i.message ?? "") } as never,
      );
      return out;
    };
    expect(issues("spouse").join()).toContain("배우자에게서 받은 증여에는");
    expect(issues("lineal_ascendant_adult")).toEqual([]);
  });

  it("행 스키마 — 사망일은 형식과 그 회차 증여일 뒤를, 금액 칸은 0 이상 정수를 요구한다", () => {
    const ok = { giftDate: "2021-03-01", giftAmount: 1, giftTaxPaid: 0 };
    const pass = (x: object) => burdenedGiftInfoSchema.shape.priorGiftsWithin10Years.safeParse([{ ...ok, ...x }]).success;
    expect([pass({ donorDeceasedDate: "2023-01-01" }), pass({ roundMarriageBirthDeduction: 0 })]).toEqual([true, true]);
    for (const d of ["2023/01/01", "2021-03-01", "2020-12-31"]) expect(pass({ donorDeceasedDate: d })).toBe(false);
    for (const n of [-1, 1.5]) expect(pass({ roundMarriageBirthDeduction: n })).toBe(false);
  });
});
