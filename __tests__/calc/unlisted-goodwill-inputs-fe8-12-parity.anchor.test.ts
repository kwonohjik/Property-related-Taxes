/**
 * PR-0d anchor — 영업권 보완 입력(goodwillInputs) 검증의 ⑧↔⑫↔도구 격자 전수 대조 + ⑫ 침묵 strip + 세션 복원·이력 채움.
 * 계획: docs/00-pm/unlisted-stock-pdf-auto-valuation.plan.md PR-0d.
 */
import { describe, it, expect } from "vitest";
import { validateUnlistedStockV2 } from "@/lib/calc/inheritance-validate-unlisted";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import {
  PURCHASED_INTANGIBLE_INVALID_MESSAGE,
  personalPeriodAmountMissingMessage,
} from "@/lib/calc/goodwill-inputs-validate";
import { PRE2020_PROVISO_UNSUPPORTED_MESSAGE } from "@/lib/tax-engine/property-valuation/goodwill-section-55-3-2";
import { unlistedStockValuationV2Schema } from "@/lib/validators/unlisted-stock-valuation-v2.schema";
import type { UnlistedGoodwillInputs } from "@/lib/tax-engine/types/unlisted-stock-valuation.types";
import { goodwillBase, goodwillItem } from "../tax-engine/_helpers/unlisted-goodwill-pr0d.fixture";

type Case = {
  name: string;
  businessStartDate: string;
  evaluationDate: string;
  g: UnlistedGoodwillInputs;
  fe8: string | null;
  zodPath?: string;
};

const LT3Y = { businessStartDate: "2023-03-01", evaluationDate: "2025-06-30" };
const OLD = { businessStartDate: "2010-01-01", evaluationDate: "2025-06-30" };

const GRID: Case[] = [
  { name: "빈 객체", ...OLD, g: {}, fe8: null },
  { name: "아 0", ...OLD, g: { purchasedIntangibleNet: 0 }, fe8: null },
  { name: "아 음수", ...OLD, g: { purchasedIntangibleNet: -1 }, fe8: PURCHASED_INTANGIBLE_INVALID_MESSAGE, zodPath: "purchasedIntangibleNet" },
  { name: "아 소수", ...OLD, g: { purchasedIntangibleNet: 1.5 }, fe8: PURCHASED_INTANGIBLE_INVALID_MESSAGE, zodPath: "purchasedIntangibleNet" },
  { name: "2호 + 단서 · 칸 없음", ...LT3Y, g: { section55_3_2Proviso: true }, fe8: null },
  {
    name: "2호 + 단서 · 3년전 칸 금액",
    ...LT3Y,
    g: { section55_3_2Proviso: true, personalPeriodSlots: [null, null, { amount: -5 }] },
    fe8: null,
  },
  {
    name: "2호 + 단서 · 2년전 칸 금액 없음",
    ...LT3Y,
    g: { section55_3_2Proviso: true, personalPeriodSlots: [null, {}, null] },
    fe8: personalPeriodAmountMissingMessage(1),
    zodPath: "personalPeriodSlots.1.amount",
  },
  {
    name: "2호 + 단서 · 칸 소수",
    ...LT3Y,
    g: { section55_3_2Proviso: true, personalPeriodSlots: [{ amount: 0.5 }, null, null] },
    fe8: personalPeriodAmountMissingMessage(0),
    zodPath: "personalPeriodSlots.0.amount",
  },
  {
    name: "2호 + 단서 · 2020-02-10 증여 → 차단",
    businessStartDate: "2018-03-01",
    evaluationDate: "2020-02-10",
    g: { section55_3_2Proviso: true },
    fe8: PRE2020_PROVISO_UNSUPPORTED_MESSAGE,
    zodPath: "section55_3_2Proviso",
  },
  {
    name: "2호 + 단서 · 2015-02-02 증여 → 단서 없음(통과 · 엔진 무시)",
    businessStartDate: "2013-03-01",
    evaluationDate: "2015-02-02",
    g: { section55_3_2Proviso: true, personalPeriodSlots: [null, {}, null] },
    fe8: null,
  },
  {
    name: "3년 이상 법인 + 단서 + 빈 칸 → 읽지 않음(통과)",
    ...OLD,
    g: { section55_3_2Proviso: true, personalPeriodSlots: [{}, {}, {}] },
    fe8: null,
  },
  {
    name: "단서 끔 + 빈 칸 → 읽지 않음(통과)",
    ...LT3Y,
    g: { personalPeriodSlots: [{}, null, null] },
    fe8: null,
  },
];

describe("⑧↔⑫↔도구 — 영업권 보완 입력 격자 (PR-0d)", () => {
  for (const c of GRID) {
    it(c.name, () => {
      const v2 = goodwillBase({ businessStartDate: c.businessStartDate, evaluationDate: c.evaluationDate, goodwillInputs: c.g });
      const it8 = validateUnlistedStockV2(goodwillItem(v2), { evaluationDateFallback: c.evaluationDate });
      const tool = buildStockValuationResult([goodwillItem(v2)], c.evaluationDate);
      const zod = unlistedStockValuationV2Schema.safeParse(v2);
      const prefix = "goodwillInputs";
      const zodIssues = zod.success ? [] : zod.error.issues.filter((i) => i.path.join(".").startsWith(prefix));
      if (c.fe8 === null) {
        expect(it8).toBeNull();
        expect(tool.errors).toEqual([]);
        expect(zodIssues).toEqual([]);
      } else {
        const fe8 = `비상장주식 "전환법인" — 영업권: ${c.fe8}`;
        expect(it8).toBe(fe8);
        expect(tool.errors.map((e) => e.message)).toEqual([fe8]);
        expect(zodIssues.map((i) => [i.path.join("."), i.message])).toEqual([[`${prefix}.${c.zodPath}`, c.fe8]]);
      }
    });
  }

  it("⑫는 goodwillInputs를 지우지 않는다(침묵 strip 없음)", () => {
    const g: UnlistedGoodwillInputs = {
      purchasedIntangibleNet: 84_309_007,
      section55_3_2Proviso: true,
      personalPeriodSlots: [null, null, { amount: 120_000_000 }],
    };
    const parsed = unlistedStockValuationV2Schema.safeParse(goodwillBase({ ...LT3Y, goodwillInputs: g }));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.goodwillInputs).toEqual(g);
  });
});

describe("영업권 보완 입력 복원 — 세션 복원·이력 채움 (PR-0d)", () => {
  const g: UnlistedGoodwillInputs = {
    purchasedIntangibleNet: 1_000_000,
    section55_3_2Proviso: true,
    personalPeriodSlots: [null, { amount: 7 }, null],
  };

  it("세션 복원(normalizeRestoredFormDates) — JSON 왕복 뒤 보존", async () => {
    const { normalizeRestoredFormDates } = await import("@/components/calc/inheritance/normalize-restored-form-dates");
    const restored = normalizeRestoredFormDates(
      JSON.parse(JSON.stringify({ stockItems: [goodwillItem(goodwillBase({ ...LT3Y, goodwillInputs: g }))] })),
    );
    expect(restored.stockItems![0].unlistedStockValuationV2!.goodwillInputs).toEqual(g);
  });

  it("이력 채움(candidateToUnlistedStockInput) — 복사", async () => {
    const { filterUnlistedStockCandidates, candidateToUnlistedStockInput } = await import("@/lib/calc/unlisted-stock-valuation-lookup");
    const record = {
      id: "r1", userId: "local-user", taxType: "inheritance", title: "이력",
      inputData: {
        estateItems: [
          { id: "s1", category: "unlisted_stock", unlistedStockValuationV2: JSON.parse(JSON.stringify(goodwillBase({ ...LT3Y, goodwillInputs: g }))) },
        ],
      },
      resultData: {}, taxLawVersion: "2025-01-01", linkedCalculationId: null, clientId: null,
      createdAt: "2025-07-01T00:00:00.000Z", updatedAt: "2025-07-01T00:00:00.000Z",
    } as never;
    const { candidates } = filterUnlistedStockCandidates([record], null, undefined, []);
    expect(candidates).toHaveLength(1);
    expect(candidateToUnlistedStockInput(candidates[0]).goodwillInputs).toEqual(g);
  });
});
