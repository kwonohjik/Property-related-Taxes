"use client";

/**
 * GiftRowRoundMarriageBirthBlock — 증여세 사전증여 행의 「그 회차 혼인·출산 공제액」 (800줄 정책 분리)
 *
 * 별지 제10호서식 부표 3 ⑨ 「10년 이내에 이미 공제받은 금액」 — 이번 증여의 증여재산공제(⑯ = ⑨ + ⑭)에 다시 들어가는 값이다.
 * 상속세 모드의 `marriageBirthDeduction`(GiftRowMarriageBirthBlock)과 의미가 달라 별도 칸이다.
 *
 * 표시 조건(증여세 모드·명의신탁 일반 스트림 아님·비특례·행 증여일 2024.1.1. 이후·행 증여자 직계존속)은 `roundMarriageBirthApplicableRow` 단일 소스.
 * 3-state: 공란 = 미입력(합산 대상 행이면 ⑧·⑫가 차단), 0 = 그 회차에 공제 없음(통과), 양수 = 실제 공제액.
 * 조건을 벗어나는 변경(증여일·증여자·특례)의 값 정리는 호출한 편집기의 onChange에서 한다.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { parseAmount } from "@/lib/calc/number-parse";
import { roundMarriageBirthApplicableRow } from "@/lib/calc/gift-round-marriage-birth";
import { roundMarriageBirthRequired } from "@/lib/calc/gift-round-marriage-birth";
import { roundMarriageBirthRowIssue } from "@/lib/calc/gift-round-marriage-birth";
import type { GiftDonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { PriorGift } from "@/lib/tax-engine/types/inheritance-gift.types";

interface Props {
  gift: PriorGift;
  set: (patch: Partial<PriorGift>) => void;
  /** 이번 증여자·증여일 — 이 회차가 이번 합산 대상이라 입력이 필수인지 판정 */
  currentDonor?: GiftDonorRelation;
  currentGiftDate?: string;
  /** 이번 증여가 명의신탁 일반 스트림(증여재산공제 없음) */
  nomineeAggregation?: boolean;
  /** 이번 증여가 §71 감면 농지 — 앞 감면 농지를 전액 합산한다 */
  currentFarmland?: boolean;
  derivedFarmlandPortion?: number;
}

export function GiftRowRoundMarriageBirthBlock({
  gift,
  set,
  currentDonor,
  currentGiftDate,
  nomineeAggregation = false,
  currentFarmland = false,
  derivedFarmlandPortion,
}: Props) {
  if (nomineeAggregation || !roundMarriageBirthApplicableRow(gift)) return null;

  const required = roundMarriageBirthRequired(gift, currentDonor, currentGiftDate ?? "", false);
  const issue = roundMarriageBirthRowIssue(
    { ...gift, farmlandTaxablePortion: gift.farmlandTaxablePortion ?? derivedFarmlandPortion },
    currentFarmland,
  );

  return (
    <div data-testid="gift-prior-round-marriage-birth-block">
      <ToneCard tone="sky" sectionNum="§53의2" title="그 회차 혼인·출산 공제액 (부표 3 ⑨)" bodyClassName="space-y-2">
        <CurrencyInput
          label="그 회차에서 공제받은 혼인·출산 증여재산공제액"
          data-testid="gift-prior-round-marriage-birth"
          required={required}
          value={gift.roundMarriageBirthDeduction !== undefined ? String(gift.roundMarriageBirthDeduction) : ""}
          onChange={(v) => set({ roundMarriageBirthDeduction: v.trim() === "" ? undefined : parseAmount(v) })}
          hint={
            (required
              ? "이번 증여에 합산되는 회차라 입력해야 합니다. 공제를 받지 않았다면 0을 입력하세요. "
              : "이번 증여에 합산되지 않아도 입력하면 「이미 공제받은 혼인·출산 공제액」 확인에 쓰입니다. ") +
            "그 회차 신고서에서 실제로 공제된 금액(혼인과 출산을 합친 값)입니다. 증여재산가액이 작아 일부만 공제됐다면 실제 공제된 금액을 입력합니다."
          }
        />
        {issue && (
          <div data-testid="gift-prior-round-marriage-birth-issue">
            <ToneCard tone="rose">
              <p className="text-xs">{issue}</p>
            </ToneCard>
          </div>
        )}
      </ToneCard>
    </div>
  );
}
