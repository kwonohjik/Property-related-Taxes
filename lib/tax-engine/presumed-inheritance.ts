/**
 * 추정상속재산 §15 (상증법 제15조·시행령 §11, 집행기준 15-11-6)
 *
 * 상속개시일 전 일정 기간 내 처분·인출·차입한 재산 중 사용처가 객관적으로 확인되지 않는
 * 금액을 상속재산에 가산하는 규정.
 *
 * 임계 자동 판정:
 *   - 1년 이내 처분·인출·차입 합계가 ≥ 2억원, 또는
 *   - 2년 이내 처분·인출·차입 합계가 ≥ 5억원
 *   임계 미달 시 해당 카테고리는 소명대상 아님 (addedAmount=0).
 *
 * 추정상속재산 가산액 산식:
 *   소명대상     = 2년 5억 발동 시 1Y + 2Y, 1년 2억만 발동 시 1Y
 *   미소명      = 소명대상 - 그 기간의 사용처 확인금액 (1년 2억만 발동하면 1년 이내분만 — §15①1호·§11④ 문언, 직접 다룬 해석례 없음)
 *   기준차감액   = Min(소명대상 × 20%, 2억)
 *   추정상속재산 = max(0, 미소명 - 기준차감액)
 *
 * 상속개시일별 시기 구분 (KoreanLaw 시행본·부칙 실독 2026-12-07):
 *   - 2003.1.1. 이후: 위 산식 (상증령 §11④ 「적은 금액을 차감한 금액」 — 대통령령 제17828호 부칙 §2)
 *   - 2001.1.1.~2002.12.31.: 미소명이 기준금액 「미달」이면 0, 이상이면 **미소명 전액** (차감 없음)
 *   - 2000.12.31. 이전: 지원 안 함 — 상증령 §11①이 1년 이내 금액만 정했고(「1년 또는 2년」은
 *     대통령령 제17039호 부칙 §2로 2001.1.1. 이후 상속개시분부터), 그 전 재산 종류도 5분류였다.
 *     ⑧ `presumedEraIssue`·⑫ 같은 술어로 입력을 막는다.
 *
 * 적용 카테고리 (시행령 §11⑤ 재산종류별 — 종류별로 임계·20% 차감 독립):
 *   real_estate    — §11⑤2호 부동산 및 부동산에 관한 권리
 *   deposit        — §11⑤1호 현금·예금·유가증권 (유가증권 포함 — 예금과 단일 종류)
 *   other_asset    — §11⑤4호 그 밖의 기타재산 (영업권·회원권 등, 유가증권 제외)
 *   financial_debt — §15①2호 피상속인이 부담한 채무 (금융기관 차입금·임대보증금 등 채무 전체 — 재산 종류별 구분 없음)
 *
 * H-15: 유가증권은 §11⑤1호(현금·예금·유가증권)이므로 deposit 종류. 종전 other_asset(4호)로
 *   분류 시 예금과 임계·20% 차감이 이중 적용되어 과소과세.
 *
 * Pure Engine — DB 호출 없음, 순수 함수.
 */

import { INH } from "./legal-codes";
import type {
  PresumedInheritanceItem,
  PresumedInheritanceItemResult,
  CalculationStep,
} from "./types/inheritance-gift.types";

// ────────────────────────────────────────────────────
// 임계 상수 (§15 ①·시행령 §11)
// ────────────────────────────────────────────────────

/** 1년 이내 임계: 2억원 */
const THRESHOLD_1Y = 200_000_000;
/** 2년 이내 임계: 5억원 */
const THRESHOLD_2Y = 500_000_000;
/** 기준차감액 — 처분금액의 20% */
const BASE_DEDUCTION_RATE = 0.20;
/** 기준차감액 최댓값: 2억원 */
const BASE_DEDUCTION_MAX = 200_000_000;

/** 상증령 §11④ 기준금액 차감 — 2003.1.1. 이후 최초 상속개시분부터 (대통령령 제17828호 부칙 §2) */
export const PRESUMED_BASE_DEDUCTION_FROM = "2003-01-01";
/** 계산 지원 하한 — 상증령 §11① 「1년 또는 2년 이내」는 2001.1.1. 이후 최초 상속개시분부터 (대통령령 제17039호 부칙 §2) */
export const PRESUMED_SUPPORTED_FROM = "2001-01-01";

/**
 * 상속추정 입력의 상속개시일 지원 범위 — ⑧(validate·단계 진행)과 ⑫(Zod)가 같은 술어를 쓴다.
 * 상속추정 항목이 있고 상속개시일이 2001.1.1. 전이면 오류 문구, 아니면 null.
 */
export function presumedEraIssue(
  deathDate: string | undefined,
  itemCount: number,
): string | null {
  if (itemCount === 0 || !deathDate || deathDate >= PRESUMED_SUPPORTED_FROM) return null;
  return (
    "2000.12.31. 이전에 개시된 상속의 추정상속재산(상증법 §15)은 계산하지 않습니다 — " +
    "그때 시행령은 1년 이내 처분·인출금액만 정했고 재산 종류도 지금과 달랐습니다(상증령 §11①은 2001.1.1. 이후 상속개시분부터 「1년 또는 2년 이내」). " +
    "추정상속재산 항목을 지우고 계산하세요."
  );
}

/**
 * 통장 거래내역 산출 근거(`passbook`)가 지금 입력과 맞지 않으면 오류 문구, 맞으면 null — ⑧·단계 진행·⑫가 같은 술어를 쓴다.
 * 상속개시일이 바뀌면 1년·2년 기간이 달라져 금액이 틀리므로 다시 계산하게 한다.
 */
export function passbookEchoIssue(
  deathDate: string | undefined,
  items: readonly PresumedInheritanceItem[] | undefined,
): string | null {
  for (const it of items ?? []) {
    if (!it.passbook) continue;
    const { within1Y, within2Y } = it.passbook;
    if (deathDate && it.passbook.deathDate !== deathDate) {
      return `추정상속재산의 통장 인출액은 상속개시일 ${it.passbook.deathDate} 기준으로 계산한 금액입니다. 상속개시일이 ${deathDate}(으)로 바뀌어 1년·2년 기간이 달라졌으니 통장 거래내역을 다시 불러오거나, 「통장 산출 근거 지우고 금액만 쓰기」를 누르고 금액을 직접 고치세요.`;
    }
    const between = Math.max(0, within2Y.netWithdrawal - within1Y.netWithdrawal);
    if (it.category !== "deposit" || it.amountWithin1Y < within1Y.netWithdrawal || it.amountWithin2Y < between) {
      return "추정상속재산에 입력한 금액이 통장 거래내역으로 계산한 인출액보다 적습니다. 통장 거래내역을 다시 불러오거나, 「통장 산출 근거 지우고 금액만 쓰기」를 누르세요.";
    }
  }
  return null;
}

// ────────────────────────────────────────────────────
// 카테고리 라벨 (breakdown 표시용)
// ────────────────────────────────────────────────────

const CATEGORY_LABEL: Record<string, string> = {
  real_estate: "부동산 및 부동산 권리 처분",
  deposit: "현금·예금·유가증권 인출·처분", // §11⑤1호 (유가증권 포함)
  other_asset: "그 밖의 기타재산 처분", // §11⑤4호 (유가증권 제외)
  financial_debt: "채무 부담",
};

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

const triggers = (item: PresumedInheritanceItem) => ({
  triggered1Y: item.amountWithin1Y >= THRESHOLD_1Y,
  triggered2Y: item.amountWithin1Y + item.amountWithin2Y >= THRESHOLD_2Y,
});

/**
 * 사용처 확인 금액이 어느 기간분인지 물어야 하는가 — 1년 2억만 발동해 소명대상이 1년 이내분뿐인데 1년 초과~2년분 금액과
 * 확인 금액이 함께 있을 때. 1년 초과~2년분이 0이면 확인 금액은 모두 1년 이내분이라 묻지 않는다.
 */
export function needsVerifiedSplit(item: PresumedInheritanceItem): boolean {
  const { triggered1Y, triggered2Y } = triggers(item);
  return triggered1Y && !triggered2Y && item.amountWithin2Y > 0 && item.verifiedUseAmount > 0;
}

/** 항목 금액 오류 문구, 없으면 null — ⑧·단계 진행·⑫가 같은 술어를 쓴다. */
export function presumedItemIssue(item: PresumedInheritanceItem): string | null {
  const name = `추정상속재산 「${CATEGORY_LABEL[item.category] ?? item.category}」`;
  const { amountWithin1Y: y1, amountWithin2Y: y2, verifiedUseAmount: verified, verifiedUseAmountWithin1Y: verified1Y } = item;
  if (y1 < 0 || y2 < 0 || verified < 0) return `${name}의 금액은 0 이상이어야 합니다.`;
  if (verified > y1 + y2) {
    return `${name}의 사용처 확인 금액 ${won(verified)}이 처분·인출·부담 금액 합계 ${won(y1 + y2)}보다 많습니다.`;
  }
  if (!needsVerifiedSplit(item)) return null;
  if (verified1Y === undefined) {
    return `${name}의 사용처 확인 금액 중 1년 이내분을 입력하세요. 2년 이내 합계가 5억원에 못 미쳐 1년 이내 금액만 소명대상이므로, 1년 이내분의 확인 금액만 뺍니다. 없으면 0을 입력하세요.`;
  }
  if (verified1Y < 0 || verified1Y > Math.min(verified, y1)) {
    return `${name}의 1년 이내분 확인 금액 ${won(verified1Y)}은 사용처 확인 금액 ${won(verified)}과 1년 이내 금액 ${won(y1)}을 넘을 수 없습니다.`;
  }
  if (verified - verified1Y > y2) {
    return `${name}의 1년 초과~2년 이내분 확인 금액 ${won(verified - verified1Y)}(사용처 확인 금액에서 1년 이내분을 뺀 금액)이 1년 초과~2년 이내 금액 ${won(y2)}보다 많습니다.`;
  }
  return null;
}

/** 제외 이유·빠진 금액 안내 — 편집 창·목록 표·결과표가 함께 쓴다. 첫 줄이 판정 이유이고, 덧붙일 말이 없으면 빈 배열. */
export function presumedReasonLines(item: PresumedInheritanceItem, r: PresumedInheritanceItemResult): string[] {
  const { amountWithin1Y: y1, amountWithin2Y: y2 } = item;
  if (r.outcome === "below_threshold") {
    return [`1년 이내 ${won(y1)}이 2억원에 못 미치고, 2년 이내 합계 ${won(y1 + y2)}이 5억원에 못 미쳐 추정하지 않습니다.`];
  }
  if (r.outcome === "needs_split") return ["1년 이내분의 사용처 확인 금액을 입력해야 계산할 수 있습니다."];
  const lines: string[] = [];
  if (r.outcome === "fully_verified") lines.push("사용처가 모두 확인되어 더할 금액이 없습니다.");
  if (r.outcome === "below_base") {
    lines.push(
      r.baseDeductionApplied
        ? `미소명 ${won(r.unverifiedAmount)}이 기준금액 ${won(r.baseDeduction)} 이하라 더할 금액이 없습니다.`
        : `미소명 ${won(r.unverifiedAmount)}이 기준금액 ${won(r.baseDeduction)}에 못 미쳐 추정하지 않습니다.`,
    );
  }
  if (y2 > 0 && !triggers(item).triggered2Y) {
    lines.push(`2년 이내 합계가 5억원에 못 미쳐 1년 초과~2년 이내 금액 ${won(y2)}은 소명대상이 아닙니다.`);
    const excluded = item.verifiedUseAmount - r.verifiedApplied;
    if (excluded > 0) lines.push(`그래서 1년 초과~2년 이내분의 사용처 확인 금액 ${won(excluded)}은 빼지 않습니다.`);
  }
  return lines;
}

// ────────────────────────────────────────────────────
// 단일 항목 평가
// ────────────────────────────────────────────────────

/**
 * 추정상속재산 단일 항목 평가.
 *
 * @param item PresumedInheritanceItem (category, amountWithin1Y, amountWithin2Y, verifiedUseAmount, verifiedUseAmountWithin1Y?)
 * @param deathDate 상속개시일(YYYY-MM-DD). 2003.1.1. 전이면 기준금액을 차감하지 않는다. 미입력(화면 입력 중)은 현행 산식.
 * @returns PresumedInheritanceItemResult — 임계 발동 여부·미소명·기준차감·가산액
 */
export function evaluatePresumedItem(
  item: PresumedInheritanceItem,
  deathDate?: string,
): PresumedInheritanceItemResult {
  const label = CATEGORY_LABEL[item.category] ?? item.category;
  const baseDeductionApplied = !deathDate || deathDate >= PRESUMED_BASE_DEDUCTION_FROM;
  const total = item.amountWithin1Y + item.amountWithin2Y;

  // 임계 판정
  const { triggered1Y, triggered2Y } = triggers(item);
  const thresholdTriggered = triggered1Y || triggered2Y;

  if (!thresholdTriggered) {
    return {
      id: item.id,
      category: item.category,
      outcome: "below_threshold",
      thresholdTriggered: false,
      scrutinyAmount: 0,
      verifiedApplied: 0,
      unverifiedAmount: 0,
      baseDeduction: 0,
      baseDeductionApplied,
      addedAmount: 0,
      breakdown: [
        {
          label: `${label} — 소명대상 미발동 (1년 ${item.amountWithin1Y.toLocaleString("ko-KR")} < 2억, 2년 합 ${total.toLocaleString("ko-KR")} < 5억)`,
          amount: 0,
          lawRef: INH.PRESUMPTION,
        },
      ],
    };
  }

  // §15①1호·시행령 §11①1호: 소명대상은 발동한 기간에 따라 결정된다.
  // 2년 5억 임계 발동 시 2년 전액(1년+1~2년증분), 1년 2억 임계만 발동 시 1년 처분액만.
  const scrutinyAmount = triggered2Y ? total : item.amountWithin1Y;
  const split = needsVerifiedSplit(item);
  if (split && item.verifiedUseAmountWithin1Y === undefined) {
    // 화면 입력 중에만 온다(⑧·⑫가 계산을 막는다) — 어느 기간분인지 모르는 확인 금액으로 산입액을 만들지 않는다
    return {
      id: item.id,
      category: item.category,
      outcome: "needs_split",
      thresholdTriggered: true,
      scrutinyAmount,
      verifiedApplied: 0,
      unverifiedAmount: 0,
      baseDeduction: 0,
      baseDeductionApplied,
      addedAmount: 0,
      breakdown: [{ label: `${label} — 1년 이내분의 사용처 확인 금액 입력 필요`, amount: 0, lawRef: INH.PRESUMPTION }],
    };
  }
  const verifiedApplied = split ? item.verifiedUseAmountWithin1Y! : item.verifiedUseAmount;
  const unverifiedAmount = Math.max(0, scrutinyAmount - verifiedApplied);
  const baseDeduction = Math.min(
    Math.floor(scrutinyAmount * BASE_DEDUCTION_RATE),
    BASE_DEDUCTION_MAX,
  );
  // 2003.1.1. 전 상속개시: §11④ 종전 문언은 「미달하는 경우에는 추정하지 아니한다」뿐 — 이상이면 미소명 전액.
  const addedAmount = baseDeductionApplied
    ? Math.max(0, unverifiedAmount - baseDeduction)
    : unverifiedAmount < baseDeduction
      ? 0
      : unverifiedAmount;

  const breakdown: CalculationStep[] = [
    {
      label: `${label} — 소명대상 합계`,
      amount: scrutinyAmount,
      lawRef: INH.PRESUMPTION,
      note: triggered2Y
        ? `1년 ${item.amountWithin1Y.toLocaleString("ko-KR")} + 2년 ${item.amountWithin2Y.toLocaleString("ko-KR")}`
        : `1년 처분액 ${item.amountWithin1Y.toLocaleString("ko-KR")} (2년 합 5억 미달 → 1~2년분 ${item.amountWithin2Y.toLocaleString("ko-KR")} 제외)`,
    },
    {
      label: "사용처 확인 금액",
      amount: -verifiedApplied,
      ...(split
        ? { note: `1년 이내분만 뺌 — 1년 초과~2년분 ${(item.verifiedUseAmount - verifiedApplied).toLocaleString("ko-KR")} 제외` }
        : {}),
    },
    {
      label: "미소명 금액",
      amount: unverifiedAmount,
    },
    baseDeductionApplied
      ? {
          label: "기준차감액 (처분금액의 20%와 2억원 중 적은 금액)",
          amount: -baseDeduction,
          note: `${scrutinyAmount.toLocaleString("ko-KR")} × 20% = ${Math.floor(scrutinyAmount * BASE_DEDUCTION_RATE).toLocaleString("ko-KR")}, 한도 2억`,
          lawRef: INH.PRESUMPTION_UNVERIFIED_BASE,
        }
      : {
          label: "기준금액 (처분금액의 20%와 2억원 중 적은 금액) — 2002.12.31. 이전 상속개시는 차감하지 않음",
          amount: 0,
          note:
            `기준금액 ${baseDeduction.toLocaleString("ko-KR")} — 미소명 ${unverifiedAmount.toLocaleString("ko-KR")}이 ` +
            (unverifiedAmount < baseDeduction ? "기준금액 미달 → 추정하지 않음" : "기준금액 이상 → 미소명 전액 추정"),
          lawRef: INH.PRESUMPTION_DEDUCTION_2003_ADDENDA,
        },
    {
      label: `${label} — 추정상속재산 가산액`,
      amount: addedAmount,
      lawRef: INH.PRESUMPTION,
    },
  ];

  return {
    id: item.id,
    category: item.category,
    outcome: unverifiedAmount === 0 ? "fully_verified" : addedAmount === 0 ? "below_base" : "added",
    thresholdTriggered: true,
    scrutinyAmount,
    verifiedApplied,
    unverifiedAmount,
    baseDeduction,
    baseDeductionApplied,
    addedAmount,
    breakdown,
  };
}

// ────────────────────────────────────────────────────
// 다항목 통합 평가
// ────────────────────────────────────────────────────

/**
 * 추정상속재산 §15 — 4종 카테고리 통합 평가.
 *
 * @param items PresumedInheritanceItem 배열
 * @param deathDate 상속개시일 — 2003.1.1. 전이면 기준금액 차감 없음 (evaluatePresumedItem 참조)
 * @returns { items: 항목별 결과, total: 가산액 합계 }
 *
 * @example PDF 종합사례 (책 1857)
 *   부동산: 108M  + 예금: 100M + 기타재산: 0 + 채무: 142M = 350M
 */
export function evaluatePresumedInheritance(
  items: PresumedInheritanceItem[],
  deathDate?: string,
): { items: PresumedInheritanceItemResult[]; total: number } {
  const itemResults = items.map((it) => evaluatePresumedItem(it, deathDate));
  const total = itemResults.reduce((sum, r) => sum + r.addedAmount, 0);

  return { items: itemResults, total };
}
