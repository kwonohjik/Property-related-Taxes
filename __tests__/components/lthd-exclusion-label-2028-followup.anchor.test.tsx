/**
 * @vitest-environment jsdom
 *
 * SR1225-63 후속 — 2028.1.1. 이후 양도에서 일반 경로 밖의 화면 · 고지(재개발 · §155⑳ · 겸용 · 부수토지 카드 · 신고서 · 중과 보유기간 줄)가
 * 옛 §95② 괄호를 적던 것을 §95④로 바꾼다. 부담부증여 카드는 배제 문구가 있으면 앞머리 「장기보유특별공제:」를 덧붙이지 않는다.
 * 2027.12.31. 이전 양도는 문구가 그대로다. 공제액 · 세액은 바뀌지 않는다.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { calculateTransferTax, type TransferTaxInput } from "@/lib/tax-engine/transfer-tax";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { RedevelopmentDetailCard } from "@/components/calc/results/transfer/RedevelopmentDetailCard";
import { MixedUseResultCard } from "@/components/calc/results/mixed-use/MixedUseResultCard";
import { usageChangeSurchargeLthdText } from "@/components/calc/results/mixed-use/MixedUseUsageChangeRows";
import { SurchargeHoldingStartLine } from "@/components/calc/results/surcharge/SurchargeHoldingStartLine";
import { BurdenedTransferTaxResultCard } from "@/components/calc/results/BurdenedTransferTaxResultCard";
import { resolveBreakdownLthdExclusionLabel } from "@/components/calc/results/transfer/filing-form-codes";
import { appurtenantCardSurchargeNoticeText } from "@/lib/tax-engine/appurtenant-card-surcharge";
import { rentalSurchargeLthdExcluded } from "@/lib/tax-engine/transfer-tax-rental-housing-step-notices";
import { LTHD_EXCLUSION_LABEL, lthdExclusionLabel } from "@/lib/tax-engine/legal-codes/transfer";
import { calcMixedUseTransferTaxIdN } from "../tax-engine/_helpers/mixed-use-identity-std";
import { baseTransferInput, makeMockRatesWithHouseEngine } from "../tax-engine/_helpers/mock-rates";
import { mixedUseCase14 } from "../tax-engine/_helpers/mixed-use-fixture";
import { case44RedevelopmentInfo } from "../tax-engine/transfer-tax/redevelopment/_helpers";
import { gift } from "../api/_gift-burdened-pr7-harness";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer.types";

vi.mock("@/lib/db/tax-rates", async (o) => {
  const a = await o<typeof import("@/lib/db/tax-rates")>();
  return { ...a, preloadTaxRates: vi.fn(async (_t: unknown, d: Date) => a.loadFallbackTransferRates(d)) };
});
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60000 }),
  shouldBypassRateLimit: vi.fn().mockReturnValue(true),
}));

afterEach(cleanup);

const BEFORE = "2026-06-01";
const AFTER = "2028-06-01";
const L2028 = lthdExclusionLabel("multi_house_surcharge", AFTER);
const rates = makeMockRatesWithHouseEngine();
const text = () => document.body.textContent ?? "";

const apt = (transferDate: string) =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "redevelopment_apt", transferPrice: 525_000_000, transferDate: new Date(transferDate), acquisitionDate: new Date("2005-04-09"),
      acquisitionPrice: 0, expenses: 0, useEstimatedAcquisition: true, isOneHousehold: false, householdHousingCount: 3, isRegulatedArea: true,
      wasRegulatedAtAcquisition: true, residencePeriodMonths: 0, redevelopment: case44RedevelopmentInfo(),
    } as Partial<TransferTaxInput>),
    rates,
  );

describe("일반 주택 — 배제 행의 근거 조문", () => {
  const house = (transferDate: string) =>
    calculateTransferTax(
      baseTransferInput({
        transferDate: new Date(transferDate), isOneHousehold: false, householdHousingCount: 3, isRegulatedArea: true,
        wasRegulatedAtAcquisition: true, residencePeriodMonths: 0,
      }),
      rates,
    );
  const bases = (d: string) => {
    const r = house(d);
    const items = buildStatementItems(r, { ...createDefaultTransferFormData(), transferDate: d }, undefined, undefined, undefined);
    return [
      r.lthdExclusionReason,
      r.steps.find((s) => s.label === "장기보유특별공제")!.legalBasis,
      ...["ltDeduction", "ltHoldingPart", "ltResidencePart"].map((k) => items.get(k)!.legalBasis),
    ];
  };

  it("2028년 이후는 산식과 같이 §95④2호 — 그 전은 종전 근거", () => {
    const b = "소득세법 §95 ④2호";
    expect(bases(AFTER)).toEqual(["multi_house_surcharge", b, b, b, b]);
    expect(bases(BEFORE)).toEqual(["multi_house_surcharge", "소득세법 §95 ②", "소득세법 §95 ②", "소득세법 §95②", "소득세법 §95②"]);
  });
});

describe("재개발", () => {
  const step = (d: string) => apt(d).steps.find((s) => s.label === "장기보유특별공제 배제 (다주택 중과)")!;

  it("계산 단계 — 2028년 이후는 §95④, 그 전은 §95② 괄호 원문", () => {
    expect(step(AFTER).formula).toContain(L2028);
    expect(step(AFTER).formula).not.toContain("§95②");
    expect(step(AFTER).legalBasis).toBe("소득세법 §95 ④2호");
    expect(step(BEFORE).formula).toContain("§95② 괄호 — ");
  });

  it("상세 카드 배너", () => {
    const r = apt(AFTER);
    render(<RedevelopmentDetailCard detail={r.redevelopmentDetail!} lthdExclusionReason={r.lthdExclusionReason} transferDate={AFTER} />);
    expect(screen.getByText(L2028)).toBeInTheDocument();
    cleanup();
    render(<RedevelopmentDetailCard detail={apt(BEFORE).redevelopmentDetail!} lthdExclusionReason="multi_house_surcharge" transferDate={BEFORE} />);
    expect(screen.getByText(LTHD_EXCLUSION_LABEL.multi_house_surcharge)).toBeInTheDocument();
    expect(screen.getByText("§95② 본문 괄호")).toBeInTheDocument();
  });

  it("상세명세서 장특 행", () => {
    const row = (d: string) =>
      buildStatementItems(apt(d), { ...createDefaultTransferFormData(), transferDate: d }, undefined, undefined, undefined).get("ltDeduction")!;
    expect([row(AFTER).formula, row(AFTER).legalBasis]).toEqual([`0 — ${L2028}`, "소득세법 §95 ④2호·§104⑦"]);
    expect([row(BEFORE).formula, row(BEFORE).legalBasis]).toEqual([`0 — ${LTHD_EXCLUSION_LABEL.multi_house_surcharge}`, "소득세법 §95② 본문 괄호 · §104⑦"]);
  });
});

describe("고지 · 신고서 · 보유기간 줄", () => {
  it("§155⑳ 다주택 중과 장특 배제 고지", () => {
    expect(rentalSurchargeLthdExcluded(new Date(AFTER))).toEqual({
      notice: "다주택 중과세율을 적용하는 주택이라 장기거주 소득공제를 적용하지 않았습니다(소득세법 §95 ④2호 — 제104조제7항 각 호에 따른 자산은 공제 대상에서 제외).",
      basis: "소득세법 §95 ④2호",
    });
    expect(rentalSurchargeLthdExcluded(new Date(BEFORE)).basis).toBe("소득세법 §95②");
    expect(rentalSurchargeLthdExcluded(new Date(BEFORE)).notice).toContain("(소득세법 §95② — ");
  });

  it("부수토지 카드 고지", () => {
    const after = appurtenantCardSurchargeNoticeText(new Date(AFTER));
    expect(after).toContain("장기거주 소득공제는 배제했습니다(소득세법 §95 ④2호 — §104⑦ 각 호 자산).");
    expect(after).not.toContain("§95②");
    expect(appurtenantCardSurchargeNoticeText(new Date("2027-06-01"))).toContain("§95② 본문 괄호");
  });

  it("연간 합산 신고서의 배제 사유 — 엔진 산식의 연혁을 따른다", () => {
    const p = (formula: string) =>
      ({ lthdExclusionReason: "multi_house_surcharge", longTermHoldingDeduction: 0, taxableGain: 100, transferGain: 100, income: 100, steps: [{ label: "장기보유특별공제", formula, amount: 0 }] }) as never;
    expect(resolveBreakdownLthdExclusionLabel(p(`0 — ${L2028}`))).toBe(L2028);
    expect(resolveBreakdownLthdExclusionLabel(p(`0 — ${LTHD_EXCLUSION_LABEL.multi_house_surcharge}`))).toBe(LTHD_EXCLUSION_LABEL.multi_house_surcharge);
  });

  it("중과 보유기간 기산일 줄", () => {
    const evaluation = { holdingStart: { provision: "12의2", startDate: new Date("2010-01-01"), kind: "redev_land_completion" } } as never;
    render(<SurchargeHoldingStartLine evaluation={evaluation} cardShown={false} lthdExclusionReason="multi_house_surcharge" transferDate={AFTER} />);
    expect(text()).toContain(L2028);
    expect(text()).not.toContain("§95②");
    // 자산 breakdown(함께 양도 · 연간 합산)은 양도일 대신 엔진 산식을 넘긴다
    cleanup();
    render(<SurchargeHoldingStartLine evaluation={evaluation} cardShown={false} lthdExclusionReason="multi_house_surcharge" steps={[{ formula: `0 — ${L2028}` }]} />);
    expect(text()).toContain(L2028);
  });
});

describe("겸용", () => {
  const card = (d: string) => {
    cleanup();
    const b = calcMixedUseTransferTaxIdN(3_000_000_000, new Date(d), { ...mixedUseCase14(), isOneHouseExempt: false, surchargeFallback: { isRegulatedArea: true, householdHousingCount: 2 } }, makeMockRatesWithHouseEngine());
    render(<MixedUseResultCard breakdown={b} formData={{ ...createDefaultTransferFormData(), transferDate: d }} />);
    return text();
  };

  it("주택분 장특 배제 산식", () => {
    expect(card(AFTER)).toContain("중과 대상 주택 — 장기거주 소득공제 배제 (소득세법 §95 ④2호·§104⑦)");
    expect(card(AFTER)).not.toContain("§95② 본문 괄호");
    expect(card(BEFORE)).toContain("중과 대상 주택 — 장기보유특별공제 배제 (소득세법 §95② 본문 괄호·§104⑦)");
  });

  it("용도변경 부분의 배제 문구", () => {
    expect(usageChangeSurchargeLthdText(AFTER)).toContain("장기거주 소득공제 배제(소득세법 §95 ④2호·§104⑦ — ");
    expect(usageChangeSurchargeLthdText(BEFORE)).toContain("장기보유특별공제 배제(소득세법 §95② 본문 괄호·§104⑦ — ");
  });
});

describe("부담부증여 카드 — 배제 문구만 한 번", () => {
  const show = async (transferDate: string) => {
    cleanup();
    const r = await gift("2026-07-01", { acquisitionDate: new Date("2005-01-01"), standardPriceAtAcquisition: 200_000_000, isRegulatedArea: undefined, householdHousingCount: 2 }, { pnu: "1168010600100120034", standardPrice: 900_000_000, debt: 400_000_000 });
    render(<BurdenedTransferTaxResultCard transferTaxResults={[r as unknown as TransferTaxResult]} transferDate={transferDate} />);
    return text();
  };

  it("앞머리 「장기보유특별공제:」를 덧붙이지 않는다", async () => {
    const after = await show(AFTER);
    expect(after).toContain(L2028);
    expect(after).not.toContain("장기보유특별공제: ");
    const before = await show(BEFORE);
    expect(before).toContain(LTHD_EXCLUSION_LABEL.multi_house_surcharge);
    expect(before).not.toContain("장기보유특별공제: ");
  });
});
