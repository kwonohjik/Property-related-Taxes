/**
 * 동시증여 다중 건 세액 계산 오케스트레이터 (상증령 §46①2호)
 *
 * 법령 근거:
 *   상증법 §4의2①  : 납세의무자 = 수증자 (같은 날 다수 증여도 수증자 동일)
 *   상증법 §47②    : 동일인(직계존속 + 그 배우자) 10년 합산 — getDonorGroup 단일 소스
 *   상증령 §46①2호 : 동시증여 시 공제 한도를 과세가액 비율로 안분
 *   상증법 §53     : 증여재산공제 한도 (관계별)
 *   상증법 §57①    : 세대생략 30% 할증 / 미성년 + 20억 초과 40% 할증
 *   상증법 §69     : 신고세액공제 3%
 *
 * 알고리즘:
 *   STEP 1: 동일인 합산 가드 (getDonorGroup 일치 → 병합 + 경고. «다른 사람»이라고 답한 건은 제외)
 *   STEP 2 PASS1: 각 건 calcGiftTax (simultaneousGifts 미주입) → netCurrentGiftValue 취득
 *   STEP 2 PASS2: §53 같은 호(증여일 기준 — 2014.1.1. 전은 직계존·비속이 한 호) 피어의 합산 후
 *     과세가액(aggregatedGiftValue)을 simultaneousGifts에 주입 후 재계산
 *     (§53 공제 = 합산 사전증여분 D_i + 남은 한도 안분 + 캡 초과분 재배분 — gift-deductions.ts 헤더, 교재 방식)
 *
 * @returns GiftTaxResult[] — 신고서 수와 동일 길이. Σ finalTax는 호출자 책임.
 *
 * Pure Engine: DB 호출 없음. 입력 검증 없음 (Orchestrator/Zod 담당).
 */

import type { GiftTaxInput, GiftTaxResult } from "./types/inheritance-gift.types";
import type { GiftTaxEngineOptions } from "./gift-tax";
import { calcGiftTax } from "./gift-tax";
import { assertGiftReportedFiling } from "./credits/gift-filing-credit";
import { isUnderReportedOnTime } from "./credits/gift-filing-credit";
import { GIFT } from "./legal-codes";
import { TaxCalculationError } from "./tax-errors";
import { TaxErrorCode } from "./tax-errors";
import { canBeDifferentPerson } from "./gift-prior-aggregation";
import { getDonorGroup } from "./gift-prior-aggregation";
import { isSameDeductionClause } from "./deductions/gift-deductions";
import { deriveDonorRelation } from "@/lib/calc/prior-gift-donee-derive";
import { isNomineeGeneralStreamFiling } from "./gift-nominee-trust-era";
import { specialExclusionPriorsUnion } from "./gift-special-exclusion-gate";

// ============================================================
// 공개 API
// ============================================================

export function calcSimultaneousGifts(
  gifts: GiftTaxInput[],
  options?: GiftTaxEngineOptions,
): GiftTaxResult[] {
  const results = calcAllGifts(gifts, options);
  // PASS1 과세표준은 공제 안분 전 값이라 마지막 결과에서만 「신고 > 결정」을 본다
  results.forEach(assertGiftReportedFiling);
  return results;
}

function calcAllGifts(gifts: GiftTaxInput[], options?: GiftTaxEngineOptions): GiftTaxResult[] {
  if (gifts.length === 0) return [];
  if (gifts.length === 1) {
    // 단건 — 오케스트레이터 없이 직접 위임
    return [calcGiftTax(gifts[0], options)];
  }

  // ─────────────────────────────────────────────
  // STEP 1: 동일인 합산 가드
  //   정상 경로(UI 차단)에서는 발동하지 않음 — 비정상 입력 방어.
  //   같은 getDonorGroup 건이 2개 이상 들어오면 1건으로 병합 + 경고.
  // ─────────────────────────────────────────────
  const { mergedGifts, mergeWarnings } = mergeSameDonorGroupGifts(gifts);

  // §30의5⑭·§30의6⑦ 중복 적용 배제는 수증자 단위다 — 건마다 따로 입력한 사전증여 목록(§47② 증여자별)의 특례 행을 모두 합쳐
  //   각 건 판정에 쓴다(사용자 결정 2026-12-10). 합집합은 모든 건에 같으므로 세 호출 경로(병합 1건·PASS1·PASS2)에 같은 옵션을 준다
  //   — PASS1만 빠지면 특례 스트림 값이 §53 안분 분모(netCurrentGiftValue)로 들어간다. 금액·§47 합산 경로는 그대로다.
  const engineOptions: GiftTaxEngineOptions = {
    ...options,
    _specialExclusionPriors: specialExclusionPriorsUnion(gifts.map((g) => g.priorGiftsWithin10Years)),
  };

  /** 병합 경고를 GiftTaxResult.warnings에 prepend하는 헬퍼 */
  const withMergeWarnings = (result: GiftTaxResult): GiftTaxResult => {
    if (mergeWarnings.length === 0) return result;
    return { ...result, warnings: [...mergeWarnings, ...result.warnings] };
  };

  if (mergedGifts.length === 1) {
    // 병합 후 단건 — 직접 계산 (병합 경고 합체)
    return [withMergeWarnings(calcGiftTax(mergedGifts[0], engineOptions))];
  }

  // ─────────────────────────────────────────────
  // STEP 2 PASS 1: simultaneousGifts 미주입 상태로 각 건 계산 → netCurrentGiftValue 취득
  //   §46①2호 안분 분모는 "순 과세가액(평가액 − 비과세 − 채무)" 비율.
  //   비과세 추정 금지 (memory: feedback_no_silent_apportion_fallback) → PASS1 정확 산출.
  // ─────────────────────────────────────────────
  const pass1Results: GiftTaxResult[] = mergedGifts.map((g) =>
    calcGiftTax(
      {
        ...g,
        deductionInput: {
          ...g.deductionInput,
          // PASS1: simultaneousGifts 제거 → 단건 경로로 각 건 netCurrentGiftValue 정확 산출
          simultaneousGifts: undefined,
        },
      },
      engineOptions,
    ),
  );

  // ─────────────────────────────────────────────
  // STEP 2 PASS 2: netCurrentGiftValue를 simultaneousGifts에 주입 후 재계산
  //   §53 같은 호(deriveDonorRelation → isSameDeductionClause) 건만 안분 주입.
  //   완전 별도 그룹(sameGroupPeers 없음) 건은 simultaneousGifts = undefined.
  // ─────────────────────────────────────────────
  const pass2Inputs = mergedGifts.map((gift, i) => {
    const donorRelationI = deriveDonorRelation(
      gift.donor,
      gift.isMinorDonee ?? false,
    );

    // §53 같은 호 피어 (i 제외)
    const sameGroupPeers = mergedGifts
      .map((g, j) => ({ g, j }))
      .filter(({ g, j }) => {
        if (j === i) return false;
        const rel = deriveDonorRelation(g.donor, g.isMinorDonee ?? false);
        return isSameDeductionClause(rel, donorRelationI, gift.giftDate);
      });

    if (sameGroupPeers.length === 0) {
      // 완전 별도 그룹 — 안분 없음
      return {
        ...gift,
        deductionInput: {
          ...gift.deductionInput,
          donorRelation: donorRelationI,
          simultaneousGifts: undefined,
        },
      };
    }

    // 피어들의 PASS1 netCurrentGiftValue를 simultaneousGifts에 주입
    //   §53 분모 = 피어의 합산 후 과세가액 V_j(상증령 §46①2호 「각각의 증여세과세가액」, 교재 방식).
    //   2-스트림(특례) 건은 일반 스트림 값(순 과세가액·합산 후 과세가액)으로 풀에 들어간다 — 특례분은 §53 공제 대상이 아니다.
    //   (2026-12-06 전에는 echo가 없어 풀에서 빠졌고, 특례 건 자신만 안분받아 공제 합계가 한도를 넘었다.)
    //   §53의2 분모용으로 금번 순 과세가액(currentTaxableValue)도 함께 싣는다.
    //   캡 초과분 재배분(같은 풀 상대 건의 D_j·R_j 도출)용으로 피어의 기사용 공제 U_j(priorUsedDeduction)도 싣는다.
    const simultaneousGifts = sameGroupPeers.map(({ g, j }) => {
      // 2004~2018 명의신탁만의 건은 일반 스트림이지만 증여재산공제가 없다(§55①1호) — §46① 안분 풀에서 뺀다
      const peerNet = isNomineeGeneralStreamFiling(g.giftItems, g.giftDate) ? 0 : (pass1Results[j].netCurrentGiftValue ?? 0);
      return {
        donorRelation: deriveDonorRelation(g.donor, g.isMinorDonee ?? false),
        taxableValue: peerNet > 0 ? pass1Results[j].aggregatedGiftValue : 0,
        currentTaxableValue: peerNet,
        priorUsedDeduction: g.deductionInput.priorUsedDeduction ?? 0,
        priorUndeductedAmount: pass1Results[j].priorUndeductedAmount ?? 0,
      };
    }).filter((sg) => sg.taxableValue > 0);

    return {
      ...gift,
      deductionInput: {
        ...gift.deductionInput,
        donorRelation: donorRelationI,
        simultaneousGifts: simultaneousGifts.length > 0 ? simultaneousGifts : undefined,
      },
    };
  });

  // PASS 2 계산
  const pass2Results = pass2Inputs.map((input) => calcGiftTax(input, engineOptions));
  return warnInconsistentRemainingLimit(pass2Inputs, pass2Results);
}

/**
 * §53 같은 호 동시증여 건들의 안분 대상 잔여한도 R_i가 서로 다르면 경고만 한다.
 *
 * R_i = 한도 − 「이 건에 합산되지 않는 증여에서 받은 공제 U_i」 − D_i. 한도·실제 받은 공제 총합은 그룹 공통이므로
 * 입력이 일관되면 R_i는 같다(교재: 모친 건 U=조부분, 조모 건 U=부친분). 다르면 U(「10년 내 기사용 증여재산공제 합계」) 입력 누락이다.
 * 값은 보정하지 않는다 — 자동 안분 fallback 금지(feedback_no_silent_apportion_fallback).
 */
function warnInconsistentRemainingLimit(
  inputs: GiftTaxInput[],
  results: GiftTaxResult[],
): GiftTaxResult[] {
  // 앞 증여를 가산하지 않은 건(합산배제·특례 재산만)은 공제 대상 과세가액이 없어 한도를 비교하지 않는다
  const apportionmentOf = (r: GiftTaxResult) => (r.priorGiftsNotAggregated ? undefined : r.deductionDetail?.apportionment);
  return results.map((r, i) => {
    const a = apportionmentOf(r);
    if (!a) return r;
    const set = new Set(
      results.flatMap((other, j) => {
        const b = apportionmentOf(other);
        const sameClause = isSameDeductionClause(
          inputs[j].deductionInput.donorRelation,
          inputs[i].deductionInput.donorRelation,
          inputs[i].giftDate,
        );
        return b && sameClause ? [b.remainingLimit] : [];
      }),
    );
    if (set.size <= 1) return r;
    return {
      ...r,
      warnings: [
        ...r.warnings,
        "같은 날 동시증여 건들의 「10년 내 기사용 증여재산공제 합계」가 서로 맞지 않습니다. 각 건에는 그 건에 합산되지 않는 증여(다른 증여자분·같은 날 다른 건에 입력한 사전증여분)에서 받은 공제를 입력해야 안분 한도가 일치합니다(상증령 §46①1호·2호). 입력을 확인하세요.",
      ],
    };
  });
}

// ============================================================
// 내부 헬퍼: 동일인 합산 가드
// ============================================================

/** 병합 결과 (병합된 GiftTaxInput + 오케스트레이터가 결과 warnings에 합체할 경고) */
interface MergeResult {
  mergedGifts: GiftTaxInput[];
  /** 병합 발생 시 각 건 결과 warnings에 prepend할 경고 (건 인덱스와 무관하게 전체 공유) */
  mergeWarnings: string[];
}

/**
 * 같은 getDonorGroup 건을 1건으로 병합.
 * 정상 경로(UI 차단)에서는 발동하지 않음 — 비정상 입력 방어.
 *
 * 병합 규칙:
 *   - giftItems, priorGiftsWithin10Years: concat
 *   - exemptions: concat
 *   - priorUsedDeduction: 같은 그룹이므로 이론상 동일해야 함 → max() 취하되 경고 추가
 *   - 스칼라 필드 (donor, giftDate, isMinorDonee, deductionInput, creditInput): 첫 번째 건 기준
 */
function mergeSameDonorGroupGifts(gifts: GiftTaxInput[]): MergeResult {
  // 그룹별 버킷 (순서 보존)
  const groupOrder: string[] = [];
  const groupBuckets = new Map<string, GiftTaxInput[]>();

  for (const [index, gift] of gifts.entries()) {
    let group: string = getDonorGroup(gift.donor);
    // 앞선 같은 그룹 건과 «다른 사람»이라고 답한 건은 따로 계산한다(§46①2호 안분 대상)
    if (groupBuckets.has(group) && gift.isDifferentDonorFromEarlier === true && canBeDifferentPerson(gift.donor)) {
      group = `${group}#${index}`;
    }
    if (!groupBuckets.has(group)) {
      groupBuckets.set(group, []);
      groupOrder.push(group);
    }
    groupBuckets.get(group)!.push(gift);
  }

  const mergeWarnings: string[] = [];

  const mergedGifts = groupOrder.map((group) => {
    const bucket = groupBuckets.get(group)!;
    if (bucket.length === 1) return bucket[0];

    // 과소신고(신고한 과세표준·당초 신고세액)는 신고서마다 다른 값이라 합칠 수 없다 — 첫 건 값만 쓰면 나머지가 조용히 빠진다
    if (bucket.some(isUnderReportedOnTime)) {
      throw new TaxCalculationError(
        TaxErrorCode.INVALID_INPUT,
        `같은 증여자(동일인)의 증여가 여러 건으로 나뉘어 있어 과소신고를 계산할 수 없습니다. 한 건으로 합쳐 입력하세요 (${GIFT.AGGREGATION_SAME_PERSON}).`,
      );
    }

    // 동일인 병합
    const base = bucket[0];
    mergeWarnings.push(
      `동일인(같은 그룹 ${group}) 건이 ${bucket.length}건 자동 합산됨 — 화면에서 한 카드로 입력하세요.`,
    );

    const mergedGiftItems = bucket.flatMap((g) => g.giftItems);
    const mergedPriorGifts = bucket.flatMap(
      (g) => g.priorGiftsWithin10Years ?? [],
    );
    const mergedExemptions = (() => {
      const all = bucket.flatMap((g) => g.exemptions ?? []);
      return all.length > 0 ? all : undefined;
    })();

    // priorUsedDeduction: 같은 그룹이므로 동일값이어야 함. 안전하게 max() 적용.
    const maxPriorUsed = Math.max(
      ...bucket.map((g) => g.deductionInput.priorUsedDeduction ?? 0),
    );
    const hasDifferentPriorUsed = bucket.some(
      (g) => (g.deductionInput.priorUsedDeduction ?? 0) !== maxPriorUsed,
    );
    if (hasDifferentPriorUsed) {
      mergeWarnings.push(
        `동일인(그룹 ${group}) 건들의 기사용 공제액이 서로 다릅니다. 최댓값(${maxPriorUsed.toLocaleString("ko-KR")})을 사용합니다.`,
      );
    }

    return {
      ...base,
      giftItems: mergedGiftItems,
      priorGiftsWithin10Years: mergedPriorGifts,
      exemptions: mergedExemptions,
      deductionInput: {
        ...base.deductionInput,
        priorUsedDeduction: maxPriorUsed > 0 ? maxPriorUsed : undefined,
      },
    } satisfies GiftTaxInput;
  });

  return { mergedGifts, mergeWarnings };
}
