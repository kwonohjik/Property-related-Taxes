/**
 * PR-9 「안정 식별자」 — 결과 화면·신고서가 계산 단계를 한글 라벨이 아니라 `stepKey`로 찾는다(세액 불변).
 *
 * 2028.1.1. 이후 양도분은 「장기거주 소득공제」로 명칭이 바뀐다(소득세법 §95, 법률 제22151호). 라벨이 바뀌어도
 * 표2 판정·보유/거주분 분리·⑯ 코드가 그대로여야 하고, `stepKey`가 없는 저장 이력은 옛 라벨로 읽어야 한다.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { calculateTransferTax, type TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import { findTransferStep, LTHD_NAMED_KEYS } from "@/lib/tax-engine/transfer-step-key";
import { resolveLthdPartsEcho } from "@/lib/tax-engine/transfer-tax-aggregate-display-echo";
import { isTable2Applied, resolveLthdSplit } from "@/components/calc/results/transfer/lthd-split-display";
import { resolveLthdFilingCode } from "@/components/calc/results/transfer/filing-form-codes";
import { basicDeductionStepFormula } from "@/components/calc/results/MultiTransferPropertyBreakdown";
import { baseTransferInput, makeMockRates } from "../_helpers/mock-rates";
import { buildStatementItems } from "@/components/calc/results/transfer/DetailedStatementHelpers";
import { createDefaultTransferFormData } from "@/lib/stores/calc-wizard-store";

const BOUNDARY = ["2027-12-31", "2028-01-01"] as const;

/** 20억 양도 · 5억 취득 · 보유 10년+ — table2는 1주택·거주 120개월, table1은 2주택. */
function calc(transferDate: string, table: "table1" | "table2"): TransferTaxResult {
  return calculateTransferTax(
    baseTransferInput({
      transferPrice: 2_000_000_000,
      acquisitionPrice: 500_000_000,
      acquisitionDate: new Date("2016-01-01"),
      transferDate: new Date(transferDate),
      householdHousingCount: table === "table2" ? 1 : 2,
      isOneHousehold: true,
      residencePeriodMonths: 120,
    }),
    makeMockRates(),
  );
}

/** 2028년식 명칭 변경을 흉내 낸다 — 라벨만 바꾸고 식별자·금액은 그대로. */
const renamed = (r: TransferTaxResult): TransferTaxResult => ({
  ...r,
  steps: r.steps.map((s) => ({ ...s, label: `개정 명칭 ${s.stepKey ?? s.label}` })),
});

/** 식별자로 찾던 단계의 옛 라벨 — 옛 이력에는 이 이름으로 저장돼 있다. */
const OLD_LABEL: Record<string, string> = { lthd: "장기보유특별공제", lthd_holding: "보유 기간분 장특", lthd_residence: "거주 기간분 장특" };

/** PR-9 이전에 저장된 이력 — 식별자·적용 표 필드가 없고 라벨이 옛 이름이다. */
const legacy = (r: TransferTaxResult): TransferTaxResult => {
  const { lthdAppliedTable: _omit, lthdTable: _t, lthdName: _n, ...rest } = r;
  return { ...rest, steps: r.steps.map(({ stepKey, ...s }) => ({ ...s, label: (stepKey && OLD_LABEL[stepKey]) || s.label })) };
};

/** 옛 이력 비교 대상 — 2028.1.1. 이후 표1은 옛 엔진이 만든 적이 없는 모양(보유·거주 sub-step)이라 옛 라벨 흉내가 성립하지 않는다. */
const legacyTables = (transferDate: string) => (transferDate >= "2028" ? (["table2"] as const) : (["table1", "table2"] as const));

const split = (r: TransferTaxResult) =>
  resolveLthdSplit(r.steps, { total: r.longTermHoldingDeduction, holdingMs: 120, residenceMs: 120, useTable2: false });

describe.each(BOUNDARY)("식별자와 적용 표 — 양도일 %s", (transferDate) => {
  it("표2: 본 단계·보유분·거주분·기본공제에 stepKey, 적용 표 table2", () => {
    const r = calc(transferDate, "table2");
    const keys = r.steps.map((s) => s.stepKey).filter(Boolean);
    expect(keys).toEqual(expect.arrayContaining(["lthd", "lthd_holding", "lthd_residence", "basic_deduction"]));
    expect(r.lthdAppliedTable).toBe("table2");
  });

  it("표1: 적용 표 table1 — 거주 sub-step은 2028.1.1. 이후(거주율을 쓴다)에만 있다", () => {
    const r = calc(transferDate, "table1");
    expect(r.steps.some((s) => s.stepKey === "lthd_residence")).toBe(transferDate >= "2028");
    expect(r.lthdAppliedTable).toBe("table1");
  });

  it("라벨이 바뀌어도 표2 판정·보유/거주분·⑯ 코드가 그대로다", () => {
    const r = calc(transferDate, "table2");
    const n = renamed(r);
    expect(isTable2Applied(n.steps, false)).toBe(true);
    expect(split(n)).toEqual(split(r));
    expect(split(n).fromEngine).toBe(true);
    expect(resolveLthdFilingCode(n)).toBe("01");
    expect(resolveLthdPartsEcho(n)).toEqual(resolveLthdPartsEcho(r));
    expect(findTransferStep(n.steps, LTHD_NAMED_KEYS)?.amount).toBe(r.longTermHoldingDeduction);
    expect(basicDeductionStepFormula(n)).toBe(basicDeductionStepFormula(r));
  });

  it("식별자 없는 옛 결과는 옛 라벨로 같은 값을 읽는다", () => {
    for (const table of legacyTables(transferDate)) {
      const r = calc(transferDate, table);
      const o = legacy(r);
      expect(isTable2Applied(o.steps, false)).toBe(table === "table2");
      expect(split(o)).toEqual(split(r));
      expect(resolveLthdFilingCode(o)).toBe(table === "table2" ? "01" : "02");
      expect(resolveLthdPartsEcho(o)).toEqual(resolveLthdPartsEcho(r));
      expect(findTransferStep(o.steps, LTHD_NAMED_KEYS)?.amount).toBe(r.longTermHoldingDeduction);
      expect(basicDeductionStepFormula(o)).toBeDefined();
    }
  });
});

describe("명시 적용 표가 sub-step 추정보다 우선한다", () => {
  it("lthdAppliedTable=table1이면 거주분 sub-step이 있어도 표1 (2028 표1은 거주율을 쓴다)", () => {
    const r = calc("2027-12-31", "table2");
    expect(resolveLthdFilingCode({ ...r, lthdAppliedTable: "table1" })).toBe("02");
  });
});

describe.each(BOUNDARY)("명세서 전체 — 장특·기본공제 단계 명칭만 바뀐 결과 (양도일 %s)", (transferDate) => {
  /** 식별자가 있는 단계의 라벨만 바꾼다 — 산출세액 등 개명 대상이 아닌 라벨 조회는 그대로 둔다. */
  const renamedKeyed = (r: TransferTaxResult): TransferTaxResult => ({
    ...r,
    steps: r.steps.map((s) => (s.stepKey ? { ...s, label: `개정 명칭 ${s.stepKey}` } : s)),
  });
  const items = (r: TransferTaxResult) =>
    [...buildStatementItems(r, createDefaultTransferFormData(), undefined, undefined, undefined)].map(([k, v]) => [k, v.value, v.formula, v.legalBasis, v.note]);

  it.each(["table1", "table2"] as const)("%s: 개명 결과와 식별자 없는 옛 결과가 원본과 같은 행을 낸다", (table) => {
    const r = calc(transferDate, table);
    expect(items(renamedKeyed(r))).toEqual(items(r));
    if (legacyTables(transferDate).some((t) => t === table)) expect(items(legacy(r))).toEqual(items(r));
  });
});

describe.each(BOUNDARY)("§98의2 특칙 — 적용 표를 표1로 단정하지 않는다 (양도일 %s)", (transferDate) => {
  it("표2 보유기간별 공제율(거주분 없음)이면 lthdAppliedTable을 비운다", () => {
    const r = calculateTransferTax(
      baseTransferInput({
        transferPrice: 800_000_000,
        acquisitionPrice: 500_000_000,
        acquisitionDate: new Date("2009-06-15"),
        transferDate: new Date(transferDate),
        householdHousingCount: 2,
        reductions: [{ type: "unsold_98_2", isNonCapitalUnsold982: true, isFirstOrFcfsContract982: true, occupiedAtContract982: "no" }],
      }),
      makeMockRates(),
    );
    expect(r.unsold982Detail?.lthd982Echo?.outcome).toBe("table2_holding");
    expect(r.lthdAppliedTable).toBeUndefined();
    expect(resolveLthdFilingCode(r)).toBe("06");
  });
});

// ─── 전수 가드 ─────────────────────────────────────────────────

const ROOT = join(__dirname, "../../..");
const sources = (dir: string): string[] =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => join(dir, f));

describe("소스 가드", () => {
  it("장특·기본공제 단계를 라벨 문자열로 찾는 코드가 없다", () => {
    const literal = /(findStepByLabel|getStep|findStep)\([^)]*["'`][^"'`]*(장기보유|장특|기본공제)|\.label\??\.(includes|startsWith|endsWith|match)\(\s*["'`/][^"'`]*(장기보유|장특|기본공제)|\.label\s*[!=]==?\s*(["'`][^"'`]*(장기보유|장특|기본공제)|LTHD_(HOLDING|RESIDENCE)_STEP_LABEL)/;
    const hits = [...sources("components"), ...sources("lib"), ...sources("app")].flatMap((file) =>
      readFileSync(join(ROOT, file), "utf8")
        .split("\n")
        .flatMap((line, i) => (literal.test(line) ? [`${file}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });

  it("장특·기본공제 단계를 내는 곳은 모두 stepKey를 단다", () => {
    // `label: "…장기보유…"` · 분기 공제 step 호출 · 기본공제 step. `value:` 행(겸용 상세표)·`formulaSteps`(감면 detail)·비과세 예외 목록·고지 목록은 단계가 아니다.
    const emit = /label:\s*(LTHD_(HOLDING|RESIDENCE)_STEP_LABEL|["'`][^"'`]*장기보유|"기본공제"|r\.isEligible \? "농어촌주택)/;
    const skip = /amendment-2027-notice|unsold-hybrid-p4|mixed-use-steps|transfer-tax-exemption\.ts/;
    const missing = sources("lib/tax-engine")
      .filter((file) => !skip.test(file))
      .flatMap((file) => {
        const lines = readFileSync(join(ROOT, file), "utf8").split("\n");
        return lines.flatMap((line, i) =>
          emit.test(line) && !lines.slice(Math.max(0, i - 2), i + 3).join("\n").includes("stepKey") ? [`${file}:${i + 1}`] : [],
        );
      });
    expect(missing).toEqual([]);
  });
});
