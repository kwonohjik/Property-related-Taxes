/**
 * 부칙 연혁 대조(2026-12-29)에서 나온 2건 — 시행일 하루 전·당일 경계.
 *
 * | # | 부칙 원문 | 주장 |
 * |---|---|---|
 * | 1 | 대통령령 제19890호 부칙 제21조 — 2007.2.28. 전에 취득한 귀농주택은 §155⑩4호 가목 종전 규정(990㎡) | 화면 문항이 취득일에 맞는 면적을 묻는다 |
 * | 2 | 대통령령 제32420호 부칙 제9조 — §156의2⑤ 「소규모재건축사업등」은 2022.1.1. 이후 취득하는 조합원입주권부터 | 사업시행인가일이 그 전이면 확인 필요(판정은 그대로) |
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/lib/db/tax-rates", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/db/tax-rates")>();
  return { ...actual, preloadTaxRates: vi.fn() };
});

import { preloadTaxRates, loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { HouseEntryRuralHouseBlock } from "@/components/calc/transfer/HouseEntryRuralHouseBlock";
import { REPLACEMENT_SMALL_PROJECT_ERA_ID } from "@/lib/tax-engine/one-house/replacement-house";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";
import { mkCase, observeRaw } from "./_one-house-pr3a-judge-route";
import { handoff } from "./_one-house-pr6a-routes";
import { runCalc } from "./_one-house-pr3a-calc-route";
import { buildCaseForm } from "./one-house-rulings/harness";

beforeEach(() => {
  vi.mocked(preloadTaxRates).mockImplementation(async (_t, date) => loadFallbackTransferRates(date as Date) as Awaited<ReturnType<typeof preloadTaxRates>>);
});
afterEach(cleanup);

describe("1 — 귀농주택 농지 면적 문항", () => {
  const label = (acquisitionDate: string) => {
    const house = { id: "r", region: "non_capital", acquisitionDate, oneHouseRuralHouse: true, ruralHouseKind: "return_to_farm" } as unknown as HouseEntry;
    render(<HouseEntryRuralHouseBlock house={house} onUpdate={() => {}} />);
    return screen.getByText(/^가목 — /).textContent;
  };
  it("2007-02-27 취득 → 990㎡", () => expect(label("2007-02-27")).toContain("990㎡ 이상 농지"));
  it("2007-02-28 취득 → 1,000㎡", () => expect(label("2007-02-28")).toContain("1,000㎡ 이상 농지"));
  it("취득일 미입력 → 1,000㎡", () => expect(label("")).toContain("1,000㎡ 이상 농지"));
});

/** 기존주택 원조합원 + 대체주택 — 사업시행인가일만 바꾼다 */
const menu = (approval: string) =>
  mkCase("2025-06-15", {
    isOneHousehold: true, transferDate: "2025-06-15", contractTotalPrice: "800000000",
    asset: { assetKind: "housing", acquisitionDate: "2022-03-15", addressJibun: "강원특별자치도 춘천시 효자동 1", fixedAcquisitionPrice: "300000000" },
    houses: [],
    presaleRights: [{ id: "r", type: "redevelopment_right", acquisitionDate: "2012-01-01", region: "capital", managementDisposalApprovalDate: "2022-06-01", memberOrigin: "original_house" }],
    replacementHouseSpecial: true, replBusinessApprovalDate: approval, replResidenceMonths: "30", replWillResideNewHouse: true, replSoldBeforeCompletion: true,
  });
const noticeOf = (j: { undetermined: { id: string; reason: string }[] }) => j.undetermined.find((u) => u.id === REPLACEMENT_SMALL_PROJECT_ERA_ID)?.reason;

describe("2 — 대체주택 사업 종류 연혁 고지", () => {
  it("사업시행인가 2021-12-31 → 비과세 유지 + 확인 필요 · 계산기 경고도 같은 문장", async () => {
    const r = await observeRaw(menu("2021-12-31"));
    expect(r.issues.filter((x) => x.startsWith("error"))).toEqual([]);
    expect(r.j.isExempt).toBe(true);
    const reason = noticeOf(r.j);
    expect(reason).toContain("가로주택정비·자율주택정비·소규모재개발사업");
    expect(reason).toContain("2021.12.31.");
    const c = await runCalc(handoff(buildCaseForm(menu("2021-12-31"))));
    expect(c.err).toBeUndefined();
    expect(c.isExempt).toBe(true);
    expect(c.warnings).toContain(reason);
  });
  it("가로주택정비사업 도입일(2012-08-02) 인가부터 고지한다", async () => {
    expect(noticeOf((await observeRaw(menu("2012-08-02"))).j)).toContain("2012.8.2.");
  });
  it.each(["2012-08-01", "2022-01-01"])("사업시행인가 %s → 비과세 · 고지 없음", async (approval) => {
    const r = await observeRaw(menu(approval));
    expect(r.j.isExempt).toBe(true);
    expect(noticeOf(r.j)).toBeUndefined();
  });
});
