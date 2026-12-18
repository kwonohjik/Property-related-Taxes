/**
 * RO2612 A2 — 결과 PDF 본문 행 정리 anchor.
 *
 * 금액·세율은 엔진 값을 그대로 싣는다(PDF가 다시 계산하지 않는다). 엔진 결과는 실제 경로처럼 JSON 왕복 후 넘긴다.
 *  - print-wiring-03 「계산 단계」 표가 선택과 무관하게 실리던 결함
 *  - pdf-core-06 상속·증여 계산 단계의 근거 조문(lawRef)·비고(note) 누락
 *  - pdf-core-07 취득세 적용 세율 반올림(1.67% → 1.7%)
 *  - pdf-core-08 재산세 분류별 합산(분리과세 없음) 「누진세율 (구간별)」 표기
 *  - pdf-core-09·10 종부세 1주택 세액공제 문구 게이트·주택분 공제 행 누락
 *  - pdf-core-11·13 증여세 특례 스트림 세액 행·감정평가수수료 공제 행·공제 0원 「- 0」
 *  - pdf-transfer-03·04·05·08 양도 산출세액 세율 괄호·장특 율·다건 통산 라벨·빈 감면 괄호
 *  - view-judgment-foreign-04 국외 신고서 칸별 주석의 열 라벨
 */
import { describe, it, expect } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { ResultPdfDocument, type ResultPdfProps } from "@/lib/pdf/ResultPdfDocument";
import { TransferSection } from "@/lib/pdf/ResultPdfTransferSections";
import { TransferMultiSection } from "@/lib/pdf/ResultPdfTransferSections";
import { ForeignTransferSection } from "@/lib/pdf/ResultPdfForeignSections";
import { calcAcquisitionTax } from "@/lib/tax-engine/acquisition-tax";
import { calculatePropertyTax } from "@/lib/tax-engine/property-tax";
import { calculateComprehensiveTax } from "@/lib/tax-engine/comprehensive-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";

type R = Record<string, unknown>;
/** react-pdf 요소 트리를 펼쳐 줄 단위 문자열을 모은다 — Text 하나 = 한 줄(자식 조각을 이어 붙인다). */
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
const json = <T,>(v: T): R => JSON.parse(JSON.stringify(v)) as R;
const doc = (p: Omit<ResultPdfProps, "taxTypeLabel" | "createdAt">) => lines(ResultPdfDocument({ taxTypeLabel: "세목", createdAt: "2026-12-08", ...p }));
const after = (t: string[], label: string) => { const i = t.indexOf(label); return i < 0 ? undefined : t[i + 1]; };

const GIFT_BASE = {
  giftDate: "2024-01-01", donorRelation: "lineal_ascendant_adult", donor: "father",
  giftItems: [{ id: "cash", category: "cash", name: "현금", marketValue: 300_000_000 }],
  priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" }, creditInput: { isFiledOnTime: true },
};
const gift = (over: object = {}) => json(calcGiftTax({ ...GIFT_BASE, ...over } as never));
const acq7 = () => json(calcAcquisitionTax({
  propertyType: "housing", acquisitionCause: "purchase", reportedPrice: 700_000_000, standardValue: 600_000_000,
  houseCountAfter: 1, isRegulatedArea: false, acquiredBy: "individual", balancePaymentDate: new Date("2024-03-01"), acquisitionDate: new Date("2024-03-01"),
} as never));

describe("print-wiring-03 — 「계산 단계」 표는 그 세목의 대표 항목을 골랐을 때만", () => {
  it("증여: 별지10호만 고르면 계산 단계가 없다 · 과세 요약을 고르면 있다 · 전체(undefined)도 있다", () => {
    const r = gift();
    expect(doc({ taxType: "gift", resultData: r, selectedSectionIds: ["filing-form-10"] })).not.toContain("계산 단계");
    expect(doc({ taxType: "gift", resultData: r, selectedSectionIds: ["tax-summary"] })).toContain("계산 단계");
    expect(doc({ taxType: "gift", resultData: r })).toContain("계산 단계");
  });
  it("취득: 세액 상세만 고르면 계산 단계가 없다 · 「계산 과정(steps)」을 고르면 있다", () => {
    const r = acq7();
    expect((r.steps as unknown[]).length).toBeGreaterThan(0);
    expect(doc({ taxType: "acquisition", resultData: r, selectedSectionIds: ["tax-detail"] })).not.toContain("계산 단계");
    expect(doc({ taxType: "acquisition", resultData: r, selectedSectionIds: ["steps"] })).toContain("계산 단계");
  });
  it("양도 단건: 건물 기준시가 계산서만 고르면 계산 단계가 없다 · calculation이면 있다", () => {
    const r = { steps: [{ label: "양도차익", formula: "a − b", amount: 1 }] };
    expect(doc({ taxType: "transfer", resultData: r, selectedSectionIds: ["building-std-report"] })).not.toContain("계산 단계");
    expect(doc({ taxType: "transfer", resultData: r, selectedSectionIds: ["calculation"] })).toContain("계산 단계");
  });
  it("양도 다건: form-table·summary 중 하나라도 고르면 있다(E2E 전체 선택 경로)", () => {
    const r = { steps: [{ label: "합산", formula: "x", amount: 1 }] };
    expect(doc({ taxType: "transfer_multi", resultData: r, selectedSectionIds: ["building-std-report"] })).not.toContain("계산 단계");
    expect(doc({ taxType: "transfer_multi", resultData: r, selectedSectionIds: ["form-table"] })).toContain("계산 단계");
  });
});

describe("pdf-core-06 — 상속·증여 계산 단계의 근거 조문·비고", () => {
  it("증여 breakdown의 lawRef·note가 PDF 계산 단계에 실린다", () => {
    const r = gift();
    const bd = r.breakdown as { lawRef?: string; note?: string }[];
    const ref = bd.find((b) => b.lawRef)!.lawRef!;
    const note = bd.find((b) => b.note)!.note!;
    const t = doc({ taxType: "gift", resultData: r });
    expect(t).toContain(ref);
    expect(t).toContain(note);
  });
});

describe("pdf-core-07 — 취득세 적용 세율은 엔진 정밀도 그대로", () => {
  it("7억 1주택 매매 → 엔진 appliedRate 0.0167 · PDF 「1.67%」(1.7% 아님)", () => {
    const r = acq7();
    expect(r.appliedRate).toBe(0.0167);
    expect(after(doc({ taxType: "acquisition", resultData: r, selectedSectionIds: ["tax-detail"] }), "적용 세율")).toBe("1.67%");
  });
});

describe("pdf-core-08 — 재산세 분류별 합산(분리과세 없음) 세율 칸", () => {
  it("종합합산 3억 + 같은 관할 다른 토지 1억 → 「누진세율 (구간별)」이 아니라 분류별 합산 문구", () => {
    const r = json(calculatePropertyTax({ objectType: "land", landTaxType: "comprehensive_aggregate", publishedPrice: 300_000_000, otherComprehensiveValue: 100_000_000 } as never));
    expect(r.appliedRate).toBe(0);
    const v = after(doc({ taxType: "property", resultData: r, selectedSectionIds: ["computed-tax"] }), "적용 세율");
    expect(v).toBe("분류별 합산 과세 — 같은 관할구역 합산 세액 중 이 필지 몫의 합계");
  });
  it("landSplit이 없고 세율이 0(누진)이면 종전대로 「누진세율 (구간별)」", () => {
    const r = { taxBase: 210_000_000, appliedRate: 0, calculatedTax: 800_000 };
    expect(after(doc({ taxType: "property", resultData: r, selectedSectionIds: ["computed-tax"] }), "적용 세율")).toBe("누진세율 (구간별)");
  });
});

describe("pdf-core-09·10 — 종부세 주택분 계산표", () => {
  it("09: 1주택이지만 공제율 0(1990년생·2022 취득) → 「세액공제 적용됨」 문구 없음", () => {
    const r = json(calculateComprehensiveTax({ assessmentYear: 2024, isOneHouseOwner: true, birthDate: new Date("1990-01-01"), acquisitionDate: new Date("2022-01-01"), properties: [{ propertyId: "p1", assessedValue: 2_000_000_000, exclusionType: "none" }] } as never));
    expect((r.oneHouseDeduction as R | undefined)?.deductionAmount ?? 0).toBe(0);
    expect(doc({ taxType: "comprehensive_property", resultData: r, selectedSectionIds: ["housing-tax"] }).join("|")).not.toContain("세액공제 적용됨");
  });
  it("10: 2주택(15억+8억) → 누진공제·재산세 비율 안분 공제 행이 있어 산출세액 → 결정세액이 이어진다", () => {
    const r = json(calculateComprehensiveTax({ assessmentYear: 2024, isOneHouseOwner: false, properties: [
      { propertyId: "p1", assessedValue: 1_500_000_000, exclusionType: "none" },
      { propertyId: "p2", assessedValue: 800_000_000, exclusionType: "none" },
    ] } as never));
    const t = doc({ taxType: "comprehensive_property", resultData: r, selectedSectionIds: ["housing-tax"] });
    const credit = (r.propertyTaxCredit as R).creditAmount as number;
    expect(after(t, "누진공제")).toBe(`- ${(r.progressiveDeduction as number).toLocaleString("ko-KR")}`);
    expect(after(t, "재산세 비율 안분 공제")).toBe(`- ${credit.toLocaleString("ko-KR")}`);
    // 산출세액 − 재산세 공제 = 결정세액(세부담상한·1주택 공제 없는 사례)
    expect((r.calculatedTax as number) - credit).toBe(r.determinedHousingTax);
  });
  it("10: 1주택 세액공제(> 0)·세부담 상한 행 — 엔진 echo 그대로", () => {
    const r = json(calculateComprehensiveTax({ assessmentYear: 2024, isOneHouseOwner: true, birthDate: new Date("1955-01-01"), acquisitionDate: new Date("2005-01-01"), previousYearTotalTax: 1_000_000, properties: [{ propertyId: "p1", assessedValue: 3_000_000_000, exclusionType: "none" }] } as never));
    const ded = (r.oneHouseDeduction as R).deductionAmount as number;
    expect(ded).toBeGreaterThan(0);
    const t = doc({ taxType: "comprehensive_property", resultData: r, selectedSectionIds: ["housing-tax"] });
    expect(after(t, "1세대1주택 세액공제")).toBe(`- ${ded.toLocaleString("ko-KR")}`);
    expect(t.join("|")).toContain("1세대1주택자 세액공제 적용됨");
    // 세부담 상한 — 엔진 echo(상한액·상한 적용 후 종부세액)를 그대로 싣는다
    const cap = r.taxCap as R;
    expect(cap.capAmount).toBe(1_500_000);
    expect(after(t, "세부담 상한 (150% = 1,500,000, 상한 적용됨)")).toBe((cap.cappedTax as number).toLocaleString("ko-KR"));
    expect(after(t, "결정세액")).toBe((r.determinedHousingTax as number).toLocaleString("ko-KR"));
  });
});

describe("pdf-core-11·13 — 증여세 계산 내역", () => {
  it("11: 현금 1억 + 창업자금 10억 → 특례 스트림 세액 행이 있어 결정세액까지 이어진다", () => {
    const r = gift({
      giftItems: [
        { id: "cash", category: "cash", name: "현금", marketValue: 100_000_000, isSpecialTreatmentAsset: false },
        { id: "fund", category: "cash", name: "창업자금", marketValue: 1_000_000_000, isSpecialTreatmentAsset: true },
      ],
      creditInput: { isFiledOnTime: false, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65 },
    });
    expect(r.specialStreamTax).toBe(50_000_000);
    const t = doc({ taxType: "gift", resultData: r, selectedSectionIds: ["tax-summary"] });
    expect(after(t, "특례 스트림 세액 (조특법 §30의5 창업자금)")).toBe("+ 50,000,000");
    expect(after(t, "결정세액")).toBe((r.finalTax as number).toLocaleString("ko-KR"));
  });
  it("13: 비친족 증여(공제 0원) → 「증여재산공제」 행은 «0»(«- 0» 아님)", () => {
    const r = gift({ donorRelation: "none", donor: "other", giftItems: [{ id: "cash", category: "cash", name: "현금", marketValue: 100_000_000 }], deductionInput: { donorRelation: "none" } });
    expect(r.totalDeduction).toBe(0);
    expect(after(doc({ taxType: "gift", resultData: r, selectedSectionIds: ["tax-summary"] }), "증여재산공제")).toBe("0");
  });
  it("11: 감정평가수수료 공제가 있으면 행을 싣는다(10년 합산 − 공제 − 수수료 = 과세표준)", () => {
    const r = { grossGiftValue: 300_000_000, aggregatedGiftValue: 300_000_000, totalDeduction: 50_000_000, appraisalFeeDeduction: 5_000_000, taxBase: 245_000_000, computedTax: 39_000_000, finalTax: 39_000_000 };
    expect(after(doc({ taxType: "gift", resultData: r, selectedSectionIds: ["tax-summary"] }), "감정평가수수료 공제")).toBe("- 5,000,000");
  });
});

describe("pdf-transfer-03·04·08 — 양도 단건 PDF 라벨", () => {
  const base = { transferGain: 100, taxableGain: 100, taxBase: 817_500_000, calculatedTax: 389_160_000, determinedTax: 389_160_000 };
  const label = (t: string[], head: string) => t.find((x) => x.startsWith(head));
  it("03: appliedRate는 중과 포함 실효세율 — «52% + 중과 10%»가 아니라 «52% (중과 포함)»", () => {
    const t = lines(TransferSection({ r: { ...base, appliedRate: 0.52, surchargeRate: 0.1 } }));
    expect(label(t, "산출세액")).toBe("산출세액 (52% (중과 포함))");
  });
  it("03: 세율군이 둘 이상인 일괄(appliedRate 0) → «(0%)»를 찍지 않는다", () => {
    const t = lines(TransferSection({ r: { ...base, appliedRate: 0 } }));
    expect(label(t, "산출세액")).toBe("산출세액");
  });
  it("03: 중과 없는 단건은 율만", () => {
    expect(label(lines(TransferSection({ r: { ...base, appliedRate: 0.38 } })), "산출세액")).toBe("산출세액 (38%)");
  });
  it("04: 재개발 결과(율 0 · 분기별 율) → 장특 율 괄호 없음", () => {
    const t = lines(TransferSection({ r: { ...base, longTermHoldingRate: 0, longTermHoldingDeduction: 86_533_774, redevelopmentDetail: {} } }));
    expect(t).toContain("장기보유특별공제");
    expect(t.some((x) => x.startsWith("장기보유특별공제 ("))).toBe(false);
  });
  it("04: 다필지(필지 2건) → 섞인 율 괄호 없음 · 필지 1건·일반 단건은 율 유지", () => {
    const multi = lines(TransferSection({ r: { ...base, longTermHoldingRate: 0.2974, longTermHoldingDeduction: 125_530_332, parcelDetails: [{}, {}] } }));
    expect(multi.some((x) => x.startsWith("장기보유특별공제 ("))).toBe(false);
    const single = lines(TransferSection({ r: { ...base, longTermHoldingRate: 0.3, longTermHoldingDeduction: 30 } }));
    expect(single).toContain("장기보유특별공제 (30%)");
  });
  it("08: reductionType이 없는 일괄 어댑터 → «감면세액 ()»가 아니라 «감면세액»", () => {
    const t = lines(TransferSection({ r: { ...base, reductionAmount: 100_000_000 } }));
    expect(t).toContain("감면세액");
    expect(t.join("|")).not.toContain("감면세액 ()");
    const single = lines(TransferSection({ r: { ...base, reductionAmount: 1, reductionType: "자경농지 (§69)" } }));
    expect(single).toContain("감면세액 (자경농지 (§69))");
  });
});

describe("pdf-transfer-05 — 다건 PDF 양도차손 통산 내역은 자산 라벨로", () => {
  it("내부 id(prop-타임스탬프-n)가 아니라 자산 라벨을 찍는다", () => {
    const r = {
      properties: [
        { propertyId: "prop-1733500000000-1", propertyLabel: "서초 토지" },
        { propertyId: "prop-1733500000000-2", propertyLabel: "강남 상가" },
      ],
      lossOffsetTable: [{ fromPropertyId: "prop-1733500000000-2", toPropertyId: "prop-1733500000000-1", amount: 100_000_000, scope: "same_group" }],
    };
    const t = lines(TransferMultiSection({ r }));
    expect(t).toContain("[강남 상가] → [서초 토지] (동일그룹)");
    expect(t.join("|")).not.toContain("prop-1733500000000");
  });
});

describe("view-judgment-foreign-04 — 국외 신고서 칸별 주석에 열 라벨", () => {
  it("건물 자산 두 칸의 같은 주석이 어느 열의 것인지 밝힌다", () => {
    const note = "건물: 일반주택 3 · 기타건물 4 구분 확인 필요";
    const foreignFilingForm = {
      columns: [{ key: "total", label: "합계 (국외분)" }, { key: "a", label: "a (건물)" }, { key: "b", label: "b (건물)" }],
      rows: [{ label: "자산종류 코드 (부표1 ③)", values: { total: null, a: null, b: null }, notes: { a: note, b: note } }],
      notices: [],
    };
    const t = lines(ForeignTransferSection({ r: {}, inputData: { foreignFilingForm } }));
    // 칸 주석은 신고서 표 밖 「계산 상세 주석」에 「항목 — 열 — 주석」으로(2026-12-18 — 신고서 양식은 항목명·금액만)
    expect(t).toContain("계산 상세 주석");
    expect(t).toContain(`※ 자산종류 코드 (부표1 ③) — a (건물) — ${note}`);
    expect(t).toContain(`※ 자산종류 코드 (부표1 ③) — b (건물) — ${note}`);
  });
});
