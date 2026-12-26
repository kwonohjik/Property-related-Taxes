/**
 * 조특법 §71의2① 인구감소지역주택 질문의 **노출 범위** (결정 #42) — ⑤ 위젯이 쓴다. 엔진 평가기(`population-decline-71-2.ts`)와 같은 상수·판정을 읽는다.
 *
 * 후보 행 = 취득일이 2024.1.4.~2029.12.31.이고 소재지가 인구감소지역(자동 판정 또는 ④ 지정)인 행. 2027.1.1. 이후 취득분은 수도권 밖 그 밖의 지역(①3호)도 후보다 — 시행령 미공포라
 * 법률에 적힌 사실만 묻는다(`popDeclineRowDecreePending`). 인구감소관심지역은 법률 부칙(제21223호 제14조)상
 * 2025.11.28. 이후 취득분만이다. 후보가 아니면 묻지 않는다 — 이 칸은 적용 여부를 고르는 토글이 아니라 **명부에 없는 과거 사실**을 받는 칸이다.
 */
import { classifyPopulationDeclineArea } from "@/lib/tax-engine/data/population-decline-areas";
import { isOneHouseExemptionAsset } from "@/lib/calc/housing-like-asset";
import {
  POP_DECLINE_INTEREST_ACQ_FROM,
  POP_DECLINE_WINDOW_END,
  POP_DECLINE_WINDOW_START,
  popDeclineOtherRegion,
} from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import type { HouseEntry } from "@/lib/stores/calc-wizard-asset-nbl";

type Row = Pick<HouseEntry, "acquisitionDate" | "regionCode" | "isPopulationDeclineArea" | "populationAreaType">;

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * 계산기에서 질문을 여는 양도 자산 — §89①3호 주택 양도(`isOneHouseExemptionAsset`)와 §89①4호 조합원입주권 양도.
 * 법률 ①이 「「소득세법」 제89조제1항제3호 또는 제4호를 적용한다」고 4호를 직접 적는다(결정 #42 — 입주권 양도에도 적용).
 * 판정 메뉴는 양도 자산과 무관하게 연다(호출부 `judgmentMenu`).
 */
export function popDeclineQuestionAsset(assetKind: string | undefined): boolean {
  return isOneHouseExemptionAsset(assetKind) || assetKind === "right_to_move_in";
}

/** 이 행이 §71의2① 후보인가 — 취득일 창 + 인구감소(관심)지역. 중과 ④와 같은 인자(`isPopulationDeclineArea ?? 자동판정`)로 읽는다. */
export function popDeclineRowCandidate(row: Row): boolean {
  const acq = row.acquisitionDate;
  if (!acq || acq < iso(POP_DECLINE_WINDOW_START) || acq > iso(POP_DECLINE_WINDOW_END)) return false;
  const auto = row.regionCode ? classifyPopulationDeclineArea(row.regionCode, acq).kind : null;
  const isPop = row.isPopulationDeclineArea ?? auto !== null;
  if (!isPop) return popDeclineOtherRegion(row.regionCode, new Date(acq));
  const kind = auto ?? row.populationAreaType; // SR1225-105 — 엔진(`population-decline-71-2.ts`)과 같은 우선순위
  if (kind === "interest" && acq < iso(POP_DECLINE_INTEREST_ACQ_FROM)) return false;
  return true;
}

/** ①3호 행인가 — 시행령(소재지·가액)이 없어 적용 여부를 판정할 수 없는 후보. 가액·증여 질문을 열지 않는다. */
export function popDeclineRowDecreePending(row: Row): boolean {
  if (!popDeclineRowCandidate(row)) return false;
  const isPop = row.isPopulationDeclineArea ?? classifyPopulationDeclineArea(row.regionCode ?? "", row.acquisitionDate).kind !== null;
  return !isPop;
}

/** 양도(종전) 주택이 이 행보다 늦게 취득된 것으로 기록된 경우에만 「종전 주택을 권리로 받았는가」를 묻는다 — 그때만 선후가 권리 보유일에 달렸다. */
export function popDeclinePriorRightQuestionVisible(row: Pick<HouseEntry, "acquisitionDate">, sellingAcquisitionDate: string | undefined): boolean {
  if (!row.acquisitionDate || !sellingAcquisitionDate) return false;
  return sellingAcquisitionDate >= row.acquisitionDate;
}
