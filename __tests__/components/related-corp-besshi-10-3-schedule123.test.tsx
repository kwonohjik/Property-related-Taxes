/**
 * @vitest-environment jsdom
 *
 * §45의3 별지 제10호의3서식 **부표1·2·3 화면(PR-3 화면 층)** — 국세청 「2026년 일감몰아주기 증여세 신고안내」 제4장 작성사례 [1]·[2] 대조.
 * 책자 기재례: 사례 1 부표1·2·3 833~943행 · 사례 2 부표1·2·3 1193~1292행. 계획서 gift-related-corp-45-3-besshi10-3.plan.md §D-1·D-2 · Q-9·Q-10.
 * testid: 부표1 `rc-form-s1-…`(`row{i}` ㉠ 주주 · `ind{i}` ㉡ · `donee{i}` 다) · 부표2 `rc-form-s2-{장}-blk{k}-…` · 부표3 `rc-form-s3-{장}-…`.
 *
 * 비율 표기(책자 근거): ⑨·부표2·3은 소수 둘째 자리(30.00% · 7.00% · 1.35%), ㉡ ⑯·다 ⑳㉑㉒는 정수면 정수(8% · 37% · 1.35%), ㉚ 66.67%, ㉓ 「여」「부」.
 * Q-10: ⑲⑳㉑ 해당 칸 전부 ○ — 책자(⑲만 ○)와 다르다.
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { RcBesshiDeemedSection, RcBesshiGiftSection } from "@/components/calc/results/RelatedCorpBesshiSection";
import { calcGiftTax } from "@/lib/tax-engine/gift-tax";
import { rcFormCarry } from "@/lib/calc/gift-deemed-rc-form";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import { bookCase1, bookCase2Write } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";
import { build, byung, corpRow, gap, partnersBC } from "../tax-engine/gift-deemed/_fixtures/related-corp-multilayer-builders";

afterEach(cleanup);

// 빈 칸은 줄 높이용 nbsp를 그린다 — 값 비교에서는 빈 문자열로 본다
const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/ /g, "") ?? null;
const exists = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`) !== null;
const s1 = (c: HTMLElement, k: string) => text(c, `rc-form-s1-${k}`);
const s2 = (c: HTMLElement, sheet: number, blk: number, k: string) => text(c, `rc-form-s2-${sheet}-blk${blk}-${k}`);
const s3 = (c: HTMLElement, sheet: number, k: string) => text(c, `rc-form-s3-${sheet}-${k}`);
const s3b = (c: HTMLElement, sheet: number, blk: number, k: string) => text(c, `rc-form-s3-${sheet}-blk${blk}-${k}`);

const res1 = () => calcRelatedCorpGift(bookCase1()) as DeemedGiftResult;
const res2 = () => calcRelatedCorpGift(bookCase2Write()) as DeemedGiftResult;
const view = (result: DeemedGiftResult, idx = 0) => render(<RcBesshiDeemedSection result={result} selectedDoneeIndex={idx} />).container;
const B = 1_000_000_000;
const won = (n: number) => n.toLocaleString("ko-KR");

describe("PD 부표1 — 사례 1 김일감(중소 ㈜서울): 책자 833~865행", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res1());
  });

  it("가: ④ 사업연도는 종료일만(개시일 입력 없음 — 되메우지 않는다) · ⑤ 중소 · ①②③ 입력 없음", () => {
    expect(s1(c, "④")).toBe("~ 2025.12.31.");
    expect(s1(c, "⑤")).toBe("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[○]");
    expect([s1(c, "①"), s1(c, "②"), s1(c, "③")]).toEqual(["", "", ""]);
  });

  it("나 ㉠: 직접 주주 전원 · ⑨ 둘째 자리 · ⑩ ㈜강남만 ○ · 계 ⑨는 만들지 않는다 · ⑦⑧ 입력 없음", () => {
    const rows = [0, 1, 2, 3, 4].map((i) => [s1(c, `row${i}-⑥`), s1(c, `row${i}-⑨`), s1(c, `row${i}-⑩`)]);
    expect(rows).toEqual([
      ["김일감", "30.00%", ""],
      ["정배우", "10.00%", ""],
      ["박기타", "15.00%", ""],
      ["강남", "35.00%", "○"],
      ["동작", "10.00%", ""],
    ]);
    expect(s1(c, "sum-⑨")).toBe("");
    expect([s1(c, "row0-⑦"), s1(c, "row0-⑧")]).toEqual(["", ""]);
    // 서식 고정 7행까지 빈 행
    expect(c.querySelectorAll("[data-s1-holder-row]").length).toBe(7);
  });

  it("㉡: ⑪ 강남 · ⑫ 35.00% · ⑯ 김일감 8%(7+1)·정배우 14% — ⑮는 비운다(부표2 합계)", () => {
    expect([s1(c, "⑪"), s1(c, "⑫")]).toEqual(["강남", "35.00%"]);
    expect([0, 1].map((i) => [s1(c, `ind${i}-⑬`), s1(c, `ind${i}-⑮`), s1(c, `ind${i}-⑯`)])).toEqual([
      ["김일감", "", "8%"],
      ["정배우", "", "14%"],
    ]);
    expect(exists(c, "rc-form-s1-ind-note")).toBe(true);
  });

  it("㉢ 지배주주 김일감 + 영 §34의3①2호 단서 미적용 안내(표시값)", () => {
    expect(s1(c, "㉢")).toBe("김일감");
    expect(s1(c, "proviso-note")).toContain("단서");
    expect(exists(c, "rc-form-s1-controller-tie-note")).toBe(false);
  });

  it("다: 김일감 지배주주 30/7/37 여 · 정배우 10/14/24 여 (㉑ 7% ≠ ㉡ ⑯ 8% — 모드 차이)", () => {
    const g = (i: number) => ["⑰", "⑲", "⑳", "㉑", "㉒", "㉓"].map((k) => s1(c, `donee${i}-${k}`));
    expect(g(0)).toEqual(["김일감", "지배주주", "30%", "7%", "37%", "여"]);
    expect(g(1)).toEqual(["정배우", "", "10%", "14%", "24%", "여"]);
    expect(s1(c, "donee-note")).toContain("10%");
    expect(c.querySelectorAll("[data-s1-donee-row]").length).toBe(6);
  });

  it("라: ㉔ 강동 · ㉗ 15,000,000,000 · ㉘ 0 · ㉙ 5,000,000,000 · ㉚ 66.67% · ㉛ 여 — ㉕㉖ 입력 없음", () => {
    expect(["㉔", "㉕", "㉖", "㉗", "㉘", "㉙", "㉚", "㉛"].map((k) => s1(c, k))).toEqual(["강동", "", "", won(15 * B), "0", won(5 * B), "66.67%", "여"]);
  });

  it("입력 없음 안내 — 개시일·관계·번호·유형·최대주주등 포함 여부", () => {
    const n = s1(c, "missing-note")!;
    for (const w of ["개시일", "관계", "주민등록번호", "유형", "최대주주등 포함 여부"]) expect(n).toContain(w);
  });
});

describe("PD 부표1 — 사례 2 김납세(일반 ㈜광주): 책자 1193~1225행", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res2());
  });

  it("⑤ 일반 규모는 일반/상호 선택 입력이 PR-4라 표시 없음 · ㉡ 비움(최대주주 개인) · ㉢ 김납세 · 단서 안내 없음", () => {
    expect(s1(c, "⑤")).toBe("1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[ ]");
    expect([s1(c, "⑪"), s1(c, "⑫"), s1(c, "ind0-⑬"), s1(c, "ind0-⑯")]).toEqual(["", "", "", ""]);
    expect(s1(c, "ind-note")).toContain("법인이 아니어서");
    expect(s1(c, "㉢")).toBe("김납세");
    expect(exists(c, "rc-form-s1-proviso-note")).toBe(false);
  });

  it("다: 김납세 지배주주 35/18/53 여 · 김자녀 직접 공란 · 1.35/1.35 부 (PD-3)", () => {
    const g = (i: number) => ["⑰", "⑲", "⑳", "㉑", "㉒", "㉓"].map((k) => s1(c, `donee${i}-${k}`));
    expect(g(0)).toEqual(["김납세", "지배주주", "35%", "18%", "53%", "여"]);
    expect(g(1)).toEqual(["김자녀", "", "", "1.35%", "1.35%", "부"]);
    expect(s1(c, "donee-note")).toContain("3%");
  });

  it("라: ㉔ 순천 외 3 · ㉗ 380,000,000,000 · ㉘ 0 · ㉙ 54,000,000,000 · ㉚ 59.71% · ㉛ 여", () => {
    expect(["㉔", "㉗", "㉘", "㉙", "㉚", "㉛"].map((k) => s1(c, k))).toEqual(["순천 외 3", won(380 * B), "0", won(54 * B), "59.71%", "여"]);
  });

  it("부표2: 작성 대상이 아니므로(최대주주가 개인) 그리지 않는다 — 모델 needed를 따른다", () => {
    expect(exists(c, "rc-form-s2-0")).toBe(false);
    expect(exists(c, "rc-form-s2-note")).toBe(false);
  });
});

describe("PD 부표2 — 사례 1: 강남 시트 7%·14% / 동작 시트 1% (책자 869~890행)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res1());
  });
  it("두 장 · 제목 [1] 강남 [2] 동작 · ⑫ 35.00%/10.00% · 행 ⑬⑮⑯ · ⑭ 입력 없음", () => {
    expect([text(c, "rc-form-s2-0-title"), text(c, "rc-form-s2-1-title")]).toEqual(["[1] 강남", "[2] 동작"]);
    expect([s2(c, 0, 0, "⑪"), s2(c, 0, 0, "⑫")]).toEqual(["강남", "35.00%"]);
    expect([0, 1].map((i) => ["⑬", "⑭", "⑮", "⑯"].map((k) => s2(c, 0, 0, `row${i}-${k}`)))).toEqual([
      ["김일감", "", "20.00%", "7.00%"],
      ["정배우", "", "40.00%", "14.00%"],
    ]);
    expect([s2(c, 1, 0, "⑪"), s2(c, 1, 0, "⑫"), s2(c, 1, 0, "row0-⑬"), s2(c, 1, 0, "row0-⑮"), s2(c, 1, 0, "row0-⑯")]).toEqual(["동작", "10.00%", "김일감", "10.00%", "1.00%"]);
    expect(exists(c, "rc-form-s2-2")).toBe(false);
  });
  it("ⓐ 블록 서식 고정 8행까지 빈 행 · 2차·3차 해당 없음이라 ⓑⓒ 블록 없음", () => {
    expect(c.querySelectorAll('[data-testid="rc-form-s2-0-blk0-box"] tr[data-s2-row]').length).toBe(8);
    expect(exists(c, "rc-form-s2-0-blk1-box")).toBe(false);
  });
});

describe("PD 부표3 — 사례 1: 강남 ⑲○㉒○ ㉕ 7%·14% / 동작 × (책자 892~943행)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res1());
  });
  it("강남 장: ② 35.00% · ⑥ 7.00%·14.00% · ⑲ ○ · ⑳ ○(Q-10 — 책자는 ⑲만) · ㉑ × · ㉒ ○ · ㉕ 김일감(지배주주) 7.00% · 정배우 14.00%", () => {
    expect([s3b(c, 0, 0, "①"), s3b(c, 0, 0, "②")]).toEqual(["강남", "35.00%"]);
    expect([0, 1].map((i) => [s3b(c, 0, 0, `row${i}-③`), s3b(c, 0, 0, `row${i}-⑤`), s3b(c, 0, 0, `row${i}-⑥`)])).toEqual([
      ["김일감", "20.00%", "7.00%"],
      ["정배우", "40.00%", "14.00%"],
    ]);
    expect(["⑲", "⑳", "㉑", "㉒"].map((k) => s3(c, 0, `${k}-1`))).toEqual(["○", "○", "×", "○"]);
    expect([0, 1].map((i) => ["㉓", "㉔", "㉕"].map((k) => s3(c, 0, `sum${i}-${k}`)))).toEqual([
      ["김일감", "지배주주", "7.00%"],
      ["정배우", "", "14.00%"],
    ]);
    expect(s3(c, 0, "no-upper")).toContain("해당사항 없음");
  });
  it("동작 장: ① 행은 적되 ⑲·㉒만 ×(⑳㉑은 책자 기재례대로 공란) · ㉓~㉕ 공란 + 안내", () => {
    expect([s3b(c, 1, 0, "①"), s3b(c, 1, 0, "②"), s3b(c, 1, 0, "row0-③"), s3b(c, 1, 0, "row0-⑥")]).toEqual(["동작", "10.00%", "김일감", "1.00%"]);
    expect(["⑲", "⑳", "㉑", "㉒"].map((k) => s3(c, 1, `${k}-1`))).toEqual(["×", "", "", "×"]);
    expect(["㉓", "㉔", "㉕"].map((k) => s3(c, 1, `sum0-${k}`))).toEqual(["", "", ""]);
    expect(exists(c, "rc-form-s3-1-not-counted-note")).toBe(true);
    expect(c.querySelectorAll('[data-testid="rc-form-s3-1"] tr[data-s3-sum-row]').length).toBe(6);
  });
  it("Q-10 책자 차이 각주(장마다)", () => {
    expect(s3(c, 0, "q10-note")).toContain("가장 낮은 호");
    expect(s3(c, 1, "q10-note")).toContain("모두 ○");
  });
});

describe("PD 부표3 — 사례 2: 군산 장(1·2차) ㉕ 12%·1.35% / 남원 장 6% (책자 1239~1292행)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res2());
  });
  it("군산 ① 군산 ② 30.00% · 김납세 40/12 · 목포 15/4.50 / ⑦ 목포 ⑧ 15.00% · ⑨ 김자녀 ⑪ 30.00% ⑫ 1.35%", () => {
    expect(text(c, "rc-form-s3-0-title")).toBe("[1] 군산");
    expect([s3b(c, 0, 0, "①"), s3b(c, 0, 0, "②")]).toEqual(["군산", "30.00%"]);
    expect([0, 1].map((i) => [s3b(c, 0, 0, `row${i}-③`), s3b(c, 0, 0, `row${i}-⑤`), s3b(c, 0, 0, `row${i}-⑥`)])).toEqual([
      ["김납세", "40.00%", "12.00%"],
      ["목포", "15.00%", "4.50%"],
    ]);
    expect([s3b(c, 0, 1, "⑦"), s3b(c, 0, 1, "⑧"), s3b(c, 0, 1, "row0-⑨"), s3b(c, 0, 1, "row0-⑪"), s3b(c, 0, 1, "row0-⑫")]).toEqual(["목포", "15.00%", "김자녀", "30.00%", "1.35%"]);
  });
  it("⑲~㉒: 군산(1차) ○○○○ · 목포(2차) ⑲ ○ ⑳㉑ × ㉒ ○ (Q-10 — 책자는 군산도 ⑲만 ○) · 3차 열 공란", () => {
    expect(["⑲", "⑳", "㉑", "㉒"].map((k) => s3(c, 0, `${k}-1`))).toEqual(["○", "○", "○", "○"]);
    expect(["⑲", "⑳", "㉑", "㉒"].map((k) => s3(c, 0, `${k}-2`))).toEqual(["○", "×", "×", "○"]);
    expect(["⑲", "㉒"].map((k) => s3(c, 0, `${k}-3`))).toEqual(["", ""]);
  });
  it("㉕ 김납세 지배주주 12.00% · 김자녀 1.35%(㉔ 관계 라벨 입력 없음 — 공란)", () => {
    expect([0, 1].map((i) => ["㉓", "㉔", "㉕"].map((k) => s3(c, 0, `sum${i}-${k}`)))).toEqual([
      ["김납세", "지배주주", "12.00%"],
      ["김자녀", "", "1.35%"],
    ]);
  });
  it("남원 장: ② 20.00% · 김납세 30.00%→6.00% · ⑲ ○ ㉒ ○ · ㉕ 6.00% · 2차 없음", () => {
    expect([s3b(c, 1, 0, "①"), s3b(c, 1, 0, "②"), s3b(c, 1, 0, "row0-③"), s3b(c, 1, 0, "row0-⑥")]).toEqual(["남원", "20.00%", "김납세", "6.00%"]);
    expect(["⑲", "⑳", "㉑", "㉒"].map((k) => s3(c, 1, `${k}-1`))).toEqual(["○", "×", "×", "○"]);
    expect([s3(c, 1, "sum0-㉓"), s3(c, 1, "sum0-㉕")]).toEqual(["김납세", "6.00%"]);
    expect(s3(c, 1, "no-upper")).toContain("해당사항 없음");
  });
});

describe("마운트 순서 — 본표 → 부표1 → 부표2 → 부표3 → 부표4[n] → 부표5[n]", () => {
  const order = (c: HTMLElement, ids: string[]) =>
    ids.map((id) => [id, c.querySelector(`[data-testid="${id}"]`)] as const).map(([id, el]) => [id, el !== null && el !== undefined, el] as const);
  it("사례 1: 같은 DOM 순서(앞 요소가 뒤 요소보다 먼저)", () => {
    const c = view(res1());
    const ids = ["rc-form-main-⑰", "rc-form-s1", "rc-form-s2-0", "rc-form-s2-1", "rc-form-s3-0", "rc-form-s3-1", "rc-form-s4-0", "rc-form-s5-0"];
    const els = order(c, ids).map(([id, ok, el]) => {
      expect(ok, id).toBe(true);
      return el as Element;
    });
    for (let i = 0; i + 1 < els.length; i++) {
      expect(els[i].compareDocumentPosition(els[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING, ids[i]).toBeTruthy();
    }
  });
  it("사례 2(부표2 없음): 본표 → 부표1 → 부표3 → 부표4[0..2] → 부표5[0..2]", () => {
    const c = view(res2());
    const ids = ["rc-form-main-⑰", "rc-form-s1", "rc-form-s3-0", "rc-form-s3-1", "rc-form-s4-0", "rc-form-s4-2", "rc-form-s5-0", "rc-form-s5-2"];
    const els = ids.map((id) => c.querySelector(`[data-testid="${id}"]`) as Element);
    els.forEach((e, i) => expect(e, ids[i]).not.toBeNull());
    for (let i = 0; i + 1 < els.length; i++) {
      expect(els[i].compareDocumentPosition(els[i + 1]) & Node.DOCUMENT_POSITION_FOLLOWING, ids[i]).toBeTruthy();
    }
  });
});

describe("옛 결과·재료 없음 — 해당 부표만 숨기고 throw 없음", () => {
  it("controller·ownership echo가 없는 옛 결과: 부표1·2·3 숨김 · 본표·부표4·5는 그대로", () => {
    const old = JSON.parse(JSON.stringify(res2())) as DeemedGiftResult;
    delete old.relatedCorpForm!.shared.controller;
    delete old.relatedCorpForm!.shared.ownership;
    const c = view(old);
    for (const id of ["rc-form-s1", "rc-form-s2-0", "rc-form-s3-0"]) expect(exists(c, id), id).toBe(false);
    expect(exists(c, "rc-form-main-⑰")).toBe(true);
    expect(exists(c, "rc-form-s4-0")).toBe(true);
    expect(exists(c, "rc-form-s5-0")).toBe(true);
  });

  it("JSON 왕복(이력 재표시)해도 같은 부표 값", () => {
    const back = JSON.parse(JSON.stringify(res2())) as DeemedGiftResult;
    const c = view(back);
    expect(s1(c, "㉢")).toBe("김납세");
    expect(s3(c, 0, "⑲-1")).toBe("○");
  });

  it("sec18Classification이 없는 옛 이관 슬림: ⑲~㉒를 ×로 그리지 않고 공란 + 안내", () => {
    const result = res1();
    const sel = result.recipientBreakdown![0];
    const { sec18Classification: _drop, ...slim } = rcFormCarry(result, sel).relatedCorpForm!;
    void _drop;
    const item: EstateItem = { id: "x", category: "other", name: "x", marketValue: sel.subtotal, isAggregationExcludedGift: true, aggregationExcludedClass: "deemed_profit", relatedCorpForm: slim };
    const { container: c } = render(<RcBesshiGiftSection item={item} result={calcGiftTax(giftInput([item]))} singleItem />);
    expect(s3(c, 0, "⑲-1")).toBe("");
    expect(s3(c, 0, "㉒-1")).toBe("");
    expect(exists(c, "rc-form-s3-0-sec18-missing")).toBe(true);
    expect(exists(c, "rc-form-s3-0-not-counted-note")).toBe(false);
    expect(s1(c, "㉢")).toBe("김일감"); // 부표1은 sec18과 무관
  });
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

describe("증여세 결과 화면 — 이관 슬림으로도 같은 부표1·2·3(사례 1·2)", () => {
  it("사례 1 이관: 부표1 라·다·부표2·부표3 값이 증여의제 화면과 같다", () => {
    const result = res1();
    const sel = result.recipientBreakdown![0];
    const item: EstateItem = { id: "x", category: "other", name: "x", marketValue: sel.subtotal, isAggregationExcludedGift: true, aggregationExcludedClass: "deemed_profit", ...rcFormCarry(result, sel) };
    const { container: c } = render(<RcBesshiGiftSection item={item} result={calcGiftTax(giftInput([item]))} singleItem />);
    expect([s1(c, "㉢"), s1(c, "donee0-㉒"), s1(c, "㉚")]).toEqual(["김일감", "37%", "66.67%"]);
    expect([s2(c, 0, 0, "row0-⑯"), s2(c, 1, 0, "row0-⑯")]).toEqual(["7.00%", "1.00%"]);
    expect([s3(c, 0, "⑲-1"), s3(c, 0, "㉒-1"), s3(c, 1, "㉒-1")]).toEqual(["○", "○", "×"]);
  });
});

describe("RB 분기 — 지배주주 동률 · 4차 이상(서식 칸 없음) · 마름모(차수당 법인 2곳)", () => {
  it("동률: ㉢ 판정 불가 + 엔진 문구 그대로 · 다 첫 줄 「지배주주」 라벨 없음 · ⑩ 동률 ○ 둘", () => {
    const res = calcRelatedCorpGift(build([gap(40), { id: "eul", name: "을", relation: "relative", d: 40 }, byung(20)], [], partnersBC())) as DeemedGiftResult;
    const c = view(res);
    expect(s1(c, "㉢")).toBe("판정 불가");
    expect(s1(c, "controller-tie-note")).toContain("동점");
    expect(s1(c, "donee0-⑲")).toBe("");
    expect([s1(c, "row0-⑩"), s1(c, "row1-⑩"), s1(c, "row2-⑩")]).toEqual(["○", "○", ""]);
    // 간접출자법인 없음 → 부표2·3 없음
    expect(exists(c, "rc-form-s2-0")).toBe(false);
    expect(exists(c, "rc-form-s3-0")).toBe(false);
  });

  const deep = () =>
    calcRelatedCorpGift(
      build(
        [gap(30), corpRow("A", 40), byung(30)],
        [
          { id: "A", stake: 40, corpOwners: [["B", 40]] },
          { id: "B", name: "B", stake: 0, corpOwners: [["C", 50]] },
          { id: "C", name: "C", stake: 0, corpOwners: [["D", 50]] },
          { id: "D", name: "D", stake: 0, owners: [["gap", 60]] },
        ],
        partnersBC(),
      ),
    ) as DeemedGiftResult;

  it("4차(D): 부표2·3 모두 beyond 안내 · 4차 블록 이어 적기 · ⑲~㉒ 「4차 등」 열에 표시", () => {
    const c = view(deep());
    expect(exists(c, "rc-form-s2-0-beyond-note")).toBe(true);
    expect(exists(c, "rc-form-s3-0-beyond-note")).toBe(true);
    expect(s2(c, 0, 3, "heading")).toContain("4차법인");
    expect(s3b(c, 0, 3, "heading")).toContain("4차 법인주주");
    // 4차(D)는 ⑲ 1호 해당(지배주주등이 30% 이상) — 4차 열에 ○
    expect([s3(c, 0, "⑲-4"), s3(c, 0, "㉒-4")]).toEqual(["○", "○"]);
    // 3차 열의 값은 3차(C)의 표시 — ⑲ ×(C는 3호), ㉑ ○
    expect([s3(c, 0, "⑲-3"), s3(c, 0, "㉑-3")]).toEqual(["×", "○"]);
    expect(s3(c, 0, "sum0-㉕")).toBe("2.40%");
  });

  it("마름모(차수당 법인 2곳 · D가 3차에 두 번): crowded 안내 · ⑲~㉒ 열에 「 / 」로 잇는다", () => {
    const res = calcRelatedCorpGift(
      build(
        [gap(30), corpRow("A", 30), byung(40)],
        [
          { id: "A", stake: 30, corpOwners: [["B", 50], ["C", 50]] },
          { id: "B", name: "B", stake: 0, corpOwners: [["D", 60]] },
          { id: "C", name: "C", stake: 0, corpOwners: [["D", 40]] },
          { id: "D", name: "D", stake: 0, owners: [["gap", 100]] },
        ],
        partnersBC(),
      ),
    ) as DeemedGiftResult;
    const c = view(res);
    expect(exists(c, "rc-form-s3-0-crowded-note")).toBe(true);
    expect(s3(c, 0, "⑲-3")).toBe("○ / ○");
    expect(s3(c, 0, "sum0-㉕")).toBe("15.00%");
    // 최대주주가 개인(병)이라 부표2 작성 대상이 아니다(작성방법 ※) — 부표3만 그린다
    expect(exists(c, "rc-form-s2-0")).toBe(false);
  });
});

describe("행 수 초과 — 서식 고정 행을 넘으면 자르지 않고 이어 그린다(안내)", () => {
  it("㉠ 주주 8명(원문 7행 초과): 8행 모두 + overflow 안내 · 7명이면 안내 없음", () => {
    const mk = (n: number) =>
      calcRelatedCorpGift(
        build(
          [gap(20), ...Array.from({ length: n - 2 }, (_, i) => ({ id: `x${i}`, name: `주${i}`, relation: "other" as const, d: 10 })), byung(100 - 20 - (n - 2) * 10)],
          [],
          partnersBC(),
        ),
      ) as DeemedGiftResult;
    const c8 = view(mk(8));
    expect(s1(c8, "row7-⑥")).toBeTruthy();
    expect(exists(c8, "rc-form-s1-overflow-holders")).toBe(true);
    cleanup();
    const c7 = view(mk(7));
    expect(c7.querySelectorAll("[data-s1-holder-row]").length).toBe(7);
    expect(exists(c7, "rc-form-s1-overflow-holders")).toBe(false);
  });
});
