/**
 * @vitest-environment jsdom
 *
 * 리뷰 2026-11 G-12 — 상가·오피스텔 호별 고시가 조회 모달의 「최초고시」 시점이 2005-01-01 고정이라
 * 최초 고시가 2005년보다 늦은 자산(지방은 2023-01-01부터 · 서울 신축 오피스텔 등)의 최초고시가를 조회할 수 없다.
 * 영 §164⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가 고시당시」 — 자산마다 다르다.
 *
 * 실데이터 근거(`data/stdprice/manifest.json` 실측): 시군구 첫 고시 2005-01-01 109 · 2023-01-01 119(여수 46130 등).
 * 서울 강남(11680) 호별 첫 등장 연도는 2005~2026 전 연도에 흩어진다(2013 첫 등장 197건 등).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, waitFor, fireEvent, act } from "@testing-library/react";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { CommercialStdPriceLookupModal } from "@/components/calc/transfer/CommercialStdPriceLookupModal";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const PNU = "4613010100100010000";

function asset(over: Partial<AssetForm> = {}): AssetForm {
  return {
    ...makeDefaultAsset(),
    assetKind: "commercial_building",
    useEstimatedAcquisition: true,
    addressPnu: PNU,
    addressJibun: "테스트시 테스트동 1",
    ...over,
  } as AssetForm;
}

type Price = { price: number; ea: number; sa: number };

/** 호 하나(지상 1층 1호)가 고시일별로 갖는 가격 — 없으면 그 고시분에 없는 호. */
function makeFetch(
  availableDates: string[],
  pricesByDate: Record<string, Price>,
) {
  const fn = vi.fn().mockImplementation(async (url: string) => {
    const dates = (new URL(url, "http://x").searchParams.get("dates") ?? "").split(",").filter(Boolean);
    const dateStatus: Record<string, string> = {};
    const prices: Record<string, Price | null> = {};
    let any = false;
    for (const d of dates) {
      if (!availableDates.includes(d)) {
        dateStatus[d] = "no_notice";
        continue;
      }
      const p = pricesByDate[d] ?? null;
      dateStatus[d] = p ? "ok" : "unit_not_found";
      prices[d] = p;
      if (p) any = true;
    }
    return {
      json: async () => ({
        success: true,
        dateStatus,
        availableDates,
        units: any
          ? [{ key: "A|4|1|1", buildingName: "A", dong: "", floorClass: "지상", floor: "1", ho: "1", kind: "상가", prices }]
          : [],
      }),
    } as Response;
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el);
  });
}

async function openAndWait() {
  await click(screen.getByTestId("cb-stdprice-lookup-open"));
  await waitFor(() => expect(screen.getByRole("radiogroup")).toBeTruthy());
}

const P2023: Price = { price: 1_200_000, ea: 50, sa: 10 };
const P2026: Price = { price: 1_500_000, ea: 50, sa: 10 };

describe("G-12 — 지방: 시군구 첫 고시가 2023-01-01 (2005 고시분 없음)", () => {
  it("최초고시 시점이 그 시군구의 첫 고시일(2023-01-01)로 잡히고 그 값을 채운다", async () => {
    makeFetch(["2023-01-01", "2024-01-01", "2025-01-01", "2026-01-01"], {
      "2023-01-01": P2023,
      "2026-01-01": P2026,
    });
    const onChange = vi.fn();
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2015-06-01", cbEra: "pre_disclosure" })}
        onChange={onChange}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();

    expect(screen.getByText(/최초고시\(2023-01-01\) 2023-01-01/)).toBeTruthy();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    expect(screen.getByTestId("cb-stdprice-first-date-notice").textContent).toContain("2023-01-01");
    await click(screen.getByTestId("cb-stdprice-apply"));

    const patch = onChange.mock.calls[0][0];
    expect(patch.cbUnitPriceAtFirstOrAcq).toBe("1200000");
    expect(patch.cbUnitPriceAtTransfer).toBe("1500000");
    // G-12 (b) — 최초고시 가격과 한 쌍으로 이 자산의 최초고시일도 채운다
    expect(patch.cbFirstDisclosureDate).toBe("2023-01-01");
  });

  it("2005-01-01 고시분이 있는 시군구는 종전처럼 「최초고시(2005)」이고 날짜 안내가 없다", async () => {
    makeFetch(["2005-01-01", "2026-01-01"], {
      "2005-01-01": { price: 900_000, ea: 50, sa: 10 },
      "2026-01-01": P2026,
    });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2003-06-01", cbEra: "pre_disclosure" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    expect(screen.getByText(/최초고시\(2005\) 2005-01-01/)).toBeTruthy();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    expect(screen.queryByTestId("cb-stdprice-first-date-notice")).toBeNull();
  });
});

describe("G-12 — 서울 신축: 시군구는 2005부터 고시, 이 호의 첫 고시는 2013-01-01", () => {
  const AVAIL = Array.from({ length: 22 }, (_, i) => `${2005 + i}-01-01`);
  const PRICES: Record<string, Price> = {};
  for (const d of AVAIL) if (d >= "2013-01-01") PRICES[d] = { price: 2_000_000 + Number(d.slice(0, 4)), ea: 40, sa: 5 };

  it("2005 고시분에 이 호가 없으면 첫 고시분 찾기를 안내하고, 찾으면 그 값을 최초고시로 채운다", async () => {
    const fn = makeFetch(AVAIL, PRICES);
    const onChange = vi.fn();
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2012-06-01", cbEra: "pre_disclosure" })}
        onChange={onChange}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));

    // 2005 고시분에는 이 호가 없다 — 적용해도 최초고시 칸은 채워지지 않는다(0 적용 금지)
    expect(screen.getByTestId("cb-stdprice-first-missing").textContent).toContain("2005-01-01");
    await click(screen.getByTestId("cb-stdprice-find-first"));
    await waitFor(() => expect(screen.queryByTestId("cb-stdprice-find-first")).toBeNull());

    expect(screen.getByTestId("cb-stdprice-first-date-notice").textContent).toContain("2013-01-01");
    // 2005 이후 고시분을 3개씩 끊어 조회했다(라우트 MAX_DATES=3)
    for (const c of fn.mock.calls) {
      const d = new URL(String(c[0]), "http://x").searchParams.get("dates")!.split(",");
      expect(d.length).toBeLessThanOrEqual(3);
    }
    await click(screen.getByTestId("cb-stdprice-apply"));
    expect(onChange.mock.calls[0][0].cbUnitPriceAtFirstOrAcq).toBe(String(2_000_000 + 2013));
    expect(onChange.mock.calls[0][0].cbUnitPriceAtTransfer).toBe(String(2_000_000 + 2026));
    // 이 호의 첫 고시분(2013-01-01)을 찾아 적용하면 그 고시일이 이 자산의 최초고시일이다 — 시군구 첫 고시일(2005-01-01)이 아니다
    expect(onChange.mock.calls[0][0].cbFirstDisclosureDate).toBe("2013-01-01");
  });

  it("양도시 고시분에서야 처음 나오는 호도 그 고시일로 잡는다", async () => {
    makeFetch(AVAIL, { "2026-01-01": { price: 3_000_000, ea: 40, sa: 5 } });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2012-06-01", cbEra: "pre_disclosure" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    await click(screen.getByTestId("cb-stdprice-find-first"));
    // 2026에서 발견된다 — 첫 고시일 2026-01-01
    await waitFor(() => expect(screen.getByTestId("cb-stdprice-first-date-notice").textContent).toContain("2026-01-01"));
  });
});

describe("G-12 — post_disclosure 취득시 「이 호가 없음」은 §164⑥ 대상일 수 있다는 안내", () => {
  it("취득시 고시분에 이 호가 없으면 안내를 띄운다", async () => {
    makeFetch(["2005-01-01", "2012-01-01", "2013-01-01", "2026-01-01"], {
      "2013-01-01": { price: 2_000_000, ea: 40, sa: 5 },
      "2026-01-01": P2026,
    });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2012-06-01" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    const hint = screen.getByTestId("cb-stdprice-164-6-hint");
    expect(hint.textContent).toContain("§164⑥");
    expect(hint.textContent).toContain("호별 고시 전 취득");
  });

  it("취득시 고시분에 이 호가 있으면 안내하지 않는다", async () => {
    makeFetch(["2012-01-01", "2026-01-01"], {
      "2012-01-01": { price: 1_800_000, ea: 40, sa: 5 },
      "2026-01-01": P2026,
    });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2012-06-01" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    expect(screen.queryByTestId("cb-stdprice-164-6-hint")).toBeNull();
  });

  it("취득일이 시군구 첫 고시 전이라 취득시 고시분이 없을 때도 안내한다(목록 없음 상태 포함)", async () => {
    makeFetch(["2023-01-01", "2026-01-01"], { "2026-01-01": P2026 });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2015-06-01" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    expect(screen.getByTestId("cb-stdprice-164-6-hint").textContent).toContain("2023-01-01");
  });
});

/** 호 목록을 직접 정하는 fetch 목 — 중복(ambiguous) 행·오류 본문·지연 응답을 만들 때 쓴다. */
function makeFetchRaw(handler: (dates: string[]) => unknown | Promise<unknown>) {
  const fn = vi.fn().mockImplementation(async (url: string) => {
    const dates = (new URL(url, "http://x").searchParams.get("dates") ?? "").split(",").filter(Boolean);
    const body = await handler(dates);
    return { json: async () => body } as Response;
  });
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

describe("G-12 보정 1 — 최초 고시일이 양도일보다 늦으면 양도 이후 고시가를 최초고시 칸에 채우지 않는다", () => {
  const AVAIL_2023 = ["2023-01-01", "2024-01-01", "2025-01-01", "2026-01-01"];
  const PR = { "2023-01-01": P2023, "2026-01-01": P2026 };

  it("환산 배치: 첫 고시 2023-01-01 > 양도 2020-05-01 → 호 목록 없이 안내만(채움 없음)", async () => {
    makeFetch(AVAIL_2023, PR);
    const onChange = vi.fn();
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2003-06-01", cbEra: "pre_disclosure" })}
        onChange={onChange}
        transferDate="2020-05-01"
        variant="estimated"
      />,
    );
    await click(screen.getByTestId("cb-stdprice-lookup-open"));
    await waitFor(() => expect(screen.queryByText("조회 중…")).toBeNull());

    expect(screen.queryByRole("radiogroup")).toBeNull();
    const note = screen.getByTestId("cb-stdprice-first-after-transfer").textContent ?? "";
    expect(note).toContain("2020-05-01");
    expect(note).toContain("2023-01-01");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("상속 배치: 첫 고시 2023-01-01 > 양도 2015-05-01 → 같은 값(2023 고시가)을 채우지 않는다", async () => {
    makeFetch(AVAIL_2023, PR);
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2000-06-01" })}
        onChange={() => {}}
        transferDate="2015-05-01"
        variant="inheritance"
      />,
    );
    await click(screen.getByTestId("cb-stdprice-lookup-open"));
    await waitFor(() => expect(screen.queryByText("조회 중…")).toBeNull());
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByTestId("cb-stdprice-first-after-transfer")).toBeTruthy();
  });

  it("경계: 양도일이 첫 고시일과 같으면(2023-01-01) 채운다 — 상속 배치 라벨·값 포함", async () => {
    makeFetch(AVAIL_2023, PR);
    const onChange = vi.fn();
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2000-06-01" })}
        onChange={onChange}
        transferDate="2023-01-01"
        variant="inheritance"
      />,
    );
    await openAndWait();
    expect(screen.getByText(/최초고시\(2023-01-01\) 2023-01-01/)).toBeTruthy();
    expect(screen.queryByTestId("cb-stdprice-first-after-transfer")).toBeNull();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    await click(screen.getByTestId("cb-stdprice-apply"));
    const patch = onChange.mock.calls[0][0];
    expect(patch.cbUnitPriceAtFirstOrAcq).toBe("1200000");
    expect(patch.cbUnitPriceAtTransfer).toBeUndefined();
  });
});

describe("G-12 보정 2 — 중복(ambiguous) 행은 「이 호가 없다」가 아니라 시점 연결 불가로 안내한다", () => {
  const ambiguousRow = (date: string, p: Price) => ({
    key: `A|4|1|1@${date}`,
    buildingName: "A",
    dong: "",
    floorClass: "지상",
    floor: "1",
    ho: "1",
    kind: "상가",
    ambiguous: true,
    prices: { [date]: p },
  });

  it("post_disclosure 취득시: 중복 행을 골라도 §164⑥ 대상 가능성 안내를 띄우지 않는다", async () => {
    makeFetchRaw(() => ({
      success: true,
      dateStatus: { "2012-01-01": "ok", "2026-01-01": "ok" },
      availableDates: ["2012-01-01", "2026-01-01"],
      units: [ambiguousRow("2012-01-01", { price: 1_800_000, ea: 40, sa: 5 }), ambiguousRow("2026-01-01", P2026)],
    }));
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2012-06-01" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    const rows = screen.getAllByTestId("cb-stdprice-unit-4__1__1");
    await click(rows[1]);
    expect(screen.queryByTestId("cb-stdprice-164-6-hint")).toBeNull();
  });

  it("pre_disclosure 최초고시: 중복 행은 「중복 키라 시점 연결 불가」 문구이고 첫 고시분 찾기 버튼이 없다", async () => {
    makeFetchRaw(() => ({
      success: true,
      dateStatus: { "2005-01-01": "ok", "2026-01-01": "ok" },
      availableDates: ["2005-01-01", "2026-01-01"],
      units: [ambiguousRow("2026-01-01", P2026)],
    }));
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2003-06-01", cbEra: "pre_disclosure" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    const t = screen.getByTestId("cb-stdprice-first-missing").textContent ?? "";
    expect(t).toContain("중복");
    expect(t).not.toContain("이 호가 없어");
    expect(screen.queryByTestId("cb-stdprice-find-first")).toBeNull();
  });
});

describe("G-12 보정 3 — 첫 고시분 찾기 조회가 오류 본문이면 TypeError 대신 안내 문구", () => {
  it("success:false·units 없는 응답 → 「조회에 실패했습니다」, Cannot read 미노출", async () => {
    const AVAIL = Array.from({ length: 22 }, (_, i) => `${2005 + i}-01-01`);
    makeFetchRaw((dates) => {
      if (dates.length === 1 && dates[0] === "2005-01-01") {
        // 목록용 1차 조회 — 2026 양도시 호만 있는 상태가 아니라 2005 이후 어느 시점이든 호 목록을 줘야 하므로 양도시 포함
        return { success: true, dateStatus: {}, availableDates: AVAIL, units: [] };
      }
      if (dates.includes("2005-01-01")) {
        return {
          success: true,
          dateStatus: {},
          availableDates: AVAIL,
          units: [
            { key: "A|4|1|1", buildingName: "A", dong: "", floorClass: "지상", floor: "1", ho: "1", kind: "상가", prices: { "2026-01-01": P2026 } },
          ],
        };
      }
      return { success: false, error: "boom" }; // units 없음
    });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2012-06-01", cbEra: "pre_disclosure" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    await click(screen.getByTestId("cb-stdprice-find-first"));
    await waitFor(() => expect(screen.getByTestId("cb-stdprice-status")).toBeTruthy());
    const msg = screen.getByTestId("cb-stdprice-status").textContent ?? "";
    expect(msg).toContain("조회에 실패했습니다");
    expect(msg).not.toContain("Cannot read");
  });
});

describe("G-12 보정 4 → (b) — 최초고시일 칸이 생겨 「2005 고정」 한계 안내를 대체한다", () => {
  it("§164⑥ 대상 가능성 안내가 최초고시일 칸을 채운다고 알린다(2005 고정 한계 문구 없음)", async () => {
    makeFetch(["2023-01-01", "2026-01-01"], { "2026-01-01": P2026 });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2015-06-01" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await click(screen.getByTestId("cb-stdprice-lookup-open"));
    await waitFor(() => expect(screen.getByTestId("cb-stdprice-164-6-hint")).toBeTruthy());
    const t = screen.getByTestId("cb-stdprice-164-6-hint").textContent ?? "";
    expect(t).toContain("이 자산의 기준시가 최초 고시일");
    expect(t).not.toContain("2005.1.1. 기준으로 계산");
  });

  it("최초고시일 안내(first-date-notice)는 적용하면 그 날짜가 칸에 채워지고 값이 그 날짜를 따른다고 알린다", async () => {
    makeFetch(["2023-01-01", "2026-01-01"], { "2023-01-01": P2023, "2026-01-01": P2026 });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2015-06-01", cbEra: "pre_disclosure" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    const t = screen.getByTestId("cb-stdprice-first-date-notice").textContent ?? "";
    expect(t).toContain("§164⑧");
    expect(t).toContain("이 자산의 기준시가 최초 고시일");
    expect(t).not.toContain("2005 기준으로 고정");
  });
});

describe("G-12 보정 5 — 늦게 도착한 첫 고시분 찾기 결과가 새 조회에 끼어들지 않는다", () => {
  it("찾는 중에 다시 조회하면 이전 요청 결과를 버린다", async () => {
    const AVAIL = Array.from({ length: 22 }, (_, i) => `${2005 + i}-01-01`);
    let release: (() => void) | null = null;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    const unit = (prices: Record<string, Price>) => ({
      key: "A|4|1|1", buildingName: "A", dong: "", floorClass: "지상", floor: "1", ho: "1", kind: "상가", prices,
    });
    makeFetchRaw(async (dates) => {
      const base = { success: true, dateStatus: {}, availableDates: AVAIL };
      if (dates.includes("2005-01-01")) return { ...base, units: [unit({ "2026-01-01": P2026 })] }; // 목록(첫 고시분엔 없음)
      await gate; // 첫 고시분 찾기 — 지연
      return { ...base, units: [unit({ [dates[0]]: { price: 7_000_000, ea: 40, sa: 5 } })] };
    });
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2012-06-01", cbEra: "pre_disclosure" })}
        onChange={() => {}}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    await click(screen.getByTestId("cb-stdprice-find-first")); // 지연 중
    await click(screen.getByTestId("cb-stdprice-lookup-open")); // 다시 조회
    await waitFor(() => expect(screen.getByRole("radiogroup")).toBeTruthy());
    await act(async () => {
      release!();
      await Promise.resolve();
    });
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    // 옛 요청 결과(2006 고시분 7,000,000)가 새 조회에 쓰이면 찾기 버튼이 사라지고 first-date-notice가 뜬다
    expect(screen.getByTestId("cb-stdprice-find-first")).toBeTruthy();
    expect(screen.queryByTestId("cb-stdprice-first-date-notice")).toBeNull();
  });
});

describe("G-12 보정 6 — 찾기 전 적용은 최초고시 칸을 채우지 않는다", () => {
  it("서울 신축 호: 첫 고시분을 찾기 전에 적용하면 patch에 cbUnitPriceAtFirstOrAcq가 없다(양도시만)", async () => {
    const AVAIL = Array.from({ length: 22 }, (_, i) => `${2005 + i}-01-01`);
    const PRICES: Record<string, Price> = {};
    for (const d of AVAIL) if (d >= "2013-01-01") PRICES[d] = { price: 2_000_000 + Number(d.slice(0, 4)), ea: 40, sa: 5 };
    makeFetch(AVAIL, PRICES);
    const onChange = vi.fn();
    render(
      <CommercialStdPriceLookupModal
        asset={asset({ acquisitionDate: "2012-06-01", cbEra: "pre_disclosure" })}
        onChange={onChange}
        transferDate="2026-05-01"
        variant="estimated"
      />,
    );
    await openAndWait();
    await click(screen.getByTestId("cb-stdprice-unit-4__1__1"));
    await click(screen.getByTestId("cb-stdprice-apply"));
    const patch = onChange.mock.calls[0][0];
    expect(patch).not.toHaveProperty("cbUnitPriceAtFirstOrAcq");
    expect(patch.cbUnitPriceAtTransfer).toBe(String(2_000_000 + 2026));
  });
});
