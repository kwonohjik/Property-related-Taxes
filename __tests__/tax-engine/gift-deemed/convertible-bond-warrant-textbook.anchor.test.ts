import { describe, it, expect } from "vitest";
import { evaluateConvertibleBond } from "@/lib/tax-engine/property-valuation-convertible-bond";
import { calcConvertibleBondGift } from "@/lib/tax-engine/gift-deemed/convertible-bond";
import type { ConvertibleBondInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-types";

/**
 * 교재 계산사례 「주주가 발행회사로부터 균등지분을 초과하여 저가로 취득한 경우」 — 「상증법」§40①1호 나목.
 *
 * A법인(상장) 2020.12.30. 사모 분리형 신주인수권부사채 50억(발행이율 3%·5년·행사가 5,000·1,000,000주) →
 * 주간사 B가 전액 인수 → 2022.6.30. 최대주주 갑(지분 30%)이 신주인수권증권 전부를 주당 500원에 취득.
 * 과세대상 = 본인 지분 초과분 70%. 2022.6.30. 시가(전후 2개월 종가평균) 6,500 · 차등배당 없음.
 *
 * (1) 신주인수권증권 시가 — 「상증령」§58의2②2호 다목(전환가능기간): Max(①, ②)
 *     ① 1호 가목 = 35억 발행이율 현재가치 − 35억 적정이자율(8%) 현재가치
 *        교재 698,735,450(5자리 현가계수표) · 엔진 698,724,256(현가 직접 산식) — 11,194원 차이는 계수 반올림.
 *     ② 인수할 주식가액 − 배당차액 − 신주인수가액 = 6,500×700,000 − 0 − 5,000×700,000 = 1,050,000,000
 *     → 시가 1,050,000,000(②)
 * (2) 증여재산가액 = 1,050,000,000 − 인수가액 500×1,000,000×70% = 700,000,000
 *     기준금액 = min(시가×30% = 315,000,000, 1억) = 1억(「상증령」§30②1호) → 과세
 */
describe("[CB-WARRANT-TEXTBOOK] §40①1호 나목 — 신주인수권증권 균등초과 저가 취득", () => {
  it("(1) 신주인수권증권 시가 — Max(① 698,724,256, ② 1,050,000,000) = 1,050,000,000", () => {
    const r = evaluateConvertibleBond({
      id: "bw",
      category: "convertible_bond",
      cbSecurityType: "warrant_certificate",
      cbValuationDate: "2022-06-30",
      cbPrincipal: 3_500_000_000, // 50억 × 초과분 70%
      cbCouponRate: 3,
      cbMaturityYears: 5,
      cbConvertible: true, // 전환청구기간 2021.12.31.~2025.12.29. 중
      cbConvertibleShareValue: 4_550_000_000, // 6,500 × 700,000주
      cbSubscriptionPrice: 3_500_000_000, // 5,000 × 700,000주
    } as Parameters<typeof evaluateConvertibleBond>[0]);
    expect(r.valuatedAmount).toBe(1_050_000_000);
    expect(r.breakdown.map((b) => b.amount)).toEqual([698_724_256, 1_050_000_000, 1_050_000_000]);
  });

  const input = (acquisitionPrice: number): ConvertibleBondInput => ({
    caseType: "acquisition",
    clause: "major_excess",
    isListed: true,
    issuanceMethod: "normal", // 사모
    bondMarketValue: 1_050_000_000,
    acquisitionPrice,
    giftDate: new Date("2022-06-30"),
  });

  it("(2) 증여재산가액 1,050,000,000 − 350,000,000 = 700,000,000 · 기준금액 1억", () => {
    const r = calcConvertibleBondGift(input(350_000_000));
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(700_000_000);
    expect(r.thresholdEcho).toEqual({ gain: 700_000_000, threshold: 100_000_000 });
  });

  it("기준금액 경계 짝 — 이익 99,999,999(< 1억 · < 시가 30%) → 미과세", () => {
    const r = calcConvertibleBondGift(input(950_000_001));
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
  });
});
