/**
 * G3: §23의2①1호 동거연수 계산 — anchor (legacy fallback 경로)
 *
 * 법령: §23의2①1호 "상속개시일부터 소급하여 10년 이상(상속인이 미성년자인 기간은 제외한다) 계속하여"
 *   - 미성년 제외: 2016.1.1. 이후 시행 (교재 §1-2 명시)
 *   - 미성년: 민법 §4 만 19세 미만
 *   - §23의2②: 부득이한 사유(상증령 §20의2) 기간은 동거 인정하되 산입 안 함
 *
 * Phase 4: calcCohabitYears 5인수로 교체 (reasons: CohabitReason[] | undefined, excludedYearsLegacy: number)
 *   - reasons=undefined → legacy fallback (cohabitExcludedYears 수동값 사용)
 *   - reasons=[] 또는 [...] → Phase 4 구조화 배열 경로 (cohabit-reasons.test.ts에서 검증)
 *
 * 계약 C3: echo 필드명 cohabitYears (중첩 객체)
 *   { rawYears, minorYearsDeducted, effectiveYears, meetsRequirement }
 */
import { describe, it, expect } from "vitest";
import { civilAdultDate } from "@/lib/tax-engine/civil-adult-age";
import { calcCohabitYears } from "@/lib/tax-engine/deductions/inheritance-deductions";

describe("G3 §23의2①1호 동거연수 계산 — calcCohabitYears (legacy fallback 경로)", () => {
  // ─── 기본 계산 ─────────────────────────────────────────────
  it("G3-BASIC 13년 동거, 미성년 없음 → effectiveYears=13, meets=true", () => {
    const r = calcCohabitYears("2010-01-01", "2023-01-01", undefined, undefined, 0);
    expect(r.rawYears).toBe(13);
    expect(r.minorYearsDeducted).toBe(0);
    expect(r.effectiveYears).toBe(13);
    expect(r.meetsRequirement).toBe(true);
  });

  it("G3-EXACT-10Y 정확히 10년 → effectiveYears=10, meets=true", () => {
    const r = calcCohabitYears("2013-06-01", "2023-06-01", undefined, undefined, 0);
    expect(r.effectiveYears).toBe(10);
    expect(r.meetsRequirement).toBe(true);
  });

  it("G3-SHORT 8년11개월 → floor=8 < 10, meets=false", () => {
    // 2014-07-01 ~ 2023-06-01 = 8년 11개월 → floor=8
    const r = calcCohabitYears("2014-07-01", "2023-06-01", undefined, undefined, 0);
    expect(r.rawYears).toBe(8);
    expect(r.meetsRequirement).toBe(false);
  });

  it("G3-9Y11M 9년11개월 → floor=9 < 10, meets=false", () => {
    const r = calcCohabitYears("2013-07-02", "2023-06-01", undefined, undefined, 0);
    expect(r.rawYears).toBe(9);
    expect(r.meetsRequirement).toBe(false);
  });

  // ─── 미성년 기간 제외 (2016.1.1.~ 적용) ─────────────────────
  it("G3-MINOR 2005-01-01 동거시작, 2004-01-01 생 → 성인=2023-01-01, effectiveYears=0", () => {
    // adultDate = birthDate + 19년 = 2004-01-01 + 19년 = 2023-01-01
    // effectiveStart = max(cohabitStart=2005-01-01, adultDate=2023-01-01) = 2023-01-01
    // rawYears = differenceInYears(2023-01-01, 2023-01-01) = 0
    // deathDate=2023-01-01 >= 2016-01-01 → 미성년 제외 적용
    const r = calcCohabitYears("2005-01-01", "2023-01-01", "2004-01-01", undefined, 0);
    expect(r.minorYearsDeducted).toBeGreaterThan(0);
    expect(r.effectiveYears).toBe(0);
    expect(r.meetsRequirement).toBe(false);
  });

  it("G3-MINOR-PARTIAL 2000-01-01 동거, 2010-01-01 생 → 성인=2029-01-01, deathDate=2025-01-01", () => {
    // adultDate = 2010-01-01 + 19년 = 2029-01-01
    // effectiveStart = max(2000-01-01, 2029-01-01) = 2029-01-01
    // deathDate=2025-01-01 < effectiveStart=2029-01-01
    // → differenceInYears(2025-01-01, 2029-01-01) = 음수 → 0
    const r = calcCohabitYears("2000-01-01", "2025-01-01", "2010-01-01", undefined, 0);
    expect(r.effectiveYears).toBe(0);
    expect(r.meetsRequirement).toBe(false);
  });

  // 2013.7.1. 전에는 만 20세가 성년이다(당시 민법 §4). 종전 기대값은 만 19세로 세어 1년씩 많았다(N-49)
  it("G3-MINOR-ADULT 2000-01-01 동거, 1985-01-01 생(성년 2005-01-01) → 18년", () => {
    const r = calcCohabitYears("2000-01-01", "2023-01-01", "1985-01-01", undefined, 0);
    expect(r.effectiveYears).toBe(18);
    expect(r.meetsRequirement).toBe(true);
    expect(r.failsOnlyByFormerAdultAge).toBeUndefined(); // 결과가 갈리지 않으면 고지하지 않는다
  });

  it.each([
    ["1993-06-30", "2013-06-30"],
    ["1993-07-01", "2013-07-01"],
    ["1994-06-30", "2013-07-01"],
    ["1994-07-01", "2013-07-01"],
    ["1994-07-02", "2013-07-02"],
    ["1992-02-29", "2012-02-29"],
    ["2000-02-29", "2019-03-01"],
  ])("G3-ADULT-DATE %s생 → 성년 %s", (birth, adult) => {
    expect(civilAdultDate(birth)).toBe(adult);
  });

  it("G3-MINOR-NO-BIRTHDATE birthDate 미입력 → minorYearsDeducted=0(추정 금지)", () => {
    // birthDate 없음 → 미성년 기간 자동 추정 금지 → 0 처리
    const r = calcCohabitYears("2010-01-01", "2023-01-01", undefined, undefined, 0);
    expect(r.minorYearsDeducted).toBe(0);
  });

  it("G3-PRE2016-MINOR deathDate 2015(미성년제외 개정 전) → 미성년 제외 적용 안 함", () => {
    // §23의2① 미성년 제외 = 2016.1.1.~ 시행
    // deathDate=2015-06-01 < 2016-01-01 → minorYearsDeducted=0
    const r = calcCohabitYears("2000-01-01", "2015-06-01", "2000-01-01", undefined, 0);
    expect(r.minorYearsDeducted).toBe(0);
    // rawYears = differenceInYears(2015-06-01, 2000-01-01) = 15
    expect(r.effectiveYears).toBe(15);
    expect(r.meetsRequirement).toBe(true);
  });

  // ─── 부득이 사유 제외 (§23의2② legacy 수동 입력 경로) ───────
  it("G3-EXCLUDED legacy excludedYearsLegacy=2 → effectiveYears 감소", () => {
    // 동거 11년 - 부득이 2년 = 9년 < 10년
    const r = calcCohabitYears("2012-01-01", "2023-01-01", undefined, undefined, 2);
    expect(r.rawYears).toBe(11);
    expect(r.effectiveYears).toBe(9);
    expect(r.meetsRequirement).toBe(false);
    expect(r.usedLegacyFallback).toBe(true);
  });

  it("G3-EXCLUDED-OK legacy excludedYearsLegacy=1, 총 12년 → effectiveYears=11 meets=true", () => {
    const r = calcCohabitYears("2011-01-01", "2023-01-01", undefined, undefined, 1);
    expect(r.rawYears).toBe(12);
    expect(r.effectiveYears).toBe(11);
    expect(r.meetsRequirement).toBe(true);
    expect(r.usedLegacyFallback).toBe(true);
  });

  it("G3-EXCLUDED-ZERO excludedYearsLegacy=0 → usedLegacyFallback=false", () => {
    const r = calcCohabitYears("2010-01-01", "2023-01-01", undefined, undefined, 0);
    expect(r.effectiveYears).toBe(13);
    expect(r.usedLegacyFallback).toBe(false);
  });

  // ─── 복합: 미성년 + 부득이 사유 legacy ──────────────────────
  it("G3-COMBINED 2000-01-01 동거, 1990-01-01 생(성년 2010-01-01), 수동 1년 → 13 − 1 = 12년", () => {
    const r = calcCohabitYears("2000-01-01", "2023-01-01", "1990-01-01", undefined, 1);
    expect(r.effectiveYears).toBe(12);
    expect(r.meetsRequirement).toBe(true);
  });

  it("G3-FORMER-ADULT 1994-01-01 생 — 성년 2013-07-01부터 9년 6개월. 만 19세로 세면 10년이라 고지 대상이다", () => {
    const r = calcCohabitYears("2000-01-01", "2023-01-01", "1994-01-01", undefined, 0);
    expect([r.effectiveYears, r.effectiveMonths, r.meetsRequirement]).toEqual([9, 6, false]);
    expect(r.failsOnlyByFormerAdultAge).toBe(true);
    expect(calcCohabitYears("2000-01-01", "2023-07-01", "1994-01-01", undefined, 0).meetsRequirement).toBe(true);
  });
});
