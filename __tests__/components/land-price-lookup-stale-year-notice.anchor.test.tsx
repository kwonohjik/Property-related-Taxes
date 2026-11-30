/**
 * 양도시 등 토지 공시지가 칸(`LandPriceLookupField`) 「채운 값은 N년분입니다 — 연도·기준일이 바뀌었으면 다시 조회하세요」 anchor.
 * 사용자 결정 2026-12-01: 같은 해 5/31 이후 채운 당해분을 그 해 실제 공시일 이후·5/31 전 날짜로 옮기면 적용 연도가 같은데도
 * 안내하던 오안내를 고친다 — 비사업용 토지 당해 토지가액 버튼(#3810 `applicableCurrentYear`)과 같은 규칙:
 * 옮긴 기준일 연도분의 확인된 공시일 = 당해분 확인 조회(probe)가 그 연도면 그 공시일, 아니면 채운 값이 그 연도면 채운 값의 실제
 * 공시일. 그 공시일이 있으면 `isNoticeAfterReference`로 판정하고, 없으면 종전대로 안내(모르면 안내). 값은 바꾸지 않는다.
 *
 * 오라클: 「안내 없음 ⇒ 그 자리에서 다시 조회해도 같은 연도·같은 값」(놓침 0). 다시 조회는 같은 컴포넌트 상태(자동·수동)에서
 * 조회 버튼을 다시 누른 결과다.
 */
import { useState } from "react";
import type { ReactNode } from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import type { LandPriceFill } from "@/lib/utils/land-price-year";

// Radix Select는 jsdom에서 열 수 없다 — 옵션을 버튼으로 펼친 대역(bsp-w1-h-land-price-lookup과 같다).
vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const Ctx = React.createContext<(v: string) => void>(() => {});
  return {
    Select: ({ onValueChange, children }: { onValueChange?: (v: string) => void; children: ReactNode }) => (
      <Ctx.Provider value={(v) => onValueChange?.(v)}>{children}</Ctx.Provider>
    ),
    SelectTrigger: ({ children }: { children: ReactNode }) => <div data-testid="year-trigger">{children}</div>,
    SelectContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
    SelectItem: ({ value, children }: { value: string; children: ReactNode }) => {
      const on = React.useContext(Ctx);
      return (
        <button type="button" data-testid={`year-opt-${value}`} onClick={() => on(value)}>
          {children}
        </button>
      );
    },
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { price: number; year: string; announcedDate: string };
const JIBUN = "서울특별시 종로구 청진동 2";

/** 연도별 응답 — NED 실측처럼 공시일은 대시 형식. n26 = null이면 2026년분 없음(공시 전) */
const ROWS = (n25: string, n26: string | null = null): Record<string, Row> => ({
  "2023": { price: 900, year: "2023", announcedDate: "2023-04-28" },
  "2024": { price: 1000, year: "2024", announcedDate: "2024-05-31" },
  "2025": { price: 1100, year: "2025", announcedDate: n25 },
  ...(n26 ? { "2026": { price: 1200, year: "2026", announcedDate: n26 } } : {}),
});

function stubFetch(rows: Record<string, Row>) {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const r = rows[new URL(url, "http://x").searchParams.get("year") ?? ""];
    if (!r) return { ok: false, json: async () => ({ error: { message: "없음" } }) };
    return { ok: true, json: async () => ({ priceType: "land_price", ...r }) };
  }));
}

/** 조회로 채운 값을 칸 값으로 되돌려 주는 controlled 하네스 */
function Harness({ referenceDate, onFill, fixedYear }: { referenceDate: string; onFill: (v: string, f: LandPriceFill) => void; fixedYear?: number }) {
  const [p, setP] = useState("");
  return (
    <LandPriceLookupField
      pricePerSqm={p}
      onPricePerSqmChange={setP}
      onLookupFill={(v, f) => {
        onFill(v, f);
        setP(v);
      }}
      referenceDate={referenceDate}
      jibun={JIBUN}
      fixedYear={fixedYear}
    />
  );
}

const trigger = () => screen.getByTestId("year-trigger").textContent ?? "";
const staleNotice = () =>
  screen.queryByTestId("land-price-lookup-warning")?.textContent?.includes("채운 값은") ?? false;
const info = () => screen.queryByTestId("land-price-lookup-info")?.textContent ?? "";

/** 조회 버튼 — 모킹 fetch는 마이크로태스크로만 풀리므로 매크로태스크 1회로 조회가 끝난다 */
async function lookup() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "공시지가 조회" }));
    await new Promise((r) => setTimeout(r, 0));
  });
}
async function pick(year: string) {
  await act(async () => {
    fireEvent.click(screen.getByTestId(`year-opt-${year}`));
  });
}

type Mode = "auto" | "manualFill→auto" | "manualFill→manual" | "autoFill→manual";

interface Outcome {
  /** 채움 실패 등으로 판정 대상 아님 */
  skipped?: string;
  stale: boolean;
  filled: { v: string; year: string };
  shownBefore: string;
  /** 다시 조회 결과 — 실패하면 null */
  again: { v: string; year: string } | null;
  shownAfter: string;
}

/** f에 채우고 m으로 옮긴 뒤 안내 여부를 보고, 그 자리에서 다시 조회한다 */
async function fillMoveRequery(rows: Record<string, Row>, f: string, m: string, mode: Mode): Promise<Outcome> {
  stubFetch(rows);
  const onFill = vi.fn();
  const view = render(<Harness referenceDate={f} onFill={onFill} />);
  const refF = Number(f.slice(0, 4));
  const recF = trigger().slice(0, 4);
  if (mode === "manualFill→auto" || mode === "manualFill→manual") {
    // 추천과 다른 연도 — 추천이 앞 연도면 당해, 당해면 앞 연도
    await pick(recF === String(refF) ? String(refF - 1) : String(refF));
  }
  await lookup();
  const empty = { stale: false, filled: { v: "", year: "" }, shownBefore: "", again: null, shownAfter: "" };
  if (onFill.mock.calls.length !== 1) {
    view.unmount();
    return { ...empty, skipped: "채움 실패" };
  }
  const filled = { v: onFill.mock.calls[0][0] as string, year: (onFill.mock.calls[0][1] as LandPriceFill).year };
  view.rerender(<Harness referenceDate={m} onFill={onFill} />);
  if (mode === "manualFill→auto") {
    await act(async () => {
      fireEvent.click(screen.getByText("↻ 자동"));
    });
  }
  if (mode === "autoFill→manual") {
    // 옮긴 날의 추천과 다른 연도를 수동으로 — 추천이 앞 연도면 당해, 당해면 앞 연도
    const refM = Number(m.slice(0, 4));
    await pick(trigger().slice(0, 4) === String(refM) ? String(refM - 1) : String(refM));
  }
  const stale = staleNotice();
  const shownBefore = trigger();
  await lookup();
  const again =
    onFill.mock.calls.length > 1
      ? { v: onFill.mock.calls[1][0] as string, year: (onFill.mock.calls[1][1] as LandPriceFill).year }
      : null;
  const shownAfter = trigger();
  view.unmount();
  return { stale, filled, shownBefore, again, shownAfter };
}

// ── 대표 사례 ────────────────────────────────────────────────────────────────

describe("(L1) 5/31 뒤 채운 당해분을 그 해 공시일 이후·5/31 전으로 옮기면 적용 연도가 같다 — 안내하지 않는다", () => {
  it("공시 4/30 · 6/1 채움(2025년분) → 5/10: 안내 없음 · 연도 칸 「2025년 (자동)」 · 다시 조회해도 같은 값", async () => {
    const o = await fillMoveRequery(ROWS("2025-04-30"), "2025-06-01", "2025-05-10", "auto");
    expect(o.filled).toEqual({ v: "1100", year: "2025" });
    expect(o.stale).toBe(false);
    expect(o.shownBefore).toBe("2025년 (자동)");
    expect(o.again).toEqual(o.filled);
    expect(o.shownAfter).toBe(o.shownBefore);
  });

  it("공시 5/20 · 6/10 채움 → 공시일 당일 5/20은 안내 없음 · 5/19로 옮기면 안내(다시 조회하면 2024년분)", async () => {
    const same = await fillMoveRequery(ROWS("2025-05-20"), "2025-06-10", "2025-05-20", "auto");
    expect(same.stale).toBe(false);
    expect(same.again).toEqual(same.filled);
    const before = await fillMoveRequery(ROWS("2025-05-20"), "2025-06-10", "2025-05-19", "auto");
    expect(before.stale).toBe(true);
    expect(before.again).toEqual({ v: "1000", year: "2024" });
  });

  it("당해분 확인 조회(probe)가 다른 해 분이어도 채운 값이 옮긴 해 분이면 그 공시일로 판정 — 2026-03-01(2025년분·2026 probe) → 2025-05-10", async () => {
    const o = await fillMoveRequery(ROWS("2025-04-30", "2026-04-30"), "2026-03-01", "2025-05-10", "auto");
    expect(o.filled).toEqual({ v: "1100", year: "2025" });
    expect(o.stale).toBe(false);
    expect(o.again).toEqual(o.filled);
  });

  it("수동으로 채운 당해분 → 「↻ 자동」·기준일 이동: 채운 값의 공시일로 판정(종전엔 probe가 없어 안내)", async () => {
    // 2025-05-10(추천 2024)에서 수동 2025(공시 4/30) → 5/15로 옮기고 「↻ 자동」 — 적용 2025년분 · 안내 없음
    const o = await fillMoveRequery(ROWS("2025-04-30"), "2025-05-10", "2025-05-15", "manualFill→auto");
    expect(o.filled).toEqual({ v: "1100", year: "2025" });
    expect(o.stale).toBe(false);
    expect(o.again).toEqual(o.filled);
    expect(o.shownBefore).toBe("2025년 (자동)");
  });

  it("공시일을 모르면 종전대로 안내 — 2025-12-31 채움(2025년분) → 2026-05-10(2026년분 공시일 모름)", async () => {
    const o = await fillMoveRequery(ROWS("2025-04-30", "2026-04-30"), "2025-12-31", "2026-05-10", "auto");
    expect(o.filled.year).toBe("2025");
    expect(o.stale).toBe(true);
    expect(o.again).toEqual({ v: "1200", year: "2026" });
  });

  it("fixedYear 칸은 기준일이 바뀌어도 고정 연도라 안내 없음(종전과 같다)", async () => {
    stubFetch(ROWS("2025-04-30"));
    const onFill = vi.fn();
    const view = render(<Harness referenceDate="2025-06-01" onFill={onFill} fixedYear={2001} />);
    stubFetch({ "2001": { price: 50, year: "2001", announcedDate: "2001-06-30" } });
    await lookup();
    expect(onFill).toHaveBeenCalledTimes(1);
    view.rerender(<Harness referenceDate="2025-05-10" onFill={onFill} fixedYear={2001} />);
    expect(staleNotice()).toBe(false);
    expect(trigger()).toBe("2001년 (기준)");
    expect(info()).toContain("2001년분");
  });
});

// ── 격자 오라클 ──────────────────────────────────────────────────────────────

const N25 = ["2025-04-30", "2025-05-20", "2025-05-31", "2025-06-20"];
const N26: (string | null)[] = ["2026-04-30", null];
const FILLS = ["2025-03-01", "2025-05-10", "2025-05-20", "2025-06-01", "2025-06-05", "2025-07-01", "2026-03-01", "2026-05-10"];
const MOVES = [
  "2025-01-10", "2025-04-30", "2025-05-15", "2025-05-19", "2025-05-20", "2025-05-25", "2025-05-30",
  "2025-06-10", "2025-12-31", "2024-12-31", "2026-03-01", "2026-05-10", "2026-07-01",
];
const MODES: Mode[] = ["auto", "manualFill→auto", "manualFill→manual", "autoFill→manual"];

describe("(L2) 격자 오라클 — 안내 없음 ⇒ 다시 조회해도 같은 연도·값(놓침 0)", () => {
  for (const mode of MODES) {
    it(`${mode} · 공시일 ${N25.length}×${N26.length} × 채운 날 ${FILLS.length} × 옮긴 날 ${MOVES.length}`, async () => {
      let cases = 0;
      let skipped = 0;
      let requeryFailed = 0;
      /** 다시 조회가 실패(그 연도 행 없음)했는데 안내도 없던 칸 — 오라클로 판정할 수 없어 따로 센다 */
      const requeryFailedNoNotice: string[] = [];
      const fn: string[] = [];
      const fp: string[] = [];
      const fpSameYearKnown: string[] = [];
      const shownMismatch: string[] = [];
      for (const n25 of N25) {
        for (const n26 of N26) {
          for (const f of FILLS) {
            for (const m of MOVES) {
              if (m === f) continue;
              const o = await fillMoveRequery(ROWS(n25, n26), f, m, mode);
              const key = `${n25}/${n26 ?? "-"} ${f}→${m}`;
              if (o.skipped) { skipped++; continue; }
              cases++;
              if (!o.again) {
                requeryFailed++;
                if (!o.stale) requeryFailedNoNotice.push(key);
                continue;
              }
              const same = o.again.v === o.filled.v && o.again.year === o.filled.year;
              if (!o.stale && !same) fn.push(`${key} 채움 ${o.filled.year} → 다시 ${o.again.year}`);
              if (o.stale && same) {
                fp.push(key);
                // 채운 값이 옮긴 해 분이고 그 공시일 ≤ 옮긴 날 — 이 PR이 없앤 오안내 갈래(자동 모드)
                if (mode !== "manualFill→manual" && mode !== "autoFill→manual" && o.filled.year === m.slice(0, 4) && n25.replace(/-/g, "") <= m.replace(/-/g, "") && m.startsWith("2025")) {
                  fpSameYearKnown.push(key);
                }
              }
              if (!o.stale && same && o.shownBefore !== o.shownAfter) shownMismatch.push(`${key} ${o.shownBefore} ≠ ${o.shownAfter}`);
            }
          }
        }
      }
      console.info(`[L2 ${mode}] 판정 ${cases} · 채움 실패 ${skipped} · 다시 조회 실패 ${requeryFailed}(그중 안내 없음 ${requeryFailedNoNotice.length}) · 놓침(FN) ${fn.length} · 불필요 안내(FP) ${fp.length} · 그중 확인된 같은 해 ${fpSameYearKnown.length} · 연도 칸 표시 불일치 ${shownMismatch.length}`);
      expect(fn).toEqual([]);
      expect(fpSameYearKnown).toEqual([]);
      expect(shownMismatch).toEqual([]);
    }, 120_000);
  }
});
