/**
 * Pre-Do anchor — §45의3 다층 소유 그래프 + 상증령 §34의3⑭ 2호·4호.
 * 계획서 §4: C-15(손자회사형 2호) · C-6(A안) · M-2(⑱3호 개재법인). 값은 손계산이고,
 * C-6의 A안 값과 M-2의 «구 엔진 0»은 현행 엔진 probe로도 확인했다.
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { build, gap, eul, byung, corpRow, partnersBC, facts2, link } from "./_fixtures/related-corp-multilayer-builders";

const row = (r: ReturnType<typeof calcRelatedCorpGift>, name: string) =>
  r.recipientBreakdown!.find((x) => x.recipientName === name)!;

describe("Pre-Do anchor — 다층 + ⑭2호·4호", () => {
  it("C-15 손자회사형 + ⑭2호: 갑 19,200,000 · 을 1,920,000 · 합 21,120,000", () => {
    // 갑→H 50%·을→H 20% · H→C 100% · C→A 60% (H는 수혜법인 직접 주주가 아니다)
    const input = build(
      [gap(), eul(), corpRow("C", 60), byung(40)],
      [
        { id: "H", name: "H", stake: 0, owners: [["gap", 50], ["eul", 20]] },
        { id: "C", stake: 60, corpOwners: [["H", 100]] },
      ],
      partnersBC({ sec14n2: link("H", 40, facts2) }),
    );
    const r = calcRelatedCorpGift(input);
    expect(row(r, "갑").subtotal).toBe(19_200_000);
    expect(row(r, "을").subtotal).toBe(1_920_000);
    expect(r.deemedGiftValue).toBe(21_120_000);
  });

  it("C-6 출자관계별: 갑 직접 10%·H 경유 간접 — 2호는 H를 경유하는 관계에만(직접은 3호만): 직접 32,000,000 + 간접 14,400,000, 을 4,800,000, 합 51,200,000", () => {
    // 종전 A안(2호 금액을 수증자의 모든 출자관계에): 직접 9,600,000 + 간접 14,400,000 + 을 4,800,000 = 28,800,000.
    // 출자관계별(사용자 결정 2026-12-11): H 경유 관계 E=2,800,000,000(70억×40%), 직접 관계 E=0.
    //  직접(갑 10%): 세후 16억 × (70% − 50%) × 10% = 32,000,000
    //  간접(H 경유 25%, 한계보유 10%를 간접에서 먼저 차감 → 초과 15%): 세후 16억×72% = 11.52억 × (42/72 − 50% = 1/12) × 15% = 14,400,000
    //  을(H 경유 15% → 초과 5%): 11.52억 × 1/12 × 5% = 4,800,000
    const input = build(
      [gap(10), eul(), corpRow("H", 50), byung(40)],
      [{ id: "H", stake: 50, owners: [["gap", 50], ["eul", 30]] }],
      partnersBC({ sec14n2: link("H", 40, facts2) }),
    );
    const r = calcRelatedCorpGift(input);
    expect(row(r, "갑").directGain).toBe(32_000_000);
    expect(row(r, "갑").indirectGain).toBe(14_400_000);
    expect(row(r, "갑").relations?.map((x) => x.sec14Exclusion)).toEqual([0, 2_800_000_000]);
    expect(row(r, "을").subtotal).toBe(4_800_000);
    expect(r.deemedGiftValue).toBe(51_200_000);
  });

  it("M-2 ⑱3호 개재법인: 갑→H 40%(1호)→P 30%→수혜법인 50% — 6% 간접이 한계보유비율을 먼저 채워 직접 6% 과세 19,200,000", () => {
    const input = build(
      [gap(10), corpRow("P", 50), byung(40)],
      [
        { id: "H", name: "H", stake: 0, owners: [["gap", 40]] },
        { id: "P", stake: 50, corpOwners: [["H", 30]] },
      ],
      partnersBC(),
    );
    const r = calcRelatedCorpGift(input);
    expect(row(r, "갑").directGain).toBe(19_200_000);
    expect(r.deemedGiftValue).toBe(19_200_000);
  });

  it("M-2 대조 — 구 입력 형태(상위 법인을 표현하지 못하는 2단계)에서는 P가 갑과 연결되지 않아 같은 구조가 0원이다", () => {
    // 구 엔진은 `corpOwners`가 없어 H→P 사슬을 몰랐다(현행 엔진 probe로 실측한 0원: 계획서 §4 M-2).
    // 이 단언은 «연결 정보가 없으면 간접분이 없다»는 구조적 사실로 그 0을 문서화한다 — 차분 스냅샷은 구 입력의
    // 불변만 증명하고(corpOwners 없는 입력), 신 기능의 효과는 위 anchor가 지킨다.
    const noChain = build([gap(10), corpRow("P", 50), byung(40)], [{ id: "P", stake: 50 }], partnersBC());
    expect(calcRelatedCorpGift(noChain).deemedGiftValue).toBe(0);
  });
});
