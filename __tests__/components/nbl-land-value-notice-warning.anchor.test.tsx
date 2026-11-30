/**
 * 비사업용 토지 수입금액비율 당해 토지가액 자동조회 — 공시 전 당해분 경고 anchor.
 * 사용자 결정 2026-11-30: 공시가 5/31보다 늦은 해의 5/31~공시일 전날 양도에 공시 전 당해분이 채워지면 값은 그대로 두고
 * 양도시 토지 공시지가 칸(`LandPriceLookupField`)과 같은 판정(`isNoticeAfterReference`)·같은 취지로 경고한다.
 *
 * 근거: 「소득세법 시행령」 §168의11④ 당해 토지가액 = 양도일의 기준시가 · §164③ 새 기준시가 고시 전 양도는 직전 기준시가.
 * 경고는 채운 값의 **실제** 공시일(응답 `announcedDate`)로만 판정한다 — 공시일을 모르면 경고하지 않는다(추정 금지).
 */
import { useState } from "react";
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

function btn(transferDate: string, onResult = vi.fn(), currentValue?: string, priorValue?: string) {
  return (
    <NblLandValueAutoFetchButton
      jibun={JIBUN}
      area={100}
      ratio={1}
      transferDate={transferDate}
      currentValue={currentValue}
      priorValue={priorValue}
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

// ── 양도일 변경 뒤 채운 연도 안내 (사용자 결정 2026-11-30) ─────────────────────────────
// 양도시 토지 공시지가 칸(`LandPriceLookupField`)의 「채운 값은 N년분입니다 — 연도·기준일이 바뀌었으면 다시 조회하세요」와 같은 취지.
// 지금 양도일로 적용될 연도를 조회 없이 다시 판정한다 — 당해: 고정 경계(5/31) + 조회 때 확인된 그 해 분 실제 공시일
// (당해분 확인 조회 probe, 또는 채운 값이 그 해 분이면 그 공시일)로 상향(`lookupNblCurrentLandPrice`와 같은 규칙) · 모르면 안내. 직전: 전년 12.31. 기준(`resolveNblLandValueYears`)이라 양도연도가 바뀌면 어긋난다.

const STALE_ID = "nbl-land-value-stale-year";
const stale = () => screen.queryByTestId(STALE_ID);
const ROWS3 = (notice2025: string): Record<string, Row> => ({
  ...ROWS(notice2025),
  "2026": { price: 1200, year: "2026", announcedDate: "2026-05-29" },
});

describe("(Y1) 양도일이 바뀌어 적용 연도가 달라지면 「다시 조회」 안내 — 값은 그대로", () => {
  it("5/10 양도(당해분 공시 5/20 → 2024년분 채움) → 5/25로 옮기면 당해 2025년분이 공시돼 있어 안내", async () => {
    const { view, onResult, args } = await runNbl("2025-05-10", ROWS("2025-05-20"));
    expect(args).toEqual(["100000", "100000"]);
    expect(stale()).toBeNull();
    view.rerender(btn("2025-05-25", onResult));
    expect(stale()?.textContent).toContain("채운 당해 토지가액은 2024년분");
    expect(stale()?.textContent).toContain("양도일이 바뀌었으면 다시 조회하세요");
    expect(stale()?.textContent).not.toContain("직전");
    expect(onResult).toHaveBeenCalledTimes(1); // 값은 바꾸지 않는다
  });

  it("2025-07-01 → 2026-07-01 → 당해(2025)·직전(2024) 모두 안내", async () => {
    const { view, onResult } = await runNbl("2025-07-01", ROWS("2025-05-30"));
    view.rerender(btn("2026-07-01", onResult));
    expect(stale()?.textContent).toContain("당해 토지가액은 2025년분");
    expect(stale()?.textContent).toContain("직전 토지가액은 2024년분");
  });

  it("직전만 어긋남 — 2025-03-01(당해 2024년분·직전 2024년분) → 2024-12-31(당해 2024·직전 2023)", async () => {
    const { view, onResult, args } = await runNbl("2025-03-01", ROWS("2025-04-30"));
    expect(args).toEqual(["100000", "100000"]);
    view.rerender(btn("2024-12-31", onResult));
    expect(stale()?.textContent).toContain("직전 토지가액은 2024년분");
    expect(stale()?.textContent).not.toContain("당해");
  });

  it("6/5 양도(2025년분 · 공시 5/30) → 5/10으로 옮기면 확인된 2025년분 공시일 전이라 2024년분이 적용 — 안내", async () => {
    const { view, onResult } = await runNbl("2025-06-05", ROWS("2025-05-30"));
    view.rerender(btn("2025-05-10", onResult));
    expect(stale()?.textContent).toContain("당해 토지가액은 2025년분");
  });
});

describe("(Y2) 양도일이 바뀌어도 적용 연도가 같으면 안내하지 않는다", () => {
  it("2025-06-05 → 2025-12-31 (당해 2025·직전 2024 그대로)", async () => {
    const { view, onResult } = await runNbl("2025-06-05", ROWS("2025-05-30"));
    view.rerender(btn("2025-12-31", onResult));
    expect(stale()).toBeNull();
  });

  it("5/10 양도(공시 5/20 → 2024년분) → 5/15 — 확인된 공시일 전이라 여전히 2024년분", async () => {
    const { view, onResult } = await runNbl("2025-05-10", ROWS("2025-05-20"));
    view.rerender(btn("2025-05-15", onResult));
    expect(stale()).toBeNull();
  });

  it("5/10 양도(공시 4/30 → 2025년분 상향) → 6/1 — 여전히 2025년분", async () => {
    const { view, onResult, args } = await runNbl("2025-05-10", ROWS("2025-04-30"));
    expect(args).toEqual(["110000", "100000"]);
    view.rerender(btn("2025-06-01", onResult));
    expect(stale()).toBeNull();
  });

  // 보정 2026-11-30 — 채운 값 자체가 그 해 분이면 그 실제 공시일로 상향한다(다시 조회해도 같은 해 분 응답을 같은 규칙으로 판정)
  it("6/1 양도(2025년분 · 공시 4/30) → 5/10 — 확인된 공시일 뒤라 여전히 2025년분 · 다시 조회해도 같은 값", async () => {
    const { view, onResult, args } = await runNbl("2025-06-01", ROWS("2025-04-30"));
    expect(args).toEqual(["110000", "100000"]);
    view.rerender(btn("2025-05-10", onResult));
    expect(stale()).toBeNull();
    expect(warning()).toBeNull();
    cleanup();
    const fresh = await runNbl("2025-05-10", ROWS("2025-04-30"));
    expect(fresh.args).toEqual(args);
  });

  it("6/10 양도(2025년분 · 공시 5/20) → 공시일 당일 5/20 — 여전히 2025년분 · 5/19로 옮기면 안내", async () => {
    const { view, onResult } = await runNbl("2025-06-10", ROWS("2025-05-20"));
    view.rerender(btn("2025-05-20", onResult));
    expect(stale()).toBeNull();
    view.rerender(btn("2025-05-19", onResult));
    expect(stale()?.textContent).toContain("당해 토지가액은 2025년분");
  });

  it("2026-03-01 양도(당해 2025년분 · 2026년분 공시 전) → 2025-05-10(공시 4/30) — 당해는 같은 2025년분, 직전만 안내", async () => {
    const { view, onResult, args } = await runNbl("2026-03-01", ROWS3("2025-04-30"));
    expect(args).toEqual(["110000", "110000"]);
    view.rerender(btn("2025-05-10", onResult));
    expect(stale()?.textContent).not.toContain("당해");
    expect(stale()?.textContent).toContain("직전 토지가액은 2025년분");
  });

  it("양도일을 지운 동안에는 안내하지 않는다(지금 적용될 연도를 정할 수 없다) · 다시 넣으면 판정", async () => {
    const { view, onResult } = await runNbl("2025-07-01", ROWS("2025-05-30"));
    view.rerender(btn("", onResult));
    expect(stale()).toBeNull();
    expect(screen.getByText("양도일을 먼저 입력하세요")).toBeTruthy();
    view.rerender(btn("2026-07-01", onResult));
    expect(stale()).not.toBeNull();
  });

  it("양도일을 원래대로 되돌리면 안내가 사라진다", async () => {
    const { view, onResult } = await runNbl("2025-07-01", ROWS("2025-05-30"));
    view.rerender(btn("2026-07-01", onResult));
    expect(stale()).not.toBeNull();
    view.rerender(btn("2025-07-01", onResult));
    expect(stale()).toBeNull();
  });
});

describe("(Y3) 칸을 직접 고치면 그 칸의 안내를 숨긴다", () => {
  it("당해 칸만 고치면 직전만, 둘 다 고치면 안내 없음 · 채운 값 그대로면 안내", async () => {
    const { view, onResult } = await runNbl("2025-07-01", ROWS("2025-05-30"));
    view.rerender(btn("2026-07-01", onResult, "110000", "100000"));
    expect(stale()?.textContent).toContain("당해 토지가액은 2025년분");
    expect(stale()?.textContent).toContain("직전 토지가액은 2024년분");
    view.rerender(btn("2026-07-01", onResult, "120000", "100000"));
    expect(stale()?.textContent).not.toContain("당해");
    expect(stale()?.textContent).toContain("직전 토지가액은 2024년분");
    view.rerender(btn("2026-07-01", onResult, "120000", "110000"));
    expect(stale()).toBeNull();
  });
});

describe("(Y4) 다시 조회하면 안내가 사라진다", () => {
  it("2025-07-01 → 2026-07-01 → 다시 조회 → 안내 없음(조회 중에도 숨김)", async () => {
    const { view, onResult } = await runNbl("2025-07-01", ROWS("2025-05-30"));
    view.rerender(btn("2026-07-01", onResult));
    expect(stale()).not.toBeNull();
    const release = stubDeferredFetch(ROWS3("2025-05-30"));
    fireEvent.click(screen.getByRole("button", { name: /토지가액 자동조회/ }));
    expect(stale()).toBeNull();
    await release();
    await waitFor(() => expect(onResult).toHaveBeenCalledTimes(2));
    expect(onResult.mock.calls[1]).toEqual(["120000", "110000"]);
    expect(stale()).toBeNull();
  });
});

describe("(Y5) 공시 전 경고와 함께 — 서로 모순되지 않는다", () => {
  it("7/1 채움(2025년분 · 공시 6/20) → 6/5: 공시 전 경고만(다시 조회해도 같은 2025년분이라 「다시 조회」 없음)", async () => {
    const { view, onResult } = await runNbl("2025-07-01", ROWS("2025-06-20"));
    expect(warning()).toBeNull();
    view.rerender(btn("2025-06-05", onResult));
    expect(warning()?.textContent).toContain("당해 2025년분 공시일(2025.6.20.)이 양도일(2025.6.5.)보다 늦습니다");
    expect(stale()).toBeNull();
  });

  it("6/5 채움(공시 6/20 경고) → 5/10: 두 안내 모두 같은 2025년분을 가리킨다", async () => {
    const { view, onResult } = await runNbl("2025-06-05", ROWS("2025-06-20"));
    view.rerender(btn("2025-05-10", onResult));
    expect(warning()?.textContent).toContain("당해 2025년분 공시일(2025.6.20.)이 양도일(2025.5.10.)보다 늦습니다");
    expect(stale()?.textContent).toContain("채운 당해 토지가액은 2025년분");
  });
});

/** 양도시 토지 공시지가 칸 — 조회로 채운 값을 칸 값으로 되돌려 주는 controlled 하네스 */
function FieldHarness({ referenceDate }: { referenceDate: string }) {
  const [p, setP] = useState("");
  return (
    <LandPriceLookupField
      label="양도시 토지 공시지가"
      pricePerSqm={p}
      onPricePerSqmChange={setP}
      onLookupFill={(v) => setP(v)}
      referenceDate={referenceDate}
      jibun={JIBUN}
    />
  );
}

// 양도시 칸은 당해분 확인 조회(probe)로만 상향한다 — 이 버튼은 채운 값 자체가 그 해 분이면 그 공시일로도 상향하므로
// 「채운 연도 = 옮긴 양도일의 연도 · 공시일 ≤ 옮긴 양도일」에서만 갈린다(그 칸은 안내·이 버튼은 안내 없음). 그 밖은 같은 때 뜬다.
// 안내가 없으면 다시 조회해도 같은 당해 값이어야 한다(놓침 없음).
describe("(Y6) parity — 같은 양도일 변경에서 양도시 칸의 「채운 값은 N년분」 안내와 당해 토지가액 안내가 같은 때 뜬다(위 한 갈래 제외)", () => {
  const notices = ["2025-04-30", "2025-05-20", "2025-06-20"];
  const fills = ["2025-03-01", "2025-05-10", "2025-06-05", "2025-07-01"];
  const moves = ["2025-01-10", "2025-05-15", "2025-05-25", "2025-06-10", "2025-12-31", "2024-12-31", "2026-03-01", "2026-07-01"];
  for (const n of notices) {
    for (const f of fills) {
      for (const m of moves) {
        it(`공시일 ${n} · 채움 ${f} → ${m}`, async () => {
          stubFetch(ROWS(n));
          const fv = render(<FieldHarness referenceDate={f} />);
          fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
          await waitFor(() => expect(screen.getByTestId("land-price-lookup-info")).toBeTruthy());
          const filledYear = screen.getByTestId("land-price-lookup-info").textContent?.slice(0, 4);
          fv.rerender(<FieldHarness referenceDate={m} />);
          const fieldStale =
            screen.queryByTestId("land-price-lookup-warning")?.textContent?.includes("채운 값은") ?? false;
          cleanup();
          const { view, onResult } = await runNbl(f, ROWS(n));
          view.rerender(btn(m, onResult));
          const nblStale = stale()?.textContent?.includes("당해 토지가액은") ?? false;
          const knownSameYear = filledYear === m.slice(0, 4) && n <= m;
          expect(nblStale).toBe(fieldStale && !knownSameYear);
          if (nblStale) expect(stale()?.textContent).toContain(`당해 토지가액은 ${filledYear}년분`);
          if (!nblStale) {
            const filledCurrent = onResult.mock.calls[0][0];
            cleanup();
            // 2024-12-31로 옮기면 직전분이 2023년분이라 그 행을 더한다(당해 판정과 무관)
            const fresh = await runNbl(m, { "2023": { price: 900, year: "2023", announcedDate: "2023-04-28" }, ...ROWS(n) });
            expect(fresh.args[0]).toBe(filledCurrent);
          }
        });
      }
    }
  }
});
