/**
 * 상증령 §52의2③ · 상증규 §16의3② — 상장주식 매매거래정지·관리종목 사용자 선언.
 * (집행기준 63-52의2-3 대조 2026-12-10)
 *
 * 술어 1개(`listedStockTradingRestrictionIssue`)를 ⑧(상속 최종·1단계 게이트·증여 게이트·주식 평가 도구)과
 * ⑫(listedStockItemSchema)가 공유한다. 같은 격자에서 ⑧ 통과 ⟺ ⑫ 통과를 대조하고,
 * 예외(normal_trading_exception) 고지가 결과 warnings에 실리는지 본다.
 */
import { describe, expect, it } from "vitest";
import { collectStepErrors } from "@/components/calc/InheritanceTaxFormErrors";
import { INITIAL_FORM } from "@/components/calc/inheritance/shared";
import type { FormState } from "@/components/calc/inheritance/shared";
import { stockValuationGateError } from "@/components/calc/gift-tax-form-validate-items";
import { validateListedStockBesshi } from "@/lib/calc/inheritance-validate";
import { buildStockValuationResult } from "@/lib/calc/stock-valuation-tool";
import { computeEffectiveValuation } from "@/lib/calc/estate-item-valuation";
import { computeInheritanceSummary } from "@/lib/stores/inheritance-summary";
import { listedStockItemSchema } from "@/lib/validators/estate-item-schema";
import { evaluateListedStock } from "@/lib/tax-engine/property-valuation/listed-stock";
import {
  listedStockTradingRestrictionIssue,
  listedStockTradingRestrictionNotice,
  TRADING_RESTRICTION_BLOCK_MESSAGE,
  TRADING_RESTRICTION_EXCEPTION_NOTICE,
  TRADING_RESTRICTION_KIND_MISSING_MESSAGE,
} from "@/lib/tax-engine/property-valuation/listed-stock-trading-restriction";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

const D = "2025-03-01";
const listed = (extra: Partial<EstateItem> = {}): EstateItem =>
  ({
    id: "ls", category: "listed_stock", name: "상장전자",
    listedStockAvgPrice: 50_000, listedStockShares: 1_000, ...extra,
  }) as EstateItem;

const TOGGLE = [undefined, false, true] as const;
const KIND = [undefined, "exchange_standard", "normal_trading_exception"] as const;

describe("§52의2③ 술어 — 격자 9조합", () => {
  it("토글 OFF·미설정이면 kind와 무관하게 통과(kind 잔존 무시)", () => {
    for (const t of [undefined, false] as const) {
      for (const k of KIND) {
        expect(listedStockTradingRestrictionIssue(listed({ listedStockTradingRestriction: t, listedStockTradingRestrictionKind: k }))).toBeNull();
        expect(listedStockTradingRestrictionNotice(listed({ listedStockTradingRestriction: t, listedStockTradingRestrictionKind: k }))).toBeNull();
      }
    }
  });
  it("ON + 미선택 = 선택 필요 오류", () => {
    const r = listedStockTradingRestrictionIssue(listed({ listedStockTradingRestriction: true }));
    expect(r?.message).toBe(TRADING_RESTRICTION_KIND_MISSING_MESSAGE);
    expect(r?.field).toBe("listedStockTradingRestrictionKind");
  });
  it("ON + exchange_standard = 차단(비상장 평가 안내)", () => {
    const r = listedStockTradingRestrictionIssue(
      listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "exchange_standard" }),
    );
    expect(r?.message).toBe(TRADING_RESTRICTION_BLOCK_MESSAGE);
    expect(r?.message).toContain("상증령 §52의2 ③");
    expect(r?.message).toContain("비상장주식");
  });
  it("ON + normal_trading_exception = 통과 + 고지", () => {
    const item = listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "normal_trading_exception" });
    expect(listedStockTradingRestrictionIssue(item)).toBeNull();
    expect(listedStockTradingRestrictionNotice(item)).toBe(TRADING_RESTRICTION_EXCEPTION_NOTICE);
  });
  it("상장주식이 아니면 읽지 않는다", () => {
    const other = { ...listed({ listedStockTradingRestriction: true }), category: "unlisted_stock" } as EstateItem;
    expect(listedStockTradingRestrictionIssue(other)).toBeNull();
  });
  it("차단·고지 문구에 유리·불리·절감 표현이 없다", () => {
    for (const m of [TRADING_RESTRICTION_BLOCK_MESSAGE, TRADING_RESTRICTION_EXCEPTION_NOTICE, TRADING_RESTRICTION_KIND_MISSING_MESSAGE]) {
      expect(m).not.toMatch(/유리|불리|절감|절세/);
    }
  });
});

describe("⑧ = ⑫ 정합 격자", () => {
  it("토글×kind 9조합 — ⑧ 통과 ⟺ ⑫ 통과", () => {
    const mismatch: string[] = [];
    for (const t of TOGGLE) {
      for (const k of KIND) {
        const item = listed({ listedStockTradingRestriction: t, listedStockTradingRestrictionKind: k });
        const fe8 = validateListedStockBesshi(item, D) === null;
        const fe12 = listedStockItemSchema.safeParse(item).success;
        if (fe8 !== fe12) mismatch.push(`toggle=${t} kind=${k} ⑧=${fe8} ⑫=${fe12}`);
      }
    }
    expect(mismatch).toEqual([]);
  });
  it("⑫는 신규 두 필드를 침묵 strip하지 않는다", () => {
    const r = listedStockItemSchema.safeParse(
      listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "normal_trading_exception" }),
    );
    expect(r.success).toBe(true);
    if (r.success) {
      expect(r.data.listedStockTradingRestriction).toBe(true);
      expect(r.data.listedStockTradingRestrictionKind).toBe("normal_trading_exception");
    }
  });
  it("⑫ 오류 path = listedStockTradingRestrictionKind", () => {
    const r = listedStockItemSchema.safeParse(listed({ listedStockTradingRestriction: true }));
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.some((i) => i.path[0] === "listedStockTradingRestrictionKind")).toBe(true);
  });
});

describe("⑧ 호출 경로 — 상속·증여·평가 도구", () => {
  const blocked = listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "exchange_standard" });
  it("상속 1단계 게이트가 막는다", () => {
    const f: FormState = { ...INITIAL_FORM, deathDate: D, stockItems: [blocked] };
    expect(collectStepErrors(1, f)).toContain(validateListedStockBesshi(blocked, D));
    expect(validateListedStockBesshi(blocked, D)).toContain(TRADING_RESTRICTION_BLOCK_MESSAGE);
  });
  it("증여 주식 평가 게이트가 막는다", () => {
    const err = stockValuationGateError({ giftItems: [], stockItems: [blocked], giftDate: D });
    expect(err).not.toBeNull();
    expect(err).toContain(TRADING_RESTRICTION_BLOCK_MESSAGE);
  });
  it("증여 게이트는 ON + 미선택도 막는다", () => {
    const unselected = listed({ listedStockTradingRestriction: true });
    expect(stockValuationGateError({ giftItems: [], stockItems: [unselected], giftDate: D })).toContain(
      TRADING_RESTRICTION_KIND_MISSING_MESSAGE,
    );
  });
  it("주식 평가 도구는 errors에 싣고 평가액에서 뺀다", () => {
    const r = buildStockValuationResult([blocked], D);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].message).toContain(TRADING_RESTRICTION_BLOCK_MESSAGE);
    expect(r.items).toHaveLength(0);
  });
  it("토글 OFF 기존 입력은 회귀 없음", () => {
    const r = buildStockValuationResult([listed()], D);
    expect(r.errors).toHaveLength(0);
    expect(r.items[0].valuationAmount).toBe(50_000_000);
  });
});

describe("⑥ 합계 — 차단 종목은 금액으로 잡지 않는다 (14지점 점검 FAIL 수정)", () => {
  const OFF = 50_000_000; // 50,000원 × 1,000주 (할증 없음)
  it("토글 OFF·미설정은 평가액 그대로(회귀)", () => {
    expect(computeEffectiveValuation(listed(), D)).toBe(OFF);
    expect(computeEffectiveValuation(listed({ listedStockTradingRestriction: false, listedStockTradingRestrictionKind: "exchange_standard" }), D)).toBe(OFF);
  });
  it("ON + exchange_standard → 0원(⑧·⑫가 막는 입력)", () => {
    expect(computeEffectiveValuation(listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "exchange_standard" }), D)).toBe(0);
  });
  it("ON + 미선택 → 0원", () => {
    expect(computeEffectiveValuation(listed({ listedStockTradingRestriction: true }), D)).toBe(0);
  });
  it("ON + 정상 거래 예외 → 평가액 그대로", () => {
    expect(computeEffectiveValuation(listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "normal_trading_exception" }), D)).toBe(OFF);
  });
  it("상속 요약 합계에도 차단 종목이 빠진다", () => {
    const sum = (items: EstateItem[]) =>
      computeInheritanceSummary(
        { ...INITIAL_FORM, deathDate: D, estateItems: [], stockItems: items } as unknown as Parameters<typeof computeInheritanceSummary>[0],
        null,
      ).totalEstate;
    const blockedItem = listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "exchange_standard" });
    expect(sum([listed()])).toBeGreaterThan(0);
    expect(sum([blockedItem])).toBe(0);
  });
});

describe("예외 선언 — 평가액 불변 + warnings 고지", () => {
  it("예외 선택해도 평가액은 토글 OFF와 같고 warnings에만 고지가 붙는다", () => {
    const off = evaluateListedStock(listed(), { valuationDate: D });
    const exc = evaluateListedStock(
      listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "normal_trading_exception" }),
      { valuationDate: D },
    );
    expect(exc.valuatedAmount).toBe(off.valuatedAmount);
    expect(off.warnings ?? []).not.toContain(TRADING_RESTRICTION_EXCEPTION_NOTICE);
    expect(exc.warnings).toContain(TRADING_RESTRICTION_EXCEPTION_NOTICE);
  });
  it("주식 평가 도구 notices에도 실린다", () => {
    const r = buildStockValuationResult(
      [listed({ listedStockTradingRestriction: true, listedStockTradingRestrictionKind: "normal_trading_exception" })],
      D,
    );
    expect(r.errors).toHaveLength(0);
    expect(r.notices[0]?.messages).toContain(TRADING_RESTRICTION_EXCEPTION_NOTICE);
  });
});
