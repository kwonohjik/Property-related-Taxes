"use client";

/**
 * 가업상속공제 직접 입력 두 방식 (가업상속재산가액 · 공제액) — Step4Deductions에서 분리(800줄 정책).
 *
 * 두 방식 모두 경영 연수별 한도를 쓰므로 연수가 필수다(⑧·⑫·4단계 진행 `familyBusinessYearsIssue`).
 * 연수 칸은 하나만 보인다 — 공제 직접 입력액이 있으면 아래 상자, 없으면 가액 방식(요건 객체 없음) 칸.
 * 요건 객체가 있으면 위 「가업 영위 연수」와 같은 값을 읽고 쓴다.
 */

import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { familyBusinessDirectYears } from "@/lib/tax-engine/deductions/family-business";
import { deductsFamilyBusinessSecuredDebt } from "@/lib/tax-engine/deductions/family-business-value";
import type { FormState, FormSet } from "./shared";

const YEARS_INPUT_CLASS =
  "w-32 rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function FamilyBusinessDirectInputs({ form, set }: { form: FormState; set: FormSet }) {
  const fb = form.familyBusiness;
  const usesDirectAmount = parseAmount(form.familyBusinessDirectAmount) > 0;
  const years = fb ? (fb.operatingYears > 0 ? String(fb.operatingYears) : "") : form.familyBusinessYears;
  const longestYears =
    fb && (fb.additionalFamilyBusinesses?.length ?? 0) > 0
      ? familyBusinessDirectYears({ familyBusiness: fb })
      : undefined;
  // 2017.2.7. 전 상속에는 담보채무를 빼는 규정이 없다 — 자산 평가와 같은 술어
  const deducted = deductsFamilyBusinessSecuredDebt(form.deathDate) ? "담보채무·임대 부분·사업무관자산" : "임대 부분·사업무관자산";
  const setYears = (raw: string) => {
    const digits = raw.replace(/\D/g, "");
    set(fb ? { familyBusiness: { ...fb, operatingYears: Number(digits) } } : { familyBusinessYears: digits });
  };

  return (
    <>
      <div className="space-y-2">
        <CurrencyInput
          label="가업상속재산가액 (직접 입력)"
          value={form.familyBusinessValue}
          onChange={(v) => set({ familyBusinessValue: v })}
          hint={
            fb
              ? `비우면 「가업상속 재산」으로 분류한 자산에서 가업상속인이 받은 몫을 더합니다. 넣으면 이 금액을 씁니다 — ${deducted}을 뺀, 가업상속인이 받은 몫을 넣으세요.`
              : `${deducted}을 뺀, 가업상속인이 받은 가업재산가액 (경영 연수별 한도 적용). 다른 상속인이 받은 몫은 넣지 않습니다.`
          }
        />
        {parseAmount(form.familyBusinessValue) > 0 && !fb && !usesDirectAmount && (
          <div className="space-y-1">
            <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
              가업 영위 기간 (년) — 요건 미입력 방식
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={form.familyBusinessYears}
              onChange={(e) => setYears(e.target.value)}
              placeholder="영위 기간 입력 (년)"
              className={YEARS_INPUT_CLASS}
            />
          </div>
        )}
      </div>

      <div className="rounded-md border border-violet-200 bg-violet-50/60 dark:bg-violet-950/20 dark:border-violet-800 p-3 space-y-2">
        <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">직접 입력 모드</p>
        <p className="text-micro text-violet-700 dark:text-violet-300">
          요건 판정 생략 — 입력값 그대로 적용 (경영 연수별 한도 적용). 위 가업재산가액 입력보다 우선.
        </p>
        <CurrencyInput
          label="가업상속공제 직접 입력액 (원)"
          value={form.familyBusinessDirectAmount}
          onChange={(v) => set({ familyBusinessDirectAmount: v })}
          hint="법정 요건 생략 — 직접 확인하고 입력하는 경우만 사용. 가업상속인이 받은 재산에 대한 공제액입니다."
        />
        {usesDirectAmount && (
          <div className="space-y-1">
            <label htmlFor="fb-direct-years" className="block text-xs font-medium text-violet-800 dark:text-violet-200">
              가업 경영 연수 (년)
            </label>
            <input
              id="fb-direct-years"
              data-testid="fb-direct-years"
              type="text"
              inputMode="numeric"
              value={years}
              onChange={(e) => setYears(e.target.value)}
              placeholder="경영 연수 (년)"
              className={YEARS_INPUT_CLASS}
            />
            {longestYears !== undefined && (
              <p className="text-caption text-violet-700 dark:text-violet-300">
                가장 오래 경영한 가업 {longestYears}년 적용
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}
