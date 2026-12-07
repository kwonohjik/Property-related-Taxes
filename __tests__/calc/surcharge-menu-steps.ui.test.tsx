/**
 * anchor(⑤) — 판정 단계 화면의 `menu` prop(계획서 `multi-house-surcharge-judgment-menu.plan.md` §5.3 · P6a).
 *
 * - SM-1 ② 양도 대상: M1 양도 당시 기준시가 칸은 중과 메뉴에만 · 가액기준이면 필수 표시(⑧과 같은 술어)
 * - SM-2 ③ 보유 주택: 중과 메뉴는 양도 주택 자체 배제 섹션을 연다 · 1주택 메뉴(기본값)는 종전대로 닫는다
 * - SM-3 ③ 한시배제 창 안 안내는 중과 메뉴에만
 * - SM-4 ② 양도 조합원입주권의 종전 주택의 가격 칸(V-5)은 중과 메뉴 · 입주권 양도에만 · 입력이 폼 칸으로 간다
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { Step2 } from "@/app/calc/one-house-exemption/steps/Step2";
import { Step3 } from "@/app/calc/one-house-exemption/steps/Step3";
import {
  createInitialOneHouseJudgmentForm,
  type OneHouseJudgmentFormData,
} from "@/lib/stores/one-house-judgment-form.types";
import { makeHouse } from "./one-house-rulings/harness";

vi.mock("@/components/ui/address-search", () => ({ AddressSearch: () => null }));

afterEach(cleanup);

const ASAN = "4420010100";
const GANGNAM = "1168010100";

function form(regionCode: string, over: Partial<OneHouseJudgmentFormData> = {}): OneHouseJudgmentFormData {
  const f = createInitialOneHouseJudgmentForm();
  return {
    ...f,
    isOneHousehold: true,
    transferDate: "2021-06-01",
    assets: [{ ...f.assets[0], assetKind: "housing", acquisitionDate: "2015-01-01", regionCode }],
    ...over,
  } as OneHouseJudgmentFormData;
}
// 위젯 루트 — 입력칸 이동 앵커(`data-field`)는 금액 칸에만 있다(오류를 누르면 금액 칸에 커서 · `housing-std-price-jump-focus.test.tsx`)
const m1 = (c: HTMLElement) => c.querySelector('[data-testid="surcharge-selling-std-price-root"]');

describe("SM-1 — M1 양도 당시 기준시가 칸", () => {
  it("1주택 메뉴(기본값)에는 없다", () => {
    const { container } = render(<Step3 form={form(ASAN)} onChange={() => {}} />);
    expect(m1(container)).toBeNull();
  });
  it("중과 메뉴 · 가액기준 → 칸 + 필수 표시 + 3억 안내", () => {
    const { container } = render(<Step3 form={form(ASAN)} onChange={() => {}} menu="surcharge" />);
    expect(m1(container)).not.toBeNull();
    expect(m1(container)!.textContent).toMatch(/\*/);
    expect(m1(container)!.textContent).toMatch(/3억원 이하면 주택 수에 넣지 않습니다/);
    // ⑧ 오류 앵커는 위젯 안 금액 칸 하나다
    const anchors = container.querySelectorAll('[data-field="standardPriceAtTransfer"]');
    expect(anchors).toHaveLength(1);
    expect(m1(container)!.contains(anchors[0])).toBe(true);
    expect(anchors[0].querySelector("input")).not.toBeNull();
  });
  it("중과 메뉴 · 지역기준 → 칸은 있되 선택 입력", () => {
    const { container } = render(<Step3 form={form(GANGNAM)} onChange={() => {}} menu="surcharge" />);
    expect(m1(container)).not.toBeNull();
    expect(m1(container)!.textContent).not.toMatch(/\*/);
  });
  it("중과 메뉴 · 입주권 양도 → 칸 없음(§104⑦은 주택 양도)", () => {
    const f = form(ASAN);
    f.assets = [{ ...f.assets[0], assetKind: "right_to_move_in" }];
    const { container } = render(<Step3 form={f} onChange={() => {}} menu="surcharge" />);
    expect(m1(container)).toBeNull();
  });
});

describe("SM-2 — 양도 주택 자체 배제 섹션", () => {
  const twoHouses = () => form(GANGNAM, { houses: [makeHouse("h1", { acquisitionDate: "2010-01-01", regionCode: GANGNAM, officialPrice: "500000000" })] });
  it("1주택 메뉴는 닫고 중과 메뉴는 연다", () => {
    render(<Step2 form={twoHouses()} onChange={() => {}} />);
    const closed = screen.queryAllByText(/저당권 실행/).length;
    cleanup();
    render(<Step2 form={twoHouses()} onChange={() => {}} menu="surcharge" />);
    expect(closed).toBe(0);
    expect(screen.queryAllByText(/저당권 실행/).length).toBeGreaterThan(0);
  });
});

// MHS2612-N1 — 주택 1 + 분양권 1 세대도 양도 주택 자체 배제 섹션이 열린다(종전 닫힘). 권리 0이면 닫혀 있다.
describe("SM-2b — 1+권리 세대의 양도 주택 자체 배제 섹션 (MHS2612-N1)", () => {
  const withRights = (n: number) =>
    form(GANGNAM, {
      transferDate: "2026-07-01",
      houses: [],
      presaleRights: Array.from({ length: n }, (_, i) => ({
        id: `r${i + 1}`, type: "presale_right" as const, acquisitionDate: "2022-01-01", region: "capital" as const,
      })),
    });
  it("주택 1 + 분양권 1 → 저당권 실행·장기임대·감면임대 섹션이 뜬다", () => {
    render(<Step2 form={withRights(1)} onChange={() => {}} menu="surcharge" />);
    expect(screen.queryAllByText(/저당권 실행/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/양도 주택이 장기임대주택인 경우/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/양도 주택이 조특법 감면 임대주택인 경우/).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/§167의11①2호/).length).toBeGreaterThan(0);
  });
  it("주택 1 + 권리 0 → 닫힌다 (음성 짝)", () => {
    render(<Step2 form={withRights(0)} onChange={() => {}} menu="surcharge" />);
    expect(screen.queryAllByText(/저당권 실행/)).toHaveLength(0);
  });
});

describe("SM-3 — 한시배제 창 안 안내", () => {
  const inWindow = () =>
    form(GANGNAM, { transferDate: "2024-06-01", houses: [makeHouse("h1", { acquisitionDate: "2010-01-01", regionCode: GANGNAM, officialPrice: "500000000" })] });
  it("중과 메뉴에만 뜬다 · 창 밖이면 없다", () => {
    render(<Step2 form={inWindow()} onChange={() => {}} menu="surcharge" />);
    expect(screen.queryByTestId("surcharge-judgment-suspended-notice")).not.toBeNull();
    cleanup();
    render(<Step2 form={inWindow()} onChange={() => {}} />);
    expect(screen.queryByTestId("surcharge-judgment-suspended-notice")).toBeNull();
    cleanup();
    render(<Step2 form={form(GANGNAM)} onChange={() => {}} menu="surcharge" />);
    expect(screen.queryByTestId("surcharge-judgment-suspended-notice")).toBeNull();
  });
});

describe("SM-4 — 양도 조합원입주권의 종전 주택의 가격 칸(V-5)", () => {
  const rightSale = () => {
    const f = form(ASAN);
    f.assets = [{ ...f.assets[0], assetKind: "right_to_move_in" }];
    return f;
  };
  it("중과 메뉴 · 입주권 양도에만 있다", () => {
    render(<Step3 form={rightSale()} onChange={() => {}} />);
    expect(screen.queryByTestId("surcharge-selling-right-value")).toBeNull();
    cleanup();
    render(<Step3 form={form(ASAN)} onChange={() => {}} menu="surcharge" />);
    expect(screen.queryByTestId("surcharge-selling-right-value")).toBeNull();
    cleanup();
    render(<Step3 form={rightSale()} onChange={() => {}} menu="surcharge" />);
    expect(screen.getByTestId("surcharge-selling-right-value")).toBeTruthy();
  });
  it("입력은 `surchargeSellingRightValue`로 간다", () => {
    const onChange = vi.fn();
    render(<Step3 form={rightSale()} onChange={onChange} menu="surcharge" />);
    fireEvent.change(screen.getByTestId("surcharge-selling-right-value"), { target: { value: "250000000" } });
    expect(onChange).toHaveBeenCalledWith({ surchargeSellingRightValue: "250000000" });
  });
});

// MHS2612-MS-04 — 주택 1 + 조합원입주권 1(승계) 세대: 한시 유예 나·다목 입력 카드가 열린다(종전 `graceTitle=0`).
describe("SM-5 — 1+권리 세대의 중과 경과조치 조건 입력 (MHS2612-MS-04)", () => {
  const rights = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `r${i + 1}`,
      type: "redevelopment_right" as const,
      acquisitionDate: "2022-05-01",
      region: "capital" as const,
      memberOrigin: "successor" as const,
    }));
  const f = (n: number) => form(GANGNAM, { transferDate: "2026-07-01", houses: [], presaleRights: rights(n) });
  const title = () => screen.queryAllByText(/중과 경과조치 조건 입력/);

  it("주택 1 + 입주권 1 → 카드가 열리고 제목이 «한시 유예 나·다목»이다", () => {
    render(<Step2 form={f(1)} onChange={() => {}} menu="surcharge" />);
    expect(title().length).toBeGreaterThan(0);
    expect(title()[0].textContent).toContain("한시 유예 나·다목");
  });
  it("주택 1 + 권리 0 → 닫힌다 (음성 짝)", () => {
    render(<Step2 form={f(0)} onChange={() => {}} menu="surcharge" />);
    expect(title()).toHaveLength(0);
  });
});

// MHS2612-MS-61 — ①↔④ 정합성 안내: 중과 메뉴는 「1세대1주택 비과세 판정」이라고만 말하지 않는다(Q-P07-4 중립 문구). 1주택 메뉴 짝은 그대로.
describe("MHS2612-MS-61 ①↔④ 안내 문구 — 메뉴별", () => {
  const oneHouse = () => form(GANGNAM, { houses: [makeHouse("S", { acquisitionDate: "2010-01-01" })] });
  const flat = (c: HTMLElement) => (c.textContent ?? "").replace(/\s+/g, " ");
  it("중과 메뉴: 「이 판정 메뉴의 판정입니다」 · 「1세대1주택 비과세 판정입니다」 없음", () => {
    const { container } = render(<Step2 form={oneHouse()} onChange={() => {}} menu="surcharge" />);
    const t = flat(container);
    expect(t).toContain("세대 주택 수는 이 다른 보유 주택 목록 기준으로 산정됩니다");
    expect(t).toContain("이 판정 메뉴의 판정입니다");
    expect(t).not.toContain("1세대1주택 비과세 판정입니다");
  });
  it("1주택 메뉴(짝): 「1세대1주택 비과세 판정입니다」 · 중립 문구 없음", () => {
    const { container } = render(<Step2 form={oneHouse()} onChange={() => {}} />);
    const t = flat(container);
    expect(t).toContain("1세대1주택 비과세 판정입니다");
    expect(t).not.toContain("이 판정 메뉴의 판정입니다");
  });
});
