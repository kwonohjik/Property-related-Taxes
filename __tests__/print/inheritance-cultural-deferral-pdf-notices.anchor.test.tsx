/**
 * Anchor — 상속 PDF에 §74 문화유산 징수유예 확인 필요 고지(엔진 culturalHeritageDeferralDetail.notices)를
 * 항목 선택과 무관하게 싣는다 (RO2612 별건 4 · 사용자 결정 4 · 2026-12-09).
 *
 * 결함: 상속 PDF는 result.warnings를 싣지 않고 징수유예 카드는 화면 전용(SCREEN)이라, 징수유예를 뺀 기준으로 계산한
 * 신고불성실가산세·납부할 세액은 맨 위 금액 카드·계산 내역·별지9호에 찍히는데 그 근거 고지는 PDF 어디에도 없었다.
 * 술어 = 화면 CulturalHeritageDeferralCard 고지 술어(detail · 징수유예 > 0 · notices 1건 이상).
 * 픽스처는 inheritance-installment-base-deferral-view.anchor와 같다(A = 지정문화유산 토지 20억 100%, B = 50%).
 */
import { describe, expect, it } from "vitest";
import { isValidElement, type ReactElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { ResultPdfDocument } from "@/lib/pdf/ResultPdfDocument";
import { registerFonts } from "@/lib/pdf/fonts";
import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { CULTURAL_DEFERRAL_LEGACY_SURCHARGE_NOTICE } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { CULTURAL_DEFERRAL_RATIO_CAP_NOTICE } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import type { InheritanceTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";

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

const DEATH = "2026-06-01";
const HEIRS = [{ id: "c1", relation: "child", name: "자녀", birthDate: "1970-01-01", isHeir: true }] as Heir[];
const land = (id: string, amt: number, type?: EstateItem["culturalHeritageType"]) =>
  ({
    id, category: "real_estate_land", name: id, marketValue: amt, heirAllocations: [{ heirId: "c1", amount: amt }],
    ...(type ? { culturalHeritageType: type } : {}),
  }) as EstateItem;
const A_ITEMS = [land("h", 2_000_000_000, "designated")];
const B_ITEMS = [land("g", 1_000_000_000), land("h", 1_000_000_000, "designated")];
const NONE = { filingStatus: "none" } as InheritanceTaxInput["filingPenalty"];

function run(items: EstateItem[], fp?: InheritanceTaxInput["filingPenalty"], extra?: Partial<InheritanceTaxInput>): InheritanceTaxResult {
  return calcInheritanceTax({
    decedentType: "resident", deathDate: DEATH, estateItems: items, funeralExpense: 0, funeralIncludesBongan: false, debts: 0,
    preGiftsWithin10Years: [], heirs: HEIRS, deductionInput: { heirs: HEIRS, deathDate: DEATH },
    creditInput: { isFiledOnTime: fp ? fp.filingStatus === "on_time" : true }, ...(fp ? { filingPenalty: fp } : {}),
    ...extra,
  } as InheritanceTaxInput);
}

const pdfLines = (r: unknown, selectedSectionIds?: string[]) =>
  lines(ResultPdfDocument({
    taxType: "inheritance", taxTypeLabel: "상속세", createdAt: "2026-12-09",
    resultData: JSON.parse(JSON.stringify(r)), inputData: { heirs: HEIRS }, selectedSectionIds,
  }));

const HEAD = "문화유산 등 징수유예 (상증법 §74) 확인 필요";
const PENALTY_NOTE = "※ 신고불성실가산세 기준 금액에서 문화유산 등 징수유예세액";

describe("상속 PDF — 징수유예 확인 필요 고지는 항목 선택과 무관", () => {
  const a = run(A_ITEMS, NONE);

  it("전제: A 100% 무신고 — 징수유예 438,000,000 · 가산세 기준 고지 1건", () => {
    expect(a.culturalHeritageDeferredTax).toBe(438_000_000);
    expect(a.culturalHeritageDeferralDetail?.notices ?? []).toHaveLength(1);
  });

  it.each([
    ["heir-allocation-summary만", ["heir-allocation-summary"]],
    ["filing-form-9만", ["filing-form-9"]],
    ["tax-summary만", ["tax-summary"]],
    ["전체 렌더(선택 미지정)", undefined],
  ])("%s 선택해도 고지가 한 번 실린다", (_l, ids) => {
    const t = pdfLines(a, ids);
    expect(t.filter((x) => x === HEAD)).toHaveLength(1);
    const notes = t.filter((x) => x.startsWith(PENALTY_NOTE));
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("438,000,000원");
    expect(notes[0]).toContain("확인 필요");
  });

  it("B 50% 무신고: 가산세 행이 찍히는 PDF에 근거 고지도 있다", () => {
    const b = run(B_ITEMS, NONE);
    expect(b.culturalHeritageDeferredTax).toBe(219_548_872);
    const t = pdfLines(b, ["tax-summary"]);
    expect(t.some((x) => x.startsWith("신고불성실가산세"))).toBe(true);
    expect(t.some((x) => x.startsWith(PENALTY_NOTE))).toBe(true);
  });

  it("짝: B 기한 내 신고(notices 없음) — 고지 영역 없음", () => {
    const b = run(B_ITEMS);
    expect(b.culturalHeritageDeferredTax ?? 0).toBeGreaterThan(0);
    expect(b.culturalHeritageDeferralDetail?.notices ?? []).toHaveLength(0);
    expect(pdfLines(b)).not.toContain(HEAD);
  });

  it("짝: 징수유예 없는 상속(무신고) — 고지 영역 없음", () => {
    const r = run([land("g", 3_000_000_000)], NONE);
    expect(r.culturalHeritageDeferredTax ?? 0).toBe(0);
    const t = pdfLines(r);
    expect(t).not.toContain(HEAD);
    expect(t.some((x) => x.startsWith("※ 신고불성실가산세 기준 금액"))).toBe(false);
  });

  it("짝: 징수유예 0인데 notices만 남은 결과(합성 이력)는 화면 카드처럼 싣지 않는다 — 같은 술어", () => {
    expect(pdfLines({ ...a, culturalHeritageDeferredTax: 0 })).not.toContain(HEAD);
  });
});

describe("상속 PDF — 엔진 notices 종류별로 그대로 싣는다", () => {
  it("옛 전역 세대생략 입력: 할증 몫 미반영 고지", () => {
    const r = run(
      [land("e1", 3_000_000_000), land("e2", 1_000_000_000, "designated")],
      undefined,
      { isGenerationSkip: true, generationSkipAssetAmount: 1_000_000_000 } as Partial<InheritanceTaxInput>,
    );
    expect(r.generationSkipDetail?.prorationActive).toBe(false);
    expect(r.culturalHeritageDeferralDetail?.notices).toContain(CULTURAL_DEFERRAL_LEGACY_SURCHARGE_NOTICE);
    expect(pdfLines(r, ["heir-allocation-summary"])).toContain(`※ ${CULTURAL_DEFERRAL_LEGACY_SURCHARGE_NOTICE}`);
  });

  it("문화유산 가액 > 과세가액(채무 있음): 비율 100% 상한 고지", () => {
    const r = run(A_ITEMS, undefined, { debts: 500_000_000 } as Partial<InheritanceTaxInput>);
    expect(r.culturalHeritageDeferredTax ?? 0).toBeGreaterThan(0);
    expect(r.culturalHeritageDeferralDetail?.notices).toContain(CULTURAL_DEFERRAL_RATIO_CAP_NOTICE);
    expect(pdfLines(r, ["filing-form-9"])).toContain(`※ ${CULTURAL_DEFERRAL_RATIO_CAP_NOTICE}`);
  });
});

describe("증여 PDF — 영향 없음", () => {
  it("증여 결과에는 고지 영역이 없다", () => {
    const g = calcGiftTax({
      giftDate: "2025-01-01", donorRelation: "lineal_descendant", donor: "father",
      giftItems: [{ id: "n", category: "other", name: "n", marketValue: 500_000_000 }],
      priorGiftsWithin10Years: [], isGenerationSkip: false, isMinorDonee: false,
      deductionInput: { donorRelation: "lineal_descendant" }, creditInput: { isFiledOnTime: true },
    } as GiftTaxInput);
    const t = lines(ResultPdfDocument({ taxType: "gift", taxTypeLabel: "증여세", createdAt: "2026-12-09", resultData: JSON.parse(JSON.stringify(g)) }));
    expect(t).not.toContain(HEAD);
  });
});

it("글꼴 회귀: A 무신고 고지 포함 PDF가 페이지 글꼴 스택으로 렌더된다(미등록 family 없음)", async () => {
  registerFonts();
  for (const ids of [["heir-allocation-summary"], ["tax-summary"], undefined]) {
    const buf = await renderToBuffer(
      <ResultPdfDocument
        taxType="inheritance" taxTypeLabel="상속세" createdAt="2026-12-09"
        resultData={JSON.parse(JSON.stringify(run(A_ITEMS, NONE)))} inputData={{ heirs: HEIRS }} selectedSectionIds={ids}
      />,
    );
    expect(buf.length).toBeGreaterThan(1000);
  }
}, 60_000);
