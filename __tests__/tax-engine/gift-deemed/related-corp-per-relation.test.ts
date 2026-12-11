/**
 * §45의3 출자관계별 ⑭ — 매트릭스 보강(계획서 §5 X-1~X-5·B-1 비율·Σnet 불변식·단일 술어).
 * 책자·해석례 anchor는 `related-corp-per-relation.anchor.test.ts`.
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { isRcSec14Candidate, RC_SEC10_PARTIAL_TYPES } from "@/lib/tax-engine/gift-deemed/related-corp-helpers";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";
import { build, corpRow, eul, facts2, gap, byung, link, partnersBC } from "./_fixtures/related-corp-multilayer-builders";
import { bookCase2, bookCase2Write, multiLevel, mlPartnersA, mlPartnersB, r, simpleS1 } from "./_fixtures/related-corp-per-relation-cases";

type Res = ReturnType<typeof calcRelatedCorpGift>;
const rowOf = (res: Res, name: string) => res.recipientBreakdown!.find((x) => x.recipientName === name)!;
const pct = (f: { numer: number; denom: number }) => Math.round((f.numer / f.denom) * 10_000) / 100;

describe("단일 술어 isRcSec14Candidate (E-1)", () => {
  it("특수관계 && ⑩ 호가 없거나 전부 ⑩3호일 때만 ⑭ 대상이다", () => {
    expect(RC_SEC10_PARTIAL_TYPES).toEqual(["sec10_3"]);
    expect(isRcSec14Candidate({ isRelated: true })).toBe(true);
    expect(isRcSec14Candidate({ isRelated: true, exclusionTypes: [] })).toBe(true);
    expect(isRcSec14Candidate({ isRelated: true, exclusionTypes: ["sec10_3"] })).toBe(true);
    expect(isRcSec14Candidate({ isRelated: true, exclusionTypes: ["sec10_3", "sec10_5"] })).toBe(false);
    expect(isRcSec14Candidate({ isRelated: true, exclusionTypes: ["sec10_1"] })).toBe(false);
    expect(isRcSec14Candidate({ isRelated: false, exclusionTypes: [] })).toBe(false);
  });
});

describe("작성사례[2] — 출자관계별 비율·배당공제 (책자 부표4·5 ⑬·⑮·⑯)", () => {
  const res = calcRelatedCorpGift(bookCase2Write());
  const rel = rowOf(res, "김납세").relations!;

  it("관계 3개 — 직접 → 군산 → 남원(노드 인덱스 순), 경유 법인 표시명만", () => {
    expect(rel.map((x) => [x.kind, x.viaCorpNames])).toEqual([["direct", []], ["indirect", ["군산"]], ["indirect", ["남원"]]]);
  });

  it("과세매출비율 79.33 / 69.33 / 71.17% · 이익용 거래비율 53.78 / 47.12 / 48.48%", () => {
    expect(rel.map((x) => pct(x.taxableSalesRatio))).toEqual([79.33, 69.33, 71.17]);
    expect(rel.map((x) => pct(x.tradeRatioForGain))).toEqual([53.78, 47.12, 48.48]);
  });

  it("관계별 이익·배당공제·순이익 — 직접 2,876,958,000−283,444,137 · 군산 744,249,600−79,598,887 · 남원 394,320,600", () => {
    expect(rel.map((x) => x.gain)).toEqual([2_876_958_000, 744_249_600, 394_320_600]);
    expect(rel.map((x) => x.dividendDeduction)).toEqual([283_444_137, 79_598_887, 0]);
    expect(rel.map((x) => x.net)).toEqual([2_593_513_863, 664_650_713, 394_320_600]);
  });

  it("⑭ 추가 과세제외: 직접 70,000M(3호) · 군산경유 130,000M(군산 1호+남원·전주 3호) · 남원경유 119,000M, ⑩ 공통은 모두 54,000M", () => {
    expect(rel.map((x) => x.sec14Exclusion)).toEqual([70_000_000_000, 130_000_000_000, 119_000_000_000]);
    expect(rel.map((x) => x.commonExclusion)).toEqual([54_000_000_000, 54_000_000_000, 54_000_000_000]);
  });

  it("과세요건은 추가 과세제외를 넣지 않는다 — 거래비율 (380,000−54,000)/(600,000−54,000)(상속증여세과-82)", () => {
    expect(res.tradeRatio).toEqual({ numer: 326_000_000_000, denom: 546_000_000_000 });
    expect(res.taxableExcludedSales).toBe(54_000_000_000);
  });

  it("김자녀(직·간접 1.35% ≤ 한계 3%)는 수증자가 아니다 — 행은 김납세 하나", () => {
    expect(res.recipientBreakdown?.map((x) => x.recipientName)).toEqual(["김납세"]);
  });
});

describe("X-3 ⑭1호 매출처를 경유하지 않는 수증자 — 1호 효과 없음(3호만)", () => {
  it("乙(직접 5%, A 보유 0)은 A 경유 관계가 없어 1호가 닿지 않는다: 직접 61,000,000", () => {
    const input = bookCase2();
    input.shareholders = [
      { id: "kap", name: "甲", relation: "self", directRatio: r(20), isCorporate: false },
      { id: "eul", name: "乙", relation: "relative", directRatio: r(5), isCorporate: false },
      { id: "A", name: "A법인", relation: "other", directRatio: r(36), isCorporate: true },
      { id: "etc", name: "기타", relation: "other", directRatio: r(39), isCorporate: false },
    ];
    const res = calcRelatedCorpGift(input);
    const eul = rowOf(res, "乙");
    expect(eul.relations).toHaveLength(1);
    expect(eul.relations![0]).toMatchObject({ kind: "direct", sec14Exclusion: 0 });
    // 세후 16억 × (65억/80억 − 5%) × 5% = 16억 × 0.7625 × 0.05
    expect(eul.subtotal).toBe(61_000_000);
    expect(rowOf(res, "甲").subtotal).toBe(250_800_000);
  });
});

describe("X-5 경로(출자관계)마다 floor — 법 §45의3② 「각각 계산한 금액을 합산」", () => {
  it("같은 E의 간접 경로 2개(각 4%)를 합산 후 1회 floor 하면 22,666,667이지만 관계별 floor 합은 22,666,666", () => {
    const input: RelatedCorpInput = {
      fiscalYearEndDate: "2025-12-31",
      enterpriseSize: "large",
      totalSales: 1_000_000_000,
      preTaxAdjOperatingIncome: 1_000_000_016,
      taxableIncome: 1_000_000_016,
      corporateTaxNet: 0,
      shareholders: [
        { id: "k", name: "甲", relation: "self", directRatio: r(0), isCorporate: false },
        { id: "A", name: "A", relation: "other", directRatio: r(10), isCorporate: true },
        { id: "B", name: "B", relation: "other", directRatio: r(10), isCorporate: true },
        { id: "z", name: "기타", relation: "other", directRatio: r(80), isCorporate: false },
      ],
      intermediaryCorps: [
        { corpShareholderId: "A", stakeInBeneficiary: r(10), owners: [{ individualId: "k", ratio: r(40) }] },
        { corpShareholderId: "B", stakeInBeneficiary: r(10), owners: [{ individualId: "k", ratio: r(40) }] },
      ],
      salesPartners: [
        { id: "p", name: "P", salesAmount: 333_333_333, isRelated: true },
        { id: "x", name: "X", salesAmount: 666_666_667, isRelated: false },
      ],
    };
    const k = rowOf(calcRelatedCorpGift(input), "甲");
    // 거래비율 초과 (333,333,333×100 − 1,000,000,000×5)/(1,000,000,000×100) = 28,333,333,300/1e11, 세후 1,000,000,016, 관계별 4%
    //  1,000,000,016 × 28,333,333,300 × 1 ÷ (1e11 × 25) = 11,333,333.50… → 관계마다 11,333,333 (합산 후 한 번이면 22,666,667.0…)
    expect(k.relations?.map((x) => x.gain)).toEqual([11_333_333, 11_333_333]);
    expect(k.indirectGain).toBe(22_666_666);
    expect(k.subtotal).toBe(22_666_666);
  });
});

describe("⑬ 1/1000 미만 출자관계 — 행으로 남기되 이익 0", () => {
  it("간접보유비율 0.04%(< 1/1000)인 경로는 sec13Excluded·gain 0이고 Σ net = subtotal", () => {
    const input = simpleS1();
    input.intermediaryCorps = [
      { corpShareholderId: "A", stakeInBeneficiary: r(20), owners: [{ individualId: "k", ratio: r(50) }] },
      { corpShareholderId: "B", stakeInBeneficiary: r(1, 1000), owners: [{ individualId: "k", ratio: r(40) }] },
    ];
    input.shareholders = [
      { id: "k", name: "甲", relation: "self", directRatio: r(20), isCorporate: false },
      { id: "A", name: "A", relation: "other", directRatio: r(20), isCorporate: true },
      { id: "B", name: "B", relation: "other", directRatio: r(1, 1000), isCorporate: true },
      { id: "z", name: "기타", relation: "other", directRatio: r(599, 1000), isCorporate: false },
    ];
    const row = rowOf(calcRelatedCorpGift(input), "甲");
    const small = row.relations!.find((x) => x.sec13Excluded);
    expect(small).toMatchObject({ kind: "indirect", gain: 0, viaCorpNames: ["B"] });
    expect(row.sec13ExcludedCount).toBe(1);
    expect(row.relations!.reduce((a, x) => a + x.net, 0)).toBe(row.subtotal);
  });
});

describe("Σ relations.net === subtotal (불변식) · 종전 필드는 «직접 출자관계 기준»", () => {
  const cases: [string, RelatedCorpInput][] = [
    ["사례2", bookCase2()],
    ["작성사례[2]", bookCase2Write()],
    ["S-1", simpleS1()],
    ["M-1", multiLevel(mlPartnersB())],
    ["M-2", multiLevel(mlPartnersA())],
  ];
  for (const [name, input] of cases) {
    it(`${name}: 수증자마다 Σ net = subtotal, directGain/indirectGain = 관계별 gain 합`, () => {
      for (const row of calcRelatedCorpGift(input).recipientBreakdown!) {
        expect(row.relations!.reduce((a, x) => a + x.net, 0)).toBe(row.subtotal);
        expect(row.relations!.filter((x) => x.kind === "direct").reduce((a, x) => a + x.gain, 0)).toBe(row.directGain);
        expect(row.relations!.filter((x) => x.kind === "indirect").reduce((a, x) => a + x.gain, 0)).toBe(row.indirectGain);
      }
    });
  }

  it("대표값(additionalExclusion·totalExclusion·pretaxProfit) = 직접 관계(없으면 첫 간접) 값", () => {
    const k = rowOf(calcRelatedCorpGift(simpleS1()), "甲");
    expect(k.additionalExclusion).toBe(k.relations![0].sec14Exclusion);
    expect(k.totalExclusion).toBe(k.relations![0].totalExclusion);
    expect(k.pretaxProfit).toBe(k.relations![0].pretaxProfit);
  });
});

describe("⑮2호 — «수증자가 직접 보유한 법인» 묶음 이익에서 공제하고 행에는 묶음 첫 행에 귀속한다 (V-14)", () => {
  it("M-1(甲→A 경유 [A]·[A,B] 두 경로)에 A로부터 배당 10,000,000: 공제 7,875,000 — 묶음 이익 472,500,000 기준", () => {
    const input = multiLevel(mlPartnersB());
    input.distributableProfit = 500_000_000; // 수혜법인 배당가능이익
    input.intermediaryCorps[0] = { ...input.intermediaryCorps[0], distributableProfit: 1_000_000_000, owners: [{ individualId: "k", ratio: r(50), dividendIncome: 10_000_000 }] };
    const k = rowOf(calcRelatedCorpGift(input), "甲");
    // A의 수혜법인에 대한 주식보유비율 = 직접 10% + A→B 50% × B→수혜 60% = 40% (2/5)
    // 공제 = 배당 1천만 × 묶음 이익 472,500,000 ÷ ((A 배당가능이익 10억 + 수혜 5억 × 2/5) × 甲의 A 직접보유 50%) = 7,875,000
    expect(k.dividendDeduction).toBe(7_875_000);
    expect(k.relations!.map((x) => x.dividendDeduction)).toEqual([0, 7_875_000, 0]); // 직접 · [A](묶음 첫 행) · [A,B]
    expect(k.subtotal).toBe(450_000_000 + 472_500_000 - 7_875_000);
    expect(k.relations!.reduce((a, x) => a + x.net, 0)).toBe(k.subtotal);
  });
});

describe("V-2 잔여 각주 — ⑩3호 잔여에서 나온 금액이 ⑭2·4호로 «채택»됐을 때만 (1호=상속증여세과-517 · 3호=재산세제과-228)", () => {
  // c0 구조(갑 H 50%·을 H 20% 경유 · H→수혜 60%) + 매출처 B 70억에 ⑩3호(수혜법인 30%) + ⑭2호(H 경유 40%) + ⑭3호(갑·을 보유비율)
  const run = (stakes: Record<string, number>, n2Stake = 40) =>
    calcRelatedCorpGift(
      build(
        [gap(), eul(), corpRow("H", 60), byung(40)],
        [{ id: "H", stake: 60, owners: [["gap", 50], ["eul", 20]] }],
        partnersBC({ types: ["sec10_3"], beneficiaryStake: 30, rulingStakes: stakes, sec14n2: link("H", n2Stake, facts2) }),
      ),
    );

  it("⑭3호(60%)가 ⑭2호(40%)를 이기면 각주 없음 — 재산세제과-228이 명시한 사안", () => {
    const r = run({ gap: 60, eul: 60 });
    expect(r.recipientBreakdown![0].relations![0].sec14Items[0].appliedClause).toBe(3);
    expect(r.sec14RemainderNotice).toBeUndefined();
  });
  it("같은 금액(⑭2호 60% = ⑭3호 60%)이면 3호만으로도 같은 결과라 각주 없음", () => {
    expect(run({ gap: 60, eul: 60 }, 60).sec14RemainderNotice).toBeUndefined();
  });
  it("⑭2호(40%)가 ⑭3호(30%)를 이기면 각주 — ⑭2호가 ⑩3호 잔여에 적용됐다", () => {
    const r = run({ gap: 30, eul: 30 });
    expect(r.recipientBreakdown![0].relations![0].sec14Items[0].appliedClause).toBe(2);
    expect(r.sec14RemainderNotice).toContain("⑭2호·4호에 같은 방식을 적용한 것은 확인이 필요");
  });
  it("⑩3호 잔여에 ⑭1호가 채택되면 각주 없음 — 상속증여세과-517이 명시한 사안(책자 사례2 A 매출에 ⑩3호 10%)", () => {
    // A 40억: ⑩3호 = 4억 → 잔여 36억. A 경유 관계: 1호 36억 > 3호 36억×50% = 18억 → 1호 채택. 직접 관계: 3호 18억.
    const res = calcRelatedCorpGift(bookCase2({ exclusionTypes: ["sec10_3"], beneficiaryStakeInPartner: r(10) }));
    const rel = rowOf(res, "甲").relations!;
    expect(rel.map((x) => x.sec14Items[0].appliedClause)).toEqual([3, 1]);
    expect(rel.map((x) => x.sec14Items[0].appliedAmount)).toEqual([1_800_000_000, 3_600_000_000]);
    expect(res.sec14RemainderNotice).toBeUndefined();
  });
  it("⑩ 없는 매출처에서 ⑭2호가 이겨도 각주 없음(⑩ 잔여가 아니다)", () => {
    const r = calcRelatedCorpGift(
      build([gap(), eul(), corpRow("H", 60), byung(40)], [{ id: "H", stake: 60, owners: [["gap", 50], ["eul", 20]] }], partnersBC({ sec14n2: link("H", 40, facts2) })),
    );
    expect(r.recipientBreakdown![0].relations![0].sec14Items[0].appliedClause).toBe(2);
    expect(r.sec14RemainderNotice).toBeUndefined();
  });
});

describe("⑭1호 후보의 viaCorpName — 엔진이 간접출자법인 표시명을 채운다(UI 대체 로직은 폴백)", () => {
  it("사례2: 모든 출자관계의 1호 후보에 「A법인」 — 경유하지 않는 직접 관계(미적용)에도 채워진다", () => {
    const k = rowOf(calcRelatedCorpGift(bookCase2()), "甲");
    const [direct, viaA] = k.relations!;
    expect(viaA.sec14Items[0].candidates.find((c) => c.clause === 1)).toMatchObject({ viaCorpName: "A법인", amount: 4_000_000_000 });
    expect(direct.sec14Items[0].candidates.find((c) => c.clause === 1)).toMatchObject({ viaCorpName: "A법인", amount: 0 });
  });
  it("⑱ 비해당(지정만 한) 법인도 이름은 채우고 미적용 사유를 단다", () => {
    const input = bookCase2();
    input.intermediaryCorps = [{ corpShareholderId: "A", stakeInBeneficiary: r(36), owners: [{ individualId: "kap", ratio: r(20) }] }]; // 甲 20% < 30%
    const c1 = rowOf(calcRelatedCorpGift(input), "甲").relations![0].sec14Items[0].candidates.find((c) => c.clause === 1)!;
    expect(c1.viaCorpName).toBe("A법인");
    expect(c1.notApplied).toContain("간접출자법인");
  });
});
