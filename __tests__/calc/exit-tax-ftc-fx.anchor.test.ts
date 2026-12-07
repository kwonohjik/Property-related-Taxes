/**
 * anchor: 국외주식 외화 환산 형제 리뷰 2026-12-07 — 국외전출세 최상위 외국납부세액(§118의13) FX-1·FX-2·FX-3
 *
 * FX-1 `exit-tax.ts`가 `Math.floor(외화 × 환율)`로 환산해 1원 과소였다(3,000 × 1,300.1 → 3,900,299) — 결정세액 1원 과대.
 *      종목별 실제 양도와 같은 정수 환산 `toKrwExact`로.
 * FX-3 환율 소수 5자리를 ⑧·⑫·엔진이 받았다(종목별 경로는 거부) · 원화와 외화+환율을 같이 넣으면 외화가 조용히 우선했다
 *      (사용자 결정 2026-12-07 「한쪽만 입력으로 차단」). 엔진이 거부하면 ⑧·⑫가 같은 판정을 받는다(`exit-tax-input-check.ts`).
 * FX-2 외국납부세액 환산일 근거 — 소득세법 시행령 §178의5(양도가액·필요경비)가 아니라 소득세법 시행규칙 §60② «납부한 때».
 *
 * 화면 경로 그대로: 폼 → ⑧ → ④ → ⑫ → ⑭ → 엔진.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { validateAllSteps } from "@/lib/calc/stock-transfer-tax-validate";
import { buildExitTaxApiBody } from "@/lib/calc/stock-transfer-tax-api-foreign-exit";
import { exitTaxInputSchema } from "@/lib/api/stock-transfer-exit-tax-schema";
import { buildExitTaxEngineInput } from "@/lib/api/stock-transfer-exit-tax-engine-input";
import { calculateStockTransferTax } from "@/lib/tax-engine/stock-transfer/stock-transfer-tax";
import { exitForm, H1 } from "../_helpers/exit-tax-2027-form";

type Run = {
  errs: { field: string; message: string }[];
  zod: { path: string; message: string }[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  r: any;
};

function run(over: Record<string, unknown>): Run {
  const form = exitForm({
    etDepartureDate: "2026-06-01",
    etHoldings: [H1()],
    etActualTransferDate: "2026-10-01",
    etActualTransferPricePerShare: "40,000",
    etHasForeignTax: true,
    ...over,
  });
  const errs = validateAllSteps(form)
    .filter((e) => e.severity === "error")
    .map((e) => ({ field: e.field, message: e.message }));
  const p = exitTaxInputSchema.safeParse(buildExitTaxApiBody(form));
  const zod = p.success ? [] : p.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = p.success ? calculateStockTransferTax(buildExitTaxEngineInput(p.data as any) as any) : null;
  return { errs, zod, r };
}

describe("FX-1 외국납부세액 외화 환산 — 정수 산술", () => {
  it("3,000 × 1,300.1 → 3,900,300 · 공제 3,900,300 · 결정세액 61,159,670 (종전 3,900,299 · 61,159,671)", () => {
    const { errs, zod, r } = run({ etForeignTaxPaidForeign: "3000", etForeignTaxExchangeRate: "1300.1" });
    expect(errs).toEqual([]);
    expect(zod).toEqual([]);
    expect(r.foreignTaxPaidKrw).toBe(3_900_300);
    expect(r.foreignTaxCreditApplied).toBe(3_900_300);
    expect(r.determinedTax ?? r.totalTax).toBe(61_159_670);
  });

  it("짝 — 원화 3,900,300 직접 입력과 같은 결정세액", () => {
    const { r } = run({ etForeignTaxPaid: "3,900,300" });
    expect(r.foreignTaxPaidKrw).toBe(3_900_300);
    expect(r.determinedTax ?? r.totalTax).toBe(61_159_670);
  });

  it("격자 — 환율 소수 2자리 × 외화 정수: 환산액 = BigInt 정확값", () => {
    const bad: string[] = [];
    for (const rate of ["1300.10", "1350.07", "1180.30", "1412.55", "999.99"]) {
      for (const amt of [1, 7, 333, 3000, 12345, 400000]) {
        const { r } = run({ etForeignTaxPaidForeign: String(amt), etForeignTaxExchangeRate: rate });
        const [i, f] = rate.split(".");
        const exact = (BigInt(amt) * BigInt(i + f)) / 100n;
        if (r.foreignTaxPaidKrw !== Number(exact)) bad.push(`${amt}×${rate}=${r.foreignTaxPaidKrw}≠${exact}`);
      }
    }
    expect(bad).toEqual([]);
  });
});

describe("FX-3 입력 결함 — 엔진 거부를 ⑧·⑫가 같은 칸·같은 사유로", () => {
  it("환율 소수 5자리(1,300.12345) — ⑧ etForeignTaxExchangeRate · ⑫ foreignTaxExchangeRate", () => {
    const { errs, zod } = run({ etForeignTaxPaidForeign: "1000", etForeignTaxExchangeRate: "1300.12345" });
    expect(errs.map((e) => e.field)).toContain("etForeignTaxExchangeRate");
    expect(zod.map((z) => z.path)).toContain("foreignTaxExchangeRate");
    expect(zod[0].message).toContain("소수 4자리까지만");
  });

  it("원화 + 외화·환율 동시 입력 — ⑧ etForeignTaxPaidForeign · ⑫ foreignTaxPaidForeign (종전: 외화가 조용히 우선)", () => {
    const { errs, zod } = run({ etForeignTaxPaid: "1,000,000", etForeignTaxPaidForeign: "1000", etForeignTaxExchangeRate: "1350" });
    expect(errs.map((e) => e.field)).toContain("etForeignTaxPaidForeign");
    expect(zod.map((z) => z.path)).toContain("foreignTaxPaidForeign");
    expect(zod[0].message).toContain("한쪽만 입력하세요");
  });

  it("짝 — 원화 + 환율만(외화 없음)은 종전대로 원화를 쓴다", () => {
    const { errs, zod, r } = run({ etForeignTaxPaid: "1,000,000", etForeignTaxExchangeRate: "1350" });
    expect(errs).toEqual([]);
    expect(zod).toEqual([]);
    expect(r.foreignTaxPaidKrw).toBe(1_000_000);
  });
});

describe("FX-2 외국납부세액 환산일 근거 — 소득세법 시행규칙 §60②", () => {
  const files = [
    "components/calc/stock-transfer/ExitTaxSettlementBlock.tsx",
    "components/calc/stock-transfer/ExitTaxHoldingActualFields.tsx",
    "lib/calc/stock-transfer-tax-validate-exit-actual.ts",
    "lib/tax-engine/stock-transfer/exit-tax.ts",
    "lib/api/stock-transfer-exit-tax-schema.ts",
    "lib/api/stock-transfer-exit-tax-engine-input.ts",
  ];
  it.each(files)("%s — 영 §178의5 인용 없음 · §60② 상수 또는 문언", (f) => {
    const src = readFileSync(f, "utf8");
    expect(src).not.toMatch(/178의5/);
    expect(src).toMatch(/RULE_60_2_FTC_FX_RATE|시행규칙 §60②/);
  });
});
