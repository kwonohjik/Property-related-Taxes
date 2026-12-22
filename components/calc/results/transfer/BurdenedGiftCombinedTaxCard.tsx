"use client";

/**
 * 부담부증여 — 증여자(양도소득세 등)와 수증자(증여세)의 총 세액 합계 (표시 전용 · 엔진 결과 두 값을 더하기만 한다).
 *
 * 두 세금은 납세의무자가 달라 신고서·결정세액이 따로이고, 결과 화면에는 각자의 금액만 있었다. 단건·일괄·겸용 결과뷰가 같은 카드를 쓴다.
 * 수정신고·경정청구 결과는 「총 납부세액」이 정정 후 전체 세액이라 이번에 낼 금액과 달라 호출부가 그리지 않는다.
 * 연간 합산도 그리지 않는다 — 양도소득세가 그 해 다른 양도분까지 합친 금액이라 이 증여의 두 사람 세액이 아니다.
 */
import type { BurdenedGiftGiftTaxSource } from "./BurdenedGiftFilingFormSection";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";

interface Props {
  /** 양도소득세 결과의 총 납부세액(지방소득세·농어촌특별세·가산세 포함) */
  transferTotalTax: number;
  breakdown: BurdenedGiftGiftTaxSource | undefined;
}

const AMOUNT = "py-1 text-right font-mono tabular-nums whitespace-nowrap";

export function BurdenedGiftCombinedTaxCard({ transferTotalTax, breakdown }: Props) {
  const giftTax = breakdown?.giftTax?.finalTax;
  if (giftTax === undefined) return null;
  return (
    <ToneCard tone="violet" title="증여자·수증자 총 세액">
      <table className="w-full text-sm" data-testid="bg-combined-tax">
        <tbody>
          <tr>
            <td className="py-1 pr-2">양도소득세 총 납부세액 (증여자 · 지방소득세 등 포함)</td>
            <td className={AMOUNT}>{formatKRW(transferTotalTax)}</td>
          </tr>
          <tr>
            <td className="py-1 pr-2">증여세 결정세액 (수증자)</td>
            <td className={AMOUNT}>{formatKRW(giftTax)}</td>
          </tr>
          <tr className="border-t font-semibold">
            <td className="py-1 pr-2">두 사람 세액 합계</td>
            <td className={AMOUNT} data-testid="bg-combined-tax-total">{formatKRW(transferTotalTax + giftTax)}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-xs text-muted-foreground">
        ※ 납세의무자가 서로 달라 각자 신고·납부합니다. 수증자의 취득세는 포함하지 않은 금액입니다.
      </p>
    </ToneCard>
  );
}
