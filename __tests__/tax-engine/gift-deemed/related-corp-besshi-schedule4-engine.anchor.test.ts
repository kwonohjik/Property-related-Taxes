/**
 * §45의3 별지 제10호의3서식 **부표4 엔진 echo**(`RcRelationRow.salesRows`) anchor — PD-1 + RB-8·9·10 + 불변식.
 * 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` 부록 A §A-5·§B-1 · §D-1·D-2·D-3(RB-8·9·10) · §6 PD-1.
 * 기대값은 국세청 「2026년 일감몰아주기 증여세 신고안내」 제4장 작성사례 [1] 부표4(951~953행)·[2] 부표4(1300~1343행).
 *
 * 1행 = 한 출자관계에서의 특수관계법인(`isRelated`) 매출처 1건 — ④ 매출액 · ⑥ 과세제외(⑩ 각 호) · ⑦ 추가 과세제외(⑭ 각 호) · ⑨ 조정후.
 * 동액 호는 전부 싣는다(서식 작성방법 4는 「더 큰 금액에 해당하는 호」만 말하고 동액 규칙이 없다 — 계획서 Q-8).
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import type { RcSalesRowEcho } from "@/lib/tax-engine/gift-deemed/related-corp-sec14-types";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";
import { bookCase1, bookCase2Write, r, ruling228, simpleS1 } from "./_fixtures/related-corp-per-relation-cases";

const M = 1_000_000;
const B = 1_000_000_000;

const rowsOf = (input: RelatedCorpInput, recipient = 0, relation = 0): RcSalesRowEcho[] => {
  const res = calcRelatedCorpGift(input);
  return res.recipientBreakdown![recipient].relations![relation].salesRows!;
};
const byName = (rows: RcSalesRowEcho[], name: string) => rows.find((x) => x.partnerName === name)!;
const pick = (x: RcSalesRowEcho) => ({
  name: x.partnerName,
  sales: x.salesAmount,
  ex: x.excluded10,
  c10: x.excluded10Clauses,
  add: x.additional14,
  c14: x.additional14Clauses,
  adj: x.adjusted,
});

describe("PD-1 — 사례 2 부표4 행(직접 관계) · 책자 1300~1303행", () => {
  const rows = rowsOf(bookCase2Write(), 0, 0);

  it("특수관계법인 매출처 4건만, 입력 순서(비특수관계 ㈜해남 제외)", () => {
    expect(rows.map((x) => x.partnerName)).toEqual(["군산", "남원", "전주", "순천"]);
  });

  it("㈜순천 ⑥ 54,000,000,000 · ⑩3호 · ⑦ 없음 · ⑨ 126,000,000,000 (⑭ 후보가 없어 sec14Items에는 없던 행)", () => {
    expect(pick(byName(rows, "순천"))).toEqual({ name: "순천", sales: 180 * B, ex: 54 * B, c10: ["sec10_3"], add: 0, c14: [], adj: 126 * B });
    expect(calcRelatedCorpGift(bookCase2Write()).recipientBreakdown![0].relations![0].sec14Items.some((i) => i.partnerName === "순천")).toBe(false);
  });

  it("㈜군산 ⑦ 40,000,000,000 · ⑭3호 · ⑨ 60,000,000,000 / ㈜남원 ⑦ 21,000,000,000 · 3호 / ㈜전주 ⑦ 9,000,000,000 · 3호", () => {
    expect(pick(byName(rows, "군산"))).toEqual({ name: "군산", sales: 100 * B, ex: 0, c10: [], add: 40 * B, c14: [3], adj: 60 * B });
    expect(pick(byName(rows, "남원"))).toEqual({ name: "남원", sales: 70 * B, ex: 0, c10: [], add: 21 * B, c14: [3], adj: 49 * B });
    expect(pick(byName(rows, "전주"))).toEqual({ name: "전주", sales: 30 * B, ex: 0, c10: [], add: 9 * B, c14: [3], adj: 21 * B });
  });
});

describe("PD-1 — 사례 2 군산·남원 경유 관계 · 책자 1320~1323행 · 1340~1343행", () => {
  it("군산 경유: ㈜군산 ⑦ 100,000,000,000 · ⑭1호(1호 100B > 3호 40B) · ⑨ 0 — 나머지 행은 직접 관계와 같다", () => {
    const rows = rowsOf(bookCase2Write(), 0, 1);
    expect(pick(byName(rows, "군산"))).toEqual({ name: "군산", sales: 100 * B, ex: 0, c10: [], add: 100 * B, c14: [1], adj: 0 });
    expect(pick(byName(rows, "남원"))).toMatchObject({ add: 21 * B, c14: [3], adj: 49 * B });
    expect(pick(byName(rows, "순천"))).toMatchObject({ ex: 54 * B, c10: ["sec10_3"], adj: 126 * B });
  });

  it("남원 경유: ㈜남원 ⑦ 70,000,000,000 · ⑭1호 · ⑨ 0 / ㈜군산은 3호 40B", () => {
    const rows = rowsOf(bookCase2Write(), 0, 2);
    expect(pick(byName(rows, "남원"))).toEqual({ name: "남원", sales: 70 * B, ex: 0, c10: [], add: 70 * B, c14: [1], adj: 0 });
    expect(pick(byName(rows, "군산"))).toMatchObject({ add: 40 * B, c14: [3], adj: 60 * B });
  });
});

describe("PD-1 — 사례 1 부표4 행 · 책자 951~953행", () => {
  const rows = rowsOf(bookCase1(), 0, 0);

  it("㈜강남 ⑥ 3,000,000,000 · ⑩1호 · ⑨ 0 / ㈜강서 ⑥ 2,000,000,000 · ⑩5호 · ⑨ 0 / ㈜강동 ⑦ 3,000,000,000 · ⑭3호 · ⑨ 7,000,000,000", () => {
    expect(rows.map((x) => x.partnerName)).toEqual(["강남", "강동", "강서"]); // 입력 순서(비특수관계 ㈜강북 제외)
    expect(pick(byName(rows, "강남"))).toEqual({ name: "강남", sales: 3 * B, ex: 3 * B, c10: ["sec10_1"], add: 0, c14: [], adj: 0 });
    expect(pick(byName(rows, "강서"))).toEqual({ name: "강서", sales: 2 * B, ex: 2 * B, c10: ["sec10_5"], add: 0, c14: [], adj: 0 });
    expect(pick(byName(rows, "강동"))).toEqual({ name: "강동", sales: 10 * B, ex: 0, c10: [], add: 3 * B, c14: [3], adj: 7 * B });
  });

  it("㈜강남을 경유하는 간접 관계도 같은 행(⑭1호가 걸릴 매출이 이미 ⑩1호로 전액 제외돼 관계와 무관)", () => {
    expect(rowsOf(bookCase1(), 0, 1).map(pick)).toEqual(rows.map(pick));
  });

  it("정배우(수증자 2): ㈜강동 ⑦ 0 · ⑨ 10,000,000,000 — 정배우는 강동에 지분이 없어 ⑭3호가 없다", () => {
    const rows2 = rowsOf(bookCase1(), 1, 0);
    expect(pick(byName(rows2, "강동"))).toEqual({ name: "강동", sales: 10 * B, ex: 0, c10: [], add: 0, c14: [], adj: 10 * B });
  });
});

describe("RB-8 — ⑩ 동액 호는 전부(호 번호 오름차순, 입력 순서와 무관)", () => {
  it("강서에 ⑩5호·⑩2호를 입력 순서 뒤섞어 선택 → [sec10_2, sec10_5] (둘 다 매출액 전액이라 동액)", () => {
    const input = bookCase1();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "강서" ? { ...p, exclusionTypes: ["sec10_5", "sec10_2"] } : p));
    const row = byName(rowsOf(input), "강서");
    expect(row.excluded10).toBe(2 * B);
    expect(row.excluded10Clauses).toEqual(["sec10_2", "sec10_5"]);
  });

  it("⑩3호(축소 0.6B)와 ⑩5호(전액 2B) 동시 해당 → 더 큰 금액 5호 하나만(동액이 아니다)", () => {
    const input = bookCase1();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "강서" ? { ...p, exclusionTypes: ["sec10_3", "sec10_5"], beneficiaryStakeInPartner: r(30) } : p));
    const row = byName(rowsOf(input), "강서");
    expect(row.excluded10).toBe(2 * B);
    expect(row.excluded10Clauses).toEqual(["sec10_5"]);
  });

  it("⑩ 호가 있어도 금액 0이면(⑩3호 보유비율 0) 호를 싣지 않는다 — 없는 제외에 호를 붙이지 않는다", () => {
    const input = ruling228();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "특관" ? { ...p, beneficiaryStakeInPartner: r(0, 1) } : p));
    const row = byName(rowsOf(input), "특관");
    expect(row.excluded10).toBe(0);
    expect(row.excluded10Clauses).toEqual([]);
  });
});

describe("RB-9 — 재산세제과-228: ⑩3호 잔여에 ⑭3호가 한 행에 공존", () => {
  it("특관 매출 10B: ⑥ 3B(⑩3호) + ⑦ 2.8B(잔여 7B × 40%, ⑭3호) + ⑨ 4.2B — 기대 증여의제이익 523,500,000", () => {
    const res = calcRelatedCorpGift(ruling228());
    expect(res.deemedGiftValue).toBe(523_500_000);
    const row = byName(res.recipientBreakdown![0].relations![0].salesRows!, "특관");
    expect(pick(row)).toEqual({ name: "특관", sales: 10 * B, ex: 3 * B, c10: ["sec10_3"], add: 2_800 * M, c14: [3], adj: 4_200 * M });
  });
});

describe("RB-10 — ⑭ 동액 호는 전부(1호 = 3호)", () => {
  /** 甲→A 50% · A→수혜 20%, A 매출 20B · 甲의 A 보유 100%(⑭3호 비율 100% → 3호도 매출 전액) */
  const tied = (): RelatedCorpInput => {
    const input = simpleS1();
    input.salesPartners = input.salesPartners.map((p) => (p.name === "A" ? { ...p, rulingShareholderStakes: [{ shareholderId: "k", ratio: r(100) }] } : p));
    return input;
  };

  it("A경유 간접 관계: ⑦ 20B · ⑭1호·3호 둘 다", () => {
    expect(pick(byName(rowsOf(tied(), 0, 1), "A"))).toMatchObject({ add: 20 * B, c14: [1, 3], adj: 0 });
  });

  it("직접 관계: A를 경유하지 않아 ⑭1호는 없고 3호만(같은 금액)", () => {
    expect(pick(byName(rowsOf(tied(), 0, 0), "A"))).toMatchObject({ add: 20 * B, c14: [3], adj: 0 });
  });
});

describe("불변식 — Σ⑥ = commonExclusion · Σ⑦ = sec14Exclusion · ⑨ = ④−⑥−⑦ ≥ 0", () => {
  const cases: [string, RelatedCorpInput][] = [
    ["사례 1", bookCase1()],
    ["사례 2", bookCase2Write()],
    ["재산세제과-228", ruling228()],
    ["단순 S-1", simpleS1()],
  ];
  for (const [label, input] of cases) {
    it(`${label}: 모든 수증자·모든 관계`, () => {
      const res = calcRelatedCorpGift(input);
      for (const rec of res.recipientBreakdown!) {
        for (const rel of rec.relations!) {
          const rows = rel.salesRows!;
          expect(rows.reduce((a, x) => a + x.excluded10, 0)).toBe(rel.commonExclusion);
          expect(rows.reduce((a, x) => a + x.additional14, 0)).toBe(rel.sec14Exclusion);
          for (const x of rows) {
            expect(x.adjusted).toBe(x.salesAmount - x.excluded10 - x.additional14);
            expect(x.adjusted).toBeGreaterThanOrEqual(0);
            expect(x.excluded10 > 0).toBe(x.excluded10Clauses.length > 0);
            expect(x.additional14 > 0).toBe(x.additional14Clauses.length > 0);
          }
        }
      }
    });
  }

  it("echo는 JSON 직렬화·왕복 후에도 같다", () => {
    const res = calcRelatedCorpGift(bookCase2Write());
    expect(JSON.parse(JSON.stringify(res.recipientBreakdown![0].relations))).toEqual(res.recipientBreakdown![0].relations);
  });
});
