import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PublicInterestStepList } from "@/components/calc/shared/PublicInterestStepList";

describe("PublicInterestStepList — 안내 문구의 **강조** 표시", () => {
  it("별표를 화면에 남기지 않고 굵은 글씨로 바꾼다", () => {
    const { container } = render(
      <PublicInterestStepList
        steps={[]}
        warnings={["3년 기산점은 **매각한 날이 아니라** 사업연도의 **종료일**입니다."]}
      />,
    );

    expect(container.textContent).toContain(
      "3년 기산점은 매각한 날이 아니라 사업연도의 종료일입니다.",
    );
    expect(container.textContent).not.toContain("**");
    expect([...container.querySelectorAll("strong")].map((el) => el.textContent)).toEqual([
      "매각한 날이 아니라",
      "종료일",
    ]);
  });

  it("산출 근거 산식 칸에 실린 사유 문구도 같이 바꾼다", () => {
    const { container } = render(
      <PublicInterestStepList
        steps={[{ label: "단서 적용", formula: "법 §16③**제1호**", amount: 0, legalBasis: "" }]}
        warnings={[]}
      />,
    );

    expect(container.textContent).toContain("법 §16③제1호");
    expect(container.querySelector("strong")?.textContent).toBe("제1호");
  });
});
