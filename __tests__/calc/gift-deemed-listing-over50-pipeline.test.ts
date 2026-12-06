/**
 * §41의3 상장이익 §63③ 최대주주 할증 — 100분의 50 초과 입력 파이프라인 (④·⑧·⑫ + 화면 노출 술어).
 *
 * 정산기준일 = 상장일부터 3개월(사유 없음). 상장일 2018-06-01 → 정산기준일 2018-09-01(2019.12.31. 이전 → 50% 초과로 20↔30%),
 * 상장일 2023-06-01 → 2023-09-01(현행 → 입력 불요).
 */
import { describe, expect, it } from "vitest";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/shared";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { listingGainOver50Needed } from "@/lib/calc/gift-deemed-listing-premium";
import { deemedGiftInputSchema } from "@/lib/validators/gift-deemed-input";
import { calcDeemedGift } from "@/lib/tax-engine/gift-deemed/router";
import { LISTING_GAIN_OVER_50_REQUIRED_MESSAGE } from "@/lib/tax-engine/gift-deemed/listing-gain-premium";

const form = (over: Partial<DeemedFormState> = {}): DeemedFormState => ({
  ...INITIAL_DEEMED,
  type: "listing_gain",
  giftDate: "2016-03-15",
  lgEventType: "listing",
  lgSettlementPrice: "100000",
  lgAcqValue: "10000",
  lgCorpGrowth: "5000",
  lgShares: "100",
  lgEventDate: "2018-06-01",
  lgListedMarket: "kospi",
  lgSettlementKind: "three_months",
  lgAcqRoute: "gift_from_major",
  lgRelatedToMajor: "yes",
  lgSourceIsMajor: "yes",
  lgUnfairMethod: "none",
  lgMajorShareholder: true,
  ...over,
});

const input = (f: DeemedFormState) => buildDeemedGiftInput(f) as unknown as Record<string, unknown>;
const zodBlocks = (f: DeemedFormState) =>
  !deemedGiftInputSchema.safeParse(JSON.parse(JSON.stringify(buildDeemedGiftInput(f)))).success;

describe("화면 노출 술어 = ⑧·⑫ 술어", () => {
  it("정산기준일 2019.12.31. 이전 + 최대주주 → 필요", () => expect(listingGainOver50Needed(form())).toBe(true));
  it("정산기준일 2020 이후 → 불요", () => expect(listingGainOver50Needed(form({ lgEventDate: "2023-06-01" }))).toBe(false));
  it("최대주주 아님·배제 대상 → 불요", () => {
    expect(listingGainOver50Needed(form({ lgMajorShareholder: false }))).toBe(false);
    expect(listingGainOver50Needed(form({ lgSurchargeExempt: true }))).toBe(false);
  });
  it("보유자 사유일이 정산기준일을 앞당겨 2019년으로 넘기면 필요(상장일 2019-11-01 + 사유 2019-12-01)", () => {
    expect(
      listingGainOver50Needed(
        form({ lgEventDate: "2019-11-01", lgSettlementKind: "transfer", lgSettlementDate: "2019-12-01" }),
      ),
    ).toBe(true);
  });
});

describe("미선택 → ⑧·⑫ 둘 다 차단 / 선택 → ④ 전송·둘 다 통과", () => {
  it("미선택: ⑧ 차단(엔진 상수 문구) · ⑫ 차단 · ④는 키를 싣지 않는다", () => {
    const f = form();
    expect(validateDeemedInput(f)).toBe(LISTING_GAIN_OVER_50_REQUIRED_MESSAGE);
    expect(zodBlocks(f)).toBe(true);
    expect("isMajorShareholderOver50" in input(f)).toBe(false);
  });

  it("50% 초과: ④ true · ⑧ 통과 · ⑫ 통과 · 엔진 가산 30%", () => {
    const f = form({ lgMajorShareholderOver50: "over" });
    expect(validateDeemedInput(f)).toBeNull();
    expect(zodBlocks(f)).toBe(false);
    expect(input(f).isMajorShareholderOver50).toBe(true);
  });

  it("50% 이하: ④ false(키 존재)", () => {
    const f = form({ lgMajorShareholderOver50: "within" });
    expect(validateDeemedInput(f)).toBeNull();
    expect(input(f).isMajorShareholderOver50).toBe(false);
  });

  it("엔진 — 50% 초과가 50% 이하보다 정산기준일 평가가액이 크다(20↔30%)", () => {
    const run = (o: "over" | "within") =>
      calcDeemedGift(
        deemedGiftInputSchema.parse(JSON.parse(JSON.stringify(buildDeemedGiftInput(form({ lgMajorShareholderOver50: o }))))) as Parameters<
          typeof calcDeemedGift
        >[0],
      ).deemedGiftValue;
    expect(run("over")).toBeGreaterThan(run("within"));
  });

  it("현행 정산기준일(2023)은 미선택이어도 ⑧·⑫ 통과 · ④는 키 없음", () => {
    const f = form({ giftDate: "2020-03-15", lgEventDate: "2023-06-01" });
    expect(validateDeemedInput(f)).toBeNull();
    expect(zodBlocks(f)).toBe(false);
    expect("isMajorShareholderOver50" in input(f)).toBe(false);
  });

  it("최대주주 끄면(칸 clear) 키를 싣지 않는다", () => {
    const f = form({ lgMajorShareholder: false, lgMajorShareholderOver50: "" });
    expect("isMajorShareholderOver50" in input(f)).toBe(false);
    expect(validateDeemedInput(f)).toBeNull();
  });
});
