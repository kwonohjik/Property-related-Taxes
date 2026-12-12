/**
 * @vitest-environment jsdom
 *
 * §45의4 별지 제10호의4서식 — 정산 신고 PDF(사업기회 결과 화면의 「정산 신고서 PDF」).
 * 화면(`BoBesshiDeemedSection` 정산)과 같은 echo·같은 파생(`boSettlementSectionProps`)을 읽는다 — 화면 값 칸이 PDF에 같은 문자열로 있는지(parity)와
 * 국세청 2026 신고안내 사례 1 정산 기재례(본표 ⑲ 8,820,000,000 · ㉖ 902,060,000 · ㉗ 854,540,000 · ㉘ 1,425,600 · ㉛ 46,094,400)를 본다.
 * 계획: docs/02-design/features/gift-45-4-besshi10-4.plan.md §12.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";
import { BoBesshiSettlementPdfDocument, BoBesshiSettlementPdfPages, boSettlementPdfFilename } from "@/lib/pdf/GiftBusinessOpportunityBesshiPdf";
import { BoBesshiDeemedSection } from "@/components/calc/results/BusinessOpportunityBesshiSection";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import type { BoRoster, BusinessOpportunityInput, BusinessOpportunityYear } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";
import { EMPTY_BO_IDENTITY, type BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";

afterEach(cleanup);

/** react-pdf 요소 트리를 펼쳐 줄 단위 문자열을 모은다 — Text 하나 = 한 줄 */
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
/** 라벨 바로 다음 줄 = 값 (PdfRow: 칸 번호 · 구분 · 값) */
const val = (t: string[], label: string) => t[t.indexOf(label) + 1];

const pct = (p: number) => ({ numer: p, denom: 100 });
const COMMON = {
  fiscalYearEndDate: "2025-12-31",
  fiscalYearMonths: 12,
  corpTaxComputed: 350_000_000,
  corpTaxCredits: 10_000_000,
  corpIncome: 2_200_000_000,
  doneeRatio: pct(44),
  groupRatio: pct(78),
  providerRelated: true,
  providerIsSme: false,
  providerOwnedByBeneficiary50: false,
  provisionMethodMet: true,
  dividendIncome: 205_650_000,
  distributableProfit: 2_000_000_000,
} satisfies Partial<BusinessOpportunityInput>;
const A: BusinessOpportunityInput = { ...COMMON, profitMode: "division", divisionProfit: 2_850_000_000 };
const YEARS_A: BusinessOpportunityYear[] = [
  { fiscalYearEndDate: "2026-12-31", months: 12, divisionProfit: 3_370_000_000, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000 },
  { fiscalYearEndDate: "2027-12-31", months: 12, divisionProfit: 2_600_000_000, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000 },
];
const settle = (input: BusinessOpportunityInput, years: BusinessOpportunityYear[], initialDeemedValue: number, initialTaxPaid: number) =>
  calcBusinessOpportunityGift({
    ...input,
    settlement: { provisionDate: "2025-01-01", years, dividendIncome: 205_650_000, initialDeemedValue, initialTaxPaid, filedOnTime: true },
  }).businessOpportunityDetail!;
const SET = settle(A, YEARS_A, 2_536_350_000, 828_903_800);
const pdf = (d: typeof SET, identity?: BusinessOpportunityIdentity) => lines(BoBesshiSettlementPdfPages({ detail: d, identity }));

describe("정산 본표 — 사례 1(부문 직접)", () => {
  const t = pdf(SET);
  it("S-1 ⑱ 2년경과연도 ○ · ⑲ 이익 합계 · ㉑ 정산 배당 공제 · ㉒ 정산증여의제이익", () => {
    expect(t).toContain("증여세과세표준신고 및 자진납부계산서");
    expect(val(t, "사업연도 구분")).toBe("2. 2년경과연도 ○");
    expect(val(t, "세무조정후 수혜법인의 (부문별)영업이익")).toBe("8,820,000,000");
    expect(val(t, "배당소득 공제")).toBe("205,650,000");
    expect(val(t, "(정산)증여재산가액 — 직접·간접 합계")).toBe("2,655,150,000");
  });
  it("S-2 ㉓~㉞ 세액 칸 — 책자와 원 단위 일치(㉖ 902,060,000 · ㉗ 854,540,000 · ㉘ 1,425,600 · ㉛ 46,094,400)", () => {
    expect(val(t, "산출세액")).toBe("902,060,000");
    expect(val(t, "개시사업연도 산출세액")).toBe("854,540,000");
    expect(val(t, "신고세액공제(「상속세 및 증여세법」 제69조)")).toBe("1,425,600");
    expect(val(t, "차가감 자진납부할 세액(㉖−㉗−㉘+㉙+㉚)")).toBe("46,094,400");
    expect(val(t, "신고납부(현금)")).toBe("46,094,400");
  });
  it("S-3 부표3 라·마 — 정산은 ㉑·㉗ 빈칸 · ㉖ 정산 공제 · ㉘~㉜ 채움(당초의 「비워 둡니다」 안내 없음)", () => {
    expect(val(t, "3년(추정) 정산 증여의제이익 [{(⑪ 또는 ⑮ × 수증자 지분율) − ⑳} ÷ ④ × 12] × 3")).toBe("");
    expect(val(t, "차감 증여의제이익(㉑−㉖)")).toBe("");
    expect(val(t, "공제대상금액 [㉓×{㉑/(㉔×㉕)}]")).toBe("205,650,000");
    expect(val(t, "개시사업연도부터 정산사업연도까지 수혜법인의 이익 합계액(⑪ 또는 ⑮의 합계)")).toBe("8,820,000,000");
    expect(val(t, "수증자의 주식보유비율")).toBe("44%");
    expect(val(t, "같은 기간 법인세 납부세액 중 상당액(⑳의 합계)")).toBe(SET.settlement!.corpTaxEquivalentTotal.toLocaleString("ko-KR"));
    expect(val(t, "정산증여의제이익 {(㉘×㉙)−㉚}")).toBe(SET.settlement!.preDividendValue.toLocaleString("ko-KR"));
    expect(val(t, "실제 정산 증여의제이익(㉛−㉖)")).toBe("2,655,150,000");
    expect(t.some((l) => l.includes("㉘~㉜는 정산(2년경과연도) 신고에서만 적습니다"))).toBe(false);
  });
  it("S-4 연차 행 — 개시 + 정산 2개 연도(3년차까지) · 법인세 상당액", () => {
    expect(t).toContain("3년차");
    expect(t).toContain("3,370,000,000");
    expect(t).toContain("2,600,000,000");
  });
  it("S-5 간접보유비율 입력 시 ㉒ 직접 2,413,772,727 · 간접 241,377,273 (책자 기재례)", () => {
    const d = settle({ ...A, doneeIndirectRatio: pct(4) }, YEARS_A, 2_536_350_000, 828_903_800);
    const ts = pdf(d);
    expect(val(ts, "(정산)증여재산가액 — 직접")).toBe("2,413,772,727");
    expect(val(ts, "(정산)증여재산가액 — 간접")).toBe("241,377,273");
    expect(val(ts, "차가감 자진납부할 세액(㉖−㉗−㉘+㉙+㉚)")).toBe("46,094,400");
  });
});

describe("정산 본표 — 환급 · 불일치 안내 · 게이트", () => {
  it("S-6 환급(㉖ < ㉗): ㉛ 빈칸 + 환급 안내(화면과 같은 문구)", () => {
    const t = pdf(settle(A, YEARS_A, 4_000_000_000, 1_400_000_000));
    expect(val(t, "차가감 자진납부할 세액(㉖−㉗−㉘+㉙+㉚)")).toBe("");
    expect(val(t, "신고세액공제(「상속세 및 증여세법」 제69조)")).toBe("0");
    expect(t.some((l) => l.includes("환급세액은 위 정산 카드를 보세요"))).toBe(true);
  });
  it("S-7 ㉛이 정산 카드 추가 납부와 다르면 안내(매출액 비율 — 끝수 절사 차 1원)", () => {
    const d = settle(
      { ...COMMON, profitMode: "sales_ratio", totalOperatingProfit: 3_970_000_000, divisionSales: 10_000_000_000, totalSales: 14_000_000_000 },
      [
        { fiscalYearEndDate: "2026-12-31", months: 12, totalOperatingProfit: 4_820_000_000, divisionSales: 11_000_000_000, totalSales: 16_000_000_000, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000 },
        { fiscalYearEndDate: "2027-12-31", months: 12, totalOperatingProfit: 4_510_000_000, divisionSales: 9_500_000_000, totalSales: 13_000_000_000, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000 },
      ],
      2_517_492_855,
      821_587_229,
    );
    const t = pdf(d);
    expect(val(t, "차가감 자진납부할 세액(㉖−㉗−㉘+㉙+㉚)")).toBe("160,150,838");
    expect(t.some((l) => l.includes("160,150,837"))).toBe(true);
    expect(t).toContain("나");
  });
  it("S-8 정산이 아닌 건(당초)·양식 echo 없음은 null — 당초 서식은 증여세 결과 PDF가 맡는다", () => {
    const initial = calcBusinessOpportunityGift(A).businessOpportunityDetail!;
    expect(BoBesshiSettlementPdfPages({ detail: initial })).toBeNull();
    expect(BoBesshiSettlementPdfPages({ detail: { ...SET, form: undefined } })).toBeNull();
  });
  it("S-9 파일명 — 정산사업연도 종료일", () => {
    expect(boSettlementPdfFilename(SET)).toBe("별지제10호의4_정산신고_2027-12-31.pdf");
  });
});

describe("정산 부표 — 명부·손익 명세·인적사항", () => {
  type Sh = BoRoster["shareholders"][number];
  const ind = (id: string, name: string, relation: Sh["relation"], d: number): Sh => ({ id, name, relation, directRatio: pct(d), isCorporate: false });
  const corp = (id: string, name: string, d: number): Sh => ({ id, name, relation: "other", directRatio: pct(d), isCorporate: true });
  const ROSTER: BoRoster = {
    shareholders: [ind("kim", "김일감", "self", 40), ind("jung", "정배우", "relative", 30), corp("banpo", "㈜반포", 10), ind("etc", "기타", "other", 20)],
    intermediaryCorps: [{ corpShareholderId: "banpo", stakeInBeneficiary: pct(10), owners: [{ individualId: "kim", ratio: pct(40) }, { individualId: "jung", ratio: pct(40) }] }],
    doneeId: "kim",
  };
  const ST = { totalSales: 3_000_000_000, totalCostOfSales: 1_500_000_000, totalSga: 300_000_000, divisionSales: 2_000_000_000, divisionCostOfSales: 800_000_000, divisionSga: 180_000_000, adjustmentPlus: 10_000_000, adjustmentMinus: 30_000_000 };
  const RICH = settle({ ...A, roster: ROSTER, statement: ST }, YEARS_A, 2_536_350_000, 828_903_800);
  const ID: BusinessOpportunityIdentity = {
    ...EMPTY_BO_IDENTITY,
    doneeName: "김일감", doneeResidentNumber: "800101-1234567",
    providerName: "㈜일감", providerBizNo: "123-45-67890",
    beneficiaryName: "㈜수혜", beneficiaryBizNo: "987-65-43210", beneficiaryKind: "midsize",
    rosterIdNos: { kim: "800101-1234567" },
  };

  it("S-10 명부면 부표1(㉖ 해당 없음 포함), 손익 명세면 부표4 — 정산에도 같은 쪽이 나온다", () => {
    const t = pdf(RICH);
    expect(t).toContain("수증자 등 및 과세가액 계산명세서(A)");
    expect(t).toContain("해당 없음");
    expect(t.some((l) => l.includes("수증자 및 과세가액 계산명세서(B-1)"))).toBe(true);
  });
  it("S-11 인적사항 — 본표 ②③·⑥~⑪과 부표3 ①②③이 정산에도 채워진다", () => {
    const t = pdf(RICH, ID);
    expect(t).toContain("김일감");
    expect(t).toContain("800101-1234567");
    expect(t).toContain("㈜수혜");
    expect(t).toContain("987-65-43210");
    expect(t.some((l) => l.includes("입력하지 않은 식별정보 칸은 비워 두었습니다"))).toBe(true);
  });
  it("S-12 실제 PDF 렌더(본표·부표1·3·4) — Document가 던지지 않는다", async () => {
    registerLocalTestFonts();
    const buf = await renderToBuffer(<BoBesshiSettlementPdfDocument detail={RICH} identity={ID} />);
    expect(buf.length).toBeGreaterThan(5000);
    expect(buf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});

describe("parity — 화면(정산)의 모든 값 칸이 PDF에 같은 문자열로 있다", () => {
  const cellsOf = (detail: typeof SET, identity?: BusinessOpportunityIdentity) => {
    const { container } = render(<BoBesshiDeemedSection detail={detail} identity={identity} />);
    const skip = new Set(["bo104-18", "bo104-notes", "bo104b-note-preadjust", "bo101-note-s2", "bo101-donee", "bo101-controller-notice"]);
    return [...container.querySelectorAll<HTMLElement>("[data-testid]")]
      .filter((e) => /^(bo104-\d|bo104-id-|bo104b-\d|bo101-|bo102-|bo104d-)/.test(e.dataset.testid ?? "") && !skip.has(e.dataset.testid ?? "") && !e.querySelector("[data-testid]"))
      .map((e) => ({ id: e.dataset.testid as string, text: (e.textContent ?? "").trim() }))
      .filter((c) => /[0-9]/.test(c.text));
  };
  it("S-13 사례 1 정산 — 본표 ⑲~㉞ · 부표3 ㉘~㉜", () => {
    const t = pdf(SET);
    const cells = cellsOf(SET);
    expect(cells.length).toBeGreaterThan(30);
    expect(cells.filter((c) => !t.includes(c.text)).map((c) => `${c.id}=${c.text}`)).toEqual([]);
    // 정산 전용 칸이 실제로 화면 칸에 들어 있다(검사 대상이 비어 통과하는 것을 막는다)
    for (const id of ["bo104-27", "bo104-28", "bo104-31", "bo104b-28", "bo104b-31", "bo104b-32"]) expect(cells.map((c) => c.id)).toContain(id);
  });
  it("S-14 명부·손익 명세·인적사항이 있는 정산도 같다", () => {
    const d = settle(
      { ...A, roster: { shareholders: [{ id: "kim", name: "김일감", relation: "self", directRatio: pct(40), isCorporate: false }, { id: "etc", name: "기타", relation: "other", directRatio: pct(60), isCorporate: false }], intermediaryCorps: [], doneeId: "kim" }, statement: { totalSales: 3_000_000_000, totalCostOfSales: 1_500_000_000, totalSga: 300_000_000, divisionSales: 2_000_000_000, divisionCostOfSales: 800_000_000, divisionSga: 180_000_000, adjustmentPlus: 10_000_000, adjustmentMinus: 30_000_000 } },
      YEARS_A, 2_536_350_000, 828_903_800,
    );
    const id: BusinessOpportunityIdentity = { ...EMPTY_BO_IDENTITY, doneeName: "김일감", doneeResidentNumber: "800101-1234567", beneficiaryBizNo: "987-65-43210", rosterIdNos: { kim: "800101-1234567" } };
    const t = pdf(d, id);
    const missing = cellsOf(d, id).filter((c) => !t.includes(c.text));
    expect(missing.map((c) => `${c.id}=${c.text}`)).toEqual([]);
  });
});
