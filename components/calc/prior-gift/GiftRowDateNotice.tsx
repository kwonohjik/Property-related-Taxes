"use client";

/**
 * GiftRowDateNotice — 사전증여 행 증여일 칸 바로 아래 안내 (RO2612 별건 2 · GiftRowEditor)
 *
 * - 달력에 없는 날짜, 또는 기준일(증여세 = 이번 증여일 · 상속세 = 상속개시일)보다 뒤 → ⑧·⑫가 막는 문구를 미리 알린다(같은 술어·문구).
 * - 상속세 같은 날 → 막지 않고 안내만(사용자 결정 2-2).
 * 빈 증여일은 칸의 필수 표시(*)로 충분해 여기서는 알리지 않는다(⑧이 단계 진행 때 막는다).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { priorGiftDateAfterIssue } from "@/lib/calc/prior-gift-date-rule";
import { inheritancePriorGiftSameDayNotice } from "@/lib/calc/prior-gift-date-rule";

export function GiftRowDateNotice({
  giftDate,
  baseDate,
  mode,
}: {
  giftDate: string;
  baseDate: string | undefined;
  mode: "gift" | "inheritance";
}) {
  const after = priorGiftDateAfterIssue(giftDate, baseDate, mode);
  const sameDay = mode === "inheritance" ? inheritancePriorGiftSameDayNotice(giftDate, baseDate) : null;
  if (!after && !sameDay) return null;
  return (
    <div data-testid={after ? "gift-prior-date-after-notice" : "gift-prior-date-same-day-notice"}>
      <ToneCard tone={after ? "rose" : "amber"}>
        <p className="text-xs">{after ?? sameDay}</p>
      </ToneCard>
    </div>
  );
}
