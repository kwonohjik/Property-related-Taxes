/**
 * 감자 §39의2 불균등 명부 — 무상감자(소각대가 0원) 입력 경로 anchor.
 *
 * 집행기준 39의2-29의2-5 「감자에 따른 증여이익의 계산사례」는 乙이 500주를 **무상으로** 감자한다.
 * 종전에는 세 곳이 0을 「미입력」으로 읽어 이 사례 자체를 입력할 수 없었다:
 *   ⑧ validate — `parseAmount(row.redemptionPrice) <= 0` → 「소각대가를 입력하세요」
 *   ④ API 변환 — `parseAmount(...) || undefined` → 0이 사라져 ⑫가 막음
 *   ⑫ Zod refine — `pos(r.redemptionPricePerShare)`
 * 이제 **공란만** 미입력이다(자동 fallback 금지 원칙은 그대로) — 0은 정당한 값이다.
 * 엔진은 `redemptionPricePerShare ?? 0`이라 숫자 영향은 없다(교재 anchor: capital-decrease-39-2-29-2-5.anchor.test.ts).
 */
import { describe, it, expect } from "vitest";

import { validateDeemedInput } from "@/lib/calc/gift-deemed-validate";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { INITIAL_DEEMED, type DeemedFormState, type CdShareholderRow } from "@/components/calc/deemed-gift/shared";

const row = (name: string, pre: string, redeemed: string, price: string): CdShareholderRow => ({
  id: `r-${name}`,
  name,
  preShares: pre,
  redeemedShares: redeemed,
  redemptionPrice: price,
  relationGroup: "family",
});

const form = (redemptionPrice: string): DeemedFormState =>
  ({
    ...INITIAL_DEEMED,
    giftDate: "2025-04-01",
    type: "capital_decrease",
    cdMode: "multi",
    cdSharePrice: "15000",
    cdFaceValue: "5000",
    cdPreTotalShares: "2000",
    cdShareholders: [row("甲", "1200", "0", ""), row("乙", "500", "500", redemptionPrice), row("丙", "300", "0", "")],
  }) as DeemedFormState;

describe("[CD-FREE-REDEMPTION] 무상감자 — 소각대가 0은 정당한 입력, 공란만 미입력", () => {
  it("⑧ 0 입력은 통과한다", () => {
    expect(validateDeemedInput(form("0"))).toBeNull();
  });
  it("⑧ 공란은 계속 막는다 (무상감자면 0을 입력하라고 안내)", () => {
    expect(validateDeemedInput(form(""))).toBe("2번째 주주는 감자주주이므로 소각대가를 입력하세요 (무상감자면 0)");
  });
  it("⑧ 양성 쌍둥이 — 양수 입력도 통과한다", () => {
    expect(validateDeemedInput(form("9000"))).toBeNull();
  });
  it("④ 0은 0으로, 공란은 undefined로 엔진 입력에 닿는다", () => {
    const pick = (f: DeemedFormState) => {
      const input = buildDeemedGiftInput(f) as { shareholders: { name: string; redemptionPricePerShare?: number }[] };
      return input.shareholders.find((s) => s.name === "乙")?.redemptionPricePerShare;
    };
    expect(pick(form("0"))).toBe(0);
    expect(pick(form(""))).toBeUndefined();
    expect(pick(form("9000"))).toBe(9000);
  });
});
