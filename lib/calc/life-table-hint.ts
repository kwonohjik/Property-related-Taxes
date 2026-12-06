/**
 * 기대여명 「직접 입력」 칸 안내 — 정기금(§62)·신탁수익권(§61)·장애인공제(§20) 입력 화면 공용.
 * 어느 해 생명표가 쓰이는지(또는 표가 없어 직접 입력이 필요한지)는 엔진 단일 소스(life-expectancy).
 */
import {
  LIFE_TABLE_BASIS_NOTICE,
  lifeTableGapReason,
  resolveLifeTable,
} from "@/lib/tax-engine/life-expectancy";

/** 「2024년 생명표(2025.12.3. 공표)」 — 표가 없는 구간은 null */
export function lifeTableLabel(valuationDate?: Date | string): string | null {
  const t = resolveLifeTable(valuationDate);
  if (!t) return null;
  const [y, m, d] = t.publishedOn.split("-").map(Number);
  return `${t.year}년 생명표(${y}.${m}.${d}. 공표)`;
}

export function lifeTableHint(valuationDate?: Date | string): string {
  const gap = lifeTableGapReason(valuationDate);
  if (gap) return `${gap} — 연수를 직접 입력해야 계산합니다.`;
  const label = lifeTableLabel(valuationDate);
  return `비워 두면 ${label}의 성별·연령별 기대여명을 씁니다. ${LIFE_TABLE_BASIS_NOTICE}`;
}
