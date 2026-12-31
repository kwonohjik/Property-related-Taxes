/**
 * 상업용건물·오피스텔 환산취득가 계산 타입
 *
 * 800줄 정책 준수를 위해 transfer.types.ts에서 분리.
 * transfer.types.ts에서 재수출되어 외부 소비자 경로는 변경 없음.
 *
 * 법령 근거: 소득세법 §97②2호·§99①1호 가목·나목; 시행령 §163⑥·§164④⑤⑥·§176조의2②2호
 */

/**
 * 상업용건물·오피스텔 환산취득가 계산 입력
 *
 * 소득세법 시행령 §164⑥ (호별고시 전 취득) + §176조의2②2호 (환산취득가 산식)
 */
export interface CommercialBuildingValuationInput {
  /**
   * 호별고시 전 취득 여부.
   * true  = 취득일 < 2005-01-01 → 소령 §164⑥ 최초고시 역환산 경로 (C-01)
   * false = 취득일 ≥ 2005-01-01 → 단순 호별고시가 비율 경로 (C-02)
   */
  isPreDisclosure: boolean;

  // ── 면적 (공통) ──
  /** 전용면적 (㎡) */
  exclusiveArea: number;
  /** 공유면적 (㎡) — 연면적 = exclusiveArea + commonArea */
  commonArea: number;
  /** 대지면적 (㎡) — 기준시가합 산출에 사용 */
  landArea: number;

  // ── 호별 ㎡당 고시가 ──
  /** 양도시 ㎡당 호별고시가 (원/㎡) */
  unitPriceAtTransfer: number;
  /**
   * 최초고시(2005) ㎡당 호별고시가 (원/㎡).
   * isPreDisclosure === true 일 때 필수.
   */
  unitPriceAtFirstDisclosure?: number;
  /**
   * 취득시 ㎡당 호별고시가 (원/㎡).
   * isPreDisclosure === false (C-02) 일 때 필수.
   */
  unitPriceAtAcquisition?: number;

  // ── 건물 기준시가 총액 = 법 §99①1호 나목의 가액 — C-01 전용 ──
  // 사용자(외부)에서 ㎡당 단가 × 연면적(전유+공용 보정계수 반영)을 미리 곱해 입력하는 총액 (원).
  // 3시점 환산 입력 일관성: 호별고시는 ㎡당 단가, 토지는 개별공시지가×면적, 건물은 총액.
  /**
   * 취득시 건물 기준시가 (원, 총액).
   * isPreDisclosure === true 일 때 필수.
   */
  buildingStdPriceAtAcquisition?: number;
  /**
   * 최초고시시(2005) 건물 기준시가 (원, 총액).
   * isPreDisclosure === true 일 때 필수.
   */
  buildingStdPriceAtFirstDisclosure?: number;
  /**
   * 양도시 건물 기준시가 (원, 총액).
   * isPreDisclosure === true 일 때 사용. (C-02에서는 호별고시가만 사용)
   */
  buildingStdPriceAtTransfer?: number;

  // ── 개별공시지가 = 법 §99①1호 가목의 가액(× 대지면적) ──
  /** 취득시 개별공시지가 (원/㎡). C-01/C-02 모두 필수. */
  landPriceAtAcquisition?: number;
  /** 최초고시시(2005) 개별공시지가 (원/㎡). isPreDisclosure === true 일 때 필수. */
  landPriceAtFirstDisclosure?: number;
  /** 양도시 개별공시지가 (원/㎡). C-01 시 필요. */
  landPriceAtTransfer?: number;

  /**
   * 취득연도 — **§164⑥ 단서 해당 여부 판정 전용**(계산에 쓰지 않는다).
   *
   * API를 새로 태우지 않는다 — `runCommercialBuildingStep`이 이미 있는
   * `TransferTaxInput.acquisitionDate`에서 파생해 주입한다(14 동기화 지점 ⑫⑬⑭ 불필요).
   * 미지정 시 판정을 생략한다(`sec164_5ProvisoApplicable` undefined).
   */
  acquisitionYear?: number;

  // ── §164⑥ 산식 괄호 단서(§164⑧ 준용) 전용 ──
  // 취득당시 합계액 == 최초고시당시 합계액일 때만 사용된다.
  /** B — 전기의 토지 및 건물의 기준시가 합계액 (원). 미지정 시 준용 산정 불가(탐지만). */
  prevStdPriceSum?: number;
  /** D — 토지 및 건물 기준시가 조정월수. 미지정 시 12(시행규칙 §80②1호 통상값). */
  stdPriceAdjustMonths?: number;
  /** C — 취득일부터 최초고시일까지 보유기간 월수. 호출부가 취득일·최초고시일에서 파생해 주입. */
  holdingMonthsToFirstDisclosure?: number;
  /**
   * 이 자산의 기준시가 최초 고시일 — 영 §164⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한」(리뷰 2026-11 G-12 (b)).
   * `isPreDisclosure === true`일 때 §164⑧ 준용 보유월수 C의 끝(`runCommercialBuildingStep`이 C를 파생해 주입)이다.
   * 입력 타입은 **Date**다 — route(⑭)가 `toDate`로 변환한다(문자열이 닿으면 던진다). 없으면 종전 의미 2005-01-01.
   */
  firstDisclosureDate?: Date;
  /**
   * 공유지분율 (0 < r ≤ 1, 미전달 시 1). **개산공제(소득령 §163⑥) base 축소 전용**.
   *
   * 기준시가·면적은 물건 전체(100%) 값을 유지한다 — 환산 산식에서 분자·분모로 함께 나타나 상쇄되고,
   * §166⑥ 안분 비율도 100% 스케일을 전제하기 때문이다. 호출부가 `TransferTaxInput.ownershipRatio`를
   * 그대로 내려준다(서브엔진 재판정 금지).
   *
   * 설계: docs/02-design/features/transfer-fractional-lump-sum-deduction.engine.design.md §2.1
   */
  ownershipRatio?: number;
  /**
   * 미등기양도자산(「소득세법」 §104③) 여부 — **개산공제율 선택 전용**.
   *
   * 「소득세법 시행령」 §163⑥1호 단서에 따라 미등기 자산의 개산공제율은 3%가 아니라
   * **3/1000(0.3%)** 이다. 율 산출은 `estimatedDeductionRate()` 단일 경유(서브엔진 재판정 금지).
   *
   * 호출부가 `TransferTaxInput.isUnregistered`를 그대로 내려준다 — `ownershipRatio`와 같은
   * 파생 주입 패턴이라 API에 새 필드가 생기지 않는다(⑫⑬⑭ 동기화 불필요).
   */
  isUnregistered?: boolean;
}

/**
 * 상업용건물·오피스텔 환산취득가 계산 상세 결과.
 * 결과 카드 산식 표시·신고서 양식 토지/건물 분리 표 재현에 사용.
 */
export interface CommercialBuildingValuationResult {
  // ── 산출 중간값 ──
  /** 연면적 = 전용 + 공유 (㎡) */
  floorAreaTotal: number;
  /** 양도시 호별총액 = 양도시 ㎡당 호별고시가 × 연면적 */
  unitPriceTotalAtTransfer: number;
  /**
   * 최초고시 호별총액 = 최초고시 ㎡당 호별고시가 × 연면적.
   * isPreDisclosure === true 일 때만 존재.
   */
  unitPriceTotalAtFirst?: number;

  // ── 3시점 기준시가합 (가목의 가액 + 나목의 가액 — §164⑥ 산식) ──
  /** 취득시 기준시가합 = 개공지 × 대지면적 + 건물 기준시가(총액) */
  combinedStdAtAcq?: number;
  /** 최초고시시 기준시가합 */
  combinedStdAtFirst?: number;
  /** 양도시 기준시가합 */
  combinedStdAtTransfer?: number;

  /** 취득시 토지 기준시가합 = 개공지 × 대지면적 */
  landStdAtAcq?: number;
  /** 취득시 건물 기준시가합 = 건물 기준시가 입력값(총액) */
  buildingStdAtAcq?: number;
  /** 최초고시시 토지 기준시가합 */
  landStdAtFirst?: number;
  /** 최초고시시 건물 기준시가합 */
  buildingStdAtFirst?: number;
  /** 양도시 토지 기준시가합 */
  landStdAtTransfer?: number;
  /** 양도시 건물 기준시가합 */
  buildingStdAtTransfer?: number;

  /**
   * 취득시 환산기준시가 (소령 §164⑥).
   * = INT( 최초고시 호별총액 × 취득시 기준시가합 / 최초고시시 기준시가합 )
   * isPreDisclosure === true 일 때만 존재.
   * 이 값이 §163⑥의 '취득당시의 기준시가' — 개산공제 기준으로 사용.
   */
  estimatedBasisAtAcq?: number;
  /**
   * [echo·표시 전용] 취득시 호별총액 = 취득시 ㎡당 호별고시가 × 연면적 — 호별고시 **후** 취득(C-02)에서만 존재.
   * 환산 산식 「양도가액 × 취득시 ÷ 양도시 기준시가」의 분자다. `lumpDeductionBase`는 지분율이 곱해져 있어 분자로 쓸 수 없다.
   */
  unitPriceTotalAtAcq?: number;
  /**
   * 개산공제 base로 **실제 사용된 값** = `floor(취득시 기준시가 × 지분율)`.
   * 표시 산식 「… × 3%」가 표시된 개산공제를 그대로 만들어내게 하는 echo다 — 100% 기준시가를
   * 노출하면 지분 자산에서 산식이 자기 값을 못 만든다(`feedback_engine_result_display_drift`).
   * 단독소유면 기준시가와 같다.
   */
  lumpDeductionBase?: number;
  /** §163⑥ 개산공제율 echo(미등기 0.003) — 산식 표시용. 옛 저장 결과에는 없다. */
  lumpDeductionRate?: number;

  // ── 환산취득가 (소령 §176조의2②2호) ──
  /** 환산취득가 합계 = INT( 양도가액 × 취득당시기준시가 / 양도시호별총액 ) */
  estimatedAcquisitionTotal: number;
  /** 환산취득가 토지분 = INT( 합계 × 취득시토지기준시가 / 취득시기준시가합 ) */
  estimatedAcquisitionLand: number;
  /** 환산취득가 건물분 = 합계 − 토지분 */
  estimatedAcquisitionBuilding: number;

  // ── 개산공제 (§97②2호 + §163⑥) ──
  /**
   * 개산공제 합계 = 취득당시의 기준시가 × 3%.
   * C-01: INT( 취득시 환산기준시가(P_A) × 3% ).
   * C-02: INT( 취득시 호별총액 × 3% ).
   */
  estimatedDeductionTotal: number;
  /** 개산공제 토지분 (내부 표시용: 토지기준시가 비율로 안분) */
  estimatedDeductionLand: number;
  /** 개산공제 건물분 (내부 표시용: 건물기준시가 비율로 안분) */
  estimatedDeductionBuilding: number;

  /**
   * §164⑥ 단서 해당 — 취득당시 건물 기준시가(법 §99①1호나목)가 고시 전이라 존재하지 않아
   * **§164⑤을 준용해 산정해야 하는 경우**임을 뜻한다.
   *
   * ⚠️ 입력값이 실제로 §164⑤로 산정됐는지는 **엔진이 알 수 없다** — 준용에 필요한
   *    신축연도·구조·용도가 엔진 input에 없기 때문이다. 이 플래그는 **산출 근거 표시용**이며
   *    계산을 바꾸지 않는다. 실제 준용 여부 확인은 UI 게이트가 담당한다
   *    (`lib/calc/commercial-164-6-proviso.ts`).
   *
   * `acquisitionYear` 미지정 시 undefined(판정 생략).
   */
  sec164_5ProvisoApplicable?: boolean;

  /**
   * §164⑥ 산식 **괄호 단서** 해당 — 취득당시 합계액 == 최초고시당시 합계액.
   *
   * > (취득당시의 가액과 최초로 고시한 기준시가 고시당시의 가액이 동일한 경우에는
   * >  제8항의 규정을 준용한다)
   *
   * 본 플래그는 **탐지**다. 준용 산정은 전기 기준시가합(B)·취득~최초고시 월수(C)가 있을 때만 이루어지고
   * 그 결과가 `sec164_8AdjustedDenominator`다 — 그 값이 없으면 계산을 바꾸지 않는다(비율 = 1 그대로).
   * 계획서: docs/01-plan/features/commercial-164-6-same-value-164-8-proviso.plan.md
   */
  sec164_8ProvisoApplicable?: boolean;

  /**
   * §164⑧ 준용으로 대체된 **분모** = `A + (A − B) × min(C/D, 1)`.
   * 준용이 실제로 적용된 경우에만 존재한다(B·C 미입력 시 undefined — 탐지만 하고 계산 미변경).
   */
  sec164_8AdjustedDenominator?: number;

  /** §164⑧ 준용이 적용된 경우의 C — 취득일부터 이 자산의 최초고시일까지 월수(echo, 계산은 분모가 이미 반영). */
  holdingMonthsToFirstDisclosure?: number;
  /** 이 자산의 최초고시일(ISO, echo) — 결과 카드 「최초고시시(YYYY-MM-DD)」 라벨용. 날짜를 받은 pre_disclosure 입력만 싣는다(옛 결과·옛 API 호출에는 없다). */
  firstDisclosureDate?: string;

  /**
   * [echo] 환산취득가 산식(§176조의2②2호)에 **실제로 넣은 양도가액** — 표시 전용(산식 불변).
   * 지분 자산은 지분 적용 후 값이다(`TransferTaxInput.transferPrice`). 결과 카드가 폼의 계약 총액(100%)을
   * 「양도가액」으로 찍어 산식이 결과값과 어긋나던 결함(R-c09-01)의 단일 소스. 이 echo 이전 저장 결과에는 없다.
   */
  transferPrice?: number;
}
