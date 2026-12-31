/**
 * 영농상속공제 — 폼 → 요청 본문 → API → 결과 (docs/00-pm/inheritance-farming-deduction-high-fix.plan.md §1)
 */
import { cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/use-auto-save-calculation", async (original) => ({
  ...(await original<object>()),
  useAutoSaveCalculation: () => ({ savedId: null, status: "idle" }),
}));
vi.mock("@/components/calc/inheritance-tax-save-handler", async (original) => ({
  ...(await original<object>()),
  useRecordCount: () => 0,
}));
vi.mock("@/lib/api/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
  getClientIp: () => "127.0.0.1",
  shouldBypassRateLimit: () => true,
}));
vi.mock("@/components/calc/results/InheritanceTaxResultView", () => ({ InheritanceTaxResultView: () => null }));

import type { FormState } from "@/components/calc/inheritance/shared";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import { runInheritanceForm } from "./_inheritance-form-harness";

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const E = 100_000_000;
type Item = FormState["estateItems"][number];
const heirs: FormState["heirs"] = [
  { id: "a", relation: "child", name: "갑", birthDate: "1980-01-01", gender: "male" },
  { id: "b", relation: "child", name: "을", birthDate: "1982-01-01", gender: "male" },
];
const split = (o: Record<string, number>) => Object.entries(o).map(([heirId, amount]) => ({ heirId, amount }));
const farm = (over: Partial<Item> = {}): Item => ({
  id: "f", category: "real_estate_land", name: "농지", farmingCategory: "farmland", marketValue: 10 * E, ...over,
});
const cash: Item = { id: "z", category: "cash", name: "현금", marketValue: 20 * E };
const allOk: FarmingInheritanceInput = {
  type: "personal", decedentEightYearFarming: true, decedentResidenceMet: true,
  heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true,
};
const perHeir: FarmingInheritanceInput = {
  ...allOk, heirIsAdult: false, heirTwoYearFarming: false, heirResidenceMet: false,
  heirAssessments: [
    { heirId: "a", heirIsAdult: true, heirTwoYearFarming: true, heirResidenceMet: true },
    { heirId: "b", heirIsAdult: true, heirTwoYearFarming: false, heirResidenceMet: true },
  ],
};

const run = async (over: Partial<FormState>) => {
  const r = await runInheritanceForm({ deathDate: "2025-06-01", heirs, ...over });
  return { ...r, deduction: r.result.deductionDetail.farmingDeduction };
};

describe("영농상속공제 화면 경로", () => {
  it("N-24 자격 상속인 0명 — 분할이 없어도 0", async () => {
    const r = await run({ estateItems: [farm(), cash], farming: { ...allOk, qualifiedHeirIds: [] } });
    expect(r).toMatchObject({ deduction: 0, finalTax: 812_860_000 });
    expect(r.step4).toContain("자격 충족 상속인 0명 — 영농상속재산가액 0");
    expect(r.step4).not.toContain("모든 요건 충족");
  });

  it("갑만 자격이고 농지를 나누지 않았으면 갑의 법정상속분 5억만 공제하고 그 사실을 알린다", async () => {
    const r = await run({ estateItems: [farm(), cash], farming: { ...allOk, qualifiedHeirIds: ["a"] } });
    expect(r).toMatchObject({ deduction: 5 * E, finalTax: 618_860_000 });
    expect(r.step4).toContain("자격 충족 상속인의 법정상속분(1/2)만 넣었습니다");
  });

  it("N-25 상속인별 평가 — 일괄 칸이 비어도 충족한 갑의 5억을 공제하고 화면도 충족으로 보인다", async () => {
    const r = await run({ estateItems: [farm({ heirAllocations: split({ a: 5 * E, b: 5 * E }) }), cash], farming: perHeir });
    expect(r).toMatchObject({ deduction: 5 * E, finalTax: 618_860_000 });
    expect(r.step4).toContain("피상속인 요건 충족 · 자격 충족 상속인 1명");
    expect(r.step4).toContain("피상속인 — 사업소득금액+총급여 3,700만원");
    expect(r.step4).not.toContain("2년 이상 직접 영농 종사"); // 일괄 상속인 칸은 숨는다
  });

  it("N-26 영농법인 주식 — 분할해도 사업무관자산을 뺀다", async () => {
    const stock: Item = {
      id: "s", category: "unlisted_stock", name: "영농법인 주식", farmingCategory: "corporate_stock",
      isSection22MajorShareholder: true, // 영농 최대주주 요건을 충족으로 답했으므로 §22②도 답해야 한다
      // 1주 100,000원 × 10,000주 = 10억
      unlistedStockData: { totalShares: 20_000, ownedShares: 10_000, weightedNetIncome: 2 * E, netAssetValue: 20 * E, capitalizationRate: 0.1 },
      corporateTotalAssets: 30 * E, corporateNonBusinessAssets: { nonBusinessLand: 12 * E }, heirAllocations: split({ a: 10 * E }),
    };
    const farming: FarmingInheritanceInput = {
      ...allOk, type: "corporate", decedentCorporateMet: true, heirCorporateOfficer: true, qualifiedHeirIds: ["a"],
    };
    expect((await run({ estateItems: [cash], stockItems: [stock], farming })).deduction).toBe(6 * E);
  });

  it("N-29 담보채권 8억이 기준시가 5억보다 크면 상속재산과 같은 8억", async () => {
    const mortgaged = farm({ marketValue: undefined, standardPrice: 5 * E, mortgageAmount: 8 * E });
    expect(await run({ estateItems: [mortgaged, cash], farming: allOk })).toMatchObject({ deduction: 8 * E, finalTax: 424_860_000 });
  });

  it("상속인별 평가에서 직접 지정을 모두 끄면 0명 안내를 보인다", async () => {
    const r = await run({ estateItems: [farm(), cash], farming: { ...perHeir, qualifiedHeirIds: [] } });
    expect(r.deduction).toBe(0);
    expect(r.step4).toContain("자동 도출 결과로 되돌리려면");
    expect(r.step4).not.toContain("미선택 시 위 자동 도출 결과를 적용합니다");
  });

  it("상속인별 평가에서는 숨은 일괄 거주 칸으로 거주지 검증 안내를 내지 않는다", async () => {
    const at = { lat: 37, lng: 127 };
    const r = await run({
      estateItems: [farm({ estateLatLng: at }), cash],
      farming: { ...perHeir, decedentResidenceLatLng: at, heirResidenceLatLng: at },
    });
    expect(r.step4).not.toContain("거주지 충족 검토 권장");
  });

  it("상속인을 지워 1명만 남아도 자격자 0명 지정을 되돌릴 칸이 보인다 (N-98)", async () => {
    const r = await run({ heirs: [heirs[1]], estateItems: [farm(), cash], farming: { ...allOk, qualifiedHeirIds: [] } });
    expect(r.deduction).toBe(0);
    expect(r.step4).toContain("전체 상속인 자격 충족(요건 미입력 방식)으로 되돌리기");
  });
});
