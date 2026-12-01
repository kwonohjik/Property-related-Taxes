/**
 * 증여이익(§35) 이력 레코드 픽스처 — `DeemedGiftCalculator`가 저장하는 모양 그대로(V-29):
 * `inputData` = 폼 전체(`DeemedFormState`), `resultData` = 엔진 결과(`calcBargainTransferGift`).
 */
import type { CalculationRecord } from "@/lib/storage/types";
import { INITIAL_DEEMED, type DeemedFormState } from "@/components/calc/deemed-gift/deemed-form-state";
import { buildDeemedGiftInput } from "@/lib/calc/gift-deemed-api";
import { calcBargainTransferGift } from "@/lib/tax-engine/gift-deemed/bargain-transfer";

export function bargRecord(id: string, createdAt: string, patch: Partial<DeemedFormState>): CalculationRecord {
  const form: DeemedFormState = { ...INITIAL_DEEMED, type: "bargain_transfer", giftDate: "2026-03-01", ...patch };
  const input = buildDeemedGiftInput(form);
  if (input.type !== "bargain_transfer") throw new Error("fixture");
  const { type: _t, ...rest } = input;
  void _t;
  const result = calcBargainTransferGift(rest);
  return {
    id,
    userId: "u1",
    taxType: "gift_deemed",
    title: `증여이익 — 저가양수·고가양도 (${id})`,
    inputData: form as unknown as Record<string, unknown>,
    resultData: result as unknown as Record<string, unknown>,
    taxLawVersion: "2026-03-01",
    linkedCalculationId: null,
    clientId: null,
    createdAt,
    updatedAt: createdAt,
  } as CalculationRecord;
}
