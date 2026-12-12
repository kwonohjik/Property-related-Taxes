/**
 * @vitest-environment jsdom
 *
 * §45의4 별지 제10호의4서식 PDF(증여세 결과 PDF의 `filing-form-10-4`) — 본표·부표1~4.
 * 화면(`BoBesshiGiftSection`)과 같은 echo·같은 파생을 읽는다 — 화면에 나온 값이 PDF에도 같은 문자열로 있는지(parity)와
 * 국세청 2026 신고안내 사례 1 값, 선택·정산·이력 없음 게이트를 본다. 엔진 결과는 실제 경로처럼 JSON 왕복 후 넘긴다.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { isValidElement, type ReactElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { registerLocalTestFonts } from "../_helpers/pdf-local-fonts";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { GiftSelectedBesshiPages } from "@/lib/pdf/gift-besshi-pages";
import { BoBesshiGiftSection } from "@/components/calc/results/BusinessOpportunityBesshiSection";
import { calcBusinessOpportunityGift } from "@/lib/tax-engine/gift-deemed/business-opportunity";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import type { BoRoster, BusinessOpportunityInput } from "@/lib/tax-engine/gift-deemed/gift-deemed-input-phase3";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

type R = Record<string, unknown>;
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
const json = <T,>(v: T): R => JSON.parse(JSON.stringify(v)) as R;

const pct = (p: number) => ({ numer: p, denom: 100 });
const BASE = {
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
  profitMode: "division",
  divisionProfit: 2_850_000_000,
} satisfies BusinessOpportunityInput;

const mkItem = (input: BusinessOpportunityInput): EstateItem => ({
  id: "deemed-business_opportunity",
  category: "other",
  name: "사업기회 증여이익",
  marketValue: 2_536_350_000,
  isAggregationExcludedGift: true,
  aggregationExcludedClass: "deemed_profit",
  businessOpportunityDetail: calcBusinessOpportunityGift(input).businessOpportunityDetail!,
});
const giftInput = (items: EstateItem[]): GiftTaxInput => ({
  giftDate: "2025-12-31",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: items,
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
});
const pdf = (items: EstateItem[], ids: string[] = ["filing-form-10-4"]) =>
  lines(
    GiftSelectedBesshiPages({
      resultData: json(calcGiftTax(giftInput(items))),
      inputData: json({ giftItems: items, giftDate: "2025-12-31", donor: "father" }),
      selectedSectionIds: ids,
    }),
  );

describe("본표 — 사례 1 당초(직접 입력)", () => {
  const t = pdf([mkItem(BASE)]);
  it("P-1 ⑰~㉒ · ㉓~㉛ — 책자와 원 단위 일치", () => {
    expect(t).toContain("증여세과세표준신고 및 자진납부계산서");
    expect(t).toContain("2025.12.31");
    expect(t).toContain("2,850,000,000"); // ⑲
    expect(t).toContain("205,650,000"); // ㉑
    expect(t).toContain("2,536,350,000"); // ㉒ ㉓ ㉔
    expect(t).toContain("40%"); // ㉕
    expect(t).toContain("854,540,000"); // ㉖
    expect(t).toContain("25,636,200"); // ㉘
    expect(t).toContain("828,903,800"); // ㉛
  });
  it("P-2 간접보유비율을 입력하지 않으면 ⑳·㉒는 직접·간접 합계 한 행 + 안내", () => {
    expect(t).toContain("주식보유비율 — 직접·간접 합계");
    expect(t).toContain("44%");
    expect(t.some((l) => l.includes("간접보유비율을 입력하지 않아"))).toBe(true);
  });
  it("P-3 부표3 나-1 · 다 · 라 — ⑮ 2,850,000,000 · ⑳ 340,000,000 · ㉑ 2,742,000,000", () => {
    expect(t).toContain("수증자 등 및 과세가액 계산명세서(B)");
    expect(t).toContain("나-1");
    expect(t).toContain("340,000,000");
    expect(t).toContain("2,742,000,000");
    expect(t).not.toContain("수증자 등 및 과세가액 계산명세서(A)");
    expect(t).not.toContain("수증자 및 과세가액 계산명세서(B-1) [1년차: 2025년]");
  });
});

describe("본표 — 직접·간접 행 · 다른 증여 · 게이트", () => {
  it("P-4 그중 간접 4%: ⑳ 직접 40% / 간접 4% · ㉒ 직접 2,305,772,727 / 간접 230,577,273 (책자 기재례)", () => {
    const t = pdf([mkItem({ ...BASE, doneeIndirectRatio: pct(4) })]);
    expect(t).toContain("주식보유비율 — 직접");
    expect(t).toContain("주식보유비율 — 간접");
    expect(t).toContain("4%");
    expect(t).toContain("2,305,772,727");
    expect(t).toContain("230,577,273");
  });
  it("P-5 다른 증여가 섞이면 세액 칸 빈칸 + 안내", () => {
    const t = pdf([mkItem(BASE), { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }]);
    expect(t).not.toContain("854,540,000");
    expect(t.some((l) => l.includes("다른 증여도 있어"))).toBe(true);
  });
  it("P-6 선택하지 않으면 없다 · 항목이 없으면 없다 · 정산 건은 이 PDF 대상이 아니다", () => {
    const item = mkItem(BASE);
    expect(pdf([item], ["filing-form-10"]).some((l) => l.includes("증여세과세표준신고 및 자진납부계산서 (특수관계법인") || l.includes("개정 2025. 3. 21."))).toBe(false);
    expect(pdf([{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }]).length).toBe(0);
    const settled = mkItem({
      ...BASE,
      settlement: {
        provisionDate: "2025-01-01",
        years: [{ fiscalYearEndDate: "2026-12-31", months: 12, divisionProfit: 3_370_000_000, corpTaxComputed: 360_000_000, corpTaxCredits: 11_000_000, corpIncome: 2_400_000_000 }, { fiscalYearEndDate: "2027-12-31", months: 12, divisionProfit: 2_600_000_000, corpTaxComputed: 340_000_000, corpTaxCredits: 9_000_000, corpIncome: 1_950_000_000 }],
        dividendIncome: 205_650_000, initialDeemedValue: 2_536_350_000, initialTaxPaid: 828_903_800, filedOnTime: true,
      },
    });
    expect(pdf([settled]).length).toBe(0);
  });
});

describe("부표1·2·4 — 명부·손익 명세", () => {
  type Sh = BoRoster["shareholders"][number];
  const ind = (id: string, name: string, relation: Sh["relation"], d: number): Sh => ({ id, name, relation, directRatio: pct(d), isCorporate: false });
  const corp = (id: string, name: string, d: number): Sh => ({ id, name, relation: "other", directRatio: pct(d), isCorporate: true });
  const ROSTER: BoRoster = {
    shareholders: [ind("kim", "김일감", "self", 40), ind("jung", "정배우", "relative", 30), corp("banpo", "㈜반포", 10), ind("etc", "기타", "other", 20)],
    intermediaryCorps: [{ corpShareholderId: "banpo", stakeInBeneficiary: pct(10), owners: [{ individualId: "kim", ratio: pct(40) }, { individualId: "jung", ratio: pct(40) }] }],
    doneeId: "kim",
  };
  const ST = { totalSales: 3_000_000_000, totalCostOfSales: 1_500_000_000, totalSga: 300_000_000, divisionSales: 2_000_000_000, divisionCostOfSales: 800_000_000, divisionSga: 180_000_000, adjustmentPlus: 10_000_000, adjustmentMinus: 30_000_000 };
  const RICH: BusinessOpportunityInput = { ...BASE, roster: ROSTER, statement: ST };

  it("P-7 부표1 — 김일감 40+4=44 ○ · 정배우 30+4=34 ○ · 계 70/8/78 · ㉗ ㉘ 손익 명세에서", () => {
    const t = pdf([mkItem(RICH)]);
    expect(t).toContain("수증자 등 및 과세가액 계산명세서(A)");
    expect(t).toContain("김일감");
    expect(t).toContain("지배주주(본인)");
    expect(t).toContain("44%");
    expect(t).toContain("34%");
    expect(t).toContain("78%");
    expect(t).toContain("70%");
    // ㉗ ㉘ — 라벨 바로 다음 줄이 값이다(같은 금액이 부표3·4에도 있어 포함 여부만으로는 칸이 비어도 통과한다)
    const next = (label: string) => t[t.indexOf(label) + 1];
    expect(next("수혜법인의 부문별 총매출액")).toBe("2,000,000,000");
    expect(next("수혜법인의 부문별 총매출원가")).toBe("800,000,000");
    // ○ — ⑩ 최대주주(김일감) 1 + ㉓ 수증자 해당여부(44%·34% 모두 30% 이상) 2
    expect(t.filter((l) => l === "○").length).toBe(3);
    expect(t).not.toContain("수증자 등 및 과세가액 계산명세서(A-1)(수증자 간접보유비율)"); // 법인주주 1개·개인 소유뿐
  });
  it("P-8 부표2 — 법인 둘 이상·다층일 때만", () => {
    const multi: BoRoster = {
      shareholders: [ind("kim", "김일감", "self", 10), corp("a", "A", 30), corp("b", "B", 20), ind("etc", "기타", "other", 40)],
      intermediaryCorps: [
        { corpShareholderId: "a", stakeInBeneficiary: pct(30), owners: [{ individualId: "kim", ratio: pct(50) }], corpOwners: [{ corpId: "h", ratio: pct(50) }] },
        { corpShareholderId: "b", stakeInBeneficiary: pct(20), owners: [{ individualId: "kim", ratio: pct(25) }] },
        { corpShareholderId: "h", stakeInBeneficiary: { numer: 0, denom: 1 }, name: "H", owners: [{ individualId: "kim", ratio: pct(40) }] },
      ],
      doneeId: "kim",
    };
    const t = pdf([mkItem({ ...BASE, roster: multi })]);
    expect(t).toContain("수증자 등 및 과세가액 계산명세서(A-1)(수증자 간접보유비율)");
    expect(t).toContain("H → A");
    expect(t).toContain("15%");
    expect(t).toContain("6%");
  });
  it("P-9 부표4 — 손익 명세가 있으면 사업연도마다 한 장(합계 행 1.~5.)", () => {
    const t = pdf([mkItem(RICH)]);
    expect(t).toContain("수증자 및 과세가액 계산명세서(B-1) [1년차: 2025년]");
    expect(t).toContain("1,200,000,000"); // 5. 총영업이익
    expect(t).toContain("1,020,000,000"); // 5. 부문별 영업이익(⑬)
    expect(t).toContain("1,000,000,000"); // ⑮
  });
  it("P-10 부표 없음 — 명부·손익 명세가 없으면 부표1·2·4 페이지가 없다", () => {
    const t = pdf([mkItem(BASE)]);
    expect(t).not.toContain("수증자 등 및 과세가액 계산명세서(A)");
    expect(t.some((l) => l.includes("[1년차: 2025년]"))).toBe(false);
  });

  it("P-11 parity — 화면의 모든 값 칸이 PDF에 같은 문자열로 있다(본표·부표1·3·4)", () => {
    const item = mkItem({ ...RICH, doneeIndirectRatio: pct(4) });
    const t = pdf([item]);
    const r = calcGiftTax(giftInput([item]));
    const { container } = render(<BoBesshiGiftSection detail={item.businessOpportunityDetail!} result={r} singleItem />);
    // 화면 전용 문구·서식 문장이 섞인 칸(사업연도 구분 문장)은 값이 아니라 제외한다
    const skip = new Set(["bo104-18", "bo104-notes", "bo104b-note-preadjust", "bo101-note-s2", "bo101-donee", "bo101-controller-notice"]);
    const cells = [...container.querySelectorAll<HTMLElement>("[data-testid]")]
      // 값 칸만 — 다른 testid를 품은 껍데기(페이지·행 컨테이너)는 제외한다
      .filter((e) => /^(bo104-\d|bo104b-\d|bo101-|bo102-|bo104d-)/.test(e.dataset.testid ?? "") && !skip.has(e.dataset.testid ?? "") && !e.querySelector("[data-testid]"))
      .map((e) => ({ id: e.dataset.testid as string, text: (e.textContent ?? "").trim() }))
      .filter((c) => /[0-9]/.test(c.text));
    expect(cells.length).toBeGreaterThan(40);
    const missing = cells.filter((c) => !t.includes(c.text));
    expect(missing.map((c) => `${c.id}=${c.text}`)).toEqual([]);
  });

  it("P-12 실제 PDF 렌더(본표·부표1·2·3·4 전부)가 던지지 않는다 — 통합 결과 PDF(ResultPdfDocument) 경유", async () => {
    registerLocalTestFonts();
    const multi: BoRoster = {
      shareholders: [ind("kim", "김일감", "self", 10), corp("a", "A", 30), corp("b", "B", 20), ind("etc", "기타", "other", 40)],
      intermediaryCorps: [
        { corpShareholderId: "a", stakeInBeneficiary: pct(30), owners: [{ individualId: "kim", ratio: pct(50) }], corpOwners: [{ corpId: "h", ratio: pct(50) }] },
        { corpShareholderId: "b", stakeInBeneficiary: pct(20), owners: [{ individualId: "kim", ratio: pct(25) }] },
        { corpShareholderId: "h", stakeInBeneficiary: { numer: 0, denom: 1 }, name: "H", owners: [{ individualId: "kim", ratio: pct(40) }] },
      ],
      doneeId: "kim",
    };
    const item = mkItem({ ...BASE, roster: multi, statement: ST, doneeIndirectRatio: pct(4) });
    const buf = await renderToBuffer(
      <ResultPdfDocument
        taxType="gift"
        taxTypeLabel="증여세"
        createdAt="2026-12-12"
        resultData={json(calcGiftTax(giftInput([item])))}
        inputData={json({ giftItems: [item], giftDate: "2025-12-31", donor: "father" })}
        selectedSectionIds={["filing-form-10-4"]}
      />,
    );
    expect(buf.length).toBeGreaterThan(5000);
  });
});
