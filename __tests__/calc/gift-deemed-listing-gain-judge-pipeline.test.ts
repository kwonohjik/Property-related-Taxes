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
  // S2 — 1호 증여·관계 yes (합병이면 상대방 yes)
  lgAcqRoute: "gift_from_major",
  lgRelatedToMajor: "yes",
  lgSourceIsMajor: "yes",
  lgMergerCounterpart: "yes",
  // S3 — ⑨ 해당 없음
  lgUnfairMethod: "none",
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

describe("S2 — 관계·경로 (④·⑧·⑫)", () => {
  it("[JS-1] ④ 1호는 관계·출처만 싣는다 — 2·3호 칸은 남아 있어도 안 보낸다", () => {
    const input = buildDeemedGiftInput(
      form({ lgSellerIsMajor: "yes", lgFundGiftDate: "2019-01-01", lgOtherCorpHeld: "no" }),
    ) as unknown as Record<string, unknown>;
    expect(input).toMatchObject({ acquisitionRoute: "gift_from_major", relatedToMajor: "yes", sourceIsMajor: "yes" });
    expect(input.sellerIsMajor).toBeUndefined();
    expect(input.fundGiftDate).toBeUndefined();
    expect(input.otherCorpHeldByMajor).toBeUndefined();
    expect(input.mergerCounterpartRelated).toBeUndefined(); // listing
  });
  it("[JS-2] ⑫ 3호 합병 — 모든 S2 키 보존 · 엔진까지 700,000,000", () => {
    const f = form({
      giftDate: "2022-03-10",
      lgEventType: "merger",
      lgEventDate: "2024-06-03",
      lgAcqRoute: "fund_gift_other_corp",
      lgFundGiftDate: "2019-03-10",
      lgSellerIsMajor: "no",
      lgOtherCorpHeld: "yes",
      lgBecomesMajor: "unknown",
      lgMergerCounterpart: "yes",
    });
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.parse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
    expect(parsed).toMatchObject({
      acquisitionRoute: "fund_gift_other_corp",
      fundGiftDate: "2019-03-10",
      relatedToMajor: "yes",
      sourceIsMajor: "yes",
      sellerIsMajor: "no",
      otherCorpHeldByMajor: "yes",
      becomesMajorOfOtherCorp: "unknown",
      mergerCounterpartRelated: "yes",
    });
    const r = calcDeemedGift(parsed as Parameters<typeof calcDeemedGift>[0]);
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.confirmation).toBe("taxation_kept");
  });
  it("[JS-3] ⑧ 공란 차단 — 경로·관계·자금 증여일·판 사람·합병 상대, 3호 상장 차단", () => {
    expect(validateDeemedInput(form({ lgAcqRoute: "" }))).toContain("취득 경로");
    expect(validateDeemedInput(form({ lgRelatedToMajor: "" }))).toContain("특수관계인인지");
    expect(validateDeemedInput(form({ lgAcqRoute: "fund_gift", lgSellerIsMajor: "no" }))).toContain("자금을 증여받은 날");
    expect(validateDeemedInput(form({ lgAcqRoute: "fund_gift", lgFundGiftDate: "2019-01-01" }))).toContain("판 사람");
    expect(validateDeemedInput(form({ lgEventType: "merger", lgMergerCounterpart: "" }))).toContain("합병 상대");
    expect(
      validateDeemedInput(
        form({ lgAcqRoute: "fund_gift_other_corp", lgFundGiftDate: "2019-01-01", lgSellerIsMajor: "no", lgOtherCorpHeld: "yes", lgBecomesMajor: "yes" }),
      ),
    ).toContain("합병상장이익에만");
  });

  it("[JS-G] ⑧ ↔ ⑫ 격자 — 경로 × 사건 × 사실 공란 × 자금 증여일 경계 · 차단 건수 > 0", () => {
    const routes = ["", "gift_from_major", "purchase_from_major", "fund_gift", "fund_gift_other_corp"] as const;
    const blanks: Array<Partial<DeemedFormState>> = [
      {},
      { lgRelatedToMajor: "" },
      { lgSourceIsMajor: "" },
      { lgSellerIsMajor: "" },
      { lgOtherCorpHeld: "" },
      { lgBecomesMajor: "" },
      { lgMergerCounterpart: "" },
      { lgFundGiftDate: "" },
      { lgUnfairMethod: "" },
    ];
    const fundDates = ["2019-03-09", "2019-03-10", "2020-03-15", "2020-03-16", "2020-02-30"];
    let blocked = 0;
    let total = 0;
    for (const lgAcqRoute of routes)
      for (const lgEventType of ["listing", "merger"] as const)
        for (const b of blanks)
          for (const lgFundGiftDate of fundDates) {
            const f = form({
              lgAcqRoute,
              lgEventType,
              lgFundGiftDate,
              lgSellerIsMajor: "unknown",
              lgOtherCorpHeld: "yes",
              lgBecomesMajor: "no",
              ...b,
            });
            const ui = validateDeemedInput(f) !== null;
            expect(zodBlocks(f), `${lgAcqRoute} ${lgEventType} ${JSON.stringify(b)} ${lgFundGiftDate}`).toBe(ui);
            total++;
            if (ui) blocked++;
          }
    expect(blocked).toBeGreaterThan(0);
    expect(blocked).toBeLessThan(total);
  });

  it("[JS-4] 이관 — 2호 3년 밖(불성립)이면 「증여세 계산하기」 대상이 아니다(applied=false)", () => {
    const f = form({ giftDate: "2022-03-10", lgEventDate: "2024-06-03", lgAcqRoute: "fund_gift", lgFundGiftDate: "2019-03-09", lgSellerIsMajor: "no" });
    const parsed = deemedGiftInputSchema.parse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
    const r = calcDeemedGift(parsed as Parameters<typeof calcDeemedGift>[0]);
    expect(r.applied).toBe(false);
    expect(r.exclusionReason).toContain("소급하여 3년 이내");
  });
});

describe("S3 — ⑨ 거짓·부정 방법 (④·⑧·⑫)", () => {
  it("[JU-1] ⑧ ⑨ 공란 차단 · ⑫도 차단", () => {
    const f = form({ lgUnfairMethod: "" });
    expect(validateDeemedInput(f)).toContain("부정한 방법");
    expect(zodBlocks(f)).toBe(true);
  });
  it("[JU-2] J-50 화면 경로 — 비특수관계 + 8년 + ⑨ 인정 → ⑫ 키 보존 · 엔진 700,000,000 · 이관 대상", () => {
    const f = form({ giftDate: "2017-01-10", lgEventDate: "2025-06-02", lgRelatedToMajor: "no", lgUnfairMethod: "recognized" });
    expect(validateDeemedInput(f)).toBeNull();
    const parsed = deemedGiftInputSchema.parse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
    expect(parsed).toMatchObject({ relatedToMajor: "no", unfairMethodRecognized: "recognized" });
    const r = calcDeemedGift(parsed as Parameters<typeof calcDeemedGift>[0]);
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.listingGainJudgment?.period.waived).toBe(true);
    const p = buildGiftWizardPrefill(f, r);
    expect(p.giftDate).toBe("2017-01-10");
    expect(p.statutoryDeadline).toBe(getGiftFilingDueDates("2025-09-02")?.filing);
  });
  it("[JU-3] J-51 화면 경로 — 특수관계인 + 8년 + ⑨ 인정 → 0 · 확인 필요", () => {
    const f = form({ giftDate: "2017-01-10", lgEventDate: "2025-06-02", lgUnfairMethod: "recognized" });
    const parsed = deemedGiftInputSchema.parse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f))));
    const r = calcDeemedGift(parsed as Parameters<typeof calcDeemedGift>[0]);
    expect(r.applied).toBe(false);
    expect(r.listingGainJudgment?.unfairMethod?.note).toBe("related_period_not_waived");
  });
});
