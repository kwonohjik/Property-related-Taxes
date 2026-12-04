/**
 * 공익법인 계산기 안내 문구의 `**…**`는 별표가 아니라 굵은 글씨로 보여야 한다.
 */
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PublicInterestStepList } from "@/components/calc/shared/PublicInterestStepList";
import { calcPublicInterestPenalty } from "@/lib/tax-engine/deductions/public-interest-penalty";

describe("PublicInterestStepList — 강조 표시", () => {
  it("한 문장의 여러 강조를 각각 strong으로 바꾸고 별표를 남기지 않는다", () => {
    const { container } = render(
      <PublicInterestStepList
        steps={[]}
        warnings={["§48②**5호**로 §78⑨ **가산세** 대상입니다."]}
      />,
    );
    expect(container.textContent).toContain("· §48②5호로 §78⑨ 가산세 대상입니다.");
    expect([...container.querySelectorAll("strong")].map((e) => e.textContent)).toEqual([
      "5호",
      "가산세",
    ]);
  });

  it("산식 자리에 온 사유 문장의 강조도 strong으로 바꾼다", () => {
    const { container } = render(
      <PublicInterestStepList
        steps={[{ label: "단서 적용", formula: "법 §16③**제1호** — 해당", amount: 0, legalBasis: "" }]}
        warnings={[]}
      />,
    );
    expect(container.textContent).toContain("법 §16③제1호 — 해당");
    expect(container.querySelector("strong")?.textContent).toBe("제1호");
  });

  it("가산세 엔진이 낸 실제 경고에 별표가 남지 않는다", () => {
    const result = calcPublicInterestPenalty({
      mandatoryDistribution: {
        fiscalYearStart: "2024-01-01",
        fiscalYearEnd: "2024-12-31",
        assetBase: 10_000_000_000,
        usedAmount: 40_000_000,
        exceedsTenPercentHolding: false,
        isClauseGaCorp: false,
      },
    });
    expect(result.warnings.join()).toContain("**");
    const { container } = render(
      <PublicInterestStepList steps={result.steps} warnings={result.warnings} />,
    );
    expect(container.textContent).not.toContain("**");
    expect(container.querySelectorAll("strong").length).toBeGreaterThan(0);
  });
});
