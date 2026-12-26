/**
 * anchor — SR1225-44 (사용자 결정 17): 세컨드홈 후보보다 나중에, 양도 주택보다 먼저 취득해 §155① 경위 질문이 닫힌 행에는 **세컨드홈 비교 전용 칸**
 * (분양권·조합원입주권으로 취득했는지 · 권리 취득일)을 이 경우에만 연다. 「일반 취득」이면 「권리 취득일을 확인하세요」 고지가 사라지고,
 * 권리 취득일을 적으면 그 날로 비교한다(「소득세법 시행령」 §167의3①12호 다목 2) · 라목 2) 괄호). 판정 메뉴 · 다건도 같다.
 * §155① 경위 칸(`rosterOriginQuestionOpen` · `acquisitionOrigin`)의 노출 술어와 값은 바꾸지 않는다 — 두 칸의 값이 서로 새지 않는지 본다.
 *
 * 공통 시료(VR-11과 같다): 강남 양도 주택 2026-08-01 취득 · 2028-09-18 양도(20억) · 삼척 후보 c(2026-03-01) · 삼척 비교 주택 p(2026-06-01 · 공시 2.5억 —
 * 양도 주택보다 먼저 취득해 경위 질문이 닫힌다). c가 빠지면 767,728,500, 산입되면 1,141,178,500.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => actual.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
}));

import { buildPropertyPayload } from "@/lib/calc/multi-transfer-property-payload";
import { secondHomeCompareQuestionOpen } from "@/lib/calc/second-home-compare-question";
import { calcForm, menuForm, runCalc, runMenu, secondHome, GUMI, SAMCHEOK } from "./_helpers/sr1225-twelve-ho-forms";
import type { Obj } from "./_helpers/sr1225-twelve-ho-forms";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";

const LATE = { transferDate: "2028-09-18", price: "2000000000", asset: { acquisitionDate: "2026-08-01", fixedAcquisitionPrice: "300000000" } };
const ONE = 767_728_500;
const TWO = 1_141_178_500;
const RIGHT_DATE_UNKNOWN = /권리 취득일이 비교 기준입니다\. 권리 취득일을 확인하세요/;

const cand = (o: Obj = {}) => secondHome("c", SAMCHEOK, o);
const p = (o: Obj = {}) => secondHome("p", SAMCHEOK, { officialPrice: "250000000", acquisitionOfficialPrice: "", acquisitionDate: "2026-06-01", ...o });
const calc = (o: Obj, c: Obj = {}) => runCalc(calcForm({ ...LATE, houses: [cand(c), p(o)] }));
const cExcluded = (r: { excluded: string[] }) => r.excluded.includes("c:population_decline_second_home");
const rowOf = (body: { houses?: Obj[] }, id = "p") => (body.houses ?? []).find((h) => h.id === id)!;
const unknownCount = (r: { notices: string[] }) => r.notices.filter((n) => RIGHT_DATE_UNKNOWN.test(n)).length;
const RIGHT_2024 = { secondHomeCompareRightOrigin: "right", secondHomeCompareRightDate: "2024-01-01" };

describe("SR1225-44 세컨드홈 비교 전용 칸 — 경위 질문이 닫힌 행(결정 17)", () => {
  it("SC-1 권리로 취득 · 권리 취득일 2024-01-01 — 그 날로 비교해 후보 불성립(767,728,500 → 1,141,178,500) · 판정 메뉴 같음", async () => {
    const r = await calc(RIGHT_2024);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, false]);
    expect(rowOf(r.body)).toMatchObject({ supplyingRightAcquisitionDate: "2024-01-01" });
    expect(rowOf(r.body)).not.toHaveProperty("acquiredViaRightUnconfirmed");
    expect(unknownCount(r)).toBe(0);
    const m = await runMenu(menuForm({ ...LATE, houses: [cand(), p(RIGHT_2024)] }));
    expect([m.effectiveHouseCount, cExcluded(m)]).toEqual([2, false]);
  });

  it("SC-2 일반 취득 — 「권리 취득일을 확인하세요」 고지가 사라진다(세액 767,728,500 그대로) · 판정 메뉴 같음", async () => {
    const r = await calc({ secondHomeCompareRightOrigin: "general" });
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([1, ONE, true]);
    expect(unknownCount(r)).toBe(0);
    expect(rowOf(r.body)).not.toHaveProperty("acquiredViaRightUnconfirmed");
    const m = await runMenu(menuForm({ ...LATE, houses: [cand(), p({ secondHomeCompareRightOrigin: "general" })] }));
    expect([m.effectiveHouseCount, cExcluded(m), unknownCount(m)]).toEqual([1, true, 0]);
  });

  it("SC-3 모름 · 미답 · 권리 취득일 없음 · 권리 취득일이 행 취득일보다 늦음 — 특례 유지 + 확인 필요 1건(결정 Q-24 (가))", async () => {
    for (const o of [{ secondHomeCompareRightOrigin: "unknown" }, {}, { secondHomeCompareRightOrigin: "right" }, { secondHomeCompareRightOrigin: "right", secondHomeCompareRightDate: "2026-07-01" }]) {
      const r = await calc(o);
      expect([r.effectiveHouseCount, r.totalTax, cExcluded(r), unknownCount(r)], JSON.stringify(o)).toEqual([1, ONE, true, 1]);
    }
  });

  it("SC-4 권리 취득일 2026-04-01(후보보다 늦다) — 특례 유지 · 고지 없음", async () => {
    const r = await calc({ secondHomeCompareRightOrigin: "right", secondHomeCompareRightDate: "2026-04-01" });
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r), unknownCount(r)]).toEqual([1, ONE, true, 0]);
  });

  it("SC-5 다건(합산 계산) — 명부 행이 단건과 같다", async () => {
    const f = calcForm({ ...LATE, houses: [cand(), p(RIGHT_2024)] });
    const single = await runCalc(f);
    const body = JSON.parse(JSON.stringify(buildPropertyPayload(f))) as { houses: Obj[] };
    expect(rowOf(body)).toEqual(rowOf(single.body));
  });
});

describe("SR1225-44 전용 칸의 노출 · 남은 값 · §155① 경위 칸과 섞이지 않음", () => {
  const owned = (rows: Obj[]) => rows as unknown as HouseEntry[];

  it("SC-6 노출 술어 — 경위 질문이 닫히고 더 먼저 취득한 세컨드홈 후보가 있을 때만", () => {
    const rows = owned([cand(), p()]);
    expect(secondHomeCompareQuestionOpen(rows[1], rows, false)).toBe(true);
    // 경위 질문이 열린 행(§155① 신규 주택 후보)은 그 칸을 쓴다
    expect(secondHomeCompareQuestionOpen(rows[1], rows, true)).toBe(false);
    // 후보가 이 행보다 늦으면 · 후보가 목록 밖 주소(구미)이면 · 2026.1.1. 전 취득이면 닫는다
    expect(secondHomeCompareQuestionOpen(rows[1], owned([cand({ acquisitionDate: "2026-07-01" }), p()]), false)).toBe(false);
    expect(secondHomeCompareQuestionOpen(rows[1], owned([cand({ regionCode: GUMI, isPopulationDeclineArea: true }), p()]), false)).toBe(false);
    expect(secondHomeCompareQuestionOpen(rows[1], owned([cand({ acquisitionDate: "2025-12-31" }), p()]), false)).toBe(false);
  });

  it("SC-7 칸이 닫힌 뒤 남은 값은 싣지 않는다 — 후보를 구미(목록 밖)로 바꾸면 종전 닫힌 행 규칙(2026.1.2. 이후 취득 → 「모름」 표지)만", async () => {
    const r = await calc(RIGHT_2024, { regionCode: GUMI });
    expect(rowOf(r.body)).not.toHaveProperty("supplyingRightAcquisitionDate");
    expect(rowOf(r.body)).toMatchObject({ acquiredViaRightUnconfirmed: true });
  });

  it("SC-8 경위 질문이 열린 행에 남은 전용 칸 값은 싣지 않는다 — 양도 주택을 2026-01-01 취득으로 바꾸면 p는 §155① 경위 칸을 쓴다", async () => {
    const EARLY = { ...LATE, asset: { ...LATE.asset, acquisitionDate: "2026-01-01" } };
    const withStale = await runCalc(calcForm({ ...EARLY, houses: [cand(), p({ acquisitionOrigin: "general", ...RIGHT_2024 })] }));
    const clean = await runCalc(calcForm({ ...EARLY, houses: [cand(), p({ acquisitionOrigin: "general" })] }));
    expect(rowOf(withStale.body)).toEqual(rowOf(clean.body));
    expect(withStale.totalTax).toBe(clean.totalTax);
  });

  it("SC-9 전용 칸 값은 §155① 경위 사실로 새지 않는다 — 닫힌 행의 본문은 전용 칸 사실 말고는 없을 때와 같다", async () => {
    const withField = rowOf((await calc(RIGHT_2024)).body);
    const without = rowOf((await calc({ secondHomeCompareRightOrigin: "general" })).body);
    const { supplyingRightAcquisitionDate, ...rest } = withField;
    expect(supplyingRightAcquisitionDate).toBe("2024-01-01");
    expect(rest).toEqual(without);
    for (const k of ["predecessorHouseAcquisitionDate", "originalMemberHouseAcquisitionDate", "originalMemberNonHouse"]) expect(withField).not.toHaveProperty(k);
  });
});

describe("SR1225-44 전용 칸이 열린 행 — 닫힌 §155① 경위 칸에 남은 값과 섞이지 않음(A3F-1) · 원조합원 상가·토지 출자(A3F-2)", () => {
  const HIDDEN = [
    { acquisitionOrigin: "self_rebuild", rightAcquisitionDate: "2010-01-01" },
    { acquisitionOrigin: "original_member_house", rightAcquisitionDate: "2010-01-01" },
  ];

  it("SC-10 「일반 취득」 — 닫힌 경위 칸에 남은 자가 재건축·원조합원 기존주택 취득일(2010-01-01)로 비교하지 않는다(767,728,500 그대로) · 판정 메뉴 같음", async () => {
    for (const hidden of HIDDEN) {
      const o = { ...hidden, secondHomeCompareRightOrigin: "general" };
      const r = await calc(o);
      expect([r.effectiveHouseCount, r.totalTax, cExcluded(r), unknownCount(r)], JSON.stringify(hidden)).toEqual([1, ONE, true, 0]);
      // §155① 경로가 읽는 종전 주택 취득일은 그대로 싣는다 — 12호 비교만 전용 칸의 답을 읽는다
      expect(rowOf(r.body)).toMatchObject({ predecessorHouseAcquisitionDate: "2010-01-01", secondHomeCompareAnswerOnly: true });
      const m = await runMenu(menuForm({ ...LATE, houses: [cand(), p(o)] }));
      expect([m.effectiveHouseCount, cExcluded(m)], JSON.stringify(hidden)).toEqual([1, true]);
    }
  });

  it("SC-11 전용 칸에서 기존주택 취득일을 권리 취득일로 적으면 그 날로 비교한다(1,141,178,500) — 닫힌 경위 칸 값과 무관", async () => {
    for (const hidden of [{}, ...HIDDEN]) {
      const r = await calc({ ...hidden, secondHomeCompareRightOrigin: "right", secondHomeCompareRightDate: "2010-01-01" });
      expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)], JSON.stringify(hidden)).toEqual([2, TWO, false]);
    }
  });

  it("SC-12 상가·토지 출자 원조합원 — 전용 칸과 열린 경위 칸의 결론 · 고지가 같다(인가일이 후보보다 늦음 → 특례 유지 + 확인 필요 1건 · 이르면 불성립)", async () => {
    const OPEN = { ...LATE, asset: { ...LATE.asset, acquisitionDate: "2026-01-05" } };
    for (const [date, expected] of [
      ["2026-04-01", [1, ONE, true, 1]],
      ["2024-01-01", [2, TWO, false, 0]],
      [undefined, [1, ONE, true, 1]],
    ] as const) {
      const field = await calc({ secondHomeCompareRightOrigin: "member_non_house", secondHomeCompareRightDate: date });
      const open = await runCalc(calcForm({ ...OPEN, houses: [cand(), p({ acquisitionOrigin: "original_member_non_house", rightAcquisitionDate: date })] }));
      expect([field.effectiveHouseCount, field.totalTax, cExcluded(field), unknownCount(field)], `전용 칸 ${date}`).toEqual(expected);
      expect([open.effectiveHouseCount, open.totalTax, cExcluded(open), unknownCount(open)], `경위 칸 ${date}`).toEqual(expected);
    }
  });
});
