/**
 * 교재(회계사 21) 문제 15 「증여예시 (2)」 — §42의3 재산 취득 후 재산가치 증가에 따른 이익의 증여 — 해답 원단위 anchor.
 *
 * 사례: 자력으로 취득할 수 없는 갑이 부친의 재산을 담보로 차입한 자금으로 비상장 내국법인 주식을 취득(취득가액 100,000,000)한 지
 *   3년 후 한국금융투자협회 등록(K-OTC) — 등록일 현재 가액 500,000,000 · 통상적인 가치상승분 80,000,000 · 기여분 없음.
 *   갑은 등록 1개월 전에 450,000,000원(상증법 평가액과 같음)에 전부 양도했다.
 * 쟁점: 법 §42의3② 후단 «재산가치증가사유 발생일 전에 그 재산을 양도한 경우에는 그 양도한 날을 재산가치증가사유 발생일로 본다»
 *   → 재산가액은 등록일 500,000,000이 아니라 양도일 450,000,000. (500,000,000을 넣으면 320,000,000이 되어 틀린다)
 * 해답:
 *   이익 = 450,000,000 − 100,000,000 − 80,000,000 − 0 = 270,000,000
 *   증여세 과세 여부 판단 기준금액 = Min[(100,000,000 + 80,000,000 + 0) × 30% = 54,000,000, 300,000,000] = 54,000,000 (시행령 §32의3②)
 *   이익 270,000,000 ≥ 54,000,000 → 과세 → 증여재산가액 270,000,000
 * 날짜는 문제에 없어 예시값이다: 취득 2023.3.15. · 등록 2026.3.15. · 양도(=사유발생일로 보는 날) 2026.2.15.
 * 화면 경로: e2e/gift-deemed-value-increase-textbook-q15.spec.ts
 */
import { describe, it, expect } from "vitest";
import { calcValueIncreaseGift } from "@/lib/tax-engine/gift-deemed/value-increase";

const q15 = {
  currentValue: 450_000_000, // 양도일 현재 가액(= 양도가액) — §42의3② 후단
  acquisitionCost: 100_000_000,
  normalIncrease: 80_000_000,
  contribution: 0,
  acquisitionCause: "borrowed_funds" as const, // §42의3①3호
  valueIncreaseReason: "kotc_registration" as const, // 시행령 §32의3①2호
  acquisitionDate: "2023-03-15",
  eventDate: "2026-02-15", // 등록(2026.3.15.) 1개월 전 양도일
};

describe("교재 문제15 §42의3 — 사유 발생 전 양도", () => {
  const r = calcValueIncreaseGift(q15);

  it("이익 270,000,000 · 기준금액 54,000,000 → 과세 · 증여재산가액 270,000,000", () => {
    expect(r.thresholdEcho?.gain).toBe(270_000_000);
    expect(r.thresholdEcho?.threshold).toBe(54_000_000); // min((1억+0.8억+0)×30%, 3억)
    expect(r.applied).toBe(true);
    expect(r.deemedGiftValue).toBe(270_000_000);
  });

  it("적용요건 echo — 차입·담보차입 자금 · 한국금융투자협회 등록 · 취득~사유발생 2년(5년 이내)", () => {
    expect(r.valueIncreaseDetail?.acquisitionCauseLabel).toContain("차입");
    expect(r.valueIncreaseDetail?.reasonLabel).toContain("한국금융투자협회");
    expect(r.valueIncreaseDetail?.holdingYears).toBe(2);
    expect(r.valueIncreaseDetail?.withinFiveYears).toBe(true);
  });

  it("함정 대조: 등록일 가액 500,000,000을 넣으면 320,000,000 — 양도일 가액 450,000,000과 다르다", () => {
    const wrong = calcValueIncreaseGift({ ...q15, currentValue: 500_000_000 });
    expect(wrong.deemedGiftValue).toBe(320_000_000);
    expect(wrong.deemedGiftValue).not.toBe(r.deemedGiftValue);
  });
});
