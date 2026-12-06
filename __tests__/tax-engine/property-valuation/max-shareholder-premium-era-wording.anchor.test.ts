/**
 * §63③ 최대주주 할증 연혁 고지 문구 anchor (KoreanLaw MCP 2026-12-06 실독).
 *
 * - 100분의 50 판단 분모: 2017.1.1.부터 「의결권 있는 발행주식총수 또는 출자총액」(법률 제14388호 부칙 §2 — MST 188353),
 *   그 전 「발행주식총수등」(2016.1.1. 시행본 MST 177183).
 * - 2003~2004 중소기업 정의: 상증령 §53⑥이 2003.1.1.(MST 58327)은 소득세법 시행령 §167의2, 2004.1.1.(MST 58826)은 §167의4를 인용
 *   — 둘 다 「직전사업연도 종료일 현재 중소기업기본법 제2조」(소득세법 시행령 MST 60151·60586).
 */
import { describe, it, expect } from "vitest";
import { maxShareholderPremiumEraNotices } from "@/lib/tax-engine/property-valuation/max-shareholder-premium-era";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const joined = (n: string[]) => n.join("\n");

describe("§63③ 100분의 50 판단 분모 — 평가기준일별", () => {
  it("2016-12-31 · 50% 초과 → 「발행주식총수등」", () => {
    const t = joined(maxShareholderPremiumEraNotices({ companySize: "large", premiumRate: 0.3, valuationDate: d("2016-12-31"), isOver50: true }));
    expect(t).toContain("최대주주등이 발행주식총수등의 100분의 50을 초과 보유(입력)해 100분의 30");
    expect(t).not.toContain("의결권 있는");
  });

  it("2017-01-01 · 50% 초과 → 「의결권 있는 발행주식총수 또는 출자총액」 + 부칙 근거", () => {
    const t = joined(maxShareholderPremiumEraNotices({ companySize: "large", premiumRate: 0.3, valuationDate: d("2017-01-01"), isOver50: true }));
    expect(t).toContain("의결권 있는 발행주식총수 또는 출자총액(상증법 법률 제14388호 부칙 §2)의 100분의 50을 초과 보유(입력)해 100분의 30");
  });

  it("2016-06-30 · 50% 미입력 → 확인 필요 문구도 「발행주식총수등」", () => {
    const t = joined(maxShareholderPremiumEraNotices({ companySize: "large", premiumRate: 0.2, valuationDate: d("2016-06-30") }));
    expect(t).toContain("확인 필요: 평가기준일 2019.12.31. 이전 — 최대주주등이 발행주식총수등의 100분의 50을 초과 보유하면");
  });
});

describe("2003~2004 중소기업 정의 인용 — 조문 번호가 해마다 다르다", () => {
  it("2003-06-30 중소기업 → 구 소득세법 시행령 §167의2 · 확인 필요 없음", () => {
    const t = joined(maxShareholderPremiumEraNotices({ companySize: "small", premiumRate: 0.1, valuationDate: d("2003-06-30"), isOver50: false }));
    expect(t).toContain("상증령 §53⑥이 인용한 구 소득세법 시행령 §167의2(직전 사업연도 종료일 현재 「중소기업기본법」 §2에 따른 중소기업)");
    expect(t).not.toContain("§167의4");
    expect(t).not.toMatch(/중소기업 정의[^\n]*확인 필요/);
  });

  it("2004-06-30 중소기업 → 구 소득세법 시행령 §167의4", () => {
    const t = joined(maxShareholderPremiumEraNotices({ companySize: "small", premiumRate: 0.1, valuationDate: d("2004-06-30"), isOver50: false }));
    expect(t).toContain("상증령 §53⑥이 인용한 구 소득세법 시행령 §167의4");
    expect(t).not.toContain("§167의2");
  });
});
