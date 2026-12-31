/**
 * 표2 **대상 판정**(거주 2년)이 읽는 거주 개월은 한 leaf다 — `resolveTable2SubjectBaseResidenceMonths` (결정 #38-9).
 * 비과세 거주요건 값(`resolveExemptionRequirementResidenceMonths`)에서 원조합원의 헐린 주택 거주(§154⑧1호 — 대법원 2025두34147)만 뺀 값이다.
 *
 * 증여 전 동일세대 거주 개월을 표2 대상 판정에 통산하므로(사전-2025-법규재산-0506), 대상 판정 호출부가 하나라도 옛 값
 * (`resolveExemptionResidenceMonths` · `residencePeriodMonths`)을 읽으면 같은 입력에 경로별로 표2 여부가 갈린다 —
 * 부수토지 카드 · §98의2 특칙 · 직전거주주택보유주택 고지가 그 경로다. 호출부 전수를 정적으로 고정한다(술어 사본 금지).
 *
 * 공제율 거주분(`residenceYears`)은 통산 leaf가 아니라 본인 거주(`residencePeriodMonths`)를 읽는다 — 아래 짝이 그 분리를 고정한다. 여기에 배우자
 * 이월과세를 적용한 계산(시나리오 A)의 증여 전 거주만 더한다(`resolveRateResidenceMonths` · 사전-2022-법규재산-0523).
 *
 * 4289(서면-2025-법규재산-4289): 분리취득 split 분기(`transfer-tax-lthd.ts` 일반 경로)와 §98의2 특칙(`transfer-tax-lthd-982-step.ts`)은 같은 값에 건물 증여 전 동일세대 거주
 * 개월을 더한 `resolveTable2SubjectResidenceMonths`를 읽는다(그 함수가 `resolveExemptionRequirementResidenceMonths`를 감싼다 — 대상 판정에만 더한다).
 * 함께 양도한 부수토지 카드도 같은 함수를 읽는다 — 짝 주택이 배우자 이월과세를 적용했으면 그 주택의 증여 전 거주를 함께 더한다(0523). 4289 입력은 이 카드에 올 수 없다.
 * 호출부가 **같이** 읽어야 하므로 그 수도 고정한다. 비과세 거주요건·§155⑳ 소비처(`rental-housing-judge`·`exemption-holding`·`rental-housing-step`)는 비과세 거주요건 leaf 그대로다.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolveRateResidenceMonths } from "@/lib/tax-engine/one-house/spouse-carryover-residence";

const SITES: { file: string; count: number; /** 그중 4289 새 개월을 더하는 leaf를 읽는 곳 */ table2Subject: number }[] = [
  { file: "lib/tax-engine/transfer-tax-lthd.ts", count: 2, table2Subject: 2 }, // 부수토지 카드(짝 주택의 배우자 이월과세 몫) · 일반 경로(L-2·L-3·용도변경 공유 — 4289 개월)
  { file: "lib/tax-engine/transfer-tax-lthd-982-step.ts", count: 1, table2Subject: 1 },
  { file: "lib/tax-engine/transfer-tax-rental-housing-judge.ts", count: 1, table2Subject: 0 },
];

/** 주석을 뺀 코드 줄에서 `table2ResidenceYears…= Math.floor(…)` 대입을 찾는다. */
function table2Assignments(file: string): string[] {
  return readFileSync(file, "utf-8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
    .filter((l) => /table2ResidenceYears\w*\s*=\s*Math\.floor\(/.test(l));
}

describe("표2 대상 판정 거주 개월 — 호출부 전수가 같은 leaf를 읽는다 (#38-9)", () => {
  it.each(SITES)("$file — 대입 $count곳 모두 같은 leaf(그중 $table2Subject곳은 4289 개월을 더한 감싼 leaf)", ({ file, count, table2Subject }) => {
    const lines = table2Assignments(file);
    expect(lines, `${file} 의 표2 대상 판정 대입 수`).toHaveLength(count);
    for (const l of lines) {
      expect(l, `${file}: ${l.trim()}`).toMatch(/resolveTable2Subject(Base)?ResidenceMonths\(/);
    }
    expect(lines.filter((l) => l.includes("resolveTable2SubjectResidenceMonths(")), `${file} 의 4289 개월 포함 leaf 호출 수`).toHaveLength(table2Subject);
  });

  it("[짝] 비과세 거주요건·§155⑳ 소비처는 4289 개월을 더하지 않는 원 leaf를 읽는다", () => {
    for (const file of [
      "lib/tax-engine/transfer-tax-exemption-holding.ts",
      "lib/tax-engine/transfer-tax-rental-housing-judge.ts",
      "lib/tax-engine/transfer-tax-rental-housing-step.ts",
    ]) {
      const code = readFileSync(file, "utf-8").split("\n").filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*")).join("\n");
      expect(code, file).not.toContain("resolveTable2SubjectResidenceMonths(");
      expect(code, file).toContain("resolveExemptionRequirementResidenceMonths(");
    }
  });

  it("[짝] 공제율 거주분은 본인 거주 개월(배우자 이월과세 몫 포함)이다 — 통산 leaf를 읽지 않는다", () => {
    const src = readFileSync("lib/tax-engine/transfer-tax-lthd.ts", "utf-8");
    const rateLines = src
      .split("\n")
      .filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"))
      .filter((l) => /const residenceYears\s*=\s*Math\.floor\(/.test(l));
    // 부수토지 카드 · 일반 경로 — 둘 다 배우자 이월과세 몫을 더하는 leaf
    expect(rateLines.map((l) => /Math\.floor\(([^/]+?) \/ 12\)/.exec(l)?.[1])).toEqual(["resolveRateResidenceMonths(input)", "resolveRateResidenceMonths(input)"]);
    // 그 leaf는 증여 세대 통산(`giftHouseholdBasis`)을 직접 읽지 않는다 — 이월과세를 적용한 계산만 싣는 값을 더한다.
    expect(resolveRateResidenceMonths({ residencePeriodMonths: 42 })).toBe(42);
    expect(resolveRateResidenceMonths({ residencePeriodMonths: 42, giftHouseholdBasis: { priorHouseholdResidenceMonths: 144 } } as never)).toBe(42);
    expect(resolveRateResidenceMonths({ residencePeriodMonths: 42, carryoverRateResidence: { building: 144, land: 50 } })).toBe(186);
  });
});
