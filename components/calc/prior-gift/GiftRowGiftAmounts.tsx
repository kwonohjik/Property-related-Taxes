"use client";

/**
 * GiftRowEditor의 증여세 모드 전용 블록 (800줄 정책 분리).
 *   - GiftRowPre1999Notice: 1999.1.1. 전 증여분 합산기간 안내 (증여일 직후)
 *   - GiftRowTaxBaseBlock: 과세표준 ⑤ · 산출세액 ⑦ · 조특법 §71 농지 감면 회차
 *   - GiftRowGenerationSkipBlock: 세대생략 §57 토글 + 추가 할증세액 ⑫
 *
 * ⑤·⑦ 자동 추정(`userTouchedBaseTax`·patch)은 GiftRowEditor가 관리한다 — 여기서는 손댐만 알린다.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/lib/calc/number-parse";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TEN_YEAR_PERIOD_FROM } from "@/lib/tax-engine/gift-prior-aggregation";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 빈칸만 미입력(undefined) — 명시 "0"은 0으로 보존한다(⑤·⑦·⑫는 공제 범위 안 회차가 실제 0). */
const amountOrUndefined = (v: string): number | undefined =>
  v.trim() === "" ? undefined : parseAmount(v);

interface BlockProps {
  gift: PriorGift;
  set: (patch: Partial<PriorGift>) => void;
}

export function GiftRowPre1999Notice({ giftDate }: { giftDate: string }) {
  if (giftDate.length !== 10 || giftDate >= TEN_YEAR_PERIOD_FROM) return null;
  return (
    <div data-testid="gift-prior-pre1999-notice">
      <ToneCard tone="amber">
        <p className="text-xs">
          1999.1.1. 전 증여분은 §47② 합산과 §53① 증여재산공제 한도의 합산기간이 모두 종전 5년입니다(법률
          제5582호 부칙 ④). 5년이 지났어도 가장 최근 회차가 이 증여를 합산했다면 행을 지우지 마세요. 그 회차
          산출세액에서 이 행의 산출세액을 빼는 데 씁니다.
        </p>
      </ToneCard>
    </div>
  );
}

export function GiftRowTaxBaseBlock({
  gift,
  set,
  onBaseTouched,
  needsRoundPriorTaxCredit,
  needsRoundGiftTaxableValue,
}: BlockProps & { onBaseTouched: () => void; needsRoundPriorTaxCredit: boolean; needsRoundGiftTaxableValue: boolean }) {
  return (
    <>
      {/* ⑤·⑦ — 증여재산가액 흐름에 연속 배치(카드 래퍼 없음) */}
      <CurrencyInput
        label="과세표준 ⑤"
        data-testid="gift-prior-tax-base"
        value={gift.giftTaxBase != null ? String(gift.giftTaxBase) : ""}
        onChange={(v) => {
          onBaseTouched();
          // 공제 범위 안 회차는 실제 0 — 빈칸만 미입력(undefined), "0"은 0으로 보존(⑧·⑫ 존재 요구)
          // 직접 입력 = 자동 채움 표시 해제(같은 값을 다시 입력해도 「확인함」으로 본다 — ⑧ 자동 채움 게이트)
          set({ giftTaxBase: amountOrUndefined(v), baseTaxPrefilled: undefined });
        }}
        hint="그 회차 신고서·결정 내역의 과세표준입니다. 그 회차가 더 이전 증여를 합산했으면 합산 후 누적 금액이며, 그 회차분만의 금액이 아닙니다."
      />
      <CurrencyInput
        label="산출세액 ⑦"
        data-testid="gift-prior-computed-tax"
        value={gift.computedTax != null ? String(gift.computedTax) : ""}
        onChange={(v) => {
          onBaseTouched();
          set({ computedTax: amountOrUndefined(v), baseTaxPrefilled: undefined });
        }}
        hint="위 과세표준에 대한 산출세액입니다(세대생략 할증·세액공제 반영 전). 납부한 세액이 아닙니다."
      />
      {/* 겹쳐 쌓이지 않는 합산 회차에서만 — 엔진 Σ(⑦ − 이 값)(재산세과-602). 그 밖에는 엔진이 읽지 않는다(이력 행은 값만 실려 있음) */}
      {needsRoundPriorTaxCredit && (
        <CurrencyInput
          label="그 회차 납부세액공제"
          data-testid="gift-prior-round-tax-credit"
          value={gift.roundPriorTaxCredit != null ? String(gift.roundPriorTaxCredit) : ""}
          onChange={(v) => set({ roundPriorTaxCredit: amountOrUndefined(v) })}
          hint="그 회차 신고서·결정 내역에서 앞 회차 증여세로 공제받은 납부세액공제액입니다. 앞 회차를 합산하지 않은 회차는 0을 입력하세요. 이번 합산기간이 지난 앞 회차가 더 이른 증여까지 합산한 경우에만 씁니다."
        />
      )}
      {/* 탈락 회차 역산 공제가 그 회차 한도보다 작을 때만 — 빠진 더 이른 증여 확인용(⑧·⑫). 엔진 세액은 읽지 않는다 */}
      {needsRoundGiftTaxableValue && (
        <CurrencyInput
          label="그 회차 증여세 과세가액"
          data-testid="gift-prior-round-taxable-value"
          value={gift.roundGiftTaxableValue != null ? String(gift.roundGiftTaxableValue) : ""}
          onChange={(v) => set({ roundGiftTaxableValue: amountOrUndefined(v) })}
          hint="그 회차 신고서·결정 내역의 증여세 과세가액(앞 회차 가산액 포함)입니다. 증여자가 대납한 증여세를 과세가액에 더했다면 그 금액은 빼고 입력하세요."
        />
      )}
      {gift.baseTaxPrefilled && (
        <p className="text-caption text-emerald-700 dark:text-emerald-400">
          🧮 자동 채움 — 이 회차 단독·증여일의 공제 한도 기준 추정입니다. 앞 회차와 합산 신고했다면 신고서의 ⑤·⑦로 고치세요.
        </p>
      )}

      {/* 조특법 §71 농지 감면 회차 — 금번 5년 1억 한도 누계용 */}
      <ToggleCard
        tone="emerald"
        title="이 회차 §71 농지 감면 적용"
        description="이 사전증여가 조특법 §71 농지 감면 회차면 선택 — 감면세액이 금번 5년 1억원 한도 누계에 반영됩니다."
        checked={gift.farmlandReductionApplied === true}
        onCheckedChange={(on) =>
          set({
            farmlandReductionApplied: on || undefined,
            farmlandReductionAmount: on ? gift.farmlandReductionAmount : undefined,
            farmlandTaxablePortion: on ? gift.farmlandTaxablePortion : undefined,
          })
        }
      >
        <CurrencyInput
          label="감면받은 증여세액"
          value={gift.farmlandReductionAmount ? String(gift.farmlandReductionAmount) : ""}
          onChange={(v) => set({ farmlandReductionAmount: parseAmount(v) || undefined })}
        />
        {/* 조특법 §71 합산 배제(이번 증여일 2022.12.31.까지 ⑥ · 2023.1.1.부터 ⑦) 과세부분 ㉯ — 설정 시 §47② 합산에 전액 대신 이 값 사용 (3차+ 증여, 감면농지 prior) */}
        <CurrencyInput
          label="과세부분 농지가액 ㉯ (선택 — 조특법 §71 합산용)"
          value={gift.farmlandTaxablePortion ? String(gift.farmlandTaxablePortion) : ""}
          onChange={(v) => set({ farmlandTaxablePortion: parseAmount(v) || undefined })}
          hint="조특법 §71⑦(이번 증여가 2022.12.31. 이전이면 ⑥) — 이 감면농지를 동일인 합산할 때 감면부분 제외, 과세부분(초과분)만 합산. 결과 화면 ㉯(감면한도 초과분) 값을 입력. 미입력 시 전액 합산."
        />
      </ToggleCard>
    </>
  );
}

export function GiftRowGenerationSkipBlock({ gift, set }: BlockProps) {
  return (
    <>
      <ToggleCard
        tone="rose"
        title="그 회차에 세대생략 할증 적용 (§57)"
        description="조부모→손자 등 세대생략 증여 회차였으면 ON. 증여자가 조부모면 자동 ON 권장."
        checked={gift.wasGenerationSkip ?? false}
        onCheckedChange={(v) => set({ wasGenerationSkip: v })}
      />

      {/* ⑫ 추가 할증세액 (할증 ON 시만) */}
      {gift.wasGenerationSkip && (
        <CurrencyInput
          label="그 회차 추가 할증세액 ⑫"
          value={
            gift.additionalGenerationSkipSurcharge != null
              ? String(gift.additionalGenerationSkipSurcharge)
              : ""
          }
          onChange={(v) => set({ additionalGenerationSkipSurcharge: amountOrUndefined(v) })}
          hint="신고서 ⑱ 값. §57 누적 기할증과세액 ⑨ 산정용."
        />
      )}
    </>
  );
}
