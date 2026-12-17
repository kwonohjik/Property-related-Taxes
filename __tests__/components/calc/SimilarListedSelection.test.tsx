/**
 * @vitest-environment jsdom
 *
 * 유사상장법인 자동 선정 — 입력 방식 전환·후보 입력·결과 표 RTL (평가심의위원회 운영규정 §19·§20)
 * 교재 「유형별 유사상장법인 선정방법」 ⓐ(평가대상 자본이익률 0.06 → A·B·D·E)로 결과 표를 고정한다.
 */

import { useState } from "react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup, within } from "@testing-library/react";
import { EvaluationCommitteeToggle } from "@/components/calc/inheritance/unlisted-stock-v2/EvaluationCommitteeToggle";
import { EvaluationCommitteeResultCard } from "@/components/calc/inheritance/unlisted-stock-v2/EvaluationCommitteeResultCard";
import { hasSimilarListedData } from "@/components/calc/inheritance/unlisted-stock-v2/SimilarListedComparisonFields";
import type { EvaluationCommitteeInput } from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";
import { applyEvaluationCommittee } from "@/lib/tax-engine/property-valuation/evaluation-committee-section-54-6";
import {
  calcSimilarListedComparison,
  type SimilarListedComparisonInput,
} from "@/lib/tax-engine/property-valuation/similar-listed-comparison";
import {
  SIMILAR_LISTED_MAX_CANDIDATES,
  type SimilarListedCandidate,
  type SimilarListedSelectionInput,
} from "@/lib/tax-engine/property-valuation/similar-listed-selection";
import { checkedRadioValue, radioValues } from "../_helpers/radio-values";

afterEach(() => cleanup());

const ON: EvaluationCommitteeInput = { method: "clm", taxpayerPerShareValuation: 0 };

const DIRECT: SimilarListedComparisonInput = {
  targetPerShareOrdinaryIncome: 4_205,
  targetPerShareNetAsset: 28_832,
  companies: [{ name: "F", avgClosingPrice: 1_957, perShareOrdinaryIncome: 296, perShareNetAsset: 7_506 }],
};

function cand(name: string, roe: string, ps: [number, number, number], over: Partial<SimilarListedCandidate> = {}): SimilarListedCandidate {
  return {
    name,
    industryCode: "25911",
    roe,
    totalAssets: 1_000_000_000,
    sales: 2_000_000_000,
    perShareOrdinaryIncome: ps[1],
    perShareNetAsset: ps[2],
    avgClosingPrice: ps[0],
    generalCriteriaMet: true,
    excludedEntity: false,
    ...over,
  };
}

/** 유형 ⓐ — 평가대상 0.06 · 후보 C .11 B .10 A .08 D .05 E .03 F .02 (A·B·D·E 선정, 숫자는 교재 사례 F·I·J·K) */
function typeA(over: { c?: Partial<SimilarListedCandidate> } = {}): SimilarListedSelectionInput {
  return {
    target: { industryCode: "25911", totalAssets: 1_000_000_000, sales: 2_000_000_000, netIncome: 60_000_000, fiscalMonths: 12 },
    candidates: [
      cand("C", "0.11", [0, 100, 1_000], over.c),
      cand("B", "0.10", [725, 309, 2_881]),
      cand("A", "0.08", [1_957, 296, 7_506]),
      cand("D", "0.05", [6_244, 3_628, 23_057]),
      cand("E", "0.03", [650, 182, 987]),
      cand("F", "0.02", [0, 100, 1_000]),
    ],
  };
}

function autoInput(selection: SimilarListedSelectionInput): SimilarListedComparisonInput {
  return { targetPerShareOrdinaryIncome: 4_205, targetPerShareNetAsset: 28_832, companies: [], selection };
}

/** 제어 컴포넌트 하네스 — onChange 이력도 기록 */
function Harness({ initial, spy }: { initial: SimilarListedComparisonInput; spy?: (v: EvaluationCommitteeInput | undefined) => void }) {
  const [v, setV] = useState<EvaluationCommitteeInput | undefined>({ ...ON, similarListed: initial });
  return (
    <EvaluationCommitteeToggle
      value={v}
      onChange={(n) => {
        spy?.(n);
        setV(n);
      }}
    />
  );
}

const lastSimilar = (spy: ReturnType<typeof vi.fn>) =>
  (spy.mock.calls[spy.mock.calls.length - 1][0] as EvaluationCommitteeInput).similarListed!;

describe("입력 방식 전환", () => {
  it("기본은 직접 입력 — 라디오 값·직접 입력 표 testid 유지", () => {
    const { container } = render(<Harness initial={DIRECT} />);
    expect(radioValues(container, "similar-listed-input-mode")).toEqual(["direct", "auto"]);
    expect(checkedRadioValue(container, "similar-listed-input-mode")).toBe("direct");
    expect(screen.getByTestId("similar-listed-company-0")).toBeTruthy();
    expect(screen.queryByTestId("similar-listed-sel-form")).toBeNull();
  });

  it("직접 입력에 값이 있으면 자동 전환 전 확인 — 취소하면 유지, 확정하면 companies=[] + selection", () => {
    const spy = vi.fn();
    const { container } = render(<Harness initial={DIRECT} spy={spy} />);
    fireEvent.click(screen.getByTestId("similar-listed-sel-mode-auto"));
    expect(screen.getByTestId("similar-listed-sel-mode-discard-dialog")).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("similar-listed-sel-mode-discard-cancel"));
    expect(checkedRadioValue(container, "similar-listed-input-mode")).toBe("direct");

    fireEvent.click(screen.getByTestId("similar-listed-sel-mode-auto"));
    fireEvent.click(screen.getByTestId("similar-listed-sel-mode-discard-confirm"));
    const sl = lastSimilar(spy);
    expect(sl.companies).toEqual([]);
    expect(sl.selection?.candidates).toHaveLength(1);
    expect(sl.selection?.target.fiscalMonths).toBe(12);
    expect(sl.targetPerShareOrdinaryIncome).toBe(4_205); // 두 방식 공용 칸은 보존
    expect(checkedRadioValue(container, "similar-listed-input-mode")).toBe("auto");
  });

  it("직접 입력이 비어 있으면 확인 없이 바로 전환", () => {
    const spy = vi.fn();
    render(
      <Harness
        initial={{ targetPerShareOrdinaryIncome: 0, targetPerShareNetAsset: 0, companies: [{ name: "", avgClosingPrice: 0, perShareOrdinaryIncome: 0, perShareNetAsset: 0 }] }}
        spy={spy}
      />,
    );
    fireEvent.click(screen.getByTestId("similar-listed-sel-mode-auto"));
    expect(screen.queryByTestId("similar-listed-sel-mode-discard-dialog")).toBeNull();
    expect(lastSimilar(spy).selection).toBeDefined();
  });

  it("자동 → 직접도 같은 방식 — 평가대상 1주당 값은 보존", () => {
    const spy = vi.fn();
    const { container } = render(<Harness initial={autoInput(typeA())} spy={spy} />);
    expect(checkedRadioValue(container, "similar-listed-input-mode")).toBe("auto");
    fireEvent.click(screen.getByTestId("similar-listed-sel-mode-direct"));
    expect(screen.getByTestId("similar-listed-sel-mode-discard-dialog")).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("similar-listed-sel-mode-discard-confirm"));
    const sl = lastSimilar(spy);
    expect(sl.selection).toBeUndefined();
    expect(sl.companies).toHaveLength(1);
    expect(sl.targetPerShareNetAsset).toBe(28_832);
  });
});

describe("자동 선정 입력", () => {
  it("평가대상 1주당 두 칸은 자동 모드에도 있고, 후보 칸 aria-label은 후보마다 유일", () => {
    render(<Harness initial={autoInput(typeA())} />);
    expect(screen.getByLabelText("평가대상 1주당 경상이익")).toBeTruthy();
    expect(screen.getByLabelText("평가대상 1주당 순자산가액")).toBeTruthy();
    for (const label of ["법인명", "업종코드", "자본이익률", "자산총계", "매출액", "1주당 경상이익", "1주당 순자산가액", "2개월간 종가평균액"]) {
      expect(screen.getAllByLabelText(`후보 3 ${label}`)).toHaveLength(1);
    }
    expect((screen.getByLabelText("후보 3 자본이익률") as HTMLInputElement).value).toBe("0.08");
  });

  it("후보 추가·삭제 — 1개면 삭제 숨김, 30개면 추가 숨김", () => {
    render(<Harness initial={autoInput({ ...typeA(), candidates: [cand("X", "0.05", [1, 1, 1])] })} />);
    expect(screen.queryByTestId("similar-listed-sel-remove-0")).toBeNull();
    fireEvent.click(screen.getByTestId("similar-listed-sel-add"));
    expect(screen.getByTestId("similar-listed-sel-candidate-1")).toBeTruthy();
    expect(screen.getByTestId("similar-listed-sel-remove-1")).toBeTruthy();
    fireEvent.click(screen.getByTestId("similar-listed-sel-remove-1"));
    expect(screen.queryByTestId("similar-listed-sel-candidate-1")).toBeNull();
  });

  it("후보가 30개면 추가 버튼이 없다", () => {
    const many = Array.from({ length: SIMILAR_LISTED_MAX_CANDIDATES }, (_, i) => cand(`N${i}`, "0.05", [1, 1, 1]));
    render(<Harness initial={autoInput({ ...typeA(), candidates: many })} />);
    expect(screen.queryByTestId("similar-listed-sel-add")).toBeNull();
  });

  it("자본이익률은 문자열 그대로 — 점·음수 전이 상태 보존", () => {
    const spy = vi.fn();
    render(<Harness initial={autoInput({ ...typeA(), candidates: [cand("X", "", [1, 1, 1])] })} spy={spy} />);
    const input = screen.getByLabelText("후보 1 자본이익률") as HTMLInputElement;
    for (const typed of ["0", "0.", "0.0", "0.06", "0.064", "0.0645"]) {
      fireEvent.change(input, { target: { value: typed } });
      expect(input.value).toBe(typed);
    }
    expect(lastSimilar(spy).selection?.candidates[0].roe).toBe("0.0645");
    for (const typed of ["-", "-0", "-0.01"]) {
      fireEvent.change(input, { target: { value: typed } });
      expect(input.value).toBe(typed);
    }
    expect(lastSimilar(spy).selection?.candidates[0].roe).toBe("-0.01");
  });

  it("후보 토글은 기본 OFF — 켜면 값이 반영", () => {
    const spy = vi.fn();
    render(<Harness initial={autoInput({ ...typeA(), candidates: [cand("X", "0.05", [1, 1, 1], { generalCriteriaMet: false })] })} spy={spy} />);
    const general = within(screen.getByTestId("similar-listed-sel-general-0")).getByRole("switch");
    const excluded = within(screen.getByTestId("similar-listed-sel-excluded-0")).getByRole("switch");
    expect(general.getAttribute("aria-checked")).toBe("false");
    expect(excluded.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(general);
    expect(lastSimilar(spy).selection?.candidates[0].generalCriteriaMet).toBe(true);
  });

  it("업종코드 앞 2자리 95면 확인 필요 한 줄, 숫자 외 문자는 지워진다", () => {
    render(<Harness initial={autoInput(typeA())} />);
    const code = screen.getByTestId("similar-listed-sel-target-code") as HTMLInputElement;
    expect(screen.queryByText(/소비자용품 수리업\)는 소분류까지만/)).toBeNull();
    fireEvent.change(code, { target: { value: "95a12" } });
    expect(code.value).toBe("9512");
    expect(screen.getByText(/중분류 95\(소비자용품 수리업\)는 소분류까지만 적용합니다 — 해당 여부 확인 필요/)).toBeTruthy();
  });
});

describe("폐기 확인 판정", () => {
  it("selection만 입력돼 있어도 hasSimilarListedData=true, 비어 있으면 false", () => {
    expect(hasSimilarListedData(autoInput(typeA()))).toBe(true);
    expect(
      hasSimilarListedData({
        targetPerShareOrdinaryIncome: 0,
        targetPerShareNetAsset: 0,
        companies: [],
        selection: { target: { industryCode: "", totalAssets: 0, sales: 0, netIncome: 0, fiscalMonths: 12 }, candidates: [cand("", "", [0, 0, 0], { industryCode: "", totalAssets: 0, sales: 0, generalCriteriaMet: false })] },
      }),
    ).toBe(false);
  });

  it("계산기 토글 OFF — selection만 입력해도 폐기 확인 Dialog", () => {
    const onChange = vi.fn();
    render(<EvaluationCommitteeToggle value={{ ...ON, similarListed: autoInput({ ...typeA(), target: { industryCode: "25911", totalAssets: 0, sales: 0, netIncome: 0, fiscalMonths: 12 }, candidates: [cand("", "", [0, 0, 0], { industryCode: "", totalAssets: 0, sales: 0, generalCriteriaMet: false })] }) }} onChange={onChange} />);
    fireEvent.click(screen.getAllByRole("switch")[1]);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByTestId("similar-listed-discard-dialog")).toBeTruthy();
  });
});

/** 결과 카드 — 엔진 결과를 기존 테스트와 같은 방식으로 조립 */
function renderResult(selection: SimilarListedSelectionInput) {
  const input = autoInput(selection);
  const clm = calcSimilarListedComparison(input, { isRealEstateHeavy: false, netAssetValuePerShare: 28_832 });
  const result = applyEvaluationCommittee({ ...ON, taxpayerPerShareValuation: clm.comparisonValue }, 31_839);
  result.similarListed = { ...clm, premiumRate: 0 };
  render(<EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={result.taxpayerPerShareValuation} />);
  return clm;
}

const text = (id: string) => screen.getByTestId(id).textContent;

describe("결과 표 — 유형 ⓐ", () => {
  it("선정표(상위·하위 선정·탈락 사유)가 비교평가표 위에 렌더되고 교재 값 23,065", () => {
    const clm = renderResult(typeA());
    expect(clm.selection?.status).toBe("selected");
    expect(text("similar-listed-sel-level")).toContain("적용 업종 단계 세세분류 · 선정 4개");
    // 입력 순서 C B A D E F
    expect(["C", "B", "A", "D", "E", "F"].map((_, i) => text(`similar-listed-sel-result-${i}`))).toEqual([
      "상·하위 2위 밖", "상위 선정", "상위 선정", "하위 선정", "하위 선정", "상·하위 2위 밖",
    ]);
    expect(text("similar-listed-sel-rate-r-2")).toBe("0.080000");
    expect(text("similar-listed-sel-general-r-0")).toBe("○");
    expect(screen.getByTestId("similar-listed-sel-result").compareDocumentPosition(screen.getByTestId("similar-listed-result")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 선정된 법인은 자본이익률 내림차순 B A D E (비교평가표)
    expect([0, 1, 2, 3].map((i) => text(`similar-listed-ratio-${i}`))).toEqual(["12.17", "10.06", "1.20", "25.55"]);
    expect(text("similar-listed-sum")).toBe("52,609");
    expect(text("similar-listed-average")).toBe("13,152");
    expect(text("similar-listed-comparison-value")).toBe("23,065");
    expect(screen.queryByTestId("similar-listed-sel-blocked")).toBeNull();
  });

  it("탈락 사유 라벨 — 제외·일반기준·양수·규모 2종·업종", () => {
    const s = typeA();
    s.candidates = [
      cand("p", "0.07", [1, 1, 1], { excludedEntity: true }),
      cand("q", "0.07", [1, 1, 1], { generalCriteriaMet: false }),
      cand("r", "0.07", [1, 0, 1]),
      cand("s", "0.07", [1, 1, 1], { totalAssets: 5_000_000_001 }),
      cand("t", "0.07", [1, 1, 1], { sales: 10_000_000_001 }),
      cand("u", "0.07", [1, 1, 1], { industryCode: "99999" }),
      cand("v", "0.07", [725, 309, 2_881]),
    ];
    renderResult(s);
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => text(`similar-listed-sel-result-${i}`))).toEqual([
      "선정 제외 법인", "일반기준 미충족", "1주당 경상이익·순자산가액이 양수 아님",
      "자산총계 5배 초과", "매출액 5배 초과", "업종 불일치", "선정", // 자격 있는 후보가 1개뿐 — §20① 단서(상·하위 구분 없음)
    ]);
    expect(text("similar-listed-sel-excluded-r-0")).toBe("해당");
    expect(text("similar-listed-sel-industry-5")).toBe("불일치");
  });

  it("업종코드 95 — 확인 필요 한 줄이 결과에도 나온다", () => {
    const s = typeA();
    s.target.industryCode = "95111";
    s.candidates = s.candidates.map((c) => ({ ...c, industryCode: "95111" }));
    renderResult(s);
    expect(text("similar-listed-sel-note-95")).toContain("95는 소분류까지만");
  });
});

describe("결과 표 — 선정 불가(blocked)", () => {
  it.each([
    ["tie_at_boundary", () => typeA({ c: { roe: "0.10" } })],
    ["tie_equal_to_target", () => typeA({ c: { roe: "0.06" } })],
    ["no_candidate", () => ({ ...typeA(), candidates: typeA().candidates.map((c) => ({ ...c, generalCriteriaMet: false })) })],
    ["invalid_input", () => ({ ...typeA(), candidates: [] })],
  ] as const)("%s — 엔진 문구 그대로 role=alert, 비교평가표·범위·편차 미렌더", (reason, make) => {
    const clm = renderResult(make());
    const sel = clm.selection!;
    expect(sel.status).toBe("blocked");
    expect(sel.blockedReason).toBe(reason);
    const box = screen.getByTestId("similar-listed-sel-blocked");
    expect(box.getAttribute("role")).toBe("alert");
    expect(box.getAttribute("data-reason")).toBe(reason);
    expect(box.textContent).toBe(sel.blockedMessage);
    expect(screen.queryByTestId("similar-listed-result")).toBeNull();
    expect(screen.queryByTestId("evaluation-committee-result-deviation")).toBeNull();
    expect(screen.queryByTestId("evaluation-committee-result-warnings")).toBeNull();
    if (reason === "invalid_input") expect(screen.queryByTestId("similar-listed-sel-row-0")).toBeNull();
    else expect(screen.getByTestId("similar-listed-sel-row-0")).toBeTruthy();
  });

  it("직접 입력 결과에는 선정표가 없다", () => {
    const clm = calcSimilarListedComparison(DIRECT, { isRealEstateHeavy: false, netAssetValuePerShare: 28_832 });
    const result = applyEvaluationCommittee({ ...ON, taxpayerPerShareValuation: clm.comparisonValue }, 31_839);
    result.similarListed = { ...clm, premiumRate: 0 };
    render(<EvaluationCommitteeResultCard result={result} taxpayerPerShareValuation={result.taxpayerPerShareValuation} />);
    expect(screen.queryByTestId("similar-listed-sel-result")).toBeNull();
    expect(screen.getByTestId("similar-listed-result")).toBeTruthy();
  });
});
