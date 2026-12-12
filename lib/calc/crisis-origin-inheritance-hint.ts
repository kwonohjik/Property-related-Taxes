/**
 * 상속 「동일세대」 토글(`decedentSameHouseholdBeforeInheritance`)의 위기 취득 특례 안내 한 줄 — 칸을 새로 받지 않고 기존 토글이 같은 질문에 답한다.
 *
 * 위기 취득 특례(소득세법 부칙(2008.12.26.) 제14조①, 2009.3.16.~2012.12.31. 취득)의 취득 경위 배제(소득세 집행기준 104-0-10)는
 * 「같은 세대원으로부터 상속받은 주택」을 뺀다. 단건 상속 칸은 토글(꺼짐 = 별도세대)이라 엔진이 꺼짐을 별도세대로 읽는다 — 그 사실을 토글 옆에서 알린다.
 * 노출 술어는 ⑤ 두 토글(판정 메뉴 `InheritedSameHouseholdField` · 계산기 `InheritedCohabitationCard`)이 공유한다. 취득일(= 상속개시일)이 창 안인 상속 자산일 때만.
 * 상수는 엔진 상수를 import한다(문자열 사본 금지).
 */
import { CRISIS_ACQ_EXCLUSION_WINDOW, CRISIS_ACQ_SOURCES } from "@/lib/tax-engine/legal-codes";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export function crisisOriginInheritanceHint(asset: Pick<AssetForm, "acquisitionCause" | "acquisitionDate">): string | undefined {
  const date = asset.acquisitionDate;
  if (asset.acquisitionCause !== "inheritance" || !date) return undefined;
  if (date < CRISIS_ACQ_EXCLUSION_WINDOW.start || date > CRISIS_ACQ_EXCLUSION_WINDOW.end) return undefined;
  return `상속개시일이 ${CRISIS_ACQ_EXCLUSION_WINDOW.start}~${CRISIS_ACQ_EXCLUSION_WINDOW.end}이면 동일세대 상속은 위기 취득 특례(기본세율)가 배제되어 다주택 중과세율을 적용합니다(${CRISIS_ACQ_SOURCES.EXEC_SAME_HOUSEHOLD}). 이 칸을 끄면 별도세대로 계산합니다.`;
}
