/**
 * 공익수용 환산취득가액 — 양도당시 기준시가 차감 특례 (**소득세법 시행령 §164⑨ 1호**)
 *
 * 취득가 불명(환산) 자산이 협의매수·수용된 경우, 환산 분모(양도당시 기준시가)를
 * min[기준시가 ㎡당, 보상 ㎡당가액, 보상산정 기초 기준시가] × 면적 으로 낮춘다(취득가액↑·차익↓).
 *
 * §164⑨ 원문은 "차액을 차감"이나 전개하면 min[]과 동치다:
 *   m = min(보상액, 보상기초),  m < A 이면 A − (A − m) = m,  m ≥ A 이면 차감 없음
 *   ∴ 양도당시 기준시가 = min(A, 보상액, 보상기초)
 *
 * ⚠️ **근거 정정(2026-07-16)**: 종전 주석은 이 특례를 "집행기준 99-164-12"로 인용하고 **토지 전용**
 *    이라 단정했으나, 둘 다 사실이 아니다.
 *    - 집행기준은 국세청 **행정규칙**이고, 법령 근거는 **시행령 §164⑨**이다(MST 286211 원문 확인).
 *    - §164⑨은 법 §99①1호 **"가목부터 라목까지"** — 토지(가)·건물(나)·오피스텔/상업용 건물(다)·
 *      주택(라) **전부**가 대상이다. 하위 행정규칙이 시행령의 범위를 축소할 수 없다.
 *    ⇒ 이 함수는 **자산 종류를 판정한다**(게이트 5조건 중 1) — `expropriation-scope.ts` 단일 소스 위임.
 *      UI·validate도 같은 파일의 진입점을 쓴다(3층 명시, 계획 Q4·Q7).
 *
 * ⚠️ **§164⑨ 2호(공매·강제경매·저당권실행 경매 → min[기준시가, 공매·경락가액]) 미구현** — 계획 P4.
 *
 * 순수 함수 — 게이트 미충족 시 null(현행 총액 유지, 회귀0).
 * 계획: docs/02-design/features/expropriation-valuation-164-9-scope-expansion.plan.md
 */

import type { TransferTaxInput } from "./types/transfer.types";
import type { SplitLandExpropriationValuationDetail } from "./types/transfer-split-gain.types";
import { round2 } from "./area-utils";
import {
  isExprValuationEligiblePropertyType,
  EXPR_VALUATION_MIN_TRANSFER_DATE,
} from "./expropriation-scope";
import { multiplyByArea } from "./area-utils";

/** 산출근거 — Map 금지(JSON 소실), Record로 노출 */
export interface ExpropriationValuationDetail {
  /** 원/㎡ 3후보 */
  perSqmCandidates: { standard: number; compensation: number; basis: number };
  /** 적용값 = min(3) */
  chosenPerSqm: number;
  /** 양도 면적 (㎡) */
  area: number;
  /** 환산 분모(총액) = chosenPerSqm × area (floor) + 건물분(`buildingStandardTotal` — 「건물(토지 제외)」만) */
  denominator: number;
  /**
   * [echo] `perSqmCandidates.standard`의 종류 — 카드 라벨 전용(법 §99①1호 가목 개별공시지가 · 다목 상업용 건물 ㎡당 고시가).
   * 일반건물·「건물(토지 제외)」은 토지분에만 적용하므로 가목이다. `"building"`은 종전 엔진이 저장한 결과에만 있다. 이 필드가 생기기 전에 저장된 결과에는 없다.
   */
  standardKind?: "land" | "building" | "commercial_building";
  /** 「건물(토지 제외)」의 양도 당시 건물분(나목) 기준시가 — 특례로 줄이지 않고 분모에 그대로 더한 금액. 건물분이 없으면 키가 없다(V-16). */
  buildingStandardTotal?: number;
  /**
   * 영 §164⑧(동일조정기간)으로 환산한 양도 당시 기준시가 총액 — 토지·「건물(토지 제외)」에 §164⑧이 함께 걸렸을 때만 있다(V-18).
   * 이때 `perSqmCandidates.standard`는 환산 **전** 공시지가라 최솟값 비교의 대상이 아니다(토지). 분모는 이 총액에서 출발한다.
   */
  sec164_8StandardTotal?: number;
}

export interface ExpropriationValuationParams {
  /**
   * 자산 종류 — §164⑨은 법 §99①1호 **가목~라목**만 대상(§99①2호 권리는 제외).
   * 판정은 `expropriation-scope.ts` 단일 소스 위임.
   *
   * ⚠️ **필수(optional 아님)** — optional로 두면 신규 호출부가 빠뜨려도 tsc가 못 잡고
   *    게이트가 조용히 부적격 처리해 **특례가 소리 없이 죽는다**. 이 특례는 이미
   *    "호출부가 1곳뿐이라 5개 경로가 우회"한 전례가 있다(계획 §3-0) — 같은 실수를 타입으로 막는다.
   */
  propertyType: TransferTaxInput["propertyType"];
  useEstimatedAcquisition?: boolean;
  transferCause?: "general" | "public_expropriation";
  transferDate: Date;
  /** 양도시 기준시가 (원/㎡) */
  standardPricePerSqmAtTransfer?: number;
  /** 양도 면적 (㎡) */
  transferArea?: number;
  /** 보상가액 (원/㎡) */
  compensationPerSqm?: number;
  /** 보상산정 기초 기준시가 (원/㎡) */
  compensationBasisStdPrice?: number;
}

/**
 * 특례 적용 하한 — 양도(수용) 시점 기준.
 *
 * ⚠️ **근거 정정(2026-07-16)**: 종전 주석은 이 날짜를 "집행기준 99-164-12 시행 기준일"이라 했으나
 *    집행기준은 국세청 **행정규칙**이고, 법령 근거는 시행령 §164⑨이다. 종전 근거 표기는 폐기한다.
 *
 * **이 날짜를 유지하는 이유 (보수적 선택)**:
 *   이 모듈이 구현한 **3후보 min[]**은 §164⑨의 **현행 문언**(1호 "보상액과 보상액 산정의 기초가 되는
 *   기준시가 **중 적은 금액**" = 2후보 + 기준시가 자신)에 대응한다. **과거 시점 문언은 확인하지 못했다**
 *   (아래 ⚠️). 확인되지 않은 구법에 현행 3후보 모델을 적용하는 것은 위험하므로, **현행 문언이 확실히
 *   적용되는 구간으로 한정**한다.
 *
 * ⇒ 2009.02.04 이전 양도분은 **미지원**이다 — 이는 "특례가 없다"는 판단이 **아니라** "구법 문언을
 *   확인하지 못해 지원하지 않는다"는 뜻이다(정합이 아니라 **알려진 갭**). 계획 §11-X3(별건).
 *
 * ⚠️ **미검증 (추정 금지 — 확인되면 이 주석을 갱신할 것)**:
 *   1. **이 날짜 자체의 법령 근거** — §164⑨의 신설·개정 시점을 법제처 원문으로 **확인하지 못했다**.
 *      과거 시점 조회(`efYd`)·연혁 MST 조회가 모두 NOT_FOUND다.
 *   2. **부칙 적용례** — "이 영 시행 후 최초로 양도하는 분부터" 등 문언 미확보. 양도일 기준 게이트가
 *      자연스러운 해석이나 **원문 미검증**이다.
 *   3. **과거 시점 문언의 대상·후보 구조** — 미확인.
 *
 * ✅ **원문 확인됨**: 현행 §164⑨(법제처 MST 286211) — 대상은 법 §99①1호 **"가목부터 라목까지"**
 *    (토지·건물·오피스텔/상업용 건물·주택 **전부**), 1호 수용(3후보 min[]), 2호 공매·경락(미구현 — 계획 P4).
 */
const MIN_TRANSFER_DATE = new Date(EXPR_VALUATION_MIN_TRANSFER_DATE);

export function applyExpropriationValuation(
  p: ExpropriationValuationParams,
): { denominator: number; detail: ExpropriationValuationDetail } | null {
  const perSqm = p.standardPricePerSqmAtTransfer ?? 0;
  const comp = p.compensationPerSqm ?? 0;
  const basis = p.compensationBasisStdPrice ?? 0;
  const area = p.transferArea ?? 0;

  // 게이트 (5조건 AND) — 미충족 시 null(현행 총액 유지)
  // ⚠️ 자산종류 축은 UI·validate와 **동일 소스**(expropriation-scope.ts)를 쓴다 — 여기서
  //    목록을 재구현하면 3층 드리프트가 재발한다(계획 Q4·Q7).
  if (
    !isExprValuationEligiblePropertyType(p.propertyType) ||
    // 주택(라목)은 개별주택가격이 **총액**이라 per-sqm 트랙 대상이 아니다 → 총액 트랙
    // (`applyHousingExpropriationValuation`) 전용. land→housing 전환 시 stale per-sqm 값이
    // 주택 총액 트랙을 침묵 shadowing하는 것을 원천 차단(코드리뷰 2026-07-16).
    p.propertyType === "housing" ||
    !p.useEstimatedAcquisition ||
    p.transferCause !== "public_expropriation" ||
    p.transferDate < MIN_TRANSFER_DATE ||
    perSqm <= 0 ||
    comp <= 0 ||
    basis <= 0 ||
    area <= 0
  ) {
    return null;
  }

  const chosenPerSqm = Math.min(perSqm, comp, basis);
  // 면적 반올림 UI 일치(feedback_area_rounding_consistency) 후 곱, floor.
  // ⚠️ `round2()`를 쓴다 — 인라인 `parseFloat(x.toFixed(2))`는 규칙이 금지한 형태이고
  //    (`components/calc/CLAUDE.md 「면적 안분」`) 실제로 **결과가 다르다**: 8.045는 double로
  //    8.04499…라 `toFixed`가 8.04로 내리지만 십진 스케일 반올림은 8.05다(x.xx5 전수
  //    10만 중 43,412건 상이). 이 값은 곧바로 단가와 곱해지므로 분모가 갈린다(RU-2).
  const area2 = round2(area);
  const denominator = multiplyByArea(chosenPerSqm, area2);

  return {
    denominator,
    detail: {
      perSqmCandidates: { standard: perSqm, compensation: comp, basis },
      chosenPerSqm,
      area: area2,
      denominator,
      standardKind:
        p.propertyType === "commercial_building" ? "commercial_building" : "land",
    },
  };
}

// ============================================================
// §164⑨ 2호 — 공매·경락 (총액 2후보). 1호와 배타(N3).
// ============================================================

/**
 * §164⑨ 2호 산출근거 — Record로 노출(Map 금지, JSON 소실).
 *
 * 1호(`ExpropriationValuationDetail`)와 **다른 타입**: 2호는 총액 2후보라 원/㎡·면적 개념이 없다.
 */
export interface AuctionValuationDetail {
  /** 양도당시 기준시가 총액 (법 §99①1호 가~라목 가액) */
  standardTotal: number;
  /** 그 공매 또는 경락가액 (낙찰 총액) */
  auctionPrice: number;
  /** 적용값 = min(기준시가 총액, 공매·경락가액) */
  chosen: number;
  /** 환산 분모(총액) = chosen */
  denominator: number;
}

export interface AuctionValuationParams {
  /** 자산 종류 — §164⑨은 법 §99①1호 가~라목만 대상(§99①2호 권리 제외). 필수(1호와 동일 이유). */
  propertyType: TransferTaxInput["propertyType"];
  useEstimatedAcquisition?: boolean;
  /** §164⑨2호 대상(공매·경락). 1호(transferCause)와 배타. */
  isAuctionTransfer?: boolean;
  transferDate: Date;
  /** 양도당시 기준시가 총액 (원) */
  standardTotalAtTransfer?: number;
  /** 공매·경락가액 (총액, 원) */
  auctionPrice?: number;
}

/**
 * §164⑨ 2호 공매·경락 특례 — 양도당시 기준시가 총액을 min(기준시가, 공매·경락가액)으로 낮춘다.
 *
 * 2호 유도: 후보가 "그 공매 또는 경락가액" **하나**뿐("중 적은 금액" 문언 없음) →
 *   차액 = A − min(A, 공매경락)  ⇒  양도당시 기준시가 = min(A, 공매경락)  (2후보).
 *
 * 순수 함수 — 게이트 미충족 시 null(현행 총액 유지). 게이트는 1호와 동일(적격 자산·환산·2009.02.04)
 * 하되 **`isAuctionTransfer`**로 진입(수용 아님). 1호와 배타는 호출부가 보장(exprVal 우선).
 */
export function applyAuctionValuation(
  p: AuctionValuationParams,
): { denominator: number; detail: AuctionValuationDetail } | null {
  const standardTotal = p.standardTotalAtTransfer ?? 0;
  const auction = p.auctionPrice ?? 0;

  if (
    !isExprValuationEligiblePropertyType(p.propertyType) ||
    !p.useEstimatedAcquisition ||
    !p.isAuctionTransfer ||
    p.transferDate < MIN_TRANSFER_DATE ||
    standardTotal <= 0 ||
    auction <= 0
  ) {
    return null;
  }

  const chosen = Math.min(standardTotal, auction);
  return {
    denominator: chosen,
    detail: { standardTotal, auctionPrice: auction, chosen, denominator: chosen },
  };
}

// ============================================================
// §164⑨ 1호 — 주택(라목) 총액 트랙. 개별주택가격은 총액이라 원/㎡ 분해가 없다.
// ============================================================

/**
 * 주택 §164⑨ 1호 산출근거 (총액 3후보) — Record(Map 금지).
 * per-sqm 1호(`ExpropriationValuationDetail`)와 **다른 타입**: 주택은 원/㎡·면적 개념이 없다.
 */
export interface HousingExpropriationValuationDetail {
  /** 개별주택가격·공동주택가격 총액 (법 §99①1호 라목 가액) */
  standardTotal: number;
  /** 보상액 총액 */
  compensationTotal: number;
  /** 보상액 산정의 기초가 되는 기준시가 총액 */
  compensationBasisTotal: number;
  /** 적용값 = min(3) */
  chosen: number;
  /** 환산 분모(총액) = chosen */
  denominator: number;
}

export interface HousingExpropriationValuationParams {
  /** 자산 종류 — 주택(라목, propertyType==="housing")만 이 총액 트랙 진입. 필수. */
  propertyType: TransferTaxInput["propertyType"];
  useEstimatedAcquisition?: boolean;
  /** 양도원인 — 수용(1호). 2호(공매·경락)와 배타. */
  transferCause?: "general" | "public_expropriation";
  transferDate: Date;
  /** 개별주택가격·공동주택가격 총액 (원) */
  standardTotalAtTransfer?: number;
  /** 보상액 총액 (원) */
  compensationTotal?: number;
  /** 보상액 산정 기초 기준시가 총액 (원) */
  compensationBasisTotal?: number;
}

/**
 * 주택 §164⑨ 1호 특례(총액 3후보) — 양도당시 기준시가 총액을
 * min(개별주택가격, 보상액, 보상기초 기준시가)으로 낮춘다.
 *
 * per-sqm 1호는 주택에서 `perSqm<=0`/`area<=0` 게이트로 자연히 막히므로(주택은 총액) 배타는 자동.
 * 순수 함수 — 게이트 미충족 시 null(현행 총액 유지).
 */
export function applyHousingExpropriationValuation(
  p: HousingExpropriationValuationParams,
): { denominator: number; detail: HousingExpropriationValuationDetail } | null {
  const standardTotal = p.standardTotalAtTransfer ?? 0;
  const comp = p.compensationTotal ?? 0;
  const basis = p.compensationBasisTotal ?? 0;

  if (
    p.propertyType !== "housing" ||
    !p.useEstimatedAcquisition ||
    p.transferCause !== "public_expropriation" ||
    p.transferDate < MIN_TRANSFER_DATE ||
    standardTotal <= 0 ||
    comp <= 0 ||
    basis <= 0
  ) {
    return null;
  }

  const chosen = Math.min(standardTotal, comp, basis);
  return {
    denominator: chosen,
    detail: { standardTotal, compensationTotal: comp, compensationBasisTotal: basis, chosen, denominator: chosen },
  };
}

// ============================================================
// §164⑨ 1호 — 건물 split 토지분 총액 트랙 (계획 P6/D6).
// 토지·건물 취득일 분리 양도의 **토지분 환산 분모만** min[]로 낮춘다.
// ============================================================

export interface SplitLandExpropriationValuationParams {
  /** 자산 종류 — 건물(나목) split만 대상. 주택 split은 Q6 미지원(총액 미분해). */
  propertyType: TransferTaxInput["propertyType"];
  useEstimatedAcquisition?: boolean;
  /** 양도원인 — 수용(1호). */
  transferCause?: "general" | "public_expropriation";
  transferDate: Date;
  /** 양도시 토지 기준시가 총액 (split의 landStdAtTransfer — 환산 분모) */
  landStdTotalAtTransfer?: number;
  /** 토지분 보상액 총액 (원) */
  compensationTotal?: number;
  /** 토지분 보상액 산정 기초 기준시가 총액 (원) */
  compensationBasisTotal?: number;
}

/**
 * 건물 split 토지분 §164⑨1호 특례(총액 3후보) — 토지 환산 분모를
 * min(양도시 토지 기준시가 총액, 토지분 보상액, 토지분 보상기초 기준시가)으로 낮춘다.
 *
 * **건물분은 호출하지 않는다**(시행규칙 §80⑧ — 건물엔 "보상기초 기준시가" 개념 부재, 계획 D16-GB).
 * 게이트는 건물 자산·환산·수용·2009.02.04·3후보>0. 미충족 시 null(현행 분모 유지, 회귀 0).
 */
export function applySplitLandExpropriationValuation(
  p: SplitLandExpropriationValuationParams,
): { denominator: number; detail: SplitLandExpropriationValuationDetail } | null {
  const landStdTotal = p.landStdTotalAtTransfer ?? 0;
  const comp = p.compensationTotal ?? 0;
  const basis = p.compensationBasisTotal ?? 0;

  if (
    // 건물(나목) split 전용 — 주택(라목) regular split은 Q6 미지원(validate 차단),
    // PHD(§164⑦ 3시점 환산)는 별도 트랙(D15). 토지 단독은 split 자체가 없다.
    p.propertyType !== "building" ||
    !p.useEstimatedAcquisition ||
    p.transferCause !== "public_expropriation" ||
    p.transferDate < MIN_TRANSFER_DATE ||
    landStdTotal <= 0 ||
    comp <= 0 ||
    basis <= 0
  ) {
    return null;
  }

  const chosen = Math.min(landStdTotal, comp, basis);
  return {
    denominator: chosen,
    detail: { landStdTotal, compensationTotal: comp, compensationBasisTotal: basis, chosen, denominator: chosen },
  };
}

// ============================================================
// §164⑨ 1호 — 총액 3후보 범용 진입점 (겸용주택 주택분·상가분 — 계획 P7/D8).
// propertyType 게이트 없음 — 호출부(mixed-use 엔진 내부)가 적격 컨텍스트를 이미 보장한다.
// ============================================================

/** 총액 3후보 산출근거 — Record(Map 금지). 겸용 주택분(라목 개별주택가격)·상가분(가목 토지)에 공용. */
export interface ExprTotalValuationDetail {
  /** 양도당시 기준시가 총액 (주택분=개별주택가격 / 상가분=토지 기준시가) */
  standardTotal: number;
  /** 보상액 총액 */
  compensationTotal: number;
  /** 보상액 산정 기초 기준시가 총액 */
  compensationBasisTotal: number;
  /** 적용값 = min(3) */
  chosen: number;
  /** 환산 분모(총액) = chosen */
  denominator: number;
}

/**
 * §164⑨1호 총액 트랙 범용 — 양도당시 기준시가 총액을 min(기준시가, 보상액, 보상기초)로 낮춘다.
 *
 * 겸용주택의 주택분(라목 개별주택가격 총액)·상가분(가목 토지 기준시가)에 각각 적용한다. 자산종류
 * 게이트가 없으므로 **호출부가 적격성(수용·환산·부분 귀속)을 보장**해야 한다 — 겸용 엔진 내부 전용.
 * 게이트 = 수용 + 2009.02.04 + 3후보>0. 미충족 시 null(현행 분모 유지).
 */
export function applyExprTotalDenominator(p: {
  standardTotal: number;
  compensationTotal?: number;
  compensationBasisTotal?: number;
  isExpropriation: boolean;
  transferDate: Date;
}): { denominator: number; detail: ExprTotalValuationDetail } | null {
  const std = p.standardTotal;
  const comp = p.compensationTotal ?? 0;
  const basis = p.compensationBasisTotal ?? 0;

  if (!p.isExpropriation || p.transferDate < MIN_TRANSFER_DATE || std <= 0 || comp <= 0 || basis <= 0) {
    return null;
  }

  const chosen = Math.min(std, comp, basis);
  return {
    denominator: chosen,
    detail: { standardTotal: std, compensationTotal: comp, compensationBasisTotal: basis, chosen, denominator: chosen },
  };
}

// ============================================================
// 통합 진입점 — 환산 분모(양도시 기준시가) 확정 (1호·2호 배타)
// ============================================================

/**
 * 「건물(토지 제외)」 1호 — 토지분만 낮추고 **건물분을 분모에 되돌린다** (V-16 · 사용자 결정 2026-12-25 Q-1 a).
 *
 * 이 자산의 양도 당시 기준시가는 토지분(가목) + 건물분(나목)이고 ㎡당 3후보는 모두 토지 값이다(시행규칙 §80⑧ 「해당 토지의 개별공시지가」).
 * 영 §164⑨은 「그 차액을 … 차감하여」이므로 줄어드는 것은 토지분 차액뿐이다 — 분모 = 합계 − 토지분 차액 = ㎡당 최솟값 × 면적 + 건물분.
 * 분리 계산(`applySplitLandExpropriationValuation`)·일반건물과 같은 규칙이다. 합계에 건물분이 없으면(직접 API) 그대로 둔다.
 * 계획서: docs/00-pm/building-164-9-no1-denominator.plan.md §4.1
 */
function withBuildingPart(
  input: TransferTaxInput,
  exprVal: ReturnType<typeof applyExpropriationValuation>,
): ReturnType<typeof applyExpropriationValuation> {
  if (!exprVal || input.propertyType !== "building") return exprVal;
  const { detail } = exprVal;
  const buildingStandardTotal = (input.standardPriceAtTransfer ?? 0) - multiplyByArea(detail.perSqmCandidates.standard, detail.area);
  if (buildingStandardTotal <= 0) return exprVal;
  const denominator = exprVal.denominator + buildingStandardTotal;
  return { denominator, detail: { ...detail, denominator, buildingStandardTotal } };
}

/**
 * 토지·「건물(토지 제외)」 1호 × 영 §164⑧ — 분모를 §164⑧로 정한 양도 당시 기준시가에서 출발시킨다 (V-18 · 사용자 결정 2026-12-25 Q-4 b).
 *
 * §164⑧은 그 환산액을 「양도당시의 기준시가로 한다」이고 §164⑨은 거기서 「차액을 … 차감」할 뿐이라, 줄일 차액이 없으면 §164⑧ 값이 남아야 한다.
 * ㎡당 트랙은 환산 전 공시지가 × 면적으로 분모를 새로 만들어 §164⑧을 지웠다(시료 결정세액 20,003,639 → 0).
 * 토지는 주택 총액 트랙·2호와 같은 규칙 min(§164⑧ 총액, 보상액, 보상기초)이다. 건물은 `withBuildingPart`가 총액에서 토지분 차액을 빼 이미 맞고 echo만 싣는다.
 * §164⑧이 값을 바꾼 표지(`stdPriceAtTransferBySec164_8`)로만 켠다 — 입력 총액이 ㎡당 × 면적과 다른 다른 사유에는 반응하지 않는다.
 * 계획서: docs/00-pm/estimated-acq-formula-164-9-denominator.plan.md §7
 */
function withSec164_8Base(
  input: TransferTaxInput,
  exprVal: ReturnType<typeof applyExpropriationValuation>,
): ReturnType<typeof applyExpropriationValuation> {
  const total = input.standardPriceAtTransfer ?? 0;
  if (!exprVal || !input.stdPriceAtTransferBySec164_8 || total <= 0) return exprVal;
  const { detail } = exprVal;
  if (input.propertyType === "building") return { ...exprVal, detail: { ...detail, sec164_8StandardTotal: total } };
  if (input.propertyType !== "land") return exprVal;
  const { compensation, basis } = detail.perSqmCandidates;
  const candidatePerSqm = Math.min(compensation, basis);
  const candidateTotal = multiplyByArea(candidatePerSqm, detail.area);
  const lowered = candidateTotal < total;
  const denominator = lowered ? candidateTotal : total;
  return {
    denominator,
    detail: { ...detail, chosenPerSqm: lowered ? candidatePerSqm : detail.perSqmCandidates.standard, denominator, sec164_8StandardTotal: total },
  };
}

/**
 * 표시용 echo — 환산에 **실제로 쓴** 양도 당시 기준시가. §164⑨ 상세가 있으면 그 분모, 없으면 입력값이다 (V-17 · Q-1 a).
 * 정상·양도차손·전액 비과세 결과 빌더 공용. 계산이 남긴 상세를 읽고 leaf를 다시 부르지 않는다(결과 단계의 입력이 계산 때와 달라도 어긋나지 않게).
 */
export function appliedConversionStdPrice(
  standardPriceAtTransfer: number | undefined,
  details: {
    expropriationValuationDetail?: ExpropriationValuationDetail;
    housingExpropriationValuationDetail?: HousingExpropriationValuationDetail;
    auctionValuationDetail?: AuctionValuationDetail;
  },
): number | undefined {
  return (
    details.expropriationValuationDetail?.denominator ??
    details.housingExpropriationValuationDetail?.denominator ??
    details.auctionValuationDetail?.denominator ??
    standardPriceAtTransfer
  );
}

/**
 * 환산취득가 분모(양도당시 기준시가)를 §164⑨ 특례로 확정한다 — 단건 경로 공용.
 *
 * **1호(수용) 우선, 없으면 2호(공매·경락), 없으면 현행 총액**(N3 배타를 여기서 보장).
 * 미충족 시 `input.standardPriceAtTransfer`(현행) 반환 → 회귀 0.
 */
export function resolveConversionDenominatorAtTransfer(input: TransferTaxInput): {
  denominator: number;
  expropriationValuationDetail?: ExpropriationValuationDetail;
  housingExpropriationValuationDetail?: HousingExpropriationValuationDetail;
  auctionValuationDetail?: AuctionValuationDetail;
} {
  // 1호 per-sqm (토지·건물) — 주택은 perSqm/area 게이트로 자연 배제
  const exprVal = withSec164_8Base(input, withBuildingPart(input, applyExpropriationValuation({
    propertyType: input.propertyType,
    useEstimatedAcquisition: input.useEstimatedAcquisition,
    transferCause: input.transferCause,
    transferDate: input.transferDate,
    standardPricePerSqmAtTransfer: input.standardPricePerSqmAtTransfer,
    transferArea: input.transferArea,
    compensationPerSqm: input.compensationPerSqm,
    compensationBasisStdPrice: input.compensationBasisStdPrice,
  })));
  // 1호 주택 총액(라목) — per-sqm 1호가 발동하지 않은 경우에만(자산종류 배타)
  const housingExpr = exprVal
    ? null
    : applyHousingExpropriationValuation({
        propertyType: input.propertyType,
        useEstimatedAcquisition: input.useEstimatedAcquisition,
        transferCause: input.transferCause,
        transferDate: input.transferDate,
        standardTotalAtTransfer: input.standardPriceAtTransfer,
        compensationTotal: input.housingCompensationTotal,
        compensationBasisTotal: input.housingCompensationBasisTotal,
      });
  // 2호 공매·경락 — 1호(per-sqm·주택 총액)가 모두 미발동한 경우에만(N3 배타)
  const auctionVal = exprVal || housingExpr
    ? null
    : applyAuctionValuation({
        propertyType: input.propertyType,
        useEstimatedAcquisition: input.useEstimatedAcquisition,
        isAuctionTransfer: input.isAuctionTransfer,
        transferDate: input.transferDate,
        standardTotalAtTransfer: input.standardPriceAtTransfer,
        auctionPrice: input.auctionPrice,
      });
  return {
    denominator:
      exprVal?.denominator ??
      housingExpr?.denominator ??
      auctionVal?.denominator ??
      (input.standardPriceAtTransfer ?? 0),
    expropriationValuationDetail: exprVal?.detail,
    housingExpropriationValuationDetail: housingExpr?.detail,
    auctionValuationDetail: auctionVal?.detail,
  };
}
