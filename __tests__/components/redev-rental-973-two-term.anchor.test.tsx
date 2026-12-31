/**
 * anchor — 재개발 분기 × 조특법 §97의3 특례의 공제 산식을 두 항으로 적는다 (2026-12-25 사용자 결정 「나눠 표시해」).
 *
 * 특례 분기의 `lthdRate`는 특례율과 일반 공제율을 섞은 값(예 70%·30% → 50%)이라 법정 공제율표에 없는데, 계산 단계·상세명세서·결과 카드가
 * 「양도차익 × 50%」 한 항으로 적었다. → 엔진 echo `rental973Lthd`로 「임대기간 분 × 특례율 + 그 밖 × 일반 공제율」. 세액·공제액 불변.
 *
 * | # | 사안 | 주장 |
 * |---|---|---|
 * | TT-1 | 완공 APT(사례 44) · 임대분 1/2 · 70%/30% | echo 합 = 분기 차익·공제액 · 단계·명세서·카드 두 항 · 혼합 율 50% 없음 |
 * | TT-2 | 입주권 납부 · 50%/18% | 인가전 분만 두 항 · 인가후 분 echo 없음 |
 * | TT-3 | 입주권 수령 카드 | 두 항 + 비임대분의 표 표기(표1 / 표2 표지면 표2) |
 * | TT-4 | 입주권 + 주택 함께 양도(실제 ⑧→④→⑫⑭) | 합산 명세서 자산 행에 두 항 |
 * | TT-5 | 두 분기 상계 · 전부 임대분 · 산정 근거 | 「기존건물분 … 중」 · 한 항 · 근거는 비임대분이 있을 때만 |
 * | TT-6 | 토지 출자 명세서 | 라벨 율·산식 두 항 |
 * | TT-7 | 특례 없음 · §97의4 · echo 없는 옛 이력 | 종전 한 항 |
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
vi.mock("@/lib/db/tax-rates", async (o) => ({ ...(await o<typeof import("@/lib/db/tax-rates")>()), preloadTaxRates: vi.fn() }));
vi.mock("@/lib/api/rate-limit", async (o) => ({
  ...(await o<typeof import("@/lib/api/rate-limit")>()),
  checkRateLimit: vi.fn().mockReturnValue({ allowed: true, limit: 30, remaining: 29, resetAt: Date.now() + 60_000 }),
}));
import { preloadTaxRates } from "@/lib/db/tax-rates";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { applyRental97LthdSpecial } from "@/lib/tax-engine/transfer-tax-redevelopment-lthd";
import { emitRedevelopmentSteps } from "@/lib/tax-engine/transfer-tax-redevelopment-transforms";
import { buildRedevLthdFormula } from "@/components/calc/results/transfer/DetailedStatementRedevelopmentBuilders";
import { applyLandContribOverrides } from "@/components/calc/results/transfer/DetailedStatementRedevOverrides";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { RedevelopmentDetailCard } from "@/components/calc/results/transfer/RedevelopmentDetailCard";
import { aggregateToFilingResult } from "@/components/calc/results/BundledAllocationCard";
import { getReductionDefault } from "@/components/calc/transfer/UnifiedReductionPanel-defaults";
import { createDefaultTransferFormData, makeDefaultAsset } from "@/lib/stores/calc-wizard-store";
import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { CalculationStep } from "@/lib/tax-engine/types/transfer.types";
import { withTestAddress } from "@/__tests__/fixtures/transfer-test-address";
import { rosterForDeclaredCount } from "@/__tests__/calc/_helpers/roster-for-declared-count";
import { case44RedevelopmentInfo } from "@/__tests__/tax-engine/transfer-tax/redevelopment/_helpers";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";
import { runCalc } from "../calc/_helpers/redev-one-house-route";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
beforeEach(() => { vi.mocked(preloadTaxRates).mockResolvedValue(makeMockRates()); });

const R973 = {
  type: "rental_97_3", registrationDate: D("2013-01-01"), rentalStartDate: D("2013-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2013-01-01"),
  isNationalHousingScale: true, officialPriceAtStart: 300_000_000, region: "capital", isPrivateConstructionRental: true, rentalContinuesToTransfer: true,
};
const R974 = {
  type: "rental_97_4", registrationDate: D("2013-05-01"), rentalStartDate: D("2013-06-01"), isTaxRegistered: true, taxRegistrationDate: D("2013-05-01"),
  rental974Category: "purchase_a", officialPriceAtStart: 500_000_000, region: "capital",
};
const RIGHT_973 = {
  type: "rental_97_3", registrationDate: D("2014-01-01"), rentalStartDate: D("2014-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2014-01-01"),
  officialPriceAtStart: 200_000_000, isNationalHousingScale: true, region: "capital", rentIncreaseViolated: false,
  rentalContinuesToTransfer: false, rentalEndDate: D("2022-01-01"), autoCancelled973: true,
  stdPriceAtAcquisition: 100_000_000, stdPriceAtRentalStart: 150_000_000, stdPriceAtRentalEnd: 250_000_000, stdPriceAtTransfer: 300_000_000,
};

const calc = (input: Any): Any => calculateTransferTax(baseTransferInput(input), makeMockRates());
const apt = (reductions: unknown[]) =>
  calc({
    propertyType: "redevelopment_apt", transferPrice: 525_000_000, transferDate: D("2026-02-16"), acquisitionDate: D("2005-04-09"), acquisitionPrice: 0,
    expenses: 0, useEstimatedAcquisition: true, isOneHousehold: false, residencePeriodMonths: 0, standardPriceAtAcquisition: 200_000_000,
    standardPriceAtTransfer: 400_000_000, redevelopment: case44RedevelopmentInfo(), reductions,
  });
const right = (dir: "pay" | "receive", settlementAmount: number) =>
  calc({
    propertyType: "right_to_move_in", transferPrice: 700_000_000, transferDate: D("2024-06-01"), acquisitionPrice: 150_000_000, acquisitionDate: D("2013-06-30"),
    expenses: 0, isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0, standardPriceAtAcquisition: 100_000_000, standardPriceAtTransfer: 300_000_000,
    redevelopment: {
      subject: "right", approvalLawBasis: "urban_renovation_art_74", approvalDate: D("2023-03-01"), rightsValue: 350_000_000, settlementDirection: dir, settlementAmount,
      ...(dir === "receive" ? { salePriceTotal: 350_000_000 - settlementAmount } : {}),
      preApprovalExpenses: 0, postApprovalExpenses: 0, originalAssetType: "housing", isSuccessorMember: false,
    },
    reductions: [RIGHT_973],
  });
const lthdRows = (result: Any, subject: "apt" | "right", dir: "pay" | "receive"): Any[] => {
  const asset = { assetId: "p", assetKind: subject === "apt" ? "redevelopment_apt" : "right_to_move_in", redevSubject: subject, redevSettlementDirection: dir, residenceInputMode: "months", residencePeriods: [] } as unknown as AssetForm;
  const form = { ...createDefaultTransferFormData(), assets: [asset] } as unknown as TransferFormData;
  return buildStatementItems(result, form, asset, undefined, undefined).get("ltDeduction")!.perAsset ?? [];
};
const cardText = (detail: Any, subject: "apt" | "right", dir: "pay" | "receive") =>
  render(<RedevelopmentDetailCard detail={detail} subject={subject} settlementDirection={dir} />).container.textContent ?? "";
const stepFormula = (steps: CalculationStep[], label: string) => String(steps.find((s) => s.label === label)?.formula);
const BRANCHES = ["preApproval", "postApprovalExistingHouse", "settlement"] as const;

describe("TT-1 완공 APT — 세 분기 모두 두 항", () => {
  const r = apt([R973]);
  const d = r.redevelopmentDetail;

  it("echo — 차익·공제액의 합이 분기 값과 같고 공제액은 종전 그대로", () => {
    expect(r.longTermHoldingDeduction).toBe(144_222_954);
    for (const b of BRANCHES) {
      const e = d[b].rental973Lthd;
      expect(e).toMatchObject({ overrideRate: 0.7, baseRate: 0.3 });
      expect(e.rentalGain + e.nonRentalGain).toBe(d[b].gain);
      expect(e.rentalDeduction + e.nonRentalDeduction).toBe(d[b].lthd);
    }
    expect(d.preApproval.rental973Lthd).toMatchObject({ rentalGain: 37_722_958, nonRentalGain: 37_722_959, rentalDeduction: 26_406_070, nonRentalDeduction: 11_316_887 });
  });

  it("계산 단계(전체 계산 과정·PDF)", () => {
    expect(stepFormula(r.steps, "인가전 분 장기보유공제")).toMatch(/^임대기간 분 양도차익 37,722,958 × 70% \+ 그 밖의 양도차익 37,722,959 × 30% \(보유 20년 10개월, /);
    for (const s of r.steps.filter((x: Any) => x.label.endsWith("장기보유공제"))) expect(s.formula).not.toContain("50%");
  });

  it("상세명세서 분기 행", () => {
    const rows = lthdRows(r, "apt", "pay");
    expect(rows).toHaveLength(3);
    expect(rows[2].formula).toBe("임대기간 분 양도차익 31,670,608 × 70% + 그 밖의 양도차익 31,670,609 × 30% (보유 16년 3개월) = 31,670,607");
    for (const row of rows) expect(row.formula).not.toContain("50%");
  });

  it("재개발 결과 카드 — 율 둘과 항별 금액", () => {
    const t = cardText(d, "apt", "pay");
    expect(t.match(/임대분 70% · 그 밖 30%\)/g)).toHaveLength(3);
    expect(t).toContain("임대기간 분 양도차익 74,829,391 × 70%52,380,573그 밖의 양도차익 74,829,392 × 30%22,448,817장기보유특별공제74,829,390");
    expect(t).not.toContain("50.0%");
  });
});

describe("TT-2·3 조합원입주권 — 인가전 분만", () => {
  it("TT-2 납부 — 인가전 분 50%·18% · 인가후 분은 echo 없음", () => {
    const r = right("pay", 0);
    expect(r.longTermHoldingDeduction).toBe(68_000_000);
    expect(r.redevelopmentDetail.settlement.rental973Lthd).toBeUndefined();
    expect(stepFormula(r.steps, "인가전 분 장기보유공제")).toContain("임대기간 분 양도차익 100,000,000 × 50% + 그 밖의 양도차익 100,000,000 × 18%");
    expect(lthdRows(r, "right", "pay")[0].formula).toBe("임대기간 분 양도차익 100,000,000 × 50% + 그 밖의 양도차익 100,000,000 × 18% (보유 9년 8개월) = 68,000,000");
    expect(cardText(r.redevelopmentDetail, "right", "pay")).toContain("임대분 50% · 그 밖 18%)");
  });

  it("TT-3 수령 카드 — 표는 비임대분 공제율의 표다(특례 전 표2였으면 표2)", () => {
    const d = right("receive", 50_000_000).redevelopmentDetail;
    expect(cardText(d, "right", "receive")).toContain("장기보유공제 (임대분 50% · 그 밖 18%(표1) · 만 9년 8개월)");
    const raw = structuredClone(d);
    delete raw.preApproval.rental973Lthd;
    Object.assign(raw.preApproval, { lthdRate: 0.44, lthdHoldingPart: 1, lthdResidencePart: 1 });
    const t2 = applyRental97LthdSpecial(raw, { overrideRate: 0.5, rentalGainRatio: 0.5, rentalGainFraction: { num: 1, den: 2 } }, "right");
    expect(t2.preApproval.rental973Lthd?.baseTable2).toBe(true);
    expect(cardText(t2, "right", "receive")).toContain("임대분 50% · 그 밖 44%(표2)");
  });
});

describe("TT-4 함께 양도 — 합산 명세서 자산 행 (실제 계산 경로)", () => {
  it("입주권 행에 두 항 · 특례 반영 표기", async () => {
    const f = withTestAddress(createDefaultTransferFormData());
    const over = [
      {
        assetKind: "right_to_move_in", isSuccessorRightToMoveIn: false, redevSubject: "right", acquisitionCause: "purchase", acquisitionDate: "2013-06-30",
        useEstimatedAcquisition: false, fixedAcquisitionPrice: "", actualSalePrice: "700000000", redevApprovalLawBasis: "urban_renovation_art_74", redevApprovalDate: "2023-03-01",
        redevOriginalAssetType: "housing", redevRightsValue: "350000000", redevSettlementDirection: "pay", redevSettlementAmount: "0", redevPreApprovalExpenses: "0", redevActualAcquisitionPrice: "150000000",
        reductions: [{
          ...getReductionDefault("rental_97_3"), registrationDate: "2014-01-01", rentalStartDate: "2014-01-01", isTaxRegistered: true, taxRegistrationDate: "2014-01-01",
          rentIncreaseViolationMode: "none", hasVacancyOverGrace: false, officialPriceAtStart: "150,000,000", isNationalHousingScale: true, region: "capital",
          rentalContinuesToTransfer: false, rentalEndDate: "2022-01-01", autoCancelled973: true,
          stdPriceAtAcquisition: "100,000,000", stdPriceAtRentalEnd: "250,000,000", stdPriceAtTransfer: "300,000,000",
        }],
      },
      { assetKind: "housing", acquisitionCause: "purchase", acquisitionDate: "2015-01-01", fixedAcquisitionPrice: "300000000", actualSalePrice: "600000000", standardPriceAtTransfer: "400000000", useEstimatedAcquisition: false },
    ];
    Object.assign(f, {
      transferDate: "2024-06-01", filingDate: "2024-08-31", isOneHousehold: false, householdHousingCount: "2", bundledSaleMode: "actual", contractTotalPrice: "1300000000",
      householdRightCount: "1", householdNoOtherHousesConfirmed: true, householdNoPresaleRightsConfirmed: true, assetSplitMode: "companion",
      assets: over.map((o, i) => ({ ...(i === 0 ? f.assets[0] : makeDefaultAsset(i + 1)), addressJibun: i === 0 ? f.assets[0].addressJibun : "제주특별자치도 강남구 테스트동 1-1", assetId: `a${i}`, ...o })),
    });
    const form = rosterForDeclaredCount(f);
    const r = await runCalc(form);
    expect(r.issues.map((i) => i.message)).toEqual([]);
    expect(r.status).toBe(200);
    const a = r.json.data.aggregated;
    const lt = buildStatementItems(aggregateToFilingResult(a), form, form.assets[0], { properties: a.properties, aggregated: a } as never, undefined).get("ltDeduction")!;
    const row = (lt.perAsset ?? []).find((x) => x.value === 68_000_000)!;
    expect(row.formula).toContain("① 인가전 분 (임대기간 분 양도차익 100,000,000 × 50% + 그 밖의 양도차익 100,000,000 × 18%) 68,000,000 + ");
    expect(row.formula).toContain("= 68,000,000 (분기마다 보유기간·공제율 상이 — 소득세법 시행령 §166⑤ · 조특법 §97의3① 특례 반영)");
  });
});

describe("TT-5 상계 · 전부 임대분 · 산정 근거", () => {
  const base = apt([]).redevelopmentDetail;
  const special = (ratio: { num: number; den: number }, over: Any = {}) => {
    const raw = structuredClone(base);
    Object.assign(raw.preApproval, { gain: -100_000_000, lthd: 0, lthdRate: 0.22 });
    Object.assign(raw.postApprovalExistingHouse, { gain: 200_000_000, lthdBaseGain: 100_000_000, lthd: 22_000_000, lthdRate: 0.22 });
    Object.assign(raw.settlement, over);
    return applyRental97LthdSpecial(raw, { overrideRate: 0.7, rentalGainRatio: ratio.num / ratio.den, rentalGainFraction: ratio }, "apt");
  };
  const stepsOf = (d: Any) => {
    const steps: CalculationStep[] = [];
    emitRedevelopmentSteps(steps, d, case44RedevelopmentInfo());
    return steps;
  };

  it("상계 — 두 항의 차익 합은 상계한 기존건물분 1억이고 그 금액을 앞에 적는다", () => {
    const d = special({ num: 1, den: 2 });
    expect(d.postApprovalExistingHouse.rental973Lthd).toMatchObject({ rentalGain: 50_000_000, nonRentalGain: 50_000_000, rentalDeduction: 35_000_000, nonRentalDeduction: 11_000_000 });
    expect(d.preApproval.rental973Lthd).toBeUndefined();
    expect(buildRedevLthdFormula("postApprovalExistingHouse", d)).toMatch(
      /^기존건물분 양도차익\(인가 전 분 \+ 인가 후 기존주택분\) 100,000,000 중 임대기간 분 양도차익 50,000,000 × 70% \+ 그 밖의 양도차익 50,000,000 × 22% \(.*\) = 46,000,000$/,
    );
    expect(stepFormula(stepsOf(d), "인가후 기존주택분 장기보유공제")).toContain("합한 금액) 100,000,000 중 임대기간 분 양도차익 50,000,000 × 70% + 그 밖의 양도차익 50,000,000 × 22%");
    expect(cardText(d, "apt", "pay")).toContain("기존건물분 양도차익(인가 전 분 + 인가 후 기존주택분)100,000,000임대기간 분 양도차익 50,000,000 × 70%35,000,000");
  });

  it("비임대분 공제율의 산정 근거를 보존하되 전부 임대분이면 한 항이고 근거를 적지 않는다", () => {
    const part = special({ num: 1, den: 2 }, { lthdRateBasis: "근거 문장" });
    expect(part.settlement.lthdRateBasis).toBeUndefined();
    expect(buildRedevLthdFormula("settlement", part)).toContain(" · 근거 문장)");
    expect(stepFormula(stepsOf(part), "청산금 분 장기보유공제")).toMatch(/ — 근거 문장$/);
    expect(cardText(part, "apt", "pay")).toContain("근거 문장");

    const all = special({ num: 1, den: 1 }, { lthdRateBasis: "근거 문장" });
    expect(buildRedevLthdFormula("settlement", all)).toBe("임대기간 분 양도차익 63,341,217 × 70% (보유 16년 3개월) = 44,338,851");
    expect(stepFormula(stepsOf(all), "청산금 분 장기보유공제")).not.toContain("근거 문장");
    const t = cardText(all, "apt", "pay");
    expect(t).toContain("임대분 70%)");
    expect(t).not.toContain("그 밖");
    expect(t).not.toContain("근거 문장");
  });
});

describe("TT-6 토지 출자 명세서", () => {
  it("인가전 분 라벨의 율과 산식이 두 항", () => {
    const d = structuredClone(right("pay", 0).redevelopmentDetail);
    d.landContribDetail = { convertedAcquisition: 0, estimatedDeduction: 0, landStdPriceAtAcq: 0, landStdPriceAtApproval: 0 };
    const items = new Map<string, Any>([["ltDeduction", { label: "장기보유특별공제", value: 68_000_000 }]]);
    applyLandContribOverrides(items, d, 700_000_000);
    const row = items.get("ltDeduction").perAsset[0];
    expect(row.label).toBe("① 인가전 분 (§166⑤1호 — 취득일~인가일, 임대분 50% · 그 밖 18%)");
    expect(row.formula).toBe("임대기간 분 양도차익 100,000,000 × 50% + 그 밖의 양도차익 100,000,000 × 18% (보유 9년 8개월) = 68,000,000");
  });
});

describe("TT-7 종전 한 항이 그대로인 경우", () => {
  it("특례 없음 · §97의4(가산 — 율이 하나다)", () => {
    const none = apt([]);
    expect(none.redevelopmentDetail.preApproval.rental973Lthd).toBeUndefined();
    expect(lthdRows(none, "apt", "pay")[0].formula).toBe("75,445,917 × 30% (보유 20년 10개월) = 22,633,775");
    expect(stepFormula(none.steps, "인가전 분 장기보유공제")).toMatch(/^양도차익 75,445,917 × 30% \(보유 20년 10개월, /);
    expect(cardText(none.redevelopmentDetail, "apt", "pay")).toContain("(20년 10개월, 30.0%)");
    const add = apt([R974]);
    expect(add.redevelopmentDetail.preApproval.rental973Lthd).toBeUndefined();
    expect(lthdRows(add, "apt", "pay")[0].formula).toContain("75,445,917 × 40%");
  });

  it("임대분 비율 0(임대개시일 기준시가 = 양도일 기준시가) — 율이 하나라 한 항", () => {
    const r = apt([{ ...R973, officialPriceAtStart: 400_000_000 }]);
    expect(r.rental97LthdDetail).toMatchObject({ rentalGainRatio: 0, specialApplied: true });
    expect(r.longTermHoldingDeduction).toBe(86_533_774);
    expect(r.redevelopmentDetail.preApproval.rental973Lthd).toBeUndefined();
    expect(stepFormula(r.steps, "인가전 분 장기보유공제")).toMatch(/^양도차익 75,445,917 × 30% /);
    expect(lthdRows(r, "apt", "pay")[0].formula).toBe("75,445,917 × 30% (보유 20년 10개월) = 22,633,775");
    expect(cardText(r.redevelopmentDetail, "apt", "pay")).not.toContain("임대기간 분");
  });

  it("echo 없는 옛 이력 — 종전 표기로 그려진다", () => {
    const r = structuredClone(apt([R973]));
    for (const b of BRANCHES) delete r.redevelopmentDetail[b].rental973Lthd;
    expect(lthdRows(r, "apt", "pay")[0].formula).toBe("75,445,917 × 50% (보유 20년 10개월) = 37,722,957");
    expect(cardText(r.redevelopmentDetail, "apt", "pay")).toContain("50.0%");
  });
});
