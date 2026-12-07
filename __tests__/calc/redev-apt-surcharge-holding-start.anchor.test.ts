/**
 * anchor — 재개발 완공APT 12의2·구 12호 기산(Q-2 · O-39) · 위기 취득 판정일(O-37) · 준공일 필수(O-37·O-38) (P-03-c · MHS2612-MS-20).
 *
 * 계산기 경로(`calculateTransferTax` — STEP 0.5 `withSurchargeHoldingStart` · fallback `resolveSurchargeApplication`)와 ⑧·⑫ 필수 술어를 고정한다.
 * 시료: 재개발 완공APT · 명부 = 양도 행 + 강남 2003 + 서초 2004(가구 3주택) · 조정대상지역 · 1세대 · 인가 2017-06-01(따로 적은 셀만 다르다).
 * 한시 유예 규칙은 mock(`suspended_until: 2026-05-09`)이라 세액 절대값은 mock 세율표 기준이다 — 셀의 의미는 세율·유예·위기 취득 표지·echo·고지 줄 수다.
 *
 * 🔴 Pre-Do — 수정 전(HEAD 06ad69c4a) 같은 입력의 값을 먼저 쟀고(R20-3 0.6 유예 · R20-4 0.42 유예 장특 235,000,000 · R20-S1 0.45 위기 취득 배제 · R20-S2 0.75 등), 셀 주석에 「수정 전」으로 적었다.
 */
import { describe, it, expect } from "vitest";
import { redevSurchargeDates } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { redevCompletionDateRequiredForHolding } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";

import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeDefaultAsset } from "@/lib/stores/calc-wizard-asset-factory";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { classifyRateGroup } from "@/lib/tax-engine/transfer-tax-aggregate-helpers";
import { rates } from "./_helpers/redev-surcharge-engine";
import { D } from "./_helpers/redev-surcharge-engine";
import { mk } from "./_helpers/redev-surcharge-engine";
import { run } from "./_helpers/redev-surcharge-engine";
const noteOf = (w: string[], part: string) => w.filter((x) => x.includes(part));
const W1 = "세대원이 출자한 건물의 취득일부터 세었습니다";
const W2 = "토지만 출자해 준공일부터 셌습니다";
const W3 = "주택을 출자한 원조합원 신축주택이라 위기 취득 특례(2009.3.16.~2012.12.31. 취득)를 종전주택 취득일로 판정했습니다(재건축주택은 기존주택의 연장)";
const W3P = "준공일(사용승인일)이 입력되지 않아";

describe("MS-20 Q-2 — 승계·토지 출자 12의2 기산은 준공일 (MHS2612-MS-20)", () => {
  it("[R20-1] 승계 · 준공 2024-06-01(양도까지 9개월) — 한시 유예 아님(수정 전 유예 true · 입주권 승계일 기산)", () => {
    const { m, rate } = run("succ", { acq: "2018-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(false);
    expect(rate).toBe(0.7); // 단기 70%가 이긴다 — 세액은 같고 표지만 바뀐다
    expect(m!.holdingStart).toMatchObject({ kind: "redev_successor_completion", provision: "12의2" });
  });
  it("[R20-2] 승계 · 준공 2023-03-05 — 경계 당일 충족(유예) · 불변", () => {
    const { m } = run("succ", { acq: "2018-03-01", completion: "2023-03-05", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(true);
  });
  it("[R20-3] 승계 · 준공 2023-03-06 — 보유 2년 미만이라 중과(수정 전 0.6 유예 → 0.75)", () => {
    const { m, rate, lthd } = run("succ", { acq: "2018-03-01", completion: "2023-03-06", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(false);
    expect(m!.surchargeApplicable).toBe(true);
    expect(rate).toBe(0.75);
    expect(lthd).toBe(0);
  });
  it("[R20-4] 토지 출자 · 토지 2013-03-01 · 준공 2024-06-01 — 중과 + W2 1줄(수정 전 0.42 유예 · 장특 235,000,000)", () => {
    const { m, rate, lthd, w } = run("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(false);
    expect(rate).toBe(0.7); // P-03-g 뒤(O-38) — 단기 70%가 중과 72%를 대신한다(P-03-c 열 0.72)
    expect(lthd).toBe(0);
    expect(m!.holdingStart).toMatchObject({ kind: "redev_land_completion" });
    expect(noteOf(w, W2)).toHaveLength(1);
  });
  it("[R20-4e] 토지 출자 · 준공 2022-06-01(보유 2년 이상, 대조) — 유예 · 불변 · W2 0줄", () => {
    const { m, rate, lthd, w } = run("land", { acq: "2010-03-01", completion: "2022-06-01", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(true);
    expect(rate).toBe(0.42);
    expect(lthd).toBe(292_000_000);
    expect(noteOf(w, W2)).toEqual([]);
  });
  it("[R20-13] 토지 출자 · 준공 2023-03-05(경계 당일 충족) — 유예 · W2 0줄(반사실도 유예)", () => {
    const { m, w } = run("land", { acq: "2013-03-01", completion: "2023-03-05", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(true);
    expect(noteOf(w, W2)).toEqual([]);
  });
  it("[R20-12e·g 구 12호] 양도 2020-03-02 · 토지 출자 준공 2015-01-15 — 10년 보유 배제 없음(Q-2 준공일 기산) / 준공 2008-01-15면 배제(대조)", () => {
    const young = run("land", { acq: "2003-01-01", approval: "2010-06-01", completion: "2015-01-15", transfer: "2020-03-02" });
    expect(young.m!.holdingStart).toMatchObject({ kind: "redev_land_completion", provision: "12" });
    expect(young.m!.exclusionReasons.map((e) => e.type)).not.toContain("long_holding_10y_until_2020_06_30");
    const old = run("land", { acq: "2003-01-01", approval: "2006-06-01", completion: "2008-01-15", transfer: "2020-03-02" });
    expect(old.m!.exclusionReasons.map((e) => e.type)).toContain("long_holding_10y_until_2020_06_30");
  });
});

describe("MS-20 O-37 — 위기 취득 특례 판정일은 준공일 (MHS2612-MS-20)", () => {
  it("[R20-S1] 승계 · 승계일 2011-03-01(창 안) · 준공 2024-06-01 · 양도 2026-12-01 — 위기 취득 배제 사라짐(수정 전 배제 · 0.45 → 0.75)", () => {
    const { m, rate } = run("succ", { acq: "2011-03-01", completion: "2024-06-01", transfer: "2026-12-01" });
    expect(m!.rateSurchargeStatutoryExcluded).toBeFalsy();
    expect(m!.surchargeApplicable).toBe(true);
    expect(rate).toBe(0.75);
    expect(m!.crisisAcquisition).toEqual({ kind: "redev_successor_completion", date: "2024-06-01", rowAcquisitionDate: "2011-03-01", rowAcquisitionInWindow: true, excluded: false });
  });
  it("[R20-S2] 승계 · 승계일 2008-05-01 · 준공 2011-06-01(창 안) — 위기 취득 세율 배제(수정 전 0.75 → 0.45)", () => {
    const { m, rate } = run("succ", { acq: "2008-05-01", completion: "2011-06-01", transfer: "2026-12-01" });
    expect(m!.rateSurchargeStatutoryExcluded).toBe(true);
    expect(m!.surchargeApplicable).toBe(false);
    expect(rate).toBe(0.45);
    expect(m!.crisisAcquisition).toMatchObject({ kind: "redev_successor_completion", date: "2011-06-01", excluded: true, rowAcquisitionInWindow: false });
  });
  it("[R20-4c] 토지 출자 · 토지 2010-03-01(창 안) · 준공 2024-06-01 — 중과(수정 전 위기 취득 배제 · 0.42 유예)", () => {
    const { m, rate, lthd } = run("land", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
    expect(m!.rateSurchargeStatutoryExcluded).toBeFalsy();
    expect(m!.isSurchargeSuspended).toBe(false);
    expect(rate).toBe(0.7); // P-03-g 뒤(O-38) — P-03-c 열 0.72
    expect(lthd).toBe(0);
  });
  it("[R20-L1] 토지 출자 · 토지 2005-03-01(창 밖) · 준공 2011-06-01(창 안) · 양도 2026-12-01 — 위기 취득 세율 배제(수정 전 0.72)", () => {
    const { m, rate } = run("land", { acq: "2005-03-01", approval: "2008-06-01", completion: "2011-06-01", transfer: "2026-12-01" });
    expect(m!.rateSurchargeStatutoryExcluded).toBe(true);
    expect(rate).toBe(0.42);
  });
  it("[R20-L2] 토지 출자 · 토지 2010-03-01(창 안) · 준공 2024-06-01 · 양도 2026-12-01 — 중과(수정 전 위기 취득 배제 0.42 → 0.72) · echo 「적용하지 않음」", () => {
    const { m, rate } = run("land", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2026-12-01" });
    expect(rate).toBe(0.72);
    expect(m!.crisisAcquisition).toMatchObject({ kind: "redev_land_completion", excluded: false, rowAcquisitionInWindow: true });
  });
  it.each([
    ["R20-W1 창 전날 2009-03-15", "2009-03-15", false],
    ["R20-W2 창 첫날 2009-03-16", "2009-03-16", true],
    ["R20-W3 창 끝날 2012-12-31", "2012-12-31", true],
    ["R20-W4 창 다음 날 2013-01-01", "2013-01-01", false],
  ])("[%s] 승계 준공 %s — 위기 취득 배제 %s", (_n, completion, excluded) => {
    const { m } = run("succ", { acq: "2008-05-01", approval: "2007-06-01", completion, transfer: "2026-12-01" });
    expect(!!m!.rateSurchargeStatutoryExcluded).toBe(excluded);
    expect(m!.crisisAcquisition!.excluded).toBe(excluded);
  });
});

describe("MS-20 주택 출자 원조합원 — 종전주택 취득일(O-50 기본안) · W3·W3′ (MHS2612-MS-20)", () => {
  it("[R20-5] 주택 출자 · 종전 2010-03-01 · 준공 2024-06-01 · 양도 2025-03-04 — 유예 · 불변 · W3 0줄(유예라 가산이 없어 반사실도 같다)", () => {
    const { m, rate, w } = run("house", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(true);
    expect(rate).toBe(0.42);
    expect(noteOf(w, W3)).toEqual([]);
    expect(m!.crisisAcquisition).toBeUndefined();
  });
  it("[R20-H1] 주택 출자 · 종전 2010-03-01 · 준공 2024-06-01 · 양도 2026-12-01 — 위기 취득 배제 불변 + W3 1줄", () => {
    const { m, rate, w } = run("house", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2026-12-01" });
    expect(m!.rateSurchargeStatutoryExcluded).toBe(true);
    expect(rate).toBe(0.42);
    expect(noteOf(w, W3)).toHaveLength(1);
  });
  it("[R20-H2] 주택 출자 · 종전 2005-03-01 · 준공 2011-06-01 · 양도 2026-12-01 — 중과 불변 + W3 1줄(준공일 판정이면 배제)", () => {
    const { m, rate, w } = run("house", { acq: "2005-03-01", approval: "2008-06-01", completion: "2011-06-01", transfer: "2026-12-01" });
    expect(m!.rateSurchargeStatutoryExcluded).toBeFalsy();
    expect(rate).toBe(0.72);
    expect(noteOf(w, W3)).toHaveLength(1);
  });
  it("[R20-H3] 주택 출자 · 종전 2013-03-01 · 준공 2024-06-01 · 양도 2026-12-01 — 두 날짜 모두 창 밖 · W3 0줄", () => {
    const { w } = run("house", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2026-12-01" });
    expect(noteOf(w, W3)).toEqual([]);
  });
  it("[R20-H4] R20-H1 사실에서 준공일만 비움 — 위기 취득 배제 불변 + W3′ 1줄 · W3 0줄", () => {
    const { m, w } = run("house", { acq: "2010-03-01", transfer: "2026-12-01" });
    expect(m!.rateSurchargeStatutoryExcluded).toBe(true);
    expect(noteOf(w, W3P)).toHaveLength(1);
    expect(noteOf(w, W3)).toHaveLength(0);
  });
  it("[R20-H5] R20-H2 사실에서 준공일만 비움(인가 2008-06-01 ≤ 2012-12-31) — W3′ 1줄", () => {
    const { w } = run("house", { acq: "2005-03-01", approval: "2008-06-01", transfer: "2026-12-01" });
    expect(noteOf(w, W3P)).toHaveLength(1);
  });
  it("[R20-H6] R20-H3 사실에서 준공일만 비움(인가 2017-06-01 — 준공일도 창 안일 수 없다) — W3′ 0줄", () => {
    const { w } = run("house", { acq: "2013-03-01", transfer: "2026-12-01" });
    expect(noteOf(w, W3P)).toEqual([]);
  });
});

describe("MS-20 O-39 — 세대원 건물 출자 통산(#12) 12의2 기산은 건물 취득일 (MHS2612-MS-20)", () => {
  it("[R20-12a] 토지 2013-03-01 · #12 건물 2010-05-01 · 준공 2024-06-01 · 양도 2025-03-04 — 유예(세액 불변) · kind 건물 · W1 1줄 · W2 0줄", () => {
    const { m, rate, lthd, w } = run("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-03-04", bldg: "2010-05-01" });
    expect(m!.isSurchargeSuspended).toBe(true);
    expect(rate).toBe(0.7); // P-03-g 뒤(O-38 · O-48) — #12 선언도 단기세율은 준공일(P-03-c 열 0.42)
    expect(lthd).toBe(235_000_000);
    expect(m!.holdingStart).toMatchObject({ kind: "redev_land_household_building" });
    expect(noteOf(w, W1)).toHaveLength(1);
    expect(noteOf(w, W2)).toEqual([]);
  });
  it("[R20-12b] 토지 2010-03-01(창 안) · #12 건물 2005-05-01 · 준공 2024-06-01 — 유예 · 위기 취득 판정일은 준공일(표지 true → false) · W1 1줄", () => {
    const { m, rate, w } = run("land", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2025-03-04", bldg: "2005-05-01" });
    expect(m!.isSurchargeSuspended).toBe(true);
    expect(rate).toBe(0.7); // P-03-g 뒤(O-38) — P-03-c 열 0.42
    expect(m!.rateSurchargeStatutoryExcluded).toBeFalsy();
    expect(noteOf(w, W1)).toHaveLength(1);
  });
  it("[R20-12c] 준공 2023-06-01(1년 9개월) — 건물 취득일 기산이라 유예 + W1 1줄(준공일 기산이면 중과)", () => {
    const { m, w, rate } = run("land", { acq: "2010-03-01", completion: "2023-06-01", transfer: "2025-03-04", bldg: "2005-05-01" });
    expect(m!.isSurchargeSuspended).toBe(true);
    expect(rate).toBe(0.6); // P-03-g 뒤(O-38) — 세율은 준공일 기산 단기 60%(12의2 유예 보유만 건물 취득일)
    expect(noteOf(w, W1)).toHaveLength(1);
  });
  it("[R20-12d] R20-12a 사실 · 양도 2026-12-01 — 12의2 창 밖이라 기산 무관 · echo·W1 없음", () => {
    const { m, rate, w } = run("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2026-12-01", bldg: "2010-05-01" });
    expect(m!.holdingStart).toBeUndefined();
    expect(rate).toBe(0.72);
    expect(noteOf(w, W1)).toEqual([]);
  });
  it("[R20-12f 구 12호] #12 건물 2000-05-01 · 준공 2015-01-15 · 양도 2020-03-02 — 10년 보유 배제(건물 취득일 통산) + W1 1줄(반사실은 중과)", () => {
    const { m, w } = run("land", { acq: "2003-01-01", approval: "2010-06-01", completion: "2015-01-15", transfer: "2020-03-02", bldg: "2000-05-01" });
    expect(m!.exclusionReasons.map((e) => e.type)).toContain("long_holding_10y_until_2020_06_30");
    expect(noteOf(w, W1)).toHaveLength(1);
  });
});

describe("MS-20 fallback(명부 없음) — 같은 날짜를 읽는다 (MHS2612-MS-20)", () => {
  it("[R20-9a] 승계 · 승계일 2011-03-01 · 준공 2024-06-01 · 양도 2026-12-01 — 위기 취득 판정일 준공일(수정 전 0.45 → 0.75) · 장특 0 · W·위기 취득 echo 없음", () => {
    const { r, rate, lthd, m } = run("succ", { acq: "2011-03-01", completion: "2024-06-01", transfer: "2026-12-01", roster: false });
    expect(rate).toBe(0.75);
    expect(lthd).toBe(0);
    expect(m).toBeUndefined();
    expect(r.warnings!.filter((x) => x.includes("다른 보유 주택 목록이 입력되지 않아"))).toHaveLength(1);
  });
  it("[R20-9b] 토지 출자 · 토지 2010-03-01 · 준공 2024-06-01 · 양도 2025-03-04 — 보유 기산 준공일(수정 전 0.42 유예 · 장특 292,000,000 → 0.72 · 장특 0) · W2 0줄", () => {
    const { r, rate, lthd } = run("land", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2025-03-04", roster: false });
    expect(rate).toBe(0.7); // P-03-g 뒤(O-38) — P-03-c 열 0.72
    expect(lthd).toBe(0);
    expect(r.warnings!.filter((x) => x.includes(W2))).toEqual([]);
    expect(r.warnings!.filter((x) => x.includes("다른 보유 주택 목록이 입력되지 않아"))).toHaveLength(1); // fallback 확인 필요 1줄(MHS2612-MS-20)
  });
  it("[R20-9c] 토지 출자 · 토지 2013-03-01 · 준공 2024-06-01 · fallback — 중과 + 장특 0 · W2 0줄 · fallback 확인 필요 1줄(명부 셀 R20-4의 형제 대조)", () => {
    const { r, rate, lthd } = run("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-03-04", roster: false });
    expect(rate).toBe(0.7);
    expect(lthd).toBe(0);
    expect(r.warnings!.filter((x) => x.includes(W2))).toEqual([]);
    expect(r.warnings!.filter((x) => x.includes("다른 보유 주택 목록이 입력되지 않아"))).toHaveLength(1);
  });
  it("[R20-9d] R20-9b 사실 + #12 건물 2005-05-01 — 유예(건물 취득일 기산) · 고지 0줄(남은 한계 P-03-V29)", () => {
    const { r, rate, lthd } = run("land", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2025-03-04", roster: false, bldg: "2005-05-01" });
    expect(rate).toBe(0.7); // P-03-g 뒤(O-38) — 세율은 준공일 기산(12의2 보유만 건물 취득일), P-03-c 열 0.42
    expect(lthd).toBe(292_000_000);
    expect(r.warnings ?? []).toEqual([]);
  });
});

describe("MS-20 이월과세 우선 · 술어 단위 (MHS2612-MS-20)", () => {
  const base = mk("succ", { acq: "2018-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
  it("[R20-11] 이월과세 시나리오 A(증여자 취득일)가 있으면 재개발 날짜를 만들지 않는다(P-03-V2 현행 유지)", () => {
    expect(redevSurchargeDates({ ...base, carryoverHoldingStartDate: D("2015-01-01") })).toBeUndefined();
    expect(redevSurchargeDates(base)).toMatchObject({ holdingStart: { kind: "redev_successor_completion" }, crisis: { kind: "redev_successor_completion" } });
  });
  it("[R20-11b] 토지 출자 + 이월과세도 undefined · 주택 출자·준공일 없음·일반 자산도 undefined", () => {
    const land = mk("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
    expect(redevSurchargeDates({ ...land, carryoverHoldingStartDate: D("2015-01-01") })).toBeUndefined();
    expect(redevSurchargeDates(mk("house", { acq: "2010-03-01", completion: "2024-06-01", transfer: "2025-03-04" }))).toBeUndefined();
    expect(redevSurchargeDates(mk("land", { acq: "2013-03-01", transfer: "2025-03-04" }))).toBeUndefined();
    expect(redevSurchargeDates({ ...land, propertyType: "housing" })).toBeUndefined();
  });
  it("[필수 술어] 1세대·양도일과 무관하게 토지 출자 완공APT 승계 아님 청산금 단독신고 아님이면 필수", () => {
    const f = { subject: "apt", originalAssetType: "land" } as const;
    expect(redevCompletionDateRequiredForHolding(f)).toBe(true);
    expect(redevCompletionDateRequiredForHolding({ ...f, isSuccessorMember: true })).toBe(false);
    expect(redevCompletionDateRequiredForHolding({ ...f, originalAssetType: "housing" })).toBe(false);
    expect(redevCompletionDateRequiredForHolding({ ...f, receiveOnlyMode: true })).toBe(false);
    expect(redevCompletionDateRequiredForHolding({ ...f, subject: "right" })).toBe(false);
  });
});

// ── ⑫ 필수 술어 무조건화 + 컴패니언 ──────────────────────────────────────────
import { propertySchema } from "@/lib/api/transfer-tax-schema";

describe("MS-20 ⑫ 준공일 필수 — 1세대·양도일과 무관(R20-6·6b·8·C1·C2)", () => {
  const redevBody = (over: Record<string, unknown> = {}, redev: Record<string, unknown> = {}) => ({
    propertyType: "redevelopment_apt",
    transferPrice: 1_500_000_000,
    transferDate: "2025-03-04",
    acquisitionPrice: 400_000_000,
    acquisitionDate: "2013-03-01",
    expenses: 0,
    useEstimatedAcquisition: false,
    householdHousingCount: 1,
    residencePeriodMonths: 0,
    isRegulatedArea: false,
    wasRegulatedAtAcquisition: false,
    isUnregistered: false,
    isNonBusinessLand: false,
    isOneHousehold: false,
    redevelopment: {
      subject: "apt", approvalLawBasis: "urban_renovation_art_74", approvalDate: "2017-06-01", rightsValue: 900_000_000,
      settlementDirection: "pay", settlementAmount: 100_000_000, preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "land", ...redev,
    },
    ...over,
  });
  const pathsOf = (body: unknown) => {
    const r = propertySchema.safeParse(body);
    return r.success ? [] : r.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  };
  const hit = (issues: { path: string; message: string }[], path: string) => issues.find((i) => i.path === path);

  it("[R20-6] 토지 출자 · 1세대 아님 · 준공일 비움 → ⑫ 400 — 「1세대1주택 비과세」·「취득 당시」 없음(수정 전 통과)", () => {
    const i = hit(pathsOf(redevBody()), "redevelopment.completionDate");
    expect(i, "준공일 필수 이슈").toBeDefined();
    expect(i!.message).toContain("다주택 중과 한시 유예·단기세율·위기 취득 특례 판정의 기준일");
    expect(i!.message).not.toContain("1세대1주택 비과세");
    expect(i!.message).not.toContain("취득 당시");
  });
  it("[R20-6b] 토지 출자 · 1세대 · 준공일 비움 → 메시지에 비과세 보유기간·「취득 당시」 있음", () => {
    const i = hit(pathsOf(redevBody({ isOneHousehold: true })), "redevelopment.completionDate");
    expect(i!.message).toContain("1세대1주택 비과세 보유기간·「취득 당시」 조정대상지역·다주택 중과 한시 유예·단기세율·위기 취득 특례 판정의 기준일");
  });
  it("[R20-8] 토지 출자 · 1세대 아님 · 준공일 비움 · 양도 2027-01-02(창 밖) → 여전히 ⑫ 400(창 조건 폐기)", () => {
    expect(hit(pathsOf(redevBody({ transferDate: "2027-01-02" })), "redevelopment.completionDate")).toBeDefined();
  });
  it("대조 — 준공일을 넣으면 통과 · 주택 출자는 필수 아님 · 청산금 단독신고는 필수 아님", () => {
    expect(hit(pathsOf(redevBody({}, { completionDate: "2024-06-01" })), "redevelopment.completionDate")).toBeUndefined();
    expect(hit(pathsOf(redevBody({}, { originalAssetType: "housing" })), "redevelopment.completionDate")).toBeUndefined();
    expect(hit(pathsOf(redevBody({}, { receiveOnlyMode: true })), "redevelopment.completionDate")).toBeUndefined();
  });
  const companion = (redev: Record<string, unknown>) => ({
    assetId: "c1", assetLabel: "컴패니언", assetKind: "redevelopment_apt", acquisitionDate: "2013-03-01", acquisitionCause: "purchase",
    fixedSalePrice: 800_000_000, fixedAcquisitionPrice: 400_000_000, useEstimatedAcquisition: false,
    redevelopment: { subject: "apt", approvalLawBasis: "urban_renovation_art_74", approvalDate: "2017-06-01", rightsValue: 900_000_000, settlementDirection: "pay", settlementAmount: 0, preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "land", ...redev },
  });
  it("[R20-C1] 함께 양도 컴패니언 토지 출자 · 준공일 없음 → ⑫ 400 companionAssets.0.redevelopment.completionDate", () => {
    const issues = pathsOf(redevBody({ householdHousingCount: 2, companionAssets: [companion({})] }, { completionDate: "2024-06-01" }));
    expect(hit(issues, "companionAssets.0.redevelopment.completionDate")?.message).toContain("준공일(사용승인서 교부일)이 필요합니다");
    expect(hit(issues, "redevelopment.completionDate")).toBeUndefined(); // 주 자산은 입력돼 통과
  });
  it("[R20-C2] 함께 양도 컴패니언 승계조합원 · 준공일 없음 → ⑫ 400(같은 경로 — 승계도 주 자산 전용이던 공백)", () => {
    const issues = pathsOf(redevBody({ householdHousingCount: 2, companionAssets: [companion({ isSuccessorMember: true, originalAssetType: "housing" })] }, { completionDate: "2024-06-01" }));
    expect(hit(issues, "companionAssets.0.redevelopment.completionDate")?.message).toContain("승계조합원은 준공일");
  });
  it("대조 — 컴패니언에 준공일이 있으면 막지 않는다", () => {
    const issues = pathsOf(redevBody({ householdHousingCount: 2, companionAssets: [companion({ completionDate: "2024-06-01" })] }, { completionDate: "2024-06-01" }));
    expect(hit(issues, "companionAssets.0.redevelopment.completionDate")).toBeUndefined();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// P-03-g — O-38: 토지 출자 원조합원 신축주택의 단기세율(§104②) 보유기간은 준공일부터 (MHS2612-MS-20)
// 시료: 비조정 · 명부 없음 · 가구 1주택 · 토지 2013-03-01 · 준공 2024-06-01(따로 적은 셀만 다르다). 장특은 기존 결정(영 §166⑤ 구분) 그대로다.
// 🔴 Pre-Do — 수정 전(HEAD 84439e14c 위 분리 커밋) 같은 입력의 값을 먼저 쟀다(셀 주석 「수정 전」).
// ─────────────────────────────────────────────────────────────────────────────
const NOTE_BASE = "신축주택 취득시기(사용승인서 교부일 · 소득세법 시행령 §162 ① 4호)부터 보유기간을 셌습니다";
const NOTE_LTHD = "(장기보유특별공제 보유기간은 이와 따로 소득세법 시행령 §166 ⑤ 구분대로 셉니다)";
function runO38(kind: "succ" | "land", p: { acq: string; completion: string; transfer: string; hh?: boolean; over?: Record<string, unknown> }) {
  const base = mk(kind, { acq: p.acq, completion: p.completion, transfer: p.transfer, hh: p.hh ?? false, roster: false });
  const input = { ...base, isRegulatedArea: false, wasRegulatedAtAcquisition: false, householdHousingCount: 1, ...(p.over ?? {}) } as typeof base;
  const r = calculateTransferTax(input, rates);
  return { r, rate: r.appliedRate, lthd: r.longTermHoldingDeduction, total: r.totalTax, note: r.shortTermNote };
}
const L = (transfer: string, hh = false, over?: Record<string, unknown>) => runO38("land", { acq: "2013-03-01", completion: "2024-06-01", transfer, hh, over });

describe("MS-20 O-38 — 토지 출자 단기세율 기산은 준공일 (MHS2612-MS-20)", () => {
  it("[N1] 1세대 · 양도 2025-03-04(준공 뒤 9개월) — 단기 70%(수정 전 0.42) · 장특 불변", () => {
    const g = L("2025-03-04", true);
    expect(g.rate).toBe(0.7);
    expect(g.lthd).toBe(235_000_000);
  });
  it("[N2] 1세대 아님 · 같은 날 — 0.7 · 장특 235,000,000", () => {
    const g = L("2025-03-04");
    expect(g.rate).toBe(0.7);
    expect(g.lthd).toBe(235_000_000);
  });
  it("[N4] 1세대 아님 · 양도 2025-12-01(18개월) — 0.6 · 장특 236,000,000(수정 전 0.42)", () => {
    const g = L("2025-12-01");
    expect(g.rate).toBe(0.6);
    expect(g.lthd).toBe(236_000_000);
  });
  it("[N5] 1세대 아님 · 양도 2026-12-01(30개월) — 단기세율 없음 · 불변 0.42 · 장특 256,000,000", () => {
    const g = L("2026-12-01");
    expect(g.rate).toBe(0.42);
    expect(g.lthd).toBe(256_000_000);
  });
  it("[N6] 승계(대조) · 승계 2018-03-01 · 준공 2024-06-01 · 2025-03-04 — 0.7 불변 · 장특 0", () => {
    const g = runO38("succ", { acq: "2018-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
    expect(g.rate).toBe(0.7);
    expect(g.lthd).toBe(0);
  });
  it.each([
    ["N9 2025-05-30(1년 미만)", "2025-05-30", 0.7, 235_000_000],
    ["N10 2025-05-31(1년 이상)", "2025-05-31", 0.6, 236_000_000],
    ["N11 2026-05-30(2년 경계 전날)", "2026-05-30", 0.6, 255_000_000],
    ["N12 2026-05-31(2년 이상)", "2026-05-31", 0.42, 256_000_000],
  ])("[%s] 1세대 아님 — 세율 %s", (_n, transfer, rate, lthd) => {
    const g = L(transfer);
    expect(g.rate).toBe(rate);
    expect(g.lthd).toBe(lthd);
  });
  it("[N8] N1의 shortTermNote — 결과에 구절이 실린다(수정 전 값 없음)", () => {
    const g = L("2025-03-04", true);
    expect(g.note).toBe(`보유기간 1년 미만 특례세율 적용 — ${NOTE_BASE}${NOTE_LTHD}`);
    expect(g.r.shortTermNote).toBe(g.note);
  });
  it("[N8 신고서] N1 결과의 shortTermNote가 신고서 산출세액 행 주석에도 같은 문자열로 실린다", () => {
    const g = L("2025-03-04", true);
    const form = createDefaultTransferFormData();
    form.transferDate = "2025-03-04";
    form.assets = [{ ...makeDefaultAsset(1), assetKind: "redevelopment_apt", acquisitionDate: "2013-03-01" } as AssetForm];
    const rows = buildRows(g.r, "single", form, form.assets[0]);
    const taxRow = rows.find((x) => x.label === "산출세액")!;
    expect(taxRow.notes).toEqual({ total: g.note });
  });
  it("[N8b] N6 승계의 shortTermNote — 토지 출자 끝 구절 없음(수정 전 값 없음)", () => {
    const g = runO38("succ", { acq: "2018-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
    expect(g.note).toBe(`보유기간 1년 미만 특례세율 적용 — ${NOTE_BASE}`);
  });
  it("[N7a] 토지 출자 + 상속(피상속인 취득 1980-01-01) — 가드가 rule decedent를 덮지 않는다(O-51 현행 유지) · 단기세율 없음", () => {
    const g = L("2025-03-04", false, { acquisitionCause: "inheritance", decedentAcquisitionDate: D("1980-01-01"), acquisitionDate: D("2000-06-01") });
    expect(g.rate).toBe(0.42);
    expect(g.lthd).toBe(292_000_000);
    expect(g.total).toBe(286_407_000);
    expect(g.note).toBeUndefined();
  });
  it("[N7b] 토지 출자 + 이월과세 A(`carryoverHoldingStartDate` 있음 · 본문 취득일 = 증여자 취득일) — 덮지 않는다(O-51 현행 유지)", () => {
    const g = L("2025-03-04", false, { acquisitionCause: "gift", acquisitionDate: D("2000-01-01"), carryoverHoldingStartDate: D("2000-01-01") });
    expect(g.rate).toBe(0.42);
    expect(g.lthd).toBe(292_000_000);
    expect(g.total).toBe(286_407_000);
    expect(g.note).toBeUndefined();
  });
  it("[N7c] 토지 출자 + 이월과세 B(본문 취득일 = 증여 등기일 2023-01-01 · 준공 2024-06-01) — 기본안: 가드를 지나 준공일로 센다(확인 필요 O-51)", () => {
    const g = L("2025-03-04", false, { acquisitionCause: "purchase", acquisitionDate: D("2023-01-01") });
    expect(g.rate).toBe(0.7);
  });
  it("[R20-12a] #12 선언 토지 출자도 단기세율은 준공일(O-48) — 0.7 · 장특 불변", () => {
    const base = mk("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-03-04", bldg: "2010-05-01", hh: false, roster: false });
    const r = calculateTransferTax({ ...base, isRegulatedArea: false, wasRegulatedAtAcquisition: false, householdHousingCount: 1 } as typeof base, rates);
    expect(r.appliedRate).toBe(0.7);
  });
  it("[R20-B1 Pre-Do] 함께 양도 세율군 — 토지 2013-03-01 · 준공 2024-06-01 · 조정·3주택 · 양도 2025-12-01(18개월): 엔진 호(중과 104-7-3)와 군(multi_house_surcharge)이 같다 · 단기가 선 2025-03-04는 short_term(수정 전 중과 군)", () => {
    const a = mk("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-12-01", hh: false });
    const ra = calculateTransferTax(a, rates);
    expect(ra.rateClause).toBe("104-7-3");
    expect(classifyRateGroup(a as never, ra)).toBe("multi_house_surcharge");
    const b = mk("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-03-04", hh: false });
    const rb = calculateTransferTax(b, rates);
    expect(rb.rateClause).toBe("104-1-3");
    expect(classifyRateGroup(b as never, rb)).toBe("short_term");
  });
});

describe("MS-20 보완 셀 — 1년 9개월·1세대 아님·양도일 대조·승계 표지 (MHS2612-MS-20)", () => {
  it("[R20-4d] 토지 출자 · 토지 2010-03-01 · 준공 2023-06-01(1년 9개월) — 중과 + 장특 0 + W2 1줄(수정 전 유예 · 장특 292,000,000)", () => {
    const { m, rate, lthd, w } = run("land", { acq: "2010-03-01", completion: "2023-06-01", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(false);
    expect(rate).toBe(0.72); // 중과 72%가 단기 60%를 이긴다
    expect(lthd).toBe(0);
    expect(noteOf(w, W2)).toHaveLength(1);
  });
  it("[R20-7·7c] 토지 출자 · 1세대 아님 — 토지 2013-03-01(창 밖)·2010-03-01(창 안) 모두 중과 + 장특 0 + W2 1줄(1세대 짝과 같은 값)", () => {
    for (const acq of ["2013-03-01", "2010-03-01"]) {
      const { m, rate, lthd, w } = run("land", { acq, completion: "2024-06-01", transfer: "2025-03-04", hh: false });
      expect(m!.isSurchargeSuspended, acq).toBe(false);
      expect(rate, acq).toBe(0.7);
      expect(lthd, acq).toBe(0);
      expect(noteOf(w, W2), acq).toHaveLength(1);
    }
  });
  it("[R20-L1b] 토지 2005-03-01 · 준공 2011-06-01 · 양도 2025-03-04 — 한시 유예 · 위기 취득 표지 true(세율은 유예라 0.42 · 장특 유지)", () => {
    const { m, rate, lthd } = run("land", { acq: "2005-03-01", approval: "2008-06-01", completion: "2011-06-01", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(true);
    expect(m!.crisisAcquisition).toMatchObject({ date: "2011-06-01", excluded: true });
    expect(rate).toBe(0.42);
    expect(lthd).toBe(300_000_000);
  });
  it("[R20-L5·L6] 토지 2013-03-01 · 준공 2024-06-01 — 양도 18개월·30개월 모두 중과 0.72(중과가 단기 60%를 이긴다) · 장특 0", () => {
    for (const transfer of ["2025-12-01", "2026-12-01"]) {
      const { rate, lthd } = run("land", { acq: "2013-03-01", completion: "2024-06-01", transfer });
      expect(rate, transfer).toBe(0.72);
      expect(lthd, transfer).toBe(0);
    }
  });
  it("[R20-L5n MHS2612-MS-20] 중과가 단기세율을 이긴 결과(양도 2025-12-01 · 토지·승계)에는 「셌습니다」·「따로 … 셉니다」 고지가 실리지 않는다", () => {
    const land = calculateTransferTax(mk("land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-12-01", hh: false }), rates);
    expect(land.rateClause).toBe("104-7-3");
    expect(land.shortTermNote ?? "").not.toContain("셌습니다");
    expect(land.shortTermNote ?? "").not.toContain("셉니다");
    const succ = calculateTransferTax(mk("succ", { acq: "2018-03-01", completion: "2024-06-01", transfer: "2025-12-01", hh: false }), rates);
    expect(succ.rateClause).toBe("104-7-3");
    expect(succ.shortTermNote ?? "").not.toContain("셌습니다");
  });
  it("[R20-RO MHS2612-MS-20] 청산금 수령 단독신고(receiveOnlyMode · 토지 출자) — 준공일이 있어도 단기세율 기산은 토지 취득일(0.35 · 104-1-1) · 준공일 없음과 같다", () => {
    const solo = (completion?: string) => {
      const base = mk("land", { acq: "2001-01-01", approval: "2014-02-01", completion, transfer: "2022-03-01", hh: false, roster: false });
      const redev = { ...base.redevelopment!, settlementDirection: "receive" as const, settlementAmount: 200_000_000, receiveOnlyMode: true, settlementSaleDate: D("2022-03-01") };
      return calculateTransferTax({ ...base, isRegulatedArea: false, wasRegulatedAtAcquisition: false, householdHousingCount: 1, transferPrice: 200_000_000, acquisitionPrice: 25_000_000, redevelopment: redev } as typeof base, rates);
    };
    const withDate = solo("2021-12-01");
    const without = solo(undefined);
    expect(withDate.appliedRate).toBe(without.appliedRate);
    expect(withDate.rateClause).toBe(without.rateClause);
    expect(withDate.calculatedTax).toBe(without.calculatedTax);
    expect(withDate.appliedRate).toBeLessThan(0.6);
  });
  it("[R20-S3] 승계 · 승계일 2011-03-01 · 준공 2024-06-01 · 양도 2025-03-04 — 유예 false · 위기 취득 표지 false · surchargeApplicable true(단기 70%가 이겨 세율 같음)", () => {
    const { m, rate } = run("succ", { acq: "2011-03-01", completion: "2024-06-01", transfer: "2025-03-04" });
    expect(m!.isSurchargeSuspended).toBe(false);
    expect(m!.surchargeApplicable).toBe(true);
    expect(m!.crisisAcquisition).toMatchObject({ kind: "redev_successor_completion", excluded: false, rowAcquisitionInWindow: true });
    expect(rate).toBe(0.7);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// P-03-h — MS-20 후속(사용자 결정 2026-12-07): (1) 청산금 수령 동시신고 확인 필요 고지(세액 불변) · (2) 준공일 > 양도일 ⑧·⑫ 차단 (MHS2612-MS-20)
// 🔴 Pre-Do — 수정 전 값을 먼저 쟀다(셀 주석 「수정 전」).
// ─────────────────────────────────────────────────────────────────────────────
import { validateAssetAcquisition } from "@/lib/calc/transfer-tax-validate-acquisition";
import { REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE } from "@/lib/tax-engine/one-house/redev-apt-judgment-input";
import { buildMultiHouseSurchargeApiBody } from "@/lib/calc/multi-house-surcharge-api";
import { buildOneHouseExemptionApiBody } from "@/lib/calc/one-house-exemption-api";
import { buildCaseForm, type RulingCase } from "./one-house-rulings/harness";

const SETTLEMENT_NOTICE = "청산금 수령분(종전 토지 양도)은 단기세율 보유기간을 토지 취득일부터 따로 봐야 할 수 있습니다";
const settlementNotices = (w: string[]) => w.filter((x) => x.includes(SETTLEMENT_NOTICE));

/** 동시신고 시료 — 토지 출자 · 준공 2024-06-01 · 양도 2025-03-04 · 비조정 · 명부 없음 · 청산금 수령 */
function runSettlement(p: { kind?: "land" | "succ" | "house"; amount?: number; receiveOnly?: boolean; direction?: "receive" | "pay"; over?: Record<string, unknown>; redevOver?: Record<string, unknown>; mkOpts?: Record<string, unknown>; keepMk?: boolean }) {
  const base = mk(p.kind ?? "land", { acq: "2013-03-01", completion: "2024-06-01", transfer: "2025-03-04", hh: false, roster: false, ...(p.mkOpts ?? {}) } as Parameters<typeof mk>[1]);
  const redev = {
    ...base.redevelopment!,
    settlementDirection: p.direction ?? "receive",
    settlementAmount: p.amount ?? 100_000_000,
    ...(p.receiveOnly ? { receiveOnlyMode: true, settlementSaleDate: D("2025-03-04") } : {}),
    ...(p.redevOver ?? {}),
  };
  const input = { ...base, ...(p.keepMk ? {} : { isRegulatedArea: false, wasRegulatedAtAcquisition: false, householdHousingCount: 1 }), redevelopment: redev, ...(p.over ?? {}) } as typeof base;
  const r = calculateTransferTax(input, rates);
  return { r, clause: r.rateClause, rate: r.appliedRate, total: r.totalTax, notices: settlementNotices(r.warnings ?? []) };
}

describe("P-03-h (1) 청산금 수령 동시신고 확인 필요 고지 (MHS2612-MS-20)", () => {
  // 🔴 Pre-Do 실측(수정 전 HEAD): 이 시료 appliedRate 0.7 · notices 0건 · totalTax = TOTAL_BEFORE (엔진 세액은 수정 후에도 같아야 한다)
  const TOTAL_BEFORE = 700_315_000;
  it("[H1 Pre-Do 세액 불변] 토지 출자 동시신고 — 세율 0.7(O-38 준공일 기산) · 수정 전 실측 총세액과 같다", () => {
    const g = runSettlement({});
    expect(g.rate).toBe(0.7);
    expect(g.total).toBe(TOTAL_BEFORE);
  });
  it("[H2] 토지 출자 동시신고(수령액 > 0) · 준공 후 9개월 — 고지 1줄(수정 전 0줄) · 세율은 H1과 같다(현행 유지)", () => {
    const g = runSettlement({});
    expect(g.notices).toHaveLength(1);
    expect(g.notices[0]).toContain("단독신고로 나눠 계산하세요");
    expect(g.notices[0]).toContain("확인 필요");
    expect(g.rate).toBe(0.7);
  });
  it("[H3] 준공일부터 2년 이상 지난 양도 — 단기세율이 걸리지 않으므로 고지 없음(양도 2026-12-01 · 30개월)", () => {
    expect(runSettlement({ over: { transferDate: D("2026-12-01") } }).notices).toHaveLength(0);
  });
  it("[H3b MHS2612-MS-20 보완] 중과가 이긴 결과(양도 2025-12-01 · 명부 3주택 · 104-7-3) — 「세었습니다」 고지 없음(R20-L5n 원칙)", () => {
    const g = runSettlement({ keepMk: true, mkOpts: { transfer: "2025-12-01", roster: true } });
    expect(g.clause).toBe("104-7-3");
    expect(g.notices).toHaveLength(0);
  });
  it("[H3c MHS2612-MS-20 보완] 2021.6.1. 전 양도(준공 2019-06-01 · 양도 2020-12-01 · 토지 2010-03-01 · 104-1-1) — 단기세율이 없으므로 고지 없음", () => {
    const g = runSettlement({ mkOpts: { acq: "2010-03-01", completion: "2019-06-01", transfer: "2020-12-01" } });
    expect(g.clause).toBe("104-1-1");
    expect(g.notices).toHaveLength(0);
  });
  it("[H4] 단독신고(receiveOnlyMode) — 고지 없음(준공일 기산에서 이미 빠짐)", () => {
    expect(runSettlement({ receiveOnly: true }).notices).toHaveLength(0);
  });
  it("[H5] 청산금 납부(pay) 동시 아님 — 고지 없음", () => {
    expect(runSettlement({ direction: "pay" }).notices).toHaveLength(0);
  });
  it("[H6] 수령액 0원 — 고지 없음", () => {
    expect(runSettlement({ amount: 0 }).notices).toHaveLength(0);
  });
  it("[H7] 승계조합원 — 종전 토지 양도가 아니므로 고지 없음", () => {
    expect(runSettlement({ kind: "succ" }).notices).toHaveLength(0);
  });
  it("[H8] 주택 출자 원조합원 — 고지 없음(O-38 기산이 적용되지 않는 갈래)", () => {
    expect(runSettlement({ kind: "house" }).notices).toHaveLength(0);
  });
  it("[H9] 토지 출자 · 상속(O-51 현행) — 준공일 기산이 적용되지 않으므로 고지 없음", () => {
    const g = runSettlement({ over: { acquisitionCause: "inheritance", decedentAcquisitionDate: D("1980-01-01"), acquisitionDate: D("2000-06-01") } });
    expect(g.notices).toHaveLength(0);
  });
  it("[H10] 토지 출자 · 이월과세 A(carryoverHoldingStartDate) — 고지 없음", () => {
    const g = runSettlement({ over: { acquisitionCause: "gift", acquisitionDate: D("2000-01-01"), carryoverHoldingStartDate: D("2000-01-01") } });
    expect(g.notices).toHaveLength(0);
  });
  it("[H11] 준공일 없음(직접 호출) — 준공일 기산이 없으므로 고지 없음", () => {
    expect(runSettlement({ redevOver: { completionDate: undefined } }).notices).toHaveLength(0);
  });
});

describe("P-03-h (2) 준공일 > 양도일 ⑧·⑫ 차단 (MHS2612-MS-20)", () => {
  const body = (completion: string, transfer: string, redev: Record<string, unknown> = {}) => ({
    propertyType: "redevelopment_apt", transferPrice: 1_500_000_000, transferDate: transfer, acquisitionPrice: 400_000_000, acquisitionDate: "2013-03-01",
    expenses: 0, useEstimatedAcquisition: false, householdHousingCount: 1, residencePeriodMonths: 0, isRegulatedArea: false, wasRegulatedAtAcquisition: false,
    isUnregistered: false, isNonBusinessLand: false, isOneHousehold: false,
    redevelopment: { subject: "apt", approvalLawBasis: "urban_renovation_art_74", approvalDate: "2017-06-01", rightsValue: 900_000_000, settlementDirection: "pay", settlementAmount: 100_000_000, preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "land", completionDate: completion, ...redev },
  });
  const issuesOf = (b: unknown) => { const r = propertySchema.safeParse(b); return r.success ? [] : r.error.issues; };
  const hitMsg = (issues: { path: PropertyKey[]; message: string }[]) => issues.find((i) => i.path.join(".") === "redevelopment.completionDate" && i.message === REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE);

  it("[H20 Pre-Do ⑫] 준공일 2025-06-01 > 양도일 2025-03-04 토지 출자 — 수정 전 ⑫ 이슈 없음(통과) · 수정 후 이슈", () => {
    expect(hitMsg(issuesOf(body("2025-06-01", "2025-03-04")))).toBeDefined();
  });
  it("[H21 ⑫] 승계조합원도 같다", () => {
    expect(hitMsg(issuesOf(body("2025-06-01", "2025-03-04", { isSuccessorMember: true, originalAssetType: "housing" })))).toBeDefined();
  });
  it("[H22 ⑫] 주택 출자 원조합원도 같다", () => {
    expect(hitMsg(issuesOf(body("2025-06-01", "2025-03-04", { originalAssetType: "housing" })))).toBeDefined();
  });
  it("[H23 ⑫ 경계] 같은 날은 막지 않는다 · 하루 전도 통과", () => {
    expect(hitMsg(issuesOf(body("2025-03-04", "2025-03-04")))).toBeUndefined();
    expect(hitMsg(issuesOf(body("2025-03-03", "2025-03-04")))).toBeUndefined();
  });
  it("[H24 ⑫] 청산금 수령 단독신고는 신축주택을 양도하지 않으므로 막지 않는다", () => {
    expect(hitMsg(issuesOf(body("2025-06-01", "2025-03-04", { receiveOnlyMode: true, settlementDirection: "receive" })))).toBeUndefined();
  });
  it("[H25 ⑫ 컴패니언] 함께 양도 컴패니언도 같은 leaf", () => {
    const comp = { assetId: "c1", assetLabel: "컴패니언", assetKind: "redevelopment_apt", acquisitionDate: "2013-03-01", acquisitionCause: "purchase", fixedSalePrice: 800_000_000, fixedAcquisitionPrice: 400_000_000, useEstimatedAcquisition: false,
      redevelopment: { ...body("2025-06-01", "2025-03-04").redevelopment, settlementAmount: 0 } };
    const issues = issuesOf({ ...body("2024-06-01", "2025-03-04"), householdHousingCount: 2, companionAssets: [comp] });
    expect(issues.find((i) => i.path.join(".") === "companionAssets.0.redevelopment.completionDate" && i.message === REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE)).toBeDefined();
    expect(hitMsg(issues)).toBeUndefined();
  });
  it("[H26 메시지] 150자 이하 · 조합원입주권 안내", () => {
    expect(REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE).toContain("조합원입주권 양도로 입력하세요");
    expect(REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE.length).toBeLessThanOrEqual(150);
  });

  const asset = (completion: string, over: Partial<AssetForm> = {}): AssetForm => ({
    ...makeDefaultAsset(1), assetKind: "redevelopment_apt", acquisitionDate: "2013-03-01", acquisitionCause: "purchase",
    redevSubject: "apt", redevApprovalDate: "2017-06-01", redevCompletionDate: completion, redevOriginalAssetType: "land", redevIsSuccessorMember: "no",
    redevRightsValue: "900,000,000", redevSettlementDirection: "pay", redevSettlementAmount: "100,000,000", redevActualAcquisitionPrice: "400,000,000",
    ...over,
  } as AssetForm);
  it("[H30 대조] 준공일 ≤ 양도일 ⑧ 통과(기준 시료가 다른 사유로 막히지 않는다)", () => {
    expect(validateAssetAcquisition(asset("2024-06-01"), "자산1", "2025-03-04")).toBeNull();
  });
  it("[H31 ⑧] 준공일 > 양도일 — 같은 문구 · 토지 출자·승계·주택 출자", () => {
    for (const over of [{}, { redevIsSuccessorMember: "yes", acquisitionDate: "2018-03-01", redevSettlementAmount: "" }, { redevOriginalAssetType: "housing" }] as Partial<AssetForm>[]) {
      const m = validateAssetAcquisition(asset("2025-06-01", over), "자산1", "2025-03-04");
      expect(m, JSON.stringify(over)).toContain(REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE);
    }
  });
  it("[H31b ⑧ 승계 정상 입력] 승계취득가액을 채운 승계 시료 — 준공일 ≤ 양도일은 null · 준공일 > 양도일은 같은 문구(검사 순서에 기대지 않는다)", () => {
    const succ = { redevIsSuccessorMember: "yes", acquisitionDate: "2018-03-01", redevSettlementAmount: "", fixedAcquisitionPrice: "400,000,000" } as Partial<AssetForm>;
    expect(validateAssetAcquisition(asset("2024-06-01", succ), "자산1", "2025-03-04")).toBeNull();
    expect(validateAssetAcquisition(asset("2025-06-01", succ), "자산1", "2025-03-04")).toContain(REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE);
  });
  it("[H34 메뉴 해당 없음] 판정 메뉴 본문(중과·1주택)에는 redevelopment 키가 없다 — 준공일 > 양도일 ⑫는 메뉴 경로에 닿지 않는다", () => {
    const c = { id: "h34", form: { transferDate: "2025-03-04", contractTotalPrice: "500000000", isOneHousehold: true, asset: { assetKind: "apartment", acquisitionDate: "2015-01-01", regionCode: "1168010100", standardPriceAtTransfer: "500000000" }, houses: [] } } as unknown as RulingCase;
    const f = buildCaseForm(c);
    expect(buildMultiHouseSurchargeApiBody(f).property).not.toHaveProperty("redevelopment");
    expect(buildOneHouseExemptionApiBody(f)).not.toHaveProperty("redevelopment");
  });
  it("[H32 ⑧ 경계] 같은 날 통과 · 단독신고 통과 · 양도일 미입력 통과", () => {
    expect(validateAssetAcquisition(asset("2025-03-04"), "자산1", "2025-03-04")).toBeNull();
    expect(validateAssetAcquisition(asset("2025-06-01", { redevReceiveOnlyMode: "yes", redevSettlementDirection: "receive" } as Partial<AssetForm>) , "자산1", "2025-03-04") ?? "").not.toContain(REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE);
    expect(validateAssetAcquisition(asset("2025-06-01"), "자산1", undefined) ?? "").not.toContain(REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE);
  });
  it("[H33 3중 격자] ⑧ 차단 ⇔ ⑫ 차단 — 준공일 × 양도일 격자에서 같은 판정", () => {
    for (const [c, t] of [["2025-06-01", "2025-03-04"], ["2025-03-04", "2025-03-04"], ["2025-03-03", "2025-03-04"], ["2025-03-05", "2025-03-04"]]) {
      const f8 = (validateAssetAcquisition(asset(c), "자산1", t) ?? "").includes(REDEV_COMPLETION_AFTER_TRANSFER_MESSAGE);
      const f12 = hitMsg(issuesOf(body(c, t))) !== undefined;
      expect(f8, `${c}/${t}`).toBe(f12);
    }
  });
});
