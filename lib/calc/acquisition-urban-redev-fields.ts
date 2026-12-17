/**
 * 주거환경개선·재개발 감면(지특법 §74④⑤) — 조건부 입력 칸이 보이는가 (⑤ 카드 · ④ 변환 · ⑧ validate의 단일 술어)
 * (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §4·§7 · 종전 경로 D-13~D-20)
 *
 * 카드 노출은 `shared.ts` `isUrbanRedevReductionVisible`(엔진 `URBAN_REDEV_CAUSES`), 시점·경로 판정은 엔진
 * `resolveUrbanRedevRegime`을 그대로 쓴다 — 여기서 구간을 재정의하지 않는다. 취득일은 화면 입력으로 정한 §20 취득일(비면 엔진처럼 오늘).
 * 엔진이 「…입력 필요」로 불성립 처리하는 칸은 모두 이 플래그가 켜진 칸이다 — ⑧이 같은 플래그로 막는다.
 * 경로(route)는 필요한 인가일이 입력돼야 정해진다 — 경로 미정이면 경로 하위 칸은 모두 숨는다(엔진도 인가일 미입력이면 거기서 멈춘다).
 */
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { isUrbanRedevReductionVisible } from "@/components/calc/acquisition/shared";
import { isReplacementReductionVisible } from "@/components/calc/acquisition/shared";
import { parseAmount } from "@/lib/calc/number-parse";
import type { FormState } from "@/components/calc/acquisition/shared";
import { resolveUrbanRedevRegime } from "@/lib/tax-engine/acquisition-urban-redev-era";
import type { UrbanRedevRegime } from "@/lib/tax-engine/acquisition-urban-redev-era";
import { ACQUISITION_RENTAL_CONST as RC } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION_URBAN_REDEV_CONST as C } from "@/lib/tax-engine/legal-codes";
import { format } from "@/lib/tax-engine/utc-date";
import { localTodayAsUtc } from "@/lib/tax-engine/utc-date";

export interface UrbanRedevFieldFlags {
  visible: boolean;
  regime: UrbanRedevRegime;
  /** 판정에 쓴 취득일 */
  acquisitionDate: string;
  isHI: boolean;
  isRedev: boolean;
  owner: boolean;
  housing: boolean;
  /** 전용면적(㎡) — 주택 · 미입력·0이면 undefined (④ 본 body와 같은 규약) */
  area: number | undefined;
  /** 사업시행계획 인가일 칸 */
  planDate: boolean;
  /** 관리처분계획 인가일 칸 */
  mgmtDate: boolean;
  /** 경로 판정에 필요한 인가일이 모두 입력돼 경로 하위 칸을 물을 수 있다 */
  routeKnown: boolean;
  ownerStatus: boolean;
  /** ④3호(및 종전 §74③5호) 개량 방법 */
  improveMethod: boolean;
  /** 개량 방법이 「사업 시행」 — 전용면적 필요 */
  areaForMethod4: boolean;
  /** ⑤3호 취득일 현재 세대 주택 + 전용면적 */
  household: boolean;
  /** 종전 §74③ 대상 유형 */
  oldScopeType: boolean;
  /** 재개발 소유자 종전 ① — 승계취득 여부 */
  successor: boolean;
  /** 종전 §74③4호 — 청산금 상당 부동산까지 전부 면제(청산금·승계 입력 불필요) */
  shortcut4: boolean;
  liquidation: boolean;
  successorPriorBase: boolean;
  /** 종전 ⑤3호 과세분 경감 — 세대 주택·전용면적 */
  reliefHousehold: boolean;
  /** §177의2 1년 이내 합산 산출세액 */
  minTaxPrior: boolean;
  /** 읽기 전용 전용면적 칩 */
  showArea: boolean;
  /** §73 대체취득과 함께 켠 §180 종전 단서 적용 취득 — 비교 방식 해석례 없음(엔진 불성립 · ⑧ 차단) */
  replacementConflict: boolean;
}

export const urbanRedevToday = () => format(localTodayAsUtc(), "yyyy-MM-dd");

/** `acquisitionDate`를 넘기면 그 날짜로 판정한다 — ④가 body 조립 도중 부를 때(폼 body를 다시 만들면 순환) */
export function urbanRedevFieldFlags(form: FormState, acquisitionDate?: string): UrbanRedevFieldFlags {
  const date = acquisitionDate ?? formAcquisitionDateAnyProperty(form) ?? urbanRedevToday();
  const project = form.urbanRedevProject || undefined;
  const clause = form.urbanRedevClause || undefined;
  const regime = resolveUrbanRedevRegime({
    acquisitionDate: date, project, clause,
    planApprovalDate: form.urbanRedevPlanApprovalDate || undefined,
    mgmtPlanDate: form.urbanRedevMgmtPlanDate || undefined,
  });
  const visible = isUrbanRedevReductionVisible(form);
  const inRange = visible && !regime.outOfRange;
  const picked = inRange && !!project && !!clause;
  const isHI = project === "housing_improvement";
  const isRedev = project === "redevelopment";
  const owner = clause === "owner";
  const housing = form.propertyType === "housing";
  const parsed = parseFloat(form.areaSqm);
  const area = housing && Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;

  const planDate = picked && regime.needsPlanDate;
  const mgmtDate = picked && regime.needsMgmtDate;
  const routeKnown = picked && regime.route !== undefined;
  const route = routeKnown ? regime.route : undefined;
  const legacy = route === "legacy_a" || route === "legacy_bc";
  const reservedRedev = isRedev && clause === "developer_reserved";

  const ownerStatus = routeKnown && owner;
  // 주거환경개선 소유자 호(④3호 · 종전 §74③5호)와 현행 ⑤3호는 주택 취득만 대상 — 주택이 아니면 엔진이 불성립 사유로 알린다
  const improveMethod = routeKnown && owner && isHI && housing;
  const areaForMethod4 = improveMethod && form.urbanRedevImproveMethod === "method_4";
  // 현행 ⑤3호
  const household = routeKnown && owner && isRedev && route === "current" && housing;
  // 종전 §74③ 대상 유형 — 시행자(체비지·보류지 제외) · legacy_a 소유자
  const oldScopeType = routeKnown && legacy && (owner ? route === "legacy_a" : !reservedRedev);
  const successor = routeKnown && legacy && owner && isRedev;
  const isSuccessor = form.urbanRedevIsSuccessor === "yes";
  const shortcut4 = successor && route === "legacy_a" && form.urbanRedevOldScopeType === "yes" && form.urbanRedevIsSuccessor === "no"
    && housing && area !== undefined && area <= C.AREA_85;
  const composite = successor && !shortcut4;
  const liquidation = composite;
  const successorPriorBase = composite && isSuccessor;
  // 종전 ⑤3호 경감은 과세분이 있을 때만 — 청산금이 0이고 승계도 아니면 과세분이 없다
  const liquidationPositive = form.urbanRedevLiquidationAmount.trim() !== "" && parseAmount(form.urbanRedevLiquidationAmount) > 0;
  const reliefHousehold = composite && route === "legacy_bc" && housing && (isSuccessor || liquidationPositive);

  // §177의2 — 면제 경로(④3호 현행·종전 ①·③ 면제 경로)에 2022.1.1. 이후 취득이면 합산분 입력
  const exemptPath = routeKnown && (
    (owner && isHI && housing) || (owner && isRedev && legacy) || (legacy && reservedRedev)
  );
  const minTaxPrior = exemptPath && date.slice(0, 10) >= RC.MIN_TAX_AGGREGATION_FROM;

  return {
    visible, regime, acquisitionDate: date, isHI, isRedev, owner, housing, area,
    planDate, mgmtDate, routeKnown, ownerStatus, improveMethod, areaForMethod4, household, oldScopeType,
    successor, shortcut4, liquidation, successorPriorBase, reliefHousehold, minTaxPrior,
    showArea: areaForMethod4 || household || reliefHousehold || shortcut4,
    replacementConflict: picked && regime.stackWithOthers && form.isReplacementReduction && isReplacementReductionVisible(form),
  };
}
