/**
 * ㊹ 화면 — 5단계의 확인 칸(①②⑤)과 요청 본문(④⑬) → Route(⑫⑭) → 엔진.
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

import { runInheritanceForm } from "../_inheritance-form-harness";
import type { FormState } from "@/components/calc/inheritance/shared";

const TITLE = "영농상속재산 전부를 영농에 종사하는 상속인이 받았습니다";
const form = (over: Partial<FormState> = {}): Partial<FormState> => ({
  deathDate: "2016-01-15",
  heirs: [{ id: "a", relation: "child", name: "아들", birthDate: "1975-03-03", gender: "male", residentNumber: "750303-1000000" }],
  estateItems: [{ id: "e1", category: "cash", name: "예금", marketValue: 4_000_000_000 }],
  farmingAssetValue: "500000000",
  ...over,
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe("영농 전부 수령 확인 칸", () => {
  it("옛 이력(칸 없음) — 칸이 보이고, 끈 채 계산하면 0원", async () => {
    const r = await runInheritanceForm(form());
    expect(r.step4).toContain(TITLE);
    expect(r.result.deductionDetail.farmingDeduction).toBe(0);
  });

  it("켠 값은 요청 본문을 거쳐 엔진에 닿는다", async () => {
    const r = await runInheritanceForm(form({ farmingWholeReceiptConfirmed: true } as Partial<FormState>));
    expect((r.sent.deductionInput as { farmingWholeReceiptConfirmed?: boolean }).farmingWholeReceiptConfirmed).toBe(true);
    expect(r.result.deductionDetail.farmingDeduction).toBe(500_000_000);
  });

  it("분류 자산이 모두 합산에서 빠져도 칸이 보이고, 끈 채 계산하면 0원", async () => {
    const r = await runInheritanceForm(
      form({
        estateItems: [
          { id: "e1", category: "cash", name: "예금", marketValue: 4_000_000_000 },
          { id: "e2", category: "real_estate_land", name: "농지", marketValue: 500_000_000, farmingCategory: "farmland", farmingAcquisitionDate: "2015-06-01" },
        ],
      }),
    );
    expect(r.step4).toContain(TITLE);
    expect(r.result.deductionDetail.farmingDeduction).toBe(0);
  });

  it("칸을 비워 자동값이 가는 때에도, 평가액 합계를 넘으면 확인 칸이 보인다", async () => {
    // 평가액이 없는 재산에 협의분할 금액만 있다 — 자동값 5억 > 분류 재산 평가액 0
    const r = await runInheritanceForm(
      form({
        farmingAssetValue: "",
        farming: {
          type: "personal",
          decedentEightYearFarming: true,
          decedentResidenceMet: true,
          heirIsAdult: true,
          heirTwoYearFarming: true,
          heirResidenceMet: true,
          qualifiedHeirIds: ["a"],
        },
        estateItems: [
          { id: "e1", category: "cash", name: "예금", marketValue: 4_000_000_000 },
          { id: "e2", category: "real_estate_land", name: "농지", farmingCategory: "farmland", heirAllocations: [{ heirId: "a", amount: 500_000_000 }] },
        ],
      }),
    );
    expect(r.step4).toContain(TITLE);
  });

  it("다른 요건이 미충족이라 이미 0원이면 칸이 없다 — 저장된 확인 값이 있어도 같다", async () => {
    const farming = {
      type: "personal" as const,
      decedentEightYearFarming: false,
      decedentResidenceMet: true,
      heirIsAdult: true,
      heirTwoYearFarming: true,
      heirResidenceMet: true,
      qualifiedHeirIds: ["a"],
    };
    for (const farmingWholeReceiptConfirmed of [false, true]) {
      const r = await runInheritanceForm(form({ farming, farmingWholeReceiptConfirmed } as Partial<FormState>));
      expect(r.step4).not.toContain(TITLE);
      expect(r.result.deductionDetail.farmingDeduction).toBe(0);
      cleanup();
      sessionStorage.clear();
    }
  });

  it("2016.2.5. 이후 상속에는 칸이 없다", async () => {
    const r = await runInheritanceForm(form({ deathDate: "2016-02-05" }));
    expect(r.step4).not.toContain(TITLE);
    expect(r.result.deductionDetail.farmingDeduction).toBe(500_000_000);
  });
});
