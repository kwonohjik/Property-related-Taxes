/**
 * §63③ 최대주주 할증 평가기준일별 입력 위젯 — 노출 조건 · 배제 사유 선택지 · 끄면 clear.
 *
 * 노출은 엔진 era 모듈 술어(isCompanySizeRelevant · premiumReasonScope · isOver50InputRequired)와 같다(⑧·⑫와 3중 일치).
 * 평가기준일 경계: 1996(차단 안내) · 1999(일률 10%) · 2002(규모 불요·50% 필수) · 2004(규모·50%) · 2010(일반기업 50% / 중소 제외) · 2020(현행).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { StockMaxShareholderPremiumToggle } from "@/components/calc/inheritance/shared/StockMaxShareholderPremiumToggle";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const mk = (p: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "era-w",
    category: "listed_stock",
    name: "테스트",
    isMaxShareholder: true,
    companySize: "large",
    ...p,
  }) as EstateItem;

function view(item: EstateItem, date: string | undefined, set = vi.fn()) {
  render(<StockMaxShareholderPremiumToggle item={item} set={set} taxKind="inheritance" valuationDate={date} />);
  return set;
}
const over50 = () => screen.queryByTestId("max-shareholder-over50-field");
const sizeCard = () => screen.queryByText("기업 규모 (§53④)");
const option = (text: RegExp) =>
  screen.getAllByRole("option").find((o) => text.test(o.textContent ?? "")) as HTMLOptionElement;

afterEach(() => cleanup());

describe("기업 규모 칸 — 2003.1.1. 전에는 숨김", () => {
  it.each([
    ["1999-06-01", false],
    ["2002-12-31", false],
    ["2003-01-01", true],
    ["2010-06-01", true],
    ["2020-01-01", true],
  ])("평가기준일 %s → 규모 칸 노출=%s", (d, shown) => {
    view(mk(), d);
    expect(!!sizeCard()).toBe(shown);
  });

  it("평가기준일 비움 = 현행(규모 칸 노출)", () => {
    view(mk(), undefined);
    expect(sizeCard()).toBeTruthy();
  });
});

describe("100분의 50 초과 칸 — 2000.1.1.~2019.12.31. 할증률이 갈릴 때만", () => {
  it.each([
    ["1999-12-31", "large", false], // 일률 10% — 구분 없음
    ["2000-01-01", "large", true],
    ["2002-06-01", "small", true], // 2002까지 중소도 같은 가산
    ["2004-06-01", "small", true], // 2003~2004 중소 10/15
    ["2005-01-01", "small", false], // 조특법 제외 — 할증 0
    ["2010-06-01", "large", true],
    ["2010-06-01", "medium", true], // 2023 전 중견은 일반기업과 같다
    ["2019-12-31", "large", true],
    ["2020-01-01", "large", false],
  ] as const)("평가기준일 %s · 규모 %s → 50% 칸 노출=%s", (d, size, shown) => {
    view(mk({ companySize: size }), d);
    expect(!!over50()).toBe(shown);
  });

  it("최대주주 아님이면 칸 자체가 없다(토글 OFF 상태)", () => {
    view(mk({ isMaxShareholder: undefined }), "2010-06-01");
    expect(over50()).toBeNull();
  });

  it("기본 선택 없음 — 두 옵션 모두 미선택, 선택 시 boolean 3-state로 저장", () => {
    const set = view(mk(), "2010-06-01");
    const over = screen.getByTestId("max-shareholder-over50-over") as HTMLInputElement;
    const within = screen.getByTestId("max-shareholder-over50-within") as HTMLInputElement;
    expect(over.checked).toBe(false);
    expect(within.checked).toBe(false);
    fireEvent.click(over);
    expect(set).toHaveBeenCalledWith({ isMaxShareholderOver50: true });
    fireEvent.click(within);
    expect(set).toHaveBeenCalledWith({ isMaxShareholderOver50: false });
  });

  it("저장된 값은 해당 옵션을 선택 상태로 보인다", () => {
    view(mk({ isMaxShareholderOver50: true }), "2010-06-01");
    expect((screen.getByTestId("max-shareholder-over50-over") as HTMLInputElement).checked).toBe(true);
  });
});

describe("배제 사유 선택지 — 당시 존재한 사유만", () => {
  it("1999.12.31. 이전: 「배제 사유 없음」만 선택 가능 + 일률 10% 안내", () => {
    view(mk(), "1999-06-01");
    expect(option(/배제 사유 없음/).disabled).toBe(false);
    expect(option(/1호/).disabled).toBe(true);
    expect(option(/9호/).disabled).toBe(true);
    expect(screen.getByTestId("premium-era-flat-10")).toBeTruthy();
  });

  it("2000~2002: 3년 계속 결손(1호)만 추가로 가능", () => {
    view(mk(), "2002-06-01");
    expect(option(/1호/).disabled).toBe(false);
    expect(option(/2호/).disabled).toBe(true);
    expect(option(/9호/).disabled).toBe(true);
  });

  it("2003 이후: 현행 목록 전부 선택 가능", () => {
    view(mk(), "2004-06-01");
    for (const o of screen.getAllByRole("option")) expect((o as HTMLOptionElement).disabled).toBe(false);
  });

  it("당시 없던 사유가 저장돼 있으면 rose 안내(⑧이 계산 전 차단)", () => {
    view(mk({ premiumExclusionReason: "all_sold_within_6m" }), "2002-06-01");
    expect(screen.getByTestId("premium-era-reason-unavailable")).toBeTruthy();
  });
});

describe("1997.1.1. 전 — 계산 범위 밖 안내", () => {
  it("1996-12-31 → 차단 안내", () => {
    view(mk(), "1996-12-31");
    expect(screen.getByTestId("premium-era-before-1997")).toBeTruthy();
  });
  it("1997-01-01 → 안내 없음", () => {
    view(mk(), "1997-01-01");
    expect(screen.queryByTestId("premium-era-before-1997")).toBeNull();
  });
});

describe("토글을 끌 때 새 필드 clear (onChange — useEffect 아님)", () => {
  it("OFF → isMaxShareholderOver50·companySize·배제 사유 모두 undefined 패치", () => {
    const set = view(mk({ isMaxShareholderOver50: true }), "2010-06-01");
    fireEvent.click(screen.getByRole("switch"));
    expect(set).toHaveBeenCalledTimes(1);
    expect(set.mock.calls[0][0]).toMatchObject({
      isMaxShareholder: undefined,
      isMaxShareholderOver50: undefined,
      companySize: undefined,
      premiumExclusionReason: undefined,
    });
    expect(Object.keys(set.mock.calls[0][0])).toContain("isMaxShareholderOver50");
  });
});
