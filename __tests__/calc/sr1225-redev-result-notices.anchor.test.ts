/**
 * anchor — 재개발 결과의 중과 고지 · 표지 · 계산 단계 (SR1225-38 · SR1225-89 · SR1225-90 · SR1225-95).
 *
 * 세액은 모두 그대로다 — 고지와 표지만 단언한다. 「수정 전」은 고치기 전 코드의 관측값이다.
 *  · F1-38-1: 완공 APT 2주택 · 양도 당시 기준시가 미입력 — 582,510,000, 결과 `warnings`에 9호 확인 필요 없음(수정 전)
 *  · F1-38-2: 완공 APT 종전 2010-04-15 · 3주택 — 383,010,000, `rateSurchargeStatutoryExcluded` 없음(수정 전)
 *  · F1-89:  위기 취득 2028년 양도 — 383,010,000 + 「장기거주 소득공제」 고지(수정 전)
 *  · F1-90:  주택 출자 종전 2010 청산금 단독신고 — 22,573,889 + 「준공일이 입력되지 않아」(수정 전)
 *  · F1-95:  계산 단계에 `multi_house_3plus`(수정 전)
 */
import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { mk, rates } from "./_helpers/redev-surcharge-engine";
import { APT, LAND, receiveOnly, redevForm, runRedevForm } from "./_helpers/sr1225-redev-route";

const SMALL_HOUSE = "1억원 이하 중과배제(소득세법 시행령 §167의10①9호) 해당 여부를 판정하지 못했습니다";
const ZONE_PROVISO = "(정비구역 · 사업시행구역에 있는 주택은 제외)";
const COMPLETION_BLANK = "준공일(사용승인일)이 입력되지 않아";
const count = (w: string[], part: string) => w.filter((x) => x.includes(part)).length;

describe("SR1225-38 — 재개발 결과가 중과 판정의 확인 필요 경고와 위기 취득 표지를 싣는다", () => {
  it("[F1-38-1] 완공 APT 2주택 · 기준시가 미입력 — 세액 그대로, 9호 확인 필요 1줄(정비구역 단서 포함)", async () => {
    const r = await runRedevForm(redevForm("2026-09-18", { ...APT, redevCompletionDate: "2020-06-01", standardPriceAtTransfer: "" }, 1));
    expect(r.issues).toEqual([]);
    expect(r.result.calculatedTax).toBe(582_510_000);
    expect(count(r.warnings, SMALL_HOUSE)).toBe(1);
    expect(r.warnings.find((w) => w.includes(SMALL_HOUSE))).toContain(ZONE_PROVISO);
  });

  it("[F1-38-1 대조] 기준시가를 넣으면 고지가 없다", async () => {
    const r = await runRedevForm(redevForm("2026-09-18", { ...APT, redevCompletionDate: "2020-06-01" }, 1));
    expect(r.result.calculatedTax).toBe(582_510_000);
    expect(count(r.warnings, SMALL_HOUSE)).toBe(0);
  });

  it("[F1-38-2] 완공 APT 종전 2010-04-15 · 3주택 — 세액 그대로, 위기 취득 세율 배제 표지", async () => {
    const r = await runRedevForm(redevForm("2026-09-18", { ...APT, acquisitionDate: "2010-04-15", redevCompletionDate: "2020-06-01" }, 2));
    expect(r.issues).toEqual([]);
    expect(r.result.calculatedTax).toBe(383_010_000);
    expect(r.result.rateSurchargeStatutoryExcluded).toBe(true);
    // 준공일 판정 확인 필요(W3)는 한 번만 — 판정 경고를 옮겨도 겹치지 않는다
    expect(count(r.warnings, "준공일로 보면 결론이 달라집니다")).toBe(1);
  });

  // SR1225-54 — 시료를 토지 출자(준공일 판정 · 결정 Q-31로 증여 · 상속 경위를 보지 않는다)에서 주택 출자(종전주택 취득일 2010-06-01 = 상속개시일)로 옮겼다.
  //   토지 출자 시료는 아래 [F1-38-3 대조]에 남겨 배제하지 않음을 단언한다.
  it("[F1-38-3] 취득 경위 배제(집행기준 104-0-10) — 명부 있음 · 없음 모두 1줄(수정 전 0줄 · 0줄)", () => {
    const facts = { acquisitionCause: "inheritance", decedentSameHouseholdBeforeInheritance: true } as const;
    const cell = { acq: "2010-06-01", approval: "2016-06-01", completion: "2019-06-01", transfer: "2026-12-01" };
    const noRoster = calculateTransferTax({ ...mk("house", { ...cell, roster: false }), ...facts }, rates);
    expect(noRoster.appliedRate).toBe(0.72);
    expect(count(noRoster.warnings ?? [], "집행기준 104-0-10에 따라 이 특례의 기본세율을 적용하지 않고")).toBe(1);
    const base = mk("house", cell);
    const roster = calculateTransferTax(
      { ...base, ...facts, houses: base.houses!.map((h) => (h.id === "sell" ? { ...h, isInherited: true, decedentSameHouseholdAtInheritance: true } : h)) },
      rates,
    );
    expect(roster.appliedRate).toBe(0.72);
    expect(count(roster.warnings ?? [], "집행기준 104-0-10에 따라 이 특례의 기본세율을 적용하지 않고")).toBe(1);
  });

  it("[F1-38-3 대조] SR1225-54 토지 출자 · 같은 세대 상속(준공 2011-06-01) — 배제하지 않는다, 명부 있음 · 없음 0줄", () => {
    const facts = { acquisitionCause: "inheritance", decedentSameHouseholdBeforeInheritance: true } as const;
    const cell = { acq: "2005-03-01", approval: "2008-06-01", completion: "2011-06-01", transfer: "2026-12-01" };
    const noRoster = calculateTransferTax({ ...mk("land", { ...cell, roster: false }), ...facts }, rates);
    expect(noRoster.rateSurchargeStatutoryExcluded).toBe(true);
    expect(count(noRoster.warnings ?? [], "집행기준 104-0-10에 따라")).toBe(0);
    const base = mk("land", cell);
    const roster = calculateTransferTax(
      { ...base, ...facts, houses: base.houses!.map((h) => (h.id === "sell" ? { ...h, isInherited: true, decedentSameHouseholdAtInheritance: true } : h)) },
      rates,
    );
    expect(roster.rateSurchargeStatutoryExcluded).toBe(true);
    expect(count(roster.warnings ?? [], "집행기준 104-0-10에 따라")).toBe(0);
  });
});

describe("SR1225-89 — 위기 취득으로 세율만 배제된 재개발 결과에 장기거주 소득공제 고지를 내지 않는다", () => {
  it.each([
    ["토지 출자 · 준공 2010-06-01", { ...LAND, acquisitionDate: "2003-03-01", redevApprovalDate: "2006-06-01", redevCompletionDate: "2010-06-01" }, 383_010_000],
    ["주택 출자 · 종전 2010-04-15", { ...APT, acquisitionDate: "2010-04-15", redevCompletionDate: "2020-06-01" }, 383_010_000],
  ])("[F1-89] %s · 2028-03-04 양도 · 2주택", async (_n, asset, tax) => {
    const r = await runRedevForm(redevForm("2028-03-04", asset, 1));
    expect(r.status).toBe(200);
    expect(r.result.calculatedTax).toBe(tax);
    expect(r.result.longTermHoldingDeduction).toBe(0);
    expect((r.result.lawChangeNotices ?? []).map((n: { id: string }) => n.id)).not.toContain("long_residence_deduction");
  });
});

describe("SR1225-90 — 청산금 단독신고에는 신축주택 준공일 고지를 내지 않는다", () => {
  it("[F1-90] 주택 출자 종전 2010 · 단독신고 2026-07-04 · 2주택 — 세액 그대로, 준공일 문장 0줄", async () => {
    const r = await runRedevForm(redevForm("2026-07-04", { ...APT, ...receiveOnly("2026-07-04"), acquisitionDate: "2010-03-01" }, 1));
    expect(r.issues).toEqual([]);
    expect(r.result.calculatedTax).toBe(22_573_889);
    expect(count(r.warnings, COMPLETION_BLANK)).toBe(0);
    expect(count(r.warnings, "준공일로 보면")).toBe(0);
  });

  it("[F1-90 대조] 신축주택 양도(납부)는 준공일이 비면 종전대로 알린다", async () => {
    const r = await runRedevForm(redevForm("2026-07-04", { ...APT, acquisitionDate: "2010-03-01" }, 1));
    expect(count(r.warnings, COMPLETION_BLANK)).toBe(1);
  });
});

describe("SR1225-95 — 계산 단계에 내부 값을 적지 않고 §95② 괄호를 원문대로 적는다", () => {
  it.each([
    [2, "1세대 3주택 이상"],
    [1, "1세대 2주택"],
  ])("[F1-95] 다른 주택 %i채 — 중과 유형 %s", async (n, label) => {
    const r = await runRedevForm(redevForm("2026-09-18", { ...APT, redevCompletionDate: "2020-06-01" }, n));
    const step = r.result.steps.find((s: { label: string }) => s.label === "장기보유특별공제 배제 (다주택 중과)");
    expect(step.formula).toContain(`중과 유형 ${label} · `);
    expect(step.formula).toContain("(제104조제3항에 따른 미등기양도자산과 같은 조 제7항 각 호에 따른 자산은 제외한다)");
    expect(JSON.stringify(r.result.steps)).not.toContain("multi_house");
  });
});
