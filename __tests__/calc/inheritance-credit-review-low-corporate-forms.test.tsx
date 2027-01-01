/**
 * 상속세 세액공제 리뷰(2026-12) low N-63 — 결과 「사전증여재산 명세」의 산출세액·과세표준 출처·부과제척기간 만료 표시.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InheritanceFilingFormTable } from "@/components/calc/results/InheritanceFilingFormTable";
import type { Heir, PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

const HEIRS = [
  { id: "a", relation: "child", name: "장남" },
  { id: "corp", relation: "corporate", name: "(주)갑" },
] as Heir[];
const gift = (over: Partial<PriorGift> = {}): PriorGift => ({
  giftDate: "2021-03-01",
  isHeir: true,
  beneficiaryType: "heir",
  doneeId: "a",
  doneeRelation: "lineal_descendant",
  giftAmount: 200_000_000,
  giftTaxPaid: 35_000_000,
  ...over,
});

/** 한 행의 [산출세액, 기납부, 비고] */
function cells(g: PriorGift): [string, string, string] {
  const { unmount } = render(
    <InheritanceFilingFormTable priorGifts={[g]} heirs={HEIRS} priorGiftAggregated={g.giftAmount} deathDate="2026-06-01" />,
  );
  const tds = [...screen.getByText(g.giftDate).closest("tr")!.querySelectorAll("td")].map((td) => td.textContent ?? "");
  unmount();
  return [tds[5], tds[6], tds[7]];
}

const BARRED = "부과제척기간 만료 · 증여세액공제 제외(상증법 §28① 단서)";

describe("증여세 산출세액 칸", () => {
  it("직접 입력 행 — 그 회차 산출세액", () => {
    expect(cells(gift())[0]).toContain("35,000,000");
  });
  it("이력 행 — 앞 회차 합산 ⑦(40,000,000)이 아니라 그 회차 산출세액", () => {
    const [computed, paid] = cells(gift({ computedTax: 40_000_000, sourceCalculationId: "r1", giftTaxBase: 200_000_000 }));
    expect(computed).toContain("35,000,000");
    expect(paid).toContain("35,000,000");
  });
  it("이력 행 가액을 고쳐 세액이 0이면 옛 ⑦이 남지 않는다", () => {
    expect(cells(gift({ computedTax: 40_000_000, giftAmount: 50_000_000, giftTaxPaid: 0 }))[0]).toBe("—");
  });
  it("영리법인 행은 법인 산출세액, 특례 행은 입력한 특례 증여세액", () => {
    const [corp, corpPaid, note] = cells(
      gift({ beneficiaryType: "corporate", isHeir: false, doneeId: "corp", corporateGiftComputedTax: 30_000_000, giftTaxPaid: 0, giftDate: "2023-03-01" }),
    );
    expect(corp).toContain("30,000,000");
    expect(corpPaid).toContain("비과세");
    expect(note).toContain("§13①2호 · §28 공제");
    expect(cells(gift({ specialTreatmentType: "startup" }))[0]).toContain("35,000,000");
  });
});

describe("과세표준 출처 표지", () => {
  it.each([
    ["자동 도출", gift(), "자동 도출(§53)"],
    ["직접 입력", gift({ giftTaxBase: 150_000_000, priorGiftTaxBaseInputMode: "manual" }), "직접 입력 과세표준"],
    ["이력", gift({ giftTaxBase: 200_000_000, sourceCalculationId: "r1" }), "이력에서 가져온 과세표준"],
    ["이력 — 직접 입력 라디오만 누르고 값은 그대로", gift({ giftTaxBase: 200_000_000, sourceCalculationId: "r1", priorGiftTaxBaseInputMode: "manual" }), "이력에서 가져온 과세표준"],
    ["이력 링크가 풀린 행·옛 저장분", gift({ giftTaxBase: 200_000_000 }), "저장된 과세표준"],
  ])("%s", (_, g, label) => {
    const note = cells(g)[2];
    expect(note).toContain(label);
    for (const other of ["자동 도출(§53)", "직접 입력 과세표준", "이력에서 가져온 과세표준", "저장된 과세표준"])
      if (other !== label) expect(note).not.toContain(other);
  });
});

describe("부과제척기간 만료 행", () => {
  it("일반·특례 행 — 공제 제외 표시, 세액 칸은 그대로", () => {
    const [computed, paid, note] = cells(gift({ giftTaxTimeBarred: true }));
    expect(computed).toContain("35,000,000");
    expect(paid).toContain("35,000,000");
    expect(note).toContain(BARRED);
    expect(cells(gift({ giftTaxTimeBarred: true, specialTreatmentType: "startup" }))[2]).toContain(BARRED);
  });
  it("영리법인 행 — 「§28 공제」를 함께 적지 않는다", () => {
    const note = cells(
      gift({ beneficiaryType: "corporate", isHeir: false, doneeId: "corp", corporateGiftComputedTax: 30_000_000, giftTaxPaid: 0, giftDate: "2023-03-01", giftTaxTimeBarred: true }),
    )[2];
    expect(note).toContain("§13①2호");
    expect(note).toContain(BARRED);
    expect(note).not.toContain("· §28 공제");
  });
  it("만료가 아닌 행·합산 기간 도과 행에는 표시하지 않는다", () => {
    expect(cells(gift())[2]).not.toContain("부과제척기간");
    expect(cells(gift({ giftDate: "2010-03-01", giftTaxTimeBarred: true }))[2]).not.toContain("부과제척기간");
  });
});
