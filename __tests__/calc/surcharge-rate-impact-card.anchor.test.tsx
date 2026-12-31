/**
 * anchor — 세율 영향 카드(MHS2612-MS-28 · P-09-c): 미등기가 세율·장특 줄을 먼저 정하고, 단기 줄은 응답 문장을 그대로 그린다.
 * 카드는 문장을 다시 조립하지 않는다 — 결론 단계의 추가 문장과 같은 문자열(`shortTermRateNote`)이다. 사실 묶음·route 쪽 값은
 * `multi-house-surcharge-rate-facts.anchor.test.ts`(RI-1~16)가 고정한다.
 */
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { SurchargeRateImpactCard } from "@/components/calc/results/surcharge/SurchargeRateImpactCard";
import { shortTermRateNote } from "@/lib/tax-engine/multi-house-surcharge-rate-facts";
import type { SurchargeRateImpact } from "@/app/api/calc/multi-house-surcharge-judgment/surcharge-judgment-payload";

afterEach(cleanup);

const impact = (over: Partial<SurchargeRateImpact> = {}): SurchargeRateImpact => ({
  surchargeType: "none",
  isSurchargeCase: false,
  isRateSurchargeApplied: false,
  addonRate: null,
  lthdExcluded: false,
  suspension: null,
  rateSurchargeStatutoryExcluded: false,
  isUnregistered: false,
  shortTerm: null,
  shortTermNote: null,
  ...over,
});
const text = (id: string) => screen.getByTestId(id).textContent;

describe("MS-28 카드 — 미등기가 가장 먼저", () => {
  it("[CD-1] 미등기 × 3주택 중과 — 세율 줄은 70% 단일세율(「기본세율」 없음) · 장특 줄은 미등기 배제 라벨", () => {
    render(<SurchargeRateImpactCard rateImpact={impact({ surchargeType: "multi_house_3plus", isSurchargeCase: true, isRateSurchargeApplied: true, addonRate: 0.3, lthdExcluded: true, isUnregistered: true })} />);
    expect(text("surcharge-rate-line")).toContain("70%");
    expect(text("surcharge-rate-line")).toContain("§104 ①10호");
    expect(text("surcharge-rate-line")).not.toContain("기본세율");
    expect(text("surcharge-rate-lthd")).toContain("미등기 양도자산");
    expect(screen.queryByTestId("surcharge-rate-short-term")).toBeNull();
  });
  it("[CD-2] 미등기 × 한시 유예 — 「기본세율 — 한시 유예」·「일반 요건대로」가 아니라 미등기 줄 · 유예 근거 줄은 남는다", () => {
    render(<SurchargeRateImpactCard rateImpact={impact({ surchargeType: "multi_house_3plus", isUnregistered: true, suspension: { basis: "a" } })} transferDate="2026-04-01" />);
    expect(text("surcharge-rate-line")).toContain("70%");
    expect(text("surcharge-rate-lthd")).not.toContain("일반 요건대로");
    expect(screen.getByTestId("surcharge-rate-suspension")).toBeTruthy();
  });
  it("[CD-3] 대조 — 미등기 아님 × 한시 유예는 종전대로", () => {
    render(<SurchargeRateImpactCard rateImpact={impact({ surchargeType: "multi_house_3plus", suspension: { basis: "a" } })} />);
    expect(text("surcharge-rate-line")).toBe("기본세율 — 한시 유예");
    expect(text("surcharge-rate-lthd")).toBe("일반 요건대로 적용합니다");
  });
});

describe("MS-28 카드 — 단기 보유 줄은 응답 문장 그대로", () => {
  const facts = { isUnregistered: false, isRateSurchargeApplied: true, shortTerm: { holdingMonths: 8, clause: "104-1-3" as const, thresholdMonths: 24 as const }, shortTermCaveats: [], compareCitation: MULTI_HOUSE.SURCHARGE_SHORT_TERM_COMPARE, simulationSupported: true };
  it("[CD-4] shortTermNote가 있으면 dt/dd 한 쌍 — 문장은 `shortTermRateNote`와 같은 문자열", () => {
    const note = shortTermRateNote(facts)!;
    render(<SurchargeRateImpactCard rateImpact={impact({ shortTermNote: note, shortTerm: facts.shortTerm })} />);
    expect(text("surcharge-rate-short-term")).toBe(note);
    expect(note).toContain("2년 미만");
  });
  it("[CD-5] 가산 없음 변형 — 기본세율 세액 중 큰 세액 · §104 ① 후단", () => {
    const note = shortTermRateNote({ ...facts, isRateSurchargeApplied: false })!;
    expect(note).toContain("기본세율 세액 중 큰 세액");
    expect(note).toContain("§104 ① 후단");
    expect(note).not.toContain("§104 ⑦ 후단");
  });
  it("[CD-6] shortTermNote가 null이면 줄 없음", () => {
    render(<SurchargeRateImpactCard rateImpact={impact()} />);
    expect(screen.queryByTestId("surcharge-rate-short-term")).toBeNull();
  });
});

describe("MS-28 카드 — 한시 유예 근거 줄의 목 표기는 양도일 연혁(D-10)", () => {
  const line = (transferDate: string | undefined, basis: "a" | "na" | "da" = "a", deadline?: string) => {
    render(<SurchargeRateImpactCard rateImpact={impact({ surchargeType: "multi_house_3plus", suspension: { basis, ...(deadline ? { deadline } : {}) } })} transferDate={transferDate} />);
    return text("surcharge-rate-suspension")!;
  };
  it("[CD-7] 목 신설일(2026-02-27) 당일 — 가목 표기", () => {
    expect(line("2026-02-27")).toBe("가목 — 2022.5.10.~2026.5.9. 양도 · 보유 2년 이상");
  });
  it("[CD-8] 신설일 전날 — 목 표기 없음", () => {
    expect(line("2026-02-26")).toBe("2022.5.10.~2026.5.9. 양도 · 보유 2년 이상");
  });
  it("[CD-9] 양도일을 모르면 종전대로 목을 붙인다(`transitionItemCitation`과 같은 규칙)", () => {
    expect(line(undefined)).toBe("가목 — 2022.5.10.~2026.5.9. 양도 · 보유 2년 이상");
  });
  it("[CD-10] 다목 — 신설 뒤는 종전 문구", () => {
    expect(line("2026-08-01", "da", "2026-08-03")).toBe("다목 — 2026-08-03까지 양도");
  });
});
