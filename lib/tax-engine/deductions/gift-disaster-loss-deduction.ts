/**
 * 증여세 §54 재해손실공제 (상증법 §54 — §23 준용 · 상증령 §47 — §20 준용)
 *
 * 법령 근거:
 *   상증법 §54 — 재난으로 증여재산이 멸실·훼손된 경우의 증여세 과세가액 공제는 §23을 준용한다
 *                (「거주자의 사망으로 상속이 개시되는」→「타인으로부터 재산을 증여받은」, 「제67조」→「제68조」).
 *   상증법 §23① — 신고기한 이내 재난으로 멸실·훼손된 경우 손실가액을 공제한다. 단서: 보험금 수령·구상권 행사로
 *                 보전받을 수 있는 경우에는 그러하지 아니하다.
 *   상증령 §47 → §20② — 공제하는 손실가액 = 재난으로 손실된 증여재산의 가액.
 *   상증법 §55①4호 — 과세표준 = 증여세 과세가액에서 §53·§53의2·§54에 따른 금액을 뺀 금액.
 *   상증법 §55①1~3호 — 명의신탁·이익 증여의제·합산배제증여재산은 §54를 빼지 않는다.
 *
 * 순서(사용자 결정 2026-12-19): 일반 = 과세가액 − §53·§53의2 → §54 → 감정평가수수료 → 과세최저한.
 *   특례 = 한도 안 과세가액 − 5억/10억 − §54 − 감정평가수수료(별지 제10호의2 ㉕ = ㉑ − ㉒ − ㉓ − ㉔).
 *   과세가액·§53 소진·§57 할증 기준·특례 한도는 §54에 영향받지 않는다.
 *
 * Pure function — DB 호출 없음.
 * ⚠️ 상속 §23(`casualty-loss-deduction.ts`)과 별개 — 이쪽은 증여 전용이고 입력은 재산별(`EstateItem.giftDisasterLoss`)이다.
 */

import { GIFT } from "../legal-codes";
import { extendedFilingDeadlineIsoFrom } from "../inheritance-gift-filing-era";
import type { EstateItem } from "../types/inheritance-gift.types";

// ============================================================
// 안내 문구 (엔진·테스트 공용)
// ============================================================

/** 재해손실 공제신고서 제출 안내 — 상증령 §47이 §20③을 준용한다 */
export const GIFT_DISASTER_LOSS_FILING_NOTICE =
  `재해손실공제(${GIFT.DISASTER_DEDUCTION})를 받으려면 재해손실 공제신고서(별지 제6호서식)에 재난 사실을 입증하는 서류를 첨부해 ` +
  `증여세 과세표준신고와 함께 제출해야 합니다 (${GIFT.DISASTER_DEDUCTION_ENF}이 준용하는 시행령 §20③).`;

/** 보전 가능액이 있는 경우 — 법 §23① 단서와 별지 제6호서식 ③(① − ②)의 관계 */
export const GIFT_DISASTER_LOSS_COMPENSATED_NOTICE =
  `보험금·구상권 등으로 보전받을 수 있는 금액이 입력돼 손실가액에서 뺀 금액만 공제했습니다 (별지 제6호서식 ③ 차감액 = ① − ②). ` +
  `법 §23① 단서(${GIFT.DISASTER_DEDUCTION}이 준용)는 보전받을 수 있는 경우에는 공제하지 않는다고 읽힐 여지가 있어 확인 필요합니다.`;

/** 2004.1.1. 전 증여 — 구 §54는 수증자가 거주자인 경우만 대상 */
export const GIFT_DISASTER_LOSS_PRE_2004_NOTICE =
  `2003.12.31. 이전 증여분의 ${GIFT.DISASTER_DEDUCTION}는 「거주자가 타인의 증여에 의하여 재산을 취득하는」 경우로 수증자가 거주자인 경우만 대상이었습니다. ` +
  `수증자의 거주 여부는 입력받지 않아 반영하지 못했으니 직접 확인하세요.`;

/** 특례 자산 손실이 두 신고서(특례분·일반분)에 걸치는 경우 — 일반분이 전부 뺀다 */
export const GIFT_DISASTER_LOSS_SPILL_NOTICE =
  `특례 자산 가액 일부가 일반 증여세로 넘어가 이 자산의 ${GIFT.DISASTER_DEDUCTION} 재해손실공제는 일반분(별지 제10호서식 ㉛)에서 모두 뺐습니다. ` +
  `특례분과 일반분으로 나누는 기준이 법령에 없어 확인 필요합니다.`;

/** 증여자 사망 합산제외 안분 경로 + 금번 §54 — 가산한 증여재산의 과세표준 안분 base에서 뺐다(resolveEffectivePriorAggregation) */
export const GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE =
  `증여자 사망으로 합산에서 빠진 사전증여가 있어 가산한 증여재산의 과세표준(${GIFT.PRIOR_TAX_CREDIT_LIMIT_FORMULA})을 금번 과세표준에서 가액 비율로 나눴습니다. ` +
  `금번 재해손실공제(${GIFT.DISASTER_DEDUCTION})는 금번 증여재산에만 귀속시켜 이 안분에서 뺐습니다. 이 처리를 다룬 해석례가 없어 확인 필요합니다.`;

/** 사망 합산제외·재차증여 탈락 경로 — 직전 회차 자체 §54는 입력받지 않는다(새 칸 없음, 안내만) */
export const GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE =
  `직전 회차가 재해손실공제(${GIFT.DISASTER_DEDUCTION})를 받았다면, 증여자 사망으로 합산에서 빠진 사전증여나 합산기간이 지나 빠진 사전증여가 있는 이번 계산에서는 ` +
  `가산한 증여재산의 과세표준(${GIFT.PRIOR_TAX_CREDIT_LIMIT_FORMULA})에 그 공제가 반영되는 방식이 경로마다 달라 확인 필요합니다.`;

/**
 * 사전증여 사망 합산제외·재차증여 탈락 경로의 §54 안내.
 *   - 경로가 작동하면(어느 쪽이든) 직전 회차 자체 §54 확인 필요 안내.
 *   - 사망 안분 경로(탈락 분기가 아닐 때)이고 금번 §54 적용액 > 0이면 안분 base 제외 안내.
 * 경로가 작동하지 않으면 빈 배열.
 */
export function giftDisasterLossPriorPathNotices(
  priorAggregation: { priorRoundHadDeceasedExclusion: boolean; priorRoundHadDropout: boolean; dropoutPriorAddedTaxBase?: number },
  disasterLossApplied: number,
): string[] {
  if (!priorAggregation.priorRoundHadDeceasedExclusion && !priorAggregation.priorRoundHadDropout) return [];
  const deceasedBranch = priorAggregation.dropoutPriorAddedTaxBase === undefined;
  return [
    ...(deceasedBranch && disasterLossApplied > 0 ? [GIFT_DISASTER_LOSS_DECEASED_PRIOR_NOTICE] : []),
    GIFT_DISASTER_LOSS_PRIOR_ROUND_NOTICE,
  ];
}

/** 이 날 전 증여분의 §54는 수증자 거주자 한정(구 §54 — 2003.12.30. 개정 전 문언, 2004.1.1. 시행) */
const RESIDENT_ONLY_ERA_END = "2004-01-01";

// ============================================================
// 적용 대상 판정 — 엔진·④·⑧·⑫·UI 공용 단일 술어
// ============================================================

type DisasterLossEligibilityFields = Pick<EstateItem, "isAggregationExcludedGift" | "isStatutoryFormulaValue">;

/**
 * §54를 적용할 수 있는 재산인가 — 합산배제증여재산(§55①1~3호는 §54를 빼지 않는다)과 이관 법정산식 자산
 * (증여의제이익 등은 멸실·훼손될 재산이 아니고 §68① 단서 신고기한이 달라 사용자 결정으로 제외)은 아니다.
 * UI 칸 숨김·④ strip·⑧·⑫·엔진이 모두 이 함수를 쓴다(다른 판정을 따로 만들지 말 것).
 */
export function giftDisasterLossApplicable(item: DisasterLossEligibilityFields): boolean {
  return item.isAggregationExcludedGift !== true && item.isStatutoryFormulaValue !== true;
}

// ============================================================
// 기한 판정 — ⑧·⑫·엔진 공용 (상속 §23과 같은 기준)
// ============================================================

/**
 * §54(§23① 준용)의 「신고기한」 = §68① 본문 증여받은 날이 속하는 달의 말일부터 3개월(2009.1.1. 전 증여는 「증여받은 날부터 3월」).
 * 말일이 토·일·공휴일이면 국세기본법 §5①로 다음날(상속 §23과 같은 `extendedFilingDeadlineIsoFrom`).
 * 잘못된 증여일은 "".
 */
export function giftDisasterLossDeadlineIso(giftDate: string): string {
  return extendedFilingDeadlineIsoFrom(giftDate, 3);
}

/**
 * 재난 발생일이 증여일 이상 · 신고기한 이하인가 (YYYY-MM-DD 사전식 비교 — Date 변환 금지).
 * 어느 날짜든 비어 있거나 기한을 구할 수 없으면 false.
 */
export function isGiftDisasterDateInRange(giftDate: string, disasterDate: string | undefined): boolean {
  if (!giftDate || !disasterDate) return false;
  const deadline = giftDisasterLossDeadlineIso(giftDate);
  if (!deadline) return false;
  return disasterDate >= giftDate && disasterDate <= deadline;
}

/**
 * 그 재산의 §54 손실가액 상한 = 평가액 − 그 재산의 인수 채무(0 하한). 증여재산가액이 곧 과세가액이므로
 * (§47① 담보채무 차감) 채무로 이미 빠진 부분은 재난 손실로 다시 뺄 수 없다.
 */
export function giftDisasterLossCapacity(item: Pick<EstateItem, "assumedDebtForGift">, valuatedAmount: number): number {
  return Math.max(0, valuatedAmount - Math.max(0, item.assumedDebtForGift ?? 0));
}

/** 재산에 §54 입력이 실제로 있는가(손실가액 > 0) */
export function hasGiftDisasterLossInput(item: Pick<EstateItem, "giftDisasterLoss">): boolean {
  return (item.giftDisasterLoss?.lossValue ?? 0) > 0;
}

// ============================================================
// 계산
// ============================================================

/** 재산별 §54 내역 (결과 echo — `GiftTaxResult.disasterLossDetail`) */
export interface GiftDisasterLossItemDetail {
  id: string;
  name: string;
  /** 입력한 재난 손실가액 */
  lossValue: number;
  /** 보전 가능 금액(입력, 없으면 0) */
  compensatedValue: number;
  /** 손실가액을 그 재산의 (평가액 − 인수 채무)로 자른 값 */
  cappedLossValue: number;
  /** 공제액 = max(0, cappedLossValue − compensatedValue). 기한 밖·재난일 없음 → 0 */
  netDeduction: number;
  /** 증여일 ≤ 재난일 ≤ 신고기한 */
  isWithinFilingDeadline: boolean;
  disasterType?: NonNullable<EstateItem["giftDisasterLoss"]>["disasterType"];
  disasterDate?: string;
  /** 어느 신고서에서 뺐는가 — 스트림 배분은 호출부가 정한다 */
  stream?: "ordinary" | "special";
}

export interface GiftDisasterLossEntry {
  item: EstateItem;
  detail: GiftDisasterLossItemDetail;
}

export interface GiftDisasterLossResult {
  /** §54 입력이 있는 적용 대상 재산의 내역(공제 0인 재산 포함) */
  entries: GiftDisasterLossEntry[];
  /** 공제액 합계 (재산별 netDeduction 합) — 스트림 잔액 상한 적용 전 */
  total: number;
  /** 재산별 경고 + 전체 안내(신고서 제출·보전 확인·2004 전 거주자 한정) */
  warnings: string[];
}

const label = (item: EstateItem): string => item.name?.trim() || item.id;
const won = (n: number): string => n.toLocaleString("ko-KR");

/**
 * 재산별 §54 공제액 산정.
 *
 * 규칙:
 *   - 적용 대상(`giftDisasterLossApplicable`)이고 손실가액 > 0인 재산만 본다(그 밖은 조용히 건너뜀 — 무시 경고는 별도 헬퍼).
 *   - 재난일이 없거나 증여일~신고기한 밖이면 공제 0 + 경고(상속처럼 「기한 내 가정」으로 넘기지 않는다 — ⑧·⑫가 차단하는 입력).
 *   - 손실가액은 그 재산 평가액에서 인수 채무를 뺀 값(0 하한)을 넘지 못한다(상증령 §47 → §20② 「손실된 증여재산의 가액」).
 *   - 공제액 = max(0, 자른 손실가액 − 보전 가능액).
 *
 * @param items 증여 재산 (valuatedAmounts와 같은 순서)
 * @param valuatedAmounts 재산별 평가액
 */
export function calcGiftDisasterLoss(
  items: readonly EstateItem[],
  valuatedAmounts: readonly number[],
  giftDate: string,
): GiftDisasterLossResult {
  const entries: GiftDisasterLossEntry[] = [];
  const warnings: string[] = [];
  const deadline = giftDisasterLossDeadlineIso(giftDate);

  items.forEach((item, idx) => {
    const loss = item.giftDisasterLoss;
    if (!loss || !hasGiftDisasterLossInput(item) || !giftDisasterLossApplicable(item)) return;

    const compensatedValue = Math.max(0, loss.compensatedValue ?? 0);
    const capacity = giftDisasterLossCapacity(item, valuatedAmounts[idx] ?? 0);
    const cappedLossValue = Math.min(loss.lossValue, capacity);
    const inRange = isGiftDisasterDateInRange(giftDate, loss.disasterDate);

    if (!loss.disasterDate) {
      warnings.push(`재해손실공제(${GIFT.DISASTER_DEDUCTION}) — ${label(item)}의 재난 발생일이 없어 공제하지 않았습니다.`);
    } else if (!inRange) {
      warnings.push(
        `재해손실공제(${GIFT.DISASTER_DEDUCTION}) — ${label(item)}의 재난 발생일(${loss.disasterDate})이 증여일(${giftDate})부터 신고기한(${deadline || "산정 불가"}) 사이가 아니라 공제하지 않았습니다.`,
      );
    } else if (cappedLossValue < loss.lossValue) {
      warnings.push(
        `재해손실공제(${GIFT.DISASTER_DEDUCTION}) — ${label(item)}의 손실가액(${won(loss.lossValue)}원)이 그 재산 평가액에서 인수 채무를 뺀 ${won(capacity)}원을 넘어 ${won(cappedLossValue)}원으로 제한했습니다 (${GIFT.DISASTER_DEDUCTION_ENF} → 시행령 §20② 손실된 증여재산의 가액).`,
      );
    }

    entries.push({
      item,
      detail: {
        id: item.id,
        name: item.name,
        lossValue: loss.lossValue,
        compensatedValue,
        cappedLossValue,
        netDeduction: inRange ? Math.max(0, cappedLossValue - compensatedValue) : 0,
        isWithinFilingDeadline: inRange,
        ...(loss.disasterType ? { disasterType: loss.disasterType } : {}),
        ...(loss.disasterDate ? { disasterDate: loss.disasterDate } : {}),
      },
    });
  });

  const active = entries.filter((e) => e.detail.isWithinFilingDeadline);
  const total = active.reduce((s, e) => s + e.detail.netDeduction, 0);
  if (total > 0) warnings.push(GIFT_DISASTER_LOSS_FILING_NOTICE);
  if (active.some((e) => e.detail.compensatedValue > 0)) warnings.push(GIFT_DISASTER_LOSS_COMPENSATED_NOTICE);
  if (active.length > 0 && giftDate < RESIDENT_ONLY_ERA_END) warnings.push(GIFT_DISASTER_LOSS_PRE_2004_NOTICE);

  return { entries, total, warnings };
}

/**
 * 적용 대상이 아닌 재산(합산배제증여재산·이관 법정산식 자산)에 §54 입력이 있으면 무시했다는 경고 — 직접 API 호출 방어.
 * @param items 전체 증여 재산(스트림 구분 전)
 */
export function giftDisasterLossIgnoredWarnings(items: readonly EstateItem[]): string[] {
  const ignored = items.filter((i) => hasGiftDisasterLossInput(i) && !giftDisasterLossApplicable(i));
  if (ignored.length === 0) return [];
  return [
    `합산배제증여재산·이관한 증여의제이익 자산에는 재해손실공제(${GIFT.DISASTER_DEDUCTION})를 적용하지 않아 입력을 반영하지 않았습니다` +
      ` (${ignored.map(label).join(", ")} — ${GIFT.TAX_BASE}①1~3호는 §54를 빼지 않음).`,
  ];
}

// ============================================================
// 스트림 배분·잔액 상한
// ============================================================

/**
 * 특례 자산의 §54를 특례분(별지 제10호의2 ㉓)과 일반분(별지 제10호 ㉛) 중 어디서 뺄지 나눈다.
 * `specialOwnsLoss`가 true일 때만(특례 적격이고 특례 자산 가액이 일반 스트림으로 넘치지 않을 때) 특례 자산 손실을 특례분이 뺀다.
 * 그 밖의 모든 손실(일반 자산·미적격 폴백 자산·가액이 걸친 특례 자산)은 일반분이 뺀다 — 나누는 기준이 법령에 없다.
 */
export function splitGiftDisasterLossByStream(
  entries: readonly GiftDisasterLossEntry[],
  specialItems: readonly EstateItem[],
  specialOwnsLoss: boolean,
): { special: GiftDisasterLossEntry[]; ordinary: GiftDisasterLossEntry[] } {
  const special: GiftDisasterLossEntry[] = [];
  const ordinary: GiftDisasterLossEntry[] = [];
  for (const e of entries) {
    (specialOwnsLoss && specialItems.includes(e.item) ? special : ordinary).push(e);
  }
  return { special, ordinary };
}

/** 스트림에 배분된 항목들의 공제액 합계 */
export function sumGiftDisasterLoss(entries: readonly GiftDisasterLossEntry[]): number {
  return entries.reduce((s, e) => s + e.detail.netDeduction, 0);
}

/** 스트림의 직전 잔액(과세가액 − 공제)을 넘지 못한다 — 0 하한. 잘리면 경고 */
export function capGiftDisasterLossToBalance(
  total: number,
  balance: number,
  streamLabel: string,
  /** 잔액이 무엇에서 무엇을 뺀 값인지 — 특례분은 「한도 안 과세가액에서 특례 공제(5억/10억)를 뺀 잔액」(§53을 쓰지 않는다) */
  balanceLabel = "증여세 과세가액에서 증여재산공제를 뺀 잔액",
): { applied: number; warnings: string[] } {
  const applied = Math.min(total, Math.max(0, balance));
  return {
    applied,
    warnings:
      applied < total
        ? [
            `${streamLabel} 재해손실공제(${GIFT.DISASTER_DEDUCTION}) ${won(total)}원이 ${balanceLabel}(${won(Math.max(0, balance))}원)을 넘어 ${won(applied)}원만 공제했습니다.`,
          ]
        : [],
  };
}

/** 결과 echo — 입력이 있었던 재산만 */
export function toGiftDisasterLossDetail(
  ordinary: readonly GiftDisasterLossEntry[],
  special: readonly GiftDisasterLossEntry[],
): GiftDisasterLossItemDetail[] | undefined {
  const rows = [
    ...ordinary.map((e) => ({ ...e.detail, stream: "ordinary" as const })),
    ...special.map((e) => ({ ...e.detail, stream: "special" as const })),
  ];
  return rows.length > 0 ? rows : undefined;
}
