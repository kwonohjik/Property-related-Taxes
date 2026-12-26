/**
 * anchor — 권리 양도 결과의 중과 표시(SR1225-37)와 승계조합원 카드의 적용 세율(SR1225-39), 재개발 결과 고지의 중복 방지(SR1225-38). 세액은 그대로다.
 *
 * 수정 전 관측값:
 *  · 원조합원 입주권 3주택 2026-03-04 — 332,610,000 + 「다주택 중과세 유예 기간 적용」 배너
 *  · 승계 입주권 · 분양권 3주택 — 341,010,000 · 658,500,000 + 「다주택 중과세 판정 상세」 카드(2026-07-04는 중과 대상으로 적힘)
 *  · 승계조합원 완공 APT 준공 2022-12-02 · 3주택 — 실제 세율 72%인데 카드는 「기본누진세율」, 준공 2020-01-05 · 2020-08-10 양도 — 실제 40%인데 「1년 미만 70%」
 */
import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));
import { cleanup, render } from "@testing-library/react";
import { TransferTaxResultView } from "@/components/calc/results/TransferTaxResultView";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { mk, rates } from "./_helpers/redev-surcharge-engine";
import { APT, SUCC, redevForm, runRedevForm, type J } from "./_helpers/sr1225-redev-route";

afterEach(cleanup);

/** 결과 화면 전체 글자(접힌 상세까지 연다) */
const screenText = (form: J, result: J): string => {
  const { container } = render(<TransferTaxResultView result={result} formData={form} onReset={() => {}} onBack={() => {}} />);
  container.querySelectorAll("button[aria-expanded=false]").forEach((b) => (b as HTMLElement).click());
  return (container.textContent ?? "").replace(/\s+/g, " ");
};

const MEMBER_RIGHT: J = { ...APT, assetKind: "right_to_move_in", redevSubject: "right" };
const SUCCESSOR_RIGHT: J = {
  ...MEMBER_RIGHT,
  isSuccessorRightToMoveIn: true,
  redevSettlementAmount: "0",
  successorRightAcqPrice: "600000000",
  fixedAcquisitionPrice: "600000000",
  acquisitionDate: "2018-03-01",
};
const PRESALE: J = { assetKind: "presale_right", acquisitionDate: "2022-01-01" };

describe("SR1225-37 — 권리를 양도한 결과에 다주택 중과 유예 배너 · 판정 상세를 내지 않는다", () => {
  it.each([
    ["원조합원 입주권", "2026-03-04", MEMBER_RIGHT, 332_610_000],
    ["원조합원 입주권", "2026-07-04", MEMBER_RIGHT, 332_610_000],
    ["승계 입주권", "2026-03-04", SUCCESSOR_RIGHT, 341_010_000],
    ["승계 입주권", "2026-07-04", SUCCESSOR_RIGHT, 341_010_000],
    ["분양권", "2026-03-04", PRESALE, 658_500_000],
    ["분양권", "2026-07-04", PRESALE, 658_500_000],
  ] as [string, string, J, number][])("[F1-37] %s · 양도 %s — 세액 그대로", async (_n, transferDate, asset, tax) => {
    const form = redevForm(transferDate, asset, 2);
    const { result: r, status } = await runRedevForm(form);
    expect(status).toBe(200);
    expect(r.calculatedTax).toBe(tax);
    expect(r.isSurchargeSuspended).toBe(false);
    expect(r.surchargeSuspensionBasis).toBeUndefined();
    expect(r.surchargeSuspensionClause).toBeUndefined();
    expect(r.multiHouseSurchargeDetail).toBeUndefined();
    // 다건 재계산이 읽는 판정은 그대로 남는다
    expect(r.multiHouseSurchargeEvaluation.effectiveHouseCount).toBe(3);
    const text = screenText(form, r);
    expect(text).not.toContain("유예 기간 적용");
    expect(text).not.toContain("다주택 중과세 판정 상세");
  }, 30_000);

  it("[F1-37b] 이월과세 분양권 — 한시 유예 보유기간 기산일 줄도 내지 않는다(수정 전: 「기산일 2021-03-01(증여자 취득일)」)", async () => {
    const carryover = { ...CARRYOVER_DEFAULTS, giftRegistryDate: "2024-10-01", donorAcquisitionDate: "2021-03-01", donorAcquisitionPrice: "300000000", giftTaxAmount: "10000000", giftDateValuation: "700000000" };
    const form = redevForm("2026-03-04", { assetKind: "presale_right", acquisitionCause: "carryover_gift", acquisitionDate: "2024-10-01", fixedAcquisitionPrice: "500000000", carryover }, 2);
    const { result: r } = await runRedevForm(form);
    expect(r.calculatedTax).toBe(712_500_000);
    expect(screenText(form, r)).not.toContain("보유기간 기산일 2021-03-01");
  }, 30_000);

  it("[F1-37 대조] 주택 양도는 배너 · 상세 · 근거 목이 그대로다", async () => {
    const form = redevForm("2026-03-04", {}, 2);
    const { result: r } = await runRedevForm(form);
    expect([r.isSurchargeSuspended, r.surchargeSuspensionClause !== undefined, r.multiHouseSurchargeDetail?.effectiveHouseCount]).toEqual([true, true, 3]);
    const text = screenText(form, r);
    expect(text).toContain("유예 기간 적용");
    expect(text).toContain("다주택 중과세 판정 상세");
  }, 30_000);

  it("[F1-37c] 원조합원 입주권 종전 2010-04-15 — 위기 취득 세율 배제 표지는 주택에만(장기거주 소득공제 고지가 사라지지 않는다)", async () => {
    const { result: r } = await runRedevForm(redevForm("2028-03-04", { ...MEMBER_RIGHT, acquisitionDate: "2010-04-15" }, 2));
    expect(r.rateSurchargeStatutoryExcluded).toBeUndefined();
    expect(r.lawChangeNotices.map((n: { id: string }) => n.id)).toContain("long_residence_deduction");
  }, 30_000);
});

describe("SR1225-39 — 승계조합원 카드의 적용 세율은 결과의 세율이다", () => {
  const cardOf = async (transferDate: string, completion: string, others: number, over: J = {}) => {
    const form = redevForm(transferDate, { ...SUCC, redevCompletionDate: completion, ...over }, others);
    const { result: r, issues } = await runRedevForm(form);
    return { r, issues, text: screenText(form, r) };
  };

  it("[F1-39가] 준공 2022-12-02 · 2026-09-18 양도 · 3주택 — 72%(§104⑦3호)", async () => {
    const { r, issues, text } = await cardOf("2026-09-18", "2022-12-02", 2);
    expect(issues).toEqual([]);
    expect([r.appliedRate, r.rateClause, r.calculatedTax]).toEqual([0.72, "104-7-3", 610_260_000]);
    expect(text).toContain("적용 세율: 72% — 소득세법 §104 ⑦3호(기본세율 + 30%p)");
    expect(text).not.toContain("기본누진세율 (§55");
    expect(text).not.toContain("단기세율 분기");
  }, 30_000);

  it("[F1-39나] 준공 2026-01-05 · 2026-09-18 양도 · 3주택 — 단기 70%가 채택(§104①3호)", async () => {
    const { r, text } = await cardOf("2026-09-18", "2026-01-05", 2);
    expect([r.appliedRate, r.rateClause, r.calculatedTax]).toEqual([0.7, "104-1-3", 628_250_000]);
    expect(text).toContain("적용 세율: 70% — 소득세법 §104 ①3호(사용승인일부터 보유 1년 미만)");
    expect(text).toContain("단기세율 분기: 소득세법 §104 ①3호 (주택 1년 미만 70%)");
  }, 30_000);

  it("[F1-39다] 준공 2020-01-05 · 2020-08-10 양도 · 1주택 — 그 시기 40%(종전 표시 70%)", async () => {
    const { r, text } = await cardOf("2020-08-10", "2020-01-05", 0);
    expect([r.appliedRate, r.rateClause, r.calculatedTax]).toEqual([0.4, "104-1-3", 359_000_000]);
    expect(text).toContain("적용 세율: 40% — 소득세법 §104 ①3호(사용승인일부터 보유 1년 미만)");
    expect(text).not.toContain("70%");
  }, 30_000);

  it("[F1-39라] 준공 2020-06-01 · 1주택 · 2026-09-18 양도 — 기본세율(§104①1호)", async () => {
    const { r, text } = await cardOf("2026-09-18", "2020-06-01", 0);
    expect(r.rateClause).toBe("104-1-1");
    expect(text).toMatch(/적용 세율: \d+(\.\d)?% — 소득세법 §55 ① · 소득세법 §104 ①1호\(기본세율\)/);
    expect(text).not.toContain("단기세율 분기");
  }, 30_000);
});

describe("SR1225-38 — 재개발 결과가 옮겨 실은 확인 필요 문장을 화면이 두 번 그리지 않는다", () => {
  it("[F1-38-4] 취득 경위 배제 — 경위 줄 1개, 안내문은 경고 카드에 한 번만", () => {
    // SR1225-54 — 토지 출자는 준공일 판정이라 상속 경위를 보지 않는다(결정 Q-31). 주택 출자(종전주택 취득일 = 상속개시일)로 옮겼다.
    const base = mk("house", { acq: "2010-06-01", approval: "2016-06-01", completion: "2019-06-01", transfer: "2026-12-01" });
    const result = calculateTransferTax(
      {
        ...base,
        acquisitionCause: "inheritance",
        decedentSameHouseholdBeforeInheritance: true,
        houses: base.houses!.map((h) => (h.id === "sell" ? { ...h, isInherited: true, decedentSameHouseholdAtInheritance: true } : h)),
      },
      rates,
    );
    const text = screenText(redevForm("2026-12-01", { ...APT, acquisitionDate: "2010-06-01", redevApprovalDate: "2016-06-01", redevCompletionDate: "2019-06-01" }, 1), result);
    expect(text.split("집행기준 104-0-10에 따라 이 특례의 기본세율을 적용하지 않고").length - 1).toBe(1);
    expect(text).toContain("같은 세대원(피상속인)으로부터 상속받은 주택이라 이 특례의 기본세율을 적용하지 않았습니다");
  });
});
