import { describe, it, expect } from "vitest";
import {
  evaluatePresumedInheritance,
  evaluatePresumedItem,
  needsVerifiedSplit,
  presumedItemIssue,
  presumedReasonLines,
  presumedRowPeriod,
} from "@/lib/tax-engine/presumed-inheritance";
import { validateInheritanceTaxInput } from "@/lib/calc/inheritance-validate";
import { inheritanceTaxInputSchema } from "@/lib/validators/property-valuation-input";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import { sumPresumedItems } from "@/lib/stores/inheritance-summary";
import type {
  InheritanceTaxInput,
  PresumedCategory,
  PresumedDisposalRow,
  PresumedInheritanceItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * §15 재산별 명세 — 받은 날로 1년·2년을 나눠 합계 칸 금액에 더한다(단위 백만원).
 * 계획서: docs/00-pm/inheritance-presumed-item-rows.plan.md §3-1 · §3-2 · §4 (PR-2)
 */
const M = 1_000_000;
const DEATH = "2023-10-15";
let n = 0;
const row = (name: string, receivedDate: string, amount: number, verified = 0): PresumedDisposalRow => ({
  id: `row_1798_${++n}`, name, receivedDate, amount: amount * M, verifiedUseAmount: verified * M,
});
const item = (category: PresumedCategory, rows: PresumedDisposalRow[], lump: [number, number, number] = [0, 0, 0]): PresumedInheritanceItem => ({
  id: `presumed_1798_${category}`, category,
  amountWithin1Y: lump[0] * M, amountWithin2Y: lump[1] * M, verifiedUseAmount: lump[2] * M, rows,
});
/** [1년, 1~2년, 소명대상, 뺀 확인액, 미소명, 기준금액, 산입액] */
const nums = (it: PresumedInheritanceItem, death = DEATH) => {
  const r = evaluatePresumedItem(it, death);
  return [r.amountWithin1Y, r.amountWithin2Y, r.scrutinyAmount, r.verifiedApplied, r.unverifiedAmount, r.baseDeduction, r.addedAmount].map((v) => v / M);
};

const CASE4_REAL_ESTATE = [
  row("갑토지", "2022-12-10", 180),
  row("APT", "2022-04-10", 430, 300),
  row("단독주택", "2022-01-05", 200),
  row("상가 계약금", "2020-08-10", 40),
  row("상가 중도금", "2021-08-10", 200),
  row("상가 잔금", "2022-08-10", 160),
];

describe("[C1] 교재 사례 4 — 재산별 명세로 넣어도 476", () => {
  it("부동산 476 · 예금(합계 칸 70 + 주식 120) 0 · 영업권 0", () => {
    const items = [
      item("real_estate", CASE4_REAL_ESTATE),
      item("deposit", [row("주식", "2023-03-10", 120)], [70, 0, 0]), // 받은 날은 1년 이내의 임의 날짜
      item("other_asset", [row("영업권", "2023-03-10", 350, 300)]),
    ];
    expect(items.map((i) => nums(i))).toEqual([
      [180, 790, 970, 300, 670, 194, 476],
      [190, 0, 0, 0, 0, 0, 0],
      [350, 0, 350, 300, 50, 70, 0],
    ]);
    expect(evaluatePresumedInheritance(items, DEATH).total).toBe(476 * M);
    expect(sumPresumedItems(items, DEATH)).toBe(476 * M);
    expect(items.map((i) => presumedItemIssue(i, DEATH))).toEqual([null, null, null]);
    expect(presumedReasonLines(evaluatePresumedItem(items[0], DEATH))).toEqual([
      "상속개시일 전 2년보다 앞서 받은 돈 2건 240,000,000원은 넣지 않았습니다.",
    ]);
  });
});

describe("[C8] 기간 경계", () => {
  it.each([
    [DEATH, "2023-10-15", "on_or_after_death"],
    [DEATH, "2023-10-14", "within_1y"],
    [DEATH, "2022-10-15", "within_1y"],
    [DEATH, "2022-10-14", "within_2y"],
    [DEATH, "2021-10-15", "within_2y"],
    [DEATH, "2021-10-14", "before_2y"],
    ["2024-02-29", "2023-02-28", "within_1y"],
    ["2024-02-29", "2023-02-27", "within_2y"],
    ["2024-02-29", "2022-02-28", "within_2y"],
    ["2024-02-29", "2022-02-27", "before_2y"],
    [DEATH, "", "unknown"],
    [DEATH, "2023-02-30", "unknown"],
    ["", "2023-03-10", "unknown"],
  ])("상속개시일 %s · 받은 날 %s → %s", (death, received, expected) => {
    expect(presumedRowPeriod(received, death)).toBe(expected);
  });
});

describe("기간별 합산", () => {
  it("[C6] 명세만 쓰면 확인 금액의 기간을 행이 알려 주므로 묻지 않는다 — 1~2년분 확인 100은 빼지 않음", () => {
    const it6 = item("real_estate", [row("갑", "2023-03-10", 300), row("을", "2022-03-10", 100, 100)]);
    expect(needsVerifiedSplit(it6, DEATH)).toBe(false);
    expect(nums(it6)).toEqual([300, 100, 300, 0, 300, 60, 240]);
    expect(presumedItemIssue(it6, DEATH)).toBeNull();
  });

  it("[C8a] 기간 밖 행은 금액과 확인 금액이 모두 빠진다", () => {
    const base = [row("갑", "2023-03-10", 300)];
    const out = [row("옛 계약금", "2020-03-10", 400, 400), row("당일", "2023-10-15", 500, 500)];
    expect(nums(item("real_estate", [...base, ...out]))).toEqual(nums(item("real_estate", base)));
    const text = presumedReasonLines(evaluatePresumedItem(item("real_estate", [...base, ...out]), DEATH)).join("\n");
    expect(text).toContain("2년보다 앞서 받은 돈 1건 400,000,000원은 넣지 않았습니다");
    expect(text).toContain("당일 이후에 받은 돈 1건 500,000,000원은 넣지 않았습니다. 남아 있는 현금·예금은");
  });

  it("[C9] 상속개시일을 바꾸면 행의 기간이 다시 나뉜다", () => {
    const it9 = item("real_estate", CASE4_REAL_ESTATE);
    expect(nums(it9, "2023-10-15").slice(0, 2)).toEqual([180, 790]);
    expect(nums(it9, "2023-08-05").slice(0, 2)).toEqual([340, 830]); // 잔금(2022.8.10.)이 1년 이내, 중도금(2021.8.10.)이 2년 이내로 들어온다
  });

  it("합계 칸 + 명세 — 합계 칸의 한쪽 기간이 0이면 묻지 않고, 둘 다 있으면 합계 칸 몫만 묻는다", () => {
    const y1Row = [row("갑", "2023-03-10", 300, 50)];
    // 합계 칸은 1~2년분뿐 → 그 확인액 100은 1년 이내분이 아니다
    expect(nums(item("real_estate", y1Row, [0, 100, 100]))).toEqual([300, 100, 300, 50, 250, 60, 190]);
    // 합계 칸은 1년 이내분뿐
    expect(nums(item("real_estate", y1Row, [80, 0, 30]))).toEqual([380, 0, 380, 80, 300, 76, 224]);
    const both = item("real_estate", [row("갑", "2023-03-10", 200, 50)], [80, 100, 60]);
    expect(needsVerifiedSplit(both, DEATH)).toBe(true);
    expect(evaluatePresumedItem(both, DEATH).outcome).toBe("needs_split");
    expect(nums({ ...both, verifiedUseAmountWithin1Y: 20 * M })).toEqual([280, 100, 280, 70, 210, 56, 154]);
  });

  it("[C10] 통장 근거가 있는 합계 칸에 유가증권 명세를 더한다", () => {
    const totals = { withdrawal: 150 * M, deposit: 0, separateDeposit: 0, netWithdrawal: 150 * M };
    const it10 = { ...item("deposit", [row("주식", "2023-03-10", 120)], [150, 0, 0]), passbook: { deathDate: DEATH, within1Y: totals, within2Y: totals } };
    expect(nums(it10)).toEqual([270, 0, 270, 0, 270, 54, 216]);
  });

  it("[C11] 2002년 상속개시 — 명세를 써도 기준금액을 빼지 않는다", () => {
    expect(nums(item("real_estate", [row("갑", "2002-03-10", 300, 100)]), "2002-06-30")).toEqual([300, 0, 300, 100, 200, 60, 200]);
  });
});

describe("[C12] 행 오류 — ⑧ · ⑫ · 단계 진행이 같은 문구로 막는다", () => {
  const heir = { id: "h1", relation: "child", name: "자녀", birthDate: "1970-01-01" };
  const estateItems = [{ id: "e", category: "cash", name: "현금", marketValue: 100 * M }];
  const input = (p: PresumedInheritanceItem) =>
    ({
      decedentType: "resident", deathDate: DEATH, estateItems, presumedItems: [p], heirs: [heir], preGiftsWithin10Years: [],
      funeralExpense: 0, debts: 0, deductionInput: { heirs: [heir] }, creditInput: { isFiledOnTime: true },
    }) as unknown as InheritanceTaxInput;
  const parse = (p: PresumedInheritanceItem) => inheritanceTaxInputSchema.safeParse(JSON.parse(JSON.stringify(input(p))));
  const form = (p: PresumedInheritanceItem) =>
    ({ ...INITIAL_FORM, deathDate: DEATH, estateItems, presumedItems: [p] }) as unknown as typeof INITIAL_FORM;
  const ok = row("갑토지", "2023-03-10", 100);

  it.each([
    ["받은 날 없음", item("real_estate", [ok, row("APT", "", 100)]), "명세 2번째 행(APT)의 받은 날을 입력하세요"],
    ["없는 날짜", item("real_estate", [ok, row("APT", "2023-02-30", 100)]), "명세 2번째 행(APT)의 받은 날을 입력하세요"],
    ["금액 0", item("real_estate", [row("", "2023-03-10", 0)]), "명세 1번째 행의 받은 금액을 입력하세요"],
    ["확인액 > 금액", item("real_estate", [row("APT", "2023-03-10", 100, 101)]), "101,000,000원이 받은 금액 100,000,000원보다 많습니다"],
    ["기간 밖 행도 검사", item("real_estate", [row("옛것", "2019-03-10", 100, 101)]), "1번째 행(옛것)"],
    ["채무 용어", item("financial_debt", [row("은행", "", 100)]), "1번째 행(은행)의 부담한 날을 입력하세요"],
    ["합계 칸 확인액 초과", item("real_estate", [ok], [10, 0, 20]), "합계 금액 칸의 사용처 확인 금액 20,000,000원"],
  ])("%s", (_n, p, text) => {
    const msg = presumedItemIssue(p, DEATH);
    expect(msg).toContain(text);
    expect(msg).not.toMatch(/presumed_|row_/);
    expect(validateInheritanceTaxInput(input(p))).toBe(msg);
    const r = parse(p);
    expect(r.success ? [] : r.error.issues.map((i) => i.message)).toEqual([msg]);
    expect(collectStepErrors(1, form(p))).toContain(msg);
  });

  it("⑫가 채무의 채권자 구분을 지우지 않고, 엔진이 결과에 되돌려 준다 (부표 4)", () => {
    const p: PresumedInheritanceItem = {
      ...item("financial_debt", [{ ...row("은행", "2023-03-10", 100), lender: "institution" }], [300, 0, 0]),
      lumpLender: "other",
    };
    const r = parse(p);
    expect(r.success && r.data.presumedItems?.[0]).toEqual(p);
    const echoed = evaluatePresumedItem(p, DEATH);
    expect(echoed.rows?.[0].lender).toBe("institution");
    expect(echoed.lumpLender).toBe("other");
  });

  it("⑫가 명세를 지우지 않는다 · 상속개시일이 없으면 기간을 나눌 수 없다고 알린다", () => {
    const p = item("real_estate", CASE4_REAL_ESTATE);
    const r = parse(p);
    expect(r.success && r.data.presumedItems?.[0].rows).toEqual(CASE4_REAL_ESTATE);
    expect(presumedItemIssue(p, undefined)).toContain("상속개시일을 입력하세요");
  });
});
