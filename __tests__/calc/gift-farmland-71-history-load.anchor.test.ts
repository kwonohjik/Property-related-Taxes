/**
 * anchor — 증여세 사전증여 이력 불러오기: 조특법 §71로 증여세를 감면받은 농지 회차 (2026-12-30)
 *
 * 조특법 §71⑦(2022.12.31. 이전 증여는 ⑥): 감면받은 농지등은 §47② 합산하는 증여재산가액에 포함하지 않는다.
 * 일부만 감면받은 농지의 감면받은 가액 = 농지가액 × 감면세액 ÷ 산출세액(재재산-521, 사전-2024-법규재산-0291).
 * 이번 증여에도 감면 농지가 있으면 앞 농지가액 전액을 합산한다(재재산-1454 · 법규재산-2314).
 * 감면 농지 회차의 §58 기준 ⑤·⑦은 감면분을 빼고 계산한다 — 증여재산공제는 전부 과세부분에서 뺀 것으로 본다
 * (사용자 결정 2026-12-30 · 직접 해석은 찾지 못함, 확인 필요).
 *
 * 수정 전: 불러온 행에 감면 표시·과세부분 ㉯가 없어 감면받은 농지를 전액 합산했다.
 * 이력은 화면이 저장하는 모양(inputData = 증여세 폼, resultData = 엔진 결과) 그대로 만든다. 공통: 부 → 성년 자녀.
 */
import { describe, expect, it } from "vitest";

import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import { validateStep } from "@/components/calc/gift-tax-form-validate";
import { propertySchema } from "@/lib/api/transfer-tax-schema";
import { buildGiftTaxInput } from "@/lib/calc/gift-api";
import { buildGiftBurdenedTransferBody } from "@/lib/calc/gift-burdened-transfer-api";
import { withGiftSimultaneousResults } from "@/lib/calc/gift-simultaneous-total";
import { candidateToPriorGifts } from "@/lib/calc/prior-gift-lookup";
import { filterInheritancePriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import type { CalculationRecord } from "@/lib/storage/types";
import { resolveGiftDeductionRule } from "@/lib/tax-engine/deductions/gift-deductions";
import { farmlandRoundDeduction } from "@/lib/tax-engine/gift-prior-round-rules";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { giftTaxInputSchema } from "@/lib/validators/property-valuation-input";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const NOW = "2023-05-10";
const AUTO_NOTE = "뺀 과세표준";
const MIXED_BASE = "감면분을 뺀 ⑤와 산출세액 ⑦을 입력하세요";
const USED_DEDUCTION = "전액 감면 농지 회차에서 새로 공제받은 증여재산공제";
const DROPPED_UNSUPPORTED = "합산기간이 지난 앞 회차에도 감면 농지가 있어";
const MB_UNSUPPORTED = "이 조합은 계산을 지원하지 않습니다(확인 필요). 실제로 공제받은 혼인·출산 공제액은";

const cash = (v: number, id = "cash"): EstateItem => ({ id, category: "cash", name: "현금", marketValue: v }) as EstateItem;
const farm = (v: number, id = "farm"): EstateItem =>
  ({ id, category: "real_estate_land", name: "농지", marketValue: v, isFarmlandGiftReduction: true }) as unknown as EstateItem;

const form = (giftDate: string, giftItems: EstateItem[], priorGifts: PriorGift[] = [], extra: Partial<FormState> = {}): FormState =>
  ({ ...INITIAL_FORM, giftDate, donor: "father", donorRelation: "lineal_ascendant_adult", giftItems, priorGifts, ...extra }) as FormState;

function rec(id: string, f: FormState): CalculationRecord {
  const result = calcGiftTax(buildGiftTaxInput(f));
  return {
    id, taxType: "gift", clientId: null, title: id, createdAt: "2026-01-01T00:00:00Z",
    inputData: JSON.parse(JSON.stringify(f)),
    resultData: JSON.parse(JSON.stringify(withGiftSimultaneousResults(result, undefined, undefined))),
  } as unknown as CalculationRecord;
}

const candidates = (records: CalculationRecord[], date = NOW) => filterPriorGiftCandidates(records, date, null, [], "father").candidates;
/** 모달에서 모두 골라 담은 행 — 최근 회차 먼저 */
const load = (records: CalculationRecord[]): PriorGift[] => candidates(records).flatMap((c) => candidateToPriorGifts(c));

function layers(f: FormState) {
  const v8 = [0, 1, 2, 3, 4, 5].map((s) => validateStep(s, f)).find(Boolean) ?? null;
  const input = buildGiftTaxInput(f);
  const parsed = giftTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input)));
  const z = parsed.success ? [] : parsed.error.issues.map((i) => i.message);
  return { v8, z, result: calcGiftTax(input) };
}

// 2021 농지 4억 — ⑤ 3.5억 · ⑦ 6천만 전액 감면
const fullFarm = () => rec("A", form("2021-05-10", [farm(4 * EOK)]));
// 2021 농지 10억 — ⑤ 9.5억 · ⑦ 225,000,000 · 감면 1억 → 감면받은 가액 10억×1억÷2.25억 = 444,444,444
const partialFarm = () => rec("P", form("2021-05-10", [farm(10 * EOK)]));
// 2021 농지 2억 + 현금 8억 — ⑤ 9.5억 · ⑦ 225,000,000 · 농지분 45,000,000 전액 감면
const mixedFarm = () => rec("M", form("2021-05-10", [farm(2 * EOK), cash(8 * EOK)]));

describe("불러오기 — 감면 표시·감면세액·과세부분 ㉯", () => {
  it("T1 전액 감면 농지 4억 → 감면 표시·감면세액 60,000,000·㉯ 0", () => {
    const [row] = load([fullFarm()]);
    expect(row.farmlandReductionApplied).toBe(true);
    expect(row.farmlandReductionAmount).toBe(60_000_000);
    expect(row.farmlandTaxablePortion).toBe(0);
    expect([row.giftTaxBase, row.computedTax]).toEqual([350_000_000, 60_000_000]);
  });

  it("일부 감면 10억 → ㉯ 555,555,556 (10억 − 444,444,444) · ⑤·⑦은 이력 값 그대로", () => {
    const [row] = load([partialFarm()]);
    expect([row.farmlandReductionAmount, row.farmlandTaxablePortion]).toEqual([EOK, 555_555_556]);
    expect([row.giftTaxBase, row.computedTax]).toEqual([950_000_000, 225_000_000]);
  });

  it("혼합 농지 2억(전액) + 현금 8억 → ㉯ 8억", () => {
    const [row] = load([mixedFarm()]);
    expect([row.farmlandReductionAmount, row.farmlandTaxablePortion]).toEqual([45_000_000, 800_000_000]);
  });

  it("농지가 아닌 이력에는 농지 칸을 채우지 않는다", () => {
    const [row] = load([rec("C", form("2021-05-10", [cash(4 * EOK)]))]);
    expect(row.farmlandReductionApplied).toBeUndefined();
    expect(row.farmlandReductionAmount).toBeUndefined();
    expect(row.farmlandTaxablePortion).toBeUndefined();
  });

  it("T9 상속 모드 — 전액 감면 농지 이력은 계속 후보에서 뺀다", () => {
    const r = filterInheritancePriorGiftCandidates([fullFarm()], "2025-06-01", []);
    expect(r.candidates).toEqual([]);
    expect(r.warnings.map((w) => w.reason)).toEqual(["farmland_reduced"]);
  });

  it("T9 상속 모드 — 앞 행 ㉯ 0 + 다른 합산 행이 있는 이력은 그 회차 과세표준을 뺄셈하지 않는다", () => {
    const rows = load([rec("C", form("2019-03-01", [cash(1 * EOK)])), fullFarm()]);
    const later = rec("L", form("2022-03-01", [cash(1 * EOK)], rows, { priorUsedDeduction: "0" }));
    const r = filterInheritancePriorGiftCandidates([later], "2025-06-01", []);
    expect(r.candidates).toEqual([]);
    expect(r.warnings.map((w) => w.reason)).toEqual(["round_tax_base_unresolved"]);
  });
});

describe("이번 증여 — 불러온 행 그대로 계산", () => {
  it("T2 이번에도 감면 농지 5억 → 앞 농지 전액 합산 · 감면 40,000,000 · 결정세액 92,150,000", () => {
    // 9억 − 5천만 = 8.5억 → 195,000,000 − §58 60,000,000 − §71 40,000,000(1억 − 6천만) = 95,000,000 × 97%
    const { v8, z, result } = layers(form(NOW, [farm(5 * EOK)], load([fullFarm()])));
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    expect(result.farmlandReductionDetail?.reductionAmount).toBe(40_000_000);
    expect(result.finalTax).toBe(92_150_000);
  });

  it("T3 이번 현금 1억 · 기사용 공제 5천만 → 앞 농지는 합산 제외 · 결정세액 9,700,000", () => {
    const { v8, z, result } = layers(form(NOW, [cash(1 * EOK)], load([fullFarm()]), { priorUsedDeduction: "50000000" }));
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    expect(result.finalTax).toBe(9_700_000);
  });

  it("T4 기사용 공제 공란 → ⑧ 차단 · 「0」이면 통과", () => {
    const f = form(NOW, [cash(1 * EOK)], load([fullFarm()]));
    expect(layers(f).v8).toContain(USED_DEDUCTION);
    expect(layers({ ...f, priorUsedDeduction: "0" }).v8).toBeNull();
  });

  it("T5 앞 현금 회차 + 농지 회차 → 현금 회차만 합산 · 결정세액 14,550,000", () => {
    // 2019 현금 1억(⑤ 5천만 ⑦ 500만), 2021 농지 4억(앞 행 합산 ⑦ 80,000,000)
    const older = rec("C", form("2019-03-01", [cash(1 * EOK)]));
    const farmRound = rec("F", form("2021-05-10", [farm(4 * EOK)], load([older])));
    const rows = load([older, farmRound]);
    expect(rows.map((r) => r.farmlandTaxablePortion)).toEqual([0, undefined]);
    // 2억 − 5천만 = 1.5억 → 20,000,000 − §58 5,000,000 = 15,000,000 × 97%
    const { v8, z, result } = layers(form(NOW, [cash(1 * EOK)], rows, { priorUsedDeduction: "0" }));
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    expect(result.finalTax).toBe(14_550_000);
  });
});

describe("감면 농지 회차 — 불러온 행 그대로 감면분을 빼고 §58 계산", () => {
  const auto = (rows: PriorGift[]) => {
    const x = layers(form(NOW, [cash(1 * EOK)], rows, { priorUsedDeduction: "0" }));
    expect(x.v8).toBeNull();
    expect(x.z).toEqual([]);
    expect(x.result.warnings.join()).toContain(AUTO_NOTE);
    return x.result;
  };

  it("T6 일부 감면 10억 이력 + 이번 현금 1억 → 결정세액 29,100,000", () => {
    // ⑤ 9.5억 − 444,444,444 = 505,555,556 · ⑦ 91,666,666 (직접 고친 값과 같다)
    const r = auto(load([partialFarm()]));
    expect(r.creditDetail.giftTaxCredit).toBe(91_666_666);
    expect(r.finalTax).toBe(29_100_000);
  });

  it("T7 혼합 이력(농지 2억 전액 감면 + 현금 8억) + 이번 현금 1억 → 29,100,000", () => {
    // ⑤ 9.5억 − 2억 = 7.5억 · ⑦ 165,000,000 · 8.5억 → 195,000,000 − 165,000,000 = 30,000,000 × 97%
    const r = auto(load([mixedFarm()]));
    expect(r.creditDetail.giftTaxCredit).toBe(165_000_000);
    expect(r.finalTax).toBe(29_100_000);
  });

  it("혼합 회차를 농지(㉯ 0)·현금 두 행으로 나눠 넣어도 29,100,000", () => {
    const round = { giftDate: "2021-05-10", donor: "father" as const, isHeir: true, giftTaxBase: 950_000_000, computedTax: 225_000_000, giftTaxPaid: 0 };
    const r = auto([
      { ...round, giftAmount: 2 * EOK, farmlandReductionApplied: true, farmlandReductionAmount: 45_000_000, farmlandTaxablePortion: 0 },
      { ...round, giftAmount: 8 * EOK },
    ]);
    expect(r.finalTax).toBe(29_100_000);
  });

  it("⑤·⑦을 감면분을 뺀 값으로 고치면 통과 — 결정세액 29,100,000", () => {
    // ⑤ 555,555,556 − 5천만 = 505,555,556 · ⑦ = ×30% − 6천만 = 91,666,666
    const rows = load([partialFarm()]).map((r) => ({ ...r, giftTaxBase: 505_555_556, computedTax: 91_666_666 }));
    const { v8, z, result } = layers(form(NOW, [cash(1 * EOK)], rows, { priorUsedDeduction: "0" }));
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    // 655,555,556 − 5천만 = 605,555,556 → 121,666,666 − 91,666,666 = 30,000,000 × 97%
    expect(result.finalTax).toBe(29_100_000);
  });

  it("이번에도 감면 농지면 ㉯를 쓰지 않고 앞 농지 전액 합산 — 통과", () => {
    // 11억 − 5천만 = 10.5억 → 260,000,000 − 225,000,000, 5년 한도 1억 소진 → 35,000,000 × 97%
    const { v8, z, result } = layers(form(NOW, [farm(1 * EOK)], load([partialFarm()]), { priorUsedDeduction: "0" }));
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    expect(result.finalTax).toBe(33_950_000);
  });
});

describe("직전 농지 회차에 탈락 회차·사망 증여자 회차가 섞여도 감면분이 남은 ⑤는 막는다", () => {
  /** 이번 2023-05-10 — 앞 회차 현금(2012, 10년 밖) → 2021 농지 10억(앞 회차 합산) → 모달에서 불러온 두 행 */
  const dropoutRows = (olderCash: number): PriorGift[] => {
    const older = rec("O", form("2012-03-01", [cash(olderCash)]));
    const olderRows = candidates([older], "2021-05-10").flatMap((c) => candidateToPriorGifts(c));
    const farmRound = rec("F", form("2021-05-10", [farm(10 * EOK)], olderRows));
    // 2012 증여는 이번 합산기간 밖이라 후보에 없다 — 직접 입력(모달 안내)
    return [...candidates([older, farmRound]).flatMap((c) => candidateToPriorGifts(c)), ...olderRows];
  };
  const fix = (rows: PriorGift[], giftTaxBase: number, computedTax: number) =>
    rows.map((r) => (r.giftDate === "2021-05-10" && r.donor === "father" ? { ...r, giftTaxBase, computedTax } : r));
  const run = (rows: PriorGift[], amount: number) => layers(form(NOW, [cash(amount)], rows, { priorUsedDeduction: "0" }));
  const expectBlocked = (x: ReturnType<typeof layers>, needle: string) => {
    expect(x.v8).toContain(needle);
    expect(x.z).toEqual([x.v8]);
  };

  it("탈락 회차 5억 — 불러온 그대로는 차단 · 뺀 ⑤·⑦은 4,509,760,953", () => {
    const rows = dropoutRows(5 * EOK);
    expect(rows.map((r) => [r.giftDate, r.giftTaxBase, r.computedTax, r.farmlandTaxablePortion])).toEqual([
      ["2021-05-10", 1_450_000_000, 420_000_000, 702_380_953],
      ["2012-03-01", 470_000_000, 84_000_000, undefined], // 2012 성년 자녀 공제 3천만
    ]);
    expectBlocked(run(rows, 100 * EOK), MIXED_BASE);
    // ⑤ 14.5억 − (10억 − 702,380,953) = 1,152,380,953 · ⑦ = ×40% − 1.6억 = 300,952,381
    const x = run(fix(rows, 1_152_380_953, 300_952_381), 100 * EOK);
    expect(x.v8).toBeNull();
    expect(x.z).toEqual([]);
    // 10,652,380,953 → 4,866,190,476 · ⑭ = 300,952,381 − 84,000,000 = 216,952,381 → 4,649,238,095 − 139,477,142
    expect(x.result.finalTax).toBe(4_509_760_953);
  });

  it("탈락 회차 1억 — 불러온 그대로는 차단 · 뺀 ⑤·⑦은 「공제를 나눌 수 없다」로 다시 막지 않는다", () => {
    const rows = dropoutRows(1 * EOK);
    expectBlocked(run(rows, 100 * EOK), MIXED_BASE);
    const fixed = fix(rows, 654_743_084, 136_422_925);
    // 1억: ⑦ 136,422,925 · §58② 한도 121,837,654(앞 회차보다 늘어난 공제 2천만 차감) → 14,585,271 × 97%
    const small = run(fixed, 1 * EOK);
    expect(small.v8).toBeNull();
    expect(small.z).toEqual([]);
    expect(small.result.finalTax).toBe(14_147_713);
    // 100억: 4,817,371,542 − (136,422,925 − 7,000,000) = 4,687,948,617 − 140,638,458
    const big = run(fixed, 100 * EOK);
    expect(big.v8).toBeNull();
    expect(big.result.finalTax).toBe(4_547_310_159);
  });

  it("합산기간이 지난 앞 회차도 감면 농지면 ⑤를 고쳐도 지원하지 않는다", () => {
    const rows: PriorGift[] = [
      {
        giftDate: "2021-05-10", donor: "father", isHeir: true, giftAmount: 10 * EOK, giftTaxBase: 1_100_000_000, computedTax: 280_000_000, giftTaxPaid: 0,
        farmlandReductionApplied: true, farmlandReductionAmount: 80_000_000, farmlandTaxablePortion: 6 * EOK,
      },
      {
        giftDate: "2012-03-01", donor: "father", isHeir: true, giftAmount: 2 * EOK, giftTaxBase: 150_000_000, computedTax: 20_000_000, giftTaxPaid: 0,
        farmlandReductionApplied: true, farmlandReductionAmount: 20_000_000, farmlandTaxablePortion: 0,
      },
    ];
    expectBlocked(run(rows, 1 * EOK), DROPPED_UNSUPPORTED);
    expectBlocked(run(fix(rows, 550_000_000, 105_000_000), 1 * EOK), DROPPED_UNSUPPORTED);
  });

  it("직전 농지 회차에 그 뒤 사망한 모의 증여가 합산돼 있으면 감면분을 뺀 ⑤·⑦을 가액 비율로 나눈다(사용자 결정 2027-01-01)", () => {
    const mom = rec("MOM", form("2019-03-01", [cash(5 * EOK)], [], { donor: "mother" }));
    const momRows = candidates([mom], "2021-05-10").flatMap((c) => candidateToPriorGifts(c));
    const farmRound = rec("F", form("2021-05-10", [farm(10 * EOK)], momRows, { priorUsedDeduction: "0" }));
    const rows = candidates([mom, farmRound])
      .flatMap((c) => candidateToPriorGifts(c))
      .map((r) => (r.donor === "mother" ? { ...r, donorDeceasedDate: "2022-01-01" } : r));
    const raw = run(rows, 10 * EOK);
    expect(raw.v8).toContain(MIXED_BASE);
    expect(raw.z).toEqual([raw.v8]);
    // 302,352,941 × 10억 / 15억 = 201,568,627 · 1,655,882,353 → 502,352,941 − 201,568,627 = 300,784,314 × 97%
    const x = run(fix(rows, 1_155_882_353, 302_352_941), 10 * EOK);
    expect([x.v8, x.z]).toEqual([null, []]);
    expect(x.result.finalTax).toBe(291_760_785);
  });
});

describe("혼인·출산 공제가 있는 일부 감면 회차 — 그 회차 공제는 전부 과세부분에서 뺀 것으로 본다", () => {
  const next = (rows: PriorGift[]) =>
    layers(form("2025-05-10", [cash(1 * EOK)], rows, { priorUsedDeduction: "0", priorUsedMarriageBirthDeduction: "100000000" }));
  // 직접 입력 — 과세부분 ㉯는 비워 둔다
  const direct = (giftAmount: number, giftTaxBase: number, computedTax: number): PriorGift => ({
    giftDate: "2024-05-10", donor: "father", isHeir: true, giftAmount, giftTaxBase, computedTax, giftTaxPaid: 0,
    roundMarriageBirthDeduction: EOK, farmlandReductionApplied: true, farmlandReductionAmount: EOK,
  });

  // 487,179,488 + 1억 − (5천만 + 1억) = 437,179,488 → 77,435,897 − 57,435,897 = 20,000,000 × 97%
  it("이력 불러오기 → 19,400,000", () => {
    const history = rec("W", form("2024-05-10", [farm(10 * EOK)], [], { marriageExemption: "100000000" }));
    const rows = filterPriorGiftCandidates([history], "2025-05-10", null, [], "father").candidates.flatMap((c) => candidateToPriorGifts(c));
    const x = next(rows);
    expect([x.v8, x.z]).toEqual([null, []]);
    expect([x.result.taxBase, x.result.creditDetail.giftTaxCredit, x.result.finalTax]).toEqual([437_179_488, 57_435_897, 19_400_000]);
  });

  it("직접 입력(㉯ 빈칸) → 감면세액 비율로 과세부분을 정해 19,400,000", () => {
    const x = next([direct(10 * EOK, 850_000_000, 195_000_000)]);
    expect([x.v8, x.z]).toEqual([null, []]);
    expect(x.result.finalTax).toBe(19_400_000);
  });

  it("감면분을 이미 뺀 ⑤·⑦을 넣어도 두 번 빼지 않는다", () => {
    const x = next([{ ...direct(10 * EOK, 337_179_488, 57_435_897), farmlandTaxablePortion: 487_179_488 }]);
    expect([x.v8, x.result.finalTax]).toEqual([null, 19_400_000]);
  });

  it("과세부분이 그 회차 공제보다 작으면 ⑧·⑫ 차단 (0으로 바꾸라고 안내하지 않는다)", () => {
    // 7억 → ㉯ 33,333,334 < 1.5억
    const x = next([direct(7 * EOK, 550_000_000, 105_000_000)]);
    expect(x.v8).toContain(MB_UNSUPPORTED);
    expect(x.v8).not.toContain("지워 주세요");
    expect(x.z.join()).toContain(MB_UNSUPPORTED);
  });
});

describe("감면분은 ⑤가 「가액 − 증여재산공제」와 꼭 맞을 때만 뺀다", () => {
  const run = (rows: PriorGift[], amount = 1 * EOK, date = NOW) =>
    layers(form(date, [cash(amount)], rows, { priorUsedDeduction: "0", priorUsedMarriageBirthDeduction: "100000000" }));

  it("앞 현금 5천만 행이 빠진 농지 회차(⑤ 10억 = 농지가액) → 차단", () => {
    const x = run([
      {
        giftDate: "2021-05-10", donor: "father", isHeir: true, giftAmount: 10 * EOK, giftTaxBase: 1_000_000_000, computedTax: 240_000_000, giftTaxPaid: 0,
        farmlandReductionApplied: true, farmlandReductionAmount: EOK, farmlandTaxablePortion: 583_333_334,
      },
    ]);
    expect(x.v8).toContain(MIXED_BASE);
    expect(x.z).toEqual([x.v8]);
  });

  // 2024 농지 3억(㉯ 2억·혼인 1억) + 현금 1억 = ⑤ 2.5억 → 감면분 1억을 뺀 ⑤ 1.5억 · ⑦ 2,000만
  const two = (giftTaxBase: number, computedTax: number): PriorGift[] => {
    const round = { giftDate: "2024-03-01", donor: "father" as const, isHeir: true, giftTaxBase, computedTax, giftTaxPaid: 0 };
    return [
      { ...round, giftAmount: 3 * EOK, farmlandReductionApplied: true, farmlandReductionAmount: 10_000_000, farmlandTaxablePortion: 2 * EOK, roundMarriageBirthDeduction: EOK },
      { ...round, giftAmount: 1 * EOK, roundMarriageBirthDeduction: 0 },
    ];
  };

  it("2행 회차 + 혼인 공제 — 감면분이 공제보다 작아도 뺀다 (불러온 값 = 뺀 값 = 271,600,000)", () => {
    const loaded = run(two(250_000_000, 40_000_000), 10 * EOK, "2025-05-10");
    const adjusted = run(two(150_000_000, 20_000_000), 10 * EOK, "2025-05-10");
    expect([loaded.v8, adjusted.v8]).toEqual([null, null]);
    expect([loaded.result.finalTax, adjusted.result.finalTax]).toEqual([271_600_000, 271_600_000]);
  });

  it("2행 회차 + 혼인 공제 — ⑤가 어느 쪽과도 맞지 않으면 차단", () => {
    const x = run(two(280_000_000, 46_000_000), 10 * EOK, "2025-05-10");
    expect(x.v8).toContain("감면분을 뺀 값인지 확인되지 않아");
    expect(x.z).toEqual([x.v8]);
  });

  it("자동 계산이 쓰는 공제 한도는 §53 직계존속 성년 한도와 같다", () => {
    for (const date of ["2007-01-01", "2013-12-31", "2014-01-01", "2025-05-10"]) {
      expect(farmlandRoundDeduction(date, 0)).toBe(resolveGiftDeductionRule(date).limits.lineal_ascendant_adult);
    }
  });
});

describe("혼인·출산 공제가 있는 전액 감면 회차", () => {
  const history = () => rec("W", form("2024-05-10", [farm(4 * EOK)], [], { marriageExemption: "100000000" }));
  const next = (items: EstateItem[], extra: Partial<FormState>) => {
    const rows = filterPriorGiftCandidates([history()], "2025-05-10", null, [], "father").candidates.flatMap((c) => candidateToPriorGifts(c));
    return layers(form("2025-05-10", items, rows, extra));
  };

  it("합산에서 빠지는 ㉯ 0 행은 혼인·출산 칸을 지우라고 막지 않는다", () => {
    const { v8, z, result } = next([cash(1 * EOK)], { priorUsedDeduction: "50000000", priorUsedMarriageBirthDeduction: "100000000" });
    expect(v8).toBeNull();
    expect(z).toEqual([]);
    expect(result.finalTax).toBe(9_700_000);
  });

  it("통산 1억 한도 검사는 ㉯ 0 행도 계속 센다 — 이번에 공제를 받으려면 누계가 그 행 금액 이상", () => {
    const { v8 } = next([cash(1 * EOK)], { priorUsedDeduction: "50000000", birthExemption: "10000000" });
    expect(v8).toContain("사전증여 행에 입력한 그 회차 혼인·출산 공제액 합계 100,000,000원 이상");
  });

  it("이번에도 감면 농지라 전액 합산해도 칸을 지우라고 막지 않는다", () => {
    const { v8, z } = next([farm(1 * EOK)], { priorUsedMarriageBirthDeduction: "100000000" });
    expect(v8).toBeNull();
    expect(z).toEqual([]);
  });
});

describe("예전 방식으로 저장된 뒤 회차 이력 안내", () => {
  const laterWith = (patch: Partial<PriorGift>, items: EstateItem[] = [cash(1 * EOK)]) => {
    const source = fullFarm();
    const rows = load([source]).map((r) => ({ ...r, ...patch }));
    const later = rec("L", form("2022-03-01", items, rows, { priorUsedDeduction: "0" }));
    return candidates([source, later]).find((c) => c.calculationId === "L");
  };

  it("감면 표시만 있고 ㉯가 빈 앞 행(전액 합산 저장분) → 안내", () => {
    expect(laterWith({ farmlandTaxablePortion: undefined })?.staleFarmlandRound).toBe(true);
  });

  it("감면 표시가 없는 앞 행 → 안내", () => {
    expect(
      laterWith({ farmlandReductionApplied: undefined, farmlandReductionAmount: undefined, farmlandTaxablePortion: undefined })?.staleFarmlandRound,
    ).toBe(true);
  });

  it("㉯ 0으로 계산한 이력 → 안내 없음", () => {
    expect(laterWith({})?.staleFarmlandRound).toBeUndefined();
  });

  it("그 이력의 증여가 감면 농지면(앞 농지 전액 합산이 맞다) 안내 없음", () => {
    expect(laterWith({ farmlandTaxablePortion: undefined }, [farm(1 * EOK)])?.staleFarmlandRound).toBeUndefined();
  });
});

describe("합산기간이 지난 앞 농지 회차 — 이번에도 농지여도 직전 회차 판정은 ㉯로 한다", () => {
  // 2012 농지(㉯ 0, 이번 2023-05-10의 10년 밖) → 2018 현금(그 회차에는 농지가 합산되지 않음) → 2023 농지
  it("2012 농지 산출세액을 2018 산출세액에서 빼지 않는다", () => {
    const old: PriorGift = {
      giftDate: "2012-03-01", donor: "father", isHeir: true, giftAmount: 4 * EOK, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 0,
      farmlandReductionApplied: true, farmlandReductionAmount: 60_000_000, farmlandTaxablePortion: 0,
    };
    const mid: PriorGift = { giftDate: "2018-03-01", donor: "father", isHeir: true, giftAmount: 4 * EOK, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 60_000_000 };
    const r = layers(form(NOW, [farm(1 * EOK)], [mid, old], { priorUsedDeduction: "0" })).result;
    // 5억 − 5천만 = 4.5억 → 80,000,000. §58 = 2018 ⑦ 60,000,000 전액(한도 80,000,000×3.5/4.5)
    expect(r.creditDetail.giftTaxCredit).toBe(60_000_000);
  });
});

describe("사망한 증여자의 전액 감면 농지 — 일반 증여 회차에는 합산된 적이 없어 §58 안분 대상이 아니다", () => {
  it("모의 농지(㉯ 0) → 부의 현금 회차 → 모 사망 → 부 증여: 부 회차 산출세액 전액 공제", () => {
    const mom: PriorGift = {
      giftDate: "2021-05-10", donor: "mother", isHeir: true, giftAmount: 4 * EOK, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 0,
      farmlandReductionApplied: true, farmlandReductionAmount: 60_000_000, farmlandTaxablePortion: 0, donorDeceasedDate: "2022-12-01",
    };
    const dad: PriorGift = { giftDate: "2022-03-01", donor: "father", isHeir: true, giftAmount: 4 * EOK, giftTaxBase: 350_000_000, computedTax: 60_000_000, giftTaxPaid: 60_000_000 };
    const r = layers(form(NOW, [cash(1 * EOK)], [dad, mom], { priorUsedDeduction: "0" })).result;
    expect(r.creditDetail.giftTaxCredit).toBe(60_000_000);
  });
});

describe("이번 증여가 감면 농지 + 부담부 자산 — 양도 route ⑫도 증여 ⑫와 같은 행을 본다", () => {
  const apt = {
    id: "apt", category: "real_estate_apartment", name: "아파트", standardPrice: 4 * EOK, marketValue: 5 * EOK,
    leaseDeposit: 0, mortgageAmount: 3 * EOK, assumedDebtForGift: 3 * EOK, monthlyRent: 0,
    burdenedGiftTransferTax: {
      acquisitionDate: new Date("2015-01-01"), standardPriceAtAcquisition: 1 * EOK, acquisitionMethod: "converted",
      isOneHousehold: false, householdHousingCount: 2, isRegulatedArea: false, wasRegulatedAtAcquisition: false, residencePeriodMonths: 0,
    },
  } as unknown as EstateItem;

  it("증여 ⑫ 통과 = 양도 ⑫ 통과 · 앞 농지는 가액 전액(㉯ 없이)을 싣는다", () => {
    const f = form(NOW, [farm(1 * EOK), apt], load([partialFarm()]), { priorUsedDeduction: "0" });
    expect(layers(f).z).toEqual([]);
    const body = buildGiftBurdenedTransferBody(apt, f);
    const parsed = propertySchema.safeParse(JSON.parse(JSON.stringify(body)));
    expect(parsed.success ? [] : parsed.error.issues.map((i) => i.message)).toEqual([]);
    const [row] = (body.burdenedGiftInfo as { priorGiftsWithin10Years: PriorGift[] }).priorGiftsWithin10Years;
    expect([row.giftAmount, row.farmlandTaxablePortion, row.farmlandReductionApplied]).toEqual([10 * EOK, undefined, true]);
  });

  it("이번 증여에 감면 농지가 없으면 과세부분 ㉯를 그대로 싣고 두 ⑫가 같이 통과한다", () => {
    const f = form(NOW, [apt], load([partialFarm()]), { priorUsedDeduction: "0" });
    const body = buildGiftBurdenedTransferBody(apt, f);
    const parsed = propertySchema.safeParse(JSON.parse(JSON.stringify(body)));
    expect(parsed.success ? [] : parsed.error.issues.map((i) => i.message)).toEqual([]);
    expect(layers(f).z).toEqual([]);
    const [row] = (body.burdenedGiftInfo as { priorGiftsWithin10Years: PriorGift[] }).priorGiftsWithin10Years;
    expect([row.farmlandTaxablePortion, row.giftTaxBase, row.computedTax]).toEqual([555_555_556, 950_000_000, 225_000_000]);
  });
});

describe("직전 회차가 감면세액 0인 농지 증여(5년 한도 소진) — 앞 농지의 감면분이 남은 ⑤를 막는다", () => {
  const exhausted = (): PriorGift[] => {
    const p = partialFarm();
    const pRows = candidates([p], "2022-05-10").flatMap((c) => candidateToPriorGifts(c));
    const q = rec("Q", form("2022-05-10", [farm(1 * EOK)], pRows, { priorUsedDeduction: "0" }));
    return load([p, q]);
  };
  const run = (rows: PriorGift[]) => layers(form(NOW, [cash(1 * EOK)], rows, { priorUsedDeduction: "0" }));

  it("불러온 그대로는 ⑧·⑫ 차단 — 그 회차 행에는 농지 표시가 없다", () => {
    const rows = exhausted();
    expect(rows.map((r) => [r.giftDate, r.giftTaxBase, r.computedTax, r.farmlandReductionApplied])).toEqual([
      ["2022-05-10", 1_050_000_000, 260_000_000, undefined],
      ["2021-05-10", 950_000_000, 225_000_000, true],
    ]);
    const x = run(rows);
    expect(x.v8).toContain(MIXED_BASE);
    expect(x.z).toEqual([x.v8]);
  });

  it("그 회차 ⑤·⑦을 감면분을 뺀 값으로 고치면 29,100,000", () => {
    const x = run(exhausted().map((r) => (r.giftDate === "2022-05-10" ? { ...r, giftTaxBase: 605_555_556, computedTax: 121_666_666 } : r)));
    expect(x.v8).toBeNull();
    expect(x.z).toEqual([]);
    expect(x.result.finalTax).toBe(29_100_000);
  });
});

describe("감면분을 뺀 ⑤인데 앞 회차가 합산한 더 이전 증여 행이 없으면 그 행 입력을 안내한다", () => {
  it("2012 행 없이 ⑤ 654,743,084 → 차단 문구에 더 이전 증여 · 2012 행을 넣으면 통과", () => {
    const older = rec("O", form("2012-03-01", [cash(1 * EOK)]));
    const olderRows = candidates([older], "2021-05-10").flatMap((c) => candidateToPriorGifts(c));
    const farmRound = rec("F", form("2021-05-10", [farm(10 * EOK)], olderRows));
    const rows = candidates([older, farmRound])
      .flatMap((c) => candidateToPriorGifts(c))
      .map((r) => ({ ...r, giftTaxBase: 654_743_084, computedTax: 136_422_925 }));
    expect(rows.map((r) => r.giftDate)).toEqual(["2021-05-10"]);
    const run = (list: PriorGift[]) => layers(form(NOW, [cash(1 * EOK)], list, { priorUsedDeduction: "0" }));
    const x = run(rows);
    expect(x.v8).toContain("더 이전 증여(합산기간이 지난 회차 포함)를 사전증여 행으로 모두 입력하세요");
    expect(x.z).toEqual([x.v8]);
    const y = run([...rows, ...olderRows]);
    expect(y.v8).toBeNull();
    expect(y.z).toEqual([]);
  });
});

describe("직전 회차 ⑤에 증여자가 대신 낸 증여세가 들어 있으면 그 금액을 같은 날짜 행으로 안내한다", () => {
  // 2022 현금 3억 회차 — 대납 가산 60,173,697 → ⑤ 360,173,697 · ⑦ ×20% − 1천만 = 62,034,739
  const round = { giftDate: "2022-05-10", donor: "father" as const, isHeir: true, giftTaxBase: 360_173_697, computedTax: 62_034_739, giftTaxPaid: 0 };
  const run = (rows: PriorGift[]) => layers(form(NOW, [cash(1 * EOK)], rows, { priorUsedDeduction: "0" }));

  it("대납 행이 없으면 차단 문구에 대납 안내 · 같은 날짜 행을 넣으면 9,700,000", () => {
    const rows: PriorGift[] = [{ ...round, giftAmount: 3 * EOK }, ...load([fullFarm()])];
    const x = run(rows);
    expect(x.v8).toContain("증여자가 대신 낸 증여세가 들어 있으면 그 금액을 같은 증여일의 사전증여 행");
    expect(x.z).toEqual([x.v8]);
    // 4억 6,017만 3,697 − 5천만 → 72,034,739 − §58 62,034,739 = 10,000,000 × 97%
    const y = run([{ ...round, giftAmount: 60_173_697 }, ...rows]);
    expect(y.v8).toBeNull();
    expect(y.z).toEqual([]);
    expect(y.result.finalTax).toBe(9_700_000);
  });
});
