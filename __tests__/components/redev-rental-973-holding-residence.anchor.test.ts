/**
 * anchor — 재개발 × 조특법 §97의3 특례의 「보유 기간분」·「거주 기간분」 (2026-12-25 사용자 요청).
 *
 * 종전: 특례를 적용하면 분기의 보유분·거주분 분해를 지워 신고서·상세명세서가 전액을 보유분, 거주분을 0으로 적었다(표2 대상이어도).
 * → 재개발이 아닌 주택(`pushLongTermHoldingSteps`)·토지건물 분리(`splitLthdEchoWithRental97`)와 같은 규약:
 *   임대분 특례 공제는 전부 보유분, 거주분 = 비임대분 × 표2 거주기간별 공제율. 합 = 공제액. 세액·공제액 불변.
 *
 * 시료: 교재 사례 45(1세대1주택 · 15억 · 종전주택 거주 66개월 → 기존건물분 표2 보유 40% + 거주 20% · 청산금분 표1) + 임대분 1/2.
 *   인가전 분 과세 차익 4천만 → 2천만 × 70% + 2천만 × 60% = 26,000,000 · 거주분 2천만 × 20% = 4,000,000 · 보유분 22,000,000
 *
 * | # | 주장 |
 * |---|---|
 * | HR-1 | 분기 분해 손계산 · 모든 분기 보유분 + 거주분 = 공제액 · 청산금분(표1) 거주분 0 |
 * | HR-2 | 신고서 표 = 상세명세서 = 합산 echo · 분기 행 산식 |
 * | HR-3 | 전부 임대분 → 거주분 0 · 「표1」로 적지 않는다 |
 * | HR-4 | 표1(거주 0) + 특례 → 전액 보유분 (종전 그대로) |
 * | HR-5 | 같은 차익·율의 일반 주택과 거주분 규약이 같다 |
 * | HR-6 | 토지 출자 명세서 — 특례를 적용해도 표2로 적는다 |
 */
import { describe, it, expect } from "vitest";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { applyRental97LthdSpecial } from "@/lib/tax-engine/transfer-tax-redevelopment-lthd";
import { resolveLthdPartsEcho } from "@/lib/tax-engine/transfer-tax-aggregate-display-echo";
import { buildRows } from "@/components/calc/results/transfer/FilingFormTableHelpers";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { applyLandContribOverrides } from "@/components/calc/results/transfer/DetailedStatementRedevOverrides";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";
import { makeMockRates, baseTransferInput } from "../tax-engine/_helpers/mock-rates";
import { case45RedevelopmentInfo } from "../tax-engine/transfer-tax/redevelopment/_helpers";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
const R973 = {
  type: "rental_97_3", registrationDate: D("2013-01-01"), rentalStartDate: D("2013-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2013-01-01"),
  isNationalHousingScale: true, officialPriceAtStart: 300_000_000, region: "capital", isPrivateConstructionRental: true, rentalContinuesToTransfer: true,
};
const run = (priorMonths: number, reductions: unknown[]): Any =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "redevelopment_apt", transferPrice: 1_500_000_000, transferDate: D("2023-02-16"), acquisitionDate: D("2007-04-09"), acquisitionPrice: 450_000_000,
      expenses: 0, useEstimatedAcquisition: false, isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: priorMonths,
      standardPriceAtAcquisition: 200_000_000, standardPriceAtTransfer: 400_000_000,
      redevelopment: { ...case45RedevelopmentInfo(), priorHouseResidenceMonths: priorMonths, postApprovalExpenses: 0, transferExpense: 9_000_000 },
      reductions,
    } as never),
    makeMockRates(),
  );
const fd = () => ({ ...createDefaultTransferFormData(), contractTotalPrice: "1500000000" });
const filing = (r: Any) => {
  const rows = buildRows(r, "redev-4split", fd()) as Any[];
  const get = (label: string) => rows.find((x) => x.label === label)!.values;
  return { holding: get(" 보유 기간분 장특"), residence: get(" 거주 기간분 장특") };
};
const statement = (r: Any) => {
  const items = buildStatementItems(r, fd(), undefined, undefined, undefined);
  return { hold: items.get("ltHoldingPart")! as Any, res: items.get("ltResidencePart")! as Any };
};
const BRANCHES = ["preApproval", "postApprovalExistingHouse", "settlement"] as const;

describe("재개발 × §97의3 — 보유분·거주분", () => {
  const r = run(66, [R973]);
  const d = r.redevelopmentDetail;

  it("HR-1 분기 분해 — 거주분은 비임대분 × 20%, 나머지는 보유분", () => {
    expect(r.rental97LthdDetail).toMatchObject({ specialApplied: true, rentalGainRatio: 0.5 });
    expect(d.preApproval).toMatchObject({ gain: 40_000_000, lthd: 26_000_000, lthdHoldingPart: 22_000_000, lthdResidencePart: 4_000_000 });
    expect(d.preApproval.rental973Lthd.baseResidenceRate).toBe(0.2);
    for (const b of BRANCHES) expect(d[b].lthdHoldingPart + d[b].lthdResidencePart).toBe(d[b].lthd);
    const post = d.postApprovalExistingHouse;
    expect(post.lthdResidencePart).toBe(Math.floor((post.rental973Lthd.nonRentalGain * 20) / 100));
    expect(d.settlement.lthdResidencePart).toBe(0);
    expect(d.settlement.rental973Lthd.baseResidenceRate).toBeUndefined();
  });

  it("HR-2 신고서 = 명세서 = 합산 echo · 산식", () => {
    const residence = d.preApproval.lthdResidencePart + d.postApprovalExistingHouse.lthdResidencePart;
    const f = filing(r);
    const s = statement(r);
    expect(residence).toBeGreaterThan(4_000_000);
    expect(f.residence).toMatchObject({ preApproval: 4_000_000, settlement: 0, total: residence });
    expect(f.holding).toMatchObject({ preApproval: 22_000_000, total: r.longTermHoldingDeduction - residence });
    expect([s.hold.value, s.res.value]).toEqual([f.holding.total, f.residence.total]);
    expect(resolveLthdPartsEcho(r)).toEqual({ holding: f.holding.total, residence: f.residence.total });
    expect(s.res.perAsset[0].formula).toBe(
      "그 밖의 양도차익 20,000,000 × 20% = 4,000,000 (§95② 표2 거주기간별 공제율 — 임대기간 분 양도차익은 조특법 §97의3 특례 공제율만 적용)",
    );
    expect(s.hold.perAsset[0].formula).toBe("장기보유특별공제 26,000,000 − 거주기간분 4,000,000 = 22,000,000 (조특법 §97의3 특례 공제 포함)");
  });

  it("HR-3 전부 임대분 — 거주분 0 · 「표1」이라고 적지 않는다", () => {
    const all = { ...r, redevelopmentDetail: applyRental97LthdSpecial(run(66, []).redevelopmentDetail, { overrideRate: 0.7, rentalGainRatio: 1, rentalGainFraction: { num: 1, den: 1 } }, "apt") };
    const s = statement(all);
    expect(s.res.value).toBe(0);
    expect(s.res.formula).toBe("0 (조특법 §97의3 특례 공제율은 거주기간별 공제율이 아니다)");
    expect(s.hold.value).toBe(all.redevelopmentDetail.total.lthd);
  });

  it("HR-4 표1(거주 0) + 특례 — 전액 보유분", () => {
    const t1 = run(0, [R973]);
    expect(t1.rental97LthdDetail.specialApplied).toBe(true);
    expect(filing(t1).residence.total).toBe(0);
    expect(filing(t1).holding.total).toBe(t1.longTermHoldingDeduction);
    expect(statement(t1).res.formula).toBe("0 (거주기간 공제가 있는 분기 없음 — 표1)");
  });

  it("HR-5 일반 주택(재개발 아님)도 거주분 = 비임대분 × 거주기간별 공제율", () => {
    const h: Any = calculateTransferTax(
      baseTransferInput({
        propertyType: "housing", transferPrice: 1_500_000_000, transferDate: D("2023-02-16"), acquisitionDate: D("2007-04-09"), acquisitionPrice: 450_000_000, expenses: 0,
        isOneHousehold: true, householdHousingCount: 1, residencePeriodMonths: 66, standardPriceAtAcquisition: 200_000_000, standardPriceAtTransfer: 400_000_000, reductions: [R973],
      } as never),
      makeMockRates(),
    );
    const residence = h.steps.find((x: Any) => x.label.includes("거주 기간분")).amount;
    expect(residence).toBe(Math.floor((h.rental97LthdDetail.nonRentalGainApplied * 20) / 100));
    expect(residence).toBeGreaterThan(0);
  });

  it("HR-6 토지 출자 명세서 — 특례 뒤에도 비임대분이 표2면 표2로 적는다", () => {
    const redev = structuredClone(d);
    redev.landContribDetail = { convertedAcquisition: 0, estimatedDeduction: 0, landStdPriceAtAcq: 0, landStdPriceAtApproval: 0 };
    redev.preApproval = applyRental97LthdSpecial(run(66, []).redevelopmentDetail, { overrideRate: 0.7, rentalGainRatio: 1, rentalGainFraction: { num: 1, den: 1 } }, "right").preApproval;
    const items = new Map<string, Any>([["ltHoldingPart", { value: 0 }], ["ltResidencePart", { value: 0 }]]);
    applyLandContribOverrides(items, redev, 1_500_000_000);
    expect(items.get("ltHoldingPart").value).toBe(28_000_000);
    expect(items.get("ltHoldingPart").legalBasis).toContain("표2");
    expect(items.get("ltResidencePart").value).toBe(0);
  });
});
