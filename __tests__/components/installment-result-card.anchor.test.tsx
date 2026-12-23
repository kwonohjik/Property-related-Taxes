/**
 * InstallmentResultCard — 지급액은 지급일로 짝짓고(행 입력 순서 무관), 중과 배너는 완납일·등기일 기준 문구
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { InstallmentResultCard } from "@/components/calc/results/acquisition/InstallmentResultCard";

const schedule = [
  { paymentDate: "2020-08-01", deadline: "2020-09-30", label: "1회차" },
  { paymentDate: "2021-08-01", deadline: "2021-09-30", label: "2회차" },
  { paymentDate: "2022-08-01", deadline: "2022-09-30", label: "3회차" },
];

describe("InstallmentResultCard", () => {
  it("행을 역순으로 넣어도 지급액이 지급일과 맞는다", () => {
    const { container } = render(
      <InstallmentResultCard
        installmentFilingSchedule={schedule}
        acquisitionTax={1}
        installmentRows={[
          { paymentDate: "2022-08-01", amount: "150,000,000" },
          { paymentDate: "2021-08-01", amount: "160,000,000" },
          { paymentDate: "2020-08-01", amount: "200,000,000" },
        ]}
      />,
    );
    const rows = Array.from(container.querySelectorAll("tbody tr")).map((tr) => tr.textContent ?? "");
    expect(rows[0]).toContain("2020-08-01");
    expect(rows[0]).toContain("200,000,000");
    expect(rows[1]).toContain("160,000,000");
    expect(rows[2]).toContain("150,000,000");
  });

  it("중과 배너: 옛 「회차별 주택 수」 문구가 사라지고 완납일 기준 안내가 나온다", () => {
    render(<InstallmentResultCard installmentFilingSchedule={schedule} acquisitionTax={1} isSurcharged />);
    expect(screen.queryByText(/회차별로 다를 수 있습니다/)).toBeNull();
    expect(screen.getByText(/연부금 완납일/)).toBeTruthy();
  });
});
