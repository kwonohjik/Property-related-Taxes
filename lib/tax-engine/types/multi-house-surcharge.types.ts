/**
 * 다주택 중과세 엔진 공개 타입 정의
 *
 * 엔진 본체(`../multi-house-surcharge.ts`)와 분리하여 타입 의존 그래프를 얕게 유지한다.
 * transfer.types.ts 등 다수 파일이 이 타입들을 재수출해 사용하므로 동일 패턴.
 *
 * 소득세법 §104 (세율), §152 (1세대 범위),
 * 소령 §167-3 (주택 수 산정), §167-10 (2주택 중과 배제) 기반.
 */

import type { AptTransferDeadlineExtension } from "../rental-article/rules";
import type { MergedHouseholdFirstHouse, ParentalCareParentAge, TemporaryTwoHouseDelayReason } from "./transfer.types";

// ============================================================
// 타입 정의
// ============================================================

/**
 * 장기임대주택 유형 (소령 §167-3 ① 2호 가목~자목)
 * A: 민간매입임대 5년 (가목)
 * B: 기존사업자 매입임대 — 2003.10.29 이전 등록 (나목)
 * C: 민간건설임대 5년 (다목)
 * D: 미분양 매입임대 (라목)
 * E: 장기일반 매입임대 (마목) — SR1225-70 임대기간은 등록일에 따라 8년 또는 10년
 * F: 장기일반 건설임대 (바목) — SR1225-70 같음
 * G: 자진말소 후 1년 이내 양도 (사목) — SR1225-19 자동말소는 말소 전 유형 + 말소 사유 「자동말소」
 * H: 단기 매입임대 6년 — 2025.6.4 이후 신설 (아목)
 * I: 단기 건설임대 6년 — 2025.6.4 이후 신설 (자목)
 */
export type RentalHousingType = "A" | "B" | "C" | "D" | "E" | "F" | "G" | "H" | "I";

/** 세대 구성원이 보유한 주택 1채 정보 */
/** 합가 전 보유 쪽 — 양도자(본인) 쪽 · 합친 상대(배우자 또는 동거봉양 가족) 쪽. */
/**
 * 합가 전 보유 쪽. `second_merge_side` — **혼인·동거봉양 이중 합가**(D4)에서 나중에 합친 쪽(혼인이 먼저면 동거봉양으로 합친 가족, 동거봉양이 먼저면 혼인한 배우자).
 * 그때 `counterpart_side`는 **먼저 합친 쪽**이다(혼인이 먼저면 배우자, 동거봉양이 먼저면 합친 가족 — `lib/calc/merge-house-origin.ts`).
 * 단일 합가(합가일이 하나)에서는 쓰지 않는다(구성 판정이 불성립으로 센다). 합가일이 둘 다 있는 **2주택**에서는 이 값이
 * 어느 합가가 2주택을 만들었는지 가리킨다(`resolveTwoHouseMergeAxis` — `counterpart_side` = 먼저 합친 합가, `second_merge_side` = 나중에 합친 합가).
 */
export type MergeOrigin = "seller_side" | "counterpart_side" | "second_merge_side";

/**
 * §167의3⑨·§167의4⑤ 「양도일 현재 양도자의 배우자가 보유한」 — 주택·분양권·입주권 행의 응답(결정 #47).
 * `yes` 차감 / `no` 차감 안 함 / `unknown` 모름 = 차감 안 함 + 결론을 가를 때만 확인 필요. 미응답(키 없음)은 `unknown`과 같이
 * 차감하지 않되, 계산기 ⑧이 배우자 쪽 주택 행에서는 응답을 요구한다. 읽는 법은 `spouse-holding-at-transfer.ts` 한 곳이다.
 */
export type SpouseHoldingAnswer = "yes" | "no" | "unknown";

export interface HouseInfo {
  /** 내부 식별자 */
  id: string;
  /** 취득일 */
  acquisitionDate: Date;
  /**
   * 기존주택의 연장인 행(원조합원이 기존주택을 재개발·재건축한 주택 · 자가 재건축)의 **기존(헐기 전) 주택 취득일** — 결정 #43.
   * 명부 화면은 `acquisitionDate`에 완공일을 받고 경위·기존주택 취득일을 따로 받는다. 취득 선후는 이 날짜로 가린다
   * (§155① `effectiveNewHouseAcquisitionDate`와 같은 술어 · §156의2⑤ `replacement-house.ts`). 없으면 `acquisitionDate`.
   */
  predecessorHouseAcquisitionDate?: Date;
  /**
   * SR1225-44 — 분양권 · 승계 조합원입주권 · 상가·토지 출자 원조합원 경위 행의 **권리 취득일**(상가·토지 출자는 관리처분계획 인가일).
   * 12호 다목 2) · 라목 2) 괄호 「해당 주택 취득 전에 조합원 입주권 또는 분양권을 보유한 경우에는 … 통해 공급하는 주택」 — 세컨드홈
   * 후보와 비교할 때 이 날부터 보유한 것으로 본다. ⑤ 경위 질문이 열린 행만 싣는다(④ `supplyingRightRowFacts`).
   */
  supplyingRightAcquisitionDate?: Date;
  /** SR1225-44 — 권리로 취득했는지 · 권리 취득일을 모른다(경위 「모름」·미답 · 날짜 없음 · 경위 질문이 닫힌 2026.1.2. 이후 취득 행). 세컨드홈 특례는 유지하고 결론을 가를 때 확인 필요(결정 Q-24 (가)). */
  acquiredViaRightUnconfirmed?: boolean;
  /**
   * SR1225-44 (A3F-1) — 이 행의 12호 다목 2) · 라목 2) 비교 시작일은 세컨드홈 비교 전용 칸의 답(`supplyingRightAcquisitionDate` · `acquiredViaRightUnconfirmed`)에서만 온다.
   * 전용 칸이 열린 행(§155① 경위 질문이 닫힌 행 — ④ `secondHomeCompareQuestionOpen`)에만 싣는다. 12호 비교는 이 행의 `predecessorHouseAcquisitionDate`를 읽지 않는다 —
   * 그 값은 닫힌 경위 칸에 남은 답에서 나와 화면에 보이지 않는다. §155① 경로(`replacement-house.ts`)가 읽는 `predecessorHouseAcquisitionDate`의 뜻은 그대로다.
   */
  secondHomeCompareAnswerOnly?: boolean;
  /**
   * 축 B 지분 카드의 양도 행 — **그 지분의 취득일**(첫 지분과 다를 때만). `acquisitionDate`는 주택(첫 지분) 취득일 그대로다.
   * 중과 배제의 보유·취득 시기 요건(영 §167의3①12의2호·2020.2.18. 시행본 12호 10년·제9270호 부칙 §14①)만 이 날짜로 본다 —
   * 법 §95④ 보유기간은 「그 자산의 취득일부터」. 주택 단위 판정(혼인 5년 단서·세컨드홈 선후·§71의2 등)은 `acquisitionDate`
   * (계획서 `axis-b-late-share-surcharge-and-rhe-dead-end.plan.md` A). 없으면 `acquisitionDate`.
   */
  shareAcquisitionDate?: Date;
  /**
   * 양도 행의 「법 제95조제4항에 따른 보유기간」 기산일이 행 취득일과 다를 때 — §97의2① 이월과세 자산은 §95④ 단서로 **증여자 취득일**부터 센다.
   * 영 §167의3①12의2·§167의10①12의2(한시배제 2년)와 12호(10년)의 보유 요건만 이 날짜를 읽는다(`resolveSurchargeHoldingStart` — `multi-house-surcharge-holding-start.ts`).
   * 행 취득일(주택 수 선후·제9270호 부칙 §14① 「취득한」 등)은 바꾸지 않는다. 엔진 내부 값(STEP 0.5가 이월과세 시나리오 A에서 싣는다).
   */
  holdingPeriodStartDate?: Date;
  /**
   * MHS2612-MS-16 — `holdingPeriodStartDate`가 어느 사유의 기산일인가(STEP 0.5만 싣는다 · Zod 없음). 없으면 이월과세 증여자 취득일(`carryover_donor`).
   * 재개발 갈래(MS-20 · Q-2 · O-39): 승계조합원·토지 출자 원조합원은 준공일, 세대원 건물 출자 통산(#12) 토지 출자는 세대원 건물 취득일.
   */
  holdingPeriodStartKind?: "carryover_donor" | "redev_successor_completion" | "redev_land_completion" | "redev_land_household_building";
  /**
   * MHS2612-MS-20 (O-37) — 재개발 승계·토지 출자 신축주택의 위기 취득 특례(「소득세법」 부칙(2008.12.26.) 제14조① 「…취득한 자산」) 판정일 = 준공일(영 §162①4호).
   * 엔진 내부(STEP 0.5가 싣고 래퍼의 W3 반사실 사본도 싣는다 — Zod 없음, 와이어로 받지 않는다). 행 취득일은 주택 수 선후에 계속 쓴다.
   */
  crisisAcquisitionDate?: Date;
  /**
   * MHS2612-MS-16 — 정비사업조합 조합원이 기존건물과 그 부수토지를 제공해 받은 신축주택 행의 **기존건물 취득일**(12의2·12호 괄호의 기산일).
   * `predecessorHouseAcquisitionDate`와 달리 자가 재건축은 싣지 않는다(괄호는 조합원만). 행 취득일(완공일)보다 늦은 값은 기산에 쓰지 않는다.
   * 양도 행의 값은 §89② 예외(§156의2 · §156의3)의 종전주택 취득일이기도 하다(`sellingPredecessorHouseOf`).
   */
  originalMemberHouseAcquisitionDate?: Date;
  /**
   * SR1225-144 (결정 Q-52) — 자가 재건축(보유 주택을 헐고 다시 지은 주택) 행의 **헐기 전 종전주택 취득일**. 중과 축에서는 위기 취득 특례 판정일로만 쓰고
   * (행 취득일 = 완공일보다 늦은 값은 쓰지 않는다), 양도 행의 값은 §89② 예외의 종전주택 취득일이다(`sellingPredecessorHouseOf`).
   * 12의2·12호 보유기간 기산은 바꾸지 않는다(괄호는 정비사업조합 조합원만). `predecessorHouseAcquisitionDate`(§155① 선후 판정용)와 따로 둔다 — 그 칸은 경위 질문이 닫혀도 실린다.
   */
  selfRebuildHouseAcquisitionDate?: Date;
  /**
   * MHS2612-MS-16 — 상가·토지 등을 출자한 원조합원(`original_member_non_house`) 경위 행의 표지. 기산일은 바꾸지 않는다(건물 취득일 칸이 없다 · P-03-V4).
   * 결론이 갈릴 때만 확인 필요를 낸다(`holdingStartNotices`).
   */
  originalMemberNonHouse?: boolean;
  /**
   * SR1225-56 (결정 Q-33) — 보유 행의 경위 선택지 「상가·토지 등 출자」는 토지 출자일 수도 있다(상가로 확정되지 않은 행). 이 표지가 있으면 위기 취득 특례의 상가 출자 배제
   * (집행기준 104-0-9)를 적용하지 않고 특례를 유지하며 「양도 예정 주택으로 바꿔 판정」 확인 필요를 낸다. 양도 행(상가만 고르는 칸)은 싣지 않는다.
   */
  originalMemberContributionUnspecified?: boolean;
  /**
   * 상가·토지 출자 원조합원 행의 관리처분계획 인가일 — `originalMemberNonHouse === true`일 때만 의미가 있다. 위기 취득 특례의 취득 경위 배제(집행기준 104-0-9)가
   * 읽는다: 인가일이 2009.3.15. 이전이면 그 날 상가를 이미 소유했으니 배제가 확정이고, 그 뒤이거나 비어 있으면 상가 취득일을 몰라 배제 + 확인 필요다.
   * 기산일(12의2·구 12호)에는 쓰지 않는다 — 건물 취득일이 아니다.
   * ⚠️ 엔진은 **양도 행**(`sellingHouseId`)만 위기 취득을 판정한다. 계산기 UI는 양도 주택 취득 경위의 「원조합원 — 상가를 출자해 재건축된 주택」 갈래가 양도 행에 이 사실을 싣는다
   * (명부의 「다른 보유 주택」 행에는 표지(`originalMemberNonHouse`)만 싣고 인가일은 싣지 않는다 — 위기 취득을 판정하지 않는 행이다).
   */
  originalMemberApprovalDate?: Date;
  /**
   * 이 주택을 증여받은 **당시** 증여자와 같은 세대였는가 — 위기 취득 특례의 취득 경위 배제(집행기준 104-0-10)가 읽는 3상태.
   * same = 배제 확정 · unknown(모름) = 배제 + 확인 필요 · separate = 특례 유지 · 키 없음(직접 호출·구 저장분) = 특례 유지.
   * 증여로 받은 행에서만 의미가 있다. 상속은 `isInherited` + `decedentSameHouseholdAtInheritance`가 같은 질문이다.
   */
  giftDonorHouseholdAtGift?: "same" | "separate" | "unknown";
  /** 공시가격 (원) — 취득 시 기준 */
  officialPrice: number;
  /**
   * 양도 시 공시가격 (원).
   * VALUE 지역(지방) 가액기준 판정에 사용.
   * 미제공 시 officialPrice로 폴백.
   */
  transferOfficialPrice?: number;
  /** 취득 당시 공시가격 (원) — 임대 요건 판정용 */
  acquisitionOfficialPrice?: number;
  /** 임대개시일 당시 공시가격 (원) — 장기임대 가액기준 판정용 */
  rentalStartOfficialPrice?: number;
  /** 수도권/비수도권 구분 — legacy 필드, regionCriteria 미제공 시 폴백 */
  region: "capital" | "non_capital";
  /**
   * SR1225-137 — `region`이 주소도 사용자 선택도 없이 채운 기본값이다(④ 양도 주택 행 · 주소 없음). 주택 수 산정은 그대로 이 값을 쓰지만,
   * 12호 다목 2) · 라목 2)의 「다른 시·군·구」를 지역 구분 불일치로 확정하는 데는 쓰지 않는다(결정 Q-53 (가) — 모르면 불성립 + 확인 필요).
   */
  regionAssumed?: boolean;
  /**
   * 지역기준/가액기준 구분 (소령 §167-3 Stage 2)
   * - "REGION": 수도권·광역시·세종시 → 공시가격 무관 무조건 주택 수 산입
   * - "VALUE": 지방 → 양도 시 공시가격 3억 초과만 산입
   * - 미제공: region 필드로 폴백 (capital → REGION, non_capital → VALUE)
   */
  regionCriteria?: "REGION" | "VALUE";
  /** 수도권 여부 — 장기임대 가액기준 (수도권 6억/비수도권 3억) 판정용 */
  isCapitalArea?: boolean;
  /** 시군구 코드 — 조정대상지역 시점 조회 및 ⑪ 공고일 이전 계약 배제 판정용 */
  regionCode?: string;
  /**
   * 소재지 법정동이 「동 안 일부 지구만 조정대상지역」인 동일 때 — 그 주택이 지정 지구 안인가(사용자 선언).
   * 위치 사실이라 모든 날짜 판정에 같은 값을 쓴다(`isRegulatedByBjdCode`의 `inDistrict`). 미선언 = 지정(모름=불리) + 확인 필요.
   */
  inDesignatedDistrict?: boolean;
  /** 상속주택 여부 */
  isInherited: boolean;
  /** 상속개시일 (isInherited === true 시 필수) */
  inheritedDate?: Date;
  /**
   * 상속인이 아닌 사람이 유증·사인증여로 받은 주택인가 — isInherited === true 인 행에서만 의미.
   * 1세대1주택 상속 특례(§155②③ · §156의2⑤⑦ · §156의3⑤)는 이 행을 상속주택으로 보지 않는다
   * (부동산거래관리과-307 — `isHeirInheritedHouse`). 다주택 중과·조특법 §71의2는 읽지 않는다
   * (계획서 `docs/00-pm/nbl-bequest-non-heir.plan.md` §4-4 · §6).
   */
  nonHeirBequest?: boolean;
  /**
   * SR1225-35 — 토지 · 상가를 상속받아 (재개발 · 재건축에) 출자해 완공된 주택인가 — isInherited === true 인 행에서만 의미.
   * 영 §155② 「상속받은 주택[조합원입주권 또는 분양권을 상속받아 사업시행 완료 후 취득한 신축주택을 포함하며 …]」과
   * §167의3①7호 「제155조제2항에 해당하는 상속받은 주택」의 문언에 들지 않아 상속주택 특례를 적용하지 않는다(`isHeirInheritedHouse`).
   * `"yes"` = 상속개시일이 관리처분계획 인가일 앞 · `"unknown"` = 인가일 미입력(판정할 수 없다). 상속개시일이 인가일 이후면(입주권 상속) 싣지 않는다.
   */
  inheritedAsNonHouse?: "yes" | "unknown";
  /**
   * 공동상속주택(여럿이 지분으로 공동소유하는 1주택) 여부 — 소득세법 시행령 §155③ (2-A2).
   * isInherited === true 인 주택에서만 의미(UI가 isInherited ON 시에만 노출).
   */
  isCoInherited?: boolean;
  /**
   * 공동상속주택 중 상속지분이 최대인 상속인인지 — §155③ 단서.
   * true = 그 주택을 소유한 것으로 봄(주택수 산입 유지) — 일반주택 양도 시 §155② 풀에서 요건(동일세대 단서·상속개시 당시 보유·
   * 2년 내 증여·순위)으로 제외 판정(결정 #6) / false·미제공 = 소수지분(§155③ 제외 후보).
   * ⚠️ 자기선언 boolean — 엔진은 다른 공동상속인의 지분을 알 수 없음.
   */
  isLargestCoInheritedShareholder?: boolean;
  /**
   * 공동상속주택에서 소수지분 상속인인지 소유로 보는 상속인인지 **모르거나 답하지 않았다**(MHS2612-COINH · 양도 주택 3지선다의 「모름」)
   * — 모름 = 혜택 불성립 + 확인 필요. `isLargestCoInheritedShareholder`가 비어 있을 때만 의미(답이 있으면 그 답이 우선).
   * true면 소수지분으로 보지 않고 주택 수에 **산입**하며 양도 주택이어도 중과 비적용을 주지 않는다(확인 필요 1건).
   * ⚠️ 이 키가 없는 입력(직접 호출·구 저장분)은 종전대로 `isLargestCoInheritedShareholder` 미제공 = 소수지분으로 읽는다.
   */
  coInheritedShareStatusUnconfirmed?: boolean;
  /**
   * 상속개시 당시 피상속인과 동일세대였는지 — 소득세법 시행령 §155② 단서.
   * true = 동일세대 → 상속주택 특례(주택수 제외) 원칙 배제(parentalCareMergeInheritedHouse로만 예외 허용).
   * false·미제공 = 별도세대 → 특례 적용(제외). §155③ 공동상속에도 준용.
   */
  decedentSameHouseholdAtInheritance?: boolean;
  /**
   * 상속개시 당시 피상속인과 같은 세대였는지 **모르거나 답하지 않았다**(#42-2) — 모름 = 불성립 + 확인 필요.
   * `decedentSameHouseholdAtInheritance`가 비어 있을 때만 의미(답이 있으면 그 답이 우선). true면 §155②·③ 단서 게이트
   * (`passesHouseholdGate`)를 통과하지 못해 상속주택 특례(주택수 제외)·§167의3①7호 중과 배제를 받지 못한다.
   * ⚠️ 이 키가 없는 입력(직접 호출·구 저장분)은 종전대로 `decedentSameHouseholdAtInheritance` 미제공 = 별도세대로 읽는다 —
   * 미답을 모름으로 바꾸는 것은 ④ 변환(`buildOtherHousesPayload`)이다.
   */
  decedentHouseholdUnconfirmed?: boolean;
  /**
   * 동거봉양 합가로 2주택이 되었고 "합치기 이전부터 피상속인이 보유"하던 주택인지 — §155② 단서 예외.
   * decedentSameHouseholdAtInheritance === true(동일세대)일 때만 의미. true면 동일세대라도 특례 적용(제외).
   */
  parentalCareMergeInheritedHouse?: boolean;
  /**
   * D17 재상속 — 피상속인이 별도세대로부터 상속받은 §155② 상속주택을 피상속인 사망으로 동일세대원인 상속인이 다시
   * 상속받았다. `decedentSameHouseholdAtInheritance === true`일 때만 의미. true면 상속주택 지위를 이어받아 단서를 받지 않는다
   * (서일46014-10689 · 서면5팀-1763 · 재산세과-2961 · 부동산납세과-624 · 서면-2022-법규재산-4747).
   */
  reInheritedFromSeparateHousehold?: boolean;
  /**
   * P4 양론 C1 — 상속받은 이 주택(또는 그 지분)을 **동일세대원**(배우자 등)에게 증여했다. 판정 메뉴 전용 입력.
   * 엔진 판정은 이 값을 보지 않는다(상속주택 그대로 — 조심-2023-서-10059 쪽). 양론 표시
   * (`one-house/contested-issues.ts`)만 읽어 반대 입장(서면-2015-부동산-1363 — 증여한 주택에는 §155② 부적용)으로
   * 한 번 더 판정한다.
   */
  inheritedGiftedToHouseholdMember?: boolean;
  /**
   * 피상속인이 상속개시 당시 2 이상 주택을 소유했고, 이 주택이 §155②1~4호 순위상 상속주택(1주택)이
   * 아닌지 — 순위 부적격. true = 특례 부적격(제외 안 함) / false·미제공 = 적격(또는 피상속인 단일주택).
   * ⚠️ 자기선언 boolean — 엔진은 피상속인 전체 포트폴리오(다른 상속인 상속분 포함)를 알 수 없음.
   */
  isRankingDisqualifiedInheritedHouse?: boolean;
  // ── 장기임대 관련 ──
  /** 장기임대사업자 등록주택 여부 (true + rentalType 없으면 legacy 판정) */
  isLongTermRental: boolean;
  /**
   * 장기임대주택 유형 (가목~자목).
   * 제공 시 유형별 세부 요건 검증, 미제공 시 isLongTermRental boolean으로 폴백.
   */
  rentalType?: RentalHousingType;
  /** 지자체 임대사업자 등록 **신청일** — 「등록 신청」 경계(2020.7.11.·8.18.) */
  rentalRegistrationDate?: Date;
  /**
   * 지자체 임대사업자 **등록일**(등록증) — 「등록을 한」 경계(가·다목 2018.4.2.·나목·바·아·자목)와
   * §167의3③ 기산(V-3 · `registeredDateOf`). 미제공이면 신청일(직접 API·옛 기록).
   */
  rentalRegisteredDate?: Date;
  /** 사업자 등록일 */
  businessRegistrationDate?: Date;
  /** 임대사업자 말소일 (말소 시 중과 산정에 포함됨) */
  rentalCancelledDate?: Date;
  /**
   * 말소 사유 — `auto` 자동말소(민특법 §6⑤, 임대의무기간 종료일)면 가·다~마목은 §167의3①2호 단서로 임대기간요건을
   * 갖춘 것으로 본다(`rental-cancellation-deeming.ts`). `voluntary` 자진말소(§6①11호)·미제공은 간주하지 않는다.
   * `after_duty` 임대의무기간이 지난 후 말소 신청(§6①3호 후단)은 해당 목의 요건을 말소일까지로 판정해 **그 주택을 양도할 때만**
   * 장기임대주택으로 본다(기획재정부 재산세제과-536 · 서면-2022-법규재산-3076 · 서면-2023-부동산-1329 — 사용자 결정 2026-11-16).
   */
  rentalCancellationReason?: "auto" | "voluntary" | "after_duty";
  /**
   * V-10 후속 — 2020.8.18. 전에 재건축·재개발 등으로 멸실됐는가(§155⑳ 카드 답만 옮긴다 · `rentalCardSurchargeRows`).
   * true면 법률 제17482호 부칙 제7조 간주 자동말소로 보지 않는다(`isPreAddendaDemolishedCancellation`). 명부 행은 묻지 않는다(미제공).
   */
  preAddendaDemolished?: boolean;
  /** 임대사업자 자진말소일 (사목 G형 판정용 · SR1225-19) */
  rentalCancellationDate?: Date;
  /**
   * 이 장기임대주택을 증여로 받았을 때 증여자의 세대 — 말소일(`rentalCancelledDate`·사목 `rentalCancellationDate`)이 있을 때만
   * 화면이 묻는다. `separate`이고 말소일이 이 주택 취득일(증여일) 이전이면 그 등록·말소는 별도세대인 증여자의 것이라
   * 장기임대주택으로 보지 않는다(`isSeparateHouseholdGiftOfCancelledRental`). `same`은 종전대로 판정한다(기획재정부
   * 재산세제과-1591 → 서면-2021-법규재산-4283). 미제공 = 증여 아님.
   */
  rentalGiftDonorHousehold?: "same" | "separate";
  /**
   * 임대개시일 — 있으면 임대기간을 날짜로 계산한다(2호는 등록일로 자름 — `multi-house-rental-period.ts`).
   */
  rentalStartDate?: Date;
  /** 임대 종료일 — 없으면 판정 양도일까지 임대한 것으로 본다 */
  rentalEndDate?: Date;
  /** 임대기간(년) — `rentalStartDate`가 없을 때만 쓴다(직접 API·⑳ 카드 명부 행·옛 기록) */
  rentalPeriodYears?: number;
  /** 2호 상속 — 피상속인 임대개월(조특령 §97⑤3호, 소령 §167의3③ 준용). 3호에는 더하지 않는다 */
  decedentRentalMonths?: number;
  /**
   * 2호 상속 — 피상속인의 세무서 사업자등록일·지자체 등록 신청일·등록일. 가·다목(사목 근거 가·다목 포함) 「2018년 3월 31일까지
   * 사업자등록등」 상한만 이 날짜로 판정한다(서면-2020-법규재산-1959). 다른 요건(등록 완비·목별 경계)은 상속인 본인 등록으로 본다.
   * 사업자등록일·신청일이 모두 있을 때만 쓴다(등록일은 비면 신청일).
   */
  decedentBusinessRegistrationDate?: Date;
  decedentRentalRegistrationDate?: Date;
  decedentRentalRegisteredDate?: Date;
  /**
   * 임대료 증가율 5% 이하 충족 여부. 말소된 주택(사목 · 가·다~마목 자동말소)은 **말소일까지**의 계약으로 답한다 —
   * 말소 뒤에는 5%를 지키지 않아도 중과세율을 적용하지 않는다(서면-2022-법규재산-0208 · 서면-2021-법규재산-5655).
   */
  rentIncreaseUnder5Pct?: boolean;
  /**
   * 5%를 넘게 올린 임대차계약의 체결·갱신일(여럿이면 가장 늦은 날) — 5% 미충족 선언일 때만 의미가 있다.
   * 2019-02-12 전이면 가·다·마·바목 5% 요건이 걸리지 않는다(대통령령 제29523호 부칙 제6조 · `isRentCapContractSubject`).
   */
  rentIncreaseContractDate?: Date;
  /** 임대사업자 정식 등록 여부 */
  isRegisteredRental?: boolean;
  /** 국민주택규모(85㎡ 이하, 수도권·도시지역 60㎡ 이하) 여부 */
  isNationalSizeHousing?: boolean;
  /** 전용면적(㎡) */
  exclusiveArea?: number;
  /**
   * #2a §167의3⑨ 혼인 차감용 — "양도자의 배우자 단독 보유" 주택 여부.
   * 규약: 양도 주택(sellingHouseId)=양도자 소유(false 전제). 3주택↑ + marriageMerge 발동 시
   * 양도일 현재 배우자 보유 주택 수를 차감(§167의3⑨). 미제공(기본 false)=본인 소유로 간주(차감 대상 아님).
   */
  isSpouseOwned?: boolean;
  /**
   * §167의3⑨ 「양도일 현재 양도자의 배우자가 보유한」 주택인가 — 3-state 응답(결정 #47). 있으면 `isSpouseOwned`보다 우선한다.
   * 없으면 레거시 `isSpouseOwned === true`만 「예」로 읽고, `false`·미제공은 「아니오」가 아니라 **미응답**이다
   * (`readSpouseHolding`). 혼인 전 보유자(`mergeOrigin`)와 **다른 사실**이다.
   */
  spouseHeldAtTransfer?: SpouseHoldingAnswer;
  /**
   * §155④⑤ 합가 의제 — 이 주택을 **합가(혼인) 전에** 누가 보유했나(판정 메뉴 명부 입력).
   *
   * 양도 주택은 늘 양도자 쪽이라 묻지 않는다. 합가일보다 나중에 취득한 행은 이 값과 무관하게
   * 「합가 후 취득」이다(`classifyMergeHouse` — 날짜가 먼저). 미제공이면 구성을 판정하지 않는다.
   * §167의3⑨ `isSpouseOwned`(중과 축, 양도일 현재 배우자 보유)와는 **다른 사실**이다.
   */
  mergeOrigin?: MergeOrigin;
  /** 대지면적(㎡) — 건설임대 규모 요건 판정용 (298㎡ 이하) */
  landArea?: number;
  /** 연면적(㎡) — 건설임대 규모 요건 판정용 (149㎡ 이하) */
  totalFloorArea?: number;
  /** 2호 이상 임대 — 지역 요건 없음 (나목·다목·바목 등 · SR1225-15) */
  hasMinimum2Units?: boolean;
  /** 같은 시·군 내 5호 이상 보유 여부 (라목) */
  hasMinimum5UnitsInCity?: boolean;
  /** 최초 분양계약일 (라목 판정용) */
  firstSaleContractDate?: Date;
  /** 분양전환 여부 (다목·바목) */
  isConvertedToSale?: boolean;
  /** 임대의무기간 1/2 이상 충족 여부 (사목 G형) */
  hasHalfDutyPeriodMet?: boolean;
  /**
   * 사목(G형) base 목 (가·다·라·마) — §167조의3①2호 사목 "해당 목의 다른 요건" 검증 대상.
   * 사목은 base 목의 기준시가·면적·호수·5%룰 등을 모두 갖춰야 하며 임대기간요건만 면제된다.
   */
  saMokBaseArticle?: "가" | "다" | "라" | "마";
  /**
   * SR1225-18 — 말소 전 민간임대주택 등록 유형(⑳ 카드와 같은 값). 단서 · 사목은 법률 제17482호 부칙 제5조① 적용 주택(종전 단기 ·
   * 장기일반 중 아파트 매입)만이라 목 · 아파트 여부로 정해지지 않는 행(가 · 라목 비아파트 · 도시형 아파트, 다목)에서 읽는다.
   */
  terminatedRegistrationType?: "short_term" | "long_term_general";
  /** 2018.9.14 이후 조정지역 취득·다주택 제외 해당 여부 (마목·아목) */
  isExcluded918Rule?: boolean;
  /** 2020.7.11 이후 등록 아파트 제외 해당 여부 (마목·라목) */
  isExcludedAfter20200711Apt?: boolean;
  /** 단기→장기 변경신고 제외 해당 여부 (마목·바목) */
  isExcludedShortToLongChange?: boolean;
  /**
   * 조특법 감면 대상 장기임대주택 (③).
   * 조세특례제한법 §97 등 — 국민주택규모 5년 이상 임대.
   */
  isTaxIncentiveRental?: boolean;
  /**
   * §167조의3①3호 후단(대통령령 제36737호, 2026.9.30. 공포·2026.10.1. 시행) — ③ 감면대상장기임대주택이
   * 「민간매입임대주택」(매입)인지. 건설임대(false)는 후단 게이트 대상이 아니다.
   * 미제공(undefined)은 "모른다" — 후단 대상으로 보고 ⑪ 기한을 적용한다(후단은 3호를 「한정」할 뿐이라 불리 방향 ·
   * 사용자 결정 2026-10-04). 결론이 갈리면 확인 필요 고지.
   */
  isTaxIncentiveRentalPurchase?: boolean;
  /**
   * ③ 감면대상장기임대주택의 등록 유형 — 종전 「민간임대주택에 관한 특별법」§2 5호(장기일반) vs
   * 6호(단기). 후단 게이트는 이 둘만 겨냥한다("other"=그 외 유형 → 게이트 대상 아님).
   * 미제공은 "모른다".
   */
  taxIncentiveRentalRegistrationType?: "long_term_general" | "short_term" | "other";
  /**
   * ③ 감면대상장기임대주택 아파트가 「주택법」상 도시형 생활주택인 아파트인지 — 후단이 명시
   * 제외한다(도시형 생활주택인 아파트는 게이트 대상 아님). 미제공은 "모른다".
   * 2호 가목2)·나목2)·라목8)·마목4) 양도기한도 같은 괄호로 이 아파트를 뺀다(`toNormalizedFromHouse` — ⑳ 카드 합성 행 포함).
   */
  isUrbanLifeHousingApartment?: boolean;
  /**
   * §167조의3⑪ 기한 연장 세 호(등록말소일·조정대상지역 신규지정 공고일·이전고시일) — ③ 전용.
   * 2호 가·나·라·마목(`rental-article/rules.ts` `AptTransferDeadlineExtension`)과 같은 모양을 재사용.
   */
  taxIncentiveRentalAptDeadlineExtension?: AptTransferDeadlineExtension;
  /**
   * §167조의3⑪ 기한 연장 사실 — ② 장기임대주택 가목2)·나목2)·라목8)·마목4) 아파트 전용.
   * 미제공 = 「모름」(기한 = 바닥 · 바닥 초과면 확인 필요 고지 · `isAptTransferDeadlinePending`).
   */
  rentalAptDeadlineExtension?: AptTransferDeadlineExtension;
  // ── 아파트/오피스텔 ──
  /** 아파트 여부 */
  isApartment: boolean;
  /** 주거용 오피스텔 여부 — 사실상 주거용이면 취득일과 무관하게 주택 수에 산입(F-11) */
  isOfficetel: boolean;
  /**
   * 조특법 감면 미분양·신축주택(§98의2·98의3·98의5~98의8·99·99의2·99의3) — 소령 §167의3①5호.
   * 주택 수에는 **산입**하고 중과 대상에서만 뺀다(양도 주택 자신 · 10호 「유일한 일반주택」 판정). F-11.
   * (필드명은 저장 기록 호환을 위해 유지한다.)
   * 명부 행 ⑥ 주택 수 제외의 확인된 5호 조문 선언도 엔진이 이 값으로 싣는다(`surcharge-tax-incentive-house-link.ts` — 결정 #16).
   */
  isUnsoldHousing: boolean;
  /**
   * 재고주택(주택신축판매업자·부동산매매업자의 재고자산인 주택) 표지 — **1세대1주택 비과세(§89①3호) 판정의 주택 수에서만** 뺀다
   * (집행기준 89-154-5 — 상수 `INVENTORY_HOUSE` 주석). 다주택 중과 주택 수에는 **그대로 산입**한다(부동산매매업자 재고는 영 §167의3②3호가
   * 「포함한다」). 주택신축판매업자(건설업) 재고는 집행기준 104-167의3-6이 중과 주택 수에서도 빼지만, **엔진이 아니라 클라이언트 명부 술어**
   * (`lib/calc/household-house-count.ts` `housesOwnedAtTransfer` — `isNewHouseBuilderInventory`)가 그 행을 서버로 보내지 않는 방식이다.
   * 판정 STEP 0.9가 이 값으로 명부 행을 뺀다(`resolveInventoryHouseExclusion`). 중과 엔진은 이 값을 읽지 않는다. 미설정 = 재고주택 아님.
   */
  isInventoryHouse?: boolean;
  // ── 소형 신축/미분양 (⑬) ──
  /**
   * 취득가액(원) — 소형 신축주택 가액기준 판정용.
   * 수도권 6억/비수도권 3억 이하
   */
  acquisitionPrice?: number;
  /** 비수도권 준공 후 미분양 해당 여부 (소형 신축 특례 ⑬) */
  isUnsoldNewHouse?: boolean;
  /** 준공일 — 가목 소형신축 3호(2024.1.10~2027.12.31 준공) 검증용. 미제공 시 가목 미발동(보수적) */
  completionDate?: Date;
  // ── 계약·법적 취득 ──
  /**
   * **양도** 매매계약 체결일 — 이 주택을 **팔기 위한** 계약(취득 계약이 아니다).
   * ⑪ 「조정대상지역의 공고가 있은 날 이전에 해당 지역의 주택을 양도하기 위하여 매매계약을 체결하고
   * 계약금을 지급받은」(영 §167의3①11호 · §167의4③5호 · §167의10①11호 · §167의11①10호) 판정용.
   * 양도 주택 행에만 실린다(`buildHousesPayload`).
   */
  contractDate?: Date;
  /**
   * ⑪ 위 양도 매매계약의 **계약금을 지급받은** 사실이 증빙서류로 확인되는가.
   *
   * 🔑 아래 `hasContractDepositProof`와 **다른 사실**이다(계획서 regulated-area-region-code-match D-3) —
   *    그쪽은 장기임대 아목 4)·마목 1)의 「(취득하기 위해) 계약금을 **지급한**」 취득 측 사실이다.
   *    11호는 종전에 그 필드를 읽어, 임대 선언 칸이 양도 측 요건까지 충족시키는 구조였다.
   */
  saleDepositReceived?: boolean;
  /** 장기임대 아목 4) 단서 · 마목 1) 괄호 — 취득 계약금 **지급** 증빙(⑪과 무관 — 위 `saleDepositReceived`) */
  hasContractDepositProof?: boolean;
  /**
   * 저당권 실행·채권변제로 취득한 주택 여부.
   * ⑧ 취득일로부터 3년 이내 → 3주택+ 중과배제.
   */
  isMortgageExecution?: boolean;
  // ── 특수 용도 주택 ──
  /** 사원용 주택 여부 (④ 10년 이상 무상 제공 → 3주택+ 중과배제) */
  isEmployeeHousing?: boolean;
  /** 무상 제공 기간(년) */
  freeProvisionYears?: number;
  /** 조특법상 특례 적용 주택 여부 (⑤) */
  isTaxSpecialExemption?: boolean;
  /**
   * 엔진 내부 — `isTaxSpecialExemption`을 사용자 선언이 아니라 STEP 0.45 감면 적격 판정이 붙였다(그 조문 id).
   * 배제 사유 문구가 자동 판정과 자기 선언을 구분하게 한다(리뷰 US-19). 클라이언트가 보내지 않는다.
   */
  taxSpecialExemptionAutoId?: string;
  /** 국가유산(문화재) 주택 여부 (⑥) */
  isCulturalHeritage?: boolean;
  /**
   * 명부 행이 §155⑧ 수도권 밖 부득이 주택으로 선언됐는가(`HouseEntry.oneHouseUnavoidableOutsideCapital` echo — #16).
   * 판정(2주택·해소일부터 3년)은 `MultiHouseSurchargeInput.unavoidableOutsideCapitalHouse` 슬롯이 하고, 이 값은 그 주택이
   * 중과 주택 수 2채 **안**에 있는지만 가린다(영 §167의10①4호). 명부 없는 합성 주택에는 실리지 않는다.
   */
  isUnavoidableOutsideCapital?: boolean;
  /**
   * MHS2612-MS-23 「양도일 현재 종업원에게 무상 제공 중」 — 10년 미만 사원용 주택의 §167의3④ 의제 요건. 없으면 「모름」(불성립).
   * 종료일은 엔진이 읽지 않아 이 타입에 두지 않는다(화면·⑫ 검증 전용).
   */
  employeeHousingInUse?: boolean;
  /** 어린이집으로 운영 중인 주택 여부 (⑨ 5년 이상 운영 → 3주택+ 중과배제) */
  isDayCareCenter?: boolean;
  /** 어린이집 운영 기간(년) — 가목(인가)↔나목(위탁) 전환 시 각 사용기간 합산(영 §167의3①8호의2 후단, 2022.2.15. 이후 양도) */
  dayCareOperationYears?: number;
  /**
   * 어린이집으로 사용하지 않게 된 날 — 영 §167의3①8호의2 「어린이집으로 사용하지 않게 된 날부터 6개월이 경과하지 않은」.
   * `dayCareInUse`와 택일이다. 둘 다 없으면 「모름」 — 8호의2 불성립(`isDayCareCenterExempt`).
   */
  dayCareEndDate?: Date;
  /** 「양도일 현재 어린이집으로 사용 중」 — `dayCareEndDate`와 택일 */
  dayCareInUse?: boolean;
  // ── ⑭ 인구감소지역 세컨드홈 ──
  /**
   * 인구감소지역·관심지역 소재 주택 여부 (소령 §167의3①12 다·라목). 미제공 시 regionCode로 자동판정.
   * 등록·신청 요건 없음 — 요건(2026.1.1. 이후 취득·가액·동일 시·군·구 아님)을 갖추면 주택 수 산정 배제.
   */
  isPopulationDeclineArea?: boolean;
  /**
   * 인구감소지역 유형 (소령 §167의3①12 다·라목, 2026.1.1~).
   * "decline" 다목(인구감소지역, 수도권 밖 9억), "interest" 라목(인구감소관심지역, 4억).
   * 미제공 시 4억 한도(보수적).
   */
  populationAreaType?: "decline" | "interest";
  // ── 조특법 §71의2① 인구감소지역주택 의제 (결정 #42) — 명부에 없는 **과거 사실** 3종. 비교·모름 처리는 `transfer-reductions/population-decline-71-2.ts` ──
  /** 이 주택 취득 당시 세대가 주택·조합원입주권·분양권 중 1채(1개)만 보유했는가 — 명부에 이미 둘 이상이면 묻지 않고 불성립이다. 미답·모름은 불성립 + 확인 필요. */
  popDeclSoleAtAcquisition?: "yes" | "no" | "unknown";
  /** 이 주택을 증여로 취득했는가(상속은 `isInherited`) — 증여·상속이면 `popDeclDonorHousehold`로 별도세대 여부를 본다. */
  popDeclAcquiredByGift?: "no" | "yes" | "unknown";
  /** 상속·증여로 취득한 경우만 — 피상속인·증여자가 **별도세대**였는가(국세청 해석은 별도세대만 적용). 같은 세대·모름·미답은 미적용 + 확인 필요 */
  popDeclDonorHousehold?: "separate" | "same" | "unknown";
  /** 종전(양도) 주택이 이 주택보다 늦게 기록된 경우에만 — 종전 주택을 분양권·조합원입주권으로 받았는가. 그렇다면 선후는 권리를 가진 날로 본다. */
  popDeclPriorRight?: "no" | "yes" | "unknown";
  /** `popDeclPriorRight`가 「그렇다」일 때 그 권리를 가진 날 */
  popDeclPriorRightDate?: Date;
  // ── 2주택 배제 관련 ──
  /**
   * 취학·근무상 형편·질병 요양 등 부득이한 사유로 취득한 주택 여부.
   * 소령 §167의10①3호: 2주택 중과배제. 기준시가는 **취득 당시**(acquisitionOfficialPrice).
   * 해당 주택에서 1년 이상 거주 + 3년 내 해소 시 매도 주택 중과 배제.
   */
  isUnavoidableReason?: boolean;
  /** 부득이한 사유 주택 거주 기간(년) — 1년 이상 요건 충족 여부 판정용 */
  unavoidableResidenceYears?: number;
  /**
   * 도시·주거환경정비법상 정비구역 (재개발·재건축) 지정 주택 여부.
   * 양도 당시 기준시가 1억 이하 주택의 2주택 중과배제(소령 §167의10①9호) 단서 —
   * 정비구역·사업시행구역 소재 주택은 제외된다.
   */
  isRedevelopmentZone?: boolean;
  /**
   * MHS2612-MS-05 — 정비구역·사업시행구역 소재 여부를 「모름」으로 답한 양도 주택(9호 단서 3상태의 세 번째).
   * 이 값이 true이면 9호(양도 당시 기준시가 1억 이하) 중과배제를 적용하지 않고 확인 필요 경고를 단다(「모름 = 혜택 불성립」).
   * `isRedevelopmentZone`과 함께 싣지 않는다(⑫ 모순 refine). 미전송(undefined)의 뜻은 종전 그대로 「정비구역 아님」이다.
   */
  redevelopmentZoneUnknown?: boolean;
  // ── 소송 취득 주택 ──
  /**
   * 소송으로 인하여 취득하거나 소송이 진행 중인 주택 여부.
   * 2주택 중과배제 적용 (소령 §167의10①7호 — 8호는 2023.2.28 삭제):
   *   - 소송 진행 중인 경우: 판결 확정 전까지 배제
   *   - 소송 결과로 취득한 경우: **확정판결일**부터 3년 이내 배제
   */
  isLitigationHousing?: boolean;
  /**
   * 소송(저당권 실행 외) 결과로 취득한 주택의 **확정판결일**.
   * 7호는 「소송으로 인한 **확정판결일**부터 3년이 경과하지 아니한 경우에 한정한다」고 한다 —
   * 등기 취득일이 아니다. 확정판결일 ≤ 취득일이므로 취득일을 넣으면 3년 창이 늦게 시작해
   * 배제가 과하게 유지된다(F-17).
   * ⚠️ **필드명은 legacy다**(`...AcquisitionDate`). 이름을 바꾸면 sessionStorage·이력
   * (`inputData`)에 저장된 값이 유실되고, 그러면 「미입력 = 소송 진행 중」으로 읽혀 조용히
   * 배제가 켜진다 — 이름 대신 이 주석과 화면 라벨로 의미를 못박는다.
   * 미제공이면 `litigationPending`이 참일 때만 소송 진행 중으로 본다 — 둘 다 없으면 「모름」(배제 불성립).
   */
  litigationAcquisitionDate?: Date;
  /**
   * 「양도일 현재 소송 진행 중」 명시 선언(§167의10①7호 전단). 종전에는 확정판결일 **미입력**이 곧 「진행 중」이었는데,
   * 같은 빈 값에 「모름」이 겹쳤다(사용자 결정 2026-10-04 — 모름은 불리하게). 판결일과 함께 오면 ⑫가 400을 낸다.
   */
  litigationPending?: boolean;
  // ── 부득이한 사유 상세 ──
  /**
   * 부득이한 사유 해소일 (소령 §167-10 ① 3호).
   * 사유 해소 후 3년 이내에 양도해야 배제 적용.
   * 미제공이면 `unavoidableReasonUnresolved`가 참일 때만 사유가 지속 중으로 본다 — 둘 다 없으면 「모름」(배제 불성립).
   */
  unavoidableReasonResolvedDate?: Date;
  /**
   * 「양도일 현재 부득이한 사유가 해소되지 않음」 명시 선언(§167의10①3호 괄호 「해당 사유가 해소된 날부터 3년」의
   * 기산 전). 종전에는 해소일 **미입력**이 곧 「미해소」였는데 같은 빈 값에 「모름」이 겹쳤다(사용자 결정 2026-10-04).
   * 해소일과 함께 오면 ⑫가 400을 낸다.
   */
  unavoidableReasonUnresolved?: boolean;
}

/** 분양권/입주권 정보 (주택 수 산정 포함 — 분양권만 2021.1.1 이후 취득분, 법률 제17477호 부칙 제4조. 입주권은 취득일 무관) */
export interface PresaleRight {
  id: string;
  type: "presale_right" | "redevelopment_right";
  acquisitionDate: Date;
  region: "capital" | "non_capital";
  /** 지역기준 (REGION 수도권·광역시·세종 / VALUE 지방). 미제공 시 region 폴백. 3억 이하 배제는 VALUE만 */
  regionCriteria?: "REGION" | "VALUE";
  /** 가액(원) — 분양권 공급계약서상 공급가격(선택품목 제외)/입주권 종전주택가격(도시정비법§74①5). §167의4②1호·§167의11②1호 3억 배제 */
  rightValue?: number;
  /**
   * 소재지 코드 — 분양권/입주권을 통해 공급되는 주택의 시·군·구 판정용.
   * 인구감소지역 세컨드홈 특례 다·라목 2호("취득 전 보유주택과 동일 시·군·구 아닐 것")에서
   * 후보 주택과 동일 시·군·구인지 비교. 법정동 10자리 또는 시·군·구 5자리(앞 5자리만 사용).
   * 미제공 시 해당 권리는 시·군·구 비교에서 제외.
   */
  regionCode?: string;
  /**
   * 소재지 법정동이 「동 안 일부 지구만 조정대상지역」인 동일 때 — 그 주택이 지정 지구 안인가(사용자 선언).
   * 위치 사실이라 모든 날짜 판정에 같은 값을 쓴다(`isRegulatedByBjdCode`의 `inDistrict`). 미선언 = 지정(모름=불리) + 확인 필요.
   */
  inDesignatedDistrict?: boolean;
  /**
   * #2b §167의4⑤ 혼인 차감용 — "양도자의 배우자 단독 보유" 분양권/입주권 여부.
   * 주택+권 합 3↑ + marriageMerge 발동 시 양도일 현재 배우자 보유 권리수를 차감. 미제공=본인 보유.
   */
  isSpouseOwned?: boolean;
  /** §167의4⑤ 「양도일 현재 양도자의 배우자가 보유한」 권리인가 — 3-state 응답(결정 #47). 읽는 법은 주택 행(`HouseInfo`)과 같다. */
  spouseHeldAtTransfer?: SpouseHoldingAnswer;
  /**
   * 상속받은 권리인가 — 「소득세법 시행령」 §156의2⑥·⑦ · §156의3④·⑤ (§89② 배제의 예외).
   *
   * 이 축의 **순위 규칙**(피상속인 소유·거주기간, 공동상속 지분)은 아직 미구현이다. 그래서 이
   * 필드는 「예외에 해당한다」를 판정하는 데 쓰지 않고, `resolveArticle89Clause2`가
   * **판정 불가(undetermined)로 빠져나가는 신호**로만 쓴다 — 상속 권리를 가진 세대에
   * §89② 배제를 잘못 적용하지 않기 위한 안전장치다.
   *
   * 중과(§104⑦) 주택 수 산정은 이 필드를 공동상속 소수지분 판정(`isCoInheritedMinorRight` — 영 §167의4④ · §167의11③이
   * 준용하는 §167의3②2호 · SR1225-06)에서만 읽는다. 그 밖의 상속 배제는 `HouseInfo` 축이다.
   */
  /**
   * 「도시 및 주거환경정비법」 **관리처분계획 인가일**
   * (「주택건설촉진법」 §33에 따른 주택재건축 사업계획승인일을 포함한다).
   *
   * 🔑 「소득세법」 §89②의 **조합원입주권 축 시행일 게이트** 전용이다 —
   *    법률 제7837호(2005-12-31 공포·2006-01-01 시행) 부칙 §12①이
   *    「2006년 1월 1일 이후 최초로 **관리처분계획이 인가된 분부터**」로 정했다.
   *
   * ⚠️ **분양권 축과 기준이 다르다** — 분양권은 §88 10호 정의 시행일 기준 **취득일**이다.
   *    한 상수·한 필드로 묶으면 조용히 틀린다.
   * ⚠️ 미입력은 **원칙(적용)** 으로 읽는다. 2026년 현재 보유 중인 입주권의 인가일이
   *    2006-01-01 이전인 경우는 인가 후 20년 넘게 준공되지 않은 사업뿐이라 사실상 예외다.
   */
  managementDisposalApprovalDate?: Date;
  /**
   * 조합원입주권 취득 경위 — `redevelopment_right` 전용.
   * · `"original_house"` — 원조합원, 보유하던 **기존주택**이 관리처분계획 인가로 입주권이 됨. `acquisitionDate` = 기존주택 취득일.
   * · `"original_non_house"` — 원조합원, 보유하던 **상가·토지 등**(주택 아님)이 입주권이 됨. `acquisitionDate` = 관리처분계획인가일.
   * · `"successor"` — 매매 등으로 승계취득. `acquisitionDate` = 승계취득일.
   *
   * §156의2③·④는 「그 주택을 양도하기 전에 조합원입주권을 취득함으로써」 — 입주권을 **새로 취득**한 세대(승계취득 ·
   * 상가 원조합원 — 재산세과-1708 · 서면-2015-법령해석재산-2306)의 규정이다. 기존주택 원조합원은 §155① 일시적 2주택
   * (사전-2018-법령해석재산-0620 · 서면-2019-부동산-1050)으로 판정한다(`one-house/original-member-right.ts`).
   * 미입력 = 모름 — 두 갈래의 결론이 다르면 특례 불성립 + 확인 필요.
   */
  memberOrigin?: "original_house" | "original_non_house" | "successor";
  /*
   * 기존주택 원조합원(`memberOrigin === "original_house"`) 전용 — §155① 일시적 2주택 판정에 쓰는 신규 주택(= 기존주택) 사실.
   * 일시적 2주택 경로(`temporaryTwoHouse.moveInDate`·`existingTenantLeaseEndDate`·`disposalDelayReason`)와 같은 의미다.
   */
  /** §155①2호 가목(2019-12-17 체제) — 기존주택으로 세대전원 이사·전입신고를 마친 날 */
  originalMemberMoveInDate?: Date;
  /** §155①2호 단서 — 기존주택 취득일 현재 거주하던 기존 임차인과 전 소유자의 임대차계약 종료일 */
  originalMemberTenantLeaseEndDate?: Date;
  /** §155⑱ 처분기한 예외 사유 — 「신규 주택(기존주택)을 취득한 날부터 3년이 되는 날 현재」 해당 */
  originalMemberDisposalDelayReason?: TemporaryTwoHouseDelayReason;
  /** 위 §155⑱ 사유의 「해당 각 호의 매각 등의 방법으로 양도」 선언 — 2022-02-15 전 양도분의 요건(`temporaryTwoHouse.disposalDelayDisposedByThatMethod`와 같은 값) */
  originalMemberDisposalDelayDisposedByThatMethod?: boolean;
  /**
   * 기존주택 매매계약 체결·계약금 지급일 — §155①2호 괄호(조정대상지역 공고 전 계약 제외)와 연혁 부칙의 계약일 기준
   * (`temporaryTwoHouse.newHouseContractDate`와 같은 의미 · 2026-11-13 리뷰 E-3)
   */
  originalMemberContractDate?: Date;
  /** §155⑯ 공공기관·법인 지방이전 특례 자기선언(`temporaryTwoHouse.publicInstitutionRelocation`과 같은 의미 · E-3) */
  originalMemberPublicInstitutionRelocation?: boolean;
  /** §155⑯ 「이전한 시·군」 코드 — 기존주택 소재 시·군은 이 행의 `regionCode`에서 파생한다(E-3) */
  originalMemberRelocatedSigunguCode?: string;
  isInherited?: boolean;
  /**
   * 상속인이 아닌 사람이 유증·사인증여로 받은 권리 — isInherited === true 인 행에서만 의미. §156의2⑥⑦ · §156의3④⑤의
   * 「상속받은」 권리로 보지 않는다(`isHeirInheritedRight` — 직접 해석이 없어 확인 필요 · 계획서 `non-heir-bequest-followups.plan.md` §1 C).
   */
  nonHeirBequest?: boolean;
  /**
   * §156의2⑥1~3호 · §156의3④1~2호 **순위 부적격** 자기선언 — 피상속인이 2 이상의 권리를
   * 소유했을 때 순위상 「상속받은 1권리」가 아니면 true.
   *
   * 🔑 순위를 **계산하지 않는다**. 완전히 같은 문제(§155②1~4호 상속주택 순위)를 이 저장소는
   *    이미 자기선언 boolean으로 처리한다(`transfer-inheritance-exclusion.ts` `passesRankingGate`).
   *    ⚠️ 순위 단계 수는 조문마다 다르다 — 입주권 **3단계**(소유기간 → 거주기간 → 상속인 선택),
   *       분양권 **2단계**(소유기간 → 상속인 선택). 화면 안내에서 구별한다.
   */
  isRankingDisqualifiedInheritedRight?: boolean;
  /** 공동상속 권리인가 — §156의2⑥ 본문 괄호 · §156의3④ 본문 괄호 */
  isCoInherited?: boolean;
  /**
   * 공동상속 **최대지분** 상속인인가 — §156의2⑦3호가목 · §156의3⑤5호가목.
   * `true`가 아니면 「다른 사람이 소유한 것으로 본다」 ⇒ 이 세대에는 귀속되지 않는다.
   * 다주택 중과 주택 수도 이 값을 읽는다 — `true`가 아닌 상속인(수유자 아님)의 공동상속 권리는 산입하지 않는다
   * (영 §167의4④ · §167의11③ → §167의3②2호 · `isCoInheritedMinorRight` · SR1225-06). 화면은 ⑧ · ⑫가 답을 요구한다.
   *
   * ⚠️ 후순위 단계가 조문마다 다르다 — 입주권 ⑦3호는 **3단계**(최대지분 → 인가일 현재 피상속인
   *    보유 주택 거주자 → 최연장자), 분양권 ⑤5호는 **2단계**(최대지분 → 최연장자).
   *    이 필드는 「최대지분 여부」만 받고 후순위는 자기선언에 맡긴다(주택 축과 같은 규약).
   */
  isLargestCoInheritedShareholder?: boolean;
  /**
   * §156의2⑥ 본문 괄호 「피상속인이 상속개시 당시 **주택** … 을 소유하지 않은 경우」.
   *
   * 🔑 **`decedentOwnedOtherRightTypeAtDeath`와 반드시 분리**한다 — §156의2⑮·§156의3⑫이
   *    면제하는 것은 「**권리** 미소유」 요건**뿐**이고 「주택 미소유」는 ⑮ 본문이 전제로 요구한다
   *    (「피상속인이 상속개시 당시 **주택은 소유하지 않고** 조합원입주권과 분양권만 소유한 경우」).
   *    한 필드로 뭉치면 ⑮가 주택 요건까지 면제해 버린다.
   */
  decedentOwnedHouseAtDeath?: boolean;
  /**
   * 같은 괄호의 나머지 — 입주권이면 「또는 **분양권**을 소유하지 않은 경우」,
   * 분양권이면 「또는 **조합원입주권**을 소유하지 않은 경우」(§156의3④).
   * §156의2⑮·§156의3⑫ 선택이 있으면 **이 요건만** 면제된다.
   */
  decedentOwnedOtherRightTypeAtDeath?: boolean;
  /**
   * §156의2⑥ 단서 — 상속인과 피상속인이 상속개시 당시 **1세대**였는가.
   * true면 원칙적으로 「상속받은 조합원입주권」으로 보지 않는다
   * (주택 축 `HouseInfo.decedentSameHouseholdAtInheritance`와 같은 규약).
   */
  decedentSameHouseholdAtInheritance?: boolean;
  /**
   * 피상속인과 같은 세대였는지 **모르거나 답하지 않았다**(주택 축 `HouseInfo.decedentHouseholdUnconfirmed`와 같은 규약).
   * `decedentSameHouseholdAtInheritance`가 비어 있을 때만 의미 — 불성립 + 확인 필요로 읽는다(별도세대로 읽지 않는다).
   * ⚠️ 이 키가 없는 입력(직접 호출·구 저장분)은 종전대로 미제공 = 별도세대로 읽는다.
   */
  decedentHouseholdUnconfirmed?: boolean;
  /**
   * 같은 단서의 예외 — 동거봉양 합가로 2주택이 된 경우로서, 입주권은 **합치기 이전부터 보유하던 주택이
   * 조합원입주권으로 전환**된 경우(§156의2⑥ 단서), 분양권은 **합치기 이전부터 보유하던 분양권**(§156의3④ 단서 — 전환 요건 없음).
   * `decedentSameHouseholdAtInheritance === true`일 때만 의미.
   */
  parentalCareMergeInheritedRight?: boolean;
  /**
   * 상속받은 **분양권** — 피상속인이 그 분양권을 취득한 날(`acquisitionDate`는 상속개시일).
   * 동일세대 상속이면 §89②·§104⑦의 2021.1.1. 적용례와 §156의3②·③ 기한(1년·3년)을 이 날로 본다
   * (재산세제과-1033 · 사전-2023-법규재산-0464 — `presale-right-definition-date.ts`). 별도세대면 상속개시일 그대로 + 확인 필요.
   */
  decedentAcquisitionDate?: Date;
  /**
   * 상속받은 **조합원입주권**의 상속개시일 — `type === "redevelopment_right"` && `isInherited` 행 전용(결정 #8).
   * §156의2⑥·⑦ 후단의 일반주택 요건 「상속개시 당시 보유한 주택」을 **날짜로 판정**하는 데만 쓴다(§162①5호 — 상속 자산의
   * 취득시기는 상속이 개시된 날). 입주권 행의 `acquisitionDate`는 취득 경위에 따라 기존주택 취득일·인가일·승계일이라
   * 상속개시일이 보장되지 않아 칸을 따로 둔다. 분양권 행은 `acquisitionDate`가 상속개시일이라 이 필드를 쓰지 않는다.
   * ⚠️ 보유 판정 전용이다 — 이 날로 §156의2③ 타이밍의 기산일을 바꾸지 않는다(별건).
   */
  inheritedDate?: Date;
}

/** 다주택 중과세 판정 입력 */
/**
 * 다주택 중과 한시 유예 조건부 판정 입력 — §167의3①12의2 가·나·다목 (2026.5.9 양도분까지 가목,
 * 이후 양도분은 나·다목 계약·허가 요건). 미제공 시 suspended_until 날짜 기준 blanket 판정.
 * 제공 시 checkGracePeriodExemption()이 가목 우선 게이트 후 나·다목 정밀 조건 판정.
 * (엔진 입력·TransferTaxInput·폼 변환에서 공유 — 폼 계층은 Date 대신 string 사용.)
 */
export interface MultiHouseGracePeriodInput {
  /** 매매계약 체결일 — 나목4)·다목1) 기산일(계약일부터 4/6개월 판정) */
  contractDate: Date;
  /**
   * 주택부수토지가 부동산거래신고법 §11 토지거래허가 "대상"인지 — 나목(true)/다목(false) 분기.
   * true = 나목(허가신청·허가·계약금 4요건), false = 다목(계약·계약금 2요건).
   */
  isLandPermitTarget?: boolean;
  /** 나목1) 토지거래허가 신청일 — ≤ 2026-05-09 필요 */
  permitApplicationDate?: Date;
  /** 나목2) 허가 수령 여부 */
  permitGranted?: boolean;
  /** 나목3)·다목1) 공통 — 계약금 수령 증빙 확인 (자기확인) */
  depositReceiptConfirmed?: boolean;
  /**
   * @deprecated regionCode 명단 판정(transitionExemptionMonths)으로 대체 — G6 해소.
   * 판정 미사용, 하위호환만 유지.
   */
  areaDesignatedDate?: Date;
  /**
   * @deprecated 확정 시행령 나·다목 원문에 근거 없음(G3 — 임차인 조항 전무). 판정 미사용.
   */
  isLandPermitArea?: boolean;
  /** @deprecated G3 — 판정 미사용 */
  hasTenantInResidence?: boolean;
}

/**
 * §167의10①15호(·§167의3①13호) ① 요소로 인정되는 §155 의제 근거.
 * 값이 곧 표시 라벨의 키다 — 어느 항으로 의제가 성립했는지 결과에 남긴다.
 */
export type DeemedOneHouseBasis =
  | "temporary_two_house"
  | "rural_house"
  /** §155⑤ 혼인 합가 — `resolveMergeDeeming` */
  | "marriage_merge"
  /** §155④ 동거봉양 합가 — `resolveMergeDeeming` */
  | "parental_care_merge"
  /** F-1 — §155①+⑤ 중첩(3주택) — `resolveMergeOverlapDeeming` */
  | "marriage_merge_overlap"
  /** F-1 — §155①+④ 중첩(3주택) — `resolveMergeOverlapDeeming` */
  | "parental_care_merge_overlap"
  /**
   * D4 — 혼인·동거봉양 이중 합가로 3주택(서면인터넷방문상담4팀-598 · 역순은 대칭) — `resolveDoubleMergeDeeming`.
   * 영 §167의3①13호 「제155조 … 에 따라 … 1세대 1주택으로 보아 제154조제1항이 적용되는 주택」(사용자 결정 2026-10-09).
   */
  | "double_merge"
  /** E-14 — §155②③ 상속주택 + 일반주택 → 일반주택 1주택 의제 — `resolveSurchargeDeemedOneHouse` */
  | "inherited_general_house"
  /** E-14c — §155⑳ 장기임대주택 + 거주주택 → 거주주택 1주택 의제(시나리오 A) — `resolveSurchargeDeemedOneHouse` */
  | "long_term_rental_residence"
  /** E-14a — 조특법 감면주택을 「소유주택으로 보지 아니」해 양도 주택만 남는 경우 — `resolveSurchargeDeemedOneHouse` */
  | "special_act_house_exclusion"
  /**
   * #16(G8-3) — §155⑥ 문화유산 주택 + 일반주택 1주택 의제. §155②③ 상속주택·조특법 제외로 2주택이 된 세대에만 선다
   * (단독 2주택은 종전대로 §167의3①6호·§167의10①10호) — `resolveSurchargeDeemedOneHouse`.
   */
  | "cultural_heritage_house"
  /**
   * #16(G8-3) — §155⑧ 수도권 밖 부득이 주택 + 일반주택 1주택 의제. 위와 같은 조건(제외로 2주택이 된 세대에만) —
   * 단독 2주택은 종전대로 §167의10①4호 슬롯(`unavoidableOutsideCapitalHouse`)이 받는다.
   */
  | "unavoidable_outside_capital_house"
  /** E-14c — §156의2(주택 + 조합원입주권) 예외 충족 → 1세대1주택 의제 — `resolveSurchargeDeemedOneHouse` */
  | "house_with_redevelopment_right"
  /** E-14c — §156의3(주택 + 분양권) 예외 충족 → 1세대1주택 의제 — `resolveSurchargeDeemedOneHouse` */
  | "house_with_presale_right";

export interface MultiHouseSurchargeInput {
  /** 세대 보유 전체 주택 목록 */
  houses: HouseInfo[];
  /** 양도 대상 주택 ID */
  sellingHouseId: string;
  /** 양도일 */
  transferDate: Date;
  /**
   * 1세대 여부 — MHS2612-MS-80.
   *
   * 단건 중과 엔진(`determineMultiHouseSurcharge`)은 이 값을 읽지 않는다. 1세대 게이트는 호출부가 만든 선판정 슬롯에 반영돼 들어온다.
   * 아래는 확인한 위치이고 전부라고 단정하지 않는다.
   * - `one-house/merge-deeming.ts` `resolveDeemedOneHouseBy155` (§155 의제 · 구 5·6호 합가)
   * - `transfer-tax-89-2-exclusion.ts` `resolveArticle89Clause2` (1세대가 아니면 `not_applicable` → §156의2·§156의3 권리 의제가 서지 않는다 — §167의11①13호 · §167의4③7호 · 구 §167의11①1호)
   * - `transfer-tax-surcharge-house-set.ts` (§155⑳)
   * - `transfer-tax-house-exclusion-step.ts` (상속 · 문화유산 · 조특법)
   * - `data/surcharge-old-clauses-era.ts` `qualifiesOldClause8TemporaryTwoHouse` (구 8호)
   *
   * 구 §167의11①6·7호(주택 1 + 권리 1 합가, 2023.2.28. 전 — `resolveOldMergeRightClause`)에는 1세대 게이트가 없다. 1세대가 아니어도 이 호의 배제가 선다.
   *
   * 이 값을 읽는 곳은 두 군데다.
   * - 겸용 경로: `MixedUseAssetInput.multiHouse` 운반체를 거친다.
   * - 판정 메뉴 `multi-house-surcharge-narrative.ts`: 간이 판정의 S1 민감도 게이트와, 설명문의 1세대 반사실 판정(1세대가 아니고 중과일 때만 1세대로 다시 판정 — MS-43).
   *
   * 필드를 지우려면 겸용 운반체와 키 가드(`mixed-use-asset-input.ts`)를 함께 고쳐야 한다.
   */
  isOneHousehold: boolean;
  /**
   * §155 1세대1주택 **의제 성립** 여부 — 영 §167의10①15호(·§167의3①13호) ① 요소.
   *
   * 15호는 「§155 … 1세대1주택으로 보아 §154①이 적용되는 주택으로서 **같은 항의 요건을 모두
   * 충족**하는 주택」이라는 **2요소** 판정이다. ②(§154① 충족)는
   * `sellingHouseMeetsOneHouseRequirements`가 담당한다.
   *
   * ⚠️ **①을 이 엔진이 재판정하지 않는다.** 종전에는 `{previousHouseId, newHouseId}`를 받아
   * §155① 처분기한을 자체 재구현했고, 그 기한이 비과세 정본과 달라
   * 「비과세 O / 중과배제 X」 모순을 만들었다(계획서 F-2). caller가 §155① 정본
   * (`judgeTemporaryTwoHouseTiming` + `resolveTemporaryTwoHouseDeadlineYears`) 결과를 주입한다.
   *
   * 값은 의제 근거 항이다. ⑦(농어촌)·①(일시적 2주택)·④⑤(합가)·②③(상속, E-14)·⑳(거주주택, E-14c)·
   * 조특법 감면주택(E-14a)·§156의2·§156의3(E-14c — 이 둘은 15호가 아니라 §167의11①13호·§167의4③7호)을 채운다.
   * 어느 호로 배제되는지는 주택·권리 수와 양도일로 `resolveDeemedSurchargeExclusion`이 정한다.
   */
  deemedOneHouseBy155?: DeemedOneHouseBasis;
  /**
   * 의제 근거 조문 **표시용** — 조특법 감면주택(`special_act_house_exclusion` — 예: 「조특법 §99의2②」)과
   * §156의2·§156의3(충족한 예외 항 — 예: 「소득세법 시행령 §156의2 ③」)만 채운다. 판정에는 쓰지 않는다.
   * SR1225-04 — 일시적 2주택(`temporary_two_house`)도 신규 주택의 권리 취득 타이밍으로 섰으면 그 조문을 채운다(배제 사유 표기 + 확인 필요 고지).
   */
  deemedOneHouseSource?: string;
  /**
   * 의제가 §155②③ 상속주택 제외에 기대어 섰는가 — ⑦·⑥·⑧ 2중첩(#16). 판정에는 쓰지 않고 `true`일 때 중과 상세에
   * 「2중첩 해석 미확보 — 확인 필요」(`one-house/overlap-notice.ts`)를 싣는다.
   */
  deemedRestsOnInheritedExclusion?: boolean;
  /**
   * SR1225-61 — 혼인 합가 의제(`"marriage_merge"`)가 §155②③ 상속주택 제외에 기대어 섰는가. 배우자 주택을 차감한 뒤 2주택이 된 세대의 구 §167의10①13호 판정에 쓴다.
   * 위 `deemedRestsOnInheritedExclusion`(⑥·⑦·⑧ 2중첩 고지)과 다른 표지다 — 같이 켜면 농어촌주택용 고지가 함께 나간다.
   */
  mergeRestsOnInheritedExclusion?: boolean;
  /**
   * SR1225-45 — 의제(`deemedOneHouseBy155`)가 재고주택을 뺀 주택 수로 다시 판정해 섰는가. 판정에는 쓰지 않고 `true`이고 그 의제로 배제했을 때
   * 중과 상세에 확인 필요(`inventoryDeemedSurchargeNotice` — 근거 조문은 `deemedOneHouseSource`)를 싣는다. 중과 주택 수는 재고주택을 그대로 센다.
   */
  deemedRestsOnInventoryExclusion?: boolean;
  /**
   * 영 §167의10①**4호**「제155조제8항에 따른 수도권 밖에 소재하는 주택」.
   *
   * 15호(§155 의제)를 거치지 않고 **직접** 배제하는 별개 호라 슬롯을 따로 둔다.
   * caller가 §155⑧ 요건(2주택 · 해소일부터 3년 · 소재)을 판정해 주입한다.
   */
  unavoidableOutsideCapitalHouse?: boolean;
  /**
   * 구 영 §167의10①**8호**(2018.4.1. ~ 2023.2.27. 양도분) — 일시적 2주택 종전 주택(E-14e).
   *
   * 15호와 요건이 다르다(§154① · §155① 1년 · 조정대상지역 기한 없음 · 실제 소유 2주택). caller가
   * `qualifiesOldClause8TemporaryTwoHouse`(`data/surcharge-old-clauses-era.ts`)로 판정해 주입한다.
   * 그 기간에는 `deemedOneHouseBy155: "temporary_two_house"`가 서도 이 값만 본다.
   */
  oldClause8TemporaryTwoHouse?: boolean;
  /**
   * 구 영 §167의11①**1호**(2018.4.1. ~ 2023.2.27. 양도분) 인용 범위 — `house_with_*_right` 의제가
   * §156의2③·④ 또는 §156의3②·③에서 **직접**(⑦⑩⑪ 준용 아님) 섰는가(E-14f). 미제공은 `false`.
   */
  rightDeemingCitedByOldClause1?: boolean;
  /**
   * MHS2612-MS-12 — 이 입력의 `houses`에 STEP 0.5가 더한 §155⑳ 카드 임대 호의 행 id(`임대주택 N호`). 취득일이 양도일 자리값이라
   * 혼인 차감 창(§167의3⑨)이 「혼인 뒤 취득」 단서로 읽지 않고 혼인일 현재 보유로 센다 — 카드 호는 「혼인한 날부터 양도일까지 새로 취득한
   * 주택」 응답(`marriageMerge.newAcquisitionSinceMarriage`)이 덮는다(「예」·「모름」·미응답이면 응답 사유로 창이 닫힌다).
   */
  cardRentalHouseIds?: readonly string[];
  /** 혼인합가 정보 */
  marriageMerge?: {
    marriageDate: Date;
    /**
     * MHS2612-MS-15 — 혼인한 날부터 양도일까지 새로 취득한 주택·분양권·입주권이 있는가(처분한 것 포함, 명부에 적은 것은 제외한 응답).
     * 「예」면 §167의3⑨·§167의4⑤ 단서로 차감하지 않는다. 「모름」·미제공은 차감하지 않고 결론을 가를 때 확인 필요.
     */
    newAcquisitionSinceMarriage?: "yes" | "no" | "unknown";
    /**
     * MHS2612-MS-15 — ④가 명부에서 뺀 「같은 날 먼저 양도」 행 중 혼인일 < 취득일 < 양도일인 것의 취득일.
     * 엔진은 이것을 주택 단서 행(`new_acquisition_in_roster`)으로 본다.
     */
    sameDayPriorAcquisitionDates?: Date[];
  };
  /**
   * 반사실 재계산 전용 엔진 내부 옵션(MHS2612-MS-14) — ⑫ 입력 스키마·⑭ Route 매핑에는 없어 외부 입력으로 닿지 않는다.
   * `includeUnknownOrigin`: 혼인 먼저 이중 합가에서 합가 전 보유자를 모르는 행·권리를 혼인일 현재 세대로 넣는다.
   */
  counterfactual?: { includeUnknownOrigin?: boolean };
  /**
   * §154① 보유·거주 요건 충족 여부 (양도 주택) — §155⑤ 1세대1주택 의제 중과배제(배제2) 게이트.
   * 파이프라인이 precompute(transfer-tax.ts). 미제공 시 충족 간주(직접 호출 하위호환).
   */
  sellingHouseMeetsOneHouseRequirements?: boolean;
  /** 동거봉양 합가 정보 */
  parentalCareMerge?: {
    mergeDate: Date;
    /** 직계존속 연령 요건 선언(결정 #9) — `TransferTaxInput.parentalCareMerge.parentAge`와 같은 값 */
    parentAge?: ParentalCareParentAge;
  };
  /**
   * MHS2612-MS-09 — 합가 전 최초양도주택을 소유하던 사람이 합가 전에 무엇을 갖고 있었는지(`TransferTaxInput.mergedHouseholdFirstHouse`와 같은 값).
   * 구 §167의11①6·7호(2023.2.28. 전 · 주택 1 + 권리 1)가 「각자 1주택 또는 1권리」 구성을 읽는다 — 미선택은 「모름」(불성립 + 확인 필요).
   * 표 ⑤ 행별 간이 판정(`multi-house-surcharge-narrative.ts`)에는 일부러 넘기지 않는다(양도 주택 한 채에 묶인 사실).
   */
  mergedHouseholdFirstHouse?: MergedHouseholdFirstHouse;
  /** 세대 보유 분양권/입주권 목록 */
  presaleRights: PresaleRight[];
  /**
   * 한시 유예 조건부 판정 데이터 (2022.5.10 ~ 2026.5.9).
   * 미제공 시 suspended_until 날짜 기준으로만 판단 (기존 동작 유지).
   * 제공 시 계약일(조건A) + 잔금기한(조건B) + 토지허가구역(조건C) 종합 판정.
   */
  gracePeriod?: MultiHouseGracePeriodInput;
}

/** 혼인 배우자 차감 경로 — §167의3⑨(법 §104⑦3호 축, 주택만) / §167의4⑤(4호 축, 주택+권리) */
export type MarriageSubtractionPath = "house_only" | "house_and_right";

/** MHS2612-MS-14·MS-55 — 혼인 배우자 차감 창 상태 echo */
export type MarriageSubtractionStatus =
  | { state: "open"; path: MarriageSubtractionPath; subtractedHouseIds: string[]; subtractedRightIds: string[] }
  | {
      state: "closed";
      path: MarriageSubtractionPath;
      reasons: Array<
        | "five_years_elapsed"
        | "marriage_date_count_under_3"
        | "origin_unknown"
        | "new_acquisition_in_roster"
        | "declared_new_acquisition"
        | "new_acquisition_unanswered"
      >;
      /** 혼인일(당일 포함) 현재 수 — 기본 경로의 축 기준 */
      marriageDateCount?: number;
      provisoRows?: Array<{
        id: string;
        kind: "house" | "right";
        acquisitionDate: string;
        /** 엔진 명부 행 / ④가 명부에서 뺀 「같은 날 먼저 양도」 행(MHS2612-MS-15) */
        source: "roster" | "same_day_prior_transfer";
        preMergeOfSecondSide?: boolean;
      }>;
      /** 합가 전 보유자를 몰라 혼인일 현재 수에 넣지 못한 주택·권리 id */
      originUnknownIds?: string[];
      /** 혼인 먼저 이중 합가 — 혼인일 현재 보유했다가 양도 전에 처분한 주택·권리는 명부에 없어 세지 못한다 */
      marriageFirstDoubleMerge?: boolean;
      /** ⑤ 차감 뒤 3 미만이지만 주택만 센 수가 3 이상이라 3호 축(⑨)으로 결론을 정했다 */
      houseAxisGoverned?: { houseCount: number; combinedAfterSubtraction: number };
      /** 응답 기반 사유일 때 — 새 취득 응답이 「모름」 */
      answer?: "unknown";
      /** 응답 기반 사유일 때만 — 반사실(응답·모르는 사실을 차감 쪽으로 바꿈)로 결론이 갈리는가. 래퍼가 채운다 */
      answerDecides?: boolean;
    };

/** 산정에서 제외된 주택과 사유 */
export interface ExcludedHouse {
  houseId: string;
  reason:
    | "inherited_5years"
    | "co_inherited_minor_share"      // §167의3②2호 공동상속 소수지분 (기간 제한 없음)
    | "long_term_rental"              // 장기임대 (boolean 또는 유형 검증 통과)
    | "low_price_non_capital"         // legacy: regionCriteria 미제공 + non_capital
    | "low_price_local_300"           // VALUE 지역 양도 공시가 3억 이하
    | "unsold_housing"
    | "officetel_pre2022"
    | "small_new_house"               // ⑬ 소형 신축/미분양 특례
    | "population_decline_second_home" // ⑭ 인구감소지역 세컨드홈 특례
    | "spouse_marriage_subtraction";  // #2a §167의3⑨ 혼인 5년내 배우자 주택수 차감 (3주택)
  detail: string;
}

/** 중과세 배제 사유 */
export interface ExclusionReason {
  type:
    | "temporary_two_house"
    | "marriage_merge"
    | "parental_care_merge"
    | "pre_designation_contract"    // ⑪ 공고일 이전 매매계약
    | "only_one_remaining"          // ⑩ 배제 후 유일한 1주택 (3주택+)
    | "mortgage_execution_3years"   // ⑧ 저당권 실행 3년 이내
    | "employee_housing_10years"    // ④ 사원용 주택 10년 이상
    | "tax_special_exemption"       // ⑤ 조특법 특례
    | "cultural_heritage"           // ⑥ 문화재
    | "daycare_center_5years"       // ⑨ 어린이집 5년 이상
    | "tax_incentive_rental"        // ③ 조특법 감면 임대주택
    | "small_new_house"            // ⑬ 소형 신축/미분양 (중과배제)
    | "population_decline_second_home" // 양도 주택 자체가 §167의3①12호 다·라목 세컨드홈 (2주택 §167의10①12호 등 준용)
    | "low_price_local_house"       // 양도 주택 자체가 §167의3①1호 지방 3억 이하 (2주택 §167의10①1호 · 권리 §167의11①3호·§167의4③1호)
    | "unavoidable_reason_two_house" // ③ 2주택 취학·근무·질병 부득이한 사유 (소령 §167-10 ③)
    | "unavoidable_outside_capital" // ④ §155⑧ 수도권 밖 부득이 주택 (소령 §167-10 ① 4호)
    | "rural_house"                 // §155⑦ 농어촌주택 의제 (소령 §167-10 ① 15호)
    | "low_price_two_house"        // ⑩ 2주택 기준시가 1억 이하 소형 (소령 §167-10 ⑩)
    | "litigation_housing_two_house" // ⑦ 2주택 소송 취득/진행 중 주택 (소령 §167의10①7호)
    | "co_inherited_minor_share_house" // 양도 주택 자체가 공동상속주택 소수지분 — 영 §167의3②2호(2주택 §167의10②·1+1 §167의11③·합 3+ §167의4④ 준용) · MHS2612-COINH
    | "inherited_house_5years"      // 양도 주택 자체가 §155② 상속주택 5년 이내 (§167의3①7호 · 2주택 §167의10①2호) — D16
    | "long_term_rental_house"      // 양도 주택 자체가 장기임대주택 (§167의3①2호 · 2주택 §167의10①2호) — D16
    | "only_general_two_house"      // 2주택 — 다른 주택이 1~7호라 1주택만 소유 (§167의10①10호) — D16
    | "inherited_general_house"     // §155②③ 상속주택 보유 일반주택 1주택 의제 (§167의10①15호 · 구 13호) — E-14
    | "long_term_rental_residence"  // §155⑳ 장기임대주택 보유 거주주택 1주택 의제 (§167의10①15호 · 구 14호 · 3주택+ §167의3①13호) — E-14c
    | "special_act_house_exclusion" // 조특법 감면주택 소유주택 제외 → 1주택 의제 (§167의10①15호) — E-14a
    | "cultural_heritage_house"     // §155⑥ 문화유산 주택 + 일반주택 1주택 의제 — 상속·조특법 제외로 2주택이 된 세대 (§167의10①15호 · 3주택+ §167의3①13호) — #16
    | "unavoidable_outside_capital_house" // §155⑧ 수도권 밖 부득이 주택 + 일반주택 1주택 의제 — 위와 같음 (§167의10①15호 · 3주택+ §167의3①13호) — #16
    | "right_holding_one_house"     // §156의2·§156의3 1세대1주택 의제 (§167의11①13호 · 합 3 이상 §167의4③7호) — E-14c
    | "long_holding_10y_until_2020_06_30"; // 보유 10년 이상 · 2019.12.17.~2020.6.30. 양도 (§167의3①12호 등 · 2020.2.11. 신설) — E-14j
  detail: string;
}

/** 다주택 중과세 판정 결과 */
export interface MultiHouseSurchargeResult {
  /** 산정 후 유효 주택 수 (분양권 포함, 배제 주택 제외) */
  effectiveHouseCount: number;
  /** 단순 합계 주택 수 (배제 전) */
  rawHouseCount: number;
  /** 산정에서 제외된 주택 목록 */
  excludedHouses: ExcludedHouse[];
  /** 양도일 기준 조정대상지역 여부 */
  isRegulatedAtTransfer: boolean;
  /** 중과세 실제 적용 여부 (유예·배제 시 false) */
  surchargeApplicable: boolean;
  /** 이론적 중과 유형 */
  surchargeType: "multi_house_2" | "multi_house_3plus" | "none";
  /** 중과세 한시 유예 중 여부 */
  isSurchargeSuspended: boolean;
  /**
   * 한시 유예 근거 목 — §167의3①12의2 가목(a)/나목(na)/다목(da). isSurchargeSuspended === true일 때만 유의미.
   */
  surchargeSuspensionBasis?: "a" | "na" | "da";
  /** 나·다목 유예 시 계산된 양도 기한(절대기한 반영). isSurchargeSuspended === true + basis가 na/da일 때만 유의미. */
  surchargeSuspensionDeadline?: Date;
  /** 한시 유예 근거 호(`surchargeTransitionClause` — 세대의 주택·권리 수로 고른 호) — isSurchargeSuspended === true일 때만 (표시 전용 echo) */
  surchargeSuspensionClause?: string;
  /**
   * 부칙 §9270호 §14① — 2009.3.16~2012.12.31 취득 주택 세율 중과배제(조정지역 다주택이어도 기본세율).
   * true여도 surchargeType·isSurchargeSuspended는 유지 → §95² 장기보유특별공제 배제는 존속(세율만 배제).
   * 근거: 기재부 재산세제과-1422(2023.12.26.) · 서울행정법원 2024구단72950(국승).
   */
  rateSurchargeStatutoryExcluded?: boolean;
  /** 중과 배제 사유 목록 */
  exclusionReasons: ExclusionReason[];
  /** 경고 메시지 */
  warnings: string[];
  /**
   * ⑩번 "배제 후 유일한 1주택" 판정 상세.
   * 3주택+ 중과배제 시 표시.
   */
  onlyOneRemainingDetail?: {
    totalEffective: number;
    otherHousesExcluded: Array<{ houseId: string; reason: string }>;
  };
  /** #2b 산정에서 차감된 분양권/입주권 (혼인 §167의4⑤ 배우자 보유 차감). 미차감 시 빈 배열. */
  excludedPresaleRights?: Array<{ id: string; reason: "spouse_marriage_subtraction" }>;
  /**
   * [echo] MHS2612-MS-14·MS-55 — 혼인 배우자 차감 창의 열림·닫힘과 사유. 혼인이 있고 양도일 현재 수가 3 이상일 때만 싣는다(3주택 전용).
   * 세액 불변 — 설명문·계산기 카드가 같은 문장을 쓴다(`marriageSubtractionStatusSentences`).
   */
  marriageSubtractionStatus?: MarriageSubtractionStatus;
  /**
   * [echo] MHS2612-MS-12·MS-45 — 중과 판정 주택 집합에 STEP 0.5가 더한 §155⑳ 장기임대주택 카드의 임대 호 행 id(`임대주택 N호`).
   * 표에는 행이 없다(입력 명부가 아니다). 설명문·요약 줄·계산기 카드가 출처를 밝히는 데 쓴다. 더한 호가 없으면 싣지 않는다. 세액 불변.
   */
  cardRentalHouseIds?: string[];
  /**
   * [echo] 주택 수에 산입된 조합원입주권·분양권 수 — Step 4 이후 산정값(`isPresaleRightCounted` − ⑨ 차감분) 그대로. 0이면 싣지 않는다.
   * 중과 유형이 정해진 반환(Step 7)에만 싣는다 — 신고서 ③ «주택과 조합원입주권 또는 분양권» 코드 표시 전용(R-c10-04). 세액 불변.
   */
  countedRightCount?: number;
  /**
   * [echo] MHS2612-MS-38 — 양도 주택 **자체**가 1호(지방 기준시가 3억 이하)일 때 세대 구성·양도일로 고른 근거 — Step 4(비조정)·Step 4.5 반환에만.
   * 설명문 ②③ basis와 엔진 detail 괄호가 같은 값을 읽는다. Step 3(주택 수 1 이하)에는 싣지 않는다. 세액 불변.
   */
  lowPriceSelfBasis?: string;
  /**
   * [echo] MHS2612-MS-16·MS-24 — 12의2(한시 유예 보유 2년)·구 12호(10년 보유 배제) 「법 §95④ 보유기간」 기산일이 행 취득일과 다를 때(kind ≠ `acquisition`)
   * 양도일이 그 호의 창 안일 때만 싣는다. 세액 불변 — `provision`은 어느 호의 기산인지다(화면 문구를 호별로 가른다).
   */
  holdingStart?: {
    kind:
      | "carryover_donor"
      | "redev_successor_completion"
      | "redev_land_completion"
      | "redev_land_household_building"
      | "original_member_house"
      | "share"
      | "inheritance";
    startDate: Date;
    rowAcquisitionDate: Date;
    provision: "12의2" | "12";
  };
  /**
   * [echo] MHS2612-MS-20 (O-37) — 위기 취득 특례 판정일이 행 취득일과 다른 행의 근거. 재개발 kind(`redev_*`)는 창 안팎과 무관하게 늘,
   * `original_member_house`·`self_rebuild_house`(SR1225-144)는 판정일 ≠ 행 취득일일 때(블록·명부 모델)만 싣는다. 세액 불변.
   * 날짜는 `YYYY-MM-DD`이고 창 판정은 엔진이 `rowAcquisitionInWindow`·`excluded`로 미리 낸다 — 화면이 JSON 왕복 뒤 날짜를 비교하지 않는다.
   */
  crisisAcquisition?: {
    kind: "redev_successor_completion" | "redev_land_completion" | "original_member_house" | "self_rebuild_house";
    date: string;
    rowAcquisitionDate: string;
    rowAcquisitionInWindow: boolean;
    excluded: boolean;
  };
  /**
   * [echo] 위기 취득 특례(부칙 제14조①) 취득 경위 배제 — 양도 주택의 위기 취득 판정일이 2009.3.16.~2012.12.31. 안이고 조정대상지역인데도
   * 취득 경위(같은 세대원으로부터 증여·상속 · 2009.3.15. 이전 소유 상가 원조합원)가 특례 세율(`rateSurchargeStatutoryExcluded`)을 막았을 때만 싣는다.
   * 이 echo가 있으면 `rateSurchargeStatutoryExcluded`는 싣지 않는다(세율 가산 · §95② 장기보유특별공제 배제 모두 중과 대상 그대로). 세액 결정은 이 echo가 아니라 판정이 한다.
   *  - kind: same_household_inheritance(집행기준 104-0-10 상속) · same_household_gift(104-0-10 증여) · original_member_shop(104-0-9)
   *  - confirmed: true = 입력으로 확정 · false = 모름(피상속인·증여자 세대 모름 · 상가 취득일을 입력으로 알 수 없음) — 안내문이 모름 문장을 더한다
   *  - date: 판정일(YYYY-MM-DD) — 화면이 날짜를 다시 비교하지 않는다
   */
  crisisOriginBar?: {
    kind: "same_household_inheritance" | "same_household_gift" | "original_member_shop";
    confirmed: boolean;
    date: string;
  };
}

// ============================================================
// DB 파싱용 규칙 데이터 타입
// ============================================================

/**
 * DB transfer:special:house_count_exclusion 에서 파싱된 주택 수 산정 규칙.
 *
 * ⛔ `rentalHousingExempt`를 **되살리지 말 것** (2026-09-22 제거). D16(`60225941`)이 종전
 *   `countEffectiveHouses`의 「배제 2: 장기임대 등록주택 (말소 전)」 블록을 옮길 때 그 게이트를
 *   **함께 옮기지 않아** 프로덕션 소비처가 0건이 됐다. 값은 seed에서 항상 `true`였으므로
 *   동작 변화는 없었지만, DB에서 `false`로 바꿔도 아무 일이 없는 **침묵 no-op 노브**였다.
 *   장기임대 배제 판정의 정본은 `isSurchargeExemptRental` →
 *   `isLongTermRentalHousingExempt`(§167의3①2호 본문·각 목)이다.
 *
 * ⛔ `inheritedHouseYears`도 **되살리지 말 것** (2026-09-22 제거). 같은 D16에서 같은 방식으로
 *   끊긴 형제 고아다 — 엔진은 `INHERITED_HOUSE_SURCHARGE_YEARS`
 *   (`multi-house-surcharge-count.ts`)를 쓰고 DB 값을 읽지 않는다.
 *   §167의3①7호 「상속받은 날부터 **5년**이 경과하지 아니한 경우」는 시행령이 정한 수치이고,
 *   이 규칙 객체 자체가 **optional**이라(`houseCountExclusionRules?`) DB 키가 없으면
 *   `undefined`가 된다 — 세액을 가르는 수치를 그런 경로에 두면 안 된다.
 */
export interface HouseCountExclusionRules {
  type: "house_count_exclusion";
  /** 저가주택 공시가격 한도 */
  lowPriceThreshold: {
    capital: number | null;    // null = 수도권(REGION) 저가 배제 없음
    non_capital: number;       // 지방(VALUE) 기준시가 배제 한도 (§167의3①1호 = 300_000_000)
    local?: number;            // 선택적 override (미제공 시 non_capital 사용)
  };
  /** 분양권 주택 수 산정 시작일 */
  presaleRightStartDate: string; // "2021-01-01"
  /**
   * @deprecated 엔진이 읽지 않는다(F-11) — 양도세에는 주거용 오피스텔 「산정 시작일」 경과규정이 없다
   * (심사-양도-2020-0038 · 조심-2023-서-10142). DB 세율 데이터 호환을 위해 필드만 남긴다.
   */
  officetelStartDate: string;    // "2022-01-01"
}

export interface RegulatedAreaDesignation {
  designatedDate: string;
  releasedDate: string | null;
}

export interface RegulatedAreaInfo {
  code: string;
  name: string;
  designations: RegulatedAreaDesignation[];
}

export interface RegulatedAreaHistory {
  type: "regulated_area_history";
  regions: RegulatedAreaInfo[];
}
