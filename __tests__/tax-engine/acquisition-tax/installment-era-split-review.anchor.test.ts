/**
 * 연부취득 회차 경계 감지 — 검토 후속 anchor
 *  · 생애최초·출산·양육 등 정액·한도 감면도 비교 대상
 *  · 특수관계인 시가인정액 입력이 있어도 연부 과세표준(회차 합산)으로 견준다(옛 동작 회귀 방지)
 *  · 비주택 연부도 연부 매매계약일부터 2년을 잰다(화면 경로: 폼 → ④ → Zod → 계산)
 *  · 주택 세율 연혁 꼬리표만 다르고 세율이 같으면 막지 않는다 · 대표일 중과면 세율은 견주지 않는다
 */
import { describe, it, expect } from "vitest";
import { calcAcquisitionTax } from "../../../lib/tax-engine/acquisition-tax";
import { TaxCalculationError } from "../../../lib/tax-engine/tax-errors";
import { buildAcquisitionTaxBody } from "../../../lib/calc/acquisition-tax-api";
import { acquisitionTaxInputSchema } from "../../../lib/validators/acquisition-input";
import { INITIAL_FORM } from "../../../components/calc/acquisition/form-state";
import type { AcquisitionTaxInput } from "../../../lib/tax-engine/types/acquisition.types";
import type { FormState } from "../../../components/calc/acquisition/shared";

const H = {
  propertyType: "housing", acquisitionCause: "purchase", acquiredBy: "individual",
  reportedPrice: 0, areaSqm: 84, houseCountAfter: 1, isRegulatedArea: false,
} as Partial<AcquisitionTaxInput>;
const calc = (x: Partial<AcquisitionTaxInput>) => calcAcquisitionTax({ ...H, ...x } as AcquisitionTaxInput);

describe("생애최초 감면 — 회차 사이 성립·감면액이 달라지면 계산 불가", () => {
  it("2020-03-01(§36의3 시행 전)·2021-03-01·2022-08-01 회차 → 거부, 사유에 생애최초", () => {
    const input = {
      areaSqm: 59, isFirstHome: true, firstHomeIncomeWithin70M: true, isMetropolitan: true,
      saleContractDate: "2020-02-20",
      installments: [
        { paymentDate: "2020-03-01", amount: 100_000_000 },
        { paymentDate: "2021-03-01", amount: 100_000_000 },
        { paymentDate: "2022-08-01", amount: 100_000_000 },
      ],
    } as Partial<AcquisitionTaxInput>;
    expect(() => calc(input)).toThrow(TaxCalculationError);
    expect(() => calc(input)).toThrow(/생애최초/);
  });
});

describe("특수관계인 연부 — 시가인정액 입력이 있어도 경계 없는 연부는 그대로 계산", () => {
  it("시가인정액 8억 · 회차 합계 5억(2023~2025) → 연부, 1%, 5,500,000", () => {
    const r = calc({
      isRelatedParty: true, marketValue: 800_000_000, standardValue: 500_000_000, saleContractDate: "2023-01-01",
      installments: [
        { paymentDate: "2023-01-10", amount: 200_000_000 },
        { paymentDate: "2024-01-10", amount: 150_000_000 },
        { paymentDate: "2025-02-10", amount: 150_000_000 },
      ],
    });
    expect(r.taxBaseMethod).toBe("installment");
    expect(r.appliedRate).toBe(0.01);
    expect(r.totalTax).toBe(5_500_000);
  });
});

describe("주택 세율 연혁 — 세율이 같으면 막지 않음", () => {
  const mk = (a: number, b: number, c: number) => [
    { paymentDate: "2019-10-01", amount: a },
    { paymentDate: "2020-10-01", amount: b },
    { paymentDate: "2021-11-01", amount: c },
  ];
  it("5억 1주택 — 2019·2021 모두 1% → 계산, 5,500,000", () => {
    const r = calc({ installments: mk(200_000_000, 150_000_000, 150_000_000), saleContractDate: "2019-09-20" });
    expect(r.totalTax).toBe(5_500_000);
  });
  it("12억 1주택 — 2019·2021 모두 3% → 계산, 39,600,000", () => {
    const r = calc({ installments: mk(400_000_000, 400_000_000, 400_000_000), saleContractDate: "2019-09-20" });
    expect(r.totalTax).toBe(39_600_000);
  });
  it("7억 1주택 — 2019 2% · 2021 산식 세율 → 여전히 거부", () => {
    expect(() =>
      calc({ installments: mk(300_000_000, 200_000_000, 200_000_000), saleContractDate: "2019-09-20" }),
    ).toThrow(/표준세율/);
  });
  it("5억 조정 2주택(대표일 중과) + 2019 회차 → 거부하지 않고 확인 필요 고지", () => {
    const r = calc({
      houseCountAfter: 2, isRegulatedArea: true, saleContractDate: "2019-09-20",
      installments: mk(200_000_000, 150_000_000, 150_000_000),
    });
    expect(r.isSurcharged).toBe(true);
    expect(r.warnings.some((w) => w.includes("부동산세제과-1883") && w.includes("확인 필요"))).toBe(true);
  });
});

describe("비주택 연부 — 화면 경로에서도 매매계약일부터 2년", () => {
  const row = (id: string, paymentDate: string, amount: string) => ({ id, label: id, paymentDate, amount });
  const viaScreen = (extra: Partial<FormState>, rows: ReturnType<typeof row>[]) => {
    const form = {
      ...INITIAL_FORM, acquisitionCause: "purchase", acquiredBy: "individual",
      isInstallmentAcquisition: true, installments: rows, ...extra,
    } as FormState;
    const body = buildAcquisitionTaxBody(form);
    const parsed = acquisitionTaxInputSchema.safeParse(body);
    expect(parsed.success).toBe(true);
    return calcAcquisitionTax(parsed.data as AcquisitionTaxInput);
  };
  it("건물 · 계약 2021-03-01 · 회차 2021-06-01·2023-04-01 → 연부", () => {
    const r = viaScreen(
      { propertyType: "building", installmentContractDate: "2021-03-01" },
      [row("1", "2021-06-01", "100000000"), row("2", "2023-04-01", "100000000")],
    );
    expect(r.taxBaseMethod).toBe("installment");
  });
  it("지식산업센터 · 계약일 기준 연부 → 감면율 50%→35% 경계로 거부(마지막 날짜 35%를 전액에 적용하지 않음)", () => {
    expect(() =>
      calcAcquisitionTax({
        propertyType: "building", acquisitionCause: "purchase", acquiredBy: "individual", houseCountAfter: 1,
        isRegulatedArea: false, reportedPrice: 0, isKnowledgeCenterReduction: true, knowledgeCenterFirstSale: true,
        knowledgeCenterSme: true, knowledgeCenterBusinessFacility: true,
        installmentContractDate: "2021-03-01",
        installments: [
          { paymentDate: "2021-06-01", amount: 100_000_000 },
          { paymentDate: "2022-06-01", amount: 50_000_000 },
          { paymentDate: "2023-04-01", amount: 50_000_000 },
        ],
      } as AcquisitionTaxInput),
    ).toThrow(/지식산업센터/);
  });
});
