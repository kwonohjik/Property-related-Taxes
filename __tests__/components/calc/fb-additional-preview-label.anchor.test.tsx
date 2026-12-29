/** 이름 없는 추가 가업의 미리보기 줄 — 연수를 두 번 쓰지 않고 「추가 가업 N」으로 부른다 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FbAdditionalBusinessesSection } from "@/components/calc/inheritance/family-business/FbAdditionalBusinessesSection";

afterEach(cleanup);

describe("추가 가업 순차공제 미리보기 — 가업 이름", () => {
  it("이름이 있으면 그 이름, 없으면 카드 번호를 쓴다", () => {
    render(
      <FbAdditionalBusinessesSection
        value={[
          { operatingYears: 12, businessValue: 1_000_000_000 },
          { operatingYears: 11, businessValue: 1_000_000_000, label: "둘째상사" },
        ]}
        onChange={() => {}}
        mainOperatingYears={20}
        mainValue={5_000_000_000}
        deathDate="2025-01-01"
        eligible
      />,
    );
    expect(screen.getByText("2순위 추가 가업 1 (영위 12년)")).toBeTruthy();
    expect(screen.getByText("3순위 둘째상사 (영위 11년)")).toBeTruthy();
  });
});
