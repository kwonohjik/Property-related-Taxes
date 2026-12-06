/**
 * §41의3 상장이익 입력 칸 안내 — 집행기준 41의3-31의3-5 ②(B 저가취득 가산)·③다목(직전 사업연도 안분).
 * 계산 변경 없음. B 가산은 시행령 문언(「취득가액」)에 없어 「확인 필요」를 붙인다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { ListingGainFields } from "@/components/calc/deemed-gift/other-forms";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/deemed-form-state";

afterEach(cleanup);

describe("ListingGainFields — 집행기준 41의3-31의3-5 안내", () => {
  it("LH-1 B 칸: 저가취득 과세분 가산 + 확인 필요", () => {
    const { container } = render(<ListingGainFields form={{ ...INITIAL_DEEMED }} set={() => {}} />);
    expect(container.textContent).toContain(
      "저가로 취득해 취득 때 증여세가 과세됐으면 그 증여재산가액을 더한 금액(집행기준 41의3-31의3-5 — 확인 필요)",
    );
  });

  it("LH-2 월수 산식 자동계산: 순손익 합계 칸에 직전 사업연도 안분 안내", () => {
    const { container } = render(
      <ListingGainFields form={{ ...INITIAL_DEEMED, lgCorpGrowthMode: "auto" }} set={() => {}} />,
    );
    expect(container.textContent).toContain(
      "직전 사업연도 1주당 순손익액을 월수 비율로 안분(집행기준 41의3-31의3-5 다목)",
    );
  });
});
