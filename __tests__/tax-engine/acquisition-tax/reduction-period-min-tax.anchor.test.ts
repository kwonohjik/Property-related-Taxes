/**
 * 취득세 감면 코드 리뷰 2026-12 — AR-05 기간 만료일(민법 §157·§160) · AR-07 §177의2 200만원 판정 세액
 *
 * AR-05: 「~한 날부터 N년」 만료일은 기산일(다음 날)의 응당일 전날이다(지방세기본법 §23 → 민법 §157·§160②③).
 *        `addMonths(기준일, N×12)`는 평년 2.28. 기준·윤년 만료에서 하루 짧다(2023-02-28 + 1년 → 2024-02-28 · 법정 2024-02-29).
 * AR-07: §177의2① 200만원 판정은 「「지방세법」에 따라 산출한 취득세의 세액」 — §73 등을 먼저 적용하고 남은 세액(R)에
 *        감면을 거는 순차 적용에서도 1차 감면 전 산출세액이다(§73 D-14·§74 D-16과 같은 축).
 */
import { describe, it, expect } from "vitest";
import { replBuy } from "../_helpers/replacement";
import { calamityDeadline } from "../../../lib/tax-engine/acquisition-veteran-calamity-era";
import { resolveReturnFarmPeriod } from "../../../lib/tax-engine/acquisition-agri-era";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const repl73 = (basis: string, acq: string) =>
  replBuy(300_000_000, 300_000_000, acq, {
    replacementStartDate: "2022-12-01",
    replacementBasisDate: basis,
    replacementContractDate: "2023-03-02",
  });

describe("AR-05 §73 대체취득 기한 — 마지막 보상금 받은 날부터 1년", () => {
  it("평년 2023-02-28 수령 → 만료 2024-02-29(윤년) · 2024-02-29 취득 성립 · 2024-03-01 불성립", () => {
    expect(repl73("2023-02-28", "2024-02-29").replacementDetail?.isEligible).toBe(true);
    expect(repl73("2023-02-28", "2024-03-01").replacementDetail?.isEligible).toBe(false);
  });
  it("대조 — 윤년 2024-02-29 수령 → 만료 2025-02-28 · 2025-03-01 불성립", () => {
    const ok = replBuy(300_000_000, 300_000_000, "2025-02-28", { replacementBasisDate: "2024-02-29", replacementContractDate: "2024-12-01" });
    const ng = replBuy(300_000_000, 300_000_000, "2025-03-01", { replacementBasisDate: "2024-02-29", replacementContractDate: "2024-12-01" });
    expect(ok.replacementDetail?.isEligible).toBe(true);
    expect(ng.replacementDetail?.isEligible).toBe(false);
  });
});

describe("AR-05 §92① 복구 기한 — 멸실일부터 2년", () => {
  it("2022-02-28 멸실 → 2024-02-29 · 2024-06-10 → 2026-06-10 · 2024-02-29 → 2026-02-28", () => {
    expect(calamityDeadline("2022-02-28")).toBe("2024-02-29");
    expect(calamityDeadline("2024-06-10")).toBe("2026-06-10");
    expect(calamityDeadline("2024-02-29")).toBe("2026-02-28");
  });
});

describe("AR-05 §6④ 귀농일부터 3년", () => {
  it("2021-02-28 귀농 → 만료 2024-02-29 · 그날 취득은 3년 이내", () => {
    const p = resolveReturnFarmPeriod("2024-02-29", "2021-02-28", true);
    expect(p.threeYearEnd).toBe("2024-02-29");
    expect(p.kind).toBe("within_3y");
    expect(resolveReturnFarmPeriod("2024-03-01", "2021-02-28", true).kind).toBe("outside");
  });
});

describe("AR-07 §73 순차 + 민간임대 면제 — 200만원 판정은 1차 감면 전 산출세액", () => {
  const rental = {
    areaSqm: 55, isPrivateRentalReduction: true, rentalRegistrationType: "public_support", rentalRegistrationDate: "2025-06-10",
    rentalUnitKind: "other_multi_unit", rentalFirstFromBuilder: true, minTaxSameOwnerPriorTax: 0,
  } as Partial<AcquisitionTaxInput>;
  it("3억·보상금 1.5억 → 산출 3,000,000 > 200만 → R 1,500,000에 85% 감면(면제 아님)", () => {
    const r = replBuy(300_000_000, 150_000_000, "2025-06-10", rental);
    expect(r.acquisitionTax).toBe(3_000_000);
    expect(r.replacementDetail?.amount).toBe(1_500_000);
    expect(r.privateRentalDetail?.minTaxJudgedTax).toBe(3_000_000);
    expect(r.privateRentalDetail?.minTaxApplied).toBe(true);
    expect(r.stackedReduction).toMatchObject({ type: "private_rental", amount: 1_275_000, remainingTax: 1_500_000 });
    expect(r.totalTaxAfterReduction).toBe(247_500);
  });
  it("형제 — 산출세액 200만 이하(2억·보상금 1억)는 면제 유지", () => {
    const r = replBuy(200_000_000, 100_000_000, "2025-06-10", rental);
    expect(r.acquisitionTax).toBe(2_000_000);
    expect(r.privateRentalDetail?.minTaxApplied).toBe(false);
    expect(r.stackedReduction).toMatchObject({ type: "private_rental", amount: 1_000_000 });
  });
});
