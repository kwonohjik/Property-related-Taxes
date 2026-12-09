import { describe, it, expect } from "vitest";
import {
  calcCapitalIncreaseGift,
  capitalIncreaseAbsoluteThreshold,
} from "@/lib/tax-engine/gift-deemed/capital-increase";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

/**
 * anchor: §39 증자 나목 금액기준 — 증여일 2004.1.1. 전은 **1억원**.
 *
 * 「상증령」§29③2호·4호(2001.1.1. 시행본 MST 60434 · 2003.10.1. 시행본 MST 60433) 「1억원 이상」 →
 * 대통령령 제18177호(2003.12.30. 공포·2004.1.1. 시행, MST 58826)부터 3억원.
 * 그 부칙 §2 「이 영 시행후 상속이 개시되거나 증여하는 분부터 적용」(2026-12-09 KoreanLaw 실독).
 * 교재: 「1인별 증여이익이 3억원(2003.12.31. 이전에는 1억원) 이상」.
 *
 * 픽스처는 모두 30% 요건을 **미충족**시켜 금액 arm 단독으로 결론이 갈리게 한다(이익 1억~3억).
 */
const utc = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("기준금액 시기 경계", () => {
  it("[T-1] 2003.12.31. = 1억 · 2004.1.1. = 3억 · 미입력 = 3억(현행)", () => {
    expect(capitalIncreaseAbsoluteThreshold(utc("2003-12-31"))).toBe(100_000_000);
    expect(capitalIncreaseAbsoluteThreshold(utc("2004-01-01"))).toBe(300_000_000);
    expect(capitalIncreaseAbsoluteThreshold(undefined)).toBe(300_000_000);
  });
});

describe("단건 고가 나목 (§29③4호 → 현행 §29②4호)", () => {
  // threshold-arm anchor와 같은 픽스처: ㉯ 10,666 · 차액 1,334 · 30% 미충족
  // 1,334 × 200,000 = 266,800,000 → × (4,400,000 ÷ 5,500,000) = 213,440,000
  const high = (giftDate: string) =>
    calcCapitalIncreaseGift({
      direction: "high",
      subType: "no_realloc",
      preIssuePrice: 10_000,
      preIssueShares: 10_000_000,
      newSharePrice: 12_000,
      issuedShares: 5_000_000,
      relatedAcquiredShares: 4_400_000,
      ratioDenomShares: 5_500_000,
      forfeitedShares: 200_000,
      giftDate: utc(giftDate),
    });

  it("[H-1] 🔴 2003.12.31. 증여 — 1억 이상이라 과세 213,440,000", () => {
    const r = high("2003-12-31");
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(213_440_000);
    expect(r.eraNotice).toContain("당시 1억원으로 판정");
  });

  it("[H-2] 2004.1.1. 증여 — 3억 미만이라 미과세 (종전 문구 그대로)", () => {
    const r = high("2004-01-01");
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toBe("이익이 기준금액(증자후가 30%·3억) 미만");
    expect(r.eraNotice).not.toContain("1억원");
  });
});

describe("단건 저가 나목 (§29③2호 → 현행 §29②2호)", () => {
  // ㉯ = (10,000×1,000,000 + 9,000×100,000) ÷ 1,100,000 = 9,909 · 차액 909 < 9,909 × 30% ⇒ 비율 미충족
  const low = (giftDate: string, forfeitedShares: number) =>
    calcCapitalIncreaseGift({
      direction: "low",
      subType: "no_realloc",
      preIssuePrice: 10_000,
      preIssueShares: 1_000_000,
      newSharePrice: 9_000,
      issuedShares: 100_000,
      forfeitedShares,
      giftDate: utc(giftDate),
    });

  it("[L-1] 🔴 2003.6.30. 증여 · 909 × 200,000 = 181,800,000 ≥ 1억 → 과세", () => {
    const r = low("2003-06-30", 200_000);
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(181_800_000);
  });

  it("[L-2] 2003.6.30. 증여 · 909 × 100,000 = 90,900,000 < 1억 → 미과세, 사유에 1억·부칙", () => {
    const r = low("2003-06-30", 100_000);
    expect(r.applied).toBe(false);
    expect(r.exclusionReason).toBe(
      "이익이 기준금액(증자후가 30%·1억) 미만 — 2004.1.1. 전 증여는 1억원 (상증령 대통령령 제18177호 부칙 §2)",
    );
  });

  it("[L-3] 2004.1.1. 증여 · 181,800,000 < 3억 → 미과세", () => {
    expect(low("2004-01-01", 200_000).deemedGiftValue).toBe(0);
  });
});

describe("cap-table — 쌍별 금액기준도 같은 시기 축", () => {
  function sh(id: string, preShares: number, entitled: number, subscribed: number, relatedTo: string[]): CapShareholder {
    return { id, name: id, preShares, entitledShares: entitled, subscribedShares: subscribed, reallocatedShares: 0, relatedTo };
  }
  // 갑이 배정분 400,000 전부 실권(실권처리 — 재배정 없음) · 을·병 인수 · 갑↔을 특수관계
  // 증자 후 = (10,000×2,000,000 + 9,000×400,000) ÷ 2,400,000 = 9,833 · 30% 미충족
  // 을 이익 = 9,833 × 1,120,000 − (10,000×800,000 + 9,000×320,000) = 132,960,000
  const run = (giftDate: string) =>
    calcCapitalIncreaseAllocation({
      direction: "low",
      preIssuePrice: 10_000,
      newSharePrice: 9_000,
      giftDate: utc(giftDate),
      shareholders: [
        sh("갑", 1_000_000, 400_000, 0, ["을"]),
        sh("을", 800_000, 320_000, 320_000, ["갑"]),
        sh("병", 200_000, 80_000, 80_000, []),
      ],
    });
  const eul = (r: ReturnType<typeof run>) => r.perBeneficiary.find((b) => b.beneficiaryId === "을")?.total ?? 0;

  it("[C-1] 2003.12.31. 과세 · 2004.1.1. 미과세 — 같은 사실관계", () => {
    const before = run("2003-12-31");
    const after = run("2004-01-01");
    expect(eul(before)).toBe(132_960_000);
    expect(eul(after)).toBe(0);
    expect(before.thresholdPerPairNotice).toContain("기준금액(1억원)");
    expect(after.thresholdPerPairNotice).toContain("기준금액(3억원)");
  });
});

describe("2001.1.1. 전 증여 — 체계가 달랐다는 안내", () => {
  it("[E-1] 2000.12.31. 증여 eraNotice — 고가 증자 규정 없음 · 그대로 쓰지 말 것", () => {
    const r = calcCapitalIncreaseGift({
      preIssuePrice: 10_000, preIssueShares: 100_000, newSharePrice: 5_000,
      issuedShares: 50_000, forfeitedShares: 10_000, giftDate: utc("2000-12-31"),
    });
    expect(r.eraNotice).toContain("고가 증자 규정이 없었고");
  });
  it("[E-2] 2001.1.1. 증여 — 1억 안내만, 체계 안내 없음", () => {
    const r = calcCapitalIncreaseGift({
      preIssuePrice: 10_000, preIssueShares: 100_000, newSharePrice: 5_000,
      issuedShares: 50_000, forfeitedShares: 10_000, giftDate: utc("2001-01-01"),
    });
    expect(r.eraNotice).toContain("당시 1억원으로 판정");
    expect(r.eraNotice).not.toContain("고가 증자 규정");
  });
});
