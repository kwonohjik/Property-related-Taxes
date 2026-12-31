/**
 * anchor — 다주택 중과 판정 메뉴 P3c: 양도 예정 주택 상세 설명문 `buildSurchargeNarrative` (계획서 §4.5 · F-7).
 *
 * - 단계 배열은 교재 순서이고, 엔진이 가지 않은 ④⑤는 싣지 않는다. 판정이 끝난 단계에 `decisive`.
 * - `headline.warnings`는 전건 `checks`로 간다(코드 없음 경고만 ①의 쉬운 문구로 대신한다).
 * - 문장에 내부 id를 넣지 않는다 — 주택별 서술은 `houseNotes`.
 */
import { describe, it, expect } from "vitest";
import { buildSurchargeNarrative, decisionStageOf } from "@/lib/tax-engine/multi-house-surcharge-narrative";
import { REGION_CODE_MISSING_WARNING } from "@/lib/tax-engine/multi-house-surcharge";
import { runMultiHouseSurchargeStep } from "@/lib/tax-engine/transfer-tax-judgment-steps";
import { resolveHceGeneralHouseAcquisitionDate } from "@/lib/tax-engine/transfer-tax-precalc";
import { loadFallbackTransferRates } from "@/lib/db/tax-rates";
import { parseRatesFromMap } from "@/lib/tax-engine/transfer-tax-helpers";
import { SURCHARGE_TRANSITION_CLAUSE } from "@/lib/tax-engine/legal-codes";
import { CRISIS_ACQ_SOURCES } from "@/lib/tax-engine/legal-codes";
import { formatSmallNewHouseDetail } from "@/lib/tax-engine/multi-house-surcharge-12ho";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import { baseTransferInput } from "../_helpers/mock-rates";

const TD = new Date("2026-09-18"); // 한시 유예(가목) 종료 뒤
const GANGNAM = "1168010100";
const SEOCHO = "1165010100";
const GANGNEUNG = "5115010100";
const ASAN = "4420010100"; // 비조정 · 가액기준
const house = (id: string, regionCode: string | undefined, over: Record<string, unknown> = {}) => ({
  id, acquisitionDate: new Date("2015-01-01"), officialPrice: 500_000_000, region: "capital", regionCode,
  isInherited: false, isLongTermRental: false, isApartment: true, isOfficetel: false, isUnsoldHousing: false, ...over,
});
function input(houses: object[], over: Partial<TransferTaxInput> = {}): TransferTaxInput {
  const transferDate = (over.transferDate as Date | undefined) ?? TD;
  return baseTransferInput({
    transferDate, acquisitionDate: new Date("2015-01-01"), isOneHousehold: true, isRegulatedArea: true,
    householdHousingCount: houses.length, residencePeriodMonths: 0,
    houses: houses as TransferTaxInput["houses"], sellingHouseId: "selling", ...over,
  } as Partial<TransferTaxInput>);
}
function narrate(i: TransferTaxInput) {
  const rates = parseRatesFromMap(loadFallbackTransferRates(i.transferDate));
  const hce = resolveHceGeneralHouseAcquisitionDate(i);
  const headline = runMultiHouseSurchargeStep(i, rates, [], { excluded: false } as never, hce)!;
  return { headline, n: buildSurchargeNarrative(i, rates, headline, hce, { surchargeExclusionByReduction: { excluded: false } as never })! };
}
const ids = (n: ReturnType<typeof narrate>["n"]) => n.steps.map((s) => s.id);
const decisiveOf = (n: ReturnType<typeof narrate>["n"]) => n.steps.filter((s) => s.decisive).map((s) => s.id);
const step = (n: ReturnType<typeof narrate>["n"], id: string) => n.steps.find((s) => s.id === id)!;
const allText = (n: ReturnType<typeof narrate>["n"]) => n.steps.flatMap((s) => [s.verdict, ...s.sentences]).join("\n");

describe("MH-P7 단계 배열 — 판정이 끝난 단계에서 멈춘다", () => {
  it("[NR-1] 비조정 → ①에서 끝 · ④⑤ 없음 · 결론 중과 없음", () => {
    const { n } = narrate(input([house("selling", GANGNEUNG), house("h2", GANGNAM)]));
    expect(n.stage).toBe("not_regulated");
    expect(ids(n)).toEqual(["regulated", "criteria", "count", "conclusion"]);
    expect(decisiveOf(n)).toEqual(["regulated"]);
    expect(step(n, "regulated").verdict).toBe("조정대상지역 아님");
    expect(step(n, "conclusion").verdict).toBe("중과 없음");
  });

  it("[NR-2] 양도 주택 자체가 지방 저가(1호) → ②에서 끝 · 기준시가·한도 숫자 · 코드 없음 확인 필요(내부 필드명 없이)", () => {
    const { n, headline } = narrate(
      input([house("selling", undefined, { region: "non_capital", officialPrice: 200_000_000 }), house("h2", GANGNAM), house("h3", SEOCHO)]),
    );
    expect(n.stage).toBe("self_low_price");
    expect(decisiveOf(n)).toEqual(["criteria"]);
    expect(step(n, "criteria").verdict).toBe("가액기준 — 기준시가 이하");
    expect(step(n, "criteria").sentences.join(" ")).toContain("기준시가(200,000,000)가 한도(300,000,000) 이하");
    // 엔진 경고(내부 필드명)는 ①의 확인 필요로 대신한다 — 구별력: 엔진은 실제로 그 경고를 냈다
    expect(headline.warnings).toContain(REGION_CODE_MISSING_WARNING);
    expect(n.checks).not.toContain(REGION_CODE_MISSING_WARNING);
    expect(n.checks.some((c) => c.includes("주소(법정동코드)가 입력되지 않아"))).toBe(true);
  });

  it("[NR-3] 1주택 → ③에서 끝", () => {
    const { n } = narrate(input([house("selling", GANGNAM)]));
    expect(n.stage).toBe("one_house_or_less");
    expect(decisiveOf(n)).toEqual(["count"]);
    expect(ids(n)).not.toContain("exclusion");
  });

  it("[NR-4] 2주택 중과(유예 종료 뒤) → ⑥에서 끝 · 배제 「해당 없음」도 서술 · 유예 미해당 서술 · +20%p", () => {
    const { n } = narrate(input([house("selling", GANGNAM), house("h2", SEOCHO)]));
    expect(n.stage).toBe("surcharged");
    expect(ids(n)).toEqual(["regulated", "criteria", "count", "exclusion", "suspension", "conclusion"]);
    expect(decisiveOf(n)).toEqual(["conclusion"]);
    expect(step(n, "exclusion").sentences).toContain("검토한 중과 배제 사유 중 해당하는 것이 없습니다.");
    expect(step(n, "suspension").verdict).toBe("해당 없음");
    expect(step(n, "conclusion").verdict).toBe("2주택 중과(기본세율 +20%p)");
  });

  it("[NR-5] 3주택 중과 → +30%p", () => {
    const { n } = narrate(input([house("selling", GANGNAM), house("h2", SEOCHO), house("h3", GANGNAM)]));
    expect(step(n, "conclusion").verdict).toBe("3주택 이상 중과(기본세율 +30%p)");
  });

  it("[NR-6] 배제(문화유산) → ④에서 끝 · 엔진 detail을 그대로 · ⑤ 없음", () => {
    const { n, headline } = narrate(input([house("selling", GANGNAM, { isCulturalHeritage: true }), house("h2", SEOCHO)]));
    expect(n.stage).toBe("excluded");
    expect(decisiveOf(n)).toEqual(["exclusion"]);
    expect(ids(n)).not.toContain("suspension");
    expect(step(n, "exclusion").sentences[0]).toBe(`${headline.exclusionReasons[0].detail}.`);
    expect(step(n, "exclusion").verdict).toBe("배제");
  });

  it("[NR-7] 3주택 유일한 일반주택(10호) → ④에서 끝 · 다른 주택별 사유는 houseNotes", () => {
    const { n } = narrate(
      input([house("selling", GANGNAM), house("h2", SEOCHO, { isCulturalHeritage: true }), house("h3", GANGNAM, { isCulturalHeritage: true })]),
    );
    expect(n.stage).toBe("only_one_remaining");
    expect(decisiveOf(n)).toEqual(["exclusion"]);
    expect(step(n, "exclusion").houseNotes.map((h) => h.houseId).sort()).toEqual(["h2", "h3"]);
  });

  it("[NR-8] 한시 유예(가목) → ⑤에서 끝 · 가목 근거(주택 2 세대 — §167의10①12의2 하나 · R-c01-05)", () => {
    const { n } = narrate(input([house("selling", GANGNAM), house("h2", SEOCHO)], { transferDate: new Date("2024-03-01") }));
    expect(n.stage).toBe("suspended");
    expect(decisiveOf(n)).toEqual(["suspension"]);
    // MHS2612-MS-39 D-10 — 2024-03-01 양도는 목 신설(2026-02-27) 전이라 호만 적는다.
    expect(step(n, "suspension").basis).toEqual([SURCHARGE_TRANSITION_CLAUSE.TWO_HOUSE]);
    expect(step(n, "conclusion").verdict).toBe("중과 없음");
  });

  it("[NR-9] 위기 취득(2009.3.16.~2012.12.31.) → 중과 대상이지만 세율 가산 없음", () => {
    const { n, headline } = narrate(
      input([house("selling", GANGNAM, { acquisitionDate: new Date("2010-06-01") }), house("h2", SEOCHO)], {
        acquisitionDate: new Date("2010-06-01"),
      }),
    );
    expect(headline.rateSurchargeStatutoryExcluded).toBe(true);
    expect(step(n, "conclusion").verdict).toBe("2주택 중과 대상 — 세율 가산 없음");
    expect(step(n, "suspension").verdict).toBe("취득 시기 특례 — 세율 가산 없음");
  });

  it("[NR-10] 단계 판별은 decisionStageOf와 같다", () => {
    const { n, headline } = narrate(input([house("selling", GANGNAM), house("h2", SEOCHO)]));
    expect(n.stage).toBe(decisionStageOf(headline));
  });
});

describe("F-7 판정하지 못한 사실 — warnings 전건", () => {
  it("[NC-1] 3호 부득이 사유 주택의 취득 당시 기준시가 없음 → 그 경고가 checks에 · ④에 안내 문장", () => {
    const { n, headline } = narrate(input([house("selling", GANGNAM), house("h2", SEOCHO, { isUnavoidableReason: true })]));
    expect(headline.warnings.length).toBeGreaterThan(0); // 구별력
    for (const w of headline.warnings) expect(n.checks).toContain(w);
    expect(step(n, "exclusion").sentences).toContain("판정에 쓰지 못한 사실은 「확인 필요」에 적었습니다.");
  });

  it("[NC-2] 주택 수 산입 제외 주택은 houseNotes(id)로 · 문장에는 내부 id가 없다", () => {
    const { n } = narrate(
      input([house("selling", GANGNAM), house("h2", SEOCHO), house("h3", ASAN, { region: "non_capital", officialPrice: 200_000_000 })]),
    );
    expect(step(n, "count").houseNotes.map((h) => h.houseId)).toEqual(["h3"]);
    // MHS2612-MS-53 — 가액기준 저가 문구도 같은 시료에서 고정
    expect(step(n, "count").houseNotes.map((h) => h.text)).toContain("가액기준 지역 · 양도 당시 기준시가 200,000,000 (300,000,000 이하)");
    expect(allText(n)).not.toMatch(/\b(selling|h2|h3)\b/);
  });
});

// MHS2612-MS-53 — count detail 문구: 내부 열거값(VALUE)·닫히지 않은 괄호·「?㎡」 제거
// MHS2612-MS-05 — detail에 준공일·준공 후 미분양을 더했다(ND-2·ND-5·ND-6 기대 문구 갱신 — smallNew 시료는 준공일 2024-03-01)
describe("MHS2612-MS-53 count detail 문구", () => {
  const GWACHEON = "4129010100";
  const POSEUNG = "4122025621"; // 평택 포승읍 — 수도권 읍·면(가액기준)
  const countNotes = (n: ReturnType<typeof narrate>["n"]) => step(n, "count").houseNotes.map((h) => h.text);
  const smallNew = (id: string, over: Record<string, unknown> = {}) =>
    house(id, SEOCHO, {
      acquisitionDate: new Date("2024-03-01"), completionDate: new Date("2024-03-01"), isApartment: false,
      exclusiveArea: 59, acquisitionPrice: 500_000_000, ...over,
    });
  const balanced = (t: string) => (t.match(/\(/g) ?? []).length === (t.match(/\)/g) ?? []).length;
  const allTexts = (n: ReturnType<typeof narrate>["n"]) =>
    n.steps.flatMap((s) => [...s.sentences, ...s.houseNotes.map((h) => h.text)]).concat(n.checks);

  it("[ND-1] 가액기준 저가주택 → 「가액기준 지역 · 양도 당시 기준시가 …」 · VALUE 노출 없음", () => {
    const { n } = narrate(
      input([house("selling", GWACHEON), house("h2", POSEUNG, { region: "non_capital", officialPrice: 200_000_000 }), house("h3", GANGNAM)], {
        transferDate: new Date("2021-06-01"),
      }),
    );
    expect(countNotes(n)).toContain("가액기준 지역 · 양도 당시 기준시가 200,000,000 (300,000,000 이하)");
    expect(countNotes(n).join("\n")).not.toMatch(/VALUE|지방\(/);
  });

  it("[ND-2] 소형 신축 특례 → 괄호가 닫힌다 · 전용·취득가", () => {
    const { n } = narrate(input([house("selling", GANGNAM), smallNew("h2")], { transferDate: new Date("2025-06-01") }));
    expect(countNotes(n)).toContain("소형 신축/미분양 특례 (전용 59㎡, 취득가 500,000,000, 준공일 2024-03-01)");
  });

  it("[ND-3] 면적 없음 → houseNotes에 「?㎡」·「undefined」가 없다 (특례 성립은 단언하지 않는다 — P-11-d)", () => {
    const { n } = narrate(input([house("selling", GANGNAM), smallNew("h2", { exclusiveArea: undefined })], { transferDate: new Date("2025-06-01") }));
    expect(countNotes(n).join("\n")).not.toMatch(/\?㎡|undefined/);
  });

  it("[ND-6] 양도 주택이 소형 신축 → exclusion backstop의 exclusionReasons detail에 전용·취득가", () => {
    const { n, headline } = narrate(input([smallNew("selling"), house("h2", GANGNAM), house("h3", GANGNAM)], { transferDate: new Date("2025-06-01") }));
    // SR1225-100 — 배제 쪽 문장에만 근거(12호 양도 주택을 뺀 2주택 → §167의10①12호)
    const detail = "소형 신축/미분양 특례 (전용 59㎡, 취득가 500,000,000, 준공일 2024-03-01) — 중과 배제 (소득세법 시행령 §167의10①12호)";
    expect(headline.exclusionReasons.map((e) => e.detail)).toEqual([detail]);
    expect(step(n, "exclusion").sentences[0]).toBe(`${detail}.`);
  });

  it("[ND-4 가드] 모든 단계 문장·houseNotes·checks의 괄호 짝 · 내부 표지 없음", () => {
    const samples = [
      narrate(input([house("selling", GWACHEON), house("h2", POSEUNG, { region: "non_capital", officialPrice: 200_000_000 }), house("h3", GANGNAM)], { transferDate: new Date("2021-06-01") })),
      narrate(input([house("selling", GANGNAM), smallNew("h2")], { transferDate: new Date("2025-06-01") })),
      narrate(input([house("selling", GANGNAM), smallNew("h2", { exclusiveArea: undefined })], { transferDate: new Date("2025-06-01") })),
      narrate(input([smallNew("selling"), house("h2", GANGNAM), house("h3", GANGNAM)], { transferDate: new Date("2025-06-01") })),
      narrate(input([house("selling", GANGNAM), house("h2", SEOCHO), house("h3", ASAN, { region: "non_capital", officialPrice: 200_000_000 })])),
    ];
    for (const { n, headline } of samples) {
      for (const t of [...allTexts(n), ...headline.excludedHouses.map((e) => e.detail), ...headline.exclusionReasons.map((e) => e.detail)]) {
        expect(balanced(t), t).toBe(true);
        expect(t).not.toMatch(/VALUE|REGION|\?㎡|undefined/);
      }
    }
  });

  it("[ND-5] formatSmallNewHouseDetail 직접 호출", () => {
    expect(formatSmallNewHouseDetail(smallNew("h2") as never)).toBe("소형 신축/미분양 특례 (전용 59㎡, 취득가 500,000,000, 준공일 2024-03-01)");
  });
});

// MHS2612-MS-43 (Q-4) — 「1세대 아님」 선언 + 중과일 때, 같은 입력을 1세대로 다시 판정(반사실)해 중과가 아니게 되면 그 배제 사유를 적는다. 결론은 바꾸지 않는다.
describe("MHS2612-MS-43 1세대 아님 반사실 설명 (NR-Q4)", () => {
  const PREFIX = "1세대가 아니라고 선택해 적용하지 않은 중과 배제: ";
  const ON_OFF = (houses: object[], over: Partial<TransferTaxInput> = {}) => ({
    on: narrate(input(houses, { ...over, isOneHousehold: true })),
    off: narrate(input(houses, { ...over, isOneHousehold: false })),
  });
  const q4Sentences = (n: ReturnType<typeof narrate>["n"]) => step(n, "exclusion")?.sentences.filter((t) => t.startsWith(PREFIX)) ?? [];
  const FALLBACK = "1세대가 아니라고 선택해 1세대를 전제로 한 규정을 적용하지 않았습니다 — 1세대로 판정하면 다주택 중과 대상이 아닙니다.";
  const noQ4 = (n: ReturnType<typeof narrate>["n"]) => {
    expect(allText(n)).not.toContain(PREFIX);
    expect(allText(n)).not.toContain(FALLBACK);
  };
  /** 같은 입력을 1세대 ON으로 판정한 배제 사유 detail — 호를 문자열로 다시 적지 않는다 */
  const expectQ4 = (houses: object[], over: Partial<TransferTaxInput>, clauseText: string) => {
    const { on, off } = ON_OFF(houses, over);
    expect(on.headline.surchargeType).toBe("none"); // 구별력 — ON은 배제
    expect(off.n.stage).toBe("surcharged");
    const cf = on.headline.exclusionReasons[0].detail;
    expect(cf).toContain(clauseText);
    expect(q4Sentences(off.n)).toEqual([`${PREFIX}${cf}.`]);
    expect(step(off.n, "exclusion").basis).toEqual([]);
    // 결론 불변 — 1세대 ON이 아니라 OFF의 수정 전 값(중과)
    expect(off.headline.surchargeType).not.toBe("none");
    expect(step(off.n, "conclusion").verdict).toMatch(/중과\(기본세율 \+\d+%p\)/);
    return { on, off };
  };
  const tth = (prev: string, next: string) => ({ temporaryTwoHouse: { previousAcquisitionDate: new Date(prev), newAcquisitionDate: new Date(next) } } as Partial<TransferTaxInput>);
  const two = (nextAcq: string) => [house("selling", GANGNAM), house("h2", SEOCHO, { acquisitionDate: new Date(nextAcq), acquisitionOrigin: "general" })];

  it("[NR-Q4-1] 일시적 2주택 · 양도 2026-09-18 → 15호·§155① 문장 (ON 짝은 문장 없음)", () => {
    const { on } = expectQ4(two("2025-12-01"), tth("2015-01-01", "2025-12-01"), "§167의10①15호");
    noQ4(on.n);
  });
  it("[NR-Q4-2] 일시적 2주택 · 양도 2021-06-01 → 구 8호 문장(「의제」 문구 아님 — L04)", () => {
    expectQ4(two("2020-12-01"), { ...tth("2015-01-01", "2020-12-01"), transferDate: new Date("2021-06-01") }, "§167의10①8호");
  });
  const merge = (marriageDate: string, transferDate: string) => ({
    houses: [house("selling", GANGNAM, { mergeOrigin: "seller_side" }), house("h2", SEOCHO, { mergeOrigin: "counterpart_side" })],
    over: { marriageMerge: { marriageDate: new Date(marriageDate) }, isFirstTransferredInMerge: true, transferDate: new Date(transferDate) } as Partial<TransferTaxInput>,
  });
  it("[NR-Q4-3] 혼인 합가 2주택 · 양도 2021-06-01 → 구 6호 문장", () => {
    const m = merge("2020-01-01", "2021-06-01");
    expectQ4(m.houses, m.over, "§167의10①6호");
  });
  it("[NR-Q4-4] 혼인 합가 2주택 · 양도 2026-09-18 → 15호·§155⑤ 문장", () => {
    const m = merge("2022-01-01", "2026-09-18");
    expectQ4(m.houses, m.over, "§155⑤");
  });
  const right = (id: string, over: Record<string, unknown> = {}) => ({
    id, type: "redevelopment_right", acquisitionDate: new Date("2025-01-01"), region: "capital", ...over,
  });
  it("[NR-Q4-5] 주택 1 + 입주권 1 (2025-01-01 취득) · 양도 2026-09-18 → §167의11①13호 문장", () => {
    expectQ4([house("selling", GANGNAM)], { presaleRights: [right("r1")] as never }, "§167의11①13호");
  });
  const negative = (houses: object[], over: Partial<TransferTaxInput> = {}) => {
    const { on, off } = ON_OFF(houses, over);
    noQ4(off.n);
    return { on, off };
  };
  it("[NR-Q4-6·7] 의제 후보 없는 2·3주택 OFF → 반사실도 중과 — 문장 없음", () => {
    expect(negative([house("selling", GANGNAM), house("h2", SEOCHO)]).off.n.stage).toBe("surcharged");
    expect(negative([house("selling", GANGNAM), house("h2", SEOCHO), house("h3", GANGNAM)]).off.n.stage).toBe("surcharged");
  });
  it("[NR-Q4-8] 한시 유예 OFF → 반사실을 돌리지 않는다 — 문장 없음", () => {
    expect(negative([house("selling", GANGNAM), house("h2", SEOCHO)], { transferDate: new Date("2024-06-01") }).off.n.stage).toBe("suspended");
  });
  it("[NR-Q4-9] 위기 취득 OFF → 반사실도 중과(세율 가산 없음) — 문장 없음 · 결론 그대로", () => {
    const { off } = negative([house("selling", GANGNAM, { acquisitionDate: new Date("2010-01-01") }), house("h2", SEOCHO)], { acquisitionDate: new Date("2010-01-01") });
    expect(step(off.n, "conclusion").verdict).toBe("2주택 중과 대상 — 세율 가산 없음");
  });
  it("[NR-Q4-10·11·12] 입주권 OFF — 2019 취득(2주택·3주택) · 2021 양도는 반사실도 중과 — 문장 없음", () => {
    const r19 = { presaleRights: [right("r1", { acquisitionDate: new Date("2019-01-01") })] as never };
    negative([house("selling", GANGNAM)], r19);
    negative([house("selling", GANGNAM), house("h2", SEOCHO)], r19);
    negative([house("selling", GANGNAM)], { ...r19, transferDate: new Date("2021-06-01") });
  });
  it("[NR-Q4-13] 비조정 OFF → exclusion 단계 없음 · 문장 없음", () => {
    const { off } = negative([house("selling", GANGNEUNG), house("h2", GANGNAM)]);
    expect(ids(off.n)).not.toContain("exclusion");
  });
  // MHS2612-MS-43 · P-12-V12 — 배제 사유가 0건인데 1세대 OFF만으로 중과가 되는 도달 시료(실측): §155⑳ 시나리오 B 성립 카드(918 제외 호)는
  // 1세대 ON에서는 카드 행을 더하지 않아(R2) 주택 1채 → 중과 아님, OFF에서는 R5가 행을 더해 2주택 중과다. 반사실에 배제 사유가 없어도 설명이 있어야 한다.
  it("[NR-Q4-15] ⑳ B 성립 카드(918 제외 호) · 1세대 OFF → 배제 사유 0건 — 대체 문장 1개 · basis []", () => {
    const D = (x: string) => new Date(x);
    const rhe = {
      applyException: true, scenario: "B", priorRentalExemptionHistory: "none",
      rentalUnits: [{
        businessRegistrationDate: D("2019-03-01"), rentalRegistrationDate: D("2019-03-01"), rentalCategory: "long_general", rentalAcquisitionType: "purchase",
        isApartment: false, region: "seoul-metro", regionCode: GANGNAM, standardPriceAtRentalStart: 250_000_000, acquisitionOfficialPrice: 250_000_000,
        isNationalSizeHousing: true, hasMinimum2Units: true, rentalMonths: 80, requirementsConfirmed: true, rentalAutoTermination: false, isExcluded918Rule: true,
      }],
      priorResidenceTransferDate: D("2016-08-25"), standardPriceAtAcquisition: 300_000_000, standardPriceAtPriorTransfer: 450_000_000,
      standardPriceAtTransfer: 500_000_000, postRegistrationResidenceMonths: 30, wasRegisteredRentalOrChildcare: true,
    };
    const over = { transferDate: new Date("2026-08-01"), rentalHousingException: rhe, residencePeriodMonths: 30, householdHousingCount: 2 } as Partial<TransferTaxInput>;
    const { on, off } = ON_OFF([house("selling", GANGNAM)], over);
    expect(on.headline.surchargeType).toBe("none"); // 구별력 — ON은 카드 행 없이 주택 1채
    expect(off.headline.exclusionReasons).toHaveLength(0);
    expect(off.n.stage).toBe("surcharged");
    expect(step(off.n, "exclusion").sentences.filter((t) => t === FALLBACK)).toEqual([FALLBACK]);
    expect(q4Sentences(off.n)).toEqual([]); // 사유 문장(PREFIX)과 겹치지 않는다
    expect(step(off.n, "exclusion").basis).toEqual([]);
    expect(allText(on.n)).not.toContain(FALLBACK);
  });
  it("[NR-Q4-14] 문화유산 OFF → 반사실을 돌리지 않는다(excluded) — 1세대 문장 없음", () => {
    const { off } = negative([house("selling", GANGNAM, { isCulturalHeritage: true }), house("h2", SEOCHO)]);
    expect(off.n.stage).toBe("excluded");
    expect(step(off.n, "exclusion").sentences[0]).toBe("국가유산(문화재) 주택 (소득세법 시행령 §167의10①2호)."); // SR1225-100 — 2주택은 §167의3①6호 준용
  });
});

// MHS2612-MS-76 — 지구 한정 동(매탄) 양도 주택의 설명문 확인 필요. 문장은 `districtOnlyUnansweredCheck` 하나(표 ⑤ S6과 같은 leaf).
describe("NR-20 지구 한정 동 미응답 확인 필요 (MHS2612-MS-76)", () => {
  const MAETAN = "4111710100";
  const at2019 = (inDistrict: boolean | undefined) =>
    narrate(
      input(
        [house("selling", MAETAN, inDistrict === undefined ? {} : { inDesignatedDistrict: inDistrict }), house("h2", GANGNAM)],
        { transferDate: new Date("2019-06-01") },
      ),
    );
  it("[NR-20] 미응답 → checks에 「지구 안인지 답하지 않아」 · 선언(true/false)이면 지구 문장 없음", () => {
    expect(at2019(undefined).n.checks.join("\n")).toContain("지구 안인지 답하지 않아");
    for (const v of [true, false]) expect(at2019(v).n.checks.join("\n")).not.toContain("지구 안인지 답하지 않아");
  });
});

// MHS2612-MS-51 (P-11-b E-4) — 주소 없는 양도 주택: 판정 메뉴에 없는 「입력하신 지역 구분」으로 정했다고 말하지 않는다.
describe("NC-3~5 주소 없는 양도 주택 문구 (MHS2612-MS-51)", () => {
  const noCode = (region: "capital" | "non_capital") =>
    narrate(input([house("selling", undefined, { region, officialPrice: 500_000_000 }), house("h2", GANGNAM)], { transferDate: new Date("2021-06-01") }));
  it("[NC-3] region=capital → 「지역기준(수도권·광역시 등)으로 보았습니다」 · 「입력하신 지역 구분」 없음 · 읍·면·군 확인 필요", () => {
    const { n } = noCode("capital");
    expect(n.stage).toBe("surcharged"); // 구별력 — 결론 불변
    const s = step(n, "criteria").sentences[0];
    expect(s).toContain("지역기준(수도권·광역시 등)으로 보았습니다");
    expect(s).not.toContain("입력하신");
    expect(n.checks.join("\n")).not.toContain("입력하신 지역 구분");
    expect(n.checks.join("\n")).toContain("읍·면·군 지역이면 가액기준일 수 있으니");
    expect(n.checks.join("\n")).not.toContain("동 지역이면 지역기준");
  });
  it("[NC-4] region=non_capital → 「가액기준(그 밖의 지역)으로 보았습니다」 · 동 지역이면 지역기준 확인 필요", () => {
    const { n } = noCode("non_capital");
    expect(step(n, "criteria").sentences[0]).toContain("가액기준(그 밖의 지역)으로 보았습니다");
    expect(n.checks.join("\n")).toContain("수도권·광역시·특별자치시의 동 지역이면 지역기준이라 주택 수에 산입됩니다");
    expect(n.checks.join("\n")).not.toContain("읍·면·군 지역이면");
    expect(n.checks.join("\n")).not.toContain("입력하신 지역 구분");
  });
  it("[NC-5] 회귀 — ① 문장 「입력하신 조정대상지역 여부」는 그대로", () => {
    expect(step(noCode("capital").n, "regulated").sentences.join(" ")).toContain("입력하신 조정대상지역 여부");
  });
});

// MHS2612-MS-54 (P-11-b E-5) — 나목 유예 문장: 2026-05-09는 허가 「신청」에만 걸리고, 05-10 이후 계약이면 절대기한이라는 사실을 밝힌다.
describe("NP-1~7 나목 유예 문장 (MHS2612-MS-54)", () => {
  const MAPO = "1144010100";
  const na = (selling: object, h2: object, contract: string, transfer: string) =>
    narrate(
      input([selling, h2], {
        transferDate: new Date(transfer),
        gracePeriod: { contractDate: new Date(contract), isLandPermitTarget: true, permitApplicationDate: new Date("2026-05-01"), permitGranted: true, depositReceiptConfirmed: true } as never,
      }),
    );
  const mapo = (contract: string, transfer: string) => na(house("selling", MAPO), house("h2", SEOCHO), contract, transfer);
  const suspension = (n: ReturnType<typeof narrate>["n"]) => step(n, "suspension").sentences.join(" ");
  it("[NP-1] 계약 06-01 · 양도 10-01 → 신청에만 날짜 · 절대기한 문장(2026-05-10 이후 · 2026-11-09)", () => {
    const { n, headline } = mapo("2026-06-01", "2026-10-01");
    expect(headline.surchargeSuspensionBasis).toBe("na");
    expect(ymdOf(headline.surchargeSuspensionDeadline)).toBe("2026-11-09");
    const t = suspension(n);
    expect(t).toContain("2026-05-09까지 토지거래허가를 신청");
    expect(t).not.toContain("신청하고 계약한 뒤");
    expect(t).toContain("2026-05-10 이후");
    expect(t).toContain("2026-11-09");
  });
  it("[NP-2] 계약 04-10 · 양도 08-01 → 절대기한 문장 없음 · 기한 2026-10-12", () => {
    const { n, headline } = mapo("2026-04-10", "2026-08-01");
    expect(ymdOf(headline.surchargeSuspensionDeadline)).toBe("2026-10-12");
    expect(suspension(n)).not.toContain("2026-05-10 이후");
  });
  it("[NP-3] 경계 계약 05-09 → 절대기한 문장 없음 · 기한 2026-11-09", () => {
    const { n, headline } = mapo("2026-05-09", "2026-10-01");
    expect(ymdOf(headline.surchargeSuspensionDeadline)).toBe("2026-11-09");
    expect(suspension(n)).not.toContain("2026-05-10 이후");
  });
  it("[NP-4] 경계 계약 05-10 → 절대기한 문장 있음 · 기한 2026-11-09", () => {
    const { n, headline } = mapo("2026-05-10", "2026-10-01");
    expect(ymdOf(headline.surchargeSuspensionDeadline)).toBe("2026-11-09");
    expect(suspension(n)).toContain("2026-05-10 이후");
  });
  it("[NP-5] 양도 11-20(기한 뒤) → 중과 · 유예 단계 「해당하지 않습니다」 그대로", () => {
    const { n } = mapo("2026-06-01", "2026-11-20");
    expect(n.stage).toBe("surcharged");
    expect(suspension(n)).toContain("해당하지 않습니다");
  });
  it("[NP-7] 4개월 지역(강남 양도) 계약 06-01 · 양도 08-01 → 기한 2026-09-09 — 문장에 2026-09-09, 2026-11-09 없음", () => {
    const { n, headline } = na(house("selling", GANGNAM), house("h2", SEOCHO), "2026-06-01", "2026-08-01");
    expect(ymdOf(headline.surchargeSuspensionDeadline)).toBe("2026-09-09");
    const t = suspension(n);
    expect(t).toContain("2026-05-10 이후");
    expect(t).toContain("2026-09-09");
    expect(t).not.toContain("2026-11-09");
  });
  it("[NP-8] 절대기한 문장(NP-1·NP-4 시료) · 모든 단계 문장 괄호 짝 · 「나목 4)」 표기 없음 (ND-4 가드 확장)", () => {
    const balanced = (t: string) => (t.match(/\(/g) ?? []).length === (t.match(/\)/g) ?? []).length;
    for (const c of ["2026-06-01", "2026-05-10"]) {
      const { n } = mapo(c, "2026-10-01");
      const texts = n.steps.flatMap((s) => [...s.sentences, ...s.houseNotes.map((h) => h.text)]).concat(n.checks);
      for (const t of texts) expect(balanced(t), t).toBe(true);
      expect(suspension(n)).toContain("절대기한");
      expect(texts.join("\n")).not.toMatch(/나목 4\)/);
    }
  });
  it("[NP-7b] 같은 시료 양도 09-20 → 중과 그대로", () => {
    expect(na(house("selling", GANGNAM), house("h2", SEOCHO), "2026-06-01", "2026-09-20").n.stage).toBe("surcharged");
  });
});
describe("NX-1~5 위기 취득 특례 근거 표기 (MHS2612-C37 · P-11-a2)", () => {
  const crisis = (transferDate: string, acq = "2010-06-01") =>
    narrate(input([house("selling", GANGNAM, { acquisitionDate: new Date(acq) }), house("h2", SEOCHO)], { transferDate: new Date(transferDate), acquisitionDate: new Date(acq) }));
  const SRC = [CRISIS_ACQ_SOURCES.ADDENDUM, CRISIS_ACQ_SOURCES.RULING];
  it("[NX-1] 2021-06-01 — ⑤ basis 비고 sources=[부칙, 해석]", () => {
    const { n, headline } = crisis("2021-06-01");
    expect(headline.rateSurchargeStatutoryExcluded).toBe(true);
    expect(step(n, "suspension").basis).toEqual([]);
    expect(step(n, "suspension").sources).toEqual(SRC);
  });
  it("[NX-2] 2024-03-01(유예 창) — sources만 단언(basis·문장은 시기 조문 확인 필요라 단언하지 않는다)", () => {
    expect(step(crisis("2024-03-01").n, "suspension").sources).toEqual(SRC);
  });
  it("[NX-3] 2026-06-01 — basis 그대로 · sources 부착", () => {
    const { n } = crisis("2026-06-01");
    expect(step(n, "suspension").basis.length).toBeGreaterThan(0);
    expect(step(n, "suspension").basis).not.toContain(CRISIS_ACQ_SOURCES.ADDENDUM);
    expect(step(n, "suspension").sources).toEqual(SRC);
  });
  it("[NX-4] 대조 — 2015 취득 · 위기 취득 아님 → sources 없음", () => {
    const { n, headline } = crisis("2026-09-18", "2015-01-01");
    expect(headline.rateSurchargeStatutoryExcluded).toBeFalsy();
    expect(n.steps.flatMap((s) => s.sources)).not.toContain(CRISIS_ACQ_SOURCES.ADDENDUM);
    expect(step(n, "suspension").sources).toEqual([]);
  });
  it("[NX-5] 회귀 — 문장 「따로 판단합니다」 유지 · 상수에 법률 번호 괄호 없음 · RULING에 일자", () => {
    for (const td of ["2021-06-01", "2024-03-01", "2026-06-01"]) {
      expect(step(crisis(td).n, "suspension").sentences.join("")).toContain("장기보유특별공제 배제 여부는 따로 판단합니다");
    }
    expect(CRISIS_ACQ_SOURCES.RULING).toContain("(2023.12.26.)");
    expect(`${CRISIS_ACQ_SOURCES.ADDENDUM}${CRISIS_ACQ_SOURCES.RULING}`).not.toMatch(/법률 제\d+호/);
  });
});
function ymdOf(d: Date | undefined): string | undefined {
  return d ? d.toISOString().slice(0, 10) : undefined;
}
