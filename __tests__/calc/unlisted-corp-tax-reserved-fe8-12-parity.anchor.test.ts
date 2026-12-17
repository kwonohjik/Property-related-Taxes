/**
 * PR-0c anchor — ③ 유보금액 행 단위 입력 검증의 ⑧↔⑫↔도구 격자 전수 대조 + ⑫ 침묵 strip + ③ 복원.
 * 계획: docs/00-pm/unlisted-stock-pdf-auto-valuation.plan.md PR-0c · 엔진 설계 §6.3 ⑧⑫.
 */
import { describe, it, expect } from "vitest";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import {
  CORP_TAX_RESERVED_ACCOUNT_MISSING_MESSAGE,
  CORP_TAX_RESERVED_ROWS_MAX_MESSAGE,
  CORP_TAX_RESERVED_TREATMENT_MISSING_MESSAGE,
} from "@/lib/calc/corp-tax-reserved-validate";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { CorpTaxReservedRow } from "@/lib/tax-engine/property-valuation/corp-tax-reserved";

const ZERO_RAW = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
  prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0,
  localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
  allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

function makeV2(rows: CorpTaxReservedRow[]): UnlistedStockValuationInput {
  const fy = (n: number) => ({
    fiscalYearLabel: String(2024 - n),
    fiscalYearEndDate: toDate(`${2024 - n}-12-31`, "fiscalYearEndDate"),
    taxableIncome: 0,
  });
  return {
    corpName: "A법인",
    businessStartDate: toDate("1990-01-01", "businessStartDate"),
    evaluationDate: toDate("2024-01-20", "evaluationDate"),
    faceValuePerShare: 5_000,
    totalShares: 100_000,
    ownedShares: 10_000,
    isRealEstateHeavy: false,
    fiscalYears: [fy(1), fy(2), fy(3)],
    capitalChanges: [],
    netAssetValueRaw: { ...ZERO_RAW, bsTotalAssets: 1_000_000_000, bsTotalLiabilities: 200_000_000, corpTaxReservedRows: rows },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "small",
  };
}

const item = (v2: UnlistedStockValuationInput): EstateItem =>
  ({ id: "u", category: "unlisted_stock", name: "A법인 주식", unlistedValuationMode: "formal", unlistedStockValuationV2: v2 }) as unknown as EstateItem;

const r = (over: Partial<CorpTaxReservedRow> = {}): CorpTaxReservedRow => ({
  rowId: "r1", accountName: "미확정비용", endingBalance: 10_000_000, treatment: "included", ...over,
});

/** 행 목록 → ⑧ 기대 문구(null = 통과) · ⑫ 경로 */
const GRID: Array<{ name: string; rows: CorpTaxReservedRow[]; fe8: string | null; zodPath?: string; zodMessage?: string }> = [
  { name: "행 없음", rows: [], fe8: null },
  { name: "포함 1행", rows: [r()], fe8: null },
  { name: "㉠·㉡·㉢·포함 4행 · △유보", rows: [
    r({ rowId: "a", treatment: "excluded_insurance_reserve" }), r({ rowId: "b", treatment: "excluded_allowance", endingBalance: -5 }),
    r({ rowId: "c", treatment: "excluded_valued_asset" }), r({ rowId: "d" }),
  ], fe8: null },
  { name: "처리 미선택", rows: [r({ treatment: undefined })],
    fe8: `유보금액 1번째 행 "미확정비용": ${CORP_TAX_RESERVED_TREATMENT_MISSING_MESSAGE}`, zodPath: "0.treatment", zodMessage: CORP_TAX_RESERVED_TREATMENT_MISSING_MESSAGE },
  { name: "과목 빈칸", rows: [r({ accountName: "" })],
    fe8: `유보금액 1번째 행: ${CORP_TAX_RESERVED_ACCOUNT_MISSING_MESSAGE}`, zodPath: "0.accountName", zodMessage: CORP_TAX_RESERVED_ACCOUNT_MISSING_MESSAGE },
  { name: "과목 공백만", rows: [r({ rowId: "x" }), r({ rowId: "y", accountName: "  " })],
    fe8: `유보금액 2번째 행: ${CORP_TAX_RESERVED_ACCOUNT_MISSING_MESSAGE}`, zodPath: "1.accountName", zodMessage: CORP_TAX_RESERVED_ACCOUNT_MISSING_MESSAGE },
  { name: "기말잔액 소수", rows: [r({ endingBalance: 1.5 })],
    fe8: `유보금액 1번째 행 "미확정비용": 유보금액 행의 기말잔액은 원 단위 정수여야 합니다.`, zodPath: "0.endingBalance", zodMessage: "유보금액 행의 기말잔액은 원 단위 정수여야 합니다." },
  { name: "rowId 중복", rows: [r(), r()],
    fe8: `유보금액 2번째 행 "미확정비용": 유보금액 행 식별자가 중복됩니다.`, zodPath: "1.rowId", zodMessage: "유보금액 행 식별자가 중복됩니다." },
  { name: "51행", rows: Array.from({ length: 51 }, (_, i) => r({ rowId: `r${i}` })),
    fe8: `유보금액: ${CORP_TAX_RESERVED_ROWS_MAX_MESSAGE}`, zodPath: "", zodMessage: CORP_TAX_RESERVED_ROWS_MAX_MESSAGE },
];

describe("⑧↔⑫↔도구 — ③ 유보금액 행 격자 (PR-0c)", () => {
  for (const c of GRID) {
    it(c.name, () => {
      const v2 = makeV2(c.rows);
      const it8 = validateUnlistedStockV2(item(v2), { evaluationDateFallback: "2024-01-20" });
      const tool = buildStockValuationResult([item(v2)], "2024-01-20");
      const zod = unlistedStockValuationV2Schema.safeParse(v2);
      const prefix = "netAssetValueRaw.corpTaxReservedRows";
      const zodIssues = zod.success ? [] : zod.error.issues.filter((i) => i.path.join(".").startsWith(prefix));
      if (c.fe8 === null) {
        expect(it8).toBeNull();
        expect(tool.errors).toEqual([]);
        expect(zodIssues).toEqual([]);
      } else {
        const fe8 = `비상장주식 "A법인 주식" — ${c.fe8}`;
        expect(it8).toBe(fe8);
        expect(tool.errors.map((e) => e.message)).toEqual([fe8]);
        expect(zodIssues.map((i) => [i.path.join("."), i.message])).toEqual([
          [c.zodPath ? `${prefix}.${c.zodPath}` : prefix, c.zodMessage],
        ]);
      }
    });
  }

  it("⑫는 corpTaxReservedRows를 지우지 않는다(침묵 strip 없음)", () => {
    const rows = [r({ endingBalance: -12_058_493, treatment: "excluded_valued_asset" })];
    const parsed = unlistedStockValuationV2Schema.safeParse(makeV2(rows));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.netAssetValueRaw.corpTaxReservedRows).toEqual(rows);
  });
});

describe("③ 복원 — 유보금액 행이 세션 복원·이력 채움에서 빠지지 않는다 (PR-0c)", () => {
  const rows = [r(), r({ rowId: "r2", accountName: "퇴직연금부담금", endingBalance: -145_753_000, treatment: "excluded_allowance" })];

  it("세션 복원(normalizeRestoredFormDates) — JSON 왕복 뒤 행 보존", async () => {
    const { normalizeRestoredFormDates } = await import("@/components/calc/inheritance/normalize-restored-form-dates");
    const restored = normalizeRestoredFormDates(JSON.parse(JSON.stringify({ stockItems: [item(makeV2(rows))] })));
    expect(restored.stockItems![0].unlistedStockValuationV2!.netAssetValueRaw.corpTaxReservedRows).toEqual(rows);
  });

  it("이력 채움(candidateToUnlistedStockInput) — 행 복사", async () => {
    const { filterUnlistedStockCandidates, candidateToUnlistedStockInput } = await import("@/lib/calc/unlisted-stock-valuation-lookup");
    const record = {
      id: "r1", userId: "local-user", taxType: "inheritance", title: "이력",
      inputData: { estateItems: [{ id: "s1", category: "unlisted_stock", unlistedStockValuationV2: JSON.parse(JSON.stringify(makeV2(rows))) }] },
      resultData: {}, taxLawVersion: "2024-01-01", linkedCalculationId: null, clientId: null,
      createdAt: "2024-01-21T00:00:00.000Z", updatedAt: "2024-01-21T00:00:00.000Z",
    } as never;
    const { candidates } = filterUnlistedStockCandidates([record], null, undefined, []);
    expect(candidates).toHaveLength(1);
    expect(candidateToUnlistedStockInput(candidates[0]).netAssetValueRaw?.corpTaxReservedRows).toEqual(rows);
  });
});
