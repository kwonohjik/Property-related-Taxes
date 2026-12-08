/**
 * RO2612 view-gift-06 — 감자 §39의2 「감자 전·후 검증」 표의 감자후 주식가액.
 *
 * 감자후 가액 = 감자 후 보유 주식수 × 감자 후 1주당 정확값(마지막 보유 행이 원 미만 잔액 흡수).
 *  - 일부만 소각한 주주도 남은 주식의 감자후 가액이 있다(종전: 소각 주주면 무조건 0).
 *  - 명단에 없는 주식(⑧은 합계 ≤ 발행주식총수만 검사)은 「명단 외 주주」 행으로 나눈다
 *    (종전: 마지막 잔존주주가 그 몫까지 흡수).
 * 세액·증여재산가액 산식은 바뀌지 않는다(표시용 검증표).
 */
import { describe, it, expect } from "vitest";
import { calcCapitalDecreaseMulti } from "@/lib/tax-engine/gift-deemed/capital-decrease-multi";
import type { CapitalDecreaseInput } from "@/lib/tax-engine/gift-deemed/types";

const sh = (id: string, name: string, pre: number, red = 0, price?: number) => ({
  id, name, preShares: pre, redeemedShares: red,
  ...(price ? { redemptionPricePerShare: price } : {}),
  relationGroup: "fam",
});
const run = (input: CapitalDecreaseInput) => calcCapitalDecreaseMulti(input).capitalDecreaseMulti!;
const row = (m: ReturnType<typeof run>, name: string) => m.verification.find((v) => v.name === name)!;
const sumDelta = (m: ReturnType<typeof run>) => m.verification.reduce((a, v) => a + v.delta, 0);

describe("명단 밖 주식", () => {
  // 발행 100,000 · 평가 10,000 · 갑 30,000·을 20,000 잔존 · 병 30,000 전부 2,000원 소각 · 명단 밖 20,000
  const m = run({ sharePrice: 10_000, faceValue: 5_000, preTotalShares: 100_000, shareholders: [sh("1", "갑", 30_000), sh("2", "을", 20_000), sh("3", "병", 30_000, 30_000, 2_000)] } as CapitalDecreaseInput);

  it("을 감자후 268,571,428 · 증감 68,571,428 = 과세 증여이익", () => {
    expect(row(m, "을").postValue).toBe(268_571_428);
    expect(row(m, "을").delta).toBe(68_571_428);
    expect(m.donees.find((d) => d.name === "을")!.total).toBe(68_571_428);
  });

  it("「명단 외 주주」 행이 남은 몫을 흡수하고 전 주주 증감 합계 = 0", () => {
    const other = row(m, "명단 외 주주");
    expect(other.preValue).toBe(200_000_000);
    expect(other.postValue).toBe(268_571_430);
    expect(sumDelta(m)).toBe(0);
  });
});

describe("일부 소각 주주", () => {
  // 병이 30,000 중 15,000만 소각 — 남은 15,000주의 감자후 가액이 있다
  const m = run({ sharePrice: 10_000, faceValue: 5_000, preTotalShares: 100_000, shareholders: [sh("1", "갑", 50_000), sh("2", "을", 20_000), sh("3", "병", 30_000, 15_000, 2_000)] } as CapitalDecreaseInput);
  it("병 감자후 가액 > 0 · 전 주주 증감 합계 = 0", () => {
    expect(row(m, "병").postValue).toBeGreaterThan(0);
    expect(sumDelta(m)).toBe(0);
  });
  it("을 증감 = 과세 증여이익 28,235,294", () => {
    expect(m.donees.find((d) => d.name === "을")!.total).toBe(28_235_294);
    expect(row(m, "을").delta).toBe(28_235_294);
  });
});

describe("대조 — 전원 명단·전부 소각이면 종전과 같다", () => {
  const m = run({ sharePrice: 10_000, faceValue: 5_000, preTotalShares: 100_000, shareholders: [sh("1", "갑", 50_000), sh("2", "을", 20_000), sh("3", "병", 30_000, 30_000, 2_000)] } as CapitalDecreaseInput);
  it("명단 외 행 없음 · 을 268,571,429(잔액 흡수)", () => {
    expect(m.verification.some((v) => v.name === "명단 외 주주")).toBe(false);
    expect(row(m, "을").postValue).toBe(268_571_429);
    expect(sumDelta(m)).toBe(0);
  });
});
