/**
 * §41의3 상장이익 입력 칸 안내 3건 — 계산 변경 없음.
 *  · B 저가취득 가산: 집행기준 41의3-31의3-5 ② — 시행령 문언(「취득가액」)에 없어 「확인 필요」를 붙인다.
 *  · 상장연도 순손익 추정: 상증칙 §10의4③ (집행기준 같은 쪽 ③다목의 근거 조문).
 *  · 결손 시 순자산가액 증가분: 상증령 §31의3⑤ 후단 — 직접 입력 칸과 자동계산 순손익 칸 양쪽.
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

  it("LH-2 월수 산식 자동계산: 순손익 합계 칸에 상장연도 추정(칙 §10의4③)·순자산 증가분 안내", () => {
    const { container } = render(
      <ListingGainFields form={{ ...INITIAL_DEEMED, lgCorpGrowthMode: "auto" }} set={() => {}} />,
    );
    const t = container.textContent ?? "";
    expect(t).toContain(
      "직전 사업연도 1주당 순손익액을 그 사업연도 월수로 나눈 금액에 상장일이 속한 사업연도 개시일부터 상장일 전일까지 월수를 곱한 금액으로 할 수 있음(상증칙 §10의4③)",
    );
    expect(t).toContain("「1주당 기업가치 직접 입력」에 1주당 순자산가액 증가분 입력(상증령 §31의3⑤ 후단)");
  });

  it("LH-3 직접 입력: 결손 시 1주당 순자산가액 증가분 안내(령 §31의3⑤ 후단)", () => {
    const { container } = render(
      <ListingGainFields form={{ ...INITIAL_DEEMED, lgCorpGrowthMode: "direct" }} set={() => {}} />,
    );
    expect(container.textContent).toContain(
      "결손금 등으로 1주당 순손익액으로 계산하는 것이 불합리하면 1주당 순자산가액의 증가분으로 계산할 수 있음(상증령 §31의3⑤ 후단)",
    );
  });
});
