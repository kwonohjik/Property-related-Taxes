/**
 * @vitest-environment jsdom
 *
 * anchor — 기한·가산세 형제 리뷰(2026-12-08) 표시 3건
 *
 * A-3 취득세 신고기한(60일) 표시 — 지방세기본법 §24①(토요일·공휴일·근로자의 날이면 다음 날).
 *     엔진 값(달력상 기한)은 그대로 두고 결과 화면·D-day·PDF만 연장일을 보여 준다.
 * C-3 주식 예정신고 기한 표시 — 국세기본법 §5① 연장(`displayDueDate` 재사용).
 * C-2 평가심의위 신청·통지 기한 — 상위 화면이 넘긴 법정신고기한(상속 §67④ 비거주자 9개월 ·
 *     증여 §68① 단서)에서 센다. 종전에는 기준일에서 본문 기한만 파생했다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { determineAcquisitionTiming } from "@/lib/tax-engine/acquisition-timing";
import { displayLocalDueDate } from "@/lib/calc/filing-deadline";
import { extendedLocalFilingDeadline } from "@/lib/calc/filing-deadline";
import { calcPreliminaryDeadline } from "@/lib/calc/stock-filing-type";
import { displayDueDate } from "@/lib/calc/inheritance-gift-filing-deadline";
import { getInheritanceFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { resolveGiftFilingDueDates } from "@/lib/calc/inheritance-gift-filing-deadline";
import { EvaluationCommitteeResultCard } from "@/components/calc/inheritance/unlisted-stock-v2/EvaluationCommitteeResultCard";
import { applyEvaluationCommittee } from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";
import { EVALUATION_COMMITTEE_HOLIDAY_NOTE } from "@/lib/calc/evaluation-committee-deadline";

afterEach(() => cleanup());

const D = (s: string) => new Date(`${s}T00:00:00.000Z`);

describe("A-3 취득세 신고기한 표시 — 지방세기본법 §24①", () => {
  it("잔금 2024-03-02 → 60일 2024-05-01(근로자의 날) → 표시 5.2.", () => {
    const { filingDeadline } = determineAcquisitionTiming({ acquisitionCause: "purchase", balancePaymentDate: "2024-03-02" });
    expect(filingDeadline).toBe("2024-05-01"); // 엔진 값은 그대로
    expect(extendedLocalFilingDeadline(filingDeadline)).toBe("2024-05-02");
    expect(displayLocalDueDate(filingDeadline)).toBe(
      "2024-05-02 (2024-05-01이 토요일·공휴일·근로자의 날이라 다음 날, 지방세기본법 §24①)",
    );
  });

  it("짝 — 평일 기한은 그대로(잔금 2024-03-15 → 5.14.(화))", () => {
    const { filingDeadline } = determineAcquisitionTiming({ acquisitionCause: "purchase", balancePaymentDate: "2024-03-15" });
    expect(displayLocalDueDate(filingDeadline)).toBe("2024-05-14");
  });
});

describe("C-3 주식 예정신고 기한 표시 — 국세기본법 §5①", () => {
  it("상장 2025-03-15 양도 → 반기 말일+2개월 8.31.(일) → 표시 9.1.", () => {
    const pre = calcPreliminaryDeadline("2025-03-15", "kospi");
    expect(pre).toBe("2025-08-31");
    expect(displayDueDate(pre!)).toMatch(/^2025-09-01 \(2025-08-31이/);
  });
});

describe("C-2 평가심의위 기한 — 넘겨받은 법정신고기한에서 센다", () => {
  const result = applyEvaluationCommittee({ method: "dcf", taxpayerPerShareValuation: 9_500 }, 10_000);
  const today = D("2025-01-01");
  const shown = () => screen.getByTestId("evaluation-committee-deadline-card").textContent ?? "";

  it("상속 비거주자 2025-01-15 사망 → 신고기한 10.31. → 신청 6.30.까지 (거주자 파생이면 3.31.)", () => {
    const filing = getInheritanceFilingDueDates("2025-01-15", { decedentType: "non_resident", foreignAddressHeir: undefined }).filing;
    expect(filing).toBe("2025-10-31");
    render(
      <EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={9_500} baseDate={D("2025-01-15")} taxKind="inheritance" filingDeadline={filing} today={today} />,
    );
    expect(shown()).toContain("2025-06-30");
    expect(shown()).toContain("2025-09-30"); // 통지 −1개월
  });

  it("짝 — filingDeadline 없으면 종전처럼 기준일에서 본문 기한 파생(거주자 7.31. → 3.31.)", () => {
    render(
      <EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={9_500} baseDate={D("2025-01-15")} taxKind="inheritance" today={today} />,
    );
    expect(shown()).toContain("2025-03-31");
  });

  it("증여 §68① 단서 — 이관된 신고기한 2025-06-30 → 신청 4.21.(−70일) · 통지 6.10.(−20일)", () => {
    const filing = resolveGiftFilingDueDates("2024-07-01", "2025-06-30")?.filing;
    expect(filing).toBe("2025-06-30");
    render(
      <EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={9_500} baseDate={D("2024-07-01")} taxKind="gift" filingDeadline={filing} today={today} />,
    );
    expect(shown()).toContain("2025-04-21");
    expect(shown()).toContain("2025-06-10");
  });

  // 「4개월 전」을 연장 전/후 어느 기한에서 세는지 해석례 없음(2026-12-08 조사) → 가장 이른 날 + 안내 문구.
  it("휴일 신고기한 2020-09-30(추석 연휴 → 10.5.) — 연장 전에서 세어 신청 5.30.(연장 후면 6.5.) + 안내 문구", () => {
    render(
      <EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={9_500} baseDate={D("2020-03-15")} taxKind="inheritance" filingDeadline="2020-09-30" today={D("2020-01-01")} />,
    );
    expect(shown()).toContain("2020-05-30");
    expect(shown()).not.toContain("2020-06-05");
    expect(screen.getByTestId("evaluation-committee-deadline-holiday-note").textContent).toBe(EVALUATION_COMMITTEE_HOLIDAY_NOTE);
  });

  it("짝 — 증여 같은 신고기한 → 신청 7.22.(연장 후면 7.27.)", () => {
    render(
      <EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={9_500} baseDate={D("2020-06-15")} taxKind="gift" filingDeadline="2020-09-30" today={D("2020-01-01")} />,
    );
    expect(shown()).toContain("2020-07-22");
    expect(shown()).not.toContain("2020-07-27");
  });
});
