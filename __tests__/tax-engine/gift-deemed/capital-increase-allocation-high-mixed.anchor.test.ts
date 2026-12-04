/**
 * cap-table 고가 혼합(일부 재배정 + 일부 소멸) — 나목분(§29②4호)을 「특수관계인이 인수한 신주수」
 * = 자기 몫 인수 신주수(인수 − 재배정) 비율로 배분한다(사용자 결정 2026-12-04).
 * 증자 전 100,000주 × 10,000 · 인수가 30,000 · 균등 발행 예정 100,000.
 * 갑(을의 특수관계) 40,000 자기 몫 + 을 실권주 10,000 재배정 인수 · 을 30,000 전량 포기 · 병(비특수관계) 30,000 인수.
 * 호별 손계산: 가목 111,120,000 + 나목 88,896,000 = 200,016,000 (㉯ 절사로 equity-delta와 27,429원 차).
 */
import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

const run = (rows: CapShareholder[]) =>
  calcCapitalIncreaseAllocation({ direction: "high", giftDate: new Date("2025-07-01"), preIssuePrice: 10000, newSharePrice: 30000, shareholders: rows });
const gap: CapShareholder = { id: "갑", preShares: 40000, entitledShares: 40000, subscribedShares: 50000, reallocatedShares: 10000, relatedTo: ["을"] };
const eul: CapShareholder = { id: "을", preShares: 30000, entitledShares: 30000, subscribedShares: 0 };
const byeong: CapShareholder = { id: "병", preShares: 30000, entitledShares: 30000, subscribedShares: 30000 };
const split = (r: ReturnType<typeof run>, d: string) => r.perBeneficiary.find((p) => p.beneficiaryId === "을")?.byDonor.find((s) => s.donorId === d);

describe("[CT-HIGH-MIX] 고가 혼합 — 나목분은 자기 몫 인수 신주수 비율", () => {
  it("[HM-1] 갑→을 199,988,571 (종전 손해비례 227,748,341 · 호별 손계산 200,016,000)", () => {
    const r = run([gap, eul, byeong]);
    expect(r.perShareAfter).toBe(18_888);
    expect(split(r, "갑")?.value).toBe(199_988_571);
    expect(split(r, "병")?.value).toBe(0); // 특수관계 부재
  });

  it("[HM-2] 행 순서를 바꿔도 1원 이내 — floor 잔액은 마지막 행이 흡수(설계서 B1 · 배분 합계 = 나목분 보존)", () => {
    const v = split(run([byeong, eul, gap]), "갑")!.value;
    expect(Math.abs(v - 199_988_571)).toBeLessThanOrEqual(1);
  });

  it("[HM-3] 짝 — 병도 특수관계면 나목분이 40,000 : 30,000으로 나뉜다", () => {
    const r = run([gap, { ...eul, relatedTo: ["병"] }, byeong]);
    const g = split(r, "갑")!.value;
    const b = split(r, "병")!.value;
    expect(g - 111_120_000).toBe(88_868_571); // 가목분을 뺀 갑의 나목분
    expect(b).toBe(66_651_429);
    expect(r.perBeneficiary.find((p) => p.beneficiaryId === "을")?.total).toBe(r.byShareholder.find((s) => s.id === "을")!.delta);
  });
});
