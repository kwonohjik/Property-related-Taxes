/**
 * @vitest-environment jsdom
 *
 * §45의3 별지 제10호의3서식 **부표4 화면 + 부표5 시트 병합 + 본표 ⑥ 증여자(PR-2 화면 층)** — 국세청 「2026년 일감몰아주기 증여세 신고안내」 제4장 작성사례 [1]·[2] 대조.
 * 책자 기재례: 사례 1 부표4 735~1008행(한 장) · 사례 2 부표4 1293~1350행([1][2][3] 세 장). 계획서 gift-related-corp-45-3-besshi10-3.plan.md §D-1·D-2 · Q-4·Q-7·Q-8.
 * testid: 부표4 `rc-form-s4-{시트}-row{i}-{칸}` · `rc-form-s4-{시트}-10-{칸}`(소계) · `rc-form-s4-{시트}-11`~`-16` · 부표5 `rc-form-s5-{시트}-{칸}`.
 *
 * 비율 표기(책자 근거): 부표4 ⑬·⑯는 둘째 자리(66.67% · 58.33%), ⑮는 정수면 정수(사례 1 「60%」, 정배우 「75%」)·아니면 둘째 자리(사례 2 「79.33%」).
 * 원문 부표4 ① 표는 데이터 행 30개가 인쇄돼 있다(KoreanLaw MCP get_annexes 2026-12-13 — 두 번 계수).
 */
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { RcBesshiDeemedSection } from "@/components/calc/results/RelatedCorpBesshiSection";
import { RC_S4_FORM_ROWS } from "@/components/calc/results/RelatedCorpBesshiSchedule4";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import { bookCase1, bookCase2Write, ruling228 } from "../tax-engine/gift-deemed/_fixtures/related-corp-per-relation-cases";

afterEach(cleanup);

const text = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/ /g, "") ?? null;
const s4 = (c: HTMLElement, sheet: number, key: string) => text(c, `rc-form-s4-${sheet}-${key}`);
const row = (c: HTMLElement, sheet: number, i: number, cell: string) => s4(c, sheet, `row${i}-${cell}`);
const sub = (c: HTMLElement, sheet: number, cell: string) => s4(c, sheet, `10-${cell}`);
const s5 = (c: HTMLElement, sheet: number, cell: string) => text(c, `rc-form-s5-${sheet}-${cell}`);
const main = (c: HTMLElement, cell: string) => text(c, `rc-form-main-${cell}`);
const exists = (c: HTMLElement, id: string) => c.querySelector(`[data-testid="${id}"]`) !== null;

const res1 = () => calcRelatedCorpGift(bookCase1()) as DeemedGiftResult;
const res2 = () => calcRelatedCorpGift(bookCase2Write()) as DeemedGiftResult;
const view = (result: DeemedGiftResult, idx = 0) => render(<RcBesshiDeemedSection result={result} selectedDoneeIndex={idx} />).container;

const B = 1_000_000_000;
const won = (n: number) => n.toLocaleString("ko-KR");

describe("PD 부표4 — 사례 1 김일감: 직접 + ㈜강남 경유가 한 장 (책자 944~960행)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res1(), 0);
  });

  it("시트는 한 장 — 제목(시트 번호)은 시트가 둘 이상일 때만", () => {
    expect(exists(c, "rc-form-s4-0")).toBe(true);
    expect(exists(c, "rc-form-s4-1")).toBe(false);
    expect(exists(c, "rc-form-s4-0-title")).toBe(false);
  });

  it("행 ① ④ ⑥ ⑦ ⑧ ⑨ — 강남 3B·3B·공란·1호·0 / 강동 10B·공란·3B·3호·7B / 강서 2B·2B·공란·5호·0", () => {
    const got = [0, 1, 2].map((i) => ["①", "④", "⑥", "⑦", "⑧", "⑨"].map((k) => row(c, 0, i, k)));
    expect(got).toEqual([
      ["강남", won(3 * B), won(3 * B), "", "1호", "0"],
      ["강동", won(10 * B), "", won(3 * B), "3호", won(7 * B)],
      ["강서", won(2 * B), won(2 * B), "", "5호", "0"],
    ]);
  });

  it("② 사업자등록번호·③ 특수관계유형(입력은 PR-4)·⑤ (부칙)제외매출액은 항상 빈칸", () => {
    for (const i of [0, 1, 2]) for (const k of ["②", "③", "⑤"]) expect(row(c, 0, i, k)).toBe("");
  });

  it("⑩ 소계 — ④ 15B · ⑤ 공란 · ⑥ 5B · ⑦ 3B · ⑨ 7B", () => {
    expect([sub(c, 0, "④"), sub(c, 0, "⑤"), sub(c, 0, "⑥"), sub(c, 0, "⑦"), sub(c, 0, "⑨")]).toEqual([won(15 * B), "", won(5 * B), won(3 * B), won(7 * B)]);
  });

  it("⑪ ㈜강동 · ⑫ 20B · ⑬ 66.67% · ⑭ 빈칸 · ⑮ 60%(정수면 정수) · ⑯ 58.33%", () => {
    expect([s4(c, 0, "11"), s4(c, 0, "12"), s4(c, 0, "13"), s4(c, 0, "14"), s4(c, 0, "15"), s4(c, 0, "16")]).toEqual(["강동", won(20 * B), "66.67%", "", "60%", "58.33%"]);
    expect(exists(c, "rc-form-s4-0-11-note")).toBe(false); // 동액 아님
  });

  it("서식 고정 행 수(30) 안이라 초과 안내 없음", () => {
    expect(RC_S4_FORM_ROWS).toBe(30);
    expect(exists(c, "rc-form-s4-0-overflow")).toBe(false);
    // 데이터 3행 + 빈 행 27행 = 30행
    expect(c.querySelectorAll('[data-testid="rc-form-s4-0"] tbody tr[data-s4-row]').length).toBe(30);
  });
});

describe("PD 부표4 — 사례 1 정배우: ㈜강동 ⑦이 0이라 김일감과 별도 내용 (강동 ⑨ 10B · ⑮ 75% · ⑯ 66.67%)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res1(), 1);
  });
  it("강동 ⑦ 공란·⑧ 공란·⑨ 10,000,000,000 / 소계 ⑦ 공란·⑨ 10B / ⑮ 75% · ⑯ 66.67%", () => {
    const g = [0, 1, 2].map((i) => ({ n: row(c, 0, i, "①"), d: row(c, 0, i, "⑦"), r: row(c, 0, i, "⑧"), e: row(c, 0, i, "⑨") }));
    expect(g.find((x) => x.n === "강동")).toEqual({ n: "강동", d: "", r: "", e: won(10 * B) });
    expect([sub(c, 0, "⑦"), sub(c, 0, "⑨")]).toEqual(["", won(10 * B)]);
    expect([s4(c, 0, "15"), s4(c, 0, "16"), s4(c, 0, "11")]).toEqual(["75%", "66.67%", "강동"]);
  });
});

describe("PD 부표4 — 사례 2 김납세: [1][2][3] 세 장 (책자 1293~1350행)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res2(), 0);
  });

  it("시트 제목 — [1] 직접출자 관계 · [2] 군산을 통한 간접출자 관계 · [3] 남원을 통한 간접출자 관계", () => {
    expect(s4(c, 0, "title")).toContain("[1] 직접출자 관계");
    expect(s4(c, 1, "title")).toContain("[2]");
    expect(s4(c, 1, "title")).toContain("군산");
    expect(s4(c, 2, "title")).toContain("[3]");
    expect(s4(c, 2, "title")).toContain("남원");
    expect(exists(c, "rc-form-s4-3")).toBe(false);
  });

  const cells = (sheet: number) =>
    [0, 1, 2, 3].map((i) => ["①", "④", "⑥", "⑦", "⑧", "⑨"].map((k) => row(c, sheet, i, k)));
  const bn = (n: number) => (n === 0 ? "" : won(n * B));

  it("[1] 직접 — 군산 ⑦ 40B 3호 ⑨ 60B · 남원 ⑦ 21B · 전주 ⑦ 9B · 순천 ⑥ 54B 3호 ⑨ 126B", () => {
    expect(cells(0)).toEqual([
      ["군산", bn(100), "", bn(40), "3호", bn(60)],
      ["남원", bn(70), "", bn(21), "3호", bn(49)],
      ["전주", bn(30), "", bn(9), "3호", bn(21)],
      ["순천", bn(180), bn(54), "", "3호", bn(126)],
    ]);
    expect([sub(c, 0, "④"), sub(c, 0, "⑥"), sub(c, 0, "⑦"), sub(c, 0, "⑨")]).toEqual([bn(380), bn(54), bn(70), bn(256)]);
  });

  it("[2] 군산 경유 — 군산 ⑦ 100B · 1호 · ⑨ 0 / 소계 ⑦ 130B ⑨ 196B", () => {
    expect(cells(1)[0]).toEqual(["군산", bn(100), "", bn(100), "1호", "0"]);
    expect([sub(c, 1, "⑦"), sub(c, 1, "⑨")]).toEqual([bn(130), bn(196)]);
  });

  it("[3] 남원 경유 — 남원 ⑦ 70B · 1호 · ⑨ 0 / 소계 ⑦ 119B ⑨ 207B", () => {
    expect(cells(2)[1]).toEqual(["남원", bn(70), "", bn(70), "1호", "0"]);
    expect([sub(c, 2, "⑦"), sub(c, 2, "⑨")]).toEqual([bn(119), bn(207)]);
  });

  it("⑪ 순천(세 장 공통) · ⑫ 600B · ⑬ 59.71% · ⑮ 79.33/69.33/71.17% · ⑯ 53.78/47.12/48.48%", () => {
    for (const i of [0, 1, 2]) expect([s4(c, i, "11"), s4(c, i, "12"), s4(c, i, "13")]).toEqual(["순천", bn(600), "59.71%"]);
    expect([0, 1, 2].map((i) => s4(c, i, "15"))).toEqual(["79.33%", "69.33%", "71.17%"]);
    expect([0, 1, 2].map((i) => s4(c, i, "16"))).toEqual(["53.78%", "47.12%", "48.48%"]);
  });
});

describe("PD 본표 ⑥ 증여자(Q-7) — 「○○ 외 n」", () => {
  it("사례 2: ⑥ 「순천 외 3」 · 안내(동액·불일치 없음)", () => {
    const c = view(res2(), 0);
    expect(main(c, "⑥")).toBe("순천 외 3");
    expect(exists(c, "rc-form-main-note-donor-tied")).toBe(false);
    expect(exists(c, "rc-form-main-note-donor-sheets")).toBe(false);
    // ⑦ 사업자등록번호·⑧ 소재지는 입력이 PR-4라 빈칸
    expect([main(c, "⑦"), main(c, "⑧")]).toEqual(["", ""]);
  });

  it("사례 1: ⑥ 「강동」(⑨ > 0인 법인이 하나뿐이라 「외」 없음)", () => {
    expect(main(view(res1(), 0), "⑥")).toBe("강동");
  });

  it("동액 — ⑥에 둘 다 싣고 「신고인이 선택」 안내 · 부표4 ⑪도 둘 다 + 안내", () => {
    const input = bookCase1();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "강서" ? { ...p, salesAmount: 7 * B, exclusionTypes: [] } : p));
    const c = view(calcRelatedCorpGift(input) as DeemedGiftResult, 0);
    expect(main(c, "⑥")).toBe("강동 외 1 / 강서 외 1");
    expect(text(c, "rc-form-main-note-donor-tied")).toContain("신고인이 선택");
    expect(s4(c, 0, "11")).toBe("강동 / 강서");
    expect(s4(c, 0, "11-note")).toContain("신고인이 선택");
  });

  it("시트마다 대표증여자가 다르면 안내 — 본표 ⑥은 첫 시트 기준", () => {
    const r = structuredClone(res2());
    for (const x of r.recipientBreakdown![0].relations![1].salesRows!) {
      if (x.partnerName === "순천") x.adjusted = 0;
      if (x.partnerName === "남원") x.adjusted = 500 * B;
    }
    const c = view(r, 0);
    expect(main(c, "⑥")).toBe("순천 외 3");
    expect(text(c, "rc-form-main-note-donor-sheets")).toContain("첫 시트");
    expect(s4(c, 1, "11")).toBe("남원");
  });
});

describe("PD 부표5 병합 — 사례 1: 한 장, ㉑·㉓·㊳ 공란 (책자 963~1008행)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res1(), 0);
  });
  it("시트 한 장 · 제목 없음", () => {
    expect(exists(c, "rc-form-s5-0")).toBe(true);
    expect(exists(c, "rc-form-s5-1")).toBe(false);
    expect(exists(c, "rc-form-s5-0-title")).toBe(false);
  });
  it("다 ⑰ 30.00% ⑱ 7.00% ⑳ 27.00% ㉑ 공란 · 라 ㉒ 29,160,000 ㉓ 공란 · ㊲ 29,160,000 ㊳ 공란 ㊴ 29,160,000", () => {
    expect([s5(c, 0, "⑰"), s5(c, 0, "⑱"), s5(c, 0, "⑳"), s5(c, 0, "㉑")]).toEqual(["30.00%", "7.00%", "27.00%", ""]);
    expect([s5(c, 0, "㉒"), s5(c, 0, "㉓")]).toEqual(["29,160,000", ""]);
    expect([s5(c, 0, "㊲"), s5(c, 0, "㊳"), s5(c, 0, "㊴")]).toEqual(["29,160,000", "", "29,160,000"]);
  });
  it("가·나는 한 번만 — ③ 2.5B · ⑥ 340M · ⑦ 1.8B · ⑧ 60.00% · ⑨ 1.296B · ⑭ 58.33% · ⑮ 8.33%", () => {
    expect([s5(c, 0, "③"), s5(c, 0, "⑥"), s5(c, 0, "⑦"), s5(c, 0, "⑧"), s5(c, 0, "⑨"), s5(c, 0, "⑭"), s5(c, 0, "⑮")]).toEqual([
      "2,500,000,000", "340,000,000", "1,800,000,000", "60.00%", "1,296,000,000", "58.33%", "8.33%",
    ]);
  });
  it("0을 만들어 적지 않는다 — 간접 행 ㉑·㉓·㊳ 어디에도 «0.00%»·«0»이 없다", () => {
    const box = c.querySelector('[data-testid="rc-form-s5-0"]')!.textContent!;
    expect(box).not.toMatch(/(?<![0-9.])0\.00%/);
  });
});

describe("PD 부표5 병합 — 정배우: 간접 ⑱ 14.00%·㉑ 4.00%·㉓ 10,800,000 · ㊳ 10,800,000 · ㊴ 37,800,000", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res1(), 1);
  });
  it("한 장에 직접(⑰ 10.00% ⑳ 10.00% ㉒ 27,000,000) + 간접(⑱ 14.00% ㉑ 4.00% ㉓ 10,800,000)", () => {
    expect([s5(c, 0, "⑰"), s5(c, 0, "⑱"), s5(c, 0, "⑳"), s5(c, 0, "㉑")]).toEqual(["10.00%", "14.00%", "10.00%", "4.00%"]);
    expect([s5(c, 0, "㉒"), s5(c, 0, "㉓")]).toEqual(["27,000,000", "10,800,000"]);
    expect([s5(c, 0, "㊲"), s5(c, 0, "㊳"), s5(c, 0, "㊴")]).toEqual(["27,000,000", "10,800,000", "37,800,000"]);
  });
});

describe("PD 부표5 시트 단위 — 사례 2 세 장 (㊴는 마지막 시트에만)", () => {
  let c!: HTMLElement;
  beforeEach(() => {
    c = view(res2(), 0);
  });
  it("㊴ 3,652,485,176은 시트 [3]에만", () => {
    expect([0, 1, 2].map((i) => s5(c, i, "㊴"))).toEqual(["", "", "3,652,485,176"]);
  });
  it("시트 제목은 s4와 같은 번호·문구", () => {
    expect(s5(c, 0, "title")).toContain("[1] 직접출자 관계");
    expect(s5(c, 1, "title")).toContain("군산");
    expect(s5(c, 2, "title")).toContain("남원");
  });
});

describe("⑧ 사유(Q-8) 화면 — ⑥·⑦ 호가 한 행에 공존하면 접두로 가른다(재산세제과-228)", () => {
  it("⑩3호 + ⑭3호 공존: ⑧ 「⑥3호·⑦3호」 · ⑥ 3B · ⑦ 2.8B · ⑨ 4.2B", () => {
    const c = view(calcRelatedCorpGift(ruling228()) as DeemedGiftResult, 0);
    const names = [0, 1, 2, 3].map((i) => row(c, 0, i, "①"));
    const i = names.indexOf("특관");
    expect(i).toBeGreaterThanOrEqual(0);
    expect([row(c, 0, i, "⑥"), row(c, 0, i, "⑦"), row(c, 0, i, "⑧"), row(c, 0, i, "⑨")]).toEqual([won(3 * B), won(2_800_000_000), "⑥3호·⑦3호", won(4_200_000_000)]);
  });
});

describe("합성 — 간접출자관계 둘 이상이 한 시트에 병합되면 ⑱·㉑을 각각 구분(작성방법 12)", () => {
  it("사례 1 직접 + 강남 경유에 간접 행 하나를 복제 병합 → 두 번째 간접 행은 ⑱-1·㉑-1", () => {
    const r = structuredClone(res1());
    const rels = r.recipientBreakdown![0].relations!;
    const extra = structuredClone(rels[1]);
    extra.viaCorpNames = ["동작"];
    rels.push(extra);
    const c = view(r, 0);
    expect(exists(c, "rc-form-s5-0")).toBe(true);
    expect(exists(c, "rc-form-s5-1")).toBe(false); // 서명이 같아 한 시트
    expect(s5(c, 0, "⑱")).toBe("7.00%");
    expect(s5(c, 0, "⑱-1")).toBe("7.00%");
  });
});

describe("합성 — ⑬ 1/1000 미만 제외 관계는 시트에 싣지 않고 안내만", () => {
  it("사례 2 [3]을 sec13Excluded로 → 시트 두 장 · 안내 1건", () => {
    const r = structuredClone(res2());
    r.recipientBreakdown![0].relations![2].sec13Excluded = true;
    const c = view(r, 0);
    expect(exists(c, "rc-form-s4-1")).toBe(true);
    expect(exists(c, "rc-form-s4-2")).toBe(false);
    expect(exists(c, "rc-form-s5-2")).toBe(false);
    expect(text(c, "rc-form-s5-note")).toContain("1건");
  });
});

describe("합성 — 서식 고정 행 수 초과는 자르지 않고 이어 그린다", () => {
  it("매출처 행 33개 → 33행 전부 · 초과 안내", () => {
    const r = structuredClone(res1());
    for (const rel of r.recipientBreakdown![0].relations!) {
      const base = rel.salesRows![0];
      for (let i = 0; i < 31; i++) rel.salesRows!.push({ ...base, key: `x${i}`, partnerName: `추가${i}` });
    }
    const c = view(r, 0);
    expect(c.querySelectorAll('[data-testid="rc-form-s4-0"] tbody tr[data-s4-row]').length).toBe(34);
    expect(row(c, 0, 33, "①")).toBe("추가30");
    expect(text(c, "rc-form-s4-0-overflow")).toContain("30행");
  });
});

describe("옛 이력 — salesRows 없는 결과: 부표4 숨김 + 안내, 부표5·본표는 그대로, throw 없음", () => {
  it("사례 2 옛 결과", () => {
    const r = structuredClone(res2());
    for (const rec of r.recipientBreakdown!) for (const rel of rec.relations!) delete rel.salesRows;
    const c = view(r, 0);
    expect(exists(c, "rc-form-s4-0")).toBe(false);
    expect(exists(c, "rc-form-s4-note-old")).toBe(true);
    expect(main(c, "⑥")).toBe(""); // 증여자 표기 재료 없음
    expect(main(c, "㉒-total")).toBe("3,652,485,176");
    expect(s5(c, 2, "㊴")).toBe("3,652,485,176");
  });
});
