/**
 * 연부취득 — 행 순서·등기일(영 §20⑭)·2년 판정 술어·회차 사이 세율·감면 경계 차단 anchor
 *
 * 근거: 지방세법 §10 단서(연부금액) · 시행령 §20⑤⑭ · 조심 2016지0555 · 지방세운영과-208 · 부동산세제과-1883
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { determineAcquisitionTiming } from "../../../lib/tax-engine/acquisition-timing";
import { determineTaxBase } from "../../../lib/tax-engine/acquisition-tax-base";
import { isInstallmentTwoYearsOrMore } from "../../../lib/tax-engine/acquisition-installment-util";
import { TaxCalculationError } from "../../../lib/tax-engine/tax-errors";
import { ACQUISITION } from "../../../lib/tax-engine/legal-codes";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";

const housing = (x: Partial<AcquisitionTaxInput>) =>
  calcAcquisitionTax({
    propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
    reportedPrice: 0, houseCountAfter: 1, isRegulatedArea: false, areaSqm: 84, ...x,
  } as AcquisitionTaxInput);

const S2_ROWS = [
  { paymentDate: "2020-08-01", amount: 200_000_000 },
  { paymentDate: "2021-08-01", amount: 150_000_000 },
  { paymentDate: "2022-08-01", amount: 150_000_000 },
];
const S2 = { houseCountAfter: 2, isRegulatedArea: true, saleContractDate: "2020-07-20" };

describe("필수 A — 행 순서와 무관하게 가장 늦은 지급일이 취득일", () => {
  it("정렬된 입력: 취득일 2022-08-01, 중과 합계 42,000,000", () => {
    const r = housing({ ...S2, installments: S2_ROWS });
    expect(r.acquisitionDate).toBe("2022-08-01");
    expect(r.totalTax).toBe(42_000_000);
  });
  it("역순 입력도 같은 값", () => {
    const r = housing({ ...S2, installments: [...S2_ROWS].reverse() });
    expect(r.acquisitionDate).toBe("2022-08-01");
    expect(r.totalTax).toBe(42_000_000);
    expect(r.taxBaseMethod).toBe("installment");
  });
  it("뒤 두 행만 바뀌어도 연부로 판정(첫 행~마지막 행 간격을 행 순서로 재지 않음)", () => {
    const r = housing({ ...S2, installments: [S2_ROWS[0], S2_ROWS[2], S2_ROWS[1]] });
    expect(r.taxBaseMethod).toBe("installment");
    expect(r.acquisitionDate).toBe("2022-08-01");
  });
  it("신고 스케줄도 날짜순", () => {
    const t = determineAcquisitionTiming({ acquisitionCause: "purchase", installments: [...S2_ROWS].reverse() });
    expect(t.filingSchedule!.map((s) => s.paymentDate)).toEqual(["2020-08-01", "2021-08-01", "2022-08-01"]);
    expect(t.acquisitionDate).toBe("2022-08-01");
  });
});

describe("필수 B — 시행령 §20⑭ 등기일이 마지막 회차보다 이르면 그날 취득", () => {
  it("등기 2020-08-05 → 취득일 2020-08-05, 중과 시행 전이라 5,500,000", () => {
    const r = housing({ ...S2, installments: S2_ROWS, registrationDate: "2020-08-05" });
    expect(r.acquisitionDate).toBe("2020-08-05");
    expect(r.filingDeadline).toBe("2020-10-04");
    expect(r.totalTax).toBe(5_500_000);
  });
  it("등기일이 마지막 회차 뒤면 결과 불변", () => {
    const base = housing({ ...S2, installments: S2_ROWS });
    const r = housing({ ...S2, installments: S2_ROWS, registrationDate: "2022-12-01" });
    expect(r.acquisitionDate).toBe(base.acquisitionDate);
    expect(r.totalTax).toBe(base.totalTax);
    expect(r.filingDeadline).toBe(base.filingDeadline);
  });
  it("등기일 뒤 회차는 신고기한이 등기일 + 60일", () => {
    const t = determineAcquisitionTiming({ acquisitionCause: "purchase", installments: S2_ROWS, registrationDate: "2021-09-01" });
    expect(t.acquisitionDate).toBe("2021-09-01");
    expect(t.filingSchedule!.map((s) => s.deadline)).toEqual(["2020-09-30", "2021-09-30", "2021-10-31"]);
  });
});

describe("2년 판정 술어 — 계약일(없으면 첫 회차)부터 마지막 회차까지 UTC 달력", () => {
  const rows = (a: string, b: string) => [{ paymentDate: a, amount: 1 }, { paymentDate: b, amount: 1 }];
  it("정확히 2년이면 연부", () => {
    expect(isInstallmentTwoYearsOrMore(rows("2021-05-01", "2023-05-01"))).toBe(true);
    expect(determineTaxBase({
      propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 0,
      installments: rows("2021-05-01", "2023-05-01"),
    } as AcquisitionTaxInput).method).toBe("installment");
  });
  it("하루 모자라면 연부 아님", () => {
    expect(isInstallmentTwoYearsOrMore(rows("2021-05-01", "2023-04-30"))).toBe(false);
  });
  it("계약 2021-03-01, 회차 2021-06-01·2023-04-01 → 연부(화면과 같은 판정)", () => {
    const r = rows("2021-06-01", "2023-04-01");
    expect(isInstallmentTwoYearsOrMore(r, "2021-03-01")).toBe(true);
    expect(isInstallmentTwoYearsOrMore(r)).toBe(false);
    const base = determineTaxBase({
      propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 0,
      saleContractDate: "2021-03-01", installments: r,
    } as AcquisitionTaxInput);
    expect(base.method).toBe("installment");
  });
});

describe("인용 — 연부 과세표준은 지방세법 §10 단서", () => {
  it("상수", () => {
    expect(ACQUISITION.INSTALLMENT).toBe("지방세법 §10 단서");
  });
  it("2년 미만 경고는 §6 제20호", () => {
    const b = determineTaxBase({
      propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual", reportedPrice: 0,
      installments: [{ paymentDate: "2024-01-01", amount: 1 }, { paymentDate: "2024-06-01", amount: 1 }],
    } as AcquisitionTaxInput);
    expect(b.warnings.join("\n")).toContain("§6 제20호");
    expect(b.warnings.join("\n")).not.toContain("제17호");
  });
});

describe("C — 회차 지급일 사이에 세율 구분·감면율이 달라지면 계산 불가", () => {
  const S1 = [
    { paymentDate: "2019-12-20", amount: 300_000_000 },
    { paymentDate: "2020-12-20", amount: 200_000_000 },
    { paymentDate: "2021-12-20", amount: 200_000_000 },
  ];
  it("S1 — 주택 세율 연혁(2020.1.1.) 경계 → 거부", () => {
    expect(() => housing({ installments: S1, saleContractDate: "2019-12-10" })).toThrow(TaxCalculationError);
    expect(() => housing({ installments: S1, saleContractDate: "2019-12-10" })).toThrow(/2016지0555/);
  });
  it("S3 — 지식산업센터 감면율 50%→35%(2023.1.1.) 경계 → 거부", () => {
    const kc = {
      propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual", houseCountAfter: 1,
      isRegulatedArea: false, reportedPrice: 0, isKnowledgeCenterReduction: true, knowledgeCenterFirstSale: true,
      knowledgeCenterSme: true, knowledgeCenterBusinessFacility: true,
    } as Partial<AcquisitionTaxInput>;
    const rows = [
      { paymentDate: "2021-06-01", amount: 100_000_000 },
      { paymentDate: "2022-06-01", amount: 50_000_000 },
      { paymentDate: "2023-06-01", amount: 50_000_000 },
    ];
    expect(() => calcAcquisitionTax({ ...kc, installments: rows } as AcquisitionTaxInput)).toThrow(/지방세운영과-208/);
  });
  it("S2 — 중과 여부 차이만으로는 거부하지 않고 확인 필요 고지", () => {
    const r = housing({ ...S2, installments: S2_ROWS });
    expect(r.isSurcharged).toBe(true);
    expect(r.warnings.some((w) => w.includes("부동산세제과-1883") && w.includes("확인 필요"))).toBe(true);
  });
  it("경계 없는 연부 — 거부·고지 없음, 결과 불변", () => {
    const r = housing({
      installments: [
        { paymentDate: "2024-01-01", amount: 100_000_000 },
        { paymentDate: "2025-01-01", amount: 100_000_000 },
        { paymentDate: "2026-01-01", amount: 100_000_000 },
      ],
    });
    expect(r.acquisitionTax).toBe(3_000_000);
    expect(r.warnings.some((w) => w.includes("부동산세제과-1883"))).toBe(false);
  });
});
