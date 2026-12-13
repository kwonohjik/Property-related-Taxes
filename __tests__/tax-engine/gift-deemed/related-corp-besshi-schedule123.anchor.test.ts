/**
 * §45의3 별지 제10호의3서식 **부표1·2·3** 엔진 echo(`RcFormShared.controller`·`ownership`) + 파생 모델 anchor — PD-3 · 사례 1·2 · RB-1·6·7·16·17 · Q-10.
 * 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` 부록 A §A-2~A-4 · §B-4~B-6 · §D-1·D-2·D-3 · §2 Q-9·Q-10.
 * 기대값은 국세청 「2026년 일감몰아주기 증여세 신고안내」 제4장 작성사례 [1] 부표1·2·3(833~943행)·[2](1193~1292행).
 *
 * ⚠️ Q-10(해당 칸 전부 ○): 책자는 복수 호에 해당해도 가장 낮은 호 하나만 ○한다(사례 2 ㈜군산 = 1·2·3호 해당인데 ⑲만 ○, 사례 1 ㈜강남 = 1·2호 해당인데 ⑲만 ○).
 *   화면은 사용자 결정(Q-10)에 따라 해당 칸을 전부 ○하므로 책자와 다르다 — 아래 `marks` 기대값이 그 차이다.
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { RULING_TIE_MESSAGE } from "@/lib/tax-engine/gift-deemed/related-corp";
import { deriveRcBesshi, type RcBesshiModel } from "@/lib/calc/gift-deemed-rc-besshi";
import { rcFormSlim } from "@/lib/calc/gift-deemed-rc-form";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { RcPctCell } from "@/lib/calc/gift-deemed-rc-pct";
import { bookCase1, bookCase2Write, r } from "./_fixtures/related-corp-per-relation-cases";
import { build, byung, corpRow, eul, gap, partnersBC } from "./_fixtures/related-corp-multilayer-builders";
import { buildLegacyGrid } from "./_fixtures/related-corp-legacy-grid";

const calc = calcRelatedCorpGift;
const model = (res: DeemedGiftResult, name: string): RcBesshiModel => {
  const i = res.recipientBreakdown!.findIndex((x) => x.recipientName === name);
  expect(i).toBeGreaterThanOrEqual(0);
  return deriveRcBesshi(res, i);
};
const p2 = (c: RcPctCell | undefined) => c?.pct2;

/** 셀의 정확 분수 합 — 약분 없는 BigInt 분수 */
function sumFrac(cells: (RcPctCell | undefined)[]): { n: bigint; d: bigint } | undefined {
  let n = 0n;
  let d = 1n;
  for (const c of cells) {
    if (!c) continue;
    if (!c.frac) return undefined;
    n = n * BigInt(c.frac.denom) + BigInt(c.frac.numer) * d;
    d = d * BigInt(c.frac.denom);
  }
  return { n, d };
}
const sameFrac = (a: { n: bigint; d: bigint } | undefined, b: { numer: number; denom: number } | undefined) =>
  a !== undefined && b !== undefined && a.n * BigInt(b.denom) === BigInt(b.numer) * a.d;

describe("PD-3 — 사례 2 부표1 다: 김자녀 간접 1.35% · ㉓ 부", () => {
  const res = calc(bookCase2Write());
  it("RB에 김자녀 행이 없어도 후보표에는 간접 1.35 · 합계 1.35 · 수증자 아님", () => {
    expect(res.recipientBreakdown!.map((x) => x.recipientName)).toEqual(["김납세"]);
    const s1 = model(res, "김납세").schedule1!;
    const kj = s1.donees.find((d) => d.name === "김자녀")!;
    expect(kj.direct).toBeUndefined(); // 직접 0 = 서식 빈칸
    expect(p2(kj.indirect)).toBe("1.35");
    expect(p2(kj.total)).toBe("1.35");
    expect(kj.isDonee).toBe(false);
    expect(kj.indirect!.frac).toEqual({ numer: 27, denom: 2000 }); // 정확 분수(경로 목포→군산)
  });
});

describe("사례 1 (김일감·중소 ㈜서울) — 부표1·2·3", () => {
  const res = calc(bookCase1());
  const m = model(res, "김일감");
  const s1 = m.schedule1!;

  it("부표1 가: ④ 사업연도 종료일만(개시일 입력 없음 — 되메우지 않는다) · ⑤ 중소", () => {
    expect(s1.fiscalYearEnd).toBe("2025-12-31");
    expect(s1.enterpriseSize).toBe("small");
    expect("fiscalYearStart" in s1).toBe(false);
    expect(s1.missingInputs).toContain("fiscal_year_start");
  });

  it("부표1 나 ㉠: 주주 전원 후보 · ⑨ 지분율 · ⑩ ㈜강남 ○ — 최대주주등 포함 여부는 입력 없음(계 75%를 만들지 않는다)", () => {
    expect(s1.holders.map((h) => [h.name, p2(h.ratio), h.isMax])).toEqual([
      ["김일감", "30.00", false],
      ["정배우", "10.00", false],
      ["박기타", "15.00", false],
      ["강남", "35.00", true],
      ["동작", "10.00", false],
    ]);
    expect(s1.missingInputs).toEqual(expect.arrayContaining(["max_holder_flag", "relation_label", "corp_identity", "business_number"]));
    expect("holdersTotal" in s1).toBe(false);
  });

  it("부표1 ㉡: ⑩이 법인 → ⑪ ㈜강남 ⑫ 35% · ⑯ 김일감 8%·정배우 14% (ruling 모드 — 부표2 합계, ⑮는 비운다)", () => {
    expect(s1.indirect.applicable).toBe(true);
    expect(s1.indirect.needsSchedule2).toBe(true);
    expect(s1.indirect.corpName).toBe("강남");
    expect(p2(s1.indirect.corpStake)).toBe("35.00");
    expect(s1.indirect.rows.map((x) => [x.personName, x.stake, p2(x.indirect)])).toEqual([
      ["김일감", undefined, "8.00"],
      ["정배우", undefined, "14.00"],
    ]);
  });

  it("부표1 다: 김일감 30/7/37 여 · 정배우 10/14/24 여 — ㉑은 recipient 모드라 ㉡ ⑯(8%)와 다르다(모드 차이 고정)", () => {
    expect(s1.donees.map((d) => [d.name, d.isController, p2(d.direct), p2(d.indirect), p2(d.total), d.isDonee])).toEqual([
      ["김일감", true, "30.00", "7.00", "37.00", true],
      ["정배우", false, "10.00", "14.00", "24.00", true],
    ]);
    expect(s1.thresholdPct).toBe(10);
    // 같은 김일감: ㉡ ⑯ 8%(ruling: 강남 7 + 동작 1) ≠ 다 ㉑ 7%(recipient: ㈜강남만 ⑱ 간접출자법인)
    expect(p2(s1.indirect.rows[0].indirect)).toBe("8.00");
    expect(p2(s1.donees[0].indirect)).toBe("7.00");
  });

  it("부표1 ㉢ 지배주주: 엔진 판정 김일감(2호 경로) + 단서 미적용 안내(세액 무영향 표시값)", () => {
    expect(s1.controller.name).toBe("김일감");
    expect(s1.controller.tied).toBe(false);
    expect(s1.controller.route).toBe("clause2");
    expect(s1.controller.provisoNote).toContain("상증령 §34의3①2호 단서");
    expect(res.rulingShareholder).toBe("김일감");
  });

  it("부표1 라: ㈜강동 외 0 · ㉗ 15,000,000,000 · ㉘ 0 · ㉙ 5,000,000,000 · ㉚ 66.67% · ㉛ 여 — 유형·번호는 입력 없음", () => {
    expect(s1.donor.labels).toEqual(["강동"]);
    expect(s1.donor.relatedSales).toBe(15_000_000_000);
    expect(s1.donor.excludedSales).toBe(0);
    expect(s1.donor.taxableExcludedSales).toBe(5_000_000_000);
    expect(p2(s1.donor.tradeRatio)).toBe("66.67");
    expect(s1.donor.requirementMet).toBe(true);
    expect(s1.missingInputs).toContain("donor_type");
  });

  it("부표2: 강남 시트 ⓐ 김일감 20→7% · 정배우 40→14% / 동작 시트 김일감 10→1% (작성 필요)", () => {
    const s2 = m.schedule2!;
    expect(s2.needed).toBe(true);
    expect(s2.sheets.map((s) => [s.corpName, p2(s.stake)])).toEqual([
      ["강남", "35.00"],
      ["동작", "10.00"],
    ]);
    expect(s2.sheets[0].blocks).toHaveLength(1);
    expect(s2.sheets[0].blocks[0].rows.map((x) => [x.name, p2(x.stake), p2(x.indirect)])).toEqual([
      ["김일감", "20.00", "7.00"],
      ["정배우", "40.00", "14.00"],
    ]);
    expect(s2.sheets[1].blocks[0].rows.map((x) => [x.name, p2(x.stake), p2(x.indirect)])).toEqual([["김일감", "10.00", "1.00"]]);
    expect(s2.sheets.every((s) => !s.beyondForm && !s.crowdedTier)).toBe(true);
  });

  it("부표3: 강남 시트 ⑲○ ㉒○ · ㉕ 김일감 7%·정배우 14% / 동작 시트 ⑲× ㉒× · ㉕ 없음", () => {
    const s3 = m.schedule3!;
    expect(s3.needed).toBe(true);
    const [gn, dj] = s3.sheets;
    expect([gn.corpName, gn.counted, dj.corpName, dj.counted]).toEqual(["강남", true, "동작", false]);
    expect(gn.blocks[0].rows.map((x) => [x.name, p2(x.stake), p2(x.indirect)])).toEqual([
      ["김일감", "20.00", "7.00"],
      ["정배우", "40.00", "14.00"],
    ]);
    // ⑲ ○ · ㉒ ○ (Q-10: ⑳도 ○ — 강남은 김일감 20 + 정배우 40 = 60% ≥ 50%라 1·2호 모두 해당. 책자는 ⑲만 ○)
    expect(gn.marks).toEqual([{ tier: 1, corpName: "강남", clause1: true, clause2: true, clause3: false, counted: true }]);
    expect(dj.marks).toEqual([{ tier: 1, corpName: "동작", clause1: false, clause2: false, clause3: false, counted: false }]);
    expect(gn.sums.map((x) => [x.name, x.isController, p2(x.indirect)])).toEqual([
      ["김일감", true, "7.00"],
      ["정배우", false, "14.00"],
    ]);
    expect(dj.sums).toEqual([]);
    // 동작 시트 ① 행은 그대로 적는다(㉒ ×라 ㉓~㉕만 빈다) — 책자 사례 1 동작 시트
    expect(dj.blocks[0].rows.map((x) => [x.name, p2(x.indirect)])).toEqual([["김일감", "1.00"]]);
  });

  it("정배우(수증자 2): 같은 shared echo에서 같은 부표1·2·3 — 수증자별로 달라지는 것은 라(부표4) 쪽뿐", () => {
    const m2 = model(res, "정배우");
    expect(m2.schedule1!.donees).toEqual(s1.donees);
    expect(m2.schedule2).toEqual(m.schedule2);
    expect(m2.schedule3).toEqual(m.schedule3);
  });
});

describe("사례 2 (김납세·일반 ㈜광주) — 부표1·2·3", () => {
  const res = calc(bookCase2Write());
  const m = model(res, "김납세");
  const s1 = m.schedule1!;

  it("부표1 나: 최대주주 김납세(개인) → ㉡ 비움 · ㉢ 김납세(1호 경로, 단서 안내 없음) · 부표2 작성 안 함", () => {
    expect(s1.holders.find((h) => h.isMax)!.name).toBe("김납세");
    expect(s1.indirect.applicable).toBe(false);
    expect(s1.indirect.rows).toEqual([]);
    expect(s1.controller).toMatchObject({ name: "김납세", tied: false, route: "clause1" });
    expect(s1.controller.provisoNote).toBeUndefined();
    expect(m.schedule2!.needed).toBe(false);
  });

  it("부표1 다: 김납세 35/18/53 여 · 김자녀 –/1.35/1.35 부 · 일반이라 한계 3%", () => {
    expect(s1.thresholdPct).toBe(3);
    expect(s1.donees.map((d) => [d.name, p2(d.direct), p2(d.indirect), p2(d.total), d.isDonee])).toEqual([
      ["김납세", "35.00", "18.00", "53.00", true],
      ["김자녀", undefined, "1.35", "1.35", false],
    ]);
  });

  it("부표1 라: ㈜순천 외 3(Q-7) · 380,000,000,000 · 0 · 54,000,000,000 · 59.71% · 여", () => {
    expect(s1.donor.labels).toEqual(["순천 외 3"]);
    expect(s1.donor.relatedSales).toBe(380_000_000_000);
    expect(s1.donor.taxableExcludedSales).toBe(54_000_000_000);
    expect(p2(s1.donor.tradeRatio)).toBe("59.71");
  });

  it("부표3 군산 시트: ① 군산 30% · 김납세 40%→12% · ㈜목포 15%→4.5% / ② 목포 15% · 김자녀 30%→1.35% / ㉕ 12%·1.35%", () => {
    const [gs, nw] = m.schedule3!.sheets;
    expect(gs.corpName).toBe("군산");
    expect(gs.blocks.map((b) => [b.tier, b.corpName, p2(b.stakeInLower)])).toEqual([
      [1, "군산", "30.00"],
      [2, "목포", "15.00"],
    ]);
    expect(gs.blocks[0].rows.map((x) => [x.name, x.isCorporate, p2(x.stake), p2(x.indirect)])).toEqual([
      ["김납세", false, "40.00", "12.00"],
      ["목포", true, "15.00", "4.50"],
    ]);
    expect(gs.blocks[1].rows.map((x) => [x.name, p2(x.stake), p2(x.indirect)])).toEqual([["김자녀", "30.00", "1.35"]]);
    expect(gs.sums.map((x) => [x.name, x.isController, p2(x.indirect)])).toEqual([
      ["김납세", true, "12.00"],
      ["김자녀", false, "1.35"],
    ]);
    expect([nw.corpName, p2(nw.stake)]).toEqual(["남원", "20.00"]);
    expect(nw.blocks[0].rows.map((x) => [x.name, p2(x.stake), p2(x.indirect)])).toEqual([["김납세", "30.00", "6.00"]]);
    expect(nw.sums.map((x) => [x.name, p2(x.indirect)])).toEqual([["김납세", "6.00"]]);
  });

  it("Q-10 부표3 ⑲⑳㉑: 군산은 clauses [1,2,3]이라 셋 모두 ○(책자는 ⑲만) · 목포는 1호만 · ㉒ 모두 ○ / 남원 ⑲○", () => {
    const [gs, nw] = m.schedule3!.sheets;
    expect(res.sec18Classification!.map((c) => [c.corpName, c.clauses])).toEqual([
      ["군산", [1, 2, 3]],
      ["남원", [1]],
      ["목포", [1]],
    ]);
    expect(gs.marks).toEqual([
      { tier: 1, corpName: "군산", clause1: true, clause2: true, clause3: true, counted: true },
      { tier: 2, corpName: "목포", clause1: true, clause2: false, clause3: false, counted: true },
    ]);
    expect(nw.marks).toEqual([{ tier: 1, corpName: "남원", clause1: true, clause2: false, clause3: false, counted: true }]);
  });

  it("RB-17 부표2 다층: 군산 시트 ⓐ 군산 · ⓑ 목포(김자녀 30%→1.35%) — 사례 2는 작성 불필요(㉡ 비움)지만 모델은 차수를 낸다", () => {
    const [gs, nw] = m.schedule2!.sheets;
    expect(gs.blocks.map((b) => [b.tier, b.corpName])).toEqual([[1, "군산"], [2, "목포"]]);
    expect(gs.blocks[0].rows.map((x) => [x.name, p2(x.indirect)])).toEqual([["김납세", "12.00"]]); // 상위 법인 보유자는 행이 아니라 ⓑ 블록 머리
    expect(gs.blocks[1].rows.map((x) => [x.name, p2(x.stake), p2(x.indirect)])).toEqual([["김자녀", "30.00", "1.35"]]);
    expect(nw.blocks).toHaveLength(1);
    expect(gs.beyondForm || gs.crowdedTier).toBe(false);
  });
});

describe("RB-1 직접만(간접출자법인 없음)", () => {
  const input = build([gap(60), byung(40)], [], partnersBC());
  const res = calc(input);
  it("부표2·3 없음 · ㉡ 비움 · 다 1줄(지배주주) · echo ownership 없음", () => {
    expect(res.applied).toBe(true);
    expect(res.relatedCorpForm!.shared.ownership).toBeUndefined();
    const m = model(res, "갑");
    expect(m.schedule2).toEqual({ needed: false, sheets: [] });
    expect(m.schedule3).toEqual({ needed: false, sheets: [] });
    expect(m.schedule1!.indirect).toMatchObject({ applicable: false, rows: [] });
    expect(m.schedule1!.donees.map((d) => [d.name, p2(d.direct), d.indirect, p2(d.total), d.isDonee])).toEqual([["갑", "60.00", undefined, "60.00", true]]);
  });
});

describe("RB-6 간접보유비율 1/1000 미만 출자관계(영 §34의3⑬ — 이익 계산에서만 제외)", () => {
  // 갑 → ㈜A 30%(1호 ⑱) · ㈜A → 수혜법인 0.3% ⇒ 0.09% < 0.1%
  const input = build([gap(20), corpRow("A", 0.3), byung(79.7)], [{ id: "A", stake: 0.3, owners: [["gap", 30]] }], partnersBC());
  const res = calc(input);
  const rec = res.recipientBreakdown![0];
  it("엔진은 그 관계를 이익 계산에서 제외(sec13Excluded)하지만 부표1 ㉑·부표3은 0.09%를 그대로 적는다(작성방법 10: 부표3 ㉕ 합계)", () => {
    expect(rec.relations!.some((x) => x.sec13Excluded)).toBe(true);
    const m = model(res, "갑");
    const gapDonee = m.schedule1!.donees[0];
    expect([p2(gapDonee.direct), p2(gapDonee.indirect), p2(gapDonee.total), gapDonee.isDonee]).toEqual(["20.00", "0.09", "20.09", true]);
    expect(m.schedule3!.sheets[0].sums.map((x) => p2(x.indirect))).toEqual(["0.09"]);
    expect(m.schedule3!.sheets[0].blocks[0].rows.map((x) => p2(x.indirect))).toEqual(["0.09"]);
  });
});

describe("RB-7 직접 0·간접만 수증자(사례 2 변형: 목포→군산 40% · 김자녀→목포 50% ⇒ 김자녀 간접 6%)", () => {
  const input = bookCase2Write();
  input.intermediaryCorps[0].corpOwners = [{ corpId: "mp", ratio: r(40) }];
  input.intermediaryCorps[2].owners = [{ individualId: "kj", ratio: r(50) }];
  const res = calc(input);
  it("김자녀가 수증자 — 부표1 다 직접 빈칸 · 간접 6 · 합 6 · ㉓ 여, 수증자 목록에도 있다", () => {
    expect(res.recipientBreakdown!.map((x) => x.recipientName).sort()).toEqual(["김납세", "김자녀"]);
    const kj = model(res, "김자녀").schedule1!.donees.find((d) => d.name === "김자녀")!;
    expect([kj.direct, p2(kj.indirect), p2(kj.total), kj.isDonee]).toEqual([undefined, "6.00", "6.00", true]);
    // 수증자 술어 echo = 엔진 recipients 필터 결과
    const cands = res.relatedCorpForm!.shared.controller!.candidates;
    expect(cands.filter((c) => c.isDonee).map((c) => c.name).sort()).toEqual(res.recipientBreakdown!.map((x) => x.recipientName).sort());
  });
});

describe("RB-16 지배주주 동률", () => {
  const res = calc(build([gap(40), { id: "eul", name: "을", relation: "relative", d: 40 }, byung(20)], [], partnersBC()));
  it("엔진 판정 불가 문구 그대로 · ㉢ 이름 없음 · 지배주주 첫 줄 없음(입력 순서)", () => {
    expect(res.rulingShareholder).toBe(RULING_TIE_MESSAGE);
    const s1 = model(res, "갑").schedule1!;
    expect(s1.controller).toMatchObject({ tied: true, text: RULING_TIE_MESSAGE, route: "tie" });
    expect(s1.controller.name).toBeUndefined();
    expect(s1.donees.map((d) => [d.name, d.isController])).toEqual([["갑", false], ["을", false]]);
    expect(s1.holders.filter((h) => h.isMax).map((h) => h.name)).toEqual(["갑", "을"]); // ⑩ 동률이면 전부 ○
  });
});

describe("지배주주가 입력 순서 첫째가 아닐 때", () => {
  it("다 표는 지배주주(엔진 판정)를 첫 줄로 — 나머지는 입력 순서", () => {
    const res = calc(build([eul(20), gap(50), byung(30)], [], partnersBC()));
    const s1 = model(res, "갑").schedule1!;
    expect(s1.controller).toMatchObject({ name: "갑", route: "clause1" });
    expect(s1.donees.map((d) => [d.name, d.isController])).toEqual([["갑", true], ["을", false]]);
  });
});

describe("RB-17 다층 — 4차 법인(서식 칸 없음)·같은 법인이 두 경로에 걸침(마름모)", () => {
  it("4차 이상: 갑→D 60%→C 50%→B 50%→A 40%→수혜법인 40% = 2.4% — ⓐA ⓑB ⓒC · D는 4차(beyondForm)", () => {
    const res = calc(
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
    );
    const m = model(res, "갑");
    const sheet = m.schedule2!.sheets[0];
    expect(m.schedule2!.sheets).toHaveLength(1);
    expect(sheet.blocks.map((b) => [b.tier, b.corpName, p2(b.stakeInLower)])).toEqual([
      [1, "A", "40.00"],
      [2, "B", "40.00"],
      [3, "C", "50.00"],
      [4, "D", "50.00"],
    ]);
    expect(sheet.blocks[3].rows.map((x) => [x.name, p2(x.stake), p2(x.indirect)])).toEqual([["갑", "60.00", "2.40"]]);
    expect(sheet.beyondForm).toBe(true);
    expect(m.schedule3!.sheets[0].beyondForm).toBe(true);
    expect(m.schedule3!.sheets[0].marks.map((x) => [x.tier, x.corpName, x.clause1, x.clause3, x.counted])).toEqual([
      [1, "A", false, true, true],
      [2, "B", false, true, true],
      [3, "C", false, true, true],
      [4, "D", true, false, true],
    ]);
    expect(p2(m.schedule3!.sheets[0].sums[0].indirect)).toBe("2.40");
    expect(p2(m.schedule1!.donees[0].indirect)).toBe("2.40");
  });

  it("마름모: 갑→D 100% · D→B 60%·D→C 40% · B·C→A 50%씩 · A→수혜법인 30% ⇒ 9% + 6% = 15% — D가 3차에 두 번, 차수당 법인 2곳(crowdedTier)", () => {
    const res = calc(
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
    );
    const m = model(res, "갑");
    const sheet = m.schedule3!.sheets[0];
    expect(sheet.blocks.map((b) => [b.tier, b.corpName])).toEqual([[1, "A"], [2, "B"], [2, "C"], [3, "D"], [3, "D"]]);
    expect(sheet.blocks.filter((b) => b.corpName === "D").map((b) => p2(b.rows[0].indirect))).toEqual(["9.00", "6.00"]);
    expect(sheet.crowdedTier).toBe(true);
    expect(p2(sheet.sums[0].indirect)).toBe("15.00"); // 엔진 recipient 경로 합 = 두 경로 합
    // 같은 법인이 두 블록에 나와도 ⑲~㉒ 표시는 같다
    expect(sheet.marks.filter((x) => x.corpName === "D").map((x) => [x.clause1, x.counted])).toEqual([[true, true], [true, true]]);
  });
});

describe("옛 결과·JSON 왕복·슬림", () => {
  const res = calc(bookCase2Write());

  it("옛 결과(controller·ownership echo 없음): schedule1·2·3 없음 · 나머지 모델은 그대로 · throw 없음", () => {
    const old = JSON.parse(JSON.stringify(res)) as DeemedGiftResult;
    delete old.relatedCorpForm!.shared.controller;
    delete old.relatedCorpForm!.shared.ownership;
    const m = deriveRcBesshi(old, 0);
    expect(m.available).toBe(true);
    expect(m.schedule1).toBeUndefined();
    expect(m.schedule2).toBeUndefined();
    expect(m.schedule3).toBeUndefined();
    expect(m.main).toBeDefined();
    expect(deriveRcBesshi({}, 0).available).toBe(false);
  });

  it("JSON 왕복(이력 재표시·BigInt 없음)해도 모델이 같다", () => {
    const back = JSON.parse(JSON.stringify(res)) as DeemedGiftResult;
    expect(deriveRcBesshi(back, 0)).toEqual(deriveRcBesshi(res, 0));
  });

  it("증여세 마법사 이관 슬림(`rcFormSlim`)도 같은 부표1·2·3 — sec18Classification을 함께 싣는다", () => {
    const slim = rcFormSlim(res, res.recipientBreakdown![0])!;
    const viaSlim = deriveRcBesshi(slim, 0);
    const full = deriveRcBesshi(res, 0);
    expect(viaSlim.schedule1).toEqual(full.schedule1);
    expect(viaSlim.schedule2).toEqual(full.schedule2);
    expect(viaSlim.schedule3).toEqual(full.schedule3);
    // sec18 없는(옛) 슬림은 ⑲~㉒를 «해당 없음»으로 그리지 않고 모델 자체를 만들되 표시가 비게 된다 — 전부 false
    const { sec18Classification: _drop, ...noSec18 } = slim;
    expect(deriveRcBesshi(noSec18, 0).schedule3!.sheets[0].marks.every((x) => !x.counted)).toBe(true);
  });
});

describe("격자 parity — 1,500건 구 입력 전수: 그래프 곱 합 = 엔진 간접보유비율(모델이 엔진과 어긋나지 않는다)", () => {
  const grid = buildLegacyGrid(1500);
  const results = grid.map((input) => {
    try {
      return calc(input);
    } catch {
      return undefined;
    }
  });
  const applied = results.filter((x): x is DeemedGiftResult => !!x?.relatedCorpForm);

  it("격자가 구별력이 있다(echo·그래프가 충분히 섞임)", () => {
    expect(applied.length).toBeGreaterThan(300);
    expect(applied.filter((x) => x.relatedCorpForm!.shared.ownership).length).toBeGreaterThan(200);
  });

  it("부표2 행 합 = ruling 간접 · 부표3 §4 합 = recipient 간접 · 수증자 술어 echo = recipients", () => {
    let checked2 = 0;
    let checked3 = 0;
    for (const res of applied) {
      const echo = res.relatedCorpForm!.shared;
      const cands = echo.controller!.candidates;
      const m = deriveRcBesshi(res, 0);
      expect(cands.filter((c) => c.isDonee).map((c) => c.name).sort()).toEqual(res.recipientBreakdown!.map((x) => x.recipientName).sort());
      const names = cands.map((c) => c.name);
      if (new Set(names).size !== names.length) continue; // 이름 join 불가한 입력은 건너뜀
      for (const c of cands.filter((x) => !x.isCorporate)) {
        const s2rows = m.schedule2!.sheets.flatMap((s) => s.blocks.flatMap((b) => b.rows.filter((x) => x.name === c.name && !x.isCorporate).map((x) => x.indirect)));
        const got = sumFrac(s2rows);
        if (got && c.rulingIndirect) {
          expect(sameFrac(got, c.rulingIndirect)).toBe(true);
          checked2++;
        }
        if (c.relationRaw !== "other" && c.recipientIndirect) {
          const sums = sumFrac(m.schedule3!.sheets.flatMap((s) => s.sums.filter((x) => x.name === c.name).map((x) => x.indirect)));
          expect(sameFrac(sums, c.recipientIndirect) || (c.recipientIndirect.numer === 0 && sums?.n === 0n)).toBe(true);
          // 부표3 행(그래프 곱) 중 ㉒ 해당 법인 블록의 합과도 같다
          const rowSum = sumFrac(
            m.schedule3!.sheets.flatMap((s) =>
              s.blocks.flatMap((b, bi) => (s.marks[bi].counted && s.counted ? b.rows.filter((x) => x.name === c.name && !x.isCorporate).map((x) => x.indirect) : [])),
            ),
          );
          if (rowSum) expect(sameFrac(rowSum, c.recipientIndirect) || (c.recipientIndirect.numer === 0 && rowSum.n === 0n)).toBe(true);
          checked3++;
        }
      }
    }
    expect(checked2).toBeGreaterThan(100);
    expect(checked3).toBeGreaterThan(100);
  });

  it("전 결과 JSON 왕복 불변 · BigInt 없음", () => {
    for (const res of applied.slice(0, 200)) {
      const back = JSON.parse(JSON.stringify(res)) as DeemedGiftResult;
      expect(deriveRcBesshi(back, 0)).toEqual(deriveRcBesshi(res, 0));
    }
  });
});

describe("V-14 확인 — 사업연도 종료일 미입력(API 직접 호출): 계산은 되고 부표1 ④는 종료일 칸이 비며 되메우지 않는다", () => {
  it("fiscalYearEnd 없음 · 개시일 키도 없음 · throw 없음", () => {
    const res = calc({ ...bookCase1(), fiscalYearEndDate: undefined });
    expect(res.applied).toBe(true);
    const m = deriveRcBesshi(res, 0);
    expect(m.schedule1!.fiscalYearEnd).toBeUndefined();
    expect("fiscalYearStart" in m.schedule1!).toBe(false);
  });
});

describe("V-11 확정 — 한 단계(개인이 직접 보유한 법인)에 간접 관계가 둘 이상일 때 부표5 마 ㉙~㉟: 묶음 공제를 관계 이익 비율로 나눠 시트마다 서식 산식과 맞춘다", () => {
  // 갑 → A 60% · A → 수혜법인 40% / A → B 50% · B → 수혜법인 40% ⇒ 간접 관계 2개(24% · 12%), 한계보유비율 10%는 작은 관계(12%)에서 먼저 차감
  const input = build(
    [gap(0), corpRow("A", 40), corpRow("B", 40), byung(20)],
    [
      { id: "A", stake: 40, distributableProfit: 3_000_000_000, owners: [["gap", 60, 100_000_000]] },
      { id: "B", stake: 40, corpOwners: [["A", 50]] },
    ],
    partnersBC(),
    { distributableProfit: 5_000_000_000 },
  );
  const res = calc(input);
  const rels = res.recipientBreakdown![0].relations!;

  it("엔진 값은 그대로다 — 공제는 첫 관계 행에만 묶음 전체 이익(76,800,000 + 6,400,000) 기준 2,311,111, 두 관계 모두 같은 묶음 키(hop)", () => {
    expect(rels.map((x) => [x.gain, x.dividendDeduction])).toEqual([[76_800_000, 2_311_111], [6_400_000, 0]]);
    expect(rels[0].dividend?.clause2).toBeDefined();
    expect(rels[1].dividend).toBeUndefined();
    expect(rels[0].hop).toBeDefined();
    expect(rels[1].hop).toBe(rels[0].hop);
  });

  it("부표5는 ㉟를 관계 이익 비율로 나눈다 — 합계 2,311,111 그대로, 첫 시트 ㉟ 2,133,333(그 시트 ㉓로 낸 서식 산식 값)·둘째 시트 ㉟ 177,778, ㊳ = ㉓ − ㉟", () => {
    const m = deriveRcBesshi(res, 0);
    const rows = m.sheets.flatMap((sh) => sh.schedule5.indirects);
    expect(rows.map((x) => [x.gainIndirect, x.dividend2?.deduction, x.netIndirect])).toEqual([
      [76_800_000, 2_133_333, 74_666_667],
      [6_400_000, 177_778, 6_222_222],
    ]);
    expect(rows.reduce((a, x) => a + (x.dividend2?.deduction ?? 0), 0)).toBe(2_311_111);
    // 둘째 시트에도 ㉚㉛㉜㉝㉞(입력 구성값)이 첫 시트와 같게 실린다
    expect(rows[1].dividend2).toMatchObject({ income: rows[0].dividend2!.income, corpDistributable: rows[0].dividend2!.corpDistributable });
    // 서식 산식 ㉚×㉓/{(㉛+㉜×㉝)×㉞}를 시트 ㉓로 낸 값과 1원 안에서 같다
    const c2 = res.recipientBreakdown![0].relations![0].dividend!.clause2!; // 엔진 echo(정확 분수)
    const holding = c2.holdingInBeneficiary!;
    const denom = BigInt(c2.corpDistributable) * BigInt(holding.denom) + BigInt(c2.beneficiaryDistributable) * BigInt(holding.numer);
    for (const x of rows) {
      const formula = Number((BigInt(c2.income) * BigInt(x.gainIndirect!) * BigInt(holding.denom) * BigInt(c2.ownerRatio.denom)) / (denom * BigInt(c2.ownerRatio.numer)));
      expect(Math.abs((x.dividend2?.deduction ?? 0) - formula)).toBeLessThanOrEqual(1);
    }
  });

  it("본표 ㉑·㉒·부표5 ㊴(합계)는 바뀌지 않는다", () => {
    const m = deriveRcBesshi(res, 0);
    expect(m.main!.total).toBe(res.recipientBreakdown![0].subtotal);
    expect(m.main!.indirect!.dividendDeduction).toBe(2_311_111);
    expect(m.main!.indirect!.value).toBe(76_800_000 + 6_400_000 - 2_311_111);
    expect(m.sheets.at(-1)!.schedule5.subtotal).toBe(res.recipientBreakdown![0].subtotal);
  });

  it("옛 결과(hop 없음)는 그대로 — 첫 관계 행에 전액", () => {
    const old = JSON.parse(JSON.stringify(res)) as DeemedGiftResult;
    for (const x of old.recipientBreakdown![0].relations!) delete (x as { hop?: number }).hop;
    const rows = deriveRcBesshi(old, 0).sheets.flatMap((sh) => sh.schedule5.indirects);
    expect(rows.map((x) => x.dividend2?.deduction)).toEqual([2_311_111, undefined]);
  });
});
