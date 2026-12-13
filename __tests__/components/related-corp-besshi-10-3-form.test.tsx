/**
 * @vitest-environment jsdom
 *
 * §45의3 별지 제10호의3서식 **본표·부표5** 화면 재현 — 국세청 「2026년 일감몰아주기 증여세 신고안내」 제4장 작성사례 [1]·[2] 대조.
 * 계획: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md §D-1·D-2 · UI 상세 ui-plan §4·§5 · 확정 Q-2~Q-6.
 * testid는 **현행 서식 칸 번호**(상증칙 별지 제10호의3서식 〈2025.3.21.〉)로 동결 — 책자 본표 번호(⑫~㉘)와 다르다(계획서 F-2).
 *
 * 비율 표기(책자 근거): 본표 ⑲는 항상 둘째 자리(8.33% · 48.78% · 42.80%), 본표 ⑳는 정수면 정수(27% · 35% · 18%),
 * 부표5 비율 칸은 전부 둘째 자리(60.00% · 35.00% · 12.00%).
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { RcBesshiDeemedSection, RcBesshiGiftSection } from "@/components/calc/results/RelatedCorpBesshiSection";
import { DeemedGiftResultView } from "@/components/calc/results/DeemedGiftResultView";
import { hasRcBesshiForm, pickRcRecipient, rcFormCarry } from "@/lib/calc/gift-deemed-rc-form";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { bookCase1, bookCase2Write } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

afterEach(cleanup);

// 빈 칸은 줄 높이용 nbsp를 그린다 — 값 비교에서는 빈 문자열로 본다
const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\u00a0/g, "") ?? null;
const main = (c: HTMLElement, cell: string) => text(c, `rc-form-main-${cell}`);
const s5 = (c: HTMLElement, sheet: number, cell: string) => text(c, `rc-form-s5-${sheet}-${cell}`);

const res1 = () => calcRelatedCorpGift(bookCase1()) as DeemedGiftResult;
const res2 = () => calcRelatedCorpGift(bookCase2Write()) as DeemedGiftResult;

describe("PD 본표 — 사례 2 (김납세·일반·㈜광주, 출자관계 3건)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = render(<RcBesshiDeemedSection result={res2()} selectedDoneeIndex={0} />).container;
  });

  it("직접 행: ⑱ 16,850,400,000 · ⑲ 48.78% · ⑳ 35% · ㉑ 283,444,137 · ㉒ 2,593,513,863", () => {
    expect(main(c, "⑱-direct")).toBe("16,850,400,000");
    expect(main(c, "⑲-direct")).toBe("48.78%");
    expect(main(c, "⑳-direct")).toBe("35%");
    expect(main(c, "㉑-direct")).toBe("283,444,137");
    expect(main(c, "㉒-direct")).toBe("2,593,513,863");
  });

  it("간접 행(군산·남원 단순평균): ⑱ 14,921,100,000 · ⑲ 42.80% · ⑳ 18%(합계) · ㉑ 79,598,887 · ㉒ 1,058,971,313", () => {
    expect(main(c, "⑱-indirect")).toBe("14,921,100,000");
    expect(main(c, "⑲-indirect")).toBe("42.80%");
    expect(main(c, "⑳-indirect")).toBe("18%");
    expect(main(c, "㉑-indirect")).toBe("79,598,887");
    expect(main(c, "㉒-indirect")).toBe("1,058,971,313");
  });

  it("계 3,652,485,176 · ⑰ 2025.12.31. · ⑪ 일반 규모는 자동으로 채우지 않는다(상호/일반 입력은 PR-4) + 안내", () => {
    expect(main(c, "㉒-total")).toBe("3,652,485,176");
    expect(main(c, "⑰")).toBe("2025.12.31.");
    expect(main(c, "⑪")).toBe("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[ ]");
    expect(text(c, "rc-form-main-notes")).toContain("일반 규모");
  });

  it("간접 행 각주(Q-3) — 출자관계별 단순평균, ⑱×⑲×⑳은 ㉒와 다를 수 있음", () => {
    expect(text(c, "rc-form-main-note-indirect")).toContain("출자관계별 단순평균");
    expect(text(c, "rc-form-main-note-indirect")).toContain("⑱×⑲×⑳은 ㉒와 다를 수 있음");
  });

  it("수증자 성명 ②·증여자 ⑥(부표4 대표증여자 — PR-2)만 결과에서 채우고, ⑦⑧·⑨·⑫~⑯ 등 입력 없는 칸은 빈칸(칸 번호·라벨은 그린다)", () => {
    expect(main(c, "②")).toBe("김납세");
    expect(main(c, "⑥")).toBe("순천 외 3"); // PR-1에서는 빈칸 — PR-2가 Q-7(「○○ 외 n」)로 채운다. 값 단언은 related-corp-besshi-10-3-schedule4.test.tsx
    for (const k of ["③", "④", "⑤", "⑦", "⑧", "⑨", "⑩", "⑫", "⑬", "⑭", "⑮", "⑯"]) expect(main(c, k)).toBe("");
  });

  it("세액 칸 ㉓~㉝는 증여의제 화면에서 빈칸 + 증여세 결과 화면 안내", () => {
    for (const k of ["㉓", "㉔", "㉕", "㉖", "㉗", "㉘", "㉙", "㉚", "㉛", "㉜", "㉝"]) expect(main(c, k)).toBe("");
    expect(text(c, "rc-form-main-notes")).toContain("증여세 결과 화면");
  });
});

describe("PD 부표5 — 사례 2 출자관계 3시트 [1] 직접 · [2] 군산 경유 · [3] 남원 경유", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = render(<RcBesshiDeemedSection result={res2()} selectedDoneeIndex={0} />).container;
  });

  it("가 — ③ 25,600,000,000 · ⑥ 4,360,000,000 · ⑦ 24,000,000,000 · ⑧ 79.33/69.33/71.17% · ⑨ 세후영업이익", () => {
    for (const i of [0, 1, 2]) {
      expect(s5(c, i, "③")).toBe("25,600,000,000");
      expect(s5(c, i, "⑥")).toBe("4,360,000,000");
      expect(s5(c, i, "⑦")).toBe("24,000,000,000");
    }
    expect([0, 1, 2].map((i) => s5(c, i, "⑧"))).toEqual(["79.33%", "69.33%", "71.17%"]);
    expect([0, 1, 2].map((i) => s5(c, i, "⑨"))).toEqual(["16,850,400,000", "14,726,400,000", "15,115,800,000"]);
  });

  it("나 — ⑩ 600,000,000,000 · ⑪ 380,000,000,000 · ⑫ 0 · ⑬ 124/184/173천억 · ⑭ 53.78/47.12/48.48% · ⑮ 48.78/42.12/43.48%", () => {
    for (const i of [0, 1, 2]) {
      expect(s5(c, i, "⑩")).toBe("600,000,000,000");
      expect(s5(c, i, "⑪")).toBe("380,000,000,000");
      expect(s5(c, i, "⑫")).toBe("0");
    }
    expect([0, 1, 2].map((i) => s5(c, i, "⑬"))).toEqual(["124,000,000,000", "184,000,000,000", "173,000,000,000"]);
    expect([0, 1, 2].map((i) => s5(c, i, "⑭"))).toEqual(["53.78%", "47.12%", "48.48%"]);
    expect([0, 1, 2].map((i) => s5(c, i, "⑮"))).toEqual(["48.78%", "42.12%", "43.48%"]);
  });

  it("다 — 직접 시트 ⑰ 35.00%·⑳ 35.00% / 간접 시트 ⑱ 12.00%·㉑ 12.00% / ⑱ 6.00%·㉑ 6.00% (반대편은 빈칸)", () => {
    expect(s5(c, 0, "⑯")).toBe("김납세");
    expect([s5(c, 0, "⑰"), s5(c, 0, "⑱"), s5(c, 0, "⑳"), s5(c, 0, "㉑")]).toEqual(["35.00%", "", "35.00%", ""]);
    expect([s5(c, 1, "⑰"), s5(c, 1, "⑱"), s5(c, 1, "⑳"), s5(c, 1, "㉑")]).toEqual(["", "12.00%", "", "12.00%"]);
    expect([s5(c, 2, "⑰"), s5(c, 2, "⑱"), s5(c, 2, "⑳"), s5(c, 2, "㉑")]).toEqual(["", "6.00%", "", "6.00%"]);
  });

  it("라 — ㉒ 2,876,958,000(직접) · ㉓ 744,249,600 / 394,320,600(간접)", () => {
    expect([s5(c, 0, "㉒"), s5(c, 0, "㉓")]).toEqual(["2,876,958,000", ""]);
    expect([s5(c, 1, "㉒"), s5(c, 1, "㉓")]).toEqual(["", "744,249,600"]);
    expect([s5(c, 2, "㉒"), s5(c, 2, "㉓")]).toEqual(["", "394,320,600"]);
  });

  it("마 — 직접 시트 ㉕ 500,000,000·㉖ 14,500,000,000·㉗ 35.00%·㉘ 283,444,137 / 군산 시트 ㉚ 400,000,000·㉛ 5,000,000,000·㉜ 14,500,000,000·㉝ 30.00%·㉞ 40.00%·㉟ 79,598,887", () => {
    expect([s5(c, 0, "㉕"), s5(c, 0, "㉖"), s5(c, 0, "㉗"), s5(c, 0, "㉘")]).toEqual(["500,000,000", "14,500,000,000", "35.00%", "283,444,137"]);
    expect([s5(c, 1, "㉚"), s5(c, 1, "㉛"), s5(c, 1, "㉜"), s5(c, 1, "㉝"), s5(c, 1, "㉞"), s5(c, 1, "㉟")]).toEqual([
      "400,000,000",
      "5,000,000,000",
      "14,500,000,000",
      "30.00%",
      "40.00%",
      "79,598,887",
    ]);
    // 배당이 없는 시트는 마 칸이 빈칸
    expect([s5(c, 2, "㉕"), s5(c, 2, "㉚"), s5(c, 2, "㉟")]).toEqual(["", "", ""]);
  });

  it("㊱~㊴ — ㊲ 2,593,513,863(직접) · ㊳ 664,650,713 / 394,320,600(간접) · ㊴ 3,652,485,176은 마지막 장에만", () => {
    expect([s5(c, 0, "㊲"), s5(c, 0, "㊳"), s5(c, 0, "㊴")]).toEqual(["2,593,513,863", "", ""]);
    expect([s5(c, 1, "㊲"), s5(c, 1, "㊳"), s5(c, 1, "㊴")]).toEqual(["", "664,650,713", ""]);
    expect([s5(c, 2, "㊲"), s5(c, 2, "㊳"), s5(c, 2, "㊴")]).toEqual(["", "394,320,600", "3,652,485,176"]);
  });

  it("④ 산출세액·⑤ 공제·감면세액·① 영업손익·② 세무조정은 입력 칸이 없어 빈칸 + 안내", () => {
    for (const k of ["①", "②+", "②−", "④", "⑤"]) expect(s5(c, 0, k)).toBe("");
    expect(text(c, "rc-form-s5-note")).toContain("입력 칸이 없어");
  });

  it("출자관계가 여럿이면 시트 제목에 번호·경유 법인", () => {
    expect(text(c, "rc-form-s5-0-title")).toContain("[1] 직접출자 관계");
    expect(text(c, "rc-form-s5-1-title")).toContain("[2]");
    expect(text(c, "rc-form-s5-1-title")).toContain("군산");
  });
});

describe("PD 본표 — 사례 1 (㈜서울·중소, 김일감·정배우)", () => {
  it("김일감: 직접 ⑱ 1,296,000,000 · ⑲ 8.33% · ⑳ 27% · ㉑ 공란 · ㉒ 29,160,000 / 간접 행 공란 + 계 29,160,000", () => {
    const { container: c } = render(<RcBesshiDeemedSection result={res1()} selectedDoneeIndex={0} />);
    expect(main(c, "②")).toBe("김일감");
    expect(main(c, "⑱-direct")).toBe("1,296,000,000");
    expect(main(c, "⑲-direct")).toBe("8.33%");
    expect(main(c, "⑳-direct")).toBe("27%");
    expect(main(c, "㉑-direct")).toBe("");
    expect(main(c, "㉒-direct")).toBe("29,160,000");
    for (const k of ["⑱", "⑲", "⑳", "㉑", "㉒"]) expect(main(c, `${k}-indirect`)).toBe("");
    expect(text(c, "rc-form-main-note-indirect")).toBeNull();
    expect(main(c, "㉒-total")).toBe("29,160,000");
    expect(main(c, "⑪")).toBe("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[○]");
  });

  it("정배우(수증자 선택 2번째): 직접 ⑲ 16.67% ⑳ 10% ㉒ 27,000,000 / 간접 같은 ⑱⑲ · ⑳ 4% · ㉒ 10,800,000 / 계 37,800,000", () => {
    const { container: c } = render(<RcBesshiDeemedSection result={res1()} selectedDoneeIndex={1} />);
    expect(main(c, "②")).toBe("정배우");
    expect([main(c, "⑱-direct"), main(c, "⑲-direct"), main(c, "⑳-direct"), main(c, "㉒-direct")]).toEqual(["1,620,000,000", "16.67%", "10%", "27,000,000"]);
    expect([main(c, "⑱-indirect"), main(c, "⑲-indirect"), main(c, "⑳-indirect"), main(c, "㉒-indirect")]).toEqual(["1,620,000,000", "16.67%", "4%", "10,800,000"]);
    expect(main(c, "㉒-total")).toBe("37,800,000");
  });
});

describe("옛 이력·재료 없음 — 서식 카드 숨김, throw 없음", () => {
  it("relatedCorpForm 없는 옛 결과(증여의제 화면)는 null", () => {
    const { relatedCorpForm: _drop, ...old } = res2();
    void _drop;
    const { container: c } = render(<RcBesshiDeemedSection result={old as DeemedGiftResult} selectedDoneeIndex={0} />);
    expect(c.querySelector('[data-testid="rc-form-section"]')).toBeNull();
  });

  it("relatedCorpForm 없는 이관 항목(증여세 화면)은 hasRcBesshiForm false · 카드 null", () => {
    const item: EstateItem = { id: "x", category: "other", name: "x", marketValue: 1, isAggregationExcludedGift: true, aggregationExcludedClass: "deemed_profit" };
    expect(hasRcBesshiForm(item)).toBe(false);
    const { container: c } = render(<RcBesshiGiftSection item={item} result={calcGiftTax(giftInput([item]))} singleItem />);
    expect(c.querySelector('[data-testid="rc-form-gift-section"]')).toBeNull();
  });
});

// ── 증여세 결과 화면 — 이관 항목의 슬림 echo로 서식을 그리고, 항목이 이것 하나일 때만 ㉓~㉝를 채운다 ──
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

function carried(result: DeemedGiftResult, idx: number, marketValueOverride?: number): EstateItem {
  const selected = pickRcRecipient(result.recipientBreakdown, idx)!;
  return {
    id: `deemed-rc-${selected.recipientName}`,
    category: "other",
    name: `일감몰아주기 이익 — ${selected.recipientName}`,
    marketValue: marketValueOverride ?? selected.subtotal,
    isAggregationExcludedGift: true,
    aggregationExcludedClass: "deemed_profit",
    ...rcFormCarry(result, selected),
  };
}

describe("PD 증여세 결과 화면 — 세액 칸 ㉓~㉝", () => {
  it("사례 1 김일감: ㉓ 29,160,000 · ㉔ 29,160,000 · ㉕ 10% · ㉖ 2,916,000 · ㉗ 87,480 · ㉚ 2,828,520 · ㉝ 2,828,520(책자 일치)", () => {
    const item = carried(res1(), 0);
    const r = calcGiftTax(giftInput([item]));
    const { container: c } = render(<RcBesshiGiftSection item={item} result={r} singleItem />);
    expect(main(c, "⑱-direct")).toBe("1,296,000,000");
    expect([main(c, "㉓"), main(c, "㉔"), main(c, "㉕"), main(c, "㉖"), main(c, "㉗")]).toEqual(["29,160,000", "29,160,000", "10%", "2,916,000", "87,480"]);
    expect([main(c, "㉘"), main(c, "㉙"), main(c, "㉚"), main(c, "㉝")]).toEqual(["", "", "2,828,520", "2,828,520"]);
  });

  it("사례 2 김납세: ㉓ 3,652,485,176 · ㉕ 50% · ㉖ 1,366,242,588 · ㉗ 40,987,277 · ㉚ 1,325,255,311 (책자 …310은 책자 자신의 ㉖−㉗ 산술이 어긋난 1원 — 엔진 값)", () => {
    const item = carried(res2(), 0);
    const r = calcGiftTax(giftInput([item]));
    const { container: c } = render(<RcBesshiGiftSection item={item} result={r} singleItem />);
    expect([main(c, "㉓"), main(c, "㉔"), main(c, "㉕"), main(c, "㉖"), main(c, "㉗")]).toEqual(["3,652,485,176", "3,652,485,176", "50%", "1,366,242,588", "40,987,277"]);
    expect([main(c, "㉚"), main(c, "㉝")]).toEqual(["1,325,255,311", "1,325,255,311"]);
    expect(1_366_242_588 - 40_987_277).toBe(1_325_255_311); // 책자 자신의 ㉖−㉗
  });

  it("다른 증여가 섞이면(singleItem=false) 세액 칸은 빈칸 + 안내", () => {
    const item = carried(res1(), 0);
    const cash: EstateItem = { id: "c", category: "cash", name: "현금", marketValue: 100_000_000 };
    const r = calcGiftTax(giftInput([item, cash]));
    const { container: c } = render(<RcBesshiGiftSection item={item} result={r} singleItem={false} />);
    expect(main(c, "㉚")).toBe("");
    expect(main(c, "㉖")).toBe("");
    expect(text(c, "rc-form-main-notes")).toContain("다른 증여");
  });

  it("Q-6: 마법사에서 이관 금액을 바꿔 marketValue ≠ echo 소계이면 세액 칸 빈칸 + 안내(㉒ 증여재산가액은 echo 값 그대로)", () => {
    const item = carried(res1(), 0, 30_000_000);
    const r = calcGiftTax(giftInput([item]));
    const { container: c } = render(<RcBesshiGiftSection item={item} result={r} singleItem />);
    expect(main(c, "㉒-direct")).toBe("29,160,000");
    for (const k of ["㉓", "㉔", "㉕", "㉖", "㉗", "㉚", "㉝"]) expect(main(c, k)).toBe("");
    expect(text(c, "rc-form-main-notes")).toContain("금액을 바꿔");
  });
});

// ── 증여의제 결과 화면 마운트 — Q-2: 기존 수증자 선택(rc-donee-selector)을 따른다 ──
describe("DeemedGiftResultView 마운트 — 서식 카드의 수증자 = 기존 수증자 선택", () => {
  const view = (result: DeemedGiftResult, idx: number) =>
    render(<DeemedGiftResultView result={result} onToGiftTax={() => {}} selectedDoneeIndex={idx} onSelectDonee={() => {}} />).container;

  it("선택 0 → 김일감, 선택 1 → 정배우 (선택기와 서식이 같은 인덱스)", () => {
    const a = view(res1(), 0);
    expect(text(a, "rc-form-section")).not.toBeNull();
    expect(main(a, "②")).toBe("김일감");
    expect((a.querySelector('[data-testid="rc-donee-selector"]') as HTMLSelectElement).value).toBe("0");
    cleanup();
    const b = view(res1(), 1);
    expect(main(b, "②")).toBe("정배우");
    expect(main(b, "㉒-total")).toBe("37,800,000");
  });

  it("옛 이력(relatedCorpForm 없음)은 카드 없이 기존 결과만 — throw 없음", () => {
    const { relatedCorpForm: _drop, ...old } = res1();
    void _drop;
    const c = view(old as DeemedGiftResult, 0);
    expect(c.querySelector('[data-testid="rc-form-section"]')).toBeNull();
    expect(c.querySelector('[data-testid="rc-donee-selector"]')).not.toBeNull();
  });
});

describe("V-14 — 사업연도 종료일 미입력이면 ⑰은 빈칸 + 안내 (되메우지 않는다)", () => {
  it("echo의 fiscalYearEndDate를 지우면 ⑰ 빈칸·안내 문구, 나머지 값은 그대로", () => {
    const r = res2();
    const { fiscalYearEndDate: _drop, ...shared } = r.relatedCorpForm!.shared;
    void _drop;
    const noDate = { ...r, relatedCorpForm: { shared } } as DeemedGiftResult;
    const { container } = render(<RcBesshiDeemedSection result={noDate} selectedDoneeIndex={0} />);
    expect(main(container, "⑰")).toBe("");
    expect(text(container, "rc-form-main-notes")).toContain("⑰ 증여일은 수혜법인의 사업연도 종료일입니다");
    expect(main(container, "㉒-total")).toBe("3,652,485,176");
  });
});
