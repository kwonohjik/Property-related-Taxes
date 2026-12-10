/**
 * 무체재산권 fixed_yearly — ⑧(공용 leaf) ↔ ⑫(Zod) 판정 일치 격자 + ④ inject 정합.
 * 같은 입력에 대해 ⑧이 통과시키면 ⑫도 통과하고, ⑧이 막으면 ⑫도 막아야 한다(UI 통과↔서버 400 모순 금지).
 * 잔존연수: 특허 출원 2015-07-01 · 평가기준일 2022-06-30 → 만료 2035-07-01 → floor(13.0…) = 13 (IP-T1 동일 계열).
 */
import { describe, it, expect } from "vitest";
import { intangibleIssue, validateIntangibleItem } from "@/lib/calc/estate-item-intangible-validate";
import { injectIntangibleRemainingYears } from "@/lib/calc/estate-item-valuation";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import { evaluateIntangibleIp } from "@/lib/tax-engine/property-valuation";
import { resolveValuation } from "@/components/calc/results/source-summary/source-summary-helpers";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const VALUATION_DATE = "2022-06-30";

const base = (p: Partial<EstateItem>): EstateItem => ({
  id: "ip-y",
  category: "intangible_ip",
  name: "특허권",
  intangibleIpType: "patent",
  intangibleIncomeMode: "fixed_yearly",
  intangibleOriginDate: "2015-07-01",
  ...p,
});

/** ④ 변환(inject) 후 ⑫ Zod 판정 — 실제 API 경로와 같은 순서 */
const zodOk = (item: EstateItem): boolean => {
  const injected = injectIntangibleRemainingYears(item, VALUATION_DATE);
  return estateItemSchema.safeParse(injected).success;
};
const leafOk = (item: EstateItem): boolean => validateIntangibleItem(item, VALUATION_DATE) === null;

const fill = (n: number, v = 15_000_000) => Array.from({ length: n }, () => v);

describe("⑧ leaf ↔ ⑫ Zod 격자", () => {
  const cases: [string, Partial<EstateItem>, boolean][] = [
    ["잔존 13 · 길이 13 균등", { intangibleYearlyIncomes: fill(13) }, true],
    ["길이 12 (모자람)", { intangibleYearlyIncomes: fill(12) }, false],
    ["길이 14 (넘침)", { intangibleYearlyIncomes: fill(14) }, false],
    ["중간 null", { intangibleYearlyIncomes: [...fill(5), null, ...fill(7)] }, false],
    ["중간 0원 허용", { intangibleYearlyIncomes: [...fill(5), 0, ...fill(7)] }, true],
    ["전부 0원", { intangibleYearlyIncomes: fill(13, 0) }, false],
    ["소수", { intangibleYearlyIncomes: [...fill(12), 1.5] }, false],
    ["음수", { intangibleYearlyIncomes: [...fill(12), -1] }, false],
    ["배열 없음", { intangibleYearlyIncomes: undefined }, false],
    ["override 3 + 길이 3", { intangibleRemainingYearsOverride: 3, intangibleYearlyIncomes: fill(3) }, true],
    ["override 3 + 길이 13", { intangibleRemainingYearsOverride: 3, intangibleYearlyIncomes: fill(13) }, false],
    ["override 20 + 길이 20", { intangibleRemainingYearsOverride: 20, intangibleYearlyIncomes: fill(20) }, true],
    ["기산일 없음 · override 없음", { intangibleOriginDate: undefined, intangibleYearlyIncomes: [] }, false],
    ["기산일 없음 · override 2 + 길이 2", { intangibleOriginDate: undefined, intangibleRemainingYearsOverride: 2, intangibleYearlyIncomes: fill(2) }, true],
  ];
  it.each(cases)("%s", (_name, patch, expected) => {
    const item = base(patch);
    expect(leafOk(item)).toBe(expected);
    expect(zodOk(item)).toBe(expected);
  });
});

describe("⑧ leaf 메시지", () => {
  it("연차를 지목하고 자산 이름을 앞에 붙인다", () => {
    const item = base({ intangibleYearlyIncomes: [...fill(2), null, ...fill(10)] });
    expect(validateIntangibleItem(item, VALUATION_DATE)).toBe("특허권: 3년차 수입금액을 입력하세요.");
  });
  it("평가기준일이 없고 override도 없으면 판정을 건너뛴다(날짜 미입력은 폼 날짜 검증 몫)", () => {
    expect(intangibleIssue(base({ intangibleYearlyIncomes: [] }), undefined)).toBeNull();
  });
  it("fixed_yearly가 아니면 항상 통과 — 기존 3모드 동작 불변", () => {
    expect(intangibleIssue(base({ intangibleIncomeMode: "fixed", intangibleYearlyIncomes: [1] }), VALUATION_DATE)).toBeNull();
  });
  it("다른 카테고리는 통과", () => {
    expect(intangibleIssue({ id: "x", category: "other", name: "기타" } as EstateItem, VALUATION_DATE)).toBeNull();
  });
});

describe("④ inject → 엔진 end-to-end", () => {
  it("연도별 수입 13개 균등 → fixed IP-1과 같은 106,550,336", () => {
    const injected = injectIntangibleRemainingYears(base({ intangibleYearlyIncomes: fill(13) }), VALUATION_DATE);
    expect(injected.intangibleRemainingYears).toBe(13);
    expect(evaluateIntangibleIp(injected).valuatedAmount).toBe(106_550_336);
  });
  it("⑫ Zod가 연도별 배열을 strip하지 않는다 (선언 누락 방지)", () => {
    const injected = injectIntangibleRemainingYears(base({ intangibleYearlyIncomes: fill(13) }), VALUATION_DATE);
    const parsed = estateItemSchema.parse(injected);
    expect((parsed as EstateItem).intangibleYearlyIncomes).toEqual(fill(13));
  });
  it("sessionStorage·JSON 왕복에서 null 빈 칸이 보존된다", () => {
    const roundTripped = JSON.parse(JSON.stringify(base({ intangibleYearlyIncomes: [1, null, 3] }))) as EstateItem;
    expect(roundTripped.intangibleYearlyIncomes).toEqual([1, null, 3]);
  });
});

describe("결과 화면 집계표 평가액(resolveValuation) — 잔존연수 미합성 폼 항목", () => {
  // 회귀: 폼 항목을 그대로 엔진에 넘겨 fixed_yearly가 잔존 0으로 평가되며 던져 결과 화면이 깨졌다(E2E 실측)
  it("fixed_yearly 균등 13 → 던지지 않고 106,550,336", () => {
    expect(resolveValuation(base({ intangibleYearlyIncomes: fill(13) }), VALUATION_DATE)).toBe(106_550_336);
  });
  it("종전 fixed도 잔존연수를 합성해 106,550,336 (종전엔 환산액 0으로 표시)", () => {
    const fixed = base({ intangibleIncomeMode: "fixed", intangibleAnnualIncome: 15_000_000 });
    expect(resolveValuation(fixed, VALUATION_DATE)).toBe(106_550_336);
  });
});
