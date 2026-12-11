/**
 * Pre-Do anchor — §45의3 ⑭ 추가 과세제외의 «출자관계별» 적용 + ⑩3호 잔여 적용.
 * 계획서 `gift-related-corp-45-3-per-path-exclusion.plan.md` §2·§5. 기대값은 책자·해석례·손계산이다
 * (현행 엔진 값은 각 케이스 제목에 병기 — 구현 전에는 빨갛다).
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { bookCase1, bookCase2, bookCase2Write, multiLevel, mlPartnersA, mlPartnersB, r, ruling228, simpleS1 } from "./_fixtures/related-corp-per-relation-cases";

const total = (i: Parameters<typeof calcRelatedCorpGift>[0]) => calcRelatedCorpGift(i).deemedGiftValue;
const rowOf = (res: ReturnType<typeof calcRelatedCorpGift>, name: string) => res.recipientBreakdown!.find((x) => x.recipientName === name)!;

describe("출자관계별 ⑭ — 책자·해석례 anchor", () => {
  it("PA-1 책자 제2장 사례2: 직접 168,000,000 + A경유 82,800,000 = 250,800,000 (현행 174,800,000)", () => {
    const res = calcRelatedCorpGift(bookCase2());
    const k = rowOf(res, "甲");
    expect(k.directGain).toBe(168_000_000); // 직접 E=20억(3호): 세후 12억 × (45/60 − 5%) × 20%
    expect(k.indirectGain).toBe(82_800_000); // 8억 × (25/40−5%) × 18%
    expect(res.deemedGiftValue).toBe(250_800_000);
  });

  it("PA-2 재산세제과-228: ⑩3호 30억을 뺀 잔여 70억에 ⑭3호 40% = 28억 → 523,500,000 (현행 922,500,000)", () => {
    // 세후 71억(=100억×(200−58)/200) × (42/142 − 5%) × 30%
    expect(total(ruling228())).toBe(523_500_000);
  });

  it("PA-3 작성사례[2]: 직접 2,593,513,863 + 군산 664,650,713 + 남원 394,320,600 = 3,652,485,176 (현행 2,198,239,822)", () => {
    const res = calcRelatedCorpGift(bookCase2Write());
    const k = rowOf(res, "김납세");
    // ⑮ 배당공제: 직접(⑮1호) 283,444,137 · 군산경유(⑮2호) 79,598,887
    expect(k.directGain).toBe(2_876_958_000);
    expect(k.dividendDeduction).toBe(283_444_137 + 79_598_887);
    expect(k.indirectGain).toBe(744_249_600 + 394_320_600);
    expect(res.deemedGiftValue).toBe(3_652_485_176);
  });

  it("PA-3b 작성사례[2] 증여세 과세표준 = 증여의제이익 그대로(합산배제 §47①) — 3,652,485,176", () => {
    expect(total(bookCase2Write())).toBe(3_652_485_176);
  });

  it("B-2 작성사례[1](초록 고정): 김일감 29,160,000 + 정배우 37,800,000 = 66,960,000", () => {
    const res = calcRelatedCorpGift(bookCase1());
    expect(rowOf(res, "김일감").subtotal).toBe(29_160_000);
    expect(rowOf(res, "정배우").subtotal).toBe(37_800_000);
    expect(res.deemedGiftValue).toBe(66_960_000);
  });
});

describe("출자관계별 ⑭ — 손계산 매트릭스", () => {
  it("S-1 단순: 직접(E=100억) 710,000,000 + 간접(E=200억) 260,000,000 = 970,000,000 (현행 780,000,000)", () => {
    const res = calcRelatedCorpGift(simpleS1());
    const k = rowOf(res, "甲");
    // 직접: 세후 100억×(900/1000)=90억 × (400/900 − 5%) × 20% = 710,000,000
    expect(k.directGain).toBe(710_000_000);
    // 간접: 100억×(800/1000)=80억 × (300/800 − 5%) × (50%×20%) = 260,000,000
    expect(k.indirectGain).toBe(260_000_000);
    expect(res.deemedGiftValue).toBe(970_000_000);
  });

  it("S-4 ⑩3호 + ⑭1호·3호: 제외액 합이 매출을 넘지 않는다 — 직접 145,200,000 + 간접 82,800,000 = 228,000,000 (현행 376,960,000)", () => {
    // 사례2의 A를 ⑩3호(수혜법인의 A 보유 30%)로: ⑩ 12억 + 잔여 28억. 간접 관계는 1호(잔여 전액)라 E 합계 40억 = 사례2와 같다.
    const res = calcRelatedCorpGift(bookCase2({ exclusionTypes: ["sec10_3"], beneficiaryStakeInPartner: r(30) }));
    const k = rowOf(res, "甲");
    expect(k.indirectGain).toBe(82_800_000);
    // 직접: E = 12억 + 28억×50% = 26억, 세후 16억×54/80 = 10.8억 × (39/54 − 5%) × 20%
    expect(k.directGain).toBe(145_200_000);
    expect(res.deemedGiftValue).toBe(228_000_000);
  });

  it("S-5 ⑩3호 + ⑩5호 동시(전액 호가 max): 잔여 0 — ⑭ 없음, 종전과 같다", () => {
    const withBoth = bookCase2({ exclusionTypes: ["sec10_3", "sec10_5"], beneficiaryStakeInPartner: r(30) });
    const only5 = bookCase2({ exclusionTypes: ["sec10_5"] });
    expect(total(withBoth)).toBe(total(only5));
  });

  it("M-1 다층·매출처 B(⑱3호): 직접 450,000,000 + [A] 225,000,000 + [A,B] 247,500,000 = 922,500,000 (현행 495,000,000)", () => {
    const res = calcRelatedCorpGift(multiLevel(mlPartnersB()));
    const k = rowOf(res, "甲");
    expect(k.directGain).toBe(450_000_000);
    // [A]·[A,B] 경로의 E가 달라 묶이지 않는다: 간접 합 = 225,000,000 + 247,500,000
    expect(k.indirectGain).toBe(472_500_000);
    expect(res.deemedGiftValue).toBe(922_500_000);
  });

  it("M-2 다층·매출처 A(경로 중간): A를 지나는 [A]·[A,B] 모두 E=300억 → 간접 330,000,000, 합 780,000,000 (현행 495,000,000) — V-1 사슬 포함", () => {
    const res = calcRelatedCorpGift(multiLevel(mlPartnersA()));
    const k = rowOf(res, "甲");
    expect(k.directGain).toBe(450_000_000);
    expect(k.indirectGain).toBe(330_000_000);
    expect(res.deemedGiftValue).toBe(780_000_000);
  });
});
