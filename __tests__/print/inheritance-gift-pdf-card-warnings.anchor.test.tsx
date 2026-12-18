/**
 * 결과 PDF 「주의 사항」 — 화면에는 있는데 PDF에 없던 경고 (2026-12-18).
 *
 * | # | 주장 |
 * |---|---|
 * | PW-1 | 상속 PDF: 재산 평가 경고(화면 「재산 평가 내역」)를 「재산 평가 — 자산명」 묶음으로 싣는다 · 이름이 비면 재산 종류 라벨 |
 * | PW-2 | 상속 PDF: 비과세 항목 경고(화면 비과세 카드)를 「비과세 — 항목명」 묶음으로 싣는다 |
 * | PW-3 | 상속 PDF: 묶음 경고는 잔여 「주의 사항」 목록에 다시 들어가지 않는다(화면 카드 중복 방지 규칙 유지) |
 * | PW-4 | 증여 PDF: 화면 「주의 사항」과 같은 목록을 싣는다 · 같은 문구는 한 번(기준시가 아파트 2건) · 항목 선택과 무관 |
 * | PW-5 | 증여: 경고가 없으면 PDF 「주의 사항」 없음 |
 * | PW-6 | 실제 렌더: 상속(묶음 포함)·증여 「주의 사항」 PDF가 페이지 글꼴 스택으로 렌더된다 |
 */
import { describe, it, expect } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { registerFonts } from "@/lib/pdf/fonts";

import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import {
  inheritancePdfCardWarningGroups,
  inheritanceResidualWarnings,
} from "@/lib/calc/inheritance-result-warnings";
import { giftResultWarnings } from "@/lib/calc/gift-result-warnings";
import type {
  InheritanceTaxInput,
  InheritanceTaxResult,
  GiftTaxInput,
  GiftTaxResult,
  EstateItem,
  Heir,
} from "@/lib/tax-engine/types/inheritance-gift.types";

const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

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

const DEATH = "2024-03-01";
const CHILD: Heir = { id: "c1", relation: "child", name: "장남", birthDate: "1980-01-01", isHeir: true } as Heir;
const APT_STD = "공동주택 기준시가 보충적 평가 — 실거래가 확인 권장";

function runInh(items: EstateItem[], extra: Partial<InheritanceTaxInput> = {}): InheritanceTaxResult {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, heirs: [CHILD],
    preGiftsWithin10Years: [], funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    deductionInput: { heirs: [CHILD], deathDate: DEATH },
    creditInput: { isFiledOnTime: true },
    ...extra,
  } as InheritanceTaxInput);
}

const inhPdf = (r: InheritanceTaxResult, items: EstateItem[]) =>
  lines(ResultPdfDocument({
    taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "2026-12-18",
    resultData: wire(r), inputData: { heirs: [CHILD], estateItems: items }, selectedSectionIds: ["tax-summary"],
  } as never));

describe("PW-1·3 상속 PDF — 재산 평가 경고", () => {
  const items = [
    { id: "a1", category: "real_estate_apartment", name: "", standardPrice: 300_000_000 },
    { id: "a2", category: "real_estate_apartment", name: "  반포 아파트 ", standardPrice: 400_000_000 },
  ] as EstateItem[];
  const r = runInh(items);

  it("엔진이 자산마다 평가 경고를 낸다(픽스처 확인)", () => {
    expect(r.valuationResults.map((v) => v.warnings.includes(APT_STD))).toEqual([true, true]);
  });

  it("자산별 묶음 — 이름이 비면 재산 종류 라벨, 이름은 공백 제거", () => {
    const g = inheritancePdfCardWarningGroups(r, items);
    expect(g.map((x) => x.title)).toEqual(["재산 평가 — 주택", "재산 평가 — 반포 아파트"]);
    expect(g[0].warnings).toContain(APT_STD);
  });

  it("PDF에 묶음 제목과 문구가 실린다 · 잔여 목록에는 다시 들어가지 않는다", () => {
    const t = inhPdf(r, items);
    expect(t).toContain("주의 사항");
    expect(t).toContain("재산 평가 — 반포 아파트");
    expect(t.filter((x) => x === `※ ${APT_STD}`)).toHaveLength(2); // 자산마다 한 번
    expect(inheritanceResidualWarnings(r)).not.toContain(APT_STD);
  });
});

describe("PW-2 상속 PDF — 비과세 항목 경고", () => {
  const items = [{ id: "l1", category: "real_estate_land", name: "토지", marketValue: 1_000_000_000 }] as EstateItem[];
  const r = runInh(items, { exemptions: [{ ruleId: "inh_ritual_items", claimedAmount: 20_000_000 }] } as Partial<InheritanceTaxInput>);
  const W = r.exemptionDetail?.itemResults[0]?.warnings[0];

  it("엔진이 한도 초과 경고를 낸다(픽스처 확인)", () => {
    expect(W).toMatch(/족보·제구 1천만원 한도 초과분/);
  });

  it("「비과세 — 항목명」 묶음으로 PDF에 실린다", () => {
    const t = inhPdf(r, items);
    expect(t).toContain("비과세 — 족보·제구 (族譜·祭具)");
    expect(t).toContain(`※ ${W}`);
  });

  it("§16 공익법인 출연(과세가액 불산입)은 「과세가액 불산입 — 항목명」 — 화면 카드와 같은 분류", () => {
    const r2 = runInh(items, { exemptions: [{ ruleId: "inh_public_interest", claimedAmount: 100_000_000 }] } as Partial<InheritanceTaxInput>);
    const ir = r2.exemptionDetail!.itemResults[0];
    expect(ir.treatment).toBe("not_included");
    expect(ir.warnings.length).toBeGreaterThan(0);
    const titles = inheritancePdfCardWarningGroups(r2, items).map((g) => g.title);
    expect(titles).toContain(`과세가액 불산입 — ${ir.ruleName}`);
    expect(titles.some((t) => t.startsWith("비과세 — "))).toBe(false);
  });
});

const giftInput = (items: EstateItem[]): GiftTaxInput => ({
  giftDate: "2024-06-01",
  donorRelation: "lineal_ascendant_adult",
  donor: "father",
  giftItems: items,
  priorGiftsWithin10Years: [],
  isGenerationSkip: false,
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
} as GiftTaxInput);

const giftPdf = (r: GiftTaxResult) =>
  lines(ResultPdfDocument({
    taxType: "gift", taxTypeLabel: "증여세", createdAt: "2026-12-18",
    resultData: wire(r), inputData: {}, selectedSectionIds: ["tax-summary"],
  } as never));

describe("PW-4·5 증여 PDF 「주의 사항」", () => {
  it("기준시가 아파트 2건 — 엔진은 같은 문구 2회, 화면·PDF 목록은 한 번", () => {
    const r = calcGiftTax(giftInput([
      { id: "g1", category: "real_estate_apartment", name: "A", standardPrice: 300_000_000 },
      { id: "g2", category: "real_estate_apartment", name: "B", standardPrice: 300_000_000 },
    ] as EstateItem[]));
    expect(r.warnings.filter((w) => w === APT_STD)).toHaveLength(2);
    expect(giftResultWarnings(r).filter((w) => w === APT_STD)).toHaveLength(1);
    const t = giftPdf(r);
    expect(t).toContain("주의 사항");
    expect(t.filter((x) => x === `※ ${APT_STD}`)).toHaveLength(1);
  });

  it("경고가 없으면 「주의 사항」도 없다", () => {
    const r = calcGiftTax(giftInput([{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }] as EstateItem[]));
    expect(giftResultWarnings(r)).toEqual([]);
    expect(giftPdf(r)).not.toContain("주의 사항");
  });
});

it("PW-6 실제 렌더 — 상속 묶음·증여 주의 사항 PDF가 렌더된다(미등록 family 없음)", async () => {
  registerFonts();
  const items = [{ id: "a2", category: "real_estate_apartment", name: "반포 아파트", standardPrice: 400_000_000 }] as EstateItem[];
  const inh = runInh(items, { exemptions: [{ ruleId: "inh_ritual_items", claimedAmount: 20_000_000 }] } as Partial<InheritanceTaxInput>);
  const gift = calcGiftTax(giftInput(items));
  const a = await renderToBuffer(
    <ResultPdfDocument taxType="inheritance" taxTypeLabel="상속세" createdAt="2026-12-18"
      resultData={wire(inh) as never} inputData={{ heirs: [CHILD], estateItems: items }} selectedSectionIds={["tax-summary"]} />,
  );
  const b = await renderToBuffer(
    <ResultPdfDocument taxType="gift" taxTypeLabel="증여세" createdAt="2026-12-18"
      resultData={wire(gift) as never} inputData={{}} selectedSectionIds={["tax-summary"]} />,
  );
  expect(a.length).toBeGreaterThan(1000);
  expect(b.length).toBeGreaterThan(1000);
}, 60_000);
