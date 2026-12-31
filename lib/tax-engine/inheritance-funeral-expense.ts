/**
 * 장례비 공제 (상증법 §14 · 상증령 §9②) — 순수 함수. `inheritance-gift-common.ts`에서 분리(800줄 정책).
 *
 * 시기 구분(KoreanLaw MCP 시행본·부칙 2026-12-26 실독):
 *  - ~2001.12.31. 상속개시분: 「장례에 직접 소요된 금액」 한 금액 — 500만원 미만은 500만원, 1천만원 초과는 1천만원
 *    (구 상증령 §9②, 1997·1999·2001.1.1. 시행본). 납골(봉안)시설 비용을 따로 더하는 규정이 없다.
 *  - 2002.1.1.~: 1호(납골·봉안시설 비용 제외) + 2호(그 시설 비용, 500만원 한도) — 대통령령 제17459호 부칙 ②
 *    「이 영 시행후 최초로 상속이 개시되거나 증여하는 것부터 적용」. 자연장지는 대통령령 제22579호(2011.1.1. 시행)에서 2호에 들어왔다.
 */

import type { CalculationStep } from "./types/inheritance-gift.types";
import { INH } from "./legal-codes";


/** 장례비 최소값 (증빙 없어도 인정): 500만원 — single-source-engine-helper (사이드바 추정에서도 import) */
export const FUNERAL_MIN = 5_000_000;

/** 장례비 일반(식대) 한도: 1,000만원 (상증법 시행령 §9 ①) */
export const FUNERAL_GENERAL_MAX = 10_000_000;

/** 봉안시설·자연장지 추가 한도: 500만원 */
export const FUNERAL_BONGAN_EXTRA = 5_000_000;

/** 봉안시설 비용을 따로 더하는 시기 — 상속개시일 2002.1.1. 이후. 미입력은 현행. */
export function isFuneralBonganSeparateEra(deathDate: string | undefined): boolean {
  return !(deathDate && deathDate < "2002-01-01");
}

/**
 * 장례비 행별 한도 적용 (debtItems 경로) — 식대(비봉안) 합계 1,000만, 봉안 합계 500만.
 * 카테고리별 잔여 한도를 순차 소진하며 각 행의 한도내 공제 인정액을 반환.
 * 합계(Σ 반환값) = min(식대합, 1,000만) + min(봉안합, 500만) = 엔진 funeralDeduction.
 * 2001.12.31. 이전 상속개시분은 봉안 구분 없이 합계 1,000만원 한도·500만원 최소(§9②).
 */
export function capFuneralRowAmounts(
  rows: { amount: number; isBongan: boolean }[],
  deathDate?: string,
): number[] {
  if (!isFuneralBonganSeparateEra(deathDate)) {
    rows = rows.map((r) => ({ amount: r.amount, isBongan: false }));
  }
  let mealBudget = FUNERAL_GENERAL_MAX;
  let bonganBudget = FUNERAL_BONGAN_EXTRA;
  const applied = rows.map((r) => {
    const raw = Math.max(r.amount, 0);
    if (r.isBongan) {
      const allowed = Math.min(raw, bonganBudget);
      bonganBudget -= allowed;
      return allowed;
    }
    const allowed = Math.min(raw, mealBudget);
    mealBudget -= allowed;
    return allowed;
  });
  // §9②1호 최소 500만: 식대(비봉안) 인정합이 500만 미만이면 부족분을 마지막 식대 행에 흡수.
  // (식대 행이 하나도 없으면 보정 불가 — 호출부에서 합성 행으로 처리)
  const mealApplied = FUNERAL_GENERAL_MAX - mealBudget;
  if (mealApplied < FUNERAL_MIN) {
    for (let i = rows.length - 1; i >= 0; i--) {
      if (!rows[i].isBongan) {
        applied[i] += FUNERAL_MIN - mealApplied;
        break;
      }
    }
  }
  return applied;
}

/**
 * 장례비 공제 계산 — 상증령 §9② 분리 적용 (single-source, debtItems 경로와 통일).
 *
 * 상증령 §9②:
 *   1호: 일반 장례비(봉안 제외) — 500만 미만이면 500만, 1천만 초과이면 1천만. → clamp [500만, 1천만]
 *   2호: 봉안시설·자연장지 — 500만 초과이면 500만. → min(실제, 500만). 0원이면 0원.
 *
 * @param mealExpense  일반 장례비(봉안 제외) — 상증령 §9②1호
 * @param bonganExpense 봉안시설·자연장지 비용 — 상증령 §9②2호 (미제공 시 0 처리)
 *
 * Legacy overload (하위호환):
 *   calcFuneralExpenseDeduction(expense, includesBongan_boolean) 형태로 호출 시
 *   bonganExpense가 boolean이면 구 로직(통합한도) 적용.
 *   신규 호출에서는 숫자 두 개를 넘겨야 함.
 *
 * @param deathDate 상속개시일 — 2001.12.31. 이전이면 두 금액을 합해 500만~1,000만원(mealApplied에 싣는다).
 */
export function calcFuneralExpenseDeduction(
  mealExpense: number,
  bonganExpenseOrLegacyFlag: number | boolean,
  deathDate?: string,
): {
  deduction: number;
  /** 1호 식대 인정액 (clamp[500만, 1천만]). legacy boolean 경로에서는 deduction과 같다. */
  mealApplied: number;
  /** 2호 봉안 인정액 (min(실제, 500만)). legacy boolean 경로에서는 0. */
  bonganApplied: number;
  breakdown: CalculationStep[];
} {
  if (!isFuneralBonganSeparateEra(deathDate)) {
    const paid = mealExpense + (typeof bonganExpenseOrLegacyFlag === "number" ? bonganExpenseOrLegacyFlag : 0);
    const deduction = Math.min(Math.max(paid, FUNERAL_MIN), FUNERAL_GENERAL_MAX);
    return {
      deduction,
      mealApplied: deduction,
      bonganApplied: 0,
      breakdown: [
        { label: "장례비 지출액(봉안시설 비용 포함)", amount: paid, lawRef: INH.DEBT_DEDUCTION },
        {
          label: "장례비 공제 확정액 (한도 500만~1,000만)",
          amount: deduction,
          lawRef: INH.DEBT_DEDUCTION,
          note: `2001.12.31. 이전 상속개시분은 봉안시설 비용을 따로 더하지 않습니다(구 ${INH.FUNERAL_EXPENSE})`,
        },
      ],
    };
  }

  // legacy 하위호환: boolean이 넘어오면 구 로직 (통합 한도)
  if (typeof bonganExpenseOrLegacyFlag === "boolean") {
    const includesBongan = bonganExpenseOrLegacyFlag;
    const maxLimit = FUNERAL_GENERAL_MAX + (includesBongan ? FUNERAL_BONGAN_EXTRA : 0);
    const capped = Math.min(mealExpense, maxLimit);
    const deduction = Math.max(capped, FUNERAL_MIN);
    return {
      deduction,
      mealApplied: deduction, // legacy는 통합 한도라 분리 값이 없다
      bonganApplied: 0,
      breakdown: [
        { label: "장례비 지출액", amount: mealExpense, lawRef: INH.DEBT_DEDUCTION },
        { label: `장례비 공제 한도 (${includesBongan ? "봉안 포함 1,500만" : "일반 1,000만"})`, amount: maxLimit },
        {
          label: "장례비 공제 확정액",
          amount: deduction,
          lawRef: INH.DEBT_DEDUCTION,
          note: mealExpense < FUNERAL_MIN ? "최소 500만원 인정" : undefined,
        },
      ],
    };
  }

  // 신규 경로: 상증령 §9②1호 + 2호 분리 적용
  const bonganExpense = bonganExpenseOrLegacyFlag;
  // 1호: 일반 장례비 clamp [500만, 1천만]
  const mealApplied = Math.min(Math.max(mealExpense, FUNERAL_MIN), FUNERAL_GENERAL_MAX);
  // 2호: 봉안 min(실제, 500만)
  const bonganApplied = Math.min(Math.max(bonganExpense, 0), FUNERAL_BONGAN_EXTRA);
  const deduction = mealApplied + bonganApplied;

  const breakdown: CalculationStep[] = [
    {
      label: "일반 장례비(식대·제수) 지출액",
      amount: mealExpense,
      lawRef: INH.DEBT_DEDUCTION,
    },
    {
      label: "일반 장례비 공제액 (한도 500만~1,000만)",
      amount: mealApplied,
      lawRef: INH.DEBT_DEDUCTION,
      note:
        mealExpense < FUNERAL_MIN
          ? "최소 500만원 인정 (상증령 §9②1호)"
          : mealExpense > FUNERAL_GENERAL_MAX
            ? "1,000만원 한도 적용 (상증령 §9②1호)"
            : undefined,
    },
  ];
  if (bonganExpense > 0) {
    breakdown.push(
      {
        label: "봉안시설·자연장지 비용 지출액",
        amount: bonganExpense,
        lawRef: INH.DEBT_DEDUCTION,
      },
      {
        label: "봉안시설·자연장지 공제액 (한도 500만)",
        amount: bonganApplied,
        lawRef: INH.DEBT_DEDUCTION,
        note:
          bonganExpense > FUNERAL_BONGAN_EXTRA
            ? "500만원 한도 적용 (상증령 §9②2호)"
            : undefined,
      },
    );
  }
  breakdown.push({
    label: "장례비 공제 확정액",
    amount: deduction,
    lawRef: INH.DEBT_DEDUCTION,
  });

  return { deduction, mealApplied, bonganApplied, breakdown };
}
