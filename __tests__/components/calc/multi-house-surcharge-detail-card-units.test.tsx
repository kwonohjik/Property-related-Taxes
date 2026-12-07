/**
 * MHS2612-MS-67 — 계산기 다주택 중과 카드의 주택 수 단위.
 * 보유 수·중과 산정 수는 조합원입주권·분양권을 포함한 수라 「채」를 붙이지 않는다.
 * 하위 질문(O-14 — 헤더 배지·2주택 전용 배제 사유 라벨의 세대별 선택)은 넓히지 않았다 —
 * 1+1 세대의 현재 배지·라벨을 아래 [U-3]이 고정한다(남은 한계).
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";
import { MultiHouseSurchargeDetailCard } from "@/components/calc/MultiHouseSurchargeDetailCard";

afterEach(() => cleanup());

const base = {
  effectiveHouseCount: 2,
  rawHouseCount: 2,
  excludedHouses: [],
  exclusionReasons: [],
  isRegulatedAtTransfer: true,
  warnings: [],
};

describe("MHS2612-MS-67 계산기 카드 주택 수 단위", () => {
  it("[U-1] 1+1 세대 — 첫 칸 「…N개」, 둘째 칸 단위 없는 N, 「채」 없음", () => {
    const { container } = render(<MultiHouseSurchargeDetailCard detail={base} />);
    const first = screen.getByText("보유 주택·조합원입주권·분양권").parentElement!;
    expect(first.textContent).toContain("2개");
    const second = screen.getByText("중과 산정 주택 수(조합원입주권·분양권 포함)").parentElement!;
    expect(second.textContent).toBe("중과 산정 주택 수(조합원입주권·분양권 포함)2");
    expect(container.textContent).not.toMatch(/\d채/);
  });

  it("[U-2] 원시 3 · 산정 2 — 두 칸 값이 따로 그려지고 「채」는 없다", () => {
    const { container } = render(<MultiHouseSurchargeDetailCard detail={{ ...base, rawHouseCount: 3 }} />);
    expect(screen.getByText("보유 주택·조합원입주권·분양권").parentElement!.textContent).toContain("3개");
    expect(screen.getByText("중과 산정 주택 수(조합원입주권·분양권 포함)").parentElement!.textContent).toBe(
      "중과 산정 주택 수(조합원입주권·분양권 포함)2",
    );
    expect(container.textContent).not.toMatch(/\d채/);
  });

  it("[U-3] 남은 한계 고정 — 1+1(산정 2)은 헤더 배지 「2주택」·부득이 배제 라벨 「2주택 …」 그대로", () => {
    render(
      <MultiHouseSurchargeDetailCard
        detail={{ ...base, exclusionReasons: [{ type: "unavoidable_reason_two_house", detail: "부득이" } as never] }}
      />,
    );
    expect(screen.getByText("2주택")).toBeTruthy();
    expect(screen.getByText("2주택 부득이한 사유 (취학·근무·질병)")).toBeTruthy();
  });
});
