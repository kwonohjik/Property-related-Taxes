/**
 * 비사업용 토지 수입금액비율 당해 토지가액 자동조회 — 공시 전 당해분 경고 anchor.
 * 사용자 결정 2026-11-30: 공시가 5/31보다 늦은 해의 5/31~공시일 전날 양도에 공시 전 당해분이 채워지면 값은 그대로 두고
 * 양도시 토지 공시지가 칸(`LandPriceLookupField`)과 같은 판정(`isNoticeAfterReference`)·같은 취지로 경고한다.
 *
 * 근거: 「소득세법 시행령」 §168의11④ 당해 토지가액 = 양도일의 기준시가 · §164③ 새 기준시가 고시 전 양도는 직전 기준시가.
 * 경고는 채운 값의 **실제** 공시일(응답 `announcedDate`)로만 판정한다 — 공시일을 모르면 경고하지 않는다(추정 금지).
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { NblLandValueAutoFetchButton } from "@/components/calc/transfer/nbl/NblLandAutoFetch";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { price: number; year: string; announcedDate: string };

const JIBUN = "서울특별시 종로구 청진동 2";
const WARN_ID = "nbl-land-value-notice-warning";

const ROWS = (notice2025: string): Record<string, Row> => ({
  "2024": { price: 1000, year: "2024", announcedDate: "2024-05-31" },
  "2025": { price: 1100, year: "2025", announcedDate: notice2025 },
});

function respond(r: Row | undefined) {
  if (!r) return { ok: false, json: async () => ({ error: { message: "없음" } }) };
  return { ok: true, json: async () => ({ priceType: "land_price", message: `${r.year}년분`, ...r }) };
}

function stubFetch(rows: Record<string, Row>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const year = new URL(url, "http://x").searchParams.get("year") ?? "";
    return respond(rows[year]);
  }));
}

/** 응답을 손으로 풀어 주는 fetch — 늦은 응답 재현용 */
function stubDeferredFetch(rows: Record<string, Row>) {
  const pending: Array<() => void> = [];
  vi.stubGlobal("fetch", vi.fn((url: string) => {
    const year = new URL(url, "http://x").searchParams.get("year") ?? "";
    return new Promise((resolve) => pending.push(() => resolve(respond(rows[year]))));
  }));
  return async () => {
    await act(async () => {
      while (pending.length) pending.shift()!();
    });
  };
}

function btn(transferDate: string, onResult = vi.fn(), currentValue?: string) {
  return (
    <NblLandValueAutoFetchButton
      jibun={JIBUN}
      area={100}
      ratio={1}
      transferDate={transferDate}
      currentValue={currentValue}
      onResult={onResult}
    />
  );
}

async function runNbl(transferDate: string, rows: Record<string, Row>) {
  stubFetch(rows);
  const onResult = vi.fn();
  const view = render(btn(transferDate, onResult));
  fireEvent.click(screen.getByRole("button", { name: /토지가액 자동조회/ }));
  await waitFor(() => expect(onResult).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByRole("button", { name: /토지가액 자동조회/ })).not.toBeDisabled());
  return { view, onResult, args: onResult.mock.calls[0] as [string, string] };
}

const warning = () => screen.queryByTestId(WARN_ID);

describe("(W1) 공시 전 당해분 — 값은 그대로 채우고 경고한다", () => {
  it("2025-06-05 양도 · 2025년분 공시일 6/20 → 당해 2025년분(110,000) 그대로 + 경고", async () => {
    const { args } = await runNbl("2025-06-05", ROWS("2025-06-20"));
    expect(args).toEqual(["110000", "100000"]);
    expect(warning()?.textContent).toContain("2025년분 공시일(2025.6.20.)이 양도일(2025.6.5.)보다 늦습니다");
    expect(warning()?.textContent).toContain("양도일 현재 공시되지 않은 공시지가입니다");
  });

  it("공시일 당일 양도(2025-06-20) → 경고 없음", async () => {
    await runNbl("2025-06-20", ROWS("2025-06-20"));
    expect(warning()).toBeNull();
  });

  it("공시일 뒤 양도(2025-07-01) → 경고 없음", async () => {
    await runNbl("2025-07-01", ROWS("2025-06-20"));
    expect(warning()).toBeNull();
  });

  it("당해분 공시일 미상(빈 문자열) → 경고 없음(추정하지 않는다)", async () => {
    await runNbl("2025-06-05", ROWS(""));
    expect(warning()).toBeNull();
  });

  it("1~5월 양도 · 당해분 공시 전(5/10 양도 · 공시 5/20) → 전년분이라 경고 없음", async () => {
    const { args } = await runNbl("2025-05-10", ROWS("2025-05-20"));
    expect(args).toEqual(["100000", "100000"]);
    expect(warning()).toBeNull();
  });

  it("1~5월 양도 · 당해분 공시 뒤(5/10 양도 · 공시 4/30) → 당해분 채움 · 경고 없음", async () => {
    const { args } = await runNbl("2025-05-10", ROWS("2025-04-30"));
    expect(args).toEqual(["110000", "100000"]);
    expect(warning()).toBeNull();
  });
});

describe("(W2) parity — 양도시 토지 공시지가 칸(LandPriceLookupField)의 「공시되지 않은 공시지가」 경고와 같은 경우에 경고", () => {
  const notices = ["2025-05-30", "2025-05-31", "2025-06-20"];
  const dates = ["2025-05-31", "2025-06-05", "2025-06-19", "2025-06-20", "2025-06-21", "2025-07-01"];
  for (const n of notices) {
    for (const d of dates) {
      it(`공시일 ${n} · 양도일 ${d}`, async () => {
        stubFetch(ROWS(n));
        const onFill = vi.fn();
        render(
          <LandPriceLookupField
            label="양도시 토지 공시지가"
            pricePerSqm=""
            onPricePerSqmChange={() => {}}
            onLookupFill={onFill}
            referenceDate={d}
            jibun={JIBUN}
          />,
        );
        fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
        await waitFor(() => expect(onFill).toHaveBeenCalled());
        const fieldPrice = Number(onFill.mock.calls[0][0]);
        // 칸 값을 채운 값으로 다시 그려야 조회 정보·경고가 보인다
        cleanup();
        stubFetch(ROWS(n));
        const filled = vi.fn();
        render(
          <LandPriceLookupField
            label="양도시 토지 공시지가"
            pricePerSqm={String(fieldPrice)}
            onPricePerSqmChange={() => {}}
            onLookupFill={filled}
            referenceDate={d}
            jibun={JIBUN}
          />,
        );
        fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
        await waitFor(() => expect(filled).toHaveBeenCalled());
        await waitFor(() => expect(screen.getByTestId("land-price-lookup-info")).toBeTruthy());
        const fieldWarns =
          screen.queryByTestId("land-price-lookup-warning")?.textContent?.includes("기준일 현재 공시되지 않은 공시지가") ?? false;
        cleanup();
        const { args } = await runNbl(d, ROWS(n));
        expect(Number(args[0])).toBe(fieldPrice * 100);
        expect(warning() !== null).toBe(fieldWarns);
      });
    }
  }
});

describe("(W3) 경고가 낡지 않는다", () => {
  it("채운 뒤 양도일을 공시일 뒤로 옮기면 경고가 사라지고, 앞으로 옮기면 새 양도일로 다시 보인다", async () => {
    const { view, onResult } = await runNbl("2025-06-05", ROWS("2025-06-20"));
    expect(warning()).not.toBeNull();
    view.rerender(btn("2025-07-01", onResult));
    expect(warning()).toBeNull();
    view.rerender(btn("2025-06-10", onResult));
    expect(warning()?.textContent).toContain("양도일(2025.6.10.)");
  });

  it("당해 토지가액 칸을 직접 고치면 경고를 숨긴다(채운 값이 아니다)", async () => {
    const { view, onResult } = await runNbl("2025-06-05", ROWS("2025-06-20"));
    view.rerender(btn("2025-06-05", onResult, "110000"));
    expect(warning()).not.toBeNull();
    view.rerender(btn("2025-06-05", onResult, "100000"));
    expect(warning()).toBeNull();
  });

  it("다시 조회하면 앞 조회의 경고를 지우고 새 결과로 판정한다", async () => {
    const { view, onResult } = await runNbl("2025-06-05", ROWS("2025-06-20"));
    expect(warning()).not.toBeNull();
    const release = stubDeferredFetch(ROWS("2025-06-01"));
    fireEvent.click(screen.getByRole("button", { name: /토지가액 자동조회|조회 중/ }));
    expect(warning()).toBeNull(); // 조회 중에는 앞 경고를 보이지 않는다
    await release();
    await waitFor(() => expect(onResult).toHaveBeenCalledTimes(2));
    expect(warning()).toBeNull();
    view.unmount();
  });

  it("다시 조회가 실패하면 칸 값(앞 조회분)이 그대로라 경고도 남는다 — LandPriceLookupField 실패 분기와 같다", async () => {
    const { view, onResult } = await runNbl("2025-06-05", ROWS("2025-06-20"));
    view.rerender(btn("2025-06-05", onResult, "110000"));
    expect(warning()).not.toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("네트워크 오류"); }));
    fireEvent.click(screen.getByRole("button", { name: /토지가액 자동조회/ }));
    await waitFor(() => expect(screen.getByText("네트워크 오류")).toBeTruthy());
    expect(onResult).toHaveBeenCalledTimes(1);
    expect(warning()?.textContent).toContain("2025년분 공시일(2025.6.20.)이 양도일(2025.6.5.)보다 늦습니다");
  });

  it("늦은 응답 — 조회 중 양도일이 공시일 뒤로 바뀌면 응답 도착 뒤에도 경고 없음", async () => {
    const release = stubDeferredFetch(ROWS("2025-06-20"));
    const onResult = vi.fn();
    const view = render(btn("2025-06-05", onResult));
    fireEvent.click(screen.getByRole("button", { name: /토지가액 자동조회/ }));
    view.rerender(btn("2025-07-01", onResult));
    await release();
    await waitFor(() => expect(onResult).toHaveBeenCalled());
    expect(onResult.mock.calls[0]).toEqual(["110000", "100000"]);
    expect(warning()).toBeNull();
  });

  it("늦은 응답 — 조회 중 양도일이 공시일 앞으로 바뀌면 새 양도일로 경고", async () => {
    const release = stubDeferredFetch(ROWS("2025-06-20"));
    const onResult = vi.fn();
    const view = render(btn("2025-07-01", onResult));
    fireEvent.click(screen.getByRole("button", { name: /토지가액 자동조회/ }));
    view.rerender(btn("2025-06-05", onResult));
    await release();
    await waitFor(() => expect(onResult).toHaveBeenCalled());
    expect(warning()?.textContent).toContain("양도일(2025.6.5.)");
  });
});
