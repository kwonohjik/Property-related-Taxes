/**
 * 비사업용 토지 수입금액비율 당해 토지가액 자동조회 — 양도시 토지 공시지가 칸과 같은 당해분 재조회 anchor.
 * 사용자 결정 2026-11-30(결정 5를 남은 같은 패턴 경로에 적용).
 *
 * 「소득세법 시행령」 §168의11④ 「당해 과세기간의 토지가액」 = 당해 과세기간 종료일(과세기간 중에 양도한 경우에는 양도일)의
 * 기준시가 — 토지 기준시가는 개별공시지가(「소득세법」 §99①1호가)이고, 새로운 기준시가가 고시되기 전에 양도하면 직전의
 * 기준시가에 의하므로(「소득세법 시행령」 §164③) 양도일 현재 공시된 개별공시지가다.
 * `NblLandValueAutoFetchButton`은 같은 양도일의 양도시 토지 공시지가 칸(`LandPriceLookupField` 자동 모드)과 같은 판정
 * (`currentYearNoticeDate`·`isNoticeAfterReference`)으로 당해분을 고른다. 직전 토지가액(직전 과세기간 종료일 = 전년 12.31.
 * 기준시가)은 양도일과 무관해 옮기지 않는다.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { NblLandValueAutoFetchButton } from "@/components/calc/transfer/nbl/NblLandAutoFetch";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Row = { price: number; year: string; announcedDate: string; zoneName?: string };

/** 요청 연도별 응답 — NED 실측처럼 공시일은 대시 형식. 요청 연도를 순서대로 남긴다. */
function stubFetch(rows: Record<string, Row>) {
  const years: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const year = new URL(url, "http://x").searchParams.get("year") ?? "";
    years.push(year);
    const r = rows[year];
    if (!r) return { ok: false, json: async () => ({ error: { message: "없음" } }) };
    return { ok: true, json: async () => ({ priceType: "land_price", message: `${r.year}년분`, ...r }) };
  }));
  return years;
}

const JIBUN = "서울특별시 종로구 청진동 2";

// ── (b) 비사업용 토지 당해·직전 토지가액 ───────────────────────────────────

const N_ROWS = (notice2025: string): Record<string, Row> => ({
  "2024": { price: 1000, year: "2024", announcedDate: "2024-05-31" },
  "2025": { price: 1100, year: "2025", announcedDate: notice2025 },
});

async function runNbl(transferDate: string, rows: Record<string, Row>) {
  const years = stubFetch(rows);
  const onResult = vi.fn();
  render(<NblLandValueAutoFetchButton jibun={JIBUN} area={100} ratio={1} transferDate={transferDate} onResult={onResult} />);
  fireEvent.click(screen.getByRole("button", { name: /토지가액 자동조회/ }));
  await waitFor(() => expect(onResult).toHaveBeenCalled());
  cleanup();
  return { args: onResult.mock.calls[0] as [string, string], years };
}

describe("(B1) NblLandValueAutoFetchButton — 당해 토지가액 = 양도일 현재 공시된 공시지가(당해분 재조회)", () => {
  it("2025-05-10 양도 · 2025년분 공시일 4/30 → 당해 2025년분(110,000) · 직전 2024년분(100,000)", async () => {
    const { args } = await runNbl("2025-05-10", N_ROWS("2025-04-30"));
    expect(args).toEqual(["110000", "100000"]);
  });

  it("공시일 당일 양도(2025-04-30) → 당해분", async () => {
    const { args } = await runNbl("2025-04-30", N_ROWS("2025-04-30"));
    expect(args).toEqual(["110000", "100000"]);
  });

  it("양도일이 공시일 전(2025-04-29) → 종전대로 2024년분", async () => {
    const { args } = await runNbl("2025-04-29", N_ROWS("2025-04-30"));
    expect(args).toEqual(["100000", "100000"]);
  });

  it("당해분 공시일 미상(빈 문자열) → 확인 불가라 종전 2024년분", async () => {
    const { args } = await runNbl("2025-05-10", N_ROWS(""));
    expect(args).toEqual(["100000", "100000"]);
  });

  it("당해분 조회 실패 → 종전 2024년분(오류 없이)", async () => {
    const { args } = await runNbl("2025-05-10", { "2024": { price: 1000, year: "2024", announcedDate: "2024-05-31" } });
    expect(args).toEqual(["100000", "100000"]);
  });

  it("6/1 이후 양도는 재조회 없이 종전과 같다(당해 2025 · 직전 2024)", async () => {
    const { args, years } = await runNbl("2025-08-01", N_ROWS("2025-04-30"));
    expect(args).toEqual(["110000", "100000"]);
    expect(years.filter((y) => y === "2025")).toHaveLength(1);
  });
});

describe("(B2) parity — 같은 양도일의 양도시 토지 공시지가 칸(LandPriceLookupField 자동)과 같은 연도·값", () => {
  const notices = ["2025-04-28", "2025-05-30"];
  const dates = ["2025-01-02", "2025-04-27", "2025-04-28", "2025-05-15", "2025-05-29", "2025-05-30", "2025-05-31", "2025-07-01"];
  for (const n of notices) {
    for (const d of dates) {
      it(`공시일 ${n} · 양도일 ${d}`, async () => {
        stubFetch(N_ROWS(n));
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
        cleanup();
        const { args } = await runNbl(d, N_ROWS(n));
        expect(Number(args[0])).toBe(fieldPrice * 100);
      });
    }
  }
});
