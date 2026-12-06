/**
 * @vitest-environment jsdom
 *
 * 유사상장법인 주가 비교평가액 계산기 — 입력 폼·결과 표 RTL
 * 교재 「(4) 유사상장법인 주가 비교평가액의 계산사례」 숫자로 결과 표 고정.
 */

import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { EvaluationCommitteeToggle } from "@/components/calc/inheritance/unlisted-stock-v2/EvaluationCommitteeToggle";
import { EvaluationCommitteeResultCard } from "@/components/calc/inheritance/unlisted-stock-v2/EvaluationCommitteeResultCard";
import type { EvaluationCommitteeInput } from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";
import { applyEvaluationCommittee } from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";
import {
  calcSimilarListedComparison,
  type SimilarListedComparisonInput,
} from "@/lib/tax-engine/property-valuation/similar-listed-comparison";

afterEach(() => cleanup());

const TEXTBOOK: SimilarListedComparisonInput = {
  targetPerShareOrdinaryIncome: 4_205,
  targetPerShareNetAsset: 28_832,
  companies: [
    { name: "F", avgClosingPrice: 1_957, perShareOrdinaryIncome: 296, perShareNetAsset: 7_506 },
    { name: "I", avgClosingPrice: 725, perShareOrdinaryIncome: 309, perShareNetAsset: 2_881 },
    { name: "J", avgClosingPrice: 6_244, perShareOrdinaryIncome: 3_628, perShareNetAsset: 23_057 },
    { name: "K", avgClosingPrice: 650, perShareOrdinaryIncome: 182, perShareNetAsset: 987 },
  ],
};

const ON: EvaluationCommitteeInput = { method: "clm", taxpayerPerShareValuation: 0 };

describe("계산기 입력 폼", () => {
  it("유사상장사례비교법일 때만 계산기 토글이 보인다", () => {
    const { rerender } = render(<EvaluationCommitteeToggle value={ON} onChange={vi.fn()} />);
    expect(screen.getByText("유사상장법인 주가 비교평가액 계산")).toBeTruthy();
    rerender(<EvaluationCommitteeToggle value={{ ...ON, method: "dcf" }} onChange={vi.fn()} />);
    expect(screen.queryByText("유사상장법인 주가 비교평가액 계산")).toBeNull();
  });

  it("계산기 ON → 신청 평가액 칸 대신 «비교평가액으로 적용» 안내", () => {
    render(<EvaluationCommitteeToggle value={{ ...ON, similarListed: TEXTBOOK }} onChange={vi.fn()} />);
    expect(screen.getByTestId("evaluation-committee-clm-applied-note")).toBeTruthy();
    expect(screen.queryByText("신청 평가액 (1주당)")).toBeNull();
    expect(screen.getAllByTestId(/^similar-listed-company-\d$/)).toHaveLength(4);
    expect(screen.queryByTestId("similar-listed-add")).toBeNull(); // 4개면 추가 버튼 없음
  });

  it("유사상장법인은 법인당 한 줄 표 — 행마다 법인명·금액 3칸", () => {
    render(<EvaluationCommitteeToggle value={{ ...ON, similarListed: TEXTBOOK }} onChange={vi.fn()} />);
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent);
    expect(headers).toEqual(
      expect.arrayContaining(["유사상장법인", "2개월간 종가평균액", "1주당 경상이익", "1주당 순자산가액"]),
    );
    const row = screen.getByTestId("similar-listed-company-2");
    expect(row.tagName).toBe("TR");
    for (const label of ["법인명", "2개월간 종가평균액", "1주당 경상이익", "1주당 순자산가액"]) {
      expect(within(row).getByLabelText(`유사상장법인 3 ${label}`)).toBeTruthy();
    }
    expect((within(row).getByLabelText("유사상장법인 3 2개월간 종가평균액") as HTMLInputElement).value).toBe("6,244");
  });

  it("계산기 ON 기본값 주입 → 빈 유사상장법인 1행", () => {
    const onChange = vi.fn();
    render(<EvaluationCommitteeToggle value={ON} onChange={onChange} />);
    fireEvent.click(screen.getAllByRole("switch")[1]);
    const arg = onChange.mock.calls[0][0] as EvaluationCommitteeInput;
    expect(arg.similarListed?.companies).toHaveLength(1);
    expect(arg.similarListed?.targetPerShareOrdinaryIncome).toBe(0);
  });

  it("계산기 입력이 있으면 OFF 전에 폐기 확인 Dialog", () => {
    const onChange = vi.fn();
    render(<EvaluationCommitteeToggle value={{ ...ON, similarListed: TEXTBOOK }} onChange={onChange} />);
    fireEvent.click(screen.getAllByRole("switch")[1]);
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("similar-listed-discard-confirm"));
    expect(onChange).toHaveBeenCalledWith({ ...ON, similarListed: undefined });
  });

  it("평가심의위 토글 OFF — 계산기 입력만 있어도 폐기 확인 Dialog", () => {
    const onChange = vi.fn();
    render(<EvaluationCommitteeToggle value={{ ...ON, similarListed: TEXTBOOK }} onChange={onChange} />);
    fireEvent.click(screen.getAllByRole("switch")[0]);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId("evaluation-committee-discard-dialog")).toBeTruthy();
  });
});

describe("결과 표 — 교재 숫자", () => {
  it("비율·법인별 비교평가액·합계·평균·최소 평가액·비교평가액·할증평가액", () => {
    const clm = calcSimilarListedComparison(TEXTBOOK, { isRealEstateHeavy: false, netAssetValuePerShare: 28_832 });
    const result = applyEvaluationCommittee({ ...ON, taxpayerPerShareValuation: clm.comparisonValue }, 31_839);
    result.similarListed = { ...clm, premiumRate: 0.2, premiumPerShare: Math.floor(clm.comparisonValue * 1.2) };
    render(<EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={result.taxpayerPerShareValuation} />);

    expect([0, 1, 2, 3].map((i) => screen.getByTestId(`similar-listed-ratio-${i}`).textContent)).toEqual([
      "10.06", "12.17", "1.20", "25.55",
    ]);
    expect([0, 1, 2, 3].map((i) => screen.getByTestId(`similar-listed-value-${i}`).textContent)).toEqual([
      "19,687", "8,823", "7,492", "16,607",
    ]);
    expect(screen.getByTestId("similar-listed-sum").textContent).toBe("52,609");
    expect(screen.getByTestId("similar-listed-average").textContent).toBe("13,152");
    expect(screen.getByTestId("similar-listed-minimum").textContent).toBe("23,065");
    // 머리글은 입력 칸과 같은 「1주당 순자산가액」, 최소 평가액 기준은 보충적 평가의 순자산가치임을 밝힌다
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toContain("1주당 순자산가액");
    expect(screen.getByText(/최소 평가액 \(보충적 평가의 1주당 순자산가치 28,832원/)).toBeTruthy();
    expect(screen.getByTestId("similar-listed-comparison-value").textContent).toBe("23,065");
    expect(screen.getByTestId("similar-listed-premium").textContent).toBe("27,678");
    expect(screen.getByText(/최소 평가액 적용/)).toBeTruthy();
    expect(result.isWithinRange).toBe(true); // 23,065 ∈ [22,288 · 41,390]
  });

  it.each([
    [false, "경상이익 비율에 3을, 순자산가액 비율에 2를 곱해 더한 뒤 5로 나눈 값.", false],
    [true, "경상이익 비율에 2를, 순자산가액 비율에 3을 곱해 더한 뒤 5로 나눈 값 — 부동산과다보유법인", true],
  ])("비교평가비율 설명 — 부동산과다보유=%s: 가중치 조사와 비율 정의", (heavy, phrase, hasHeavyNote) => {
    const clm = calcSimilarListedComparison(TEXTBOOK, { isRealEstateHeavy: heavy, netAssetValuePerShare: 28_832 });
    const result = applyEvaluationCommittee({ ...ON, taxpayerPerShareValuation: clm.comparisonValue }, 31_839);
    result.similarListed = { ...clm, premiumRate: 0 };
    render(<EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={result.taxpayerPerShareValuation} />);
    const note = screen.getByText(/^비교평가비율 =/).textContent ?? "";
    expect(note).toContain(phrase);
    expect(note.includes("부동산과다보유법인")).toBe(hasHeavyNote);
    expect(note).toContain(
      "경상이익 비율은 평가대상 법인의 1주당 경상이익을 유사상장법인의 1주당 경상이익으로 나눈 값이고, 순자산가액 비율은 1주당 순자산가액끼리 같은 방식으로 나눈 값입니다.",
    );
    expect(note).not.toContain("× 2)을");
  });
});
