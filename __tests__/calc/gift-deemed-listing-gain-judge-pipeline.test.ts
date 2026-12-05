/**
 * §41의3·§41의5 요건 판정 S1 — 파이프라인(④·⑧·⑫·이관)
 *
 * - ④ `giftDate` → `acquisitionDate`, 상장일·시장·보유자 사유가 엔진 입력에 실린다
 * - ⑫ Zod가 새 키를 strip하지 않는다
 * - ⑧ ↔ ⑫ 격자: 날짜 경계에서 「⑧ 차단 ⇔ ⑫ 차단」 (비공허 — 차단 건수 > 0)
 * - 이관: 증여세 마법사 법정신고기한 = 정산기준일이 속하는 달의 말일부터 3개월(§68① 단서),
 *   마법사 증여일 = 증여·취득일(대법원 2015두3096 — 납세의무 성립시기는 증여·취득 시)
 */
import { describe, expect, it } from "vitest";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { buildDeemedGiftInput, buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { getGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";

const form = (over: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "listing_gain",
  giftDate: "2020-03-15",
  lgEventType: "listing",
  lgSettlementPrice: "50000",
  lgAcqValue: "10000",
  lgCorpGrowth: "5000",
  lgShares: "20000",
  lgEventDate: "2023-06-01",
  lgListedMarket: "kospi",
  lgSettlementKind: "three_months",
  ...over,
});

const zodBlocks = (f: DeemedFormState) =>
  !deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f)))).success;

describe("④·⑫ — 판정 사실이 엔진까지 간다", () => {
  it("[JP-1] giftDate → acquisitionDate · 상장일 · 시장 · 사유 없음이면 settlementEvent 없음", () => {
    const input = buildDeemedGiftInput(form()) as unknown as Record<string, unknown>;
    expect(input).toMatchObject({ acquisitionDate: "2020-03-15", eventDate: "2023-06-01", listedMarket: "kospi" });
    expect(input.settlementEvent).toBeUndefined();
  });
  it("[JP-2] 보유자 양도 → settlementEvent · Zod가 키를 보존", () => {
    const f = form({ lgSettlementKind: "transfer", lgSettlementDate: "2023-07-20" });
    const parsed = deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({
      acquisitionDate: "2020-03-15",
      eventDate: "2023-06-01",
      listedMarket: "kospi",
      settlementEvent: { kind: "transfer", date: "2023-07-20" },
    });
  });
  it("[JP-3] 합병은 시장을 싣지 않는다", () => {
    const input = buildDeemedGiftInput(form({ lgEventType: "merger", lgListedMarket: "kospi" })) as unknown as Record<string, unknown>;
    expect(input.listedMarket).toBeUndefined();
  });
  it("[JP-4] 5년 초과 · Zod 통과 → 엔진 불성립 0", () => {
    const f = form({ lgEventDate: "2025-03-16" });
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.parse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
    const r = calcDeemedGift(parsed as Parameters<typeof calcDeemedGift>[0]);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.listingGainJudgment?.verdict).toBe("not_established");
  });
});

describe("⑧ 공란 차단", () => {
  it.each([
    ["상장일", { lgEventDate: "" }, "상장일을 입력"],
    ["시장", { lgListedMarket: "" as const }, "시장"],
    ["정산 사유", { lgSettlementKind: "" as const }, "3개월"],
    ["사유일", { lgSettlementKind: "gift" as const, lgSettlementDate: "" }, "사망·증여·양도한 날"],
  ])("[JB] %s 공란 → 차단", (_d, over, msg) => {
    expect(validateDeemedInput(form(over))).toContain(msg);
  });
  it("[JB-merger] 합병은 시장 없이 통과", () => {
    expect(validateDeemedInput(form({ lgEventType: "merger", lgListedMarket: "" }))).toBeNull();
  });
});

describe("⑧ ↔ ⑫ 격자 — 날짜 경계", () => {
  const acqs = ["2016-02-04", "2016-02-05", "2020-02-29", "2020-03-15", "2023-06-01", "2025-02-30"];
  const events = ["2016-02-05", "2018-01-02", "2023-06-01", "2025-03-15", "2025-03-16", "2026-02-30"];
  const holder: Array<Partial<DeemedFormState>> = [
    { lgSettlementKind: "three_months" },
    { lgSettlementKind: "death", lgSettlementDate: "2023-05-31" },
    { lgSettlementKind: "gift", lgSettlementDate: "2023-06-01" },
    { lgSettlementKind: "transfer", lgSettlementDate: "2023-09-01" },
    { lgSettlementKind: "transfer", lgSettlementDate: "2023-09-02" },
  ];
  it("[JG-1] 모든 조합에서 ⑧ 차단 ⇔ ⑫ 차단 · 차단 건수 > 0", () => {
    let blocked = 0;
    let total = 0;
    for (const giftDate of acqs)
      for (const lgEventDate of events)
        for (const h of holder)
          for (const lgEventType of ["listing", "merger"] as const) {
            const f = form({ giftDate, lgEventDate, lgEventType, ...h });
            const ui = validateDeemedInput(f) !== null;
            expect(zodBlocks(f), `${giftDate} ${lgEventDate} ${lgEventType} ${JSON.stringify(h)}`).toBe(ui);
            total++;
            if (ui) blocked++;
          }
    expect(blocked).toBeGreaterThan(0);
    expect(blocked).toBeLessThan(total);
  });
  it("[JG-2] 취득 2016-02-04는 차단 · 02-05는 통과", () => {
    expect(validateDeemedInput(form({ giftDate: "2016-02-04", lgEventDate: "2018-01-02" }))).toContain("2016.2.5.");
    expect(validateDeemedInput(form({ giftDate: "2016-02-05", lgEventDate: "2018-01-02" }))).toBeNull();
  });
});

describe("이관 — §68① 단서 정산 신고기한", () => {
  const prefillOf = (f: DeemedFormState) => {
    const parsed = deemedGiftInputSchema.parse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
    return buildGiftWizardPrefill(f, calcDeemedGift(parsed as Parameters<typeof calcDeemedGift>[0]));
  };
  it("[JT-1] 정산기준일 2023-09-01 → 그 달 말일부터 3개월 기한 · 단서 표지 · 증여일은 취득일", () => {
    const p = prefillOf(form());
    expect(p.giftDate).toBe("2020-03-15");
    expect(p.filingDeadlineBasis).toBe("sec68_1_proviso");
    expect(p.statutoryDeadline).toBe(getGiftFilingDueDates("2023-09-01")?.filing);
    // 증여일 기준 본문 기한(2020년)이 아니다
    expect(p.statutoryDeadline?.startsWith("2023-")).toBe(true);
  });
  it("[JT-2] 보유자 증여 2023-07-20 → 정산기준일이 그날", () => {
    const p = prefillOf(form({ lgSettlementKind: "gift", lgSettlementDate: "2023-07-20" }));
    expect(p.statutoryDeadline).toBe(getGiftFilingDueDates("2023-07-20")?.filing);
  });
});
