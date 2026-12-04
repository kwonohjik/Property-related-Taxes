/**
 * 2020.12.31. 이전 배당의 소득세 상당액은 시행규칙 §10의3의 율표뿐이다.
 *
 * 시행령 §31의2③(2016.2.5.·2018.2.13.·2020.10.8. 시행본)과 시행규칙 §10의3(2016.3.21.·2017.3.10.·2019.3.20.·
 * 2020.3.13. 시행본)에는 율표만 있다. 부산고등법원 2024누20536: 개정 전 §41의2②에서 공제하는 소득세 상당액은
 * 규칙 §10의3에 따라 산출한 금액이며 실제 납부한 소득세가 아니다.
 *
 * 종전 앱은 분리·종합·비과세 확정 모드를 이 시기에도 받아 공제액을 바꿨다.
 */
import { describe, it, expect } from "vitest";
import { calcExcessDividendGift } from "@/lib/tax-engine/gift-deemed/excess-dividend";
import type { ExcessDividendInput } from "@/lib/tax-engine/gift-deemed/types";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";

const run = (date: string, excess: number, extra: Partial<ExcessDividendInput> = {}) =>
  calcExcessDividendGift({
    shareholders: [
      { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
      { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: excess * 2 },
    ],
    dividendDate: new Date(date),
    incomeTaxMode: "undetermined",
    giftTaxContext: { donorRelationship: "lineal_ascendant_adult" },
    ...extra,
  });

const OTHER_MODES: [string, Partial<ExcessDividendInput>][] = [
  ["비과세", { incomeTaxMode: "exempt" }],
  ["분리과세", { incomeTaxMode: "separate", separateIncomeTax: 1_400_000_000 }],
  ["종합과세", { incomeTaxMode: "comprehensive", comprehensiveTaxBase: 20_000_000_000 }],
];

describe("엔진 — 구법 배당은 어떤 모드를 보내도 율표", () => {
  it.each(OTHER_MODES)("2019 배당 100억 · %s → 소득세 상당액 4,164,600,000 · 공제 후 350,400,000", (_n, extra) => {
    const d = run("2019-06-01", 10_000_000_000, extra).excessDividendDetail!;
    expect(d.incomeTaxMode).toBe("undetermined");
    expect(d.incomeTaxEquivalent).toBe(4_164_600_000);
    expect(d.appliedRateTableSet).toBe("6bracket_2018");
    expect(d.comprehensiveMaxDetail).toBeUndefined();
    expect(d.legacyCredit?.finalTax).toBe(350_400_000);
  });

  it("2019 배당 5억 · 비과세를 보내도 증여세 8천만 < 율표 174,600,000 → 과세 제외", () => {
    expect(run("2019-06-01", 500_000_000, { incomeTaxMode: "exempt" }).applied).toBe(false);
  });

  it.each([
    ["2020-12-31", "undetermined"],
    ["2021-01-01", "separate"],
  ])("시기 경계 %s → 적용 모드 %s", (date, mode) => {
    const d = run(date, 500_000_000, { incomeTaxMode: "separate", separateIncomeTax: 70_000_000 }).excessDividendDetail!;
    expect(d.incomeTaxMode).toBe(mode);
  });
});

describe("④⑧⑫ — 날짜를 바꿔 남은 선택값", () => {
  const form = (giftDate: string, patch: Partial<DeemedFormState> = {}): DeemedFormState => ({
    ...INITIAL_DEEMED,
    type: "excess_dividend",
    giftDate,
    edShareholders: [
      { id: "m", role: "major_shareholder", name: "갑", ownershipRatioPctStr: "50", actualDividendStr: "0" },
      { id: "r", role: "related_party", name: "을", ownershipRatioPctStr: "50", actualDividendStr: "1,000,000,000" },
    ],
    edDonorRelationship: "lineal_ascendant_adult",
    ...patch,
  });
  const stale = { edIncomeTaxMode: "separate", edSeparateTaxAmount: "70,000,000" } as const;

  it("④ 구법 배당이면 모드와 세액을 싣지 않는다 · 2021 배당은 싣는다", () => {
    const old = buildDeemedGiftInput(form("2019-06-01", stale)) as ExcessDividendInput;
    expect(old.incomeTaxMode).toBe("undetermined");
    expect(old.separateIncomeTax).toBeUndefined();
    const cur = buildDeemedGiftInput(form("2021-01-01", stale)) as ExcessDividendInput;
    expect(cur.incomeTaxMode).toBe("separate");
    expect(cur.separateIncomeTax).toBe(70_000_000);
  });

  it("⑧ 구법 배당은 숨은 종합과세 칸으로 막지 않는다 · 2021 배당은 막는다", () => {
    const blank = { edIncomeTaxMode: "comprehensive", edComprehensiveTaxBase: "" } as const;
    expect(validateDeemedInput(form("2019-06-01", blank))).toBeNull();
    expect(validateDeemedInput(form("2021-01-01", blank))).toContain("종합과세 과세표준");
  });

  it.each([
    ["2019-06-01", "undetermined", true],
    ["2019-06-01", "separate", false],
    ["2019-06-01", "exempt", false],
    ["2021-01-01", "separate", true],
  ])("⑫ %s · %s → 통과 %s", (dividendDate, incomeTaxMode, ok) => {
    const parsed = deemedGiftInputSchema.safeParse({
      type: "excess_dividend",
      shareholders: [
        { id: "m", role: "major_shareholder", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 0 },
        { id: "r", role: "related_party", ownershipRatio: { numer: 1, denom: 2 }, actualDividend: 1e9 },
      ],
      dividendDate,
      incomeTaxMode,
      ...(incomeTaxMode === "separate" && { separateIncomeTax: 7e7 }),
      giftTaxContext: { donorRelationship: "lineal_ascendant_adult" },
    });
    expect(parsed.success).toBe(ok);
    if (!ok) expect(JSON.stringify(parsed.error?.issues)).toContain("율표");
  });
});
