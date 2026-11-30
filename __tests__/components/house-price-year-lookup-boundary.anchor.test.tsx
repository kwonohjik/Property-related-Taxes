/**
 * 「다른 보유 주택」 공시가격 조회(`HousePriceYearLookup`) — 기본 연도 = 양도일 현재 공시된 연도 anchor.
 * 사용자 결정 2026-11-30.
 *
 * 이 칸(`house.officialPrice`)은 ④ `buildOtherHousesPayload`를 거쳐 소득세법 시행령 §167의3①1호(「기준시가의 합계액이
 * 해당 주택 또는 그 밖의 주택의 **양도 당시** 3억원을 초과하지 않는 주택」) 주택 수 산정에 쓰인다. 같은 영 §164③
 * 「새로운 기준시가가 고시되기 전에 취득 또는 양도하는 경우에는 **직전의 기준시가**에 의한다」(KoreanLaw MCP 현행 본문
 * 확인 2026-11-30) — 양도일에 아직 공시되지 않은 당해분은 양도 당시 기준시가가 아니다.
 *
 * - 기본 연도 = `recommendHousingPriceYear(양도일)`(결정 3 — 4/30 당일 = 당해). 종전 R13은 양도일 **달력 연도**였다.
 * - 자동 모드에서 앞 연도를 조회했으면 당해분을 한 번 더 조회해 **실제** 공시일 ≤ 양도일일 때만 당해분으로 채운다
 *   (결정 4 주택 위젯과 같은 판정 `currentYearNoticeDate`). 추정 공시일이면 바꾸지 않는다.
 * - 수동(연도를 직접 고름 · 저장된 `officialPriceYear`가 있는 옛 이력)은 고른 연도 그대로.
 * - 조회 중 양도일이 바뀌면 늦은 응답은 채우지 않는다.
 * - (리뷰 보정) 2006-01-01~04-29 양도는 선택지 하한 2006. 채운 값이 양도일 현재 미공시면 경고만(값은 그대로) —
 *   이번 조회 값은 실제 공시일로, 저장된 옛 이력·추정 공시일은 연도만 비교(확인 필요).
 * - 자동/수동 구분·늦은 응답 차단은 모달 한 세션 안에서만 작동한다(모달을 다시 열면 저장 연도 = 수동).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import type { ReactNode } from "react";
import { createContext, useContext, useState } from "react";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";

// base-ui Select는 jsdom에서 항목 선택이 번거롭다 — 항목을 버튼으로 펼친 대역(표시·선택 계약만 같다).
vi.mock("@/components/ui/select", () => {
  const Ctx = createContext<{ onValueChange?: (v: string) => void }>({});
  const Select = ({ onValueChange, children }: { onValueChange?: (v: string) => void; children: ReactNode }) => (
    <Ctx.Provider value={{ onValueChange }}>{children}</Ctx.Provider>
  );
  const SelectTrigger = ({ children }: { children?: ReactNode }) => <div data-testid="year-trigger">{children}</div>;
  const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>;
  const SelectItem = ({ value, children }: { value: string; children: ReactNode }) => {
    const { onValueChange } = useContext(Ctx);
    return (
      <button type="button" data-select-item={value} onClick={() => onValueChange?.(value)}>
        {children}
      </button>
    );
  };
  return {
    Select, SelectTrigger, SelectContent: Pass, SelectItem, SelectValue: Pass, SelectGroup: Pass,
    SelectLabel: Pass, SelectSeparator: () => null, SelectScrollUpButton: () => null, SelectScrollDownButton: () => null,
  };
});

import { HousePriceYearLookup, resolveLookupYear } from "@/components/calc/transfer/HousePriceYearLookup";
import { recommendHousingPriceYear } from "@/lib/utils/land-price-year";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { price: number; year: string; announcedDate: string; announcedDateEstimated?: boolean };

/** 2020년분 2.9억 · 2021년분 3.1억(지방 3억 경계를 넘는다) — 공시일은 NED 실측처럼 대시 형식 */
const rows = (notice2021: string, estimated = false): Record<string, Row> => ({
  "2019": { price: 280_000_000, year: "2019", announcedDate: "2019-04-30" },
  "2020": { price: 290_000_000, year: "2020", announcedDate: "2020-04-29" },
  "2021": { price: 310_000_000, year: "2021", announcedDate: notice2021, ...(estimated ? { announcedDateEstimated: true } : {}) },
});

/** 요청 연도별 응답 · 요청 연도를 순서대로 남긴다 */
function stubFetch(r: Record<string, Row>) {
  const years: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const year = new URL(url, "http://x").searchParams.get("year") ?? "";
    years.push(year);
    const hit = r[year];
    if (!hit) return { ok: false, json: async () => ({ error: { message: "없음" } }) };
    return { ok: true, json: async () => ({ priceType: "apart_housing_price", ...hit }) };
  }));
  return years;
}

const HOUSE = { id: "h1", addressPnu: "1111010100100010000", officialPrice: "" } as unknown as HouseEntry;

function renderWidget(transferDate: string, house: Partial<HouseEntry> = {}) {
  const onUpdate = vi.fn();
  function Harness({ td }: { td: string }) {
    const [h, setH] = useState<HouseEntry>({ ...HOUSE, ...house } as HouseEntry);
    return (
      <HousePriceYearLookup
        house={h}
        transferDate={td}
        onUpdate={(p) => { onUpdate(p); setH((prev) => ({ ...prev, ...p })); }}
      />
    );
  }
  const v = render(<Harness td={transferDate} />);
  return {
    onUpdate,
    rerender: (td: string) => v.rerender(<Harness td={td} />),
    click: () => fireEvent.click(screen.getByRole("button", { name: "조회" })),
    pick: (y: string) => fireEvent.click(document.querySelector(`[data-select-item="${y}"]`)!),
    shownYear: () => (screen.getByTestId("year-trigger").textContent ?? "").match(/(\d{4})년/)?.[1] ?? "",
  };
}

/* ══ 기본 연도 경계 ═══════════════════════════════════════════════════════ */

describe("기본 연도 = 양도일 현재 공시된 연도(결정 3 — 4/30 당일 = 당해)", () => {
  it("🔴 1/1~4/29 양도는 전년도", () => {
    expect(resolveLookupYear("2021-01-01")).toBe("2020");
    expect(resolveLookupYear("2021-03-15")).toBe("2020");
    expect(resolveLookupYear("2021-04-29")).toBe("2020");
  });
  it("4/30 당일·이후는 당해 연도", () => {
    expect(resolveLookupYear("2021-04-30")).toBe("2021");
    expect(resolveLookupYear("2021-05-01")).toBe("2021");
    expect(resolveLookupYear("2021-12-31")).toBe("2021");
  });
  it("🔴 2007-01-01~2026-11-30 매일 `recommendHousingPriceYear`와 같다", () => {
    const mismatches: string[] = [];
    for (let t = Date.UTC(2007, 0, 1); t <= Date.UTC(2026, 10, 30); t += 86_400_000) {
      const d = new Date(t).toISOString().slice(0, 10);
      if (resolveLookupYear(d) !== String(recommendHousingPriceYear(d))) mismatches.push(d);
    }
    expect(mismatches.slice(0, 5)).toEqual([]);
  });
  it("양도일 없음·공시 개시 전·미래는 종전처럼 오늘 연도(R13 형제 단언)", () => {
    const THIS_YEAR = String(new Date().getFullYear());
    expect(resolveLookupYear(undefined)).toBe(THIS_YEAR);
    expect(resolveLookupYear("")).toBe(THIS_YEAR);
    expect(resolveLookupYear("2003-01-01")).toBe(THIS_YEAR);
    expect(resolveLookupYear("2999-01-01")).toBe(THIS_YEAR);
  });
  it("🔴 2006-01-01~04-29 양도는 2006(선택지 하한 — 오늘 연도로 떨어지지 않는다 · 리뷰 보정)", () => {
    const THIS_YEAR = String(new Date().getFullYear());
    expect(resolveLookupYear("2006-01-01")).toBe("2006");
    expect(resolveLookupYear("2006-03-01")).toBe("2006");
    expect(resolveLookupYear("2006-04-29")).toBe("2006");
    expect(resolveLookupYear("2006-04-30")).toBe("2006");
    expect(resolveLookupYear("2005-12-31")).toBe(THIS_YEAR);
  });
});

/* ══ 조회 — 자동 모드 당해분 재조회 ════════════════════════════════════════ */

describe("자동 모드 조회", () => {
  it("🔴 1~4월 양도 — 처음 조회는 전년도분", async () => {
    const years = stubFetch(rows("2021-04-29"));
    const w = renderWidget("2021-03-15");
    expect(w.shownYear()).toBe("2020");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years[0]).toBe("2020");
  });

  it("🔴 당해분 실제 공시일(4/29) > 양도일(3/15) → 전년도분 2.9억 그대로", async () => {
    const years = stubFetch(rows("2021-04-29"));
    const w = renderWidget("2021-03-15");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2020", "2021"]);
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPrice: "290000000", officialPriceYear: "2020" }));
  });

  it("🔴 당해분 실제 공시일(4/30) > 양도일(4/29) → 전년도분(법정기한 당일 공시도 양도일 뒤)", async () => {
    const years = stubFetch(rows("2021-04-30"));
    const w = renderWidget("2021-04-29");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2020", "2021"]);
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPrice: "290000000", officialPriceYear: "2020" }));
  });

  it("🔴 당해분 실제 공시일(4/28) ≤ 양도일(4/29) → 당해분 3.1억으로 채우고 연도 칸도 2021", async () => {
    const years = stubFetch(rows("2021-04-28"));
    const w = renderWidget("2021-04-29");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2020", "2021"]);
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPrice: "310000000", officialPriceYear: "2021" }));
    await waitFor(() => expect(w.shownYear()).toBe("2021"));
  });

  it("🔴 공시일 당일 양도(4/29 = 4/29) → 당해분(당일 = 당해)", async () => {
    const years = stubFetch(rows("2021-04-29"));
    const w = renderWidget("2021-04-29");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2020", "2021"]);
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPrice: "310000000", officialPriceYear: "2021" }));
  });

  it("🔴 당해분 공시일이 추정값(개별주택 pblntfDe 없음)이면 바꾸지 않는다", async () => {
    const years = stubFetch(rows("20210428", true));
    const w = renderWidget("2021-04-29");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2020", "2021"]);
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPrice: "290000000", officialPriceYear: "2020" }));
  });

  it("4/30 이후 양도는 당해분 한 번만 조회", async () => {
    const years = stubFetch(rows("2021-04-29"));
    const w = renderWidget("2021-05-10");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2021"]);
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPrice: "310000000", officialPriceYear: "2021" }));
  });
});

/* ══ 수동 — 고른 연도 그대로 ════════════════════════════════════════════════ */

describe("수동(직접 고른 연도 · 옛 이력의 저장 연도)", () => {
  it("연도를 직접 고르면 그 연도만 조회", async () => {
    const years = stubFetch(rows("2021-04-28"));
    const w = renderWidget("2021-04-29");
    w.pick("2019");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2019"]);
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPrice: "280000000", officialPriceYear: "2019" }));
  });

  it("저장된 officialPriceYear(옛 이력 — 종전 기본값 2021)가 있으면 그 연도 그대로 · 재조회 없음", async () => {
    const years = stubFetch(rows("2021-04-29"));
    const w = renderWidget("2021-03-15", { officialPrice: "310000000", officialPriceYear: "2021", addressLookupFilled: true });
    expect(w.shownYear()).toBe("2021");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2021"]);
  });

  it("저장된 officialPriceYear가 자동 연도와 같아도 재조회하지 않는다(수동 취급)", async () => {
    const years = stubFetch(rows("2021-03-01"));
    const w = renderWidget("2021-03-15", { officialPrice: "290000000", officialPriceYear: "2020", addressLookupFilled: true });
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(years).toEqual(["2020"]);
  });
});

/* ══ 늦은 응답 ═══════════════════════════════════════════════════════════ */

describe("조회 중 양도일이 바뀌면 늦은 응답은 채우지 않는다", () => {
  it("🔴 응답 전에 양도일 변경 → onUpdate 없음 · 다시 조회 안내", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      await gate;
      const year = new URL(url, "http://x").searchParams.get("year") ?? "";
      const hit = rows("2021-04-29")[year];
      return { ok: true, json: async () => ({ priceType: "apart_housing_price", ...hit }) };
    }));
    const w = renderWidget("2021-05-10");
    w.click();
    w.rerender("2021-03-15");
    await act(async () => { release(); await gate; });
    await waitFor(() => expect(screen.getByText(/다시 조회하세요/)).toBeTruthy());
    expect(w.onUpdate).not.toHaveBeenCalled();
  });
});

/* ══ 양도일 현재 미공시 경고(값은 바꾸지 않음 · 형제 `HousingStdPriceLookupField` noticeAfterReference) ══ */

describe("채운 공시가격이 양도일 현재 공시되지 않았으면 경고만", () => {
  const warn = () => screen.queryByTestId("house-price-notice-after-transfer");

  it("🔴 수동 2021 · 실제 공시일(4/29) > 양도일(3/15) → 공시일 경고 · 값은 그대로 3.1억", async () => {
    stubFetch(rows("2021-04-29"));
    const w = renderWidget("2021-03-15");
    w.pick("2021");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPrice: "310000000", officialPriceYear: "2021" }));
    await waitFor(() => expect(warn()?.textContent).toContain("2021.4.29."));
    expect(warn()?.textContent).toContain("2021.3.15.");
  });

  it("수동 2021 · 실제 공시일(4/28) ≤ 양도일(4/29) → 경고 없음", async () => {
    stubFetch(rows("2021-04-28"));
    const w = renderWidget("2021-04-29");
    w.pick("2021");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(warn()).toBeNull();
  });

  it("🔴 수동 2021 · 추정 공시일 → 연도만 비교(2021 > 양도일 현재 기본 2020) 확인 필요 경고", async () => {
    stubFetch(rows("20210428", true));
    const w = renderWidget("2021-03-15");
    w.pick("2021");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    await waitFor(() => expect(warn()?.textContent).toContain("확인 필요"));
  });

  it("🔴 옛 이력 저장 연도 2021(양도 2021-03-15) → 조회 전에도 연도 비교 경고 · 다시 조회하면 실제 공시일 경고", async () => {
    stubFetch(rows("2021-04-29"));
    const w = renderWidget("2021-03-15", { officialPrice: "310000000", officialPriceYear: "2021", addressLookupFilled: true });
    expect(warn()?.textContent).toContain("확인 필요");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    await waitFor(() => expect(warn()?.textContent).toContain("2021.4.29."));
  });

  it("옛 이력 저장 연도 2021 · 다시 조회해 실제 공시일(4/28) ≤ 양도일(4/29)이면 경고가 사라진다", async () => {
    stubFetch(rows("2021-04-28"));
    const w = renderWidget("2021-04-29", { officialPrice: "310000000", officialPriceYear: "2021", addressLookupFilled: true });
    expect(warn()).not.toBeNull();
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    await waitFor(() => expect(warn()).toBeNull());
  });

  it("저장 연도 2020(양도 2021-03-15 기본과 같음) → 경고 없음", () => {
    renderWidget("2021-03-15", { officialPrice: "290000000", officialPriceYear: "2020", addressLookupFilled: true });
    expect(warn()).toBeNull();
  });

  it("자동 모드 당해분 재조회(공시일 4/28 ≤ 양도일 4/29)로 채운 값 → 경고 없음", async () => {
    stubFetch(rows("2021-04-28"));
    const w = renderWidget("2021-04-29");
    w.click();
    await waitFor(() => expect(w.onUpdate).toHaveBeenCalled());
    expect(w.onUpdate).toHaveBeenLastCalledWith(expect.objectContaining({ officialPriceYear: "2021" }));
    expect(warn()).toBeNull();
  });

  it("값을 직접 고쳐 조회값이 아니면(addressLookupFilled false) 저장 연도가 늦어도 경고 없음", () => {
    renderWidget("2021-03-15", { officialPrice: "300000000", officialPriceYear: "2021", addressLookupFilled: false });
    expect(warn()).toBeNull();
  });
});
