/**
 * §45의3 다층 소유 그래프 + 상증령 §34의3⑭ 2호·4호 — 계획서 §4 케이스 매트릭스 전수.
 * 값의 출처: 「probe」 = 구 엔진을 산술이 같은 깊이-1 입력으로 접어 확인 / 「손계산」 = 계획서 §4.
 */
import { describe, it, expect } from "vitest";
import { calcRelatedCorpGift } from "@/lib/tax-engine/gift-deemed/related-corp";
import { TaxCalculationError } from "@/lib/tax-engine/tax-errors";
import {
  build, gap, eul, byung, corpRow, partnersBC, facts2, facts4, link, pct,
} from "./_fixtures/related-corp-multilayer-builders";

type R = ReturnType<typeof calcRelatedCorpGift>;
const row = (r: R, name: string) => r.recipientBreakdown!.find((x) => x.recipientName === name)!;

/** C-0 구조: A roster 갑 0·을 0·H 60·병 40 / H owners 갑 50·을 20 */
const c0 = (bExtra = {}, nodeExtra = {}) =>
  build(
    [gap(), eul(), corpRow("H", 60), byung(40)],
    [{ id: "H", stake: 60, owners: [["gap", 50], ["eul", 20]], ...nodeExtra }],
    partnersBC(bExtra),
  );

describe("⑭2호·4호 (출자관계별 — 해당 지주회사·간접출자법인을 경유하는 출자관계에만)", () => {
  it("C-0 기준(2·4호 입력 없음): 70,400,000 — 회귀 기준", () => {
    const r = calcRelatedCorpGift(c0());
    expect(row(r, "갑").subtotal).toBe(64_000_000);
    expect(row(r, "을").subtotal).toBe(6_400_000);
    expect(r.deemedGiftValue).toBe(70_400_000);
    expect(r.sec14ScopeInterpretationNotice).toBeUndefined();
    expect(r.sec14Clause24Notice).toBeUndefined();
  });

  it("C-1 자회사형 2호: 21,120,000 + 「경유 출자관계에만 적용 · 정면 사례 확인 필요」 고지(구 «해석례 미확보» 문구는 생성 중단)", () => {
    const r = calcRelatedCorpGift(c0({ sec14n2: link("H", 40, facts2) }));
    expect(row(r, "갑").subtotal).toBe(19_200_000);
    expect(row(r, "을").subtotal).toBe(1_920_000);
    expect(row(r, "갑").additionalExclusion).toBe(2_800_000_000);
    expect(r.deemedGiftValue).toBe(21_120_000);
    // 갑은 직접 0·H 경유 1관계뿐이라 2호가 그 관계에 들어간다 — 종전(수증자 단위) 값과 같다
    expect(row(r, "갑").relations).toHaveLength(1);
    expect(row(r, "갑").relations?.[0]).toMatchObject({ kind: "indirect", viaCorpNames: ["H"], sec14Exclusion: 2_800_000_000 });
    expect(r.sec14ScopeInterpretationNotice).toBeUndefined();
    expect(r.sec14Clause24Notice).toContain("경유하는 출자관계에만 적용");
    expect(r.sec14Clause24Notice).toContain("확인이 필요");
    const item = row(r, "갑").sec14Items?.[0];
    expect(item?.partnerName).toBe("B");
    expect(item?.appliedClause).toBe(2);
    expect(item?.candidates[0]).toMatchObject({ clause: 2, amount: 2_800_000_000, viaCorpName: "H" });
  });

  it("C-2 선언이 하나라도 false면 불성립 — 70,400,000 + 요건 미확인 고지(차단 아님)", () => {
    const r = calcRelatedCorpGift(
      c0({ sec14n2: link("H", 40, { ...facts2, partnerIsOtherSubOrGrandchild: false }) }),
    );
    expect(r.deemedGiftValue).toBe(70_400_000);
    expect(r.sec14UnconfirmedNotice).toContain("1곳");
    expect(r.sec14ScopeInterpretationNotice).toBeUndefined();
  });

  it("C-2b 선언 키 누락도 미확인(undefined ≠ true)", () => {
    const r = calcRelatedCorpGift(c0({ sec14n2: link("H", 40, { holdingCompany: true }) }));
    expect(r.deemedGiftValue).toBe(70_400_000);
    expect(r.sec14UnconfirmedNotice).toBeDefined();
  });

  it("C-3 사람 단위 단서: H를 경유하지 않는 수증자(을)에게는 2호가 불성립 — 합 19,840,000", () => {
    const input = build(
      [gap(), eul(12), corpRow("H", 48), byung(40)],
      [{ id: "H", stake: 48, owners: [["gap", 50]] }],
      partnersBC({ sec14n2: link("H", 40, facts2) }),
    );
    const r = calcRelatedCorpGift(input);
    expect(row(r, "갑").subtotal).toBe(13_440_000);
    expect(row(r, "을").subtotal).toBe(6_400_000);
    expect(row(r, "을").additionalExclusion).toBe(0);
    expect(r.deemedGiftValue).toBe(19_840_000);
    expect(r.sec14GroupNotApplied).toEqual([
      expect.objectContaining({ partnerName: "B", clause: 2, recipientName: "을", reason: "recipient_not_through_via", viaCorpName: "H" }),
    ]);
    // 2호 없으면 갑 44,800,000 + 을 6,400,000
    const base = calcRelatedCorpGift(build([gap(), eul(12), corpRow("H", 48), byung(40)], [{ id: "H", stake: 48, owners: [["gap", 50]] }], partnersBC()));
    expect(base.deemedGiftValue).toBe(51_200_000);
  });

  it("C-4 2호 단서는 ⑱을 요구하지 않으나(V-12) 계산 대상 출자관계는 ⑱ 사슬뿐 — H가 ⑱이 아니면 2호를 넣을 관계가 없다: 16,000,000 + 사유", () => {
    // H: 갑 20%+을 5% = 25% < 30% → ⑱1호 아님(간접분은 이익에 안 들어간다). 갑 직접 15%.
    // 종전(수증자 단위): 2호 금액이 직접 출자관계에도 들어가 4,800,000. 출자관계별로는 «그 지주회사를 경유하는 출자관계»가
    // 계산 대상(⑱ 사슬)에 없으므로 직접 출자관계에는 3호만 닿는다 → 2호 없을 때와 같은 16,000,000.
    const input = build(
      [gap(15), corpRow("H", 60), byung(25)],
      [{ id: "H", stake: 60, owners: [["gap", 20], ["eul", 5]] }],
      partnersBC({ sec14n2: link("H", 40, facts2) }),
    );
    const r = calcRelatedCorpGift(input);
    expect(r.deemedGiftValue).toBe(16_000_000);
    expect(row(r, "갑").additionalExclusion).toBe(0);
    expect(r.sec14GroupNotApplied).toEqual([
      expect.objectContaining({ partnerName: "B", clause: 2, reason: "via_relationship_not_calculated", viaCorpName: "H" }),
    ]);
    expect(r.sec14Clause24Notice).toBeUndefined();
    const base = calcRelatedCorpGift(build([gap(15), corpRow("H", 60), byung(25)], [{ id: "H", stake: 60, owners: [["gap", 20], ["eul", 5]] }], partnersBC()));
    expect(base.deemedGiftValue).toBe(16_000_000);
  });

  it("C-5 「더 큰 금액」 — 갑은 3호(45%)가 2호(40%)를 이긴다 13,600,000 / 을은 2호 1,920,000", () => {
    const r = calcRelatedCorpGift(c0({ sec14n2: link("H", 40, facts2), rulingStakes: { gap: 45 } }));
    expect(row(r, "갑").subtotal).toBe(13_600_000);
    expect(row(r, "갑").additionalExclusion).toBe(3_150_000_000);
    expect(row(r, "갑").sec14Items?.[0].appliedClause).toBe(3);
    expect(row(r, "을").subtotal).toBe(1_920_000);
    expect(r.deemedGiftValue).toBe(15_520_000);
  });

  it("C-7 ⑮2호 배당공제는 그 수증자의 경로 이익(2호 반영)을 base로 한다 — 공제 295,384 · 갑 18,904,616", () => {
    const input = build(
      [gap(), eul(), corpRow("H", 60), byung(40)],
      [{ id: "H", stake: 60, distributableProfit: 1_000_000_000, owners: [["gap", 50, 10_000_000], ["eul", 20]] }],
      partnersBC({ sec14n2: link("H", 40, facts2) }),
      { distributableProfit: 500_000_000 },
    );
    const r = calcRelatedCorpGift(input);
    expect(row(r, "갑").dividendDeduction).toBe(295_384);
    expect(row(r, "갑").subtotal).toBe(18_904_616);
    expect(r.deemedGiftValue).toBe(20_824_616);
  });

  it("C-8 4호: 12,800,000 (X→B 50%)", () => {
    const input = build(
      [gap(), corpRow("X", 70), byung(30)],
      [{ id: "X", stake: 70, owners: [["gap", 60]] }],
      partnersBC({ sec14n4: link("X", 50, facts4) }),
    );
    const r = calcRelatedCorpGift(input);
    expect(row(r, "갑").subtotal).toBe(12_800_000);
    expect(row(r, "갑").sec14Items?.[0].appliedClause).toBe(4);
    const base = calcRelatedCorpGift(build([gap(), corpRow("X", 70), byung(30)], [{ id: "X", stake: 70, owners: [["gap", 60]] }], partnersBC()));
    expect(base.deemedGiftValue).toBe(102_400_000);
  });

  it("C-9 4호 가목(a): 지배주주등이 수혜법인 주식을 직접 보유하면 불성립 — 103,680,000", () => {
    const input = build(
      [gap(1), corpRow("X", 69), byung(30)],
      [{ id: "X", stake: 69, owners: [["gap", 60]] }],
      partnersBC({ sec14n4: link("X", 50, facts4) }),
    );
    const r = calcRelatedCorpGift(input);
    expect(r.deemedGiftValue).toBe(103_680_000);
    expect(r.sec14GroupNotApplied?.[0]).toMatchObject({ clause: 4, reason: "ruling_holds_beneficiary" });
    expect(r.sec14GroupNotApplied?.[0].text).toContain("가목");
  });

  it("C-9b 4호 가목(b): X 외의 ⑱1·2호 법인(지배주주 특수관계인)이 수혜법인 주식을 보유하면 불성립", () => {
    const input = build(
      [gap(), corpRow("X", 50), corpRow("Y", 20), byung(30)],
      [
        { id: "X", stake: 50, owners: [["gap", 60]] },
        { id: "Y", stake: 20, owners: [["gap", 40]] }, // 갑 40% ≥ 30% → 특수관계인 법인(영 §2의2①6호)
      ],
      partnersBC({ sec14n4: link("X", 50, facts4) }),
    );
    const r = calcRelatedCorpGift(input);
    expect(r.sec14GroupNotApplied?.[0]).toMatchObject({ clause: 4, reason: "other_sec18_holds_beneficiary" });
    expect(r.sec14GroupNotApplied?.[0].text).toContain("「Y」");
  });

  it("C-9c 4호 via가 ⑱ 간접출자법인이 아니면 불성립(갑 20% < 30%)", () => {
    const input = build(
      [gap(15), corpRow("X", 70), byung(15)],
      [{ id: "X", stake: 70, owners: [["gap", 20]] }],
      partnersBC({ sec14n4: link("X", 50, facts4) }),
    );
    expect(calcRelatedCorpGift(input).sec14GroupNotApplied?.[0]).toMatchObject({ reason: "via_not_sec18" });
  });

  it("C-10/11 4호 시기 게이트 — 신고기한이 2020-02-11 전이면 불성립, 2호는 무게이트", () => {
    const mk = (end: string, partnerExtra: object) =>
      build(
        [gap(), corpRow("X", 70), byung(30)],
        [{ id: "X", stake: 70, owners: [["gap", 60]] }],
        partnersBC(partnerExtra),
        { fiscalYearEndDate: end },
      );
    const early = calcRelatedCorpGift(mk("2019-07-31", { sec14n4: link("X", 50, facts4) }));
    expect(early.sec14GroupNotApplied?.[0]).toMatchObject({ reason: "era_before_filing" });
    expect(early.deemedGiftValue).toBe(calcRelatedCorpGift(mk("2019-07-31", {})).deemedGiftValue);
    // 경계: 2019-07-31 종료 → 신고기한 2020-01-31(<2/11) 불성립 / 2019-08-01 종료 → 법인세 11-30 → 증여 2020-02-29(≥2/11) 성립
    const first = calcRelatedCorpGift(mk("2019-08-01", { sec14n4: link("X", 50, facts4) }));
    expect(row(first, "갑").subtotal).toBe(12_800_000);
    expect(first.sec14GroupNotApplied).toBeUndefined();
    expect(first.eraNotice).toContain("영 제30391호 부칙 제6조");
    const edge = calcRelatedCorpGift(mk("2019-08-31", { sec14n4: link("X", 50, facts4) }));
    expect(row(edge, "갑").subtotal).toBe(12_800_000);
    expect(edge.eraNotice).toContain("영 제30391호 부칙 제6조");
    // 2호는 같은 사업연도에도 적용
    const n2 = calcRelatedCorpGift(
      build([gap(), eul(), corpRow("H", 60), byung(40)], [{ id: "H", stake: 60, owners: [["gap", 50], ["eul", 20]] }],
        partnersBC({ sec14n2: link("H", 40, facts2) }), { fiscalYearEndDate: "2019-07-31" }),
    );
    expect(n2.deemedGiftValue).toBe(21_120_000);
  });

  it("C-12 과세요건은 가산 전 비율로 판정한다(상속증여세과-82) — 충족인데 가산 후 0원", () => {
    const partners = [
      { id: "B", name: "B", amount: 5_200_000_000, related: true, sec14n2: link("H", 40, facts2) },
      { id: "C", name: "C", amount: 4_800_000_000, related: false },
    ];
    const input = build([gap(), eul(), corpRow("H", 60), byung(40)], [{ id: "H", stake: 60, owners: [["gap", 50], ["eul", 20]] }], partners);
    const r = calcRelatedCorpGift(input);
    expect(r.taxRequirementMet).toBe(true);
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("과세요건은 충족하나");
    const noLink = calcRelatedCorpGift(build([gap(), eul(), corpRow("H", 60), byung(40)], [{ id: "H", stake: 60, owners: [["gap", 50], ["eul", 20]] }], [{ ...partners[0], sec14n2: undefined }, partners[1]]));
    expect(noLink.deemedGiftValue).toBe(7_040_000);
  });

  it("C-13 ⑩3호 매출처도 ⑭ 대상이다 — 잔여 매출에 2호를 적용(재산세제과-228): 이익 0 + 잔여 각주", () => {
    // 종전: «⑩ 호가 선택된 매출처는 ⑭ 대상이 아니다»(통째 제외). 이제는 ⑩3호만 선택됐으면 ⑩ 금액을 뺀 잔여에 ⑭를 적용한다.
    // B 70억: ⑩3호(수혜법인 30%) = 21억 → 잔여 49억 × 2호 40% = 19.6억. H 경유 관계 E = 21 + 19.6 = 40.6억.
    // 세후 16억×(100−40.6)/100 = 9.504억, 거래비율 (70−40.6)/(100−40.6) = 29.4/59.4 = 49.49% ≤ 정상거래비율 50% → 초과 0 → 이익 0.
    // 과세요건은 ⑩만 본다(상속증여세과-82 — 추가 과세제외는 요건 판단에 불포함)라 충족이다.
    const r = calcRelatedCorpGift(c0({ types: ["sec10_3"], beneficiaryStake: 30, sec14n2: link("H", 40, facts2) }));
    expect(r.taxRequirementMet).toBe(true);
    expect(r.applied).toBe(false);
    expect(r.deemedGiftValue).toBe(0);
    expect(r.exclusionReason).toContain("과세요건은 충족하나");
    const item = row(r, "갑").relations?.[0].sec14Items[0];
    expect(item).toMatchObject({ partnerName: "B", commonExcludedAmount: 2_100_000_000, remainderSales: 4_900_000_000, commonClause: "sec10_3", appliedClause: 2, appliedAmount: 1_960_000_000 });
    expect(row(r, "갑").additionalExclusion).toBe(1_960_000_000);
    expect(row(r, "갑").totalExclusion).toBe(4_060_000_000);
    expect(r.sec14RemainderNotice).toContain("⑭2호·4호에 같은 방식을 적용한 것은 확인이 필요");
    // ⑩ 전액 호(⑩5호)가 하나라도 있으면 잔여 0 — ⑭ 대상이 아니다(종전과 같다)
    const full = calcRelatedCorpGift(c0({ types: ["sec10_5"], sec14n2: link("H", 40, facts2) }));
    expect(full.recipientBreakdown?.every((x) => x.additionalExclusion === 0 && x.sec14Items === undefined)).toBe(true);
    expect(full.sec14RemainderNotice).toBeUndefined();
  });

  it("C-14 보유비율 미입력(0)·via 고아는 불성립(자동 안분 없음)", () => {
    const r0 = calcRelatedCorpGift(c0({ sec14n2: link("H", 0, facts2) }));
    expect(r0.deemedGiftValue).toBe(70_400_000);
    expect(r0.sec14GroupNotApplied?.[0]).toMatchObject({ reason: "stake_missing" });
    const orphan = calcRelatedCorpGift(c0({ sec14n2: link("NOPE", 40, facts2) }));
    expect(orphan.deemedGiftValue).toBe(70_400_000);
    expect(orphan.sec14UnconfirmedNotice).toBeUndefined(); // facts는 ✓ — 사유는 via 고아
    expect(orphan.sec14GroupNotApplied?.[0]).toMatchObject({ reason: "via_missing" });
  });

  it("C-15 손자회사형: 갑→H→C→A, 2호 — 21,120,000 (경로곱이 C-1과 같다)", () => {
    const r = calcRelatedCorpGift(
      build(
        [gap(), eul(), corpRow("C", 60), byung(40)],
        [
          { id: "H", name: "H", stake: 0, owners: [["gap", 50], ["eul", 20]] },
          { id: "C", stake: 60, corpOwners: [["H", 100]] },
        ],
        partnersBC({ sec14n2: link("H", 40, facts2) }),
      ),
    );
    expect(r.deemedGiftValue).toBe(21_120_000);
    expect(r.sec18Classification?.map((c) => [c.corpName, c.clause])).toEqual([["H", 1], ["C", 2]]);
  });

  it("고지 좁힘 — 간접출자법인이 없으면 2·4호 «여지» 고지도 없다", () => {
    const r = calcRelatedCorpGift(build([gap(10), byung(90)], [], partnersBC()));
    expect(r.sec14ScopeNotice).toBeUndefined();
    expect(r.sec18Classification).toBeUndefined();
  });

  it("고지 — 노드가 있고 2·4호 미입력 특수관계 매출처가 있으면 기존 토큰 유지", () => {
    const r = calcRelatedCorpGift(c0());
    expect(r.sec14ScopeNotice).toContain("§34의3⑭");
    expect(r.sec14ScopeNotice).toContain("2호");
    expect(r.sec14ScopeNotice).toContain("4호");
    expect(r.sec14ScopeNotice).toContain("1곳");
  });
});

describe("다층 소유 그래프 (⑱ 2호·3호 · 경로 · ⑬)", () => {
  it("M-1 손자회사형 — 구 엔진이 표현하지 못하던 구조가 C-0과 같은 값 70,400,000", () => {
    const r = calcRelatedCorpGift(
      build(
        [gap(), eul(), corpRow("C", 60), byung(40)],
        [
          { id: "H", name: "H", stake: 0, owners: [["gap", 50], ["eul", 20]] },
          { id: "C", stake: 60, corpOwners: [["H", 100]] },
        ],
        partnersBC(),
      ),
    );
    expect(r.deemedGiftValue).toBe(70_400_000);
    expect(row(r, "갑").indirectRatioRaw).toEqual({ numer: 3, denom: 10 });
    const cls = r.sec18Classification!;
    expect(cls[0]).toMatchObject({ corpName: "H", clause: 1, counted: true, basisPct: "70.00%" });
    expect(cls[1]).toMatchObject({ corpName: "C", clause: 2, clauses: [2, 3], counted: true });
  });

  it("M-3 ⑱2호: 갑→H 40%(1호)→C 60%(2호)→수혜법인 70% — 16.8% 간접 → 21,760,000", () => {
    const r = calcRelatedCorpGift(
      build(
        [gap(), corpRow("C", 70), byung(30)],
        [
          { id: "H", name: "H", stake: 0, owners: [["gap", 40]] },
          { id: "C", stake: 70, corpOwners: [["H", 60]] },
        ],
        partnersBC(),
      ),
    );
    expect(r.deemedGiftValue).toBe(21_760_000);
  });

  it("M-3b ⑱2호 경계 — H가 C를 49.99%만 보유해도 C는 ⑱3호(개재법인)라 반영된다, 정확히 50%면 2호도 해당", () => {
    const mk = (p: number) =>
      calcRelatedCorpGift(
        build([gap(), corpRow("C", 70), byung(30)], [{ id: "H", name: "H", stake: 0, owners: [["gap", 40]] }, { id: "C", stake: 70, corpOwners: [["H", p]] }], partnersBC()),
      );
    expect(mk(49.99).sec18Classification?.[1]).toMatchObject({ clauses: [3] });
    expect(mk(50).sec18Classification?.[1]).toMatchObject({ clauses: [2, 3] });
  });

  it("M-4 비⑱ 경로: Z는 ⑱ 어느 호에도 해당하지 않아 간접분이 빠진다 — 16,000,000", () => {
    const r = calcRelatedCorpGift(
      build([gap(15), corpRow("Z", 60), byung(25)], [{ id: "Z", stake: 60, owners: [["gap", 20]] }], partnersBC()),
    );
    expect(r.deemedGiftValue).toBe(16_000_000);
    expect(r.sec18Classification?.[0]).toMatchObject({ clause: null, counted: false });
    expect(r.sec18Classification?.[0].reason).toContain("제외");
  });

  it("M-5 다경로: 갑→H→A 10% + 갑→H→C→A 2.5% — 작은 것부터 차감, 간접 초과 2.5% → 8,000,000", () => {
    const r = calcRelatedCorpGift(
      build(
        [gap(), corpRow("H", 20), corpRow("C", 5), byung(75)],
        [
          { id: "H", stake: 20, owners: [["gap", 50]] },
          { id: "C", stake: 5, corpOwners: [["H", 100]] },
        ],
        partnersBC(),
      ),
    );
    expect(r.deemedGiftValue).toBe(8_000_000);
    expect(row(r, "갑").indirectRatioRaw).toEqual({ numer: 1, denom: 8 }); // 12.5%
  });

  it("M-6 ⑬ 1/1000: 갑→H 40%→C 1%→A 20% = 0.08% 는 해당 출자관계 제외 → 직접 2%만 6,400,000", () => {
    const r = calcRelatedCorpGift(
      build(
        [gap(12), corpRow("C", 20), byung(68)],
        [
          { id: "H", name: "H", stake: 0, owners: [["gap", 40]] },
          { id: "C", stake: 20, corpOwners: [["H", 1]] },
        ],
        partnersBC(),
      ),
    );
    expect(r.deemedGiftValue).toBe(6_400_000);
    expect(row(r, "갑").sec13ExcludedCount).toBe(1);
  });

  it("M-7 순환 보유는 엔진이 던진다(⑧/⑫가 먼저 막는다)", () => {
    const input = build(
      [gap(10), corpRow("A", 20), byung(70)],
      [
        { id: "A", stake: 20, owners: [["gap", 50]], corpOwners: [["B", 50]] },
        { id: "B", name: "B", stake: 0, corpOwners: [["A", 50]] },
      ],
      partnersBC(),
    );
    expect(() => calcRelatedCorpGift(input)).toThrow(TaxCalculationError);
  });

  it("M-8 정밀도: 5단계 사슬 각 99.99% — 경로 99950009999000049999/10^20, 간접 초과 → 287,840,031 (Number로는 부정확)", () => {
    const chain = (steps: number) => {
      const nodes = [
        { id: "N1", name: "N1", stake: 0, owners: [["gap", 99.99]] as [string, number][] },
        ...Array.from({ length: steps - 2 }, (_, i) => ({ id: `N${i + 2}`, name: `N${i + 2}`, stake: 0, corpOwners: [[`N${i + 1}`, 99.99]] as [string, number][] })),
      ];
      // 마지막 노드는 수혜법인 직접 주주
      nodes.push({ id: "NL", name: "NL", stake: 99.99, corpOwners: [[`N${steps - 1}`, 99.99]] } as never);
      return build([gap(), corpRow("NL", 99.99), byung(0.01)], nodes, partnersBC());
    };
    // 갑→N1→N2→N3→NL→A : 비율 5개(owner, N1→N2, N2→N3, N3→NL, NL→A)
    const r5 = calcRelatedCorpGift(chain(4));
    expect(r5.deemedGiftValue).toBe(287_840_031);
    // 4개 비율(갑→N1→N2→NL→A)
    const r4 = calcRelatedCorpGift(chain(3));
    expect(r4.deemedGiftValue).toBe(287_872_019);
    expect(pct(99.99)).toEqual({ numer: 9999, denom: 10_000 });
  });

  it("M-8b 정밀도 경계: 5단계 각 99.95%, 세후영업이익 16조 — 참값 2,872,007,996,000 (분수를 Number로 내렸다 올리면 …001)", () => {
    // 참값: 1.6e13 × 0.2 × ((9995/10000)^5 − 0.1) = 2,872,007,996,000.0000…(Python Fraction). 경로 비율의 분자가
    // 2^53을 넘어 `Number`로 왕복하면 1이 어긋난다 — M-8은 소수부 .9968이라 이 결함을 못 잡는다(뮤테이션 probe에서 확인).
    const nodes = [
      { id: "N1", name: "N1", stake: 0, owners: [["gap", 99.95]] as [string, number][] },
      { id: "N2", name: "N2", stake: 0, corpOwners: [["N1", 99.95]] as [string, number][] },
      { id: "N3", name: "N3", stake: 0, corpOwners: [["N2", 99.95]] as [string, number][] },
      { id: "NL", name: "NL", stake: 99.95, corpOwners: [["N3", 99.95]] as [string, number][] },
    ];
    const r = calcRelatedCorpGift(
      build([gap(), corpRow("NL", 99.95), byung(0.05)], nodes, partnersBC(), {
        preTaxAdjOperatingIncome: 16_000_000_000_000,
        taxableIncome: 16_000_000_000_000,
        corporateTaxNet: 0,
      }),
    );
    expect(r.deemedGiftValue).toBe(2_872_007_996_000);
  });
});

describe("M-10 다층 + ⑮2호 배당공제 (계획서 V-14 — 해석 확인 필요, 현재 구현 값을 고정)", () => {
  /**
   * 갑→H 50%(H는 수혜법인 직접 20% + H→C 100%, C→수혜법인 5%). 수증자 갑이 H로부터 배당 10,000,000을 받았다.
   * 손계산(정수·floor):
   *   경로1 갑→H→A = 0.5×0.2 = 10%, 경로2 갑→H→C→A = 0.5×1×0.05 = 2.5%  (합 12.5%, 모두 ⑱: H=1호, C=3호)
   *   한계보유비율 10% — 작은 경로(2.5%)부터 차감 → 경로2 초과 0, 경로1 초과 10%−7.5% = 2.5%(=1/40)
   *   세후영업이익 1,600,000,000 × 초과거래비율 20% × 1/40 = 8,000,000  (갑의 «H 시작 출자관계» 이익)
   *   ⑮2호 = 배당 × 이익 ÷ ([H 배당가능이익 + 수혜법인 배당가능이익 × H의 수혜법인 주식보유비율] × 갑의 H 직접보유비율)
   *         H의 수혜법인 주식보유비율 = 20% + 100%×5% = 25%(직·간접 경로합)
   *         = 10,000,000 × 8,000,000 ÷ ((1,000,000,000 + 500,000,000×0.25) × 0.5) = 8e13 ÷ 562,500,000 = 142,222.22…
   *   → 공제 floor 142,222 · 갑 7,857,778 = 8,000,000 − 142,222
   * (H→A 직접 20%만 쓰면 공제 145,454 — 경로합 0.25가 분모에 들어갔음을 이 값이 가른다)
   */
  const input = () =>
    build(
      [gap(), corpRow("H", 20), corpRow("C", 5), byung(75)],
      [
        { id: "H", stake: 20, distributableProfit: 1_000_000_000, owners: [["gap", 50, 10_000_000]] },
        { id: "C", stake: 5, corpOwners: [["H", 100]] },
      ],
      partnersBC(),
      { distributableProfit: 500_000_000 },
    );

  it("공제 142,222 · 갑 7,857,778 (이익 8,000,000 − 공제)", () => {
    const r = calcRelatedCorpGift(input());
    expect(row(r, "갑").indirectGain).toBe(8_000_000);
    expect(row(r, "갑").dividendDeduction).toBe(142_222);
    expect(row(r, "갑").subtotal).toBe(7_857_778);
    expect(r.deemedGiftValue).toBe(7_857_778);
  });

  it("배당이 없으면 M-5와 같은 8,000,000 — 공제만 달라진다", () => {
    const noDividend = build(
      [gap(), corpRow("H", 20), corpRow("C", 5), byung(75)],
      [{ id: "H", stake: 20, distributableProfit: 1_000_000_000, owners: [["gap", 50]] }, { id: "C", stake: 5, corpOwners: [["H", 100]] }],
      partnersBC(),
      { distributableProfit: 500_000_000 },
    );
    expect(calcRelatedCorpGift(noDividend).deemedGiftValue).toBe(8_000_000);
  });

  it("C(상위 법인만 보유한 노드)에는 개인 보유자가 없어 그 법인의 배당가능이익을 쓰지 않는다 — 입력해도 값 불변", () => {
    const withC = input();
    withC.intermediaryCorps[1].distributableProfit = 9_999_999_999;
    expect(calcRelatedCorpGift(withC).deemedGiftValue).toBe(7_857_778);
  });
});

describe("⑭1호 — 「제18항에 따른 간접출자법인인 특수관계법인」은 ⑱ 1·2·3호 모두 + 상위 전용 법인 (related-corp.ts isSec18Partner)", () => {
  /** 기준: M-2 구조(갑 직접 10% · 갑→H 40%(1호) → P 30% → 수혜법인 50%, P는 ⑱3호). 매출처 B 30억(⑭1호 후보) + D 40억(특수관계, 링크 없음) + 비특수 30억 */
  const base = (bCorpId?: string) =>
    build(
      [gap(10), corpRow("P", 50), byung(40)],
      [
        { id: "H", name: "H", stake: 0, owners: [["gap", 40]] },
        { id: "P", stake: 50, corpOwners: [["H", 30]] },
      ],
      [
        { id: "B", name: "B", amount: 3_000_000_000, related: true, ...(bCorpId ? { corpId: bCorpId } : {}) },
        { id: "D", name: "D", amount: 4_000_000_000, related: true },
        { id: "E", name: "E", amount: 3_000_000_000, related: false },
      ],
    );
  // 출자관계별(영 §34의3⑭ 본문): 갑은 직접 10% + 경로 [H→P] 6%(= 40%×30%×50%). 한계보유비율 10% 중 간접 6%를 먼저 차감하므로
  //   경로의 초과분은 0이고 **직접 출자관계에 초과 6%**가 남는다. ⑭1호(P·H에 대한 매출 전액 제외)는 그 경로에만 적용되고
  //   직접 출자관계에는 3호(보유비율 입력 없음 → 0)만 닿는다 → 직접 E=0: 세후 1.6e9 × 초과거래비율 20% × 6% = 19,200,000.
  //   (종전 수증자 단위 적용이면 1호 3,000,000,000이 직접에도 들어가 4,800,000이었다)

  it("⑱3호 개재법인 P에 대한 매출 — ⑭1호는 P를 경유하는 경로[H→P]에만 적용된다: 그 경로는 초과분 0이라 값은 19,200,000 (종전 수증자 단위는 4,800,000)", () => {
    const r = calcRelatedCorpGift(base("P"));
    // 직접 출자관계(대표값)에는 1호가 닿지 않는다
    expect(row(r, "갑").additionalExclusion).toBe(0);
    expect(row(r, "갑").subtotal).toBe(19_200_000);
    const [direct, path] = row(r, "갑").relations!;
    expect(direct).toMatchObject({ kind: "direct", sec14Exclusion: 0, gain: 19_200_000 });
    expect(path).toMatchObject({ kind: "indirect", viaCorpNames: ["H", "P"], sec14Exclusion: 3_000_000_000, gain: 0 });
    expect(path.sec14Items[0]).toMatchObject({ partnerName: "B", appliedClause: 1, appliedAmount: 3_000_000_000 });
    expect(direct.sec14Items[0].candidates[0].notApplied).toContain("경유하지 않습니다");
    expect(direct.sec14Items[0].candidates[0].notApplied).toContain("법령해석과-3700");
    expect(calcRelatedCorpGift(base()).deemedGiftValue).toBe(19_200_000);
  });

  it("수혜법인의 직접 주주가 아닌 «상위 전용 법인» H(⑱1호)에 대한 매출 — 사슬 [H→P]가 H를 포함하므로 그 경로에만 1호 (V-1), 값 19,200,000", () => {
    const r = calcRelatedCorpGift(base("H"));
    expect(row(r, "갑").additionalExclusion).toBe(0);
    expect(row(r, "갑").relations?.[1]).toMatchObject({ kind: "indirect", sec14Exclusion: 3_000_000_000 });
    expect(row(r, "갑").subtotal).toBe(19_200_000);
  });

  it("비⑱ 법인(Z: 갑 20% → 1호 아님·개재 아님)에 대한 매출은 ⑭1호가 아니다 — 가산 0, 값은 링크 없을 때와 같은 16,000,000", () => {
    const zInput = (corpId?: string) =>
      build(
        [gap(15), corpRow("Z", 60), byung(25)],
        [{ id: "Z", stake: 60, owners: [["gap", 20]] }],
        [
          { id: "B", name: "B", amount: 3_000_000_000, related: true, ...(corpId ? { corpId } : {}) },
          { id: "D", name: "D", amount: 4_000_000_000, related: true },
          { id: "E", name: "E", amount: 3_000_000_000, related: false },
        ],
      );
    const linked = calcRelatedCorpGift(zInput("Z"));
    expect(row(linked, "갑").additionalExclusion).toBe(0);
    expect(linked.deemedGiftValue).toBe(16_000_000);
    expect(linked.deemedGiftValue).toBe(calcRelatedCorpGift(zInput()).deemedGiftValue);
    expect(row(linked, "갑").sec14Items?.[0].candidates[0]).toMatchObject({ clause: 1, amount: 0 });
  });
});
