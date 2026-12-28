/**
 * anchor — SR1225-98 · SR1225-137: 세컨드홈(「소득세법 시행령」 §167의3①12호 다목 2) · 라목 2))의 「해당 주택 취득 전에 보유한 주택」 비교.
 *
 * - SR1225-98(결정 Q-44 (가)): 같은 날 취득한 같은 시·군·구 주택은 지금처럼 특례 불성립 — 문구만 「취득 전 보유 여부 확인 필요」로 바꾼다.
 * - SR1225-137(결정 Q-53 (가) · 추가 결정 2): 비교할 주소가 없으면 특례 불성립(주택 수 산입) + 확인 필요. 다만 다름이 확정되면 예외 —
 *   (1) 두 집의 지역 구분(지역기준 · 가액기준)이 겹치지 않거나, (2) 후보 주소가 없고 비교 주택의 시·군·구가 후보 취득일 현재
 *   인구감소지역·관심지역 목록 밖일 때(후보는 목록 안에 있어야 이 특례를 받는다). 비교할 주택 · 권리가 없으면 고지하지 않는다.
 *
 * 공통 시료: 강남 주택(2014-11-01 취득 3억 → 20억) · 2026-09-18 양도 · 후보 c(2026-03-01 취득 · 4억).
 * 후보가 빠지고 비교 주택만 산입 = 2주택 1,141,178,500, 둘 다 산입 = 3주택 1,327,903,500. 금액은 지방소득세 포함.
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

import { calcForm, menuForm, presaleRight, row, runCalc, runMenu, secondHome, GOSEONG, GUMI, HAEUNDAE, SAMCHEOK } from "./_helpers/sr1225-twelve-ho-forms";
import type { Obj } from "./_helpers/sr1225-twelve-ho-forms";

const T = { transferDate: "2026-09-18", price: "2000000000", asset: { acquisitionDate: "2014-11-01", fixedAcquisitionPrice: "300000000" } };
const TWO = 1_141_178_500;
const THREE = 1_327_903_500;
const SAME_DAY = /같은 날 취득한 같은 시·군·구 주택이 있습니다\. 취득 전부터 보유했는지 확인이 필요합니다/;
const NO_ADDRESS = /같은 시·군·구에 있는지 주소가 없어 확인하지 못했습니다/;
const OLD_UNVERIFIED = /주소\(시·군·구\) 미입력으로/;

const calc = (houses: Obj[], rights: Obj[] = []) => runCalc(calcForm({ ...T, houses, rights }));
const cExcluded = (r: { excluded: string[] }) => r.excluded.includes("c:population_decline_second_home");
/** 판정 메뉴 본문(`property.houses`)의 양도 주택 행 */
const menuSelling = (m: { body: unknown }) => ((m.body as { property: { houses?: Obj[] } }).property.houses ?? []).find((h) => h.id === "selling");
const noticeCount = (r: { notices: string[] }, re: RegExp) => r.notices.filter((n) => re.test(n)).length;
/** 2019-07-01 취득한 비교 주택(후보 취득 전 보유) — 공시 4억이라 1호(3억 이하)로 빠지지 않는다 */
const old = (o: Obj = {}) => secondHome("p", GOSEONG, { acquisitionDate: "2019-07-01", acquisitionOfficialPrice: "", ...o });
/** 주소 없는 후보 — 유형은 고른다(SR1225-46) */
const codeless = () => secondHome("c", "", { isPopulationDeclineArea: true, populationAreaType: "decline" });

describe("SR1225-98 같은 날 취득", () => {
  it("SD-1 고성 두 집 같은 날(2026-03-10) — 둘 다 불성립(지금과 같다) · 문구는 「확인 필요」", async () => {
    const houses = [secondHome("c", GOSEONG, { acquisitionDate: "2026-03-10" }), secondHome("p", GOSEONG, { acquisitionDate: "2026-03-10" })];
    const r = await calc(houses);
    expect([r.effectiveHouseCount, r.totalTax]).toEqual([3, THREE]);
    expect(noticeCount(r, SAME_DAY)).toBe(2);
    expect(r.notices.join("\n")).not.toMatch(/취득 전 보유한 동일 시·군·구 주택이 있어/);
    const m = await runMenu(menuForm({ ...T, houses }));
    expect(m.effectiveHouseCount).toBe(3);
  });

  it("SD-2 (대조) 다음 날 취득 — 앞 집만 특례", async () => {
    const r = await calc([secondHome("c", GOSEONG, { acquisitionDate: "2026-03-10" }), secondHome("p", GOSEONG, { acquisitionDate: "2026-03-11" })]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, true]);
    expect(noticeCount(r, SAME_DAY)).toBe(0);
  });
});

describe("SR1225-137 비교할 주소가 없으면 불성립 + 확인 필요", () => {
  it("AD-1 (대조) 두 집 주소 있음 · 같은 군 — 불성립", async () => {
    const r = await calc([secondHome("c", GOSEONG), old()]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([3, THREE, false]);
  });

  it("AD-2 후보 주소 없음 · 비교 주택은 삼척(목록 안) — 산입 + 확인 필요", async () => {
    const r = await calc([codeless(), old({ regionCode: SAMCHEOK })]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([3, THREE, false]);
    expect(noticeCount(r, NO_ADDRESS)).toBe(1);
    // SR1225-44 (A3-V8) — 코드가 없는 쪽은 후보 자신이다
    expect(r.notices.find((n) => NO_ADDRESS.test(n))).toContain("소재지 법정동 코드가 없는 주택: 보유 주택(2026-03-01 취득))");
    expect(r.notices.join("\n")).not.toMatch(OLD_UNVERIFIED);
  });

  it("AD-3 후보 주소 없음 · 비교 주택은 부산 해운대(목록 밖) — 다른 시·군·구로 확정 · 고지 없음", async () => {
    const r = await calc([codeless(), row("p", { regionCode: HAEUNDAE })]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, true]);
    expect(noticeCount(r, NO_ADDRESS)).toBe(0);
    expect(r.notices.join("\n")).not.toMatch(OLD_UNVERIFIED);
  });

  it("AD-3b 후보 주소 없음 · 비교 주택은 구미(가액기준 · 목록 밖) — 지역 구분은 겹치지만 목록 밖이라 다른 시·군·구로 확정 · 고지 없음", async () => {
    // 지역 구분 불일치(첫째 규칙)로는 갈리지 않는 시료 — 둘째 규칙(후보 취득일 현재 목록 밖)만 이 결론을 낸다.
    const r = await calc([codeless(), old({ regionCode: GUMI })]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, true]);
    expect(noticeCount(r, NO_ADDRESS)).toBe(0);
  });

  it("AD-4 비교 주택 주소 없음 · 「그 외 지방」 — 산입 + 확인 필요", async () => {
    const r = await calc([secondHome("c", GOSEONG), old({ regionCode: "" })]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([3, THREE, false]);
    expect(noticeCount(r, NO_ADDRESS)).toBe(1);
    const m = await runMenu(menuForm({ ...T, houses: [secondHome("c", GOSEONG), old({ regionCode: "" })] }));
    expect(m.effectiveHouseCount).toBe(3);
    expect(m.notices.join("\n")).toMatch(NO_ADDRESS);
  });

  it("AD-5 비교 주택 주소 없음 · 「수도권·광역시·세종」 — 지역 구분이 겹치지 않아 다름 확정 · 고지 없음", async () => {
    const r = await calc([secondHome("c", GOSEONG), old({ regionCode: "", region: "capital" })]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, true]);
    expect(noticeCount(r, NO_ADDRESS)).toBe(0);
  });

  it("AD-6 AD-4에서 비교 주택이 1.9억(주택 수에서 빠지는 1호 주택) — 그래도 「취득 전 보유 주택」이라 산입", async () => {
    const r = await calc([secondHome("c", GOSEONG), old({ regionCode: "", officialPrice: "190000000" })]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([2, TWO, false]);
    expect(noticeCount(r, NO_ADDRESS)).toBe(1);
  });

  it("AD-7 후보 말고 다른 주택 없음 · 후보 주소 없음 — 비교할 것이 없어 고지 없음", async () => {
    const r = await calc([codeless()]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([1, 204_355_800, true]);
    expect(noticeCount(r, NO_ADDRESS)).toBe(0);
    expect(r.notices.join("\n")).not.toMatch(OLD_UNVERIFIED);
  });

  it("AD-8 비교 권리(분양권 · 2023-01-01) 주소 없음 · 「그 외 지방」 — 산입 + 확인 필요", async () => {
    const r = await calc([secondHome("c", GOSEONG)], [presaleRight("a")]);
    expect([r.effectiveHouseCount, r.totalTax, cExcluded(r)]).toEqual([3, THREE, false]);
    expect(noticeCount(r, NO_ADDRESS)).toBe(1);
    // SR1225-44 (A3-V8) — 코드가 없는 쪽은 분양권 a다
    expect(r.notices.find((n) => NO_ADDRESS.test(n))).toContain("소재지 법정동 코드가 없는 주택: 분양권(2023-01-01 취득))");
  });

  it("AD-9 양도 주택 주소 없음(판정 메뉴) — 기본값 지역 구분으로 다름을 확정하지 않는다 · 산입 + 확인 필요", async () => {
    // 양도 주택의 지역 구분은 주소가 없으면 기본값(지역기준)이다 — 입력된 사실이 아니라 첫째 규칙(지역 구분 불일치)에 쓰지 않는다.
    const noAddr = { asset: { ...T.asset, regionCode: "", addressJibun: "" } };
    const m = await runMenu(menuForm({ ...T, ...noAddr, houses: [secondHome("c", SAMCHEOK)] }));
    expect([m.effectiveHouseCount, cExcluded(m)]).toEqual([2, false]);
    expect(noticeCount(m, NO_ADDRESS)).toBe(1);
    expect(menuSelling(m)).toMatchObject({ regionAssumed: true });
    // 계산기도 ⑧을 지나는 「입력한 주소 그대로 사용」(소재지 글자만 · 법정동 코드 없음)이면 같은 판정이다
    const typed = await runCalc(calcForm({ ...T, asset: { ...T.asset, regionCode: "" }, houses: [secondHome("c", SAMCHEOK)] }));
    // SR1225-44 (A3-V8) — 세액까지 고정한다. c가 산입돼 2주택이지만 일시적 2주택(§167의10①15호 — c가 2026-03-01 신규 취득)으로
    //   중과가 배제돼 1주택일 때(AD-7)와 같은 204,355,800이다(관측: 중과 배제 사유 temporary_two_house).
    expect([typed.effectiveHouseCount, cExcluded(typed), typed.totalTax]).toEqual([2, false, 204_355_800]);
    expect(noticeCount(typed, NO_ADDRESS)).toBe(1);
    // SR1225-44 (A3-V8) — 고지는 법정동 코드가 없는 주택(양도 주택)을 밝히고, 주소 검색으로 소재지를 골라야 다시 판정됨을 알린다
    for (const r of [m, typed]) {
      const n = r.notices.find((x) => NO_ADDRESS.test(x))!;
      expect(n).toContain("소재지 법정동 코드가 없는 주택: 양도 주택");
      expect(n).toContain("주소 검색으로 소재지를 고르면 다시 판정합니다");
      expect(n).not.toContain("selling");
    }
    // 대조: 양도 주택 주소(강남)가 있으면 코드로 다른 시·군·구가 확정된다
    const withAddr = await runMenu(menuForm({ ...T, houses: [secondHome("c", SAMCHEOK)] }));
    expect([withAddr.effectiveHouseCount, cExcluded(withAddr)]).toEqual([1, true]);
    expect(noticeCount(withAddr, NO_ADDRESS)).toBe(0);
    expect(menuSelling(withAddr)).not.toHaveProperty("regionAssumed");
  });
});
