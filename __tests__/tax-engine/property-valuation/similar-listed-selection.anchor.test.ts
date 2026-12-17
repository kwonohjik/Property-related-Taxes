/**
 * 유사상장법인 자동 선정 — 평가심의위원회 운영규정 §19·§20 anchor
 *
 * 교재 [참고 2] 「유형별 유사상장법인 선정방법」 유형 ⓐ~ⓕ(후보는 모두 선정기준 충족) +
 * 사용자 결정 Q-1(규정 순서)·Q-2(동률이면 멈춤)·Q-4(45·46·47·95 소분류 상한) ·
 * 계획서 docs/00-pm/similar-listed-company-selection.plan.md · 설계 docs/02-design/features/similar-listed-company-selection.engine.design.md §4
 */

import { describe, it, expect } from "vitest";
import {
  selectSimilarListedCompanies,
  type SimilarListedCandidate,
  type SimilarListedSelectionTarget,
} from "@/lib/tax-engine/property-valuation/similar-listed-selection";
import {
  calcSimilarListedComparison,
  similarListedInputError,
} from "@/lib/tax-engine/property-valuation/similar-listed-comparison";

const CODE = "26110";
/** 평가대상 — 자산총계 1,000,000 · 매출 1,000,000 · 12개월 · 당기순이익 = 자산 × r */
const target = (roeMillionths: number, over: Partial<SimilarListedSelectionTarget> = {}): SimilarListedSelectionTarget => ({
  industryCode: CODE,
  totalAssets: 1_000_000,
  sales: 1_000_000,
  netIncome: roeMillionths,
  fiscalMonths: 12,
  ...over,
});
const cand = (name: string, roe: string, over: Partial<SimilarListedCandidate> = {}): SimilarListedCandidate => ({
  name,
  industryCode: CODE,
  roe,
  totalAssets: 1_000_000,
  sales: 1_000_000,
  perShareOrdinaryIncome: 100,
  perShareNetAsset: 1_000,
  avgClosingPrice: 5_000,
  generalCriteriaMet: true,
  excludedEntity: false,
  ...over,
});
const names = (r: ReturnType<typeof selectSimilarListedCompanies>) =>
  r.selectedCompanies.map((c) => c.name).sort();
const parse = (s: string) => s.split(" ").map((x) => { const [n, v] = x.split(":"); return cand(n, v); });

describe("교재 [참고 2] 유형 ⓐ~ⓕ", () => {
  const CASES: Array<[string, number, string, string[]]> = [
    ["ⓐ", 60_000, "C:0.11 B:0.10 A:0.08 D:0.05 E:0.03 F:0.02", ["A", "B", "D", "E"]],
    ["ⓑ", 80_000, "A:0.07 B:0.06 C:0.05 D:0.04", ["A", "B"]],
    ["ⓒ", 30_000, "A:0.07 B:0.06 C:0.05 D:0.04", ["C", "D"]],
    ["ⓓ", 50_000, "A:0.08 B:0.07 C:0.06 D:0.04", ["B", "C", "D"]],
    ["ⓔ", 70_000, "A:0.08 B:0.06 C:0.05 D:0.04", ["A", "B", "C"]],
    ["ⓕ", 70_000, "A:0.08 B:0.06", ["A", "B"]],
  ];
  it.each(CASES)("유형 %s", (_label, ni, list, expected) => {
    const r = selectSimilarListedCompanies({ target: target(ni), candidates: parse(list) });
    expect(r.status).toBe("selected");
    expect(r.appliedPrefixLen).toBe(5);
    expect(names(r)).toEqual(expected);
  });

  it("ⓐ 선정 순서 = 자본이익률 내림차순(별지 제4호 작성요령 4) · 상위·하위 순위", () => {
    const r = selectSimilarListedCompanies({ target: target(60_000), candidates: parse("C:0.11 B:0.10 A:0.08 D:0.05 E:0.03 F:0.02") });
    expect(r.selectedCompanies.map((c) => c.name)).toEqual(["B", "A", "D", "E"]);
    const v = Object.fromEntries(r.verdicts.map((x) => [x.name, x]));
    expect([v.A.side, v.A.rank, v.B.rank, v.C.rejectCode]).toEqual(["upper", 1, 2, "rank_out"]);
    expect([v.D.side, v.D.rank, v.F.rejectCode]).toEqual(["lower", 1, "rank_out"]);
    expect(r.target.roeText).toBe("0.060000");
  });
});

describe("Q-1 규정 순서 — 기준으로 먼저 거른다", () => {
  it("C·D 규모 미달 → A·B·E (교재 [참고1] 순서라면 A·B)", () => {
    const cs = parse("A:0.08 B:0.07 C:0.05 D:0.04 E:0.03");
    cs[2].totalAssets = 5_000_001;
    cs[3].sales = 5_000_001;
    const r = selectSimilarListedCompanies({ target: target(60_000), candidates: cs });
    expect(names(r)).toEqual(["A", "B", "E"]);
    expect(r.verdicts[2].rejectCode).toBe("scale_assets");
    expect(r.verdicts[3].rejectCode).toBe("scale_sales");
  });
});

describe("업종 단계 (§20①)", () => {
  it("세세분류 1개 → 세분류 2개면 세분류 · 상위·하위는 그 군집 안에서", () => {
    const r = selectSimilarListedCompanies({
      target: target(60_000),
      candidates: [cand("X", "0.07"), cand("Y", "0.05", { industryCode: "26119" }), cand("Z", "0.08", { industryCode: "26210" })],
    });
    expect(r.appliedPrefixLen).toBe(4);
    expect(r.appliedLevelLabel).toBe("세분류");
    expect(names(r)).toEqual(["X", "Y"]);
    expect(r.verdicts[2].rejectCode).toBe("not_in_level");
  });

  it("소분류·중분류까지 내려간다", () => {
    const r3 = selectSimilarListedCompanies({
      target: target(60_000),
      candidates: [cand("X", "0.07", { industryCode: "26120" }), cand("Y", "0.05", { industryCode: "26190" })],
    });
    expect(r3.appliedPrefixLen).toBe(3);
    const r2 = selectSimilarListedCompanies({
      target: target(60_000),
      candidates: [cand("X", "0.07", { industryCode: "26210" }), cand("Y", "0.05", { industryCode: "26910" }), cand("W", "0.05", { industryCode: "27110" })],
    });
    expect(r2.appliedPrefixLen).toBe(2);
    expect(names(r2)).toEqual(["X", "Y"]);
    expect(r2.verdicts[2].rejectCode).toBe("industry");
  });

  it("가장 넓은 단계에도 1개 → 그 1개 선정(§20① 단서)", () => {
    const r = selectSimilarListedCompanies({
      target: target(60_000),
      candidates: [cand("X", "0.06", { industryCode: "26910" }), cand("Y", "0.05", { industryCode: "27110" })],
    });
    expect(r.status).toBe("selected");
    expect(r.singleSelection).toBe(true);
    expect(r.appliedPrefixLen).toBe(2);
    expect(names(r)).toEqual(["X"]);
  });

  it("0개 → 선정 불가(§18①4호) · throw 없음", () => {
    const r = selectSimilarListedCompanies({ target: target(60_000), candidates: [cand("X", "0.05", { industryCode: "27110" })] });
    expect(r.status).toBe("blocked");
    expect(r.blockedReason).toBe("no_candidate");
    expect(r.blockedMessage).toContain("§18①4호");
    expect(r.selectedCompanies).toEqual([]);
  });
});

describe("Q-4 도·소매 및 소비자용품 수리업 — 소분류 상한", () => {
  it("대상 47110 → 같은 소분류 471만 · 46·472 탈락", () => {
    const r = selectSimilarListedCompanies({
      target: target(60_000, { industryCode: "47110" }),
      candidates: [
        cand("X", "0.07", { industryCode: "47120" }),
        cand("Y", "0.05", { industryCode: "47190" }),
        cand("Z", "0.04", { industryCode: "47220" }),
        cand("W", "0.03", { industryCode: "46110" }),
      ],
    });
    expect(r.capApplied).toBe(true);
    expect(r.unverifiedDivision95).toBe(false);
    expect(r.appliedPrefixLen).toBe(3);
    expect(names(r)).toEqual(["X", "Y"]);
    expect(r.verdicts[2].rejectCode).toBe("industry");
    expect(r.verdicts[3].rejectCode).toBe("industry");
  });

  it("대상 95xxx → 상한 + 확인 필요 표시 · 64110은 상한 없음", () => {
    const r95 = selectSimilarListedCompanies({ target: target(60_000, { industryCode: "95110" }), candidates: [cand("X", "0.07", { industryCode: "95120" })] });
    expect([r95.capApplied, r95.unverifiedDivision95]).toEqual([true, true]);
    const r64 = selectSimilarListedCompanies({ target: target(60_000, { industryCode: "64110" }), candidates: [cand("X", "0.07", { industryCode: "64910" })] });
    expect([r64.capApplied, r64.unverifiedDivision95, r64.status]).toEqual([false, false, "selected"]);
  });
});

describe("규모·일반·제외 기준 (§19)", () => {
  it("5배는 통과 · 5배 + 1원은 탈락(자산·매출 각각)", () => {
    const r = selectSimilarListedCompanies({
      target: target(60_000),
      candidates: [
        cand("A", "0.07", { totalAssets: 5_000_000, sales: 5_000_000 }),
        cand("B", "0.05"),
        cand("C", "0.08", { totalAssets: 5_000_001 }),
        cand("D", "0.04", { sales: 5_000_001 }),
      ],
    });
    expect(names(r)).toEqual(["A", "B"]);
  });

  it("큰 금액도 BigInt로 비교 (5 × 자산이 안전 정수를 넘는 경우)", () => {
    const T = 1_800_000_000_000_000;
    const r = selectSimilarListedCompanies({
      target: target(0, { totalAssets: T, netIncome: 108_000_000_000_000 }),
      candidates: [cand("A", "0.07", { totalAssets: 9_000_000_000_000_000 }), cand("B", "0.05", { totalAssets: 9_000_000_000_000_001 })],
    });
    expect(r.verdicts.map((v) => v.scaleAssetsOk)).toEqual([true, false]);
  });

  it("일반기준 OFF · 제외 법인 · 1주당 경상이익/순자산 0·음수 → 탈락 (제외가 먼저)", () => {
    const r = selectSimilarListedCompanies({
      target: target(60_000),
      candidates: [
        cand("A", "0.07"),
        cand("B", "0.05"),
        cand("C", "0.08", { generalCriteriaMet: false }),
        cand("D", "0.04", { excludedEntity: true, generalCriteriaMet: false }),
        cand("E", "0.03", { perShareOrdinaryIncome: 0 }),
        cand("F", "0.02", { perShareNetAsset: -1 }),
      ],
    });
    expect(names(r)).toEqual(["A", "B"]);
    expect(r.verdicts.slice(2).map((v) => v.rejectCode)).toEqual([
      "general_criteria",
      "excluded_entity",
      "non_positive_metrics",
      "non_positive_metrics",
    ]);
  });
});

describe("자본이익률 환산 (§20④)", () => {
  it("6개월 사업연도: 30,000 ÷ 1,000,000 × 12/6 = 0.06", () => {
    const t = target(30_000, { fiscalMonths: 6 });
    const r = selectSimilarListedCompanies({ target: t, candidates: [cand("A", "0.0601"), cand("B", "0.0599")] });
    expect(r.target.roeText).toBe("0.060000");
    expect(names(r)).toEqual(["A", "B"]);
    const tie = selectSimilarListedCompanies({ target: t, candidates: [cand("A", "0.06"), cand("B", "0.05")] });
    expect(tie.blockedReason).toBe("tie_equal_to_target");
  });

  it("음수 자본이익률도 비교된다", () => {
    const r = selectSimilarListedCompanies({ target: target(-10_000), candidates: [cand("A", "0.01"), cand("B", "-0.02"), cand("C", "-0.03")] });
    expect(r.target.roeText).toBe("-0.010000");
    expect(names(r)).toEqual(["A", "B", "C"]);
  });
});

describe("Q-2 동률이면 자동 선정을 멈춘다", () => {
  it("(가) 평가대상과 같은 값", () => {
    const r = selectSimilarListedCompanies({ target: target(60_000), candidates: parse("A:0.08 B:0.0600 C:0.05") });
    expect(r.status).toBe("blocked");
    expect(r.blockedReason).toBe("tie_equal_to_target");
    expect(r.tiedNames).toEqual(["B"]);
    expect(r.blockedMessage).toContain("직접 입력");
  });

  it("(가) 같은 값이 적용 단계 밖이면 막지 않는다", () => {
    const r = selectSimilarListedCompanies({
      target: target(60_000),
      candidates: [cand("A", "0.08"), cand("B", "0.05"), cand("C", "0.06", { industryCode: "26910" })],
    });
    expect(r.status).toBe("selected");
    expect(names(r)).toEqual(["A", "B"]);
  });

  it("(나) 상위 2번째 자리 동률은 막고, 1·2위 동률·3·4위 동률은 선정", () => {
    const blocked = selectSimilarListedCompanies({ target: target(60_000), candidates: parse("A:0.07 B:0.08 C:0.08 D:0.05") });
    expect(blocked.blockedReason).toBe("tie_at_boundary");
    expect(blocked.tiedNames).toEqual(["B", "C"]);
    expect(blocked.blockedMessage).toContain("상위 2번째");
    const top = selectSimilarListedCompanies({ target: target(60_000), candidates: parse("A:0.07 B:0.07 C:0.09 D:0.05") });
    expect(names(top)).toEqual(["A", "B", "D"]);
    const tail = selectSimilarListedCompanies({ target: target(60_000), candidates: parse("A:0.07 B:0.08 C:0.09 D:0.09 E:0.05") });
    expect(names(tail)).toEqual(["A", "B", "E"]);
  });

  it("(나) 하위도 대칭", () => {
    const r = selectSimilarListedCompanies({ target: target(60_000), candidates: parse("A:0.07 B:0.05 C:0.04 D:0.04") });
    expect(r.blockedReason).toBe("tie_at_boundary");
    expect(r.blockedMessage).toContain("하위 2번째");
  });
});

describe("입력 형식 — throw 없이 blocked", () => {
  const BAD: Array<[string, Partial<SimilarListedCandidate>]> = [
    ["빈 자본이익률", { roe: "" }],
    ["소수 9자리", { roe: "0.123456789" }],
    ["문자", { roe: "abc" }],
    ["업종코드 4자리", { industryCode: "2611" }],
    ["업종코드 문자", { industryCode: "2611A" }],
    ["자산 비정수", { totalAssets: 1.5 }],
  ];
  it.each(BAD)("%s", (_l, over) => {
    const r = selectSimilarListedCompanies({ target: target(60_000), candidates: [cand("A", "0.07", over)] });
    expect(r.blockedReason).toBe("invalid_input");
    expect(r.blockedMessage).toContain("1번째 후보(A)");
  });

  it.each([[0], [13], [6.5]])("월수 %s", (m) => {
    expect(selectSimilarListedCompanies({ target: target(60_000, { fiscalMonths: m }), candidates: [cand("A", "0.07")] }).blockedReason).toBe("invalid_input");
  });

  it("후보 0개·31개 → 오류 · 30개 정상", () => {
    const t = target(60_000);
    expect(selectSimilarListedCompanies({ target: t, candidates: [] }).blockedMessage).toContain("1개 이상 30개 이하");
    const many = Array.from({ length: 31 }, (_, i) => cand(`C${i}`, `0.0${(i % 9) + 1}${i}`));
    expect(selectSimilarListedCompanies({ target: t, candidates: many }).blockedReason).toBe("invalid_input");
    expect(selectSimilarListedCompanies({ target: t, candidates: many.slice(0, 30) }).blockedReason).not.toBe("invalid_input");
  });
});

describe("비교평가 연결 (Q-3)", () => {
  const TEXTBOOK_CANDIDATES = [
    cand("F", "0.07", { avgClosingPrice: 1_957, perShareOrdinaryIncome: 296, perShareNetAsset: 7_506 }),
    cand("I", "0.08", { avgClosingPrice: 725, perShareOrdinaryIncome: 309, perShareNetAsset: 2_881 }),
    cand("J", "0.05", { avgClosingPrice: 6_244, perShareOrdinaryIncome: 3_628, perShareNetAsset: 23_057 }),
    cand("K", "0.04", { avgClosingPrice: 650, perShareOrdinaryIncome: 182, perShareNetAsset: 987 }),
    cand("탈락", "0.11", { avgClosingPrice: undefined }),
  ];
  const input = {
    targetPerShareOrdinaryIncome: 4_205,
    targetPerShareNetAsset: 28_832,
    companies: [],
    selection: { target: target(60_000), candidates: TEXTBOOK_CANDIDATES },
  };

  it("선정된 F·I·J·K로 교재 (4) 사례 값 재현 — 평균 13,152 · 비교평가액 23,065", () => {
    const r = calcSimilarListedComparison(input, { isRealEstateHeavy: false, netAssetValuePerShare: 28_832 });
    expect(r.rows.map((x) => x.name)).toEqual(["I", "F", "J", "K"]);
    expect(r.sum).toBe(52_609);
    expect(r.average).toBe(13_152);
    expect(r.comparisonValue).toBe(23_065);
    expect(r.selection?.status).toBe("selected");
    expect(similarListedInputError(input)).toBeNull();
  });

  it("탈락 후보는 종가가 없어도 통과 · 선정 법인 종가 0은 오류", () => {
    const bad = { ...input, selection: { ...input.selection, candidates: [{ ...TEXTBOOK_CANDIDATES[0], avgClosingPrice: 0 }, ...TEXTBOOK_CANDIDATES.slice(1)] } };
    expect(similarListedInputError(bad)).toContain("(F)의 2개월 종가평균액");
  });

  it("blocked면 rows 없음 · 비교평가액 0 · throw 없음", () => {
    const blocked = { ...input, selection: { target: target(60_000), candidates: parse("A:0.06 B:0.05") } };
    const r = calcSimilarListedComparison(blocked, { isRealEstateHeavy: false, netAssetValuePerShare: 28_832 });
    expect([r.rows.length, r.comparisonValue, r.minimumApplied]).toEqual([0, 0, false]);
    expect(r.selection?.blockedReason).toBe("tie_equal_to_target");
    expect(similarListedInputError(blocked)).toContain("직접 입력");
  });

  it("직접 입력과 자동 선정을 함께 넣으면 오류", () => {
    const both = { ...input, companies: [{ name: "X", avgClosingPrice: 1, perShareOrdinaryIncome: 1, perShareNetAsset: 1 }] };
    expect(similarListedInputError(both)).toContain("함께 쓸 수 없습니다");
  });
});
