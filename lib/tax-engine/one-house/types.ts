/**
 * 1세대1주택 비과세 **공유 판정 엔진** — 타입 (P2)
 *
 * 계획서 `docs/00-pm/one-house-exemption-automation.plan.md` §5.1 ·
 * 엔진 설계 `docs/02-design/features/one-house-exemption-automation.engine.design.md`.
 *
 * D-1 「화면은 나누고 엔진은 하나」 — 판정 메뉴(P4)와 양도세 계산기가 **같은 함수**를 부른다.
 * 그러려면 판정에 필요한 사실이 `TransferTaxInput`이라는 계산기 전용 타입과 **분리**돼야 한다.
 *
 * 🔴 이 파일의 핵심은 `OneHouseJudgeInput`이다 — 판정 서브트리(`checkExemption` ·
 *    `checkExemptionCore` · `resolveArticle89Clause2` · 요건 술어부)가 **실제로 읽는 필드의
 *    전수 목록**이고, 컴파일러가 그 목록을 강제한다. 서브트리가 새 필드를 읽으면 이 Pick에
 *    없어서 `tsc`가 막고, 이 Pick에 추가하면 어댑터(`judge.ts`)의 키 커버리지 가드가 막는다.
 *    ⇒ 「판정 메뉴가 넘기는 사실만으로 계산기와 같은 판정이 나온다」가 **유지되는 불변식**이 된다.
 *
 * ⚠️ 이 불변식은 **직접 읽기만** 막는다. `OneHouseJudgeInput`을 **다른 필드를 읽는 함수**(예: `redevelopment`를 읽는
 *    `resolveInheritedHouseExclusionFromInput`)에 그대로 넘기는 간접 읽기는 tsc가 못 잡는다(S07-11 실측).
 *    그런 정본 결과는 STEP 0.95가 낸 echo(`inheritedHouseExclusionDetail`)로 받는다 — 서브트리가 다시 부르지 않는다.
 */
import type { FinalOneHouseRestartEcho } from "./final-house-restart";
import type { ParentalCareParentAge, TransferTaxInput } from "../types/transfer.types";
import type { HouseInfo, PresaleRight } from "../types/multi-house-surcharge.types";
import type { Article89Clause2Result } from "../transfer-tax-89-2-exclusion";

/**
 * 판정 서브트리가 읽는 `TransferTaxInput` 필드 — **전수**.
 *
 * 도출 방법은 추측이 아니라 **컴파일러**다: `checkExemption`·`checkExemptionCore`의 매개변수를
 * 이 타입으로 좁힌 뒤 `tsc`가 더 이상 오류를 내지 않을 때까지 채웠다. 서브트리가 호출하는
 * 요건 술어부의 narrowing 타입(`DeemedOneHouseReqInput`·`ExemptionReqInput`·
 * `Article89Clause2Input`)도 이 타입을 인자로 받으므로 그쪽 요구 필드까지 함께 강제된다.
 *
 * ⚠️ 전부 optional 필드라 **누락은 `tsc`가 못 잡는다** — 그래서 `judge.ts`에 키 커버리지
 *    가드(`satisfies` + `Exclude<…> extends never`)를 따로 건다
 *    (`feedback_satisfies_preserves_keys_annotation_kills_guard`).
 */
export type OneHouseJudgeInput = Pick<
  TransferTaxInput,
  // ── 양도 대상 자산 ──
  | "propertyType"
  | "acquisitionDate"
  | "transferDate"
  | "transferPrice"
  | "totalPropertyTransferPrice"
  | "burdenedGiftDenominator"
  | "isUnregistered"
  | "acquisitionCause"
  | "nonHousingToHousingConversion"
  | "oneHouseUnitRole"
  | "appurtenantHouseVerdict"
  // ── 부수토지 카드의 거주요건 사실(`appurtenantCardExclusionCause`) — 왕복에서 빠지면 카드 비과세 판정만 다른 날짜·개월을 읽는다 ──
  | "actualAcquisitionDates"
  | "landWasRegulatedAtAcquisition"
  | "landHoldingResidenceMonths"
  | "landRequirementResidenceMonths"
  | "landSameHousehold"
  | "transferType"
  // ── 세대 ──
  | "isOneHousehold"
  | "householdHousingCount"
  | "marriageMerge"
  | "parentalCareMerge"
  | "isFirstTransferredInMerge"
  // ── 거주·지역 ──
  | "residencePeriodMonths"
  | "residenceIntervals"
  | "residenceTransitionAcquisitionDate"
  | "isRegulatedArea"
  | "wasRegulatedAtAcquisition"
  | "regionCode"
  | "regionInDesignatedDistrict"
  // ── 상속 ──
  | "decedentSameHouseholdBeforeInheritance"
  | "decedentCohabitationResidenceMonths"
  | "decedentCohabitationHoldingStartDate"
  | "selfRebuiltHouse"
  | "generalHouseGiftedFromDecedentWithin2yr"
  | "generalHouseGiftDate"
  | "generalHouseRightAtInheritance"
  // ── §154① 단서 · §155 각 항 특례 사실 ──
  | "oneHouseExemptionProviso"
  | "temporaryTwoHouse"
  | "ruralHouse"
  | "unavoidableOutsideCapitalHouse"
  | "culturalHeritageHouse"
  | "culturalHeritageHouseId"
  // ── §155의2 · §155의3 (P3) ──
  | "longTermMortgageHouse"
  | "winWinRentalHouse"
  // ── §89② · §156의2 · §156의3 ──
  | "houses"
  | "presaleRights"
  | "undatedRightCount"
  | "sellingHouseId"
  | "knownHouseExclusionCount"
  | "inheritedHouseExclusionCount"
  | "inheritedHouseExclusionDetail"
  | "knownHouseExclusionHouseIds"
  | "popDecline71_2Unconfirmed"
  | "noMergeRosterInputPath"
  // 부담부증여 수증자의 세대 — 같은 세대·모름이면 §155④⑤ 의제가 서지 않는다
  | "doneeHousehold"
  // 혼인합가 1199(양쪽 2주택 이상) — 명부 밖 장기임대주택의 혼인 전 보유자(`rentalUnits[].mergeOrigin`)
  | "rentalHousingException"
  | "rentalResidenceUnmet"
  | "replacementHouse"
  | "rightThreeYearException"
  | "mergedHouseholdFirstHouse"
  | "inheritedRightChoiceWhenBothHeld"
  // ── §154⑤ 단서 최종 1주택 재기산 (OH-22) ──
  | "finalOneHouseRestart"
  // ── 보유 중 비거주 기간(보유기간 통산 제외 · §154⑧2호) — 판정 메뉴 전용 ──
  | "nonResidentHoldingPeriod"
  // ── 보유 중 주택 외 용도 사용 기간(보유기간 통산 제외 · 집행기준 89-154-24) — 판정 메뉴 전용 ──
  | "nonHousingUsePeriod"
  // ── §154① 보유 기산일 override — 토지 출자 원조합원 완공APT(사용승인일). 엔진이 채운다(G3-4) ──
  | "exemptionHoldingStartDate"
  // ── §154① 거주요건 입주권 전환 시점 예외 — 토지 출자 원조합원 완공APT. 엔진이 채운다(#12) ──
  | "residenceRightConversionDate"
  // ── 재개발 신축주택이 된 입주권의 취득일 — §156의2⑥ 신축주택 갈래. 엔진이 채운다(#12) ──
  | "newBuildRightAcquisitionDate"
  // ── 재개발 승계조합원 증여 승계의 세대 사실 상태 — 확인 필요 고지용. 엔진이 채운다 ──
  | "redevSuccessorGift"
  // ── 증여받은 주택의 증여자와 같은 세대 통산 사실 (결정 #33·#34·#38) ──
  | "giftHouseholdBasis"
>;

/**
 * 세대 구성 — **사용자 선언**(Q-3′). 엔진은 1세대 해당 여부를 판정하지 않는다.
 * 법 §88 6호·영 §152의3 요건 충족 여부는 사용자가 안내를 보고 스스로 판단해 입력한다.
 */
export type OneHouseholdInput = {
  /** 판정 기준일(=양도일) 현재 1세대 해당 여부 — 사용자 선언 */
  isOneHousehold: boolean;
  /**
   * 세대 보유 주택 수 스칼라 — **필수**.
   *
   * 현행 판정 서브트리는 주택 수를 이 스칼라로만 읽는다(`houses` 명부는 §89② 축에서만 쓴다).
   * optional로 두고 어댑터가 `?? 0`으로 채우면 **묵시 폴백**이 되어 판정이 조용히 달라진다
   * (CLAUDE.md 「자동 안분 fallback 금지 — 미입력은 검증 오류로 차단」).
   * ⇒ 판정 메뉴(P4)는 명부에서 **직접 도출해** 채운다(G-1 「명부가 정본」).
   */
  householdHousingCount: number;
  /** §155⑤ 혼인일 */
  marriageDate?: Date;
  /** §155④ 동거봉양 합가일 */
  parentalCareMergeDate?: Date;
  /** 동거봉양 합가일 현재 직계존속 연령 요건 선언(결정 #9) — 미선택 = 모름 */
  parentalCareParentAge?: ParentalCareParentAge;
  /** §155④⑤ 「먼저 양도하는 주택」 여부 */
  isFirstTransferredInMerge?: boolean;
};

/**
 * 1세대1주택 판정 **사실** — 판정 메뉴(P4)가 계산기에 넘기는 것이 이 객체다(D-3: 결과가 아니라 사실).
 *
 * `TransferTaxInput`의 부분집합이며 **필드명을 그대로 쓴다**(rename 금지 —
 * `feedback_rename_same_name_two_axes`). 예외는 `household`로 묶은 4필드뿐이고, 그 묶음은
 * 어댑터가 `marriageMerge{marriageDate}`·`parentalCareMerge{mergeDate}` 형태로 되돌린다.
 *
 * ⚠️ **설계 초안보다 넓다.** 초안 목록은 `acquisitionDate`·`acquisitionCause`·`isRegulatedArea`·
 *    `regionCode`·상속 동거 3필드·`nonHousingToHousingConversion`·부수토지 2필드를 빠뜨리고 있었다.
 *    그대로 판정 메뉴를 만들었다면 보유기간·거주요건·§155① 조정지역 기한이 **입력 없이 판정**돼
 *    계산기와 다른 답이 나왔을 것이다. 컴파일러 열거(`OneHouseJudgeInput`)로 드러났다.
 */
export type OneHouseFacts = {
  household: OneHouseholdInput;

  // ── 양도 대상 자산 ──
  propertyType: TransferTaxInput["propertyType"];
  acquisitionDate: Date;
  acquisitionCause?: TransferTaxInput["acquisitionCause"];
  isUnregistered: boolean;
  nonHousingToHousingConversion?: TransferTaxInput["nonHousingToHousingConversion"];
  /** 일괄양도에서 주택과 따로 입력된 부수토지 카드(F-13) — 짝 주택의 판정을 따른다. */
  oneHouseUnitRole?: TransferTaxInput["oneHouseUnitRole"];
  appurtenantHouseVerdict?: TransferTaxInput["appurtenantHouseVerdict"];
  actualAcquisitionDates?: TransferTaxInput["actualAcquisitionDates"];
  landWasRegulatedAtAcquisition?: boolean;
  landHoldingResidenceMonths?: number;
  landRequirementResidenceMonths?: number;
  landSameHousehold?: TransferTaxInput["landSameHousehold"];
  transferType?: TransferTaxInput["transferType"];

  // ── 거주·지역 ── (엔진이 필수로 읽는 축 — 묵시 폴백 금지)
  isRegulatedArea: boolean;
  wasRegulatedAtAcquisition: boolean;
  regionCode?: string;
  /** 소재 법정동이 「동 안 일부 지구만 조정대상지역」일 때 — 지정 지구 안인가(사용자 선언) */
  regionInDesignatedDistrict?: boolean;
  /** ⚠️ 사용자 입력이 아니다 — 이월과세(§97의2) 경로가 채우는 수증자 실제 취득일. */
  residenceTransitionAcquisitionDate?: Date;

  // ── 상속 ──
  decedentSameHouseholdBeforeInheritance?: boolean;
  decedentCohabitationResidenceMonths?: number;
  decedentCohabitationHoldingStartDate?: Date;
  selfRebuiltHouse?: TransferTaxInput["selfRebuiltHouse"];
  generalHouseGiftedFromDecedentWithin2yr?: boolean;
  /** OH-12c — 소급 2년 내 증여의 증여일(2018-02-13 부칙 게이트) */
  generalHouseGiftDate?: Date;
  /** OH-12 — 상속개시 후 취득 일반주택이 상속개시 당시 보유 권리의 신축주택인가 */
  generalHouseRightAtInheritance?: TransferTaxInput["generalHouseRightAtInheritance"];

  // ── §154① 단서 · §155 각 항 ──
  oneHouseExemptionProviso?: TransferTaxInput["oneHouseExemptionProviso"];
  temporaryTwoHouse?: TransferTaxInput["temporaryTwoHouse"];
  ruralHouse?: TransferTaxInput["ruralHouse"];
  unavoidableOutsideCapitalHouse?: TransferTaxInput["unavoidableOutsideCapitalHouse"];
  culturalHeritageHouse?: boolean;
  /** §155⑥1호 선언 행 id — 그 행이 이미 주택 수에서 빠졌으면 이 선언을 쓰지 않는다(NH-12). */
  culturalHeritageHouseId?: TransferTaxInput["culturalHeritageHouseId"];

  // ── §155의2 장기저당담보 · §155의3 상생임대 (P3) ──
  /** §155의2 — 계약 요건 + ③ 만기 전 양도 + 양도 주택이 담보주택인지 */
  longTermMortgageHouse?: TransferTaxInput["longTermMortgageHouse"];
  /** §155의3 — 상생임대차 요건 3호. **의제가 아니라 거주기간 제한 면제**다 */
  winWinRentalHouse?: TransferTaxInput["winWinRentalHouse"];

  // ── §89② · §156의2 · §156의3 ──
  houses?: HouseInfo[];
  presaleRights?: PresaleRight[];
  /** SR1225-36 — 개수만 받은 권리(§89② 예외 판정 불가 · 배제 + 확인 필요) */
  undatedRightCount?: TransferTaxInput["undatedRightCount"];
  sellingHouseId?: string;
  /** 비과세 판정용 주택수에서 이미 알려진 제외 건수 — §155④⑤ 합가 전 구성 판정의 echo(§155④⑤ 합가 계획서). */
  knownHouseExclusionCount?: TransferTaxInput["knownHouseExclusionCount"];
  /** 위 제외 중 §155②③ 상속주택 몫 — §155 특례 중첩 상한(세 특례 불허) echo. */
  inheritedHouseExclusionCount?: TransferTaxInput["inheritedHouseExclusionCount"];
  /** STEP 0.95 §155②③ 제외 정본 결과 echo — 판정 서브트리가 같은 판정을 다른 입력으로 다시 하지 않게 한다(S07-11). */
  inheritedHouseExclusionDetail?: TransferTaxInput["inheritedHouseExclusionDetail"];
  /** 위 제외 중 명부 행으로 특정된 몫(PR-3) — §155④⑤ 합가 전 구성 판정의 echo. */
  knownHouseExclusionHouseIds?: TransferTaxInput["knownHouseExclusionHouseIds"];
  popDecline71_2Unconfirmed?: TransferTaxInput["popDecline71_2Unconfirmed"];
  /** 명부 입력 경로가 없는 호출부(부담부증여) echo — §155④⑤ 합가 전 구성 판정(사용자 결정 2026-10-05). */
  noMergeRosterInputPath?: TransferTaxInput["noMergeRosterInputPath"];
  /** ⚠️ 사용자 입력이 아니다 — 부담부증여 수증자의 세대 echo(`donee-household.ts`). */
  doneeHousehold?: TransferTaxInput["doneeHousehold"];
  /** 혼인합가 1199 — 명부 밖 장기임대주택의 혼인 전 보유자(`merge-composition.ts` `marriageRentalSidesOf`). */
  rentalHousingException?: TransferTaxInput["rentalHousingException"];
  /** ⚠️ 사용자 입력이 아니다 — §155⑳ 불성립 표식(STEP 0.96). */
  rentalResidenceUnmet?: boolean;
  replacementHouse?: TransferTaxInput["replacementHouse"];
  rightThreeYearException?: TransferTaxInput["rightThreeYearException"];
  mergedHouseholdFirstHouse?: TransferTaxInput["mergedHouseholdFirstHouse"];
  inheritedRightChoiceWhenBothHeld?: TransferTaxInput["inheritedRightChoiceWhenBothHeld"];

  // ── §154⑤ 단서 최종 1주택 재기산 (OH-22) ──
  /** 양도 주택 보유 중 다른 주택 처분 이력 — 미입력이면 판정 보류(2021-01-01~2022-05-09 양도) */
  finalOneHouseRestart?: TransferTaxInput["finalOneHouseRestart"];

  /** 보유 중 비거주 기간 — 보유기간은 거주자 기간만 통산(§154⑧2호 예외). 판정 메뉴 전용 입력. */
  nonResidentHoldingPeriod?: TransferTaxInput["nonResidentHoldingPeriod"];

  /** 보유 중 주택 외 용도(점포 등) 사용 기간 — 비과세 보유기간은 주택으로 사용한 기간만 통산(집행기준 89-154-24). 판정 메뉴 전용 입력. */
  nonHousingUsePeriod?: TransferTaxInput["nonHousingUsePeriod"];

  /** ⚠️ 사용자 입력이 아니다 — 토지 출자 원조합원 완공APT의 §154① 보유 기산일(사용승인일). 계산기 엔진이 채운다(G3-4). */
  exemptionHoldingStartDate?: TransferTaxInput["exemptionHoldingStartDate"];

  /** ⚠️ 사용자 입력이 아니다 — 토지 출자 원조합원 완공APT의 입주권 전환일(= 관리처분계획 인가일). 계산기 엔진이 채운다(#12). */
  residenceRightConversionDate?: TransferTaxInput["residenceRightConversionDate"];

  /** ⚠️ 사용자 입력이 아니다 — 재개발 신축주택이 된 조합원입주권의 취득일(승계일 · 토지 출자는 인가일). 계산기 엔진이 채운다(#12). */
  newBuildRightAcquisitionDate?: TransferTaxInput["newBuildRightAcquisitionDate"];
  /** ⚠️ 사용자 입력이 아니다 — 재개발 승계조합원 증여 승계의 세대 사실 상태(확인 필요 고지용). 계산기 엔진이 채운다. */
  redevSuccessorGift?: TransferTaxInput["redevSuccessorGift"];
  /** 증여받은 주택 — 증여자와 계속 같은 세대 사실(통산·「취득 당시」 기준일). 날짜는 `gift-household-basis.ts` leaf가 고른다. */
  giftHouseholdBasis?: TransferTaxInput["giftHouseholdBasis"];
};

/** 판정 대상 양도 정보 — 판정 메뉴는 「양도 예정」, 계산기는 실제 입력값(D-3 재판정). */
export type OneHouseSale = {
  transferDate: Date;
  transferPrice: number;
  /** 지분 양도·일괄양도 분모(합계액). 미지정 시 `transferPrice`. */
  totalPropertyTransferPrice?: number;
  /** 부담부증여 안분 분모. */
  burdenedGiftDenominator?: number;
  /** §154① 거주요건 판정용 실거주 개월 수 */
  residencePeriodMonths: number;
  /** 거주 구간 — 기한 말일 현재 거주를 셀 때만(I-07) */
  residenceIntervals?: { start: Date; end: Date }[];
};

/**
 * 적용된 특례 1건 — 판정 메뉴 ④ 「적용 특례 체크리스트」의 한 줄(P4-1).
 *
 * 종전에는 이 정보가 `exemptReason` **자유 문자열**에만 있었다
 * (`"일시적 2주택 비과세 (§154① 단서 2호가 수용 · §155⑯ …)"` — `basisParts.join(" · ")`).
 * 화면이 그 문자열을 파싱하면 문구를 고치는 순간 조용히 깨지므로 **구조화해 따로 낸다**.
 *
 * 🔴 `exemptReason` 문구 자체는 **건드리지 않는다** — `transfer-tax.ts:346·355`가
 *    `exemptReason?.includes("§155⑦3호")`·`includes("중첩")`으로 경고를 만들고 있다
 *    (`feedback_display_string_change_needs_reverse_grep`). 이 필드는 **추가**일 뿐 대체가 아니다.
 */
export type OneHouseAppliedException = {
  /** 안정 식별자 — 화면·테스트가 문자열 라벨 대신 이것을 본다. 내부 id는 UI에 노출하지 않는다. */
  id: string;
  /** 사람이 읽는 라벨(한국어) */
  label: string;
  /** 근거 조문 — `legal-codes`의 `TRANSFER.*` 상수값 */
  legalBasis: string;
};

/**
 * 「이 날짜까지 ~하면 비과세」 — G-3 조건부·기한(P4-1).
 *
 * 🔑 **기한이 남은 미충족 요건이 그 하나뿐일 때만** 낸다. 다른 요건도 못 갖췄는데 기한만
 *    보여주면 「그 날까지 하면 된다」는 **틀린 약속**이 된다.
 * 🔑 `deadline`은 엔진이 낸 값이다 — 화면은 포맷만 하고 **재계산하지 않는다**
 *    (`feedback_aggregate_display_rederives_engine_value`).
 * 🔑 잔여일(D-day)은 담지 않는다(Q-4) — 날짜만 표시한다.
 */
export type OneHousePendingCondition = {
  id: string;
  /**
   * 기한의 **방향** — 판정 기준일 필터가 이것으로 가른다(2026-09-29).
   *   `transfer_by`: 「이 날까지 양도」 — 기한이 판정 기준일 전에 지났으면 **이룰 수 없다** ⇒ 내지 않는다.
   *   `transfer_after`: 「이 날 이후 양도」 — 기준일이 지나도 여전히 이룰 수 있다.
   * 🔑 id 문자열로 분류하지 않는다 — 새 pending이 방향을 빠뜨리면 **타입이** 막는다.
   */
  kind: "transfer_by" | "transfer_after";
  /** 「종전주택을 이 날짜까지 양도」처럼 **무엇을 해야 하는지** */
  description: string;
  /** 기한 말일(그 날 당일까지) — 토요일·공휴일이면 민법 §161로 연장된 날 */
  deadline: Date;
  /** 연장됐거나 공휴일 표 밖이면 한 줄 설명(L-1) */
  deadlineNote?: string;
  legalBasis: string;
};

/**
 * 비과세 요건 **순차 검토** 한 행 (2026-09-29 — 계획서 `one-house-judgment-temp-two-house-review.plan.md` §5-3).
 *
 * 🔑 `status`는 정본 술어의 반환값을 **옮긴 것**이다 — 여기서 요건을 다시 판정하지 않는다.
 *    행의 결론과 판정 배지가 어긋나지 않음은 행렬 드리프트 가드가 고정한다.
 *
 *   met: 충족 · unmet: 미충족 · waived: 요건이 있으나 특례·단서로 면제 · not_required: 이 사안에는
 *   요건 자체가 없음(예: 취득 당시 비조정 → 거주요건 없음) · partial: 고가주택 기준금액 초과(초과분 과세)
 */
/**
 * `unchecked` — 입력이 모자라 **판정하지 않은** 요건(합가 전 보유자 미입력 등). 결론은 종전 동작을
 * 따른다는 뜻이지 충족·미충족이 아니다(`undetermined`와 같은 철학 — 억측 결론 금지).
 */
export type OneHouseRequirementStatus = "met" | "unmet" | "waived" | "not_required" | "partial" | "unchecked";

export type OneHouseRequirementCheck = {
  /** 안정 식별자 — 화면 testid·테스트가 본다 */
  id: string;
  /** 요건 문장(한국어) */
  label: string;
  status: OneHouseRequirementStatus;
  /** 판정 근거 사실 — 날짜는 YYYY-MM-DD. 화면은 그대로 표시만 한다(재계산 금지) */
  facts: { label: string; value: string }[];
  /** 면제 사유·기한 안내 등 한 줄 */
  note?: string;
  /** 구조화 인용 — `LawArticleModal legalBasis=`로 넘긴다(법령명 포함) */
  legalBasis: string;
};

export type OneHouseRequirementReview = {
  /**
   * `155-1-temporary-two-house`: §155① 일시적 2주택 · `154-1-one-house`: 1주택 단독 양도 ·
   * `155-4-5-merge`: §155④⑤ 동거봉양·혼인 합가
   */
  scheme: "155-1-temporary-two-house" | "154-1-one-house" | "155-4-5-merge";
  /** 법정 검토 순서 그대로 */
  items: OneHouseRequirementCheck[];
};

/**
 * 판정 보류 — 「자료가 없어 판정하지 않았다」(P4-1).
 *
 * 저장소의 `undetermined` 3갈래 철학을 그대로 쓴다 — **억측 결론 금지**.
 * 「요건 미충족」과 「판정 안 함」은 다르다. 전자는 과세, 후자는 사용자에게 되묻는 것이다.
 *
 * 🔑 이 채널에는 **결론을 낸 뒤 확인을 요구하는 고지**도 실린다 — 「모름 = 혜택 불성립 + 확인 필요」 원칙으로 결론을 낸
 *    항목(예: `…-non-resident-unverified`의 「거주자 기준으로 판정했습니다」, `89-2-three-year-exception-undeclared`의
 *    「과세로 판정했습니다(확인 필요)」). `reason`은 어느 쪽인지 스스로 밝히고, 결과 화면 카드 머리 문구는 두 종류를
 *    함께 포괄한다(S13-13).
 */
export type OneHouseUndetermined = {
  id: string;
  /** 왜 판정하지 않았는지 — 무엇을 입력하면 판정되는지까지 적는다 */
  reason: string;
};

/**
 * 「선언했는데 왜 적용되지 않았는가」 — **네 번째 범주**.
 *
 * 기존 3갈래로는 이 사실을 담을 수 없었다:
 * - `appliedExceptions` — 적용**됐다**
 * - `pending` — **기한**만 남았다(「이 날까지 하면 비과세」)
 * - `undetermined` — 자료가 없어 **판정하지 않았다**
 *
 * 특례를 입력했는데 기한이 아닌 **구조적 요건**(취득일과 합가일의 선후, 주택 수 등)에서
 * 탈락하면 셋 중 어디에도 안 들어가, 화면에 **아무 단서도 남지 않았다**. 사용자는 특례를
 * 켰는데 왜 무시됐는지 알 길이 없었다(2026-09-22 제보 — 혼인합가일 2017-03-11 · 양도주택
 * 취득일 2017-08-31로 `matchMergeWindow`의 합가 전 취득 조건에서 탈락, `pending=[]`).
 *
 * 🔑 **선언한 특례만** 낸다. 선언하지 않은 조문을 「해당 없음」으로 나열하면 화면이 안 쓰는
 *    조문으로 길어지고, 읽는 사람은 그것이 판정에 영향을 줬다고 읽는다
 *    (`OneHouseJudgmentResultView`의 확립된 원칙 — §155⑳·§89①4호 카드가 같은 규칙을 쓴다).
 * 🔑 **기한 초과는 `pending`이 말한다** — 기한이 아직 이룰 수 있으면 날짜와 함께 안내한다. 두 곳에서 같은 사실을 말하면 어느
 *    쪽이 정본인지 흐려진다. 단 **판정 기준일 전에 기한이 지나** `pending`에서 빠진 「이 날까지 양도」 조건은 사유가 사라지지
 *    않도록 여기에 「기한 경과」로 남긴다(id `…:deadline-lapsed` — §89② 3년·§155⑧·§155⑦3호. §155① 처분기한·합가 기한은
 *    요건 검토표가 같은 사유를 말하므로 싣지 않는다).
 * 🔑 성립 여부 판정은 **정본**(`resolveMergeDeeming` 등)이 하고, 이 타입은 **사유만** 담는다.
 *    수집기가 따로 성립을 판정하면 정본과 드리프트한다.
 */
export type OneHouseUnmetException = {
  /** 안정 식별자 — 화면·테스트가 문자열 라벨 대신 이것을 본다 */
  id: string;
  /** 사람이 읽는 특례 이름(한국어) */
  label: string;
  /** 근거 조문 — `legal-codes`의 `TRANSFER.*` 상수값 */
  legalBasis: string;
  /**
   * 미충족 사유 — **하나 이상**. 빈 배열이면 항목 자체를 만들지 않는다
   * (「적용 안 됨」만 말하고 이유를 못 대면 안내가 아니라 혼란이다).
   */
  reasons: string[];
  /** 계산기 결과 경고로 옮길 때의 문장(`CALC_WARNING_UNMET_IDS`) — 없으면 「{label}을 적용하지 않았습니다 — 사유」로 만든다 */
  notice?: string;
};

/**
 * 판정 결과 — **단일 정본**(P4-1에서 `ExemptionResult`를 흡수했다).
 *
 * P2까지는 `transfer-tax-exemption-requirements.ts`의 `ExemptionResult`와 **필드가 같은
 * 선언이 두 개**였고, 구조적 타이핑 덕에 `judge.ts`가 전자를 반환하면서 후자로 선언해도
 * 통과했다. 그 상태로 한쪽에만 필드를 더하면 **넓은 타입이 좁은 타입으로 좁혀져 조용히
 * 소실**되므로, P4-1에서 이 타입 하나로 합치고 저쪽 선언을 지웠다
 * (`feedback_rename_same_name_two_axes` — 같은 이름이 두 축을 겸하면 전역 치환도 못 한다).
 *
 * ⚠️ 다른 세목에도 `ExemptionResult`라는 **동명 타입 3개**가 따로 있다
 *    (`property-exemption.ts:22` · `types/inheritance-exemption.types.ts:80` ·
 *    `exemption-evaluator.ts`). 이름을 지운 것은 **양도세 것 하나뿐**이다.
 */
export type OneHouseJudgment = {
  isExempt: boolean;
  isPartialExempt: boolean;
  exemptReason?: string;
  /**
   * 「소득세법 시행령」 §159의4 표2 대상 판정용 echo — **각 항에 따라 1세대1주택으로 본** 경우.
   *
   * 같은 조는 표2 대상을 「1주택(**제155조**ㆍ제155조의2ㆍ제156조의2ㆍ제156조의3 및 그 밖의 규정에
   * 따라 1세대 1주택으로 보는 주택을 포함한다)을 보유하고 보유기간 중 거주기간이 2년 이상인 것」으로
   * 정의한다. 즉 표2 「1주택」은 **실제 보유 주택 수가 아니라 의제를 포함한 개념**이다.
   * 「따라 … 보는」이므로 사용자가 켠 플래그가 아니라 **각 항의 요건을 실제로 충족해 의제가 성립한
   * 경우**만이며, 그 판정을 내리는 곳이 여기(`checkExemption`)뿐이라 결과로 echo한다.
   *
   * 현재 범위는 **§155①④⑤⑥⑦⑧ + §155의2② + §156의2⑤**다(§155의2②는 P3에서 추가 — E-3.9, §156의2⑤ 대체주택은 S08-4).
   * §156의3(주택+분양권)과 §156의2의 다른 항은 괄호에 함께 열거돼 있으나 **손대지 않았다**.
   *
   * ⚠️ 이름이 같은 **다른 축**이 있다 — 중과 배제(영 §167의10①15호)의 `deemedOneHouseBy155`
   *    (`multi-house-surcharge.types.ts`)는 「**제155조 또는 조특법**」만 인정해 §155의2를
   *    **포함하지 않는다**. 두 축을 한 이름으로 합치지 말 것(`feedback_rename_same_name_two_axes`).
   * ⚠️ 거주 2년 요건은 연언(AND)이므로 별개다. 표2 게이트의 `table2ResidenceYears >= 2`는 유지된다.
   */
  deemedOneHouseBy155?: boolean;
  /**
   * 「소득세법」 §89② 판정 echo — 세대가 주택과 조합원입주권·분양권을 함께 보유하는가.
   *
   * `"excluded"`면 이 함수가 §89①3호를 끄고 과세로 돌린다. `"undetermined"`면 **종전 동작을
   * 유지**하고 상위(`transfer-tax.ts`)가 경고를 낸다 — 예외 16항 중 입력 경로가 없는 항이
   * 남아 있어, 배제만 켜면 그 예외에 해당하는 세대가 법 근거 없이 불리해지기 때문이다.
   */
  article89Clause2?: Article89Clause2Result;
  /**
   * §89② 배제(`article89Clause2.status === "excluded"`)일 때만 싣는다 — §89②를 **무시했다면** 본체 판정이 비과세·부분과세였는가.
   * 3년 경과 예외 미선언·확인 필요 고지를 「그 사실이 결론을 가를 때만」 내려는 계산기 경고(`article89Clause2Notices`)가 읽는다(G5-8).
   * 판정 메뉴의 `pending`·`undetermined` 게이트가 쓰는 `coreWouldPass`와 같은 값이다.
   */
  coreWouldPass?: boolean;
  /**
   * §156의2⑬ · §156의3⑩ 사후관리(추징) 고지 — 자기선언(③④·⑤)으로 비과세를 받았을 때만 싣는다(G5-7).
   * 계산기 경고와 같은 leaf(`article89Clause2PostManagementNotice`)가 만든 같은 문장이고, 비과세를 거두면(`revokeOneHouseExemption`) 함께 지운다.
   */
  postManagementNotices?: string[];
  /**
   * §89② 예외(「소득세법 시행령」 §156의2·§156의3)로 비과세를 받았을 때의 표시 줄 — 결과 「적용된 특례」 카드가 읽는다.
   * 본체 특례(`appliedExceptions` — 예: 혼인 2+2의 §155⑤)만 보이면 권리가 있는 세대가 실제로 기댄 조문(§156의2⑨ 등)이 화면에서 사라진다.
   * leaf `article89ExceptionApplied`가 만들고, 받은 비과세가 전제라 비과세를 거두면(`revokeOneHouseExemption`) 함께 지운다.
   */
  article89ExceptionApplied?: { label: string; legalBasis: string[] };
  /**
   * 적용된 특례 — **빈 배열은 「없음」을 뜻한다**(「아직 안 만듦」이 아니다).
   *
   * `checkExemptionCore`의 비과세·부분과세 반환 지점이 채우고, `checkExemption`이
   * 없으면 `[]`로 정규화한다. 과세 반환 지점(22곳 중 12곳)은 손대지 않았다 —
   * 적용된 특례가 **정말로 없기** 때문이다.
   */
  appliedExceptions: OneHouseAppliedException[];
  /** 조건부·기한(G-3). 비과세·부분과세면 항상 `[]`(이미 충족했으므로 남은 조건이 없다). */
  pending: OneHousePendingCondition[];
  /** 판정 보류 */
  undetermined: OneHouseUndetermined[];
  /**
   * §154⑤ 단서(2021-01-01~2022-05-09 양도) 최종 1주택 재기산 판정 — 처분 이력을 입력한 1주택 양도에만 실린다(OH-22).
   * 미답이면 싣지 않고 `undetermined`에 판정 보류로 남는다.
   */
  finalOneHouseRestart?: FinalOneHouseRestartEcho;
  /**
   * 선언했으나 요건 미충족으로 **적용되지 않은** 특례. 비과세·부분과세면 항상 `[]`
   * (특례가 실제로 적용됐거나, 적용 없이도 결론이 났으므로 「왜 안 됐나」가 없다).
   */
  unmetExceptions: OneHouseUnmetException[];
  /** 근거 조문 — `appliedExceptions`·`pending`에서 중복 제거해 모은다(파생값, 입력 아님) */
  legalBasis: string[];
  /**
   * 비과세 요건 순차 검토(2026-09-29) — §155① 일시적 2주택 · 1주택 단독 양도에만 실린다.
   * 다른 특례로 결론이 났거나(합가·상속 등) §89② 배제면 싣지 않는다(그 카드들이 따로 말한다).
   */
  requirementReview?: OneHouseRequirementReview;
  /**
   * ⚠️ **`highValueThreshold`를 담지 않는다** — 설계 초안은 이 필드를 두라고 적었지만,
   *    넣어 두고 뮤테이션을 돌리니 **12억으로 고정해도 2,067케이스 전건이 통과**했다.
   *    읽는 곳이 없다는 뜻이다. 실제 소비자(안분·장특·재개발)는 전부 P1이 만든 단일 소스
   *    `resolveHighValueHouseThreshold(양도일)`를 **직접** 부른다.
   *    ⇒ 여기서 다시 내보내면 같은 값의 **두 번째 경로**가 생기고, 그 둘이 어긋나도
   *    아무 테스트가 울지 않는다. 판정 메뉴(P4)도 그 함수를 직접 부른다.
   *
   * ⚠️ **`houseCount`도 아직 담지 않는다**(P4-2). 명부→유효 주택 수 도출 함수가 저장소에
   *    없고, 제외 사유를 만드는 `runHouseCountExclusionStep`은 판정 **바깥**(`transfer-tax.ts`
   *    STEP 0.6)에서 돌며 그 입력(`reductions`·`specialHouseExclusions`)이 `OneHouseJudgeInput`에
   *    없다. 지금 부분만 내보내면 「제외 0건」과 「제외를 아직 못 봄」이 구별되지 않는다.
   */
};

/**
 * `checkExemptionCore`가 반환하는 **판정 본체** — 위 결과에서 파생 필드를 뺀 것.
 *
 * `pending`·`undetermined`·`legalBasis`는 분기마다 채우는 값이 아니라 **판정이 끝난 뒤
 * 한 층에서** 모으는 값이라 여기에 두지 않는다. 그래야 과세 반환 12곳을 손대지 않는다.
 */
export type OneHouseCoreVerdict = Omit<
  OneHouseJudgment,
  "pending" | "undetermined" | "unmetExceptions" | "legalBasis" | "appliedExceptions" | "requirementReview"
> & {
  appliedExceptions?: OneHouseAppliedException[];
};
