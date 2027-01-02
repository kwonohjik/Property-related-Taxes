/**
 * 2028.1.1. 이후 양도 — 주택의 거주기간 「입력 확인」(PR-12). ⑧(`lib/calc/lthd-residence-scope.ts`)과 ⑫가 같은 술어를 쓴다.
 *
 * 거주 칸의 기본값이 0이라 «미입력»과 «거주한 적 없음»을 가를 수 없다. 2028년부터 주택의 공제율이 거주기간으로 갈리므로
 * (「소득세법」 §95②) 거주 0개월인 주택은 「거주한 적 없음」(`noResidenceDeclared`)을 밝혀야 계산한다. 확인값일 뿐 계산에는 쓰지 않는다.
 * 1세대1주택 여부·주택 수·중과 여부와 무관하다. 부수토지 카드는 짝 주택의 거주를 쓰므로 묻지 않는다.
 */
import { resolveLthdAssetClass } from "./lthd-asset-class";

/** 주택의 거주기간별 공제율이 전면 적용되는 첫 양도일(「소득세법」 부칙 제22151호 §1 1호) */
const FROM = "2028-01-01";

export const RESIDENCE_DECLARATION_MESSAGE =
  "거주기간을 입력하거나 「거주한 적 없음」을 선택하세요 (2028.1.1. 이후 양도하는 주택은 거주기간에 따라 공제율이 달라집니다).";

export interface ResidenceSubjectFacts {
  /** `YYYY-MM-DD` */
  transferDate?: string;
  /** 엔진 자산 종류(겸용은 `mixed-use-house`) */
  propertyType?: string;
  isUnregistered?: boolean;
  /** 승계조합원 입주권 — 장기거주·장기보유 공제 자체가 없다 */
  isSuccessorRight?: boolean;
  selfOwns?: string;
  buildingOwnerSameHousehold?: boolean;
  originalAssetType?: string;
}

const HOUSE_TYPES = ["housing", "mixed-use-house", "redevelopment_apt", "right_to_move_in"] as const;

/** 이 자산에 거주기간 확인이 필요한가 */
export function isResidenceDeclarationSubject(f: ResidenceSubjectFacts): boolean {
  const type = HOUSE_TYPES.find((t) => t === f.propertyType);
  if (!type || !f.transferDate || f.transferDate.slice(0, 10) < FROM || f.isUnregistered === true) return false;
  if (type === "right_to_move_in" && f.isSuccessorRight === true) return false;
  return (
    resolveLthdAssetClass({
      propertyType: type,
      selfOwns: f.selfOwns as "both" | "land_only" | "building_only" | undefined,
      buildingOwnerSameHousehold: f.buildingOwnerSameHousehold,
      redevelopment: f.originalAssetType ? ({ originalAssetType: f.originalAssetType } as never) : undefined,
    }) === "house"
  );
}

/** ⑫ 본문(주 자산·컴패니언)이 거주를 밝혔는가 — 거주가 있거나 「거주한 적 없음」 */
export function isResidenceDeclared(d: {
  residencePeriodMonths?: number;
  residenceIntervals?: unknown;
  mixedUse?: unknown;
  redevelopment?: unknown;
  noResidenceDeclared?: boolean;
}): boolean {
  const mixedYears = (d.mixedUse as { residencePeriodYears?: number } | undefined)?.residencePeriodYears;
  const redev = d.redevelopment as { priorHouseResidenceMonths?: number; newHouseResidenceMonths?: number } | undefined;
  return (
    d.noResidenceDeclared === true ||
    (d.residencePeriodMonths ?? 0) > 0 ||
    (Array.isArray(d.residenceIntervals) && d.residenceIntervals.length > 0) ||
    (mixedYears ?? 0) > 0 ||
    redev?.priorHouseResidenceMonths !== undefined ||
    redev?.newHouseResidenceMonths !== undefined
  );
}
