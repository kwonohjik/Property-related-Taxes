/**
 * §63②3호 신주 배당차액(시행규칙 §18②) — ⑧ validate ↔ ⑫ Zod ↔ 엔진 정합 격자
 *
 * 같은 입력을 세 층에 넣어 「⑧ 통과인데 Zod가 400」「Zod 통과인데 엔진이 throw」가 없음을 고정한다.
 * 세 층은 모두 `calcDividendDifferenceSection18_2` 한 함수를 쓴다.
 * 또 새 키 `dividendFiscalYearStartDate`가 Zod에서 침묵 strip되지 않음(⑫)을 확인한다.
 */
import { describe, it, expect } from "vitest";
import { validateListedStockBesshi } from "@/lib/calc/inheritance-validate";
import { estateItemSchema } from "@/lib/validators/estate-item-schema";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation/listed-stock";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const OK: Record<string, unknown> = {
  id: "ls-1",
  category: "listed_stock",
  name: "증자 신주",
  listedStockAvgPrice: 50_000,
  listedStockShares: 100,
  isCapitalIncreaseUnlistedShare: true,
  faceValuePerShare: 5_000,
  priorDividendRate: 0.05,
  dividendFiscalYearStartDate: "2022-01-01",
  dividendBaseDate: "2022-07-01",
};

const CASES: { label: string; patch: Record<string, unknown>; ok: boolean; field?: string; text?: string }[] = [
  { label: "완전한 입력", patch: {}, ok: true },
  { label: "사업연도개시일 미입력", patch: { dividendFiscalYearStartDate: undefined }, ok: false, field: "dividendFiscalYearStartDate", text: "사업연도개시일 입력 필요" },
  { label: "배당기산일 미입력", patch: { dividendBaseDate: undefined }, ok: false, field: "dividendBaseDate", text: "배당기산일" },
  { label: "액면가 미입력", patch: { faceValuePerShare: undefined }, ok: false, field: "faceValuePerShare", text: "액면가" },
  { label: "배당률 미입력", patch: { priorDividendRate: undefined }, ok: false, field: "priorDividendRate", text: "배당률" },
  { label: "배당률 0은 유효", patch: { priorDividendRate: 0 }, ok: true },
  { label: "개시일 > 배당기산일", patch: { dividendFiscalYearStartDate: "2022-07-02" }, ok: false, field: "dividendFiscalYearStartDate", text: "늦을 수 없습니다" },
  { label: "일수 367 (개시일 2024-01-01 · 기산일 2025-01-02)", patch: { dividendFiscalYearStartDate: "2024-01-01", dividendBaseDate: "2025-01-02" }, ok: false, field: "dividendFiscalYearStartDate", text: "366일을 넘습니다" },
  { label: "일수 366 경계는 허용", patch: { dividendFiscalYearStartDate: "2024-01-01", dividendBaseDate: "2025-01-01" }, ok: true },
  { label: "단서 ON — 개시일·기산일 없어도 통과", patch: { dividendBaseDateSameAsListed: true, dividendFiscalYearStartDate: undefined, dividendBaseDate: undefined }, ok: true },
];

describe("§63②3호 배당차액 입력 — ⑧ ↔ ⑫ ↔ 엔진 정합", () => {
  for (const c of CASES) {
    it(c.label, () => {
      const item = { ...OK, ...c.patch } as unknown as EstateItem;

      const v8 = validateListedStockBesshi(item, "2022-09-30");
      const zod = estateItemSchema.safeParse(item);
      let engineThrew = false;
      try {
        evaluateListedStock(item, { valuationDate: "2022-09-30" });
      } catch {
        engineThrew = true;
      }

      if (c.ok) {
        expect(v8).toBeNull();
        expect(zod.success).toBe(true);
        expect(engineThrew).toBe(false);
      } else {
        expect(v8).toContain(c.text);
        expect(zod.success).toBe(false);
        if (!zod.success) {
          const hit = zod.error.issues.find((i) => i.path.at(-1) === c.field);
          expect(hit?.message).toContain(c.text);
        }
        expect(engineThrew).toBe(true);
      }
    });
  }

  it("⑫ 새 키 dividendFiscalYearStartDate는 Zod 통과 후에도 남는다 (침묵 strip 방지)", () => {
    const zod = estateItemSchema.safeParse(OK);
    expect(zod.success).toBe(true);
    if (zod.success) {
      expect((zod.data as Record<string, unknown>).dividendFiscalYearStartDate).toBe("2022-01-01");
    }
  });

  it("과거 저장분에 남은 listedStockDividendDifference(직접 입력)는 파싱을 깨지 않고 무시된다", () => {
    const zod = estateItemSchema.safeParse({ ...OK, listedStockDividendDifference: 3_000 });
    expect(zod.success).toBe(true);
    if (zod.success) {
      expect((zod.data as Record<string, unknown>).listedStockDividendDifference).toBeUndefined();
    }
  });

  it("신주가 아닌 일반 상장주식은 배당차액 입력 없이 통과 (회귀)", () => {
    const item = { ...OK, isCapitalIncreaseUnlistedShare: undefined, faceValuePerShare: undefined, priorDividendRate: undefined, dividendFiscalYearStartDate: undefined, dividendBaseDate: undefined };
    expect(validateListedStockBesshi(item as unknown as EstateItem, "2022-09-30")).toBeNull();
    expect(estateItemSchema.safeParse(item).success).toBe(true);
  });
});
