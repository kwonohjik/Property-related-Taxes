/**
 * 「다른 보유 주택」 모달 소재지 주소 검색(호 선택)이 채우는 공시가격 = 양도일 현재 공시된 연도 anchor.
 * 사용자 결정 2026-11-30 (나) — `AddressSearch`에 양도일 기준 연도를 넘긴다.
 *
 * 이 칸(`house.officialPrice`)은 위젯 `HousePriceYearLookup`과 같은 칸이다 — 소득세법 시행령 §167의3①1호
 * (「…양도 당시 3억원을 초과하지 않는 주택」) 주택 수 산정 · 같은 영 §164③ 「새로운 기준시가가 고시되기 전에 …
 * 양도하는 경우에는 직전의 기준시가에 의한다」. 종전 주소 경로는 오늘 연도부터 거슬러 찾은 최신 연도 값을 넣었다
 * (`address-search.tsx` loadUnits — 양도일과 무관) · 연도도 기록하지 않아 위젯 배지에 옛 연도가 남았다.
 *
 * - 기본 연도 = `resolveLookupYear(양도일)`(위젯과 같은 함수 — 결정 3 4/30 당일 = 당해 · 2006 하한).
 * - 당해분 **실제** 공시일 ≤ 양도일이 확인되면 당해분(`currentYearNoticeDate`·`isNoticeAfterReference`). 추정이면 그대로.
 * - 채운 연도를 `officialPriceYear`에 남기고, 위젯 연도 칸·배지·경고가 그 값을 따른다.
 * - 양도일이 없으면 공시가격을 채우지 않는다(칸을 비운다 — ⑧ `transfer-tax-validate-step1.ts`가 빈 값을 막는다).
 * - 새 prop을 주지 않는 호출부(22곳)는 종전 그대로.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import type { ReactNode } from "react";
import { createContext, useContext, useState } from "react";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";

// base-ui Select는 jsdom에서 항목 선택이 번거롭다 — 항목을 버튼으로 펼친 대역(표시·선택 계약만 같다).
vi.mock("@/components/ui/select", () => {
  const Ctx = createContext<{ value?: string; onValueChange?: (v: string) => void }>({});
  const Select = ({ value, onValueChange, children }: { value?: string; onValueChange?: (v: string) => void; children: ReactNode }) => (
    <Ctx.Provider value={{ value, onValueChange }}>{children}</Ctx.Provider>
  );
  const SelectTrigger = ({ children }: { children?: ReactNode }) => {
    const { value } = useContext(Ctx);
    return <div data-select-trigger={value ?? ""}>{children}</div>;
  };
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

import { AddressSearch, type AddressValue } from "@/components/ui/address-search";
import { HouseEntryEditor } from "@/components/calc/transfer/HouseEntryEditor";
import { buildHouseAddressPatch } from "@/lib/calc/house-region";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const RESULT = {
  pnu: "4717033029107450000",
  title: "명리독점길 223",
  road: "명리독점길 223",
  jibun: "경상북도 안동시 서후면 명리 745",
  building: "명리아파트",
  zipcode: "",
  lng: "128.1",
  lat: "36.5",
};

/** 세대 목록(동·호 없는 조회) — 종전 경로는 이 최신 연도 값을 넣었다 */
const LIST_UNIT = { dong: "", ho: "101", floor: "1", exclusiveArea: 84.9, price: 350_000_000, year: "2026", announcedDate: "2026-04-29" };

type Row = { price: number; year: string; announcedDate: string; announcedDateEstimated?: boolean };
/** 2020년분 2.9억 · 2021년분 3.1억(지방 3억 경계) — `house-price-year-lookup-boundary.anchor`와 같은 시료 */
const rows = (notice2021: string, estimated = false, notice2020 = "2020-04-29"): Record<string, Row> => ({
  "2019": { price: 280_000_000, year: "2019", announcedDate: "2019-04-30" },
  "2020": { price: 290_000_000, year: "2020", announcedDate: notice2020 },
  "2021": { price: 310_000_000, year: "2021", announcedDate: notice2021, ...(estimated ? { announcedDateEstimated: true } : {}) },
});

/** 주소 검색·세대 목록·세대 단위 연도별 조회를 나눠 답한다. 세대 단위 조회의 요청 연도를 순서대로 남긴다. */
function stubFetch(r: Record<string, Row>, gate?: Promise<void>, result: typeof RESULT = RESULT, unitThrows = false) {
  const unitYears: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (String(url).includes("/api/address/search")) return { ok: true, json: async () => ({ results: [result] }) };
    const sp = new URL(url, "http://x").searchParams;
    if (!sp.get("ho")) return { ok: true, json: async () => ({ units: [LIST_UNIT] }) };
    const year = sp.get("year") ?? "";
    unitYears.push(year);
    if (gate) await gate;
    if (unitThrows) throw new Error("network");
    const hit = r[year];
    if (!hit) return { ok: false, json: async () => ({ error: { code: "PRICE_NOT_FOUND", message: "없음" } }) };
    return { ok: true, json: async () => ({ priceType: "apart_housing_price", exclusiveArea: 84.9, ...hit }) };
  }));
  return unitYears;
}

async function pickAddressAndHo() {
  fireEvent.change(screen.getByPlaceholderText("도로명 또는 지번 주소 입력"), { target: { value: "명리독점길 223" } });
  fireEvent.click(screen.getByRole("button", { name: "주소 검색" }));
  fireEvent.click(await screen.findByRole("button", { name: /명리독점길 223/ }));
  const ho = await waitFor(() => {
    const el = document.querySelector('[data-select-item="101"]');
    if (!el) throw new Error("호 선택지 없음");
    return el;
  });
  fireEvent.click(ho);
}

const HOUSE: HouseEntry = {
  id: "h1",
  region: "capital",
  acquisitionDate: "2015-01-01",
  officialPrice: "",
  isInherited: false,
  isLongTermRental: false,
  isApartment: true,
  isOfficetel: false,
  isUnsoldHousing: false,
} as HouseEntry;

/** 모달을 store처럼 돌린다 — `h`는 지금까지 받은 patch를 차례로 합친 행 */
function renderEditor(transferDate: string | undefined, init: Partial<HouseEntry> = {}) {
  const start = { ...HOUSE, ...init } as HouseEntry;
  const onUpdate = vi.fn<(p: Partial<HouseEntry>) => void>();
  function Harness({ td }: { td: string | undefined }) {
    const [h, setH] = useState<HouseEntry>(start);
    return <HouseEntryEditor house={h} transferDate={td} onUpdate={(p) => { onUpdate(p); setH((prev) => ({ ...prev, ...p })); }} />;
  }
  const v = render(<Harness td={transferDate} />);
  return {
    get h(): HouseEntry {
      return onUpdate.mock.calls.reduce<HouseEntry>((acc, [p]) => ({ ...acc, ...p }), start);
    },
    rerender: (td: string) => v.rerender(<Harness td={td} />),
  };
}

/** 위젯 연도 칸 — 네 자리 값을 가진 Select(호 Select와 구분) */
const shownYear = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-select-trigger]"))
    .map((e) => e.dataset.selectTrigger ?? "")
    .find((v) => /^\d{4}$/.test(v)) ?? "";
const priceBadge = () => screen.queryByText(/^조회값 \d{4}년$/)?.textContent ?? null;
const warn = () => screen.queryByTestId("house-price-notice-after-transfer");

/* ══ 기존 호출부 — 새 prop을 주지 않으면 종전 그대로 ══════════════════════════ */

describe("새 prop 없음 — 종전 동작(목록의 최신 연도 값 · 세대 단위 추가 조회 없음)", () => {
  it("호 선택 발화가 종전 객체와 같다(연도 키 없음)", async () => {
    const unitYears = stubFetch(rows("2021-04-29"));
    const onChange = vi.fn();
    function Harness() {
      const [value, setValue] = useState<AddressValue>({ road: "", jibun: "", building: "", detail: "", lng: "", lat: "" });
      return <AddressSearch value={value} onChange={(v) => { onChange(v); setValue(v); }} />;
    }
    render(<Harness />);
    await pickAddressAndHo();
    expect(onChange).toHaveBeenLastCalledWith({
      road: RESULT.road, jibun: RESULT.jibun, building: RESULT.building, detail: "101",
      lng: RESULT.lng, lat: RESULT.lat, pnu: RESULT.pnu,
      dong: undefined, ho: "101", exclusiveArea: 84.9, standardPrice: 350_000_000,
    });
    expect(Object.keys(onChange.mock.lastCall![0])).not.toContain("standardPriceYear");
    await act(async () => {});
    expect(unitYears).toEqual([]);
  });
});

/* ══ 다른 보유 주택 모달 — 양도일 기준 ════════════════════════════════════ */

describe("다른 보유 주택 모달 주소 경로 — 양도일 현재 공시된 연도", () => {
  it("🔴 1~4월 양도(3/15) · 당해분 공시일(4/29) > 양도일 → 전년도분 2.9억 · 연도 2020 기록 · 위젯도 2020", async () => {
    const unitYears = stubFetch(rows("2021-04-29"));
    const ref = renderEditor("2021-03-15");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("290000000"));
    expect(ref.h.officialPriceYear).toBe("2020");
    expect(ref.h.exclusiveArea).toBe("84.9");
    expect(unitYears).toEqual(["2020", "2021"]);
    expect(priceBadge()).toBe("조회값 2020년");
    expect(shownYear()).toBe("2020");
    expect(warn()).toBeNull();
  });

  it("🔴 당해분 실제 공시일(4/28) ≤ 양도일(4/29) → 당해분 3.1억 · 연도 2021 · 위젯 연도 칸도 2021 · 경고 없음", async () => {
    stubFetch(rows("2021-04-28"));
    const ref = renderEditor("2021-04-29");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("310000000"));
    expect(ref.h.officialPriceYear).toBe("2021");
    expect(priceBadge()).toBe("조회값 2021년");
    expect(shownYear()).toBe("2021");
    expect(warn()).toBeNull();
  });

  it("🔴 공시일 당일 양도(4/29 = 4/29) → 당해분(당일 = 당해)", async () => {
    stubFetch(rows("2021-04-29"));
    const ref = renderEditor("2021-04-29");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("310000000"));
    expect(ref.h.officialPriceYear).toBe("2021");
  });

  it("🔴 당해분 공시일이 추정값이면 바꾸지 않는다 → 2.9억 · 2020", async () => {
    stubFetch(rows("20210428", true));
    const ref = renderEditor("2021-04-29");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("290000000"));
    expect(ref.h.officialPriceYear).toBe("2020");
  });

  it("🔴 4/30 이후 양도 → 당해분 한 번만 조회", async () => {
    const unitYears = stubFetch(rows("2021-04-29"));
    const ref = renderEditor("2021-05-10");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("310000000"));
    expect(ref.h.officialPriceYear).toBe("2021");
    expect(unitYears).toEqual(["2021"]);
  });

  it("🔴 기본 연도분의 실제 공시일이 양도일보다 늦으면 위젯이 공시일 경고(값은 그대로 — 위젯 조회와 같은 처리)", async () => {
    stubFetch(rows("2021-04-29", false, "2020-05-01"));
    const ref = renderEditor("2020-04-30");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("290000000"));
    expect(ref.h.officialPriceYear).toBe("2020");
    await waitFor(() => expect(warn()?.textContent).toContain("2020.5.1."));
  });

  it("🔴 옛 연도 배지가 남지 않는다 — 위젯으로 2019년분을 채운 행(수동)도 주소 경로가 채우면 2020 · 위젯 연도 칸 2020", async () => {
    stubFetch(rows("2021-04-29"));
    const ref = renderEditor("2021-03-15", { officialPrice: "280000000", officialPriceYear: "2019", addressLookupFilled: true });
    expect(priceBadge()).toBe("조회값 2019년");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("290000000"));
    expect(ref.h.officialPriceYear).toBe("2020");
    expect(priceBadge()).toBe("조회값 2020년");
    expect(shownYear()).toBe("2020");
  });

  it("🔴 양도일 없음 → 공시가격을 채우지 않고 직전 값·연도를 비운다(동·호·면적은 채움) · 세대 단위 조회 없음", async () => {
    const unitYears = stubFetch(rows("2021-04-29"));
    const ref = renderEditor(undefined, { officialPrice: "500000000", officialPriceYear: "2019", addressLookupFilled: true });
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.addressHo).toBe("101"));
    await act(async () => {});
    expect(ref.h.officialPrice).toBe("");
    expect(ref.h.officialPriceYear).toBe("");
    expect(ref.h.exclusiveArea).toBe("84.9");
    expect(unitYears).toEqual([]);
    expect(priceBadge()).toBeNull();
  });

  it("🔴 조회 중 양도일이 바뀌면 늦은 응답은 채우지 않는다(칸은 비운 채)", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    stubFetch(rows("2021-04-29"), gate);
    const ref = renderEditor("2021-05-10", { officialPrice: "500000000", officialPriceYear: "2019" });
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.addressHo).toBe("101"));
    act(() => ref.rerender("2021-03-15"));
    await act(async () => { release(); await gate; });
    await act(async () => {});
    expect(ref.h.officialPrice).toBe("");
    expect(ref.h.officialPriceYear).toBe("");
  });
});

/* ══ buildHouseAddressPatch — officialPriceYear 규칙 ══════════════════════════ */

describe("buildHouseAddressPatch — 공시가격을 쓰면 연도도 함께 쓴다", () => {
  const base: AddressValue = { road: "", jibun: "x", building: "", detail: "", lng: "", lat: "", ho: "101" };
  it("🔴 가격+연도 → officialPriceYear = 그 연도", () => {
    const p = buildHouseAddressPatch({ ...base, standardPrice: 290_000_000, standardPriceYear: "2020" });
    expect(p).toMatchObject({ officialPrice: "290000000", officialPriceYear: "2020", addressLookupFilled: true });
  });
  it("🔴 연도를 모르는 가격(새 prop 없는 발화) → officialPriceYear를 비운다(옛 연도 배지 방지)", () => {
    const p = buildHouseAddressPatch({ ...base, standardPrice: 350_000_000 });
    expect(p.officialPrice).toBe("350000000");
    expect(p.officialPriceYear).toBe("");
  });
  it("🔴 연도 \"\"·가격 없음(양도일 기준 모드의 호 선택) → 가격·연도를 비운다", () => {
    const p = buildHouseAddressPatch({ ...base, standardPriceYear: "" });
    expect(p.officialPrice).toBe("");
    expect(p.officialPriceYear).toBe("");
  });
  it("가격·연도 모두 없는 발화(주소·동 선택) → 가격·연도 키가 없다(partial-guard 유지)", () => {
    const p = buildHouseAddressPatch(base);
    expect("officialPrice" in p).toBe(false);
    expect("officialPriceYear" in p).toBe(false);
  });
});

/* ══ 보정 — 조회 대기 중 직접 입력·세대 조회 출처·못 채웠을 때 안내 ══════════════════ */

const priceInput = () => screen.getByRole("textbox", { name: "공시가격" });
const pendingHint = () => screen.queryByText(/양도일 현재 공시가격을 조회하는 중입니다/);
const missingHint = () => screen.queryByText(/양도일 현재 공시된 공시가격을 찾지 못했습니다/);
const noRefHint = () => screen.queryByText(/양도일이 없어 공시가격을 채우지 않았습니다/);

describe("보정 — 주소 경로 공시가격 조회 대기·실패", () => {
  it("🔴 조회를 기다리는 사이 공시가격을 직접 입력하면 늦은 응답이 덮지 않는다 · 기다리는 동안 「조회 중」 안내", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    stubFetch(rows("2021-04-29"), gate);
    const ref = renderEditor("2021-03-15");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.addressHo).toBe("101"));
    expect(pendingHint()).not.toBeNull();
    fireEvent.change(priceInput(), { target: { value: "123000000" } });
    expect(ref.h.officialPrice).toBe("123000000");
    await act(async () => { release(); await gate; });
    await act(async () => {});
    expect(ref.h.officialPrice).toBe("123000000");
    expect(ref.h.officialPriceYear).toBe("");
    expect(ref.h.addressLookupFilled).toBe(false);
    expect(pendingHint()).toBeNull();
  });

  it("🔴 검색 결과의 지번이 비고 PNU만 있어도 세대 목록과 같은 출처(PNU)로 공시가격을 조회해 채운다", async () => {
    const unitYears = stubFetch(rows("2021-04-29"), undefined, { ...RESULT, jibun: "" });
    const ref = renderEditor("2021-03-15");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("290000000"));
    expect(ref.h.officialPriceYear).toBe("2020");
    expect(unitYears).toEqual(["2020", "2021"]);
  });

  it("🔴 해당 연도 자료가 없으면 칸을 비운 채 안내한다 · 빈 칸에 공시가격 「조회값」 배지를 달지 않는다", async () => {
    stubFetch({});
    const ref = renderEditor("2021-03-15", { officialPrice: "500000000", officialPriceYear: "2019", addressLookupFilled: true });
    await pickAddressAndHo();
    await waitFor(() => expect(missingHint()).not.toBeNull());
    expect(ref.h.officialPrice).toBe("");
    expect(pendingHint()).toBeNull();
    // 「조회값」 배지는 전용면적(조회로 채움) 한 곳뿐이다
    expect(screen.getAllByText(/^조회값/)).toHaveLength(1);
  });

  it("🔴 세대 단위 조회가 실패해도 같은 안내", async () => {
    stubFetch(rows("2021-04-29"), undefined, RESULT, true);
    const ref = renderEditor("2021-03-15");
    await pickAddressAndHo();
    await waitFor(() => expect(missingHint()).not.toBeNull());
    expect(ref.h.officialPrice).toBe("");
  });

  it("🔴 양도일이 없으면 채우지 않은 이유를 안내하고, 양도일을 넣으면 안내를 거둔다", async () => {
    stubFetch(rows("2021-04-29"));
    const ref = renderEditor(undefined);
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.addressHo).toBe("101"));
    expect(noRefHint()).not.toBeNull();
    act(() => ref.rerender("2021-03-15"));
    expect(noRefHint()).toBeNull();
  });

  it("안내는 공시가격을 채우면 사라진다(찾음 — 안내 없음)", async () => {
    stubFetch(rows("2021-04-29"));
    const ref = renderEditor("2021-03-15");
    await pickAddressAndHo();
    await waitFor(() => expect(ref.h.officialPrice).toBe("290000000"));
    expect(pendingHint()).toBeNull();
    expect(missingHint()).toBeNull();
  });
});
