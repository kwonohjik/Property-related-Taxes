/**
 * anchor — SR1225-105 · SR1225-46: 인구감소지역·관심지역 세컨드홈(「소득세법 시행령」 §167의3①12호 다·라목)의 지역 판정.
 *
 * - SR1225-105(결정 Q-45 (가) · 추가 결정 2 (나)): 법정동 코드가 있으면 고시(취득일 현재 인구감소지역·관심지역 목록)가 정한다.
 *   목록에서 찾으면 그 유형(다목 9억 · 라목 4억)을 쓰고, 목록에 없으면 대상이 아니다 — ④ 토글 · 유형 라디오를 입력대로 인정하지 않는다.
 * - SR1225-46(결정 Q-26 (나)): 코드가 없어 유형을 모르면(토글만 켬) 특례를 적용하지 않고 확인 필요를 단다.
 *
 * 공통 시료: 강남 주택(2015-01-01 취득 5억) + 서초 일반 주택(G) + 후보(c · 2026-03-01 취득) · 2026-09-01 양도.
 * 12억 양도: 후보가 빠지면 2주택 436,161,000, 산입되면 3주택 512,886,000.
 * 15억 양도(6억 후보): 빠지면 640,761,000, 산입되면 750,486,000. 금액은 지방소득세 포함.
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

import { calcForm, menuForm, row, runCalc, runMenu, secondHome, GUMI, SAMCHEOK, TONGYEONG, YEONGDO } from "./_helpers/sr1225-twelve-ho-forms";
import type { Obj } from "./_helpers/sr1225-twelve-ho-forms";

const T12 = { transferDate: "2026-09-01", price: "1200000000", asset: { acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "500000000" } };
const T15 = { ...T12, price: "1500000000" };
const P3: Obj = { acquisitionOfficialPrice: "300000000", officialPrice: "400000000" };
const P6: Obj = { acquisitionOfficialPrice: "600000000", officialPrice: "600000000" };
const TYPE_UNKNOWN = /인구감소지역인지 인구감소관심지역인지 확인되지 않아 세컨드홈 특례를 적용하지 않았습니다/;

const calc = (base: typeof T12, c: Obj) => runCalc(calcForm({ ...base, houses: [row("G"), c] }));
const menu = (base: typeof T12, c: Obj) => runMenu(menuForm({ ...base, houses: [row("G"), c] }));
const counted = (r: { excluded: string[] }) => !r.excluded.includes("c:population_decline_second_home");

describe("SR1225-105 코드가 있으면 고시 판정이 토글 · 유형 라디오보다 먼저다", () => {
  it("TY-1 부산 영도구(광역시 자치구) · 토글만 — 대상 아님 · 고지 없음", async () => {
    const r = await calc(T12, secondHome("c", YEONGDO, { ...P3, isPopulationDeclineArea: true }));
    expect([r.effectiveHouseCount, r.totalTax, counted(r)]).toEqual([3, 512_886_000, true]);
    expect(r.notices.join("\n")).not.toMatch(TYPE_UNKNOWN);
  });

  it("TY-2 경북 구미시(목록 밖) · 토글만 — 대상 아님(추가 결정 2)", async () => {
    const c = secondHome("c", GUMI, { ...P3, isPopulationDeclineArea: true });
    const r = await calc(T12, c);
    expect([r.effectiveHouseCount, r.totalTax, counted(r)]).toEqual([3, 512_886_000, true]);
    expect(r.notices.join("\n")).not.toMatch(TYPE_UNKNOWN);
    // 다주택 중과 판정 메뉴도 같은 술어
    const m = await menu(T12, c);
    expect([m.effectiveHouseCount, counted(m)]).toEqual([3, true]);
  });

  it("TY-3 구미시 · 토글 + 라목 선택 — 라디오도 고시를 덮지 못한다(436,161,000 → 512,886,000)", async () => {
    const r = await calc(T12, secondHome("c", GUMI, { ...P3, isPopulationDeclineArea: true, populationAreaType: "interest" }));
    expect([r.effectiveHouseCount, r.totalTax, counted(r)]).toEqual([3, 512_886_000, true]);
  });

  it("TY-4 삼척시 6억 · 토글 + 라목 선택 — 고시는 다목(9억)이라 빠진다", async () => {
    const r = await calc(T15, secondHome("c", SAMCHEOK, { ...P6, isPopulationDeclineArea: true, populationAreaType: "interest" }));
    expect([r.effectiveHouseCount, r.totalTax, counted(r)]).toEqual([2, 640_761_000, false]);
  });

  it("TY-5 통영시 6억 · 토글 + 다목 선택 — 취득일(2026-03-01) 고시는 라목(4억)이라 산입", async () => {
    const r = await calc(T15, secondHome("c", TONGYEONG, { ...P6, isPopulationDeclineArea: true, populationAreaType: "decline" }));
    expect([r.effectiveHouseCount, r.totalTax, counted(r)]).toEqual([3, 750_486_000, true]);
  });

  it("(대조) 삼척시 6억 · 손대지 않음 — 고시 다목으로 빠진다", async () => {
    const r = await calc(T15, secondHome("c", SAMCHEOK, P6));
    expect([r.effectiveHouseCount, r.totalTax, counted(r)]).toEqual([2, 640_761_000, false]);
  });
});

describe("SR1225-46 코드 없이 유형을 모르면 불성립 + 확인 필요", () => {
  const codeless = (o: Obj = {}) => secondHome("c", "", { ...P3, isPopulationDeclineArea: true, ...o });

  it("TY-6 주소 없음 · 토글만 — 산입 + 확인 필요(436,161,000 → 512,886,000)", async () => {
    const r = await calc(T12, codeless());
    expect([r.effectiveHouseCount, r.totalTax, counted(r)]).toEqual([3, 512_886_000, true]);
    expect(r.notices.filter((n) => TYPE_UNKNOWN.test(n))).toHaveLength(1);
    // SR1225-44 (A3-V8) — 법정동 코드가 필요함이 드러나게: 주소 글자가 아니라 주소 검색으로 고른다
    expect(r.notices.find((n) => TYPE_UNKNOWN.test(n))).toContain("주소 검색으로 소재지를 고르거나 지역 유형을 고르세요");
    const m = await menu(T12, codeless());
    expect([m.effectiveHouseCount, counted(m)]).toEqual([3, true]);
    expect(m.notices.join("\n")).toMatch(TYPE_UNKNOWN);
  });

  it("TY-7 (대조) 주소 없음 · 토글 + 다목 선택 — 입력대로 빠진다", async () => {
    const r = await calc(T12, codeless({ populationAreaType: "decline" }));
    expect([r.effectiveHouseCount, r.totalTax, counted(r)]).toEqual([2, 436_161_000, false]);
    expect(r.notices.join("\n")).not.toMatch(TYPE_UNKNOWN);
  });
});
