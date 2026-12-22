/**
 * 양도세 부담부증여 사전증여 행 — 폼(string) → API·엔진 입력(number) 변환의 단일 소스.
 * ④(`buildBurdenedGiftInfo`)·⑧ R-6 차단(`validateBurdenedGiftAsset`)·⑤ 칸 노출(`BurdenedGiftPriorGiftsBlock`)이 같이 쓴다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";

type BgPriorRow = NonNullable<AssetForm["bgPriorGifts"]>[number];
type BgPriorInput = NonNullable<BurdenedGiftInfo["priorGiftsWithin10Years"]>[number];

/** 3-state 금액 칸 — 공란은 미입력(키 없음), "0"은 0(입력함) */
function optionalAmount<K extends string>(key: K, raw: string | undefined): Partial<Record<K, number>> {
  return (raw ?? "").trim() !== "" ? ({ [key]: parseAmount(raw ?? "") } as Record<K, number>) : {};
}

/** 증여일·가액 > 0 행만 싣는다(나머지는 ⑧이 막는다) */
export function toBgPriorGiftsInput(rows: readonly BgPriorRow[] | undefined): BgPriorInput[] | undefined {
  if (!rows || rows.length === 0) return undefined;
  return rows
    .filter((p) => p.giftDate && parseAmount(p.giftAmount) > 0)
    .map((p) => ({
      giftDate: p.giftDate,
      giftAmount: parseAmount(p.giftAmount) || 0,
      giftTaxPaid: parseAmount(p.giftTaxPaid) || 0,
      // §58 Phase A — 당시 산출세액·과세표준 (미입력 시 undefined → §58 미적용, validate에서 강제)
      computedTax: parseAmount(p.computedTax) || undefined,
      giftTaxBase: parseAmount(p.giftTaxBase) || undefined,
      // 부표 3 ⑨ — 그 회차 혼인·출산 공제액. 3-state: 공란 → undefined(미입력), "0" → 0(공제 없음 — 보존), 양수 → 값.
      // `|| undefined`로 쓰면 입력한 0이 미입력으로 둔갑한다. 필수 판정은 ⑧(`bgRoundMarriageBirthIssue`)이 한다.
      ...optionalAmount("roundMarriageBirthDeduction", p.roundMarriageBirthDeduction),
      // §58 R-6 — 그 회차 납부세액공제(재산세과-602)·그 회차 증여세 과세가액. 같은 3-state(0은 「공제 없음」 응답)
      ...optionalAmount("roundPriorTaxCredit", p.roundPriorTaxCredit),
      ...optionalAmount("roundGiftTaxableValue", p.roundGiftTaxableValue),
    }));
}

/** ⑧·⑤ R-6 판정 입력 — ④가 싣는 관계·세대생략·사전증여 행과 같은 값 */
export function bgR6InfoFromAsset(
  asset: Pick<AssetForm, "bgDonorRelation" | "bgIsGenerationSkip" | "bgPriorGifts">,
): Pick<BurdenedGiftInfo, "donorRelation" | "isGenerationSkip" | "priorGiftsWithin10Years"> {
  return {
    donorRelation: asset.bgDonorRelation ? asset.bgDonorRelation : undefined,
    isGenerationSkip: asset.bgIsGenerationSkip || undefined,
    priorGiftsWithin10Years: toBgPriorGiftsInput(asset.bgPriorGifts),
  };
}
