"use client";

/**
 * GiftRowDoneeAgeBlock — 증여세 사전증여 행 「그 증여 때 수증자가 미성년」 (상증법 §53 2호 단서).
 *
 * 직계존속의 일반 증여 행에만 보인다(`priorDoneeAge`가 null이면 숨김). 주민등록번호·이번 증여일의 미성년 여부·더 늦은 증여의 표시로
 * 정해지면 결과만 알리고, 정해지지 않을 때만 선택 칸을 연다.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { linealAscendantDeductionText } from "@/lib/calc/gift-deduction-era-notes";
import type { PriorDoneeAge } from "@/lib/calc/gift-donee-minor";

interface GiftRowDoneeAgeBlockProps {
  giftDate: string;
  doneeAge: PriorDoneeAge | null;
  onChange: (minor: boolean) => void;
}

function decidedText({ source, minor, age, laterDate }: PriorDoneeAge): string {
  if (source === "resident") return `수증자 주민등록번호로 보면 이 증여 때 만 ${age}세(${minor ? "미성년" : "성년"})입니다.`;
  if (source === "current") return "수증자가 이번 증여일에 미성년이므로 이 증여 때도 미성년으로 계산합니다.";
  return `수증자가 ${laterDate} 증여 때 미성년이므로 이 증여 때도 미성년으로 계산합니다.`;
}

export function GiftRowDoneeAgeBlock({ giftDate, doneeAge, onChange }: GiftRowDoneeAgeBlockProps) {
  if (!doneeAge) return null;
  if (doneeAge.source !== "row") {
    return (
      <p className="text-caption text-violet-800 dark:text-violet-300" data-testid="gift-prior-donee-age-decided">
        {decidedText(doneeAge)} {linealAscendantDeductionText(giftDate)}
      </p>
    );
  }
  return (
    <ToggleCard
      tone="violet"
      title="그 증여 때 수증자가 미성년"
      description={linealAscendantDeductionText(giftDate)}
      checked={doneeAge.minor}
      onCheckedChange={onChange}
      data-testid="gift-prior-donee-minor-toggle"
    />
  );
}
