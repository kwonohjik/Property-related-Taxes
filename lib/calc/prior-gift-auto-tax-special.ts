/**
 * 사전증여 기납부 증여세 자동계산 — 조특법 §30의5(창업자금)·§30의6(가업승계) 특례 행 (RO2612 확인 필요 2 · prior-gift-auto-tax.ts에서 분리, 2026-12-16)
 *
 * 외부 호출처는 prior-gift-auto-tax.ts의 재수출을 쓴다 — `isSpecialAutoRow`·`isLegacyGeneralAutoTax`는 자동계산 모듈 내부용.
 */

import { calcSpecialTreatmentStream } from "@/lib/tax-engine/gift-special-stream";
import { earlierSameDoneeSpecialIndices } from "@/lib/calc/special-treatment-era-rule";
import { specialTreatmentBeforeEnactment } from "@/lib/calc/special-treatment-era-rule";
import { FAMILY_BUSINESS_MULTI_DONEE_FROM } from "@/lib/calc/special-treatment-era-rule";
import { familyBusinessMultiDonee } from "@/lib/calc/inheritance-required-inputs";
import { SPECIAL_PRIOR_MULTI_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_NO_DONEE_NOTE } from "@/lib/calc/special-treatment-era-rule";
import { SPECIAL_PRIOR_ZERO_TAX_NOTE } from "@/lib/calc/special-treatment-era-rule";
import type {
  PriorGift,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { autoComputePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax-single";
import { isReplaceablePriorGiftTax } from "@/lib/calc/prior-gift-auto-tax-single";

/** 특례 산식 자동값 대상 — 특례 표시이고 영리법인이 아닌 행 */
export function isSpecialAutoRow(g: PriorGift): boolean {
  return Boolean(g.specialTreatmentType) && g.beneficiaryType !== "corporate";
}

/** 특례 행인데 자동값을 계산하지 않고 기납부 증여세를 직접 입력받아야 하는 이유 */
export type SpecialPriorDirectTaxReason = "no_donee" | "multi_donee";

/**
 * 증여일이 있고 신설 후인 특례 행 중 자동값을 계산하지 않는 행과 그 이유.
 *   - no_donee: 수증자를 고르지 않았다 — 같은 수증자의 앞 특례 증여(합산)와 다른 수증자를 가릴 수 없다.
 *   - multi_donee: §30의6②(2020.1.1. 이후 증여) 가업승계 수증자 2명 이상 — 1인이 모두 받은 것으로 보아 과세하고 각자 세액은
 *     대통령령으로 정하는 방법으로 나눈다. 각자 세액은 계산하지 않는다(확인 필요). 수증자 구분은 `familyBusinessMultiDonee`.
 */
export function specialPriorGiftDirectTaxReason(
  gifts: readonly PriorGift[],
  index: number,
): SpecialPriorDirectTaxReason | null {
  const g = gifts[index];
  if (!isSpecialAutoRow(g) || !g.giftDate || specialTreatmentBeforeEnactment(g.specialTreatmentType, g.giftDate)) return null;
  // 「상속인에게 증여」 켜진 미선택 행은 ⑧·⑫가 먼저 수증자 선택을 요구한다(`checkSpecialTreatmentDoneeRule`) — 이 분기는 토글 꺼진 행
  // (상속인이 아닌 사람)·이력·직접 호출 경로의 자동값 0 유지용으로 남긴다
  if (!g.doneeId) return "no_donee";
  return g.specialTreatmentType === "family_business" &&
    g.giftDate >= FAMILY_BUSINESS_MULTI_DONEE_FROM &&
    familyBusinessMultiDonee(gifts)
    ? "multi_donee"
    : null;
}

/** 특례 행 자동값을 계산할 수 있는가 — 증여일이 있고 신설 후이며, 직접 입력 사유(`specialPriorGiftDirectTaxReason`)가 없는 행 */
export function specialPriorGiftAutoTaxApplies(gifts: readonly PriorGift[], index: number): boolean {
  const g = gifts[index];
  if (!isSpecialAutoRow(g) || !g.giftDate || specialTreatmentBeforeEnactment(g.specialTreatmentType, g.giftDate)) return false;
  return specialPriorGiftDirectTaxReason(gifts, index) === null;
}

/** 특례 스트림 — 증여일 구간 가장 큰 한도 옵션 · 사전증여 행은 연령 요건을 다시 묻지 않는다 */
function specialStream(t: PriorGift, priors: PriorGift[]) {
  return calcSpecialTreatmentStream(
    t.giftAmount ?? 0,
    priors,
    {
      isFiledOnTime: false, // 특례 스트림은 읽지 않는다(§69는 §30의5⑪(2022.12.31.까지 ⑩)로 배제)
      specialTreatment: t.specialTreatmentType,
      startupNewHiresAtLeast10: true,
      // 어느 구간에서든 가장 큰 한도가 되는 햇수(2027.7.1.~ 50년 이상 1,000억)
      familyBusinessYears: 50,
    },
    t.giftDate,
    // 사전증여 행은 「특례로 과세된 회차」의 기록이다 — 증여자·연령 요건(§30의5①·§30의6①)을 다시 묻지 않는다.
    //   중복 적용 배제(§30의5⑭·§30의6⑦)도 다시 판정하지 않는다("recorded") — 같은 수증자 두 유형 기록 행은 상속 ⑧·⑫가 막는다.
    "recorded",
    [],
    { ageRequirementRecorded: true },
  );
}

/** 특례 스트림 세액 */
function specialStreamTax(t: PriorGift, priors: PriorGift[]): number {
  return specialStream(t, priors).finalTax;
}

/**
 * ⑧·⑫ 단일 술어 — 자동값을 계산하지 않는 특례 행의 기납부 증여세가 비었거나 예전 일반 산식 자동값이면 직접 입력을 요구하는 문구.
 * 빈 값은 그 행 혼자 특례 세액이 0보다 클 때만 막는다 — 같은 수증자 합산 세액(앞 회차 공제 사용)이나 1인 의제 안분 세액은
 * 그보다 작을 수 없어 0이 될 수 없고, 혼자 세액이 0인 금액(공제 이하)은 0이 맞을 수 있다.
 * 이력에서 불러온 행·직접 입력한 값은 막지 않는다. 직접 친 0(manual 표지)도 직접 입력한 값이다 — 통과시키고
 * 신고서 확인을 알린다(`specialPriorGiftZeroTaxNotice`).
 */
export function specialPriorGiftDirectTaxIssue(gifts: readonly PriorGift[], index: number): string | null {
  const reason = specialPriorGiftDirectTaxReason(gifts, index);
  if (!reason) return null;
  const g = gifts[index];
  if (isManualZeroTax(g)) return null;
  const stale = g.giftTaxPaid ? isLegacyGeneralAutoTax(g) : specialStreamTax(g, []) > 0;
  if (!stale) return null;
  return reason === "multi_donee" ? SPECIAL_PRIOR_MULTI_DONEE_NOTE : SPECIAL_PRIOR_NO_DONEE_NOTE;
}

/** 세액 칸에 사용자가 직접 친 0 — 빈칸(auto)·표지 없는 0(이력·옛 저장분)은 아니다 */
function isManualZeroTax(g: PriorGift): boolean {
  return g.priorGiftTaxSource === "manual" && g.giftTaxPaid === 0;
}

/** ⑤ 그 행 안내 — 자동값이 없는 특례 행에 직접 친 0. 혼자 세액이 0원인 금액(공제 이하)은 0이 맞으므로 알리지 않는다 */
export function specialPriorGiftZeroTaxNotice(g: PriorGift, reason: SpecialPriorDirectTaxReason | null): string | null {
  return reason !== null && isManualZeroTax(g) && specialStreamTax(g, []) > 0 ? SPECIAL_PRIOR_ZERO_TAX_NOTE : null;
}

/** 결과 「주의 사항」 — 위 안내를 증여일과 함께(행마다 1건) */
export function specialPriorGiftZeroTaxWarnings(gifts: readonly PriorGift[] | undefined): string[] {
  return (gifts ?? []).flatMap((g, i, list) => {
    if (g.giftTaxTimeBarred) return []; // 만료 회차는 공제하지 않는다
    const note = specialPriorGiftZeroTaxNotice(g, specialPriorGiftDirectTaxReason(list, i));
    return note ? [`${g.giftDate.replaceAll("-", ".")}. 특례 증여의 기납부 증여세를 0원으로 계산했습니다. ${note}`] : [];
  });
}

/** 사전증여 목록 — 첫 위반 회차를 「사전증여 N: …」으로 (⑧). ⑫는 회차 경로마다 같은 문구 */
export function priorGiftsSpecialDirectTaxError(gifts: readonly PriorGift[] | undefined): string | null {
  const list = gifts ?? [];
  for (let i = 0; i < list.length; i++) {
    const m = specialPriorGiftDirectTaxIssue(list, i);
    if (m) return `사전증여 ${i + 1}: ${m}`;
  }
  return null;
}

/**
 * 상속세 사전증여 특례 행의 기납부 증여세 자동값 — 상증법 §28① 「증여 당시의 그 증여재산에 대한 증여세산출세액」.
 *
 * 증여세 계산기와 같은 산식(gift-special-stream.ts calcSpecialTreatmentStream · 연혁표 special-treatment-eras.ts)을
 * 그 행 증여일로 부른다. 같은 수증자·같은 유형 앞 회차(증여일 순, 같은 날이면 입력 순)는 합산하고 그 행에 입력된
 * 기납부 증여세를 기납부 특례세액으로 뺀다(창업자금 §30의5① 후단. 가업승계 합산 근거는 확인 필요 —
 * `earlierSameDoneeSpecialIndices`).
 * 한도는 증여일 구간에서 가능한 가장 큰 한도(10명 이상 신규 고용·영위 50년)로 둔다 — 그 행의 한도(2016.1.1. 이후 창업은 그 행
 * 「10명 이상 신규 고용」 표시 한도 · 2023.1.1. 이후 가업은 그 행 영위기간 한도)를 넘는 금액은 ⑧·⑫가 막고
 * (`checkSpecialTreatmentLimitRule`), 한도 안 금액은 특례 세율 산식이 한도와 무관하므로 어느 한도로 두어도 자동값이 같다
 * (최소 한도로 자르면 고용 표시가 켜진 행이 두 한도 사이에서 과소해진다).
 * 증여일이 비었거나 신설 전이면 0, 직접 입력 사유(`specialPriorGiftDirectTaxReason`)가 있으면 0 — 그 값은 ⑧·⑫
 * (`specialPriorGiftDirectTaxIssue`)가 직접 입력을 요구한다.
 */
export function specialPriorGiftTaxAt(gifts: readonly PriorGift[], index: number): number {
  if (!specialPriorGiftAutoTaxApplies(gifts, index)) return 0;
  return specialStreamTax(gifts[index], specialPriorsAt(gifts, index));
}

/**
 * 같은 수증자·같은 유형 앞 회차 — 그 행에 입력된 기납부 증여세를 기납부 특례세액으로.
 * 상속 모드의 부과제척기간 만료 표시(§28① 단서 — 상속세 결정 때 기준)는 그 회차 당시 증여세 계산(§58① 단서 — 그 증여세 결정 때 기준)과
 * 시점이 달라 앞 회차 공제에 옮기지 않는다(giftTaxTimeBarred 제거 — 자동값은 표시와 무관하게 종전 그대로).
 */
function specialPriorsAt(gifts: readonly PriorGift[], index: number): PriorGift[] {
  return earlierSameDoneeSpecialIndices(gifts, index).map((i) => ({
    ...gifts[i],
    priorSpecialTaxPaid: gifts[i].giftTaxPaid ?? 0,
    giftTaxTimeBarred: undefined,
  }));
}

/**
 * 그 행 값이 앱이 채운 특례 자동값인가 — 지금 산식 값이거나, 상증법 §58② 한도(사용자 결정 2026-12-21 — gift-special-prior-credit.ts)
 * 전에 앱이 채운 값(앞 회차 기납부 세액 전액 차감 = max(0, 산출세액 − 낸 세액 합계)). 한도 전 값까지 알아봐야 그때 저장한 자동값이
 * 사용자가 친 값으로 오인되지 않는다 — ④ 앞 회차 교체 연쇄(`applySpecialPriorGiftTaxMigration`)·목록 갱신 추정(`isAutoPriorGiftTax`) 공용.
 */
export function isSpecialPriorGiftAutoValue(gifts: readonly PriorGift[], index: number): boolean {
  if (!specialPriorGiftAutoTaxApplies(gifts, index)) return false;
  const v = gifts[index].giftTaxPaid;
  const s = specialStream(gifts[index], specialPriorsAt(gifts, index));
  return v === s.finalTax || v === Math.max(0, s.grossSpecialTax - s.priorSpecialTaxPaid);
}

/**
 * 특례 행에 남은 예전 자동값인가 — 이 수정 전에는 특례 행도 일반 산식(§53 공제 + §56 세율, 그 행 증여일 또는 시기 표본)으로
 * 채웠다. 이력에서 불러온 행(sourceCalculationId)·사용자가 친 값(manual 표지)·0은 아니다.
 * ⑧·⑫ 공용 — manual 항은 ⑫ priorGiftSchema가 표지를 통과시켜야 성립한다(RO2612 별건 O 사용자 결정 O-2: 직접 입력 사유 행에
 * 예전 값과 같은 사실값을 치면 ⑧·⑫가 함께 막던 막다른 길을 푼다).
 */
export function isLegacyGeneralAutoTax(g: PriorGift): boolean {
  const v = g.giftTaxPaid;
  if (!v || g.sourceCalculationId || g.priorGiftTaxSource === "manual") return false;
  const amount = g.giftAmount ?? 0;
  return v === autoComputePriorGiftTax(amount, g.doneeRelation, g.giftDate) || isReplaceablePriorGiftTax(v, amount, g.doneeRelation);
}

/**
 * 저장된 특례 행의 예전 일반 산식 자동값을 특례 자동값으로 바꾼다 (사용자 결정 2-2 ② — ④ API 변환·화면 표시 공용).
 * 그 행 뒤 같은 수증자 특례 행이 자동값이면 함께 다시 계산한다(앞 회차 세액을 빼므로). 직접 입력한 값은 그대로 둔다.
 * manual 표지 행·이력에서 불러온 행(sourceCalculationId)은 예전 일반 산식 값이나 그때 특례 자동값과 같아도 바꾸지 않는다 —
 * 사용자가 친 값·이력 값은 그 회차의 사실값이다(상증법 §28① · RO2612 별건 O 메인 판단 O-1 · 별건 3). 교체 대상 확인과 순서 필터
 * 두 곳에 같은 술어 — 순서 필터에서 빠지면 둘째 항(그때 특례 자동값과 같음)으로 앞 회차 교체 뒤 manual·이력 뒤 회차가 덮인다.
 * 확인 쪽은 `isLegacyGeneralAutoTax`가 manual·이력 행을 이미 거짓으로 보아(사용자 결정 O-2) 지금은 중복이다 — 그 술어가 바뀌어도
 * 「바꿀 것이 없으면 같은 배열」을 지키도록 둔다.
 * 이 함수는 ④(InheritanceTaxForm buildInput)·화면만 돌린다 — ⑧은 ④ 정제본을, ⑫는 같은 body를 검사하고 route는 다시 돌리지 않아
 * 표지를 읽어도 ⑧·⑫가 갈리지 않는다. 표지 없는 옛 저장분은 종전대로 추정한다(친 값이 예전 값과 같으면 교체 — 칸도 교체값 표시).
 * §58② 한도(2026-12-21) 전에 앱이 채운 특례 자동값도 같은 추정으로 지금 산식 값으로 바꾼다(`isSpecialPriorGiftAutoValue`).
 * store는 바꾸지 않는다(엔진 전달·표시용). 바꿀 것이 없으면 같은 배열을 돌려준다.
 */
export function applySpecialPriorGiftTaxMigration(gifts: PriorGift[]): PriorGift[] {
  const kept = (g: PriorGift) => g.priorGiftTaxSource === "manual" || Boolean(g.sourceCalculationId);
  // 진입은 순서 필터와 같은 술어 — 예전 일반 산식 값뿐 아니라 §58② 한도 전 특례 자동값(`isSpecialPriorGiftAutoValue`)도 고친다.
  //   진입을 예전 일반 산식 값으로만 열면, 같은 행이 목록의 관계없는 다른 행 유무에 따라 고쳐지기도 하고 남기도 한다(리뷰 2026-12-21).
  const order = gifts
    .map((_, i) => i)
    .filter(
      (i) =>
        !kept(gifts[i]) &&
        specialPriorGiftAutoTaxApplies(gifts, i) &&
        (isLegacyGeneralAutoTax(gifts[i]) || isSpecialPriorGiftAutoValue(gifts, i)),
    )
    .sort((a, b) => gifts[a].giftDate.localeCompare(gifts[b].giftDate) || a - b);
  if (order.length === 0) return gifts;
  const out = [...gifts];
  let changed = false;
  for (const i of order) {
    const tax = specialPriorGiftTaxAt(out, i);
    if (tax !== out[i].giftTaxPaid) {
      out[i] = { ...out[i], giftTaxPaid: tax };
      changed = true;
    }
  }
  return changed ? out : gifts;
}
