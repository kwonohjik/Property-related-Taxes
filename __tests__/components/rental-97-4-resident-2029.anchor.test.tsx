/**
 * @vitest-environment jsdom
 *
 * D-3 — 조특법 §97의4①은 2029.1.1.부터 거주자만 대상이다(법률 제22152호 부칙 §1 3호). 안내만 하고 거주 여부 칸은 만들지 않는다(세액 불변).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { Rental973InputForm } from "@/components/calc/transfer/rental/Rental973InputForm";
import { Rental974InputForm } from "@/components/calc/transfer/rental/Rental974InputForm";
import { Rental975InputForm } from "@/components/calc/transfer/rental/Rental975InputForm";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { amendment2027Notices, type Amendment2027Facts } from "@/lib/tax-engine/data/amendment-2027-notice";

afterEach(cleanup);

const common = { onChange: () => {}, acquisitionDate: "2016-03-10", assetContractDate: "" };
const form974 = (transferDate: string) =>
  render(<Rental974InputForm value={{ type: "rental_97_4" } as never} onChange={() => {}} transferDate={transferDate} />);

describe("§97의4 폼", () => {
  it.each([
    ["2028-12-31", false],
    ["2029-01-01", true],
  ])("%s → 안내 %s", (d, shown) => {
    form974(d);
    const note = screen.queryByTestId("rental-resident-only-notice-974");
    expect(note !== null).toBe(shown);
    if (note) expect(note.textContent).toContain("거주자");
  });
});

describe("§97의3 · §97의5 폼의 §97의4 권유", () => {
  it.each([
    ["2028-12-31", true],
    ["2029-01-01", false],
  ])("%s → 권유 %s", (d, recommends) => {
    for (const [article, ui] of [
      ["973", <Rental973InputForm key="a" value={getReductionDefault("rental_97_3") as never} transferDate={d} {...common} />],
      ["975", <Rental975InputForm key="b" value={getReductionDefault("rental_97_5") as never} transferDate={d} {...common} />],
    ] as const) {
      render(ui);
      const text = screen.getByTestId(`rental-resident-only-notice-${article}`).textContent!;
      expect(text).toContain("적용 대상은 거주자");
      expect(text.includes("§97의4")).toBe(recommends);
      cleanup();
    }
  });
});

describe("결과 고지 rental_resident_only", () => {
  const notice = (d: string, relief: Amendment2027Facts["longTermRentalRelief"]) =>
    amendment2027Notices({
      transferDate: new Date(d), assetClass: "housing", isFullyExempt: false, isOneHouse: false, isMultiHouseSurchargeApplied: false,
      isNonBusinessLand: false, isUnregistered: false, longTermRentalRelief: relief,
    }).find((n) => n.id === "rental_resident_only");

  it("§97의4를 고른 2029-01-01 이후 양도에만 싣는다", () => {
    expect(notice("2028-12-31", "97_4")).toBeUndefined();
    expect(notice("2029-01-01", "97_3")).toBeUndefined();
    const n = notice("2029-01-01", "97_4")!;
    expect(n.tag).toBe("확인 필요");
    expect(n.text).toContain("거주자로 보고 계산");
  });
});
