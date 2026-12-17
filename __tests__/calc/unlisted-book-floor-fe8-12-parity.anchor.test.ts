/**
 * PR-0b anchor — 평가차액 자산 행 평가 방법(D-10)·§55① 후단 장부가액 하한 입력 검증의 ⑧↔⑫↔도구 격자 전수 대조.
 * 계획: docs/00-pm/unlisted-stock-pdf-auto-valuation.plan.md PR-0b · 엔진 설계 §6.2 ⑧⑫.
 *
 * 축: 행 상태 × 평가기준일(2003-12-31 = 후단 시행 전 · 2024-01-20 = 현행).
 * 각 칸마다 ⑧(validateUnlistedStockV2) · 도구 빌더(buildStockValuationResult) · ⑫(unlistedStockValuationV2Schema)가
 * 같은 판정·같은 문구를 내는지, ⑫가 새 필드를 지우지 않는지(침묵 strip)를 잰다.
 */
import { describe, it, expect } from "vitest";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import {
  ASSET_VALUATION_BASIS_UNSET_MESSAGE,
  BOOK_FLOOR_JUSTIFICATION_MISSING_MESSAGE,
} from "@/lib/calc/book-floor-validate";
import { BOOK_FLOOR_AMOUNT_MISSING_MESSAGE } from "@/lib/tax-engine/property-valuation/evaluation-delta";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import { toDate } from "@/lib/api/date-coerce";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { UnlistedStockValuationInput } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import type { EvaluationDeltaRow } from "@/lib/tax-engine/property-valuation/evaluation-delta";

const ZERO_RAW = {
  bsTotalAssets: 0, assetValuationDelta: 0, corpTaxReservedAmount: 0, paidInCapitalIncrease: 0, otherEarnedRights: 0,
  prepaidExpenses: 0, preGiftRetainedEarnings: 0, bsTotalLiabilities: 0, corporateTaxPayable: 0, farmingSurtax: 0,
  localIncomeTax: 0, dividendPayable: 0, retirementProvision: 0, otherProvision: 0, reserveExcluded: 0,
  allowanceExcluded: 0, deferredTaxAdjustment: 0,
};

function makeV2(evaluationDate: string, rows: EvaluationDeltaRow[]): UnlistedStockValuationInput {
  const y = Number(evaluationDate.slice(0, 4));
  const fy = (n: number) => ({
    fiscalYearLabel: String(y - n),
    fiscalYearEndDate: toDate(`${y - n}-12-31`, "fiscalYearEndDate"),
    taxableIncome: 0,
  });
  return {
    corpName: "A법인",
    businessStartDate: toDate("1990-01-01", "businessStartDate"),
    evaluationDate: toDate(evaluationDate, "evaluationDate"),
    faceValuePerShare: 5_000,
    totalShares: 100_000,
    ownedShares: 10_000,
    isRealEstateHeavy: false,
    fiscalYears: [fy(1), fy(2), fy(3)],
    capitalChanges: [],
    netAssetValueRaw: { ...ZERO_RAW, bsTotalAssets: 1_000_000_000, bsTotalLiabilities: 200_000_000, evaluationDeltaRows: rows },
    isContinuousLossLastThreeYears: false,
    capitalizationRate: 0.1,
    isMaxShareholder: false,
    companySize: "small",
  };
}

const item = (v2: UnlistedStockValuationInput): EstateItem =>
  ({ id: "u", category: "unlisted_stock", name: "A법인 주식", unlistedValuationMode: "formal", unlistedStockValuationV2: v2 }) as unknown as EstateItem;

const asset = (over: Partial<EvaluationDeltaRow>): EvaluationDeltaRow => ({
  rowId: "r1", category: "asset", accountName: "건물", evaluationAmount: 700_000_000, bookAmount: 900_000_000, ...over,
});

/** 행 상태 → 현행 평가기준일에서 기대 문구(null = 통과) · 2004 전 기대 문구 */
const GRID: Array<{ name: string; row: EvaluationDeltaRow; now: string | null; pre2004: string | null; field?: string }> = [
  { name: "평가 방법 미입력(이전 저장 행)", row: asset({}), now: null, pre2004: null },
  { name: "미선택(unset)", row: asset({ assetValuationBasis: "unset" }), now: ASSET_VALUATION_BASIS_UNSET_MESSAGE, pre2004: ASSET_VALUATION_BASIS_UNSET_MESSAGE, field: "assetValuationBasis" },
  { name: "시가", row: asset({ assetValuationBasis: "market" }), now: null, pre2004: null },
  { name: "기타", row: asset({ assetValuationBasis: "other" }), now: null, pre2004: null },
  { name: "보충적 · 장부가액 미입력", row: asset({ assetValuationBasis: "supplementary", bookFloor: {} }), now: BOOK_FLOOR_AMOUNT_MISSING_MESSAGE, pre2004: null, field: "bookFloor" },
  { name: "보충적 · bookFloor 자체 없음", row: asset({ assetValuationBasis: "supplementary" }), now: BOOK_FLOOR_AMOUNT_MISSING_MESSAGE, pre2004: null, field: "bookFloor" },
  { name: "보충적 · 평가액 < 장부가액 · 사유 미선택", row: asset({ assetValuationBasis: "supplementary", bookFloor: { statutoryBookAmount: 1_000_000_000 } }), now: BOOK_FLOOR_JUSTIFICATION_MISSING_MESSAGE, pre2004: null, field: "bookFloor" },
  { name: "보충적 · 평가액 < 장부가액 · 사유 없음", row: asset({ assetValuationBasis: "supplementary", bookFloor: { statutoryBookAmount: 1_000_000_000, justification: "not_justified" } }), now: null, pre2004: null },
  { name: "보충적 · 평가액 < 장부가액 · 사유 있음", row: asset({ assetValuationBasis: "supplementary", bookFloor: { statutoryBookAmount: 1_000_000_000, justification: "justified" } }), now: null, pre2004: null },
  { name: "보충적 · 평가액 ≥ 장부가액 · 사유 미선택", row: asset({ assetValuationBasis: "supplementary", bookFloor: { statutoryBookAmount: 500_000_000 } }), now: null, pre2004: null },
  { name: "부채 행에 평가 방법", row: { ...asset({ assetValuationBasis: "market" }), category: "liability" }, now: "평가 방법·장부가액 하한은 자산 행에서만 씁니다.", pre2004: "평가 방법·장부가액 하한은 자산 행에서만 씁니다.", field: "assetValuationBasis" },
];

describe("⑧↔⑫↔도구 — 평가 방법·§55① 장부가액 하한 격자 (PR-0b)", () => {
  for (const date of ["2024-01-20", "2003-12-31"] as const) {
    for (const c of GRID) {
      it(`${date} · ${c.name}`, () => {
        const expected = date === "2024-01-20" ? c.now : c.pre2004;
        const v2 = makeV2(date, [c.row]);
        const it8 = validateUnlistedStockV2(item(v2), { evaluationDateFallback: date });
        const tool = buildStockValuationResult([item(v2)], date);
        const zod = unlistedStockValuationV2Schema.safeParse(v2);
        const zodIssues = zod.success
          ? []
          : zod.error.issues.filter((i) => i.path.join(".").startsWith("netAssetValueRaw.evaluationDeltaRows"));
        if (expected === null) {
          expect(it8).toBeNull();
          expect(tool.errors).toEqual([]);
          expect(zodIssues).toEqual([]);
        } else {
          const side = c.row.category === "asset" ? "자산" : "부채";
          const fe8 = `비상장주식 "A법인 주식" — ${side} 평가차액 "건물": ${expected}`;
          expect(it8).toBe(fe8);
          expect(tool.errors.map((e) => e.message)).toEqual([fe8]);
          expect(zodIssues.map((i) => [i.path.join("."), i.message])).toEqual([
            [`netAssetValueRaw.evaluationDeltaRows.0.${c.field}`, expected],
          ]);
        }
      });
    }
  }

  it("⑫는 assetValuationBasis·bookFloor를 지우지 않는다(침묵 strip 없음)", () => {
    const row = asset({ assetValuationBasis: "supplementary", bookFloor: { statutoryBookAmount: 1_000_000_000, justification: "not_justified" } });
    const r = unlistedStockValuationV2Schema.safeParse(makeV2("2024-01-20", [row]));
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.netAssetValueRaw.evaluationDeltaRows?.[0]).toMatchObject({
        assetValuationBasis: "supplementary",
        bookFloor: { statutoryBookAmount: 1_000_000_000, justification: "not_justified" },
      });
    }
  });
});

describe("③ 복원 — 평가 방법·§55① 장부가액 입력이 세션 복원·이력 채움에서 빠지지 않는다 (PR-0b)", () => {
  const row = asset({
    assetValuationBasis: "supplementary",
    bookFloor: { statutoryBookAmount: 1_000_000_000, justification: "not_justified" },
  });
  const expected = { assetValuationBasis: "supplementary", bookFloor: { statutoryBookAmount: 1_000_000_000, justification: "not_justified" } };

  it("세션 복원(normalizeRestoredFormDates) — JSON 왕복 뒤 행 속성 보존", async () => {
    const { normalizeRestoredFormDates } = await import("@/components/calc/inheritance/normalize-restored-form-dates");
    const restored = normalizeRestoredFormDates(JSON.parse(JSON.stringify({ stockItems: [item(makeV2("2024-01-20", [row]))] })));
    expect(restored.stockItems![0].unlistedStockValuationV2!.netAssetValueRaw.evaluationDeltaRows![0]).toMatchObject(expected);
  });

  it("이력 채움(candidateToUnlistedStockInput) — 행 속성 복사", async () => {
    const { filterUnlistedStockCandidates, candidateToUnlistedStockInput } = await import("@/lib/calc/unlisted-stock-valuation-lookup");
    const record = {
      id: "r1", userId: "local-user", taxType: "inheritance", title: "이력",
      inputData: { estateItems: [{ id: "s1", category: "unlisted_stock", unlistedStockValuationV2: JSON.parse(JSON.stringify(makeV2("2024-01-20", [row]))) }] },
      resultData: {}, taxLawVersion: "2024-01-01", linkedCalculationId: null, clientId: null,
      createdAt: "2024-01-21T00:00:00.000Z", updatedAt: "2024-01-21T00:00:00.000Z",
    } as never;
    const { candidates } = filterUnlistedStockCandidates([record], null, undefined, []);
    expect(candidates).toHaveLength(1);
    expect(candidateToUnlistedStockInput(candidates[0]).netAssetValueRaw?.evaluationDeltaRows?.[0]).toMatchObject(expected);
  });
});
