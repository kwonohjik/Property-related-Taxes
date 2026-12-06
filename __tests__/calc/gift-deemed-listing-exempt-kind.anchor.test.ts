/**
 * §41의3 상장이익 — §63③ 단서 할증 배제 사유 구분(중소·결손 / 중견) × 정산기준일 (2026-12-07).
 *
 * 중견기업 할증 제외는 평가기준일 2023.1.1. 이후분부터(상증법 법률 제19195호 부칙 §2) — 평가기준일 = 정산기준일(령 §31의3① 1호).
 * 중소기업·3년연속 결손법인은 정산기준일과 관계없이 배제(재산세과-3673 · §53⑧9호). 종전에는 토글 하나라 2023 전 중견기업도 배제됐다.
 * 엔진 시료: 정산가 50,000 · 취득 10,000 · 기업가치 5,000 · 20,000주 → 할증 없음 700,000,000 · 20% 900,000,000 · 30% 1,000,000,000.
 * 정산기준일 = 상장일 + 3개월: 2022-09-30 → 2022-12-31 · 2022-10-01 → 2023-01-01.
 */
import { describe, expect, it } from "vitest";
import { calcListingGainGift } from "@/lib/tax-engine/gift-deemed/listing-gain";
import {
  LISTING_GAIN_EXEMPT_KIND_REQUIRED_MESSAGE,
  isListingGainOver50Required,
  listingGainSettlementDate,
} from "@/lib/tax-engine/gift-deemed/listing-gain-premium";
import type { ListingGainInput } from "@/lib/tax-engine/gift-deemed/types";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";

const base = { settlementPerSharePrice: 50_000, perShareAcqValue: 10_000, perShareCorpGrowth: 5_000, shares: 20_000 };
const dated = (eventDate: string, extra: Partial<ListingGainInput> = {}): ListingGainInput => ({
  ...base,
  acquisitionDate: "2020-06-01",
  eventDate,
  listedMarket: "kospi",
  isMajorShareholder: true,
  ...extra,
});
const PRE_2023 = "2022-09-30";
const FROM_2023 = "2022-10-01";

describe("엔진 — 배제 사유 구분 × 정산기준일", () => {
  it("시료 정산기준일 확인", () => {
    expect(listingGainSettlementDate({ eventDate: PRE_2023 })).toBe("2022-12-31");
    expect(listingGainSettlementDate({ eventDate: FROM_2023 })).toBe("2023-01-01");
  });
  it("[EK-1] 중견 · 정산기준일 2022-12-31 → 20% 가산 900,000,000 + 2023.1.1. 고지", () => {
    const r = calcListingGainGift(dated(PRE_2023, { isSurchargeExemptEntity: true, surchargeExemptKind: "mid_sized" }));
    expect(r.deemedGiftValue).toBe(900_000_000);
    const step = r.breakdown.find((s) => s.label === "최대주주 할증 (20% 가산)");
    expect(step?.amount).toBe(10_000);
    expect(step?.note).toContain("중견기업 할증 제외는 정산기준일 2023.1.1. 이후분부터 적용(상증법 법률 제19195호 부칙 §2)");
  });
  it("[EK-2] 중견 · 정산기준일 2023-01-01 → 할증 없음 700,000,000", () => {
    const r = calcListingGainGift(dated(FROM_2023, { isSurchargeExemptEntity: true, surchargeExemptKind: "mid_sized" }));
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
  it("[EK-3] 중소·결손 · 정산기준일 2022-12-31 → 할증 없음 700,000,000", () => {
    const r = calcListingGainGift(dated(PRE_2023, { isSurchargeExemptEntity: true, surchargeExemptKind: "sme_or_loss" }));
    expect(r.deemedGiftValue).toBe(700_000_000);
  });
  it("[EK-4] 구분 미지정(종전 호출) → 종전대로 배제 700,000,000", () => {
    expect(calcListingGainGift(dated(PRE_2023, { isSurchargeExemptEntity: true })).deemedGiftValue).toBe(700_000_000);
  });
  it("[EK-5] 중견 · 정산기준일 2019 이전 → 50% 초과 입력 필요 · 초과면 30% 1,000,000,000", () => {
    const mid = { isSurchargeExemptEntity: true, surchargeExemptKind: "mid_sized" } as const;
    expect(isListingGainOver50Required(dated("2019-09-30", mid))).toBe(true);
    expect(isListingGainOver50Required(dated("2019-09-30", { ...mid, surchargeExemptKind: "sme_or_loss" }))).toBe(false);
    const r = calcListingGainGift(dated("2019-09-30", { ...mid, acquisitionDate: "2016-06-01", isMajorShareholderOver50: true }));
    expect(r.deemedGiftValue).toBe(1_000_000_000);
  });
  it("[EK-6] 정산기준일 없음(종전 경로) · 중견 → 현행(배제)", () => {
    expect(calcListingGainGift({ ...base, isMajorShareholder: true, isSurchargeExemptEntity: true, surchargeExemptKind: "mid_sized" }).deemedGiftValue).toBe(
      700_000_000,
    );
  });
});

const form = (over: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "listing_gain",
  giftDate: "2020-03-15",
  lgEventType: "listing",
  lgSettlementPrice: "100000",
  lgAcqValue: "10000",
  lgCorpGrowth: "5000",
  lgShares: "100",
  lgEventDate: PRE_2023,
  lgListedMarket: "kospi",
  lgSettlementKind: "three_months",
  lgAcqRoute: "gift_from_major",
  lgRelatedToMajor: "yes",
  lgSourceIsMajor: "yes",
  lgUnfairMethod: "none",
  lgMajorShareholder: true,
  lgSurchargeExempt: true,
  ...over,
});
const wire = (f: DeemedFormState) => JSON.parse(JSON.stringify(buildDeemedGiftInput(f)));
const zodIssues = (f: DeemedFormState) => {
  const r = deemedGiftInputSchema.safeParse(wire(f));
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};
const run = (f: DeemedFormState) =>
  calcDeemedGift(deemedGiftInputSchema.parse(wire(f)) as Parameters<typeof calcDeemedGift>[0]).deemedGiftValue;

describe("파이프라인 ④·⑧·⑫", () => {
  it("배제 켜고 구분 미선택 → ⑧ 차단(엔진 상수 문구) · ⑫ 차단 · ④ 키 없음", () => {
    const f = form();
    expect(validateDeemedInput(f)).toBe(LISTING_GAIN_EXEMPT_KIND_REQUIRED_MESSAGE);
    expect(zodIssues(f)).toContain("surchargeExemptKind");
    expect("surchargeExemptKind" in wire(f)).toBe(false);
  });
  it("중견 선택 → ④ 전송 · ⑧·⑫ 통과 · 정산기준일 2022-12-31은 할증(중소·결손보다 크다)", () => {
    const mid = form({ lgSurchargeExemptKind: "mid_sized" });
    expect(validateDeemedInput(mid)).toBeNull();
    expect(zodIssues(mid)).toEqual([]);
    expect(wire(mid).surchargeExemptKind).toBe("mid_sized");
    expect(run(mid)).toBeGreaterThan(run(form({ lgSurchargeExemptKind: "sme_or_loss" })));
  });
  it("중견 · 정산기준일 2023-01-01 → 중소·결손과 같다(배제)", () => {
    const at = (k: "mid_sized" | "sme_or_loss") => run(form({ lgEventDate: FROM_2023, lgSurchargeExemptKind: k }));
    expect(at("mid_sized")).toBe(at("sme_or_loss"));
  });
  it("배제 끄면 구분 키를 싣지 않고 요구하지도 않는다", () => {
    const f = form({ lgSurchargeExempt: false, lgSurchargeExemptKind: "mid_sized" });
    expect("surchargeExemptKind" in wire(f)).toBe(false);
    expect(validateDeemedInput(f)).toBeNull();
  });
});
