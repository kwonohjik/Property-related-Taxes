/**
 * §45의3 별지 제10호의3서식 **부표4·시트 묶음·대표증여자·⑧ 사유·부표5 병합** 파생(`deriveRcBesshi().sheets/donor`) anchor.
 * 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` 부록 A §D-1·D-2·D-3 · §2 Q-4(시트)·Q-7(대표증여자)·Q-8(⑧ 사유).
 * 기대값은 국세청 「2026년 일감몰아주기 증여세 신고안내」 제4장 작성사례 [1] 부표4(944~960행)·부표5(963~1008행) · [2] 부표4(1293~1350행).
 * 엔진 echo(`salesRows`) 자체는 related-corp-besshi-schedule4-engine.anchor.test.ts.
 *
 * 책자와 다른 표시 순서: 책자는 간접출자법인 행을 위로 올려 적지만(사례 2 [2] 군산 2행) 여기는 입력 순서다 — 칸 값은 같다.
 * 책자 ㈜ 표기는 법인명 입력에 포함된 것이 아니므로 비교는 입력한 표시명(「순천」)으로 한다.
 */
import { describe, it, expect } from "vitest";
import { deriveRcBesshi, rcBesshiSchedule5 } from "@/lib/calc/gift-deemed-rc-besshi";
import { RC_SEC10_CLAUSE_LABEL, rcSchedule4Reason, rcSecClauseLabel } from "@/lib/calc/gift-deemed-rc-besshi-schedule4";
import { rcSheetGroups } from "@/lib/calc/gift-deemed-rc-besshi-sheets";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import type { RcExclusionType, RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";
import { bookCase1, bookCase2Write, r, ruling228, simpleS1 } from "./_fixtures/related-corp-per-relation-cases";

const B = 1_000_000_000;

const calc = (input: RelatedCorpInput) => calcRelatedCorpGift(input);
const modelOf = (input: RelatedCorpInput, idx = 0) => deriveRcBesshi(calc(input), idx);

/** 결과를 깊은 복사해 `fn`으로 비튼다 — 시트 서명이 «어느 칸이 달라서» 갈라지는지 단독 검증용(엔진은 이 값들을 독립적으로 바꾸지 못한다) */
const tamper = (input: RelatedCorpInput, fn: (rels: NonNullable<ReturnType<typeof calc>["recipientBreakdown"]>[number]["relations"] & object) => void) => {
  const res = structuredClone(calc(input));
  fn(res.recipientBreakdown![0].relations!);
  return deriveRcBesshi(res, 0);
};

describe("시트 묶음(Q-4) — 사례 1: 직접 + ㈜강남 경유는 한 장", () => {
  const m = modelOf(bookCase1(), 0);

  it("김일감: 시트 1장 = 관계 [직접, 강남 경유] (부표4 행·⑮⑯이 같다)", () => {
    expect(m.sheets.map((s) => s.relationIndexes)).toEqual([[0, 1]]);
    expect(m.sheets[0].schedule5.relationIndexes).toEqual([0, 1]);
    expect(m.schedule5).toHaveLength(2); // 관계 단위 행(PR-1 호환)은 그대로 2행
  });

  it("정배우: 부표4가 김일감과 달라(강동 ⑦ 0·⑨ 10B · ⑮ 75% · ⑯ 66.67%) 수증자별로 따로 — 모델이 수증자 단위", () => {
    const j = modelOf(bookCase1(), 1);
    const s4 = j.sheets[0].schedule4!;
    expect(s4.rows.find((x) => x.partnerName === "강동")).toMatchObject({ additional14: 0, adjusted: 10 * B });
    expect(s4.subtotal).toEqual({ sales: 15 * B, excluded10: 5 * B, additional14: 0, adjusted: 10 * B });
    expect(s4.taxableSalesRatio.pct2).toBe("75.00");
    expect(s4.tradeRatioGain.pct2).toBe("66.67");
    expect(m.sheets[0].schedule4!.taxableSalesRatio.pct2).toBe("60.00"); // 김일감
  });
});

describe("시트 묶음(Q-4) — 사례 2: 세 장", () => {
  const m = modelOf(bookCase2Write());

  it("직접 · 군산 경유 · 남원 경유 = 시트 3장(⑦ 호·금액이 관계마다 다르다)", () => {
    expect(m.sheets.map((s) => s.relationIndexes)).toEqual([[0], [1], [2]]);
  });

  it("부표5 시트: ㊴는 마지막 시트에만 · 시트마다 head·direct/indirects", () => {
    const [a, b, c] = m.sheets.map((s) => s.schedule5);
    expect([a.subtotal, b.subtotal, c.subtotal]).toEqual([undefined, undefined, 3_652_485_176]);
    expect(a.direct?.relationIndex).toBe(0);
    expect(a.indirects).toEqual([]);
    expect(b.direct).toBeUndefined();
    expect(b.indirects.map((x) => x.viaCorpNames)).toEqual([["군산"]]);
    expect(c.indirects.map((x) => x.viaCorpNames)).toEqual([["남원"]]);
  });

  it("㉓·㊳ — 간접 시트: 군산 744,249,600 / 664,650,713 · 남원 394,320,600 / 394,320,600", () => {
    const [, b, c] = m.sheets.map((s) => s.schedule5);
    expect([b.gainIndirect, b.netIndirect]).toEqual([744_249_600, 664_650_713]);
    expect([c.gainIndirect, c.netIndirect]).toEqual([394_320_600, 394_320_600]);
  });
});

describe("부표5 병합 — 사례 1: ㉑「0.00%」·㉓·㊳「0」은 공란(책자 963~1008행)", () => {
  const m = modelOf(bookCase1());
  const s5 = m.sheets[0].schedule5;

  it("다 ⑰ 30 · ⑱ 7 · ⑳ 27 · ㉑ 공란 / 라 ㉒ 29,160,000 · ㉓ 공란 / ㊲ 29,160,000 · ㊳ 공란 · ㊴ 29,160,000", () => {
    expect(s5.direct).toMatchObject({ directRaw: { pct2: "30.00" }, overDirect: { pct2: "27.00" }, gainDirect: 29_160_000, netDirect: 29_160_000 });
    expect(s5.indirects).toHaveLength(1);
    expect(s5.indirects[0].indirectRaw?.pct2).toBe("7.00");
    expect(s5.indirects[0].overIndirect).toBeUndefined();
    expect(s5.gainIndirect).toBeUndefined();
    expect(s5.netIndirect).toBeUndefined();
    expect(s5.subtotal).toBe(29_160_000);
  });

  it("가·나 공통 칸은 head가 낸다 — ⑨ 1,296,000,000 · ⑧ 60.00 · ⑭ 58.33 · ⑮ 8.33 · ⑬ 8,000M", () => {
    expect(s5.head).toMatchObject({ profit: 1_296_000_000, taxableExcludedSales: 8_000_000_000 });
    expect(s5.head.taxableSalesRatio.pct2).toBe("60.00");
    expect(s5.head.tradeRatio.pct2).toBe("58.33");
    expect(s5.head.tradeOver.pct2).toBe("8.33");
  });
});

describe("부표4 — 사례 1 (김일감) 전 칸", () => {
  const s4 = modelOf(bookCase1()).sheets[0].schedule4!;

  it("행 ⑥⑦⑧⑨ — ㈜강남 3,000,000,000 · 1호 · 0 / ㈜강동 ⑦ 3,000,000,000 · 3호 · 7,000,000,000 / ㈜강서 2,000,000,000 · 5호 · 0", () => {
    expect(s4.rows.map((x) => ({ n: x.partnerName, d: x.sales, a: x.excluded10, b: x.additional14, c: x.reason?.text, e: x.adjusted }))).toEqual([
      { n: "강남", d: 3 * B, a: 3 * B, b: 0, c: "1호", e: 0 },
      { n: "강동", d: 10 * B, a: 0, b: 3 * B, c: "3호", e: 7 * B },
      { n: "강서", d: 2 * B, a: 2 * B, b: 0, c: "5호", e: 0 },
    ]);
  });

  it("⑩ 소계 15,000,000,000 · 5,000,000,000 · 3,000,000,000 · 7,000,000,000 / ⑪ ㈜강동 / ⑫ 20,000,000,000 / ⑬ 66.67 · ⑮ 60.00 · ⑯ 58.33", () => {
    expect(s4.subtotal).toEqual({ sales: 15 * B, excluded10: 5 * B, additional14: 3 * B, adjusted: 7 * B });
    expect(s4.representative).toEqual({ names: ["강동"], tied: false, adjusted: 7 * B });
    expect(s4.totalSales).toBe(20 * B);
    expect([s4.tradeRatioRequirement.pct2, s4.taxableSalesRatio.pct2, s4.tradeRatioGain.pct2]).toEqual(["66.67", "60.00", "58.33"]);
  });

  it("⑬는 엔진의 과세요건 거래비율(`tradeRatioNumer/Denom`)과 같은 값", () => {
    const res = calc(bookCase1());
    expect(res.tradeRatioNumer! * 15).toBe(res.tradeRatioDenom! * 10); // (15B−5B)/(20B−5B) = 10/15
  });
});

describe("부표4 — 사례 2 [1][2][3] 전 칸", () => {
  const sheets = modelOf(bookCase2Write()).sheets;
  const cells = (i: number) =>
    sheets[i].schedule4!.rows.map((x) => [x.partnerName, x.sales / B, x.excluded10 / B, x.additional14 / B, x.reason?.text ?? "", x.adjusted / B] as const);

  it("[1] 직접: 순천 180·54·—·3호·126 / 전주 30·—·9·3호·21 / 군산 100·—·40·3호·60 / 남원 70·—·21·3호·49", () => {
    expect(cells(0)).toEqual([
      ["군산", 100, 0, 40, "3호", 60],
      ["남원", 70, 0, 21, "3호", 49],
      ["전주", 30, 0, 9, "3호", 21],
      ["순천", 180, 54, 0, "3호", 126],
    ]);
    expect(sheets[0].schedule4!.subtotal).toEqual({ sales: 380 * B, excluded10: 54 * B, additional14: 70 * B, adjusted: 256 * B });
  });

  it("[2] 군산 경유: 군산 ⑦ 100 · 1호(1호와 3호 동시 해당 — 추가 과세제외매출액이 더 큰 1호) · ⑨ 0", () => {
    expect(cells(1)).toEqual([
      ["군산", 100, 0, 100, "1호", 0],
      ["남원", 70, 0, 21, "3호", 49],
      ["전주", 30, 0, 9, "3호", 21],
      ["순천", 180, 54, 0, "3호", 126],
    ]);
    expect(sheets[1].schedule4!.subtotal).toEqual({ sales: 380 * B, excluded10: 54 * B, additional14: 130 * B, adjusted: 196 * B });
  });

  it("[3] 남원 경유: 남원 ⑦ 70 · 1호 · ⑨ 0 / 군산 ⑦ 40 · 3호", () => {
    expect(cells(2)).toEqual([
      ["군산", 100, 0, 40, "3호", 60],
      ["남원", 70, 0, 70, "1호", 0],
      ["전주", 30, 0, 9, "3호", 21],
      ["순천", 180, 54, 0, "3호", 126],
    ]);
    expect(sheets[2].schedule4!.subtotal).toEqual({ sales: 380 * B, excluded10: 54 * B, additional14: 119 * B, adjusted: 207 * B });
  });

  it("⑫ 600,000M · ⑬ 59.71 · ⑮ 79.33·69.33·71.17 · ⑯ 53.78·47.12·48.48 (시트마다)", () => {
    expect(sheets.map((s) => s.schedule4!.totalSales)).toEqual([600 * B, 600 * B, 600 * B]);
    expect(sheets.map((s) => s.schedule4!.tradeRatioRequirement.pct2)).toEqual(["59.71", "59.71", "59.71"]);
    expect(sheets.map((s) => s.schedule4!.taxableSalesRatio.pct2)).toEqual(["79.33", "69.33", "71.17"]);
    expect(sheets.map((s) => s.schedule4!.tradeRatioGain.pct2)).toEqual(["53.78", "47.12", "48.48"]);
  });

  it("부표1 ㉗~㉚ 재료 — ⑥ 소계 54,000,000,000이 본표 공통 과세제외(`taxableExcludedSales`)와 같다", () => {
    const res = calc(bookCase2Write());
    expect(res.taxableExcludedSales).toBe(sheets[0].schedule4!.subtotal.excluded10);
  });
});

describe("대표증여자(Q-7) — ⑨ 최대 법인 · 「○○ 외 n」", () => {
  it("사례 2: 세 시트 모두 순천(⑨ 126B) · ⑨>0 합집합 = 순천·전주·군산·남원 4곳 → 「순천 외 3」 · 시트 간 일치", () => {
    const m = modelOf(bookCase2Write());
    expect(m.donor).toEqual({ representativeNames: ["순천"], tied: false, othersCount: 3, labels: ["순천 외 3"], sheetsDisagree: false });
    expect(m.sheets.map((s) => s.schedule4!.representative.names)).toEqual([["순천"], ["순천"], ["순천"]]);
  });

  it("사례 1: ⑨>0은 ㈜강동 하나뿐 → 「강동」(외 없음)", () => {
    expect(modelOf(bookCase1()).donor).toMatchObject({ representativeNames: ["강동"], othersCount: 0, labels: ["강동"] });
  });

  it("합집합은 «시트마다 ⑨>0»을 모은다 — 군산은 [1]에서만 ⑨ 60B, 남원은 [1][2]에서 ⑨>0 (어느 시트에서든 이익을 얻으면 증여자)", () => {
    const m = modelOf(bookCase2Write());
    const adjOf = (si: number, name: string) => m.sheets[si].schedule4!.rows.find((x) => x.partnerName === name)!.adjusted;
    expect([adjOf(1, "군산"), adjOf(2, "남원")]).toEqual([0, 0]);
    expect(m.donor!.othersCount).toBe(3);
  });

  it("동액이면 둘 다 싣고 tied — ㈜강동(10B−⑦3B=7B)과 ㈜강서(7B, ⑩·⑭ 없음)", () => {
    const input = bookCase1();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "강서" ? { ...p, salesAmount: 7 * B, exclusionTypes: [] } : p));
    const m = modelOf(input);
    expect(m.sheets[0].schedule4!.representative).toEqual({ names: ["강동", "강서"], tied: true, adjusted: 7 * B });
    expect(m.donor).toMatchObject({ representativeNames: ["강동", "강서"], tied: true, othersCount: 1, labels: ["강동 외 1", "강서 외 1"] });
  });

  it("기준 시트 = sheets[0] — 직접 관계가 있으면 직접 시트의 최대 법인이 본표 ⑥ (간접 시트가 달라도)", () => {
    const m = tamper(bookCase2Write(), (rels) => {
      for (const x of rels[0].salesRows!) {
        if (x.partnerName === "순천") x.adjusted = 0;
        if (x.partnerName === "전주") x.adjusted = 500 * B;
      }
    });
    expect(m.donor).toMatchObject({ representativeNames: ["전주"], sheetsDisagree: true });
  });

  it("직접보유가 없는 수증자(관계가 간접뿐) — 첫 간접 시트가 기준(직접 관계를 떼어 합성)", () => {
    const res = structuredClone(calc(bookCase2Write()));
    res.recipientBreakdown![0].relations!.shift();
    const m = deriveRcBesshi(res, 0);
    expect(m.sheets.map((s) => s.relationIndexes)).toEqual([[0], [1]]);
    expect(m.donor).toMatchObject({ representativeNames: ["순천"], othersCount: 3, sheetsDisagree: false });
  });

  it("시트 간 대표 불일치 — 간접 시트의 최대 법인이 다르면 sheetsDisagree(본표 ⑥은 기준 시트 값)", () => {
    const m = tamper(bookCase2Write(), (rels) => {
      for (const x of rels[1].salesRows!) {
        if (x.partnerName === "순천") x.adjusted = 0;
        if (x.partnerName === "남원") x.adjusted = 500 * B;
      }
    });
    expect(m.donor).toMatchObject({ representativeNames: ["순천"], sheetsDisagree: true });
    expect(m.sheets[1].schedule4!.representative.names).toEqual(["남원"]);
  });
});

describe("⑧ 사유(Q-8) — 호 표기: 책자 형식(호 번호만) · ⑥·⑦ 공존 시 접두 · 동액 호 전부", () => {
  it("RB-8 ⑩ 동액: 1호와 5호가 전액으로 동액 → 「1호/5호」", () => {
    const input = bookCase1();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "강서" ? { ...p, exclusionTypes: ["sec10_5", "sec10_1"] } : p));
    const row = modelOf(input).sheets[0].schedule4!.rows.find((x) => x.partnerName === "강서")!;
    expect(row.reason).toEqual({ clauses10: ["1호", "5호"], clauses14: [], text: "1호/5호" });
  });

  it("RB-9 ⑩3호 + ⑭3호 공존(재산세제과-228) → 「⑥3호·⑦3호」 · ⑥ 3,000M · ⑦ 2,800M · ⑨ 4,200M — 증여의제이익 523,500,000", () => {
    const res = calc(ruling228());
    expect(res.deemedGiftValue).toBe(523_500_000);
    const row = deriveRcBesshi(res, 0).sheets[0].schedule4!.rows.find((x) => x.partnerName === "특관")!;
    expect(row).toMatchObject({ excluded10: 3 * B, additional14: 2_800_000_000, adjusted: 4_200_000_000 });
    expect(row.reason?.text).toBe("⑥3호·⑦3호");
  });

  it("RB-10 ⑭ 동액: 1호 = 3호 → 간접 시트 「1호/3호」, 직접 시트 「3호」 — 금액이 같아도 호가 달라 시트가 갈린다", () => {
    const input = simpleS1();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "A" ? { ...p, rulingShareholderStakes: [{ shareholderId: "k", ratio: r(100) }] } : p));
    const m = modelOf(input);
    expect(m.sheets.map((s) => s.relationIndexes)).toEqual([[0], [1]]);
    const reasonOf = (si: number) => m.sheets[si].schedule4!.rows.find((x) => x.partnerName === "A")!.reason?.text;
    expect([reasonOf(0), reasonOf(1)]).toEqual(["3호", "1호/3호"]);
  });

  it("⑥ 호 없고 ⑦ 호 없으면 공란(reason 없음) — 비과세제외·⑭ 후보 아닌 일반 특수관계 매출처", () => {
    const input = bookCase1();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "강동" ? { ...p, rulingShareholderStakes: [] } : p));
    const row = modelOf(input).sheets[0].schedule4!.rows.find((x) => x.partnerName === "강동")!;
    expect(row.reason).toBeUndefined();
    expect(row).toMatchObject({ excluded10: 0, additional14: 0, adjusted: 10 * B });
  });

  it("호 표기 매핑 — `RcExclusionType` 10종 전부(5의2호·5의3호 포함) · enum 값은 grep으로 확인한 것", () => {
    expect(RC_SEC10_CLAUSE_LABEL).toEqual({
      sec10_1: "1호",
      sec10_2: "2호",
      sec10_3: "3호",
      sec10_4: "4호",
      sec10_5: "5호",
      sec10_5_2: "5의2호",
      sec10_5_3: "5의3호",
      sec10_6: "6호",
      sec10_7: "7호",
      sec10_8: "8호",
    } satisfies Record<RcExclusionType, string>);
    expect(rcSecClauseLabel("sec10_5_2")).toBe("5의2호");
  });

  it("사유 문자열 조합 — ⑥만 · ⑦만 · 둘 다 · 둘 다 + 동액", () => {
    const base = { excluded10Clauses: [] as RcExclusionType[], additional14Clauses: [] as (1 | 2 | 3 | 4)[] };
    expect(rcSchedule4Reason(base)).toBeUndefined();
    expect(rcSchedule4Reason({ ...base, excluded10Clauses: ["sec10_5_3"] })?.text).toBe("5의3호");
    expect(rcSchedule4Reason({ ...base, additional14Clauses: [4] })?.text).toBe("4호");
    expect(rcSchedule4Reason({ excluded10Clauses: ["sec10_3"], additional14Clauses: [1] })?.text).toBe("⑥3호·⑦1호");
    expect(rcSchedule4Reason({ excluded10Clauses: ["sec10_1", "sec10_5"], additional14Clauses: [1, 3] })?.text).toBe("⑥1호/5호·⑦1호/3호");
  });
});

describe("시트 서명 — 칸 하나만 달라도 갈라지고, 같으면 합쳐진다", () => {
  const rels = (fn: (r: NonNullable<ReturnType<typeof calc>["recipientBreakdown"]>[number]["relations"] & object) => void) => {
    const res = structuredClone(calc(bookCase1()));
    const list = res.recipientBreakdown![0].relations!;
    fn(list);
    return rcSheetGroups(list).groups.map((g) => g.relationIndexes);
  };

  it("기준선 — 사례 1 두 관계는 합쳐진다", () => {
    expect(rels(() => {})).toEqual([[0, 1]]);
  });

  it("⑮ 과세매출비율만 다르면 분리", () => {
    expect(rels((l) => (l[1].taxableSalesRatio = { numer: 1, denom: 2 }))).toEqual([[0], [1]]);
  });

  it("⑯ 거래비율(증여의제이익)만 다르면 분리", () => {
    expect(rels((l) => (l[1].tradeRatioForGain = { numer: 2, denom: 3 }))).toEqual([[0], [1]]);
  });

  it("⑮ 값이 같고 표현만 다르면(60/100 vs 12/20) 합쳐진다 — 약분 비교", () => {
    expect(rels((l) => (l[1].taxableSalesRatio = { numer: l[0].taxableSalesRatio.numer * 2, denom: l[0].taxableSalesRatio.denom * 2 }))).toEqual([[0, 1]]);
  });

  it("⑨만 다르면 분리", () => {
    expect(rels((l) => (l[1].salesRows![1].adjusted += 1))).toEqual([[0], [1]]);
  });

  it("⑥ 금액만 · ⑥ 호만 · ⑦ 금액만 · ⑦ 호만 다르면 각각 분리", () => {
    expect(rels((l) => (l[1].salesRows![0].excluded10 += 1))).toEqual([[0], [1]]);
    expect(rels((l) => (l[1].salesRows![0].excluded10Clauses = ["sec10_2"]))).toEqual([[0], [1]]);
    expect(rels((l) => (l[1].salesRows![1].additional14 += 1))).toEqual([[0], [1]]);
    expect(rels((l) => (l[1].salesRows![1].additional14Clauses = [1]))).toEqual([[0], [1]]);
  });

  it("행 수·순서가 다르면 분리 / ④만 다르면 분리", () => {
    expect(rels((l) => l[1].salesRows!.pop())).toEqual([[0], [1]]);
    expect(rels((l) => l[1].salesRows!.reverse())).toEqual([[0], [1]]);
    expect(rels((l) => (l[1].salesRows![0].salesAmount += 1))).toEqual([[0], [1]]);
  });

  it("⑬ 1/1000 미만 제외 관계는 어느 시트에도 넣지 않는다(부표5 관계 단위 행에는 남는다)", () => {
    const res = structuredClone(calc(bookCase2Write()));
    res.recipientBreakdown![0].relations![2].sec13Excluded = true;
    const m = deriveRcBesshi(res, 0);
    expect(m.sheets.map((s) => s.relationIndexes)).toEqual([[0], [1]]);
    expect(m.schedule5).toHaveLength(3);
    expect(m.schedule5[2].sec13Excluded).toBe(true);
  });
});

describe("옛 저장 결과·JSON 왕복", () => {
  it("salesRows 없는 옛 결과 — throw 없이 관계마다 1장 · 부표4·대표증여자 없음 · 부표5는 그대로", () => {
    const res = structuredClone(calc(bookCase2Write()));
    for (const rec of res.recipientBreakdown!) for (const rel of rec.relations!) delete rel.salesRows;
    const m = deriveRcBesshi(res, 0);
    expect(m.available).toBe(true);
    expect(m.sheets.map((s) => s.relationIndexes)).toEqual([[0], [1], [2]]);
    expect(m.sheets.every((s) => s.schedule4 === undefined)).toBe(true);
    expect(m.donor).toBeUndefined();
    expect(m.sheets[2].schedule5.subtotal).toBe(3_652_485_176);
  });

  it("옛 결과(salesRows 없음) 사례 1 — 서명을 못 만들므로 합치지 않는다(관계마다 1장 = PR-1 동작)", () => {
    const res = structuredClone(calc(bookCase1()));
    for (const rec of res.recipientBreakdown!) for (const rel of rec.relations!) delete rel.salesRows;
    expect(deriveRcBesshi(res, 0).sheets.map((s) => s.relationIndexes)).toEqual([[0], [1]]);
  });

  it("relations 없는 더 옛 결과 — 시트 없음", () => {
    expect(rcSheetGroups(undefined)).toEqual({ groups: [], salesRowsAvailable: false });
    const res = structuredClone(calc(bookCase2Write()));
    res.recipientBreakdown = res.recipientBreakdown!.map(({ relations: _r, ...rest }) => rest);
    expect(deriveRcBesshi(res, 0)).toEqual({ available: false, schedule5: [], sheets: [] });
  });

  it("JSON 왕복 후에도 같은 모델(시트·부표4·대표증여자 전 칸)", () => {
    for (const input of [bookCase1(), bookCase2Write(), ruling228()]) {
      const res = calc(input);
      const round = JSON.parse(JSON.stringify(res)) as typeof res;
      expect(deriveRcBesshi(round, 0)).toEqual(deriveRcBesshi(res, 0));
    }
  });

  it("관계 단위 부표5(`rcBesshiSchedule5`)는 시트와 무관하게 관계마다 1행", () => {
    const res = calc(bookCase1());
    expect(rcBesshiSchedule5(res.relatedCorpForm!, res.recipientBreakdown![0])).toHaveLength(2);
  });
});
