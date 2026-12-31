/**
 * 별지 제9호서식 앞쪽 · 분납 카드 — 2026-12-26 사용자 결정 anchor
 * (본체 리뷰 docs/review/inheritance-filing-form-2026-12: N-10~N-14 · N-61 · N-62 · N-71)
 *
 * - Q-7: 서명란 「년 월 일」은 빈칸, 신고 구분은 정기신고·기한후신고만, ⑩ 거주구분은 받은 값.
 * - Q-4: 신고인 ①②⑤ = 상속세 납부의무가 있고 받은 몫이 있는 첫 사람. 없으면 빈칸 + 서식 밖 주석.
 * - Q-6: 상속인별 배부표가 없는 구성도 별지9호를 낸다. ㉚은 엔진이 실제로 공제한 증여세액.
 * - Q-8: ㊷ = 연부연납 카드의 허가 총세액(신고기한 납부분 제외), ㊺ = ㊶ − ㊷ − ㊸ − ㊹.
 * - N-14: 수기 작성 안내 = 실제로 비는 칸.
 * - Q-18: 분납 카드에 ㊱ 면제분 납부세액 줄(분납 기준은 그대로).
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, within } from "@testing-library/react";
import { renderHook } from "@testing-library/react";
import { isValidElement, type ReactElement, type ReactNode } from "react";

vi.mock("next/dynamic", () => ({ default: () => () => null }));

import { calcInheritanceTax } from "@/lib/tax-engine/inheritance-tax";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { FilingForm9PdfPage } from "@/lib/pdf/InheritanceFilingForm9PdfDocument";
import { InheritanceSelectedBesshiPages } from "@/lib/pdf/inheritance-besshi-pages";
import { InheritanceTaxResultView } from "@/components/calc/results/InheritanceTaxResultView";
import { useInheritanceResultDerived } from "@/components/calc/results/useInheritanceResultDerived";
import type {
  EstateItem,
  Heir,
  InheritanceTaxInput,
  PriorGift,
  ShareholderInfo,
} from "@/lib/tax-engine/types/inheritance-gift.types";

afterEach(cleanup);

const DEATH = "2026-03-10";
const RRN = "800101-1000000";

const SON: Heir = { id: "son", relation: "child", name: "장남", residentNumber: RRN, isHeir: true } as Heir;
const SPOUSE: Heir = { id: "sp", relation: "spouse", name: "처", residentNumber: RRN, isHeir: true } as Heir;
const WAIVED: Heir = { id: "wv", relation: "child", name: "포기자녀", residentNumber: RRN, isHeir: false } as Heir;
const LEGATEE: Heir = { id: "lg", relation: "legatee", name: "수유자갑", residentNumber: RRN, isHeir: false } as Heir;
const NONPROFIT: Heir = { id: "np", relation: "corporate", name: "장학재단", isForProfit: false, isHeir: false } as Heir;
const CORP: Heir = { id: "cp", relation: "corporate", name: "주식회사", isForProfit: true, isHeir: false } as Heir;

const land = (value: number, to?: string): EstateItem =>
  ({
    id: `land-${to ?? "all"}`,
    category: "real_estate_land",
    name: "토지",
    marketValue: value,
    ...(to ? { heirAllocations: [{ heirId: to, amount: value }] } : {}),
  }) as EstateItem;

const gift = (over: Partial<PriorGift> = {}): PriorGift =>
  ({
    giftDate: "2023-01-05",
    giftAmount: 300_000_000,
    giftTaxPaid: 50_000_000,
    giftTaxBase: 300_000_000,
    isHeir: false,
    ...over,
  }) as PriorGift;

function input(heirs: Heir[], estateItems: EstateItem[], over: Partial<InheritanceTaxInput> = {}): InheritanceTaxInput {
  return {
    decedentType: "resident",
    deathDate: DEATH,
    estateItems,
    funeralExpense: 0,
    funeralIncludesBongan: false,
    debts: 0,
    preGiftsWithin10Years: [],
    heirs,
    deductionInput: { heirs, deathDate: DEATH },
    creditInput: { priorGifts: [], isFiledOnTime: true },
    ...over,
  } as InheritanceTaxInput;
}
const withGifts = (heirs: Heir[], estateItems: EstateItem[], gifts: PriorGift[]) =>
  input(heirs, estateItems, { preGiftsWithin10Years: gifts, creditInput: { priorGifts: gifts, isFiledOnTime: true } });

function form9(i: InheritanceTaxInput) {
  const r = calcInheritanceTax(i);
  return { r, d: buildFilingForm9Data(r, i.heirs!, i.deathDate) };
}

function collectText(node: ReactNode, acc: string[] = []): string[] {
  if (node == null || typeof node === "boolean") return acc;
  if (typeof node === "string" || typeof node === "number") {
    acc.push(String(node));
    return acc;
  }
  if (Array.isArray(node)) {
    node.forEach((n) => collectText(n, acc));
    return acc;
  }
  if (isValidElement(node)) {
    const el = node as ReactElement<{ children?: ReactNode }>;
    if (typeof el.type === "function") return collectText((el.type as (p: unknown) => ReactNode)(el.props), acc);
    collectText(el.props.children, acc);
  }
  return acc;
}
const pdfText = (i: InheritanceTaxInput) => collectText(<FilingForm9PdfPage data={form9(i).d} />).join("|");

type ViewProps = Partial<Parameters<typeof InheritanceTaxResultView>[0]>;
function renderView(i: InheritanceTaxInput, props: ViewProps = {}) {
  const result = calcInheritanceTax(i);
  render(
    <InheritanceTaxResultView
      result={result}
      onReset={() => {}}
      onBack={() => {}}
      heirs={i.heirs}
      estateItems={i.estateItems}
      priorGifts={i.preGiftsWithin10Years}
      deathDate={i.deathDate}
      {...props}
    />,
  );
  return result;
}
const amountOf = (testId: string) => screen.getByTestId(testId).querySelector("td:last-child")?.textContent ?? "";
const sheet = () => screen.getByTestId("ff9-cover-section").textContent ?? "";
const notes = () => screen.getByTestId("ff9-filing-annotations").textContent ?? "";

// ────────────────────────────────────────────────────────────────
describe("N-12 — 서명란 「년 월 일」은 빈칸 (신고기한을 찍지 않는다)", () => {
  const i = input([SON], [land(3_000_000_000)]);

  it("화면", () => {
    renderView(i);
    expect(sheet()).not.toContain("2026-09-30");
    expect(sheet()).toMatch(/년\s+월\s+일\s+신고인 \(서명 또는 인\)/);
  });

  it("PDF", () => {
    const t = pdfText(i);
    expect(t).toMatch(/년\s+월\s+일\s+신고인 \(서명 또는 인\)/);
    // ㊺ 신고기한은 서식 밖 「계산 상세 주석」에만 남는다
    expect(t).not.toMatch(/2026-09-30\s+\|?\s*신고인/);
  });
});

describe("N-61 — 신고 구분은 정기신고·기한후신고만 표시", () => {
  const base = [SON];
  const estate = [land(3_000_000_000)];
  const cases: [string, Partial<InheritanceTaxInput>, string | null][] = [
    ["정기신고", {}, "기한 내 신고"],
    [
      "기한후신고",
      {
        creditInput: { priorGifts: [], isFiledOnTime: false },
        filingPenalty: { filingStatus: "late", statutoryDeadline: "2026-09-30", actualFilingDate: "2026-11-20" },
      },
      "기한 후 신고",
    ],
    ["무신고", { creditInput: { priorGifts: [], isFiledOnTime: false }, filingPenalty: { filingStatus: "none" } }, null],
    [
      "과소신고(수정신고 여부를 받지 않는다)",
      { filingPenalty: { filingStatus: "on_time", isUnderReported: true, originalFiledTax: 100_000_000 } },
      null,
    ],
    [
      "정기신고 + 납부지연만",
      {
        filingPenalty: {
          filingStatus: "on_time",
          unpaidTax: 1_000_000,
          paymentDeadline: "2026-09-30",
          actualPaymentDate: "2026-11-20",
        },
      },
      "기한 내 신고",
    ],
  ];

  it.each(cases)("%s", (_name, over, checked) => {
    const i = input(base, estate, over);
    renderView(i);
    for (const kind of ["기한 내 신고", "수정신고", "기한 후 신고"]) {
      const mark = kind === checked ? `[V] ${kind}` : `[ ] ${kind}`;
      expect(sheet()).toContain(mark);
      expect(pdfText(i)).toContain(mark);
    }
  });
});

describe("N-62 — ⑩ 거주구분은 받은 값", () => {
  it.each([
    ["resident", "[V] 거주자 [ ] 비거주자"],
    ["non_resident", "[ ] 거주자 [V] 비거주자"],
  ] as const)("%s", (decedentType, expected) => {
    const i = input([SON], [land(3_000_000_000)], { decedentType });
    renderView(i, { decedentType });
    expect(screen.getByTestId("ff9-⑩").textContent).toBe(expected);
    expect(pdfText(i)).toContain(expected);
  });
});

// ────────────────────────────────────────────────────────────────
describe("N-10 — 신고인 = 납부의무가 있고 받은 몫이 있는 첫 사람", () => {
  const SIB: Heir = { id: "sib", relation: "sibling", name: "형", residentNumber: RRN, isHeir: true } as Heir;
  const SUB: Heir = {
    id: "gc",
    relation: "other",
    name: "대습손자",
    residentNumber: RRN,
    substituteGroupId: "g1",
    substituteForRelation: "child",
    substituteRole: "descendant",
  } as Heir;

  it("(가) 영리법인 + 수유자 → 수유자", () => {
    const { d } = form9(input([CORP, LEGATEE], [land(2_000_000_000, "cp"), land(3_000_000_000, "lg")]));
    expect(d.declarant?.name).toBe("수유자갑");
  });

  it("(가) 상속인이 아닌 형(사전증여) + 대습 손자 → 손자", () => {
    const { d } = form9(withGifts([SIB, SUB], [land(5_000_000_000, "gc")], [gift({ doneeId: "sib", giftAmount: 100_000_000 })]));
    expect(d.declarant?.name).toBe("대습손자");
  });

  it("(나) 받은 것이 없는 배우자 + 장남 → 장남", () => {
    const { d } = form9(input([SPOUSE, SON], [land(3_000_000_000, "son")]));
    expect(d.declarant).toMatchObject({ name: "장남", relationLabel: "자", residentNumber: RRN });
  });

  it("(다) 상속포기 자녀 + 수유자 → 수유자", () => {
    const { r, d } = form9(input([WAIVED, LEGATEE], [land(2_400_000_000, "lg")]));
    // 세액공제 리뷰 N-20(2026-12-27) — 재산을 배분받은 수유자가 있으면 배부표를 만든다
    expect(r.heirAllocationResult).toBeDefined();
    expect(d.declarant?.name).toBe("수유자갑");
  });

  it("(다) 배부표가 없으면(재산 미배분) 수증자를 고른 증여로 신고인을 정하고, 없으면 비운다", () => {
    const { r, d } = form9(input([LEGATEE], [land(2_400_000_000)]));
    expect(r.heirAllocationResult).toBeUndefined();
    expect(d.declarant).toBeNull();
  });

  it("사전증여만 받은 상속인은 받은 몫이 있다", () => {
    const { d } = form9(withGifts([SPOUSE, SON], [land(3_000_000_000, "son")], [gift({ doneeId: "sp", isHeir: true })]));
    expect(d.declarant?.name).toBe("처");
  });

  it("해당자가 없으면(영리법인만) 빈칸 + 서식 밖 주석에 이유", () => {
    const i = input([CORP], [land(5_000_000_000, "cp")]);
    expect(form9(i).d.declarant).toBeNull();
    renderView(i);
    for (const n of ["①", "②"]) expect(screen.getByTestId(`ff9-${n}`).textContent).toBe("");
    expect(screen.getByTestId("ff9-⑤").textContent).toBe("피상속인의 (   )"); // 서식의 틀만 남는다(N-64)
    expect(notes()).toContain("①②⑤");
    expect(pdfText(i)).toContain("①②⑤");
  });

  it("해당자가 있으면 그 주석은 없다", () => {
    renderView(input([SON], [land(3_000_000_000)]));
    expect(notes()).not.toContain("①②⑤를 비웠");
  });
});

// ────────────────────────────────────────────────────────────────
describe("N-11 — 상속인이 없는 구성도 별지9호를 낸다", () => {
  // 넷째 값 = 상속인별 배부표가 있는가. 재산을 배분받은 수유자·비영리법인이 있으면 있다(세액공제 리뷰 N-20)
  const cases: [string, InheritanceTaxInput, number, boolean?][] = [
    ["수유자만 — 재산 미배분", input([LEGATEE], [land(2_400_000_000)]), 0, false],
    ["수유자만 — 재산 미배분 + 수증자 미선택 증여", withGifts([LEGATEE], [land(2_400_000_000)], [gift()]), 50_000_000, false],
    ["수유자만", input([LEGATEE], [land(2_400_000_000, "lg")]), 0],
    ["비영리법인만", input([NONPROFIT], [land(5_000_000_000, "np")]), 0],
    ["자녀 전원 포기 + 수유자", input([WAIVED, LEGATEE], [land(2_400_000_000, "lg")]), 0],
    ["수유자만 + 수증자 미선택 증여", withGifts([LEGATEE], [land(2_400_000_000, "lg")], [gift()]), 50_000_000],
    [
      "수유자만 + 증여세액공제가 산출세액보다 큰 구성",
      withGifts([LEGATEE], [land(100_000_000, "lg")], [gift({ giftAmount: 500_000_000, giftTaxBase: 450_000_000, giftTaxPaid: 80_000_000 })]),
      80_000_000,
    ],
  ];

  it.each(cases)("%s — 화면·인쇄 선택·통합 PDF · ㉕ − ㉘ = ㊲", (_name, i, giftCredit, hasTable = true) => {
    const { r, d } = form9(i);
    expect(r.heirAllocationResult !== undefined).toBe(hasTable);

    // ㉚ 원천 = 엔진이 공제한 증여세액. ㊲·㊶은 결정세액 그대로
    expect(d.values["㉚"]).toBe(giftCredit);
    const v = d.values;
    expect(v["㉕"] + v["㉖"] - v["㉗"] - v["㉘"] + v["㊱"]).toBe(v["㊲"]);
    expect(v["㊲"]).toBe(r.finalTax);
    expect(v["㊶"]).toBe(r.finalTax);

    renderView(i);
    expect(screen.getByTestId("ff9-cover-section")).toBeTruthy();

    const { result: hook } = renderHook(() =>
      useInheritanceResultDerived({ result: r, heirs: i.heirs, estateItems: i.estateItems, deathDate: i.deathDate } as never),
    );
    expect(hook.current.availablePrintIds.has("filing-form-9")).toBe(true);

    const pdf = collectText(
      <InheritanceSelectedBesshiPages
        resultData={r as unknown as Record<string, unknown>}
        inputData={{ heirs: i.heirs, estateItems: i.estateItems, deathDate: i.deathDate }}
        selectedSectionIds={["filing-form-9"]}
      />,
    ).join("|");
    expect(pdf).toContain("상속세과세표준신고 및 자진납부계산서");
  });
});

// ────────────────────────────────────────────────────────────────
describe("N-13 — ㊷ 연부연납 · ㊺ 신고납부", () => {
  // 자녀 단독 토지 30억 — ㊶ 812,860,000
  const i = input([SON], [land(3_000_000_000)]);
  const late = input([SON], [land(3_000_000_000)], {
    creditInput: { priorGifts: [], isFiledOnTime: false },
    filingPenalty: { filingStatus: "late", statutoryDeadline: "2026-09-30", actualFilingDate: "2026-11-20" },
  });
  const pik = { paymentInKindEnabled: true, paymentInKindRequestedAmount: "100,000,000" };

  const cells = () => ({
    "㊶": amountOf("ff9-㊶"),
    "㊷": amountOf("ff9-㊷"),
    "㊸": amountOf("ff9-㊸"),
    "㊹": amountOf("ff9-㊹"),
    "㊺": amountOf("ff9-㊺"),
  });
  const won = (s: string) => (s === "—" || s === "" ? 0 : Number(s.replace(/,/g, "")));
  const expectIdentity = () => {
    const c = cells();
    expect(won(c["㊺"])).toBe(won(c["㊶"]) - won(c["㊷"]) - won(c["㊸"]) - won(c["㊹"]));
  };

  it("신청 없음 → ㊺ = ㊶", () => {
    renderView(i);
    expect(cells()).toEqual({ "㊶": "812,860,000", "㊷": "—", "㊸": "—", "㊹": "—", "㊺": "812,860,000" });
  });

  it("분납만 → ㊺ = ㊶ − ㊹", () => {
    renderView(i, { splitPaymentEnabled: true });
    expect(cells()).toMatchObject({ "㊷": "—", "㊹": "406,430,000", "㊺": "406,430,000" });
  });

  it("연부연납만 → ㊷ = 연부연납 카드의 허가 총세액, ㊺ = 신고기한 납부분", () => {
    renderView(i, { installmentEnabled: true, installmentYears: "5" });
    expect(cells()).toMatchObject({ "㊷": "677,383,300", "㊹": "—", "㊺": "135,476,700" });
    const card = within(screen.getByTestId("installment-schedule-card"));
    expect(card.getByText("연부연납 허가 총세액").nextSibling?.textContent).toContain("677,383,300");
    // 연부연납을 신청한 신고서의 ㊹ 주석에 분납기한을 남기지 않는다(§70② 단서)
    expect(notes()).not.toContain("분납기한");
    expectIdentity();
  });

  it("물납만 → ㊺ = ㊶ − ㊸", () => {
    renderView(i, pik);
    expect(cells()).toMatchObject({ "㊷": "—", "㊸": "100,000,000", "㊺": "712,860,000" });
  });

  it("연부연납 + 물납 → ㊷은 물납 신청액을 뺀 대상의 허가 총세액", () => {
    renderView(i, { ...pik, installmentEnabled: true, installmentYears: "5" });
    const c = cells();
    expect(c["㊸"]).toBe("100,000,000");
    const card = within(screen.getByTestId("installment-schedule-card"));
    expect(card.getByText("연부연납 허가 총세액").nextSibling?.textContent).toContain(c["㊷"]);
    expect(won(c["㊷"])).toBeGreaterThan(0);
    expectIdentity();
  });

  it("신청 요건 미달(납부세액 2천만원 이하) → ㊷ 비움, ㊺ = ㊶", () => {
    renderView(input([SON], [land(520_000_000)]), { installmentEnabled: true });
    expect(cells()).toEqual({ "㊶": "1,455,000", "㊷": "—", "㊸": "—", "㊹": "—", "㊺": "1,455,000" });
  });

  it("기한후신고 + 연부연납 → ㊺ = 신고기한 납부분 + 가산세 (상증령 §67① 기한 후 신고 포함)", () => {
    renderView(late, { installmentEnabled: true, installmentYears: "5", lateFilingDate: "2026-11-20" });
    const c = cells();
    expect(won(c["㊷"])).toBeGreaterThan(0);
    const card = within(screen.getByTestId("installment-schedule-card"));
    expect(card.getByText("연부연납 허가 총세액").nextSibling?.textContent).toContain(c["㊷"]);
    expect(won(c["㊺"])).toBeGreaterThan(won(c["㊶"]) - won(c["㊷"]) - 1);
    expectIdentity();
  });

  it("통합 PDF 입력도 같은 ㊷·㊺", () => {
    const r = calcInheritanceTax(i);
    const t = collectText(
      <InheritanceSelectedBesshiPages
        resultData={r as unknown as Record<string, unknown>}
        inputData={{ heirs: i.heirs, deathDate: DEATH, installmentFilingAmount: 677_383_300 }}
        selectedSectionIds={["filing-form-9"]}
      />,
    ).join("|");
    expect(t).toContain("677,383,300");
    expect(t).toContain("135,476,700");
  });
});

// ────────────────────────────────────────────────────────────────
describe("N-14 — 수기 작성 안내는 실제로 비는 칸", () => {
  it("받는 칸(⑩·㊷)은 「받지 않는 칸」에서 빠지고, 늘 비는 ㉖·㊳과 ⑫ 「사망」 고정을 알린다", () => {
    renderView(input([SON], [land(3_000_000_000)]));
    const t = notes();
    expect(t).not.toContain("⑩ 표시");
    expect(t).not.toContain("㊷ 연부연납·납부");
    expect(t).toContain("사후관리위반신고");
    expect(t).toContain("㉖ 이자상당액");
    expect(t).toContain("㊳ 가업상속 납부유예 세액");
    expect(t).toContain("⑫ 상속원인은 묻지 않고 「사망」으로 표시");
    expect(t).toContain("신고 구분");
    expect(t).toContain("서명란의 날짜");
  });

  it("상속인 이름은 선택 입력 — 자동으로 고른 신고인의 ① 성명이 비면 안내에 ①이 있다", () => {
    const unnamed = { ...SON, name: undefined } as unknown as Heir;
    const i = input([unnamed], [land(3_000_000_000)]);
    renderView(i);
    expect(screen.getByTestId("ff9-①").textContent).toBe("");
    expect(screen.getByTestId("ff9-⑤").textContent).toBe("피상속인의 (자)");
    expect(notes()).toContain("비어 있는 칸(①②⑧⑨⑪");
    expect(pdfText(i)).toContain("비어 있는 칸(①②⑧⑨⑪");
  });
});

// ────────────────────────────────────────────────────────────────
describe("N-71 — 분납 카드에 ㊱ 면제분 납부세액 줄", () => {
  const SH: ShareholderInfo[] = [
    { id: "son", relation: "heir", heirRef: "son", name: "장남", shareRatio: 0.4 } as ShareholderInfo,
  ];
  const corp = { ...CORP, shareholders: SH } as Heir;
  const i = input([SON, corp], [land(1_000_000_000, "son"), land(1_000_000_000, "cp")]);

  it.each([
    ["분납 신청", true],
    ["분납 안내만", false],
  ])("%s — ㊱ 금액을 따로 적고 분납 기준은 결정세액 그대로", (_n, splitPaymentEnabled) => {
    const r = renderView(i, { splitPaymentEnabled });
    const exempted = form9(i).d.values["㊱"];
    expect(exempted).toBeGreaterThan(0);
    const card = screen.getByTestId("split-payment-card");
    const line = within(card).getByTestId("split-payment-exempted-payable");
    expect(line.textContent).toContain("㊱");
    expect(line.textContent).toContain("신고기한");
    expect(line.textContent).toContain(exempted.toLocaleString("ko-KR"));
    if (splitPaymentEnabled) {
      expect(within(card).getByTestId("split-payment-first").textContent).toContain(
        (r.finalTax - Math.floor(r.finalTax / 2)).toLocaleString("ko-KR"),
      );
    }
  });

  it("㊱이 없으면 줄도 없다", () => {
    renderView(input([SON], [land(3_000_000_000)]));
    expect(screen.queryByTestId("split-payment-exempted-payable")).toBeNull();
  });
});
