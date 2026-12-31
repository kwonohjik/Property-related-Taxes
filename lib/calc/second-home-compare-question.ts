/**
 * SR1225-44 (사용자 결정 17) — 세컨드홈 비교 전용 칸(분양권·조합원입주권으로 취득했는지 · 권리 취득일)의 노출 술어(leaf).
 * ⑤ `HousesListSection`(편집 창)과 ④ `buildOtherHousesPayload`가 이 술어 하나를 부른다 — 칸이 닫히면 남은 값은 싣지 않는다(3중 패턴).
 * 두 곳 모두 명부는 양도일 현재 보유 행(`housesOwnedAtTransfer`), 경위 질문 개방은 `rosterOriginQuestionOpen`을 넘긴다.
 *
 * 영 §167의3①12호 다목 2) · 라목 2) 괄호 「해당 주택 취득 전에 조합원입주권 또는 분양권을 보유한 경우에는 … 통해 공급하는 주택」 —
 * 세컨드홈 후보보다 나중에 완공·취득한 주택이라도 그 권리를 후보 취득 전부터 가졌다면 「취득 전에 보유한 주택」이다.
 * §155① 신규 주택 경위 질문(`rosterOriginQuestionOpen`)이 열린 행은 그 답(`acquisitionOrigin` · `rightAcquisitionDate`)을 쓴다. 닫힌 행(양도 주택보다
 * 먼저 취득한 행) 중 세컨드홈 후보보다 나중에 취득한 행에만 이 칸을 연다. §155① 경위 칸의 노출 술어와 값의 뜻은 바꾸지 않고, 값을 나누지 않는다.
 */
import { populationDeclineLocationOf } from "@/lib/tax-engine/data/population-decline-areas";
import { SECOND_HOME_ACQ_FROM_YMD } from "@/lib/tax-engine/multi-house-surcharge-12ho";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";

type CandidateRow = Pick<HouseEntry, "id" | "acquisitionDate" | "regionCode" | "isPopulationDeclineArea" | "populationAreaType">;

/**
 * 이 행에 세컨드홈 비교 전용 칸을 여는가 — §155① 경위 질문이 닫혔고, 이 행보다 먼저(2026.1.1. 이후) 취득한 세컨드홈 후보(인구감소지역·관심지역 소재 —
 * 엔진과 같은 술어 `populationDeclineLocationOf`)가 명부에 있다. `houses`는 엔진 명부와 같은 양도일 현재 보유 행이다.
 */
export function secondHomeCompareQuestionOpen(row: CandidateRow, houses: readonly CandidateRow[], originQuestionOpen: boolean): boolean {
  if (originQuestionOpen || !row.acquisitionDate) return false;
  return houses.some(
    (c) =>
      c.id !== row.id &&
      !!c.acquisitionDate &&
      c.acquisitionDate >= SECOND_HOME_ACQ_FROM_YMD &&
      c.acquisitionDate < row.acquisitionDate &&
      populationDeclineLocationOf(c, c.acquisitionDate).inArea,
  );
}
