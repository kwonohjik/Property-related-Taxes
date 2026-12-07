/**
 * 장애인공제(상증법 §20①4호) 기대여명 — 상속개시일에 쓸 생명표가 데이터에 없으면(2016.12.2. 전·다음 표 미수록)
 * 「기대여명 직접 입력」을 요구한다. ⑧(inheritance-validate)·⑫(inheritance-gift-required-refines 루트 refine) 공용 leaf.
 * 생명표 선택은 엔진 단일 소스(life-expectancy).
 */
import { lifeTableGapReason } from "@/lib/tax-engine/life-expectancy";

export interface DisabledPersonLike {
  name?: string;
  isDisabled?: boolean;
  lifeExpectancyOverride?: number;
}

export function disabledLifeTableMessage(
  person: DisabledPersonLike,
  deathDate: string | undefined,
  fallbackWho: string,
): string | null {
  if (person.isDisabled !== true || person.lifeExpectancyOverride != null) return null;
  const gap = lifeTableGapReason(deathDate);
  if (!gap) return null;
  const who = person.name?.trim() || fallbackWho;
  return `${who}: ${gap} — 장애인공제 「기대여명 직접 입력」 칸에 그 시기 생명표의 기대여명(소수 그대로)을 입력하세요. (상속세 및 증여세법 §20①4호)`;
}
