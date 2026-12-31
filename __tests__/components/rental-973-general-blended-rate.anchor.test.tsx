/**
 * anchor — 재개발이 아닌 주택 × 조특법 §97의3 특례의 율·비율 표시 (2026-12-25 사용자 요청).
 *
 * `longTermHoldingRate`와 「공제액 ÷ 과세대상양도차익」은 특례율과 일반 공제율을 섞은 값이라 법정 공제율표에 없고, 소수 1자리로 찍으면 공제액도 재현하지 못한다.
 * 감면 카드의 안분비율은 소수 1자리라 1/3 같은 비율로 검산하면 어긋났다. 세액·공제액 불변.
 *
 * 시료: 차익 4억 · 보유 13년(표1 26%) · 기준시가 취득 1억 / 임대개시 2억 / 양도 4억 → 임대분 2/3
 *   266,666,666 × 70% + 133,333,334 × 26% = 186,666,666 + 34,666,666 = 221,333,332
 *
 * | # | 주장 |
 * |---|---|
 * | GB-1 | 합산 명세서 자산 행 = 두 항 · 적힌 산식이 공제액을 만든다 |
 * | GB-2 | 단건 PDF 「(임대분 70% · 그 밖 26%)」 — 섞은 율 없음 |
 * | GB-3·3b | 감면 카드(§97의3 · §97의5) — 산식은 기준시가 분수, 비율은 소수 2자리 |
 * | GB-4 | 특례 없음 · 일반 공제액이 커 미적용 · §98의2로 대체 · 합이 다른 결과 → 종전 한 율 |
 * | GB-5 | 토지·건물 분리 → PDF에 「(0.0%)」를 적지 않는다 |
 */
import { describe, it, expect } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { render } from "@testing-library/react";
import { calculateTransferTax } from "@/lib/tax-engine/transfer-tax";
import { appliedRental973Echo } from "@/lib/tax-engine/redevelopment-rental973-display";
import { buildLthFormula } from "@/components/calc/results/transfer/DetailedStatementFormulaBuilders";
import { Rental97DetailCard } from "@/components/calc/results/transfer/Rental97DetailCard";
import { TransferSection } from "@/lib/pdf/ResultPdfTransferSections";
import { baseTransferInput, makeMockRates } from "../tax-engine/_helpers/mock-rates";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const D = (v: string) => new Date(v);
const R973 = {
  type: "rental_97_3", registrationDate: D("2014-01-01"), rentalStartDate: D("2014-01-01"), isTaxRegistered: true, taxRegistrationDate: D("2014-01-01"),
  isNationalHousingScale: true, officialPriceAtStart: 200_000_000, region: "capital", isPrivateConstructionRental: true, rentalContinuesToTransfer: true,
};
const run = (reductions: unknown[], over: Any = {}): Any =>
  calculateTransferTax(
    baseTransferInput({
      propertyType: "housing", transferPrice: 900_000_000, transferDate: D("2026-03-02"), acquisitionDate: D("2013-01-01"), acquisitionPrice: 500_000_000, expenses: 0,
      isOneHousehold: false, householdHousingCount: 2, residencePeriodMonths: 0, standardPriceAtAcquisition: 100_000_000, standardPriceAtTransfer: 400_000_000, reductions, ...over,
    } as never),
    makeMockRates(),
  );
const rowOf = (r: Any) => buildLthFormula({ ...r, propertyId: "p", income: r.taxableGain - r.longTermHoldingDeduction } as never);
function lines(node: unknown, out: string[] = []): string[] {
  if (node === null || node === undefined || typeof node === "boolean") return out;
  if (typeof node === "string" || typeof node === "number") { out.push(String(node)); return out; }
  if (Array.isArray(node)) { for (const c of node) lines(c, out); return out; }
  if (!isValidElement(node)) return out;
  const el = node as ReactElement<{ children?: unknown }>;
  if (typeof el.type === "function") return lines((el.type as (p: unknown) => unknown)(el.props), out);
  const parts = lines(el.props.children, []);
  if (el.type === "TEXT") out.push(parts.join("")); else out.push(...parts);
  return out;
}
const pdfLabel = (r: Any) => lines(TransferSection({ r: JSON.parse(JSON.stringify(r)) } as never)).filter((l) => l.startsWith("장기보유특별공제") && !l.includes("코드"))[0];

describe("일반 주택 × §97의3 — 섞은 율을 적지 않는다", () => {
  const r = run([R973]);

  it("시료 — 임대분 2/3 · 공제액 손계산", () => {
    expect(r.rental97LthdDetail).toMatchObject({ specialApplied: true, baseLthdRate: 0.26, rentalGainApplied: 266_666_666, nonRentalGainApplied: 133_333_334 });
    expect(r.longTermHoldingDeduction).toBe(221_333_332);
    expect((r.longTermHoldingRate * 100).toFixed(1)).toBe("55.3"); // 섞은 율 — 화면에 나오면 안 된다
  });

  it("GB-1 합산 명세서 자산 행", () => {
    const f = rowOf(r);
    expect(f).toBe("임대기간 분 양도차익 266,666,666 × 70% + 그 밖의 양도차익 133,333,334 × 26% = 221,333,332 (조특법 §97의3① 특례)");
    const n = (v: string) => Number(v.replace(/,/g, ""));
    expect([...f.split(" = ")[0].matchAll(/([\d,]+) × (\d+)%/g)].reduce((s, m) => s + Math.floor((n(m[1]) * Number(m[2])) / 100), 0)).toBe(221_333_332);
  });

  it("GB-2 단건 PDF 율", () => {
    expect(pdfLabel(r)).toBe("장기보유특별공제 (임대분 70% · 그 밖 26%)");
    const all = run([{ ...R973, registrationDate: D("2013-01-01"), rentalStartDate: D("2013-01-01"), taxRegistrationDate: D("2013-01-01") }]);
    expect(all.rental97LthdDetail.rentalGainRatio).toBe(1);
    expect(pdfLabel(all)).toBe("장기보유특별공제 (임대분 70%)");
    expect(rowOf(all)).toBe("임대기간 분 양도차익 400,000,000 × 70% = 280,000,000 (조특법 §97의3① 특례)");
  });

  it("GB-3 감면 카드 — 분수로 검산되고 비율은 소수 2자리", () => {
    const t = render(<Rental97DetailCard detail={r.rental97LthdDetail} calculatedTax={0} />).container.textContent ?? "";
    expect(t).toContain("임대기간 분 양도차익 안분 비율66.67%");
    expect(t).toContain("400,000,000 × 안분비율 200,000,000300,000,000 = 266,666,666");
    expect(t).toContain("안분비율 = 임대 마지막 날 기준시가 − 임대개시일 기준시가양도일 기준시가 − 취득일 기준시가");
    expect(t).not.toContain("66.7%");
    expect(Math.floor((400_000_000 * 200_000_000) / 300_000_000)).toBe(266_666_666);
    const half = render(<Rental97DetailCard detail={{ ...r.rental97LthdDetail, rentalGainRatio: 0.75, rentalGainFraction: undefined }} calculatedTax={0} />).container.textContent ?? "";
    expect(half).toContain("안분 비율75%"); // 딱 떨어지면 소수를 붙이지 않는다
    expect(half).toContain("× 안분비율 75% =");
  });

  it("GB-3b §97의5 세액감면 카드도 같은 비율 표기", () => {
    const detail = { id: "rental_97_5", isEligible: true, legalBasis: "조특법 §97의5", effectCategory: "tax_amount", reductionRate: 1, rentalGainRatio: 1 / 3, rentalGainFraction: { num: 1, den: 3 }, reductionAmount: 100, eligibleRentalYears: 10, ineligibleReasons: [] };
    const t = render(<Rental97DetailCard detail={detail as never} calculatedTax={300} />).container.textContent ?? "";
    expect(t).toContain("임대기간 분 비율33.33%");
    expect(t).toContain("300 × 13 × 100% = 100");
  });

  it("GB-4 특례를 적용하지 않은 공제액이면 종전 한 율", () => {
    const none = run([]);
    expect(rowOf(none)).toBe("과세대상양도차익 400,000,000 × 26% = 104,000,000");
    expect(pdfLabel(none)).toMatch(/^장기보유특별공제 \(26(\.0)?%\)$/);
    const d = r.rental97LthdDetail;
    expect(appliedRental973Echo({ ...d, specialApplied: false }, 221_333_332)).toEqual({});
    expect(appliedRental973Echo({ ...d, replacedBy982Deduction: 1 }, 221_333_332)).toEqual({});
    expect(appliedRental973Echo({ ...d, rentalGainApplied: 0, nonRentalGainApplied: 400_000_000 }, 104_000_000)).toEqual({});
    expect(appliedRental973Echo({ ...d, isEligible: false }, 221_333_332)).toEqual({});
    expect(appliedRental973Echo(d, 221_333_331)).toEqual({});
    expect(appliedRental973Echo(undefined, 0)).toEqual({});
  });

  it("GB-5 토지·건물 분리 — 엔진 최상위 율 0을 「(0.0%)」로 적지 않는다", () => {
    const split = run([], {
      landAcquisitionDate: D("2003-01-01"), isSeparateAcquisition: true, saleSplitMode: "actual", landTransferPrice: 600_000_000, buildingTransferPrice: 300_000_000,
      landAcquisitionPrice: 300_000_000, buildingAcquisitionPrice: 200_000_000, landAcqMode: "actual", buildingAcqMode: "actual",
      landStandardPriceAtTransfer: 290_000_000, buildingStandardPriceAtTransfer: 110_000_000,
    });
    expect(split.splitDetail).toBeDefined();
    expect(split.longTermHoldingDeduction).toBeGreaterThan(0);
    expect(split.longTermHoldingRate).toBe(0);
    expect(pdfLabel(split)).toBe("장기보유특별공제");
  });
});
