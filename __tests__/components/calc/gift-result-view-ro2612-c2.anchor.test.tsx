/**
 * RO2612 C2 — 증여세 결과 화면 정합 anchor.
 *
 *  view-gift-03 세대생략 할증 카드 ⑧·⑬ 산식 피연산자 = 일반 스트림 ⑦ (합산배제 병존 시 combined 금지)
 *  view-gift-05 세액공제 카드 렌더·가용 술어 = 카드 자체 술어(일반 스트림 공제)
 *  view-gift-04 동시증여 「수증자 총 납부세액 합계」 = 건별 총 납부세액(가산세 포함)
 *  view-gift-09 세대생략 할증 ⑧~⑬ 행 산식은 접혀 있어도 DOM에 남아 인쇄에 나간다
 *  view-gift-10 「사전증여 합산 내역」은 엔진이 합산하지 않은 회차를 「합산 제외」로 표시
 *  view-gift-11 핵심 결과 카드 하위 칸으로 결정세액을 재구성할 수 있다(특례세액·농지 감면)
 *  view-gift-02 특례 신고세액공제 배제 인용 = 증여일 시행본 §30의5 항(2023.1.1. 전 ⑩ · 이후 ⑪)
 *  print-wiring-04 결과 카드는 모두 어느 PrintSection에 속한다
 *  리뷰 반영 — 할증 카드 안내문이 가리키는 카드명은 실제 합산배제 카드 제목이다
 *  리뷰 반영 — §45의5② 한도가 걸리면 할증 카드(한도 전)와 핵심 카드(한도 후) 숫자가 다르다 → 안내
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, screen } from "@testing-library/react";

vi.mock("@/lib/pdf/generate-result-pdf", () => ({ generateResultPdf: vi.fn(async () => {}) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, back: () => {} }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { calcSimultaneousGifts } from "@/lib/tax-engine/gift-simultaneous";
import { GiftTaxResultView } from "@/components/calc/results/GiftTaxResultView";
import { GenerationSkipSurchargeBreakdownCard } from "@/components/calc/results/GenerationSkipSurchargeBreakdownCard";
import { buildGiftAvailablePrintIds } from "@/components/calc/results/gift-available-print-ids";
import type { GiftTaxInput, GiftTaxResult, EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { buildGiftWizardPrefill } from "@/lib/calc/gift-deemed-api";
import { calcSpecificCorpGiftMulti } from "@/lib/tax-engine/gift-deemed/specific-corp";
import { INITIAL_DEEMED } from "@/components/calc/deemed-gift/shared";
import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { SpecificCorpInput } from "@/lib/tax-engine/gift-deemed/types";

afterEach(cleanup);

const flat = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ");
const wire = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const baseInput = {
  donorRelation: "lineal_ascendant_adult",
  priorGiftsWithin10Years: [],
  isMinorDonee: false,
  deductionInput: { donorRelation: "lineal_ascendant_adult" },
  creditInput: { isFiledOnTime: true },
};

const aggExclItem: EstateItem = {
  id: "x",
  category: "other",
  name: "상장차익",
  marketValue: 650_000_000,
  isAggregationExcludedGift: true,
  aggregationExcludedClass: "deemed_profit",
  isStatutoryFormulaValue: true,
} as EstateItem;

const grandparentWithAggExcl = (cash: number): GiftTaxInput =>
  ({
    ...baseInput,
    giftDate: "2025-01-01",
    donor: "grandparent",
    isGenerationSkip: true,
    giftItems: [{ id: "n", category: "cash", name: "현금", marketValue: cash }, aggExclItem],
  }) as unknown as GiftTaxInput;

function renderView(result: GiftTaxResult, extra: Record<string, unknown> = {}) {
  return render(
    <GiftTaxResultView result={wire(result)} onReset={() => {}} onBack={() => {}} {...extra} />,
  );
}

describe("view-gift-03 · 09 — 세대생략 할증 카드", () => {
  it("합산배제 병존: ⑬ 산식 피연산자가 일반 스트림 ⑦(80,000,000)이고 combined 산출세액을 쓰지 않는다", () => {
    const r = calcGiftTax(grandparentWithAggExcl(500_000_000));
    expect(r.aggregationExcludedDetail).toBeTruthy();
    expect(r.computedTax).toBeGreaterThan(80_000_000); // combined
    renderView(r);
    const card = screen.getByText("세대생략 할증과세 산출근거").closest('[data-print-id="gen-skip-surcharge"]')!;
    const text = flat(card.textContent);
    expect(text).toContain("⑬ = 산출세액 + ⑫ = 80,000,000 + 24,000,000 = 104,000,000");
    expect(text).not.toContain(`= ${r.computedTax.toLocaleString()} +`);
    expect(text).toContain("일반 증여재산분");
  });

  it("행 산식은 접힌 상태에서도 DOM에 있고 인쇄에서만 펼친다(hidden print:block)", () => {
    const r = calcGiftTax(grandparentWithAggExcl(500_000_000));
    const d = r.generationSkipSurchargeDetail!;
    const { container } = render(
      <GenerationSkipSurchargeBreakdownCard
        detail={d}
        computedTax={d.totalComputedTaxWithSurcharge - d.additionalSurcharge}
      />,
    );
    const formula = [...container.querySelectorAll("div")].find((el) =>
      (el.textContent ?? "").startsWith("⑬ = 산출세액 + ⑫"),
    );
    expect(formula).toBeTruthy();
    const box = formula!.closest(".print\\:block")!;
    expect(box.className).toContain("hidden");
  });
});

describe("리뷰 반영 — 할증 카드 안내문", () => {
  it("합산배제 병존 안내문이 가리키는 카드명이 실제 합산배제 카드 제목과 같다", () => {
    const r = calcGiftTax(grandparentWithAggExcl(500_000_000));
    renderView(r);
    const card = screen.getByText("세대생략 할증과세 산출근거").closest('[data-print-id="gen-skip-surcharge"]')!;
    expect(flat(card.textContent)).toContain("「합산배제증여재산 — 개별 건별 과세」 카드");
    // 실제 제목은 「합산배제증여재산 (구분) — 개별 건별 과세」 — 구분 괄호는 사례마다 다르다
    const heading = flat(screen.getByTestId("aggregation-excluded-heading").textContent);
    expect(heading.startsWith("합산배제증여재산")).toBe(true);
    expect(heading).toContain("— 개별 건별 과세");
  });

  /** 교재 사례2(특정법인 거래이익 30억 · 한도 189,000,000)를 조부모 증여로 바꾼 사례 */
  const capRoster = {
    type: "specific_corp",
    counterparty: "ruling_shareholder",
    transactionType: "gratuitous",
    transactionBenefit: 3_000_000_000,
    annualIncome: 4_000_000_000,
    corporateTaxComputed: 780_000_000,
    giftDeduction: 50_000_000,
    shareholders: [
      { id: "gap", name: "갑", relation: "lineal_descendant", shares: 60_000, totalShares: 100_000, isDonor: false, isRelated: true },
      { id: "byeong", name: "병", relation: "other", shares: 40_000, totalShares: 100_000, isDonor: false, isRelated: false },
    ],
  } as unknown as SpecificCorpInput;
  const capForm = { ...INITIAL_DEEMED, type: "specific_corp", giftDate: "2026-03-02" } as DeemedFormState;
  const capInput = (withCap: boolean): GiftTaxInput => {
    const item = buildGiftWizardPrefill(capForm, calcSpecificCorpGiftMulti(capRoster)).giftItems![0] as EstateItem;
    return {
      ...baseInput,
      giftDate: "2026-03-02",
      donor: "grandparent",
      isGenerationSkip: true,
      giftItems: [withCap ? item : { ...item, deemedGiftTaxCap: undefined }],
    } as unknown as GiftTaxInput;
  };
  const CAP_NOTICE = "할증 산출근거는 상증법 §45의5② 한도 적용 전 금액입니다";

  it("§45의5② 한도가 걸리면 할증 카드의 산출세액이 한도 후 금액임을 알린다", () => {
    const r = calcGiftTax(capInput(true));
    expect([r.computedTax, r.generationSkipSurcharge]).toEqual([189_000_000, 56_700_000]);
    const d = r.generationSkipSurchargeDetail!;
    expect([d.totalComputedTaxWithSurcharge - d.additionalSurcharge, d.additionalSurcharge]).toEqual([189_000_000, 56_700_000]);
    renderView(r);
    const card = screen.getByText("세대생략 할증과세 산출근거").closest('[data-print-id="gen-skip-surcharge"]')!;
    expect(flat(card.textContent)).toContain("아래 산출세액은 상증법 §45의5② 한도 적용 후 금액입니다");
    expect(flat(card.textContent)).not.toContain(CAP_NOTICE);
  });

  it("할증까지 합쳐 한도를 걸던 때 저장한 이력은 할증 카드(한도 전)와 핵심 카드가 어긋난다고 알린다", () => {
    const now = calcGiftTax(capInput(true));
    const old = { ...now, generationSkipSurcharge: 0, additionalGenerationSkipSurcharge: 0, generationSkipSurchargeDetail: calcGiftTax(capInput(false)).generationSkipSurchargeDetail };
    renderView(old);
    const card = screen.getByText("세대생략 할증과세 산출근거").closest('[data-print-id="gen-skip-surcharge"]')!;
    expect(flat(card.textContent)).toContain(CAP_NOTICE);
  });

  it("한도가 없으면 안내하지 않는다", () => {
    const r = calcGiftTax(capInput(false));
    expect(r.appliedLaws).not.toContain("상증법 §45의5②");
    renderView(r);
    const card = screen.getByText("세대생략 할증과세 산출근거").closest('[data-print-id="gen-skip-surcharge"]')!;
    expect(flat(card.textContent)).not.toContain(CAP_NOTICE);
  });
});

describe("view-gift-05 — 세액공제 카드 술어", () => {
  it("일반 스트림 공제 0 · 합산배제 공제만 있으면 tax-credit을 가용으로 잡지 않는다", () => {
    const r = calcGiftTax(grandparentWithAggExcl(40_000_000));
    expect(r.totalTaxCredit).toBeGreaterThan(0);
    expect(r.creditDetail.totalCredit).toBe(0);
    const ids = buildGiftAvailablePrintIds({
      result: r, estateItems: [], priorGifts: [], transferTaxResults: [], stockTransferTaxResults: [],
    });
    expect(ids.has("tax-credit")).toBe(false);
    const { container } = renderView(r);
    expect(container.querySelector('[data-print-id="tax-credit"]')).toBeNull();
  });

  it("두 스트림 모두 공제: 핵심 카드 세액공제에 일반·합산배제 분해를 보인다", () => {
    const r = calcGiftTax(grandparentWithAggExcl(500_000_000));
    const general = r.creditDetail.totalCredit;
    const excl = r.aggregationExcludedDetail!.totalCredit;
    expect(general).toBeGreaterThan(0);
    expect(excl).toBeGreaterThan(0);
    renderView(r);
    const core = flat(screen.getByTestId("gift-core-result-card").textContent);
    expect(core).toContain(`일반 증여재산분 ${general.toLocaleString()}`);
    expect(core).toContain(`합산배제분 ${excl.toLocaleString()}`);
  });
});

describe("view-gift-04 — 동시증여 수증자 총 납부세액 합계", () => {
  it("건별 가산세를 포함한다 (11,700,000 + 8,190,000 = 19,890,000)", () => {
    const g0 = {
      ...baseInput,
      giftDate: "2024-05-01",
      donor: "father",
      isGenerationSkip: false,
      creditInput: { isFiledOnTime: false },
      filingPenalty: { filingStatus: "no_filing", statutoryDeadline: "2024-08-31" },
      giftItems: [{ id: "g0", category: "cash", name: "현금", marketValue: 130_000_000 }],
    } as unknown as GiftTaxInput;
    const g1 = { ...g0, donor: "grandparent", isGenerationSkip: true, giftItems: [{ id: "g1", category: "cash", name: "현금", marketValue: 70_000_000 }] } as unknown as GiftTaxInput;
    const [r0, r1] = calcSimultaneousGifts([g0, g1]);
    expect(r0.totalPayableWithPenalty).toBe(11_700_000);
    expect(r1.totalPayableWithPenalty).toBe(8_190_000);
    renderView(r0, { simultaneousResults: [wire(r1)], simultaneousResultLabels: ["조부모"], mainDonor: "father" });
    const card = flat(screen.getByTestId("gift-simultaneous-total-card").textContent);
    expect(card).toContain("19,890,000");
    expect(card).not.toContain("16,575,000");
    expect(card).toContain("가산세");
  });
});

describe("view-gift-10 — 사전증여 합산 내역은 엔진 판정을 따른다", () => {
  it("다른 동일인 그룹·10년 경과 회차는 「합산 제외」", () => {
    const priorGifts = [
      { giftDate: "2022-03-01", giftAmount: 100_000_000, donor: "grandparent" as const },
      { giftDate: "2012-03-01", giftAmount: 50_000_000, donor: "father" as const },
    ];
    const r = calcGiftTax({
      ...baseInput,
      giftDate: "2025-01-15",
      donor: "father",
      isGenerationSkip: false,
      giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 300_000_000 }],
      priorGiftsWithin10Years: priorGifts.map((p) => ({ ...p, isHeir: false, giftTaxPaid: 0 })),
    } as unknown as GiftTaxInput);
    expect(r.aggregatedGiftValue).toBe(300_000_000);
    renderView(r, { priorGifts, giftDate: "2025-01-15", mainDonor: "father" });
    expect(flat(screen.getByTestId("gift-result-prior-excluded-0").textContent)).toContain("합산 제외");
    expect(flat(screen.getByTestId("gift-result-prior-excluded-1").textContent)).toContain("합산 제외");
  });

  it("합산된 회차에는 배지를 붙이지 않는다", () => {
    const priorGifts = [{ giftDate: "2022-03-01", giftAmount: 100_000_000, donor: "father" as const }];
    const r = calcGiftTax({
      ...baseInput,
      giftDate: "2025-01-15",
      donor: "father",
      isGenerationSkip: false,
      giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 300_000_000 }],
      priorGiftsWithin10Years: priorGifts.map((p) => ({ ...p, isHeir: false, giftTaxPaid: 0 })),
    } as unknown as GiftTaxInput);
    expect(r.aggregatedGiftValue).toBe(400_000_000);
    renderView(r, { priorGifts, giftDate: "2025-01-15", mainDonor: "father" });
    expect(screen.queryByTestId("gift-result-prior-excluded-0")).toBeNull();
  });
});

const startup = (giftDate: string): GiftTaxInput =>
  ({
    ...baseInput,
    giftDate,
    donor: "father",
    isGenerationSkip: false,
    deductionInput: { donorRelation: "lineal_ascendant_adult", priorUsedDeduction: 0 },
    creditInput: { isFiledOnTime: true, specialTreatment: "startup", specialTreatmentDoneeAge: 30, specialTreatmentDonorAge: 65, startupInvestmentCompleted: true },
    giftItems: [
      { id: "s", category: "financial", name: "s", marketValue: 3_000_000_000, isSpecialTreatmentAsset: true },
      { id: "l", category: "financial", name: "l", marketValue: 500_000_000, isSpecialTreatmentAsset: false },
    ],
  }) as unknown as GiftTaxInput;

describe("view-gift-11 — 핵심 결과 카드 하위 칸", () => {
  it("2-스트림: 「조특법 특례세액」 칸과 「산출세액 (일반 증여분)」 라벨", () => {
    const r = calcGiftTax(startup("2025-01-15"));
    expect(r.specialStreamTax).toBe(250_000_000);
    renderView(r, { giftDate: "2025-01-15" });
    const core = flat(screen.getByTestId("gift-core-result-card").textContent);
    expect(core).toContain("조특법 특례세액");
    expect(core).toContain("250,000,000");
    expect(core).toContain("산출세액 (일반 증여분)");
  });

  it("§71 농지 감면: 「농지 감면세액」 칸", () => {
    const r = calcGiftTax({
      ...baseInput,
      giftDate: "2024-05-01",
      donor: "father",
      isGenerationSkip: false,
      creditInput: { isFiledOnTime: false },
      giftItems: [
        { id: "farm", category: "real_estate_land", name: "농지", marketValue: 200_000_000, isFarmlandGiftReduction: true },
        { id: "etc", category: "cash", name: "현금", marketValue: 800_000_000 },
      ],
    } as unknown as GiftTaxInput);
    renderView(r);
    const core = flat(screen.getByTestId("gift-core-result-card").textContent);
    expect(core).toContain("농지 감면세액");
    expect(core).toContain("45,000,000");
  });
});

describe("view-gift-02 — §69 배제 인용은 증여일 시행본 항", () => {
  it("2023.1.1. 이후 증여 → 「조특법 §30의5⑪」", () => {
    renderView(calcGiftTax(startup("2025-01-15")), { giftDate: "2025-01-15" });
    const text = flat(document.body.textContent);
    expect(text).toContain("조특법 §30의5⑪");
    expect(text).not.toContain("§30의5⑫");
  });
  it("2022.12.31. 이전 증여 → 「조특법 §30의5⑩」", () => {
    renderView(calcGiftTax(startup("2022-06-15")), { giftDate: "2022-06-15" });
    const text = flat(document.body.textContent);
    expect(text).toContain("조특법 §30의5⑩");
    expect(text).not.toContain("§30의5⑫");
  });
});

describe("print-wiring-04 — 결과 카드는 모두 선택 출력 섹션 안에 있다", () => {
  it("평가 산출근거·2-스트림 상세·부담부 오류 배너·근거 조문", () => {
    const r = calcGiftTax(startup("2025-01-15"));
    const { container } = renderView(r, {
      giftDate: "2025-01-15",
      transferTaxError: "부담부증여 양도소득세 계산 실패",
      estateItems: [],
    });
    const inSection = (text: string) => {
      const el = [...container.querySelectorAll("*")].find(
        (e) => e.children.length === 0 && (e.textContent ?? "").includes(text),
      );
      expect(el, text).toBeTruthy();
      return el!.closest("[data-print-id]")?.getAttribute("data-print-id") ?? null;
    };
    expect(inSection("조특법 과세특례 스트림")).toBe("two-stream-detail");
    expect(inSection("부담부증여 양도소득세 계산 실패")).toBe("burdened-transfer-tax");
    expect(inSection("증여재산 평가 산출근거")).toBe("valuation-form");
    expect(container.querySelector('[data-print-id="applied-laws"]')).not.toBeNull();
  });

  it("동시증여 합계 카드는 simultaneous-filing-10 안", () => {
    const g0 = {
      ...baseInput,
      giftDate: "2024-05-01",
      donor: "father",
      isGenerationSkip: false,
      giftItems: [{ id: "g0", category: "cash", name: "현금", marketValue: 130_000_000 }],
    } as unknown as GiftTaxInput;
    const g1 = { ...g0, donor: "grandparent", isGenerationSkip: true, giftItems: [{ id: "g1", category: "cash", name: "현금", marketValue: 70_000_000 }] } as unknown as GiftTaxInput;
    const [r0, r1] = calcSimultaneousGifts([g0, g1]);
    renderView(r0, { simultaneousResults: [wire(r1)], mainDonor: "father" });
    expect(
      screen.getByTestId("gift-simultaneous-total-card").closest("[data-print-id]")?.getAttribute("data-print-id"),
    ).toBe("simultaneous-filing-10");
  });

  it("새 leaf 가용 술어 = 렌더 조건", () => {
    const r = calcGiftTax(startup("2025-01-15"));
    const ids = buildGiftAvailablePrintIds({
      result: r, estateItems: [], priorGifts: [], transferTaxResults: [], transferTaxError: "x", stockTransferTaxResults: [],
    });
    expect(ids.has("two-stream-detail")).toBe(true);
    expect(ids.has("applied-laws")).toBe(true);
    expect(ids.has("burdened-transfer-tax")).toBe(true);
    const plain = calcGiftTax({
      ...baseInput, giftDate: "2025-01-15", donor: "father", isGenerationSkip: false,
      giftItems: [{ id: "c", category: "cash", name: "현금", marketValue: 100_000_000 }],
    } as unknown as GiftTaxInput);
    const ids2 = buildGiftAvailablePrintIds({
      result: plain, estateItems: [], priorGifts: [], transferTaxResults: [], stockTransferTaxResults: [],
    });
    expect(ids2.has("two-stream-detail")).toBe(false);
    expect(ids2.has("burdened-transfer-tax")).toBe(false);
  });
});
