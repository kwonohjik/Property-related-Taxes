/**
 * 결과 카드(⑦) — 함께 양도 배율 분리 카드의 상속·증여 취득가액은 이 카드 몫이고, 자산 전체 값 × 면적 비율을 함께 보인다.
 * 계획서 docs/00-pm/split-pre-deemed-inherited-land-double-deduction.plan.md Q-4 (a).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { InheritedAcquisitionDetailCard } from "@/components/calc/results/transfer/InheritedAcquisitionDetailCard";

afterEach(cleanup);

const base = { method: "supplementary", legalBasis: "테스트", formula: "" };

describe("배율 분리 카드 — 의제 취득가액 몫 표시", () => {
  it("몫이면 「이 카드 몫」과 「자산 전체 × 면적 비율」을 보인다", () => {
    render(
      <InheritedAcquisitionDetailCard
        detail={{ ...base, acquisitionPrice: 100_000_000, areaSplit: { wholeAcquisitionPrice: 200_000_000, cardAreaM2: 300, totalAreaM2: 600, part: "excess" } } as never}
      />,
    );
    expect(screen.getByText(/의제 취득가액 \(이 카드 몫\)/)).toBeTruthy();
    const line = screen.getByTestId("inherited-acq-area-split");
    expect(line.textContent).toContain("배율 한도 초과 몫 = 자산 전체 200,000,000 ×");
    // 면적 비율은 분수로 그린다(분자 = 이 카드 면적 · 분모 = 필지 전체 면적)
    expect(line.textContent).toContain("이 카드 300㎡");
    expect(line.textContent).toContain("필지 전체 600㎡");
    expect(line.textContent).not.toMatch(/[÷/]/);
  });

  it("몫이 없으면(분리 안 된 카드) 종전 그대로", () => {
    render(<InheritedAcquisitionDetailCard detail={{ ...base, acquisitionPrice: 200_000_000 } as never} />);
    expect(screen.queryByTestId("inherited-acq-area-split")).toBeNull();
    expect(screen.queryByText(/이 카드 몫/)).toBeNull();
  });
});
