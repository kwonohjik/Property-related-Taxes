/**
 * 양도세 부담부증여 사전증여 행 — 폼(string) → API·엔진 입력(number) 변환의 단일 소스.
 * ④(`buildBurdenedGiftInfo`)·⑧ R-6 차단(`validateBurdenedGiftAsset`)·⑤ 칸 노출(`BurdenedGiftPriorGiftsBlock`)이 같이 쓴다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { burdenedGiftDonor } from "@/lib/tax-engine/burdened-gift-gift-tax";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";

type BgPriorRow = NonNullable<AssetForm["bgPriorGifts"]>[number];
type BgPriorInput = NonNullable<BurdenedGiftInfo["priorGiftsWithin10Years"]>[number];

/** 3-state 금액 칸 — 공란은 미입력(키 없음), "0"은 0(입력함) */
function optionalAmount<K extends string>(key: K, raw: string | undefined): Partial<Record<K, number>> {
  return (raw ?? "").trim() !== "" ? ({ [key]: parseAmount(raw ?? "") } as Record<K, number>) : {};
}

/** 자산 단위 조건 — 행 칸이 쓰이는가(화면 노출·④·⑧ 공용) */
export interface BgPriorRowContext {
  /** 세대생략(§57) — 「당시 세대생략 할증세액」 칸 */
  isGenerationSkip: boolean;
  /** 관계가 직계존속(미선택 = 엔진 기본값 직계존속 성년) — §47② 괄호 「그 직계존속의 배우자」 회차의 「증여자 사망일」 칸 */
  ascendant: boolean;
  /** 배우자가 아닌 관계 — 같은 §53 공제 구분에 다른 증여자가 있을 수 있다(조부모·다른 친족 등) 「다른 사람의 증여」 칸 */
  otherDonor: boolean;
  /** 지금 성년인 직계존속 증여(미선택 포함) — 다른 사람의 증여 때 미성년이었는지 묻는다(§53 2호 단서) */
  adultAscendant: boolean;
}

export function bgPriorRowContext(asset: Pick<AssetForm, "bgDonorRelation" | "bgIsGenerationSkip">): BgPriorRowContext {
  return {
    isGenerationSkip: asset.bgIsGenerationSkip === true,
    ascendant: !asset.bgDonorRelation || asset.bgDonorRelation.startsWith("lineal_ascendant"),
    otherDonor: asset.bgDonorRelation !== "spouse",
    adultAscendant: !asset.bgDonorRelation || asset.bgDonorRelation === "lineal_ascendant_adult",
  };
}

/** 이번 증여자와 다른 사람의 증여로 쓰이는 행인가 — 관계를 배우자로 바꾸면 남은 표시는 무시한다(⑤·④·⑧ 공용) */
export function isOtherDonorRow(row: Pick<BgPriorRow, "fromOtherDonor">, ctx: Pick<BgPriorRowContext, "otherDonor">): boolean {
  return ctx.otherDonor && row.fromOtherDonor === true;
}

type BgDonorFields = Pick<AssetForm, "bgDonorRelation" | "bgIsGenerationSkip">;

/**
 * 이번 증여자를 바꾸는 입력(관계·세대생략)의 patch — 「다른 사람의 증여」는 이번 증여자 기준의 답이라 증여자가 바뀌면 지운다.
 * 남겨 두면 이번 증여자 본인의 앞 증여가 합산에서 빠진다. 지운 행은 ⑧이 과세표준·산출세액을 다시 요구한다(수증자 성년·미성년만 바뀌면 그대로).
 */
export function bgDonorChangePatch(
  asset: BgDonorFields & Pick<AssetForm, "bgPriorGifts">,
  change: Partial<BgDonorFields>,
): Partial<AssetForm> {
  const donorOf = (a: BgDonorFields) =>
    burdenedGiftDonor({ donorRelation: a.bgDonorRelation || undefined, isGenerationSkip: a.bgIsGenerationSkip });
  const rows = asset.bgPriorGifts ?? [];
  if (donorOf(asset) === donorOf({ ...asset, ...change }) || !rows.some((r) => r.fromOtherDonor)) return change;
  return { ...change, bgPriorGifts: rows.map((r) => ({ ...r, fromOtherDonor: undefined, doneeWasMinorAtGift: undefined })) };
}

/** 증여일·가액 > 0 행만 싣는다(나머지는 ⑧이 막는다) */
export function toBgPriorGiftsInput(
  rows: readonly BgPriorRow[] | undefined,
  ctx: BgPriorRowContext,
): BgPriorInput[] | undefined {
  if (!rows || rows.length === 0) return undefined;
  return rows
    .filter((p) => p.giftDate && parseAmount(p.giftAmount) > 0)
    .map((p): BgPriorInput => {
      // 다른 사람의 증여 — 증여일·가액만 쓴다(§53 순차 공제). 숨은 칸에 남은 값은 싣지 않는다
      if (isOtherDonorRow(p, ctx)) {
        return { giftDate: p.giftDate, giftAmount: parseAmount(p.giftAmount), giftTaxPaid: 0, fromOtherDonor: true,
          ...(ctx.adultAscendant && p.doneeWasMinorAtGift === true ? { doneeWasMinorAtGift: true } : {}) };
      }
      return {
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
        // §57 — 종전에 납부한 할증과세액(상증령 §46의3②). 세대생략일 때만 — 남은 값이 할증을 줄이지 않게
        ...(ctx.isGenerationSkip ? optionalAmount("additionalGenerationSkipSurcharge", p.surcharge) : {}),
        // 직계존속의 배우자 회차 — 이번 증여일 전 사망이면 엔진이 §47② 합산에서 빼고 §58을 곱셈 안분한다(증여세 마법사와 같은 엔진 경로)
        ...(ctx.ascendant && p.donorDeceasedDate ? { donorDeceasedDate: p.donorDeceasedDate } : {}),
        // §58① 단서 — 부과제척기간 만료 회차(공제 제외·합산 유지). ⑧·⑫ `giftPriorTimeBarredIssue`가 같은 날 표시 불일치 등을 막는다
        ...(p.giftTaxTimeBarred === true ? { giftTaxTimeBarred: true } : {}),
      };
    });
}

/** ⑧·⑤ R-6 판정 입력 — ④가 싣는 관계·세대생략·사전증여 행과 같은 값 */
export function bgR6InfoFromAsset(
  asset: Pick<AssetForm, "bgDonorRelation" | "bgIsGenerationSkip" | "bgPriorGifts">,
): Pick<BurdenedGiftInfo, "donorRelation" | "isGenerationSkip" | "priorGiftsWithin10Years"> {
  return {
    donorRelation: asset.bgDonorRelation ? asset.bgDonorRelation : undefined,
    isGenerationSkip: asset.bgIsGenerationSkip || undefined,
    priorGiftsWithin10Years: toBgPriorGiftsInput(asset.bgPriorGifts, bgPriorRowContext(asset)),
  };
}
