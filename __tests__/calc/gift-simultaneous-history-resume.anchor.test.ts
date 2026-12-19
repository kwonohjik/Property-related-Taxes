/**
 * 동시증여 추가 건 — 이력 저장 모양·헤드라인·「편집」 재계산 (사용자 결정 A, 2026-12-19)
 *
 * 저장 모양: 자동 저장·수동 저장·결과 PDF가 같은 헬퍼(`withGiftSimultaneousResults`)로
 *   건 0 결과 최상위 + `simultaneousResults`·`simultaneousResultLabels`를 싣는다. 추가 건이 없으면 건 0 결과 그대로(같은 참조).
 * 헤드라인: 금액은 건 0(결과 화면 맨 위 카드 — RO2612 A1) 그대로, 추가 건이 저장된 이력은 라벨만 「주 건(건 0) 납부세액」.
 *
 * 사례(운영 경로 ④ → POST /api/calc/gift): 2025-06-01 부 → 성년 자녀 현금 2억(건 0) + 같은 날 조부 → 같은 수증자 현금 3억(건 1, 세대생략).
 *   직계존속 증여재산공제 5천만원을 두 건이 2:3으로 나눠 건 0 과세표준 1.8억 → 산출 26,000,000 × (1 − 3%) = 25,220,000,
 *   건 1 과세표준 2.7억 → 산출 44,000,000 + 세대생략 할증 13,200,000 = 57,200,000 × (1 − 3%) = 55,484,000.
 *   수증자 총 납부세액 합계 80,704,000.
 */
import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";

import { POST as GIFT } from "@/app/api/calc/gift/route";
import { INITIAL_FORM } from "@/components/calc/gift-tax-form-shared";
import type { FormState } from "@/components/calc/gift-tax-form-shared";
import type { GiftSubFormState } from "@/components/calc/gift-tax-form-shared";
import { normalizeRestoredFormDates } from "@/components/calc/inheritance/normalize-restored-form-dates";
import { RATE_LIMIT_BYPASS_HEADER } from "@/lib/api/rate-limit";
import { buildSimultaneousGiftInputs } from "@/lib/calc/gift-api";
import { withGiftSimultaneousResults } from "@/lib/calc/gift-simultaneous-total";
import { storedGiftSimultaneousTotal } from "@/lib/calc/gift-simultaneous-total";
import { filterPriorGiftCandidates } from "@/lib/calc/prior-gift-lookup";
import { historyHeadlineLabel } from "@/lib/calc/result-headline-tax";
import { resolveStoredHeadlineTax } from "@/lib/calc/result-headline-tax";
import type { CalculationRecord } from "@/lib/storage/types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

const EOK = 100_000_000;
const cash = (id: string, v: number): EstateItem => ({ id, category: "cash", name: id, marketValue: v }) as EstateItem;

const { simultaneousGiftForms: _omit, donor: _donor, ...subBase } = INITIAL_FORM;
const sub: GiftSubFormState = {
  ...subBase,
  donor: "grandparent",
  isGenerationSkip: true,
  giftDate: "2025-06-01",
  giftItems: [cash("g", 3 * EOK)],
};
const form: FormState = {
  ...INITIAL_FORM,
  giftDate: "2025-06-01",
  donor: "father",
  giftItems: [cash("f", 2 * EOK)],
  simultaneousGiftForms: [sub],
};

/** GiftTaxForm handleCalculate와 같은 body → 응답 { result, simultaneousResults } */
async function postGift(f: FormState): Promise<{ result: GiftTaxResult; simultaneousResults: GiftTaxResult[] }> {
  const inputs = buildSimultaneousGiftInputs(f);
  const body = inputs.length > 1 ? { ...inputs[0], simultaneousGiftForms: inputs.slice(1) } : inputs[0];
  const res = await GIFT(
    new NextRequest("http://localhost/api/calc/gift", {
      method: "POST",
      headers: { "Content-Type": "application/json", [RATE_LIMIT_BYPASS_HEADER]: "1" },
      body: JSON.stringify(body),
    }),
  );
  const json = await res.json();
  if (!json.success) throw new Error(JSON.stringify(json));
  return { result: json.result, simultaneousResults: json.simultaneousResults ?? [] };
}

const LABELS = ["조부모로부터 — 300,000,000원 증여"];

describe("동시증여 이력 — 「편집」 재계산 재현", () => {
  it("폼 JSON 왕복 + normalizeRestoredFormDates 뒤 재계산 = 원래 건별 결정세액(25,220,000 / 55,484,000)", async () => {
    const before = await postGift(form);
    // GiftTaxForm 마운트 복원과 같은 식: setForm((prev) => ({ ...prev, ...normalizeRestoredFormDates(parsed) }))
    const parsed = JSON.parse(JSON.stringify(form)) as Partial<FormState>;
    const restored: FormState = { ...INITIAL_FORM, ...normalizeRestoredFormDates(parsed) };
    expect(restored.simultaneousGiftForms).toHaveLength(1);
    expect(restored.simultaneousGiftForms?.[0].donor).toBe("grandparent");
    expect(restored.simultaneousGiftForms?.[0].giftItems[0].marketValue).toBe(3 * EOK);
    const after = await postGift(restored);
    expect([before.result.finalTax, ...before.simultaneousResults.map((r) => r.finalTax)]).toEqual([25_220_000, 55_484_000]);
    expect([after.result.finalTax, ...after.simultaneousResults.map((r) => r.finalTax)]).toEqual([25_220_000, 55_484_000]);
  });
});

describe("동시증여 이력 — 저장 모양·헤드라인", () => {
  it("추가 건이 있으면 건 0 최상위 + simultaneousResults·Labels · 헤드라인 금액은 건 0 · 라벨 「주 건(건 0) 납부세액」 · 합계 80,704,000", async () => {
    const { result, simultaneousResults } = await postGift(form);
    const stored = JSON.parse(JSON.stringify(withGiftSimultaneousResults(result, simultaneousResults, LABELS)));
    expect(stored.finalTax).toBe(25_220_000);
    expect(stored.simultaneousResults).toHaveLength(1);
    expect(stored.simultaneousResultLabels).toEqual(LABELS);
    expect(resolveStoredHeadlineTax(stored)).toEqual({ kind: "amount", label: "총 납부세액", amount: 25_220_000 });
    expect(historyHeadlineLabel(stored)).toBe("주 건(건 0) 납부세액");
    expect(storedGiftSimultaneousTotal(stored)).toEqual({ count: 1, total: 80_704_000 });
  });

  it("추가 건이 없으면 건 0 결과 그대로(같은 참조·키 추가 없음) — 단건 이력 모양·contentHash 불변 · 라벨 「납부세액」", async () => {
    const { simultaneousGiftForms: _s, ...single } = form;
    const { result, simultaneousResults } = await postGift({ ...single, simultaneousGiftForms: undefined });
    expect(simultaneousResults).toEqual([]);
    const saved = withGiftSimultaneousResults(result, [], []);
    expect(saved).toBe(result);
    expect("simultaneousResults" in saved).toBe(false);
    expect(historyHeadlineLabel(saved)).toBe("납부세액");
    expect(storedGiftSimultaneousTotal(saved)).toBeUndefined();
  });

  it("사전증여 불러오기 — 키가 더해져도 후보(주 건 값)는 주 건만 저장한 옛 모양과 같다", async () => {
    const { result, simultaneousResults } = await postGift(form);
    const rec = (resultData: Record<string, unknown>): CalculationRecord =>
      ({
        id: "h1",
        taxType: "gift",
        clientId: null,
        title: "h1",
        inputData: JSON.parse(JSON.stringify(form)),
        resultData: JSON.parse(JSON.stringify(resultData)),
        createdAt: "2026-01-01T00:00:00Z",
      }) as unknown as CalculationRecord;
    const oldShape = filterPriorGiftCandidates([rec(result as unknown as Record<string, unknown>)], "2026-06-01", null, []);
    const newShape = filterPriorGiftCandidates([rec(withGiftSimultaneousResults(result, simultaneousResults, LABELS))], "2026-06-01", null, []);
    expect(newShape).toEqual(oldShape);
    expect(newShape.candidates[0].hasSimultaneousGifts).toBe(true);
    expect(newShape.candidates[0].grossGiftValue).toBe(2 * EOK);
    expect(newShape.candidates[0].finalTax).toBe(25_220_000);
  });
});
