/**
 * 「상증령」§29②2호(저가 나목)·4호(고가 나목) 「3억원 이상」 — **증여자·수증자 쌍별** 판정
 *
 * 사용자 결정(2026-12-03): 명문·직접 해석례가 없는 판정 단위를 증여자별(쌍)으로 정한다.
 *   근거 방향: 국세청 「신주인수권을 포기한 자가 2인 이상인 때에는 그 포기한 자 1인별로 계산」
 *   (서면4팀-1495 · 재삼46014-1833 — 1833은 금액 기준을 「증여자 기준 vs 수증자 누적」으로 물은 질의).
 *   「상증법」§39② — 소액주주 증여자 2명 이상은 1명으로 보고 계산 ⇒ 한 쌍으로 판정한다(저가 한정).
 *   「상증법」§43②·영 §32의4 4호 — 1년 이내 같은 호 선행 이익은 **그 증여자에게서 받은 것만** 그 쌍에 더한다.
 * 기대값은 2026-12-03 probe(scratchpad/3eok)로 잰 종전 값과 쌍별 판정의 산술이다.
 */
import { describe, it, expect } from "vitest";
import { calcCapitalIncreaseAllocation } from "@/lib/tax-engine/gift-deemed/capital-increase-allocation";
import type { CapShareholder } from "@/lib/tax-engine/gift-deemed/types";

const run = (direction: "low" | "high", price: number, shareholders: CapShareholder[]) =>
  calcCapitalIncreaseAllocation({ direction, giftDate: new Date("2025-06-02"), preIssuePrice: 10000, newSharePrice: price, shareholders });
const byDonor = (r: ReturnType<typeof run>, b: string) =>
  Object.fromEntries((r.perBeneficiary.find((p) => p.beneficiaryId === b)?.byDonor ?? []).map((s) => [s.donorId, s]));

// S1 저가 — 수증자 A, 특수관계 증여자 G1·G2 각 300,000주 실권(각 214,000,000). 30% 미달(14.3%).
const lowS1 = (over: Partial<CapShareholder> = {}): CapShareholder[] => [
  { id: "A", preShares: 400000, entitledShares: 400000, subscribedShares: 400000, relatedTo: ["G1", "G2"], ...over },
  { id: "G1", preShares: 300000, entitledShares: 300000, subscribedShares: 0 },
  { id: "G2", preShares: 300000, entitledShares: 300000, subscribedShares: 0 },
];
// S1 고가 — 포기자(수증자) R, 특수관계 인수자 G1·G2 각 250,000주(각 208,250,000). 30% 미달(15.4%).
const highS1 = (over: Partial<CapShareholder> = {}): CapShareholder[] => [
  { id: "R", preShares: 500000, entitledShares: 500000, subscribedShares: 0, relatedTo: ["G1", "G2"], ...over },
  { id: "G1", preShares: 250000, entitledShares: 250000, subscribedShares: 250000 },
  { id: "G2", preShares: 250000, entitledShares: 250000, subscribedShares: 250000 },
];
// S4 저가 — 소액주주 증여자 5명(각 90,000주 · 0.9% · 액면 45,000,000)
const small = (id: string, related: boolean, face = true): CapShareholder => ({
  id, preShares: 90000, entitledShares: 90000, subscribedShares: 0, relatedTo: related ? ["A"] : [], ...(face ? { faceValueSum: 45_000_000 } : {}),
});
const S4_A: CapShareholder = { id: "A", preShares: 9550000, entitledShares: 9550000, subscribedShares: 9550000 };

describe("[CT-3EOK-PAIR] §29②2호·4호 3억 — 증여자·수증자 쌍별", () => {
  it("[P-1] 저가: 특수관계 증여자 2명이 각 2.14억 — 쌍마다 3억 미만이라 0 (종전 수증자 합산 428,000,000)", () => {
    const r = run("low", 7500, lowS1());
    const d = byDonor(r, "A");
    expect(d.G1.value).toBe(0);
    expect(d.G2.value).toBe(0);
    expect(d.G1.excludedReason).toMatch(/기준금액/);
  });

  it("[P-2] 고가: 특수관계 인수자 2명이 각 2.08억 — 0 (종전 416,500,000)", () => {
    const r = run("high", 12500, highS1());
    const d = byDonor(r, "R");
    expect(d.G1.value + d.G2.value).toBe(0);
  });

  it("[P-3] 쌍별 선행 이익 — G1에게서 1년 이내 1억을 받았으면 G1 쌍만 3억 이상 → G1분만 과세", () => {
    const r = run("low", 7500, lowS1({ priorSameClauseGainByDonor: { G1: 100_000_000 } }));
    const d = byDonor(r, "A");
    expect(d.G1.value).toBe(214_000_000);
    expect(d.G2.value).toBe(0);
  });

  it("[P-4] 고가 쌍별 선행 이익 — G2 쌍만 과세", () => {
    const r = run("high", 12500, highS1({ priorSameClauseGainByDonor: { G2: 100_000_000 } }));
    const d = byDonor(r, "R");
    expect(d.G1.value).toBe(0);
    expect(d.G2.value).toBe(208_250_000);
  });

  it("[P-5] §39② 소액주주 5명(액면 입력) — 1명으로 보아 한 쌍으로 판정 → 534,800,000 과세 유지", () => {
    const r = run("low", 7500, [S4_A, ...["S1", "S2", "S3", "S4", "S5"].map((id) => small(id, true))]);
    expect(r.perBeneficiary.find((p) => p.beneficiaryId === "A")?.total).toBe(534_800_000);
  });

  it("[P-6] 소액주주 판정 불가(액면 미입력) — 증여자 5명이 각 쌍(각 106,960,000) → 0 (종전 534,800,000)", () => {
    const r = run("low", 7500, [S4_A, ...["S1", "S2", "S3", "S4", "S5"].map((id) => small(id, true, false))]);
    expect(r.perBeneficiary.find((p) => p.beneficiaryId === "A")?.total).toBe(0);
  });

  it("[P-7] 소액주주 5명 중 특수관계 2명 — 병합 단위의 특수관계 몫 2.14억 < 3억 → 0 (종전과 같음)", () => {
    const r = run("low", 7500, [S4_A, small("S1", true), small("S2", true), small("S3", false), small("S4", false), small("S5", false)]);
    expect(r.perBeneficiary.find((p) => p.beneficiaryId === "A")?.total).toBe(0);
  });

  it("[P-8] 긍정 짝 — 한 증여자 몫만으로 3억 이상이면 그 쌍은 과세", () => {
    const r = run("low", 7500, [
      { id: "A", preShares: 400000, entitledShares: 400000, subscribedShares: 400000, relatedTo: ["G1"] },
      { id: "G1", preShares: 600000, entitledShares: 600000, subscribedShares: 0 },
    ]);
    expect(byDonor(r, "A").G1.value).toBeGreaterThanOrEqual(300_000_000);
  });

  it("[P-10] 특수관계 없는 증여자 행의 사유는 「특수관계 부재」 — 기준금액 사유로 덮지 않는다 (리뷰 확정)", () => {
    const r = run("low", 7500, [
      { id: "A", preShares: 400000, entitledShares: 400000, subscribedShares: 400000, relatedTo: ["G1"] },
      { id: "G1", preShares: 600000, entitledShares: 600000, subscribedShares: 0 },
      { id: "C", preShares: 600000, entitledShares: 600000, subscribedShares: 0 },
    ]);
    const d = byDonor(r, "A");
    expect(d.G1.value).toBe(300_000_000);
    expect(d.C.value).toBe(0);
    expect(d.C.excludedReason).toMatch(/특수관계 부재/);
  });

  it("[P-11] 사실관계가 같은 두 증여자는 행 순서와 무관하게 같은 판정 — floor 잔액은 기준금액 판정에 쓰지 않는다 (리뷰 확정)", () => {
    // 각 증여자 몫 299,999,999.5원 → 둘 다 3억 미만 (종전 구현은 마지막 행만 잔액 1원으로 300,000,000 과세)
    const A: CapShareholder = { id: "A", preShares: 6185567, entitledShares: 6185567, subscribedShares: 6185567, relatedTo: ["G1", "G2"] };
    const g = (id: string): CapShareholder => ({ id, preShares: 315458, entitledShares: 315458, subscribedShares: 0 });
    for (const rows of [[A, g("G1"), g("G2")], [A, g("G2"), g("G1")]]) {
      const d = byDonor(run("low", 8001, rows), "A");
      expect([d.G1.value, d.G2.value]).toEqual([0, 0]);
    }
  });

  it("[P-9] 판정 단위 고지 — 3억으로 결론이 갈린 결과에만 echo", () => {
    expect(run("low", 7500, lowS1()).thresholdPerPairNotice).toMatch(/증여자·수증자별/);
    // 30% 이상이면 3억 판정을 하지 않는다 — 고지 없음 (인수가 5,000 → 차액 33% 이상)
    expect(run("low", 5000, lowS1()).thresholdPerPairNotice).toBeUndefined();
  });
});
