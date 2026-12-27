/**
 * 재개발/재건축 양도소득세 — 입력·결과 타입
 *
 * 800줄 정책 준수를 위해 transfer.types.ts에서 분리.
 * transfer.types.ts에서 재수출되어 외부 소비자 경로는 변경 없음.
 *
 * 법령 근거 (law.go.kr 확인 2026-05-13):
 * - 시행령 §166 — 재개발/재건축 양도차익 산정 본문 (가장 핵심)
 *   - §166①1호 (입주권+납부), §166①2호 (입주권+수령)
 *   - §166②1호 (APT+납부 — 사례 44 핵심), §166②2호 (APT+수령, §166①2호 준용)
 *   - §166③ (환산취득가 산식, 재개발 전용 1차 근거)
 *   - §166④ (평가액 정의 = 관리처분 가격 = 권리가액)
 *   - §166⑤ (LTHD 보유기간 분기 — 1호/2호가목/2호나목)
 * - 본법 §89①4호 (입주권 비과세), §95② (LTHD 단서), §95③ (고가주택 위임), §95④ (LTHD 보유기간)
 * - 시행령 §160 (12억 안분 산식), §154 (1세대1주택 보유 2년), §176의2②2호 (일반 환산),
 *   §164⑦ (최초공시 전 단서), §164⑤ (단서 대체 산식 준용)
 * - 도시정비법 §74 (관리처분 인가), 빈집소규모정비법 §29 (사업시행 인가)
 *
 * 사례 매트릭스 (예제 xlsx):
 * - 사례 36~39: 입주권 양도 (실가/환산 × 납부/수령)
 * - 사례 40~43: 완공 APT 양도 / 토지출자 (실가/환산 × 납부/수령)
 * - 사례 44~46: 완공 APT 양도 / 주택출자 (환산납부 / 실가납부 / 실가수령)
 */
import type { TemporaryTwoHouseDelayReason } from "./transfer.types";
import type { Sec164_8AppliedDetail } from "../sec164-7-proviso";

// ──────────────────────────────────────────────────────────────────────────────
// 입력 타입
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 재개발/재건축 양도 정보.
 *
 * propertyType="redevelopment_apt" 또는 입주권("right_to_move_in")에서 사용.
 * TransferTaxInput.redevelopment 에 optional 부착.
 */
export interface RedevelopmentInfo {
  /** 양도 대상 — 입주권("right") 또는 완공 APT("apt") */
  subject: "right" | "apt";

  /**
   * 사례 48 — 승계조합원 여부.
   * 관리처분 인가일 이후 입주권을 상속·증여·매매로 승계 취득한 경우 true.
   *
   * true 시 redevelopment.ts 의 runRedevelopment() 가 runSuccessorMember() 로 라우팅:
   *  - §166 인가전·인가후 안분 산식 우회 (preApprovalGain=0 강제)
   *  - 양도차익 = transferPrice − rightsValue − postApprovalExpenses (단순 차감)
   *  - LTHD/세율 보유기간 기산일 = completionDate (resolveLTHDStartDate 분기)
   *
   * 근거: 사전-2019-법령해석재산-0649 (2020.02.11.) — 승계조합원 신축APT 취득시기 = 사용검사필증 교부일.
   *      소득세법 시행령 §162①4호 (자가건설 의제 — 사용승인서 교부일).
   */
  isSuccessorMember?: boolean;

  /**
   * 승계조합원이 입주권을 **증여자와 계속 같은 세대**로 보유했는가 (사전-2020-법령해석재산-0691 · 2021.8.26.) — 사용자 선언.
   * `true`이면 증여 전 증여자와 같은 세대로서 종전주택에서 거주한 개월(`priorHouseResidenceMonths`)을 거주기간에 통산한다 —
   * 표2 대상 판정(영 §159의3)과 §154① 비과세 거주요건이 같은 값을 읽는다(`resolveAptResidenceMonths`).
   * 표2 공제율의 거주분은 양도자 본인의 신축주택 거주만 쓴다(결정 #38-9). `false`·미선언이면 통산하지 않는다.
   * `isSuccessorMember !== true`이거나 취득원인이 증여가 아니면 무시한다(④가 그 축 밖에서는 보내지 않는다).
   */
  successorGiftSameHousehold?: boolean;

  /**
   * 증여 승계에서 **증여자가 관리처분계획 인가 전부터 종전주택(건물)을 보유한 원조합원**이었는가 — 사용자 선언
   * (계획서 `redev-successor-gift-holding.plan.md` Q-3 a).
   * `true`이고 증여자와 계속 같은 세대(`successorGiftSameHousehold`)이면 세대 사실(`giftHouseholdBasis`)로 §154① 비과세 보유기간을
   * 세대 보유 시작일부터 통산한다(부동산거래관리과-1503 · 서면인터넷방문상담4팀-2069). 그 밖에는 `giftHouseholdBasis`를 쓰지 않는다 —
   * 증여자가 입주권을 사서 승계했거나 토지만 출자했으면 증여자에게도 준공 전 주택 보유가 없다(영 §162①4호).
   */
  successorGiftDonorHouseMember?: boolean;

  /**
   * 사례 48 — 신축APT 사용검사필증 교부일(준공일).
   * isSuccessorMember === true 시 LTHD/세율 보유기간 기산일.
   *
   * 시행령 §162①4호 본문 "건축법 §22②에 따른 사용승인서 교부일".
   * 옛 용어 "사용검사필증 교부일"·"사용승인일" 동의.
   *
   * isSuccessorMember=false 시 무시.
   */
  completionDate?: Date;

  /**
   * **세대원 건물 출자 통산** (#12 · 사용자 결정 2026-10-13) — 토지만 출자한 원조합원 완공APT에서 같은 세대의 세대원이 철거된 기존 건물을
   * 소유했을 때, 그 건물의 보유·거주기간을 §154① **비과세** 보유·거주 요건에 통산한다.
   *   · `acquisitionDate` — 세대원이 건물을 취득한 날. 보유 기산일(`exemptionHoldingStartDate`)이 사용승인일 대신 이 날이 된다
   *   · `residenceMonths` — 그 건물에서 세대가 인가 전까지 거주한 개월 수. 신축주택 거주월수에 더한다(없으면 0)
   * 「취득 당시」 조정대상지역 판정일(사용승인일)과 장기보유특별공제 공제율은 통산하지 않는다(표2 공제율은 통산 부정: 조심 2025서3843 ·
   * 재산세제과-37 · 법규과-1721). 비과세 통산은 정면 해석례 없이 유추다(부동산거래관리과-1041·-113 · 대법원 94누15530 — 한계 서면4팀-3794).
   * 토지 출자 원조합원 완공APT 외에는 읽지 않는다.
   */
  householdBuilding?: { acquisitionDate: Date; residenceMonths?: number };

  /**
   * 인가일 법령 근거 식별자 — §95② 본법 단서에 등재된 두 가지를 분기.
   * - "urban_renovation_art_74": 도시정비법 §74 관리처분계획 인가 (재개발/재건축 본류)
   * - "small_housing_art_29":    빈집소규모정비법 §29 사업시행계획 인가 (소규모정비)
   *
   * 본 PR anchor 는 §74 만 등록. §29 슬롯은 후속 PR 마이그레이션 회피용 사전 도입.
   */
  approvalLawBasis: "urban_renovation_art_74" | "small_housing_art_29";

  /** 관리처분/사업시행계획 인가일 (approvalLawBasis 에 따라 §74 또는 §29) */
  approvalDate: Date;

  /**
   * 권리가액 (원, 정수).
   * 시행령 §166④ 평가액 = 관리처분계획에 따라 정하여진 가격.
   * 인가전 분 양도가액으로 의제 (§166②1호).
   */
  rightsValue: number;

  /**
   * 물건 전체 권리가액 (원, 정수) — **공유지분(지분 모드)에서만** ④가 싣는다 (#11).
   *
   * `rightsValue`는 지분율로 줄인 값이라 청산금 수령분 고가주택 비교·안분(Step A.6)에 쓰면 물건 전체가 12억을
   * 넘어도 지분가가 12억 이하로 읽힌다. 관리처분계획의 권리가격은 공유 물건 단위로 정해지므로
   * (「도시 및 주거환경정비법」 §39①1호·§74①5호) 비교·안분은 이 값을 본다 — 「소득세법 시행령」 §156①·§160①.
   * 단독 소유·미제공이면 `rightsValue`가 곧 물건 전체다.
   */
  rightsValueWhole?: number;

  /** 청산금 방향 */
  settlementDirection: "pay" | "receive";

  /** 청산금 금액 (원, 절댓값) */
  settlementAmount: number;

  /**
   * 청산금 수령 시 양도일 — 소유권이전 고시일의 다음날 (소득세법 시행령 §162①9호 단서 · 양도소득세 집행기준 98-162-14).
   *
   * settlementDirection === "receive" 시 필수.
   * LTHD `settlement.holdingMonths` = monthsBetween(acquisitionDate, settlementSaleDate).
   *
   * settlementDirection === "pay" 시 무시.
   */
  settlementSaleDate?: Date;

  /**
   * 인가전 분 필요경비 (원, 정수).
   * 법 §97①2·3호 + 시행령 §163⑥ — §166①1호·②1호·①2호가목 산식 본문에 등장.
   */
  preApprovalExpenses: number;

  /**
   * 인가후 분 필요경비 (원, optional).
   * §166①1호 인가후양도차익 산식: "[양도가액 − (평가액 + 납부청산금) − 필요경비]" 의 필요경비.
   * 본 PR 사례 44 = 0 (인가후 분 추가 필요경비 없음). 미입력 시 0 처리.
   */
  postApprovalExpenses?: number;

  /**
   * 양도비(「소득세법」 §97①3호, 원, optional). 실지거래가액이면 전액 인가 후 칸에, 개산공제 경로(환산·부담부증여 기준시가)면 인가 전·후로 안분해 위 두 칸에 더한다(`apportionRedevTransferExpense`).
   * 함께 양도의 총 양도비 몫은 route가 여기에 더한다(`withRedevCommonExpense`).
   */
  transferExpense?: number;

  /**
   * 출자 자산 종류 — subject="apt" 시 의미 있음.
   * - "land":    토지출자 (사례 40~43)
   * - "housing": 주택출자 (사례 44~46)
   * subject="right" 시에도 사례 37 토지 출자 입주권 분기에서 필수 (originalAssetType="land").
   */
  originalAssetType?: "land" | "housing";

  // ─ 주택 출자 환산 케이스 (사례 39 — originalAssetType="housing" + subject="right" + useEstimatedAcquisition=true 시 필수) ─
  //
  // 산식 (§166③ 2-point 비율 환산):
  //   환산취득가 = floor(권리가액 × housingStdPriceAtAcq / housingStdPriceAtApproval)
  //   개산공제   = floor(housingStdPriceAtAcq × 3%)  (§163⑥)
  //
  // ※ 토지 출자 환산(landStdPriceAt*)과 별개 필드.
  // ※ 완공APT 환산(managementDisposalHousingPrice/acquisitionHousingPrice — §166③ 공시주택가격 비율)과도 별개.

  /**
   * §166③ 분자 — 취득당시 개별주택가격 (원, 총액).
   * originalAssetType="housing" + subject="right" + useEstimatedAcquisition=true 시 필수.
   * 취득일 직전 최근 공시 기준 (예: 취득일 2008-04-09 → 2007-01-01 공시값).
   */
  housingStdPriceAtAcq?: number;

  /**
   * §166③ 분모 — 인가당시 개별주택가격 (원, 총액).
   * originalAssetType="housing" + subject="right" + useEstimatedAcquisition=true 시 필수.
   * 관리처분인가일 직전 최근 공시 기준 (예: 인가일 2013-10-23 → 2013-01-01 공시값).
   *
   * 법령 의제: §166③ "양도 당시 기준시가" = 재개발 맥락에서 의제양도일(인가일) 기준시가.
   */
  housingStdPriceAtApproval?: number;

  // ─ 토지 출자 환산 케이스 (originalAssetType="land" + useEstimatedAcquisition=true 시 필수) ─
  //
  // 산식 (시행령 §166③ 토지분):
  //   환산취득가 = floor(권리가액 × landStdPriceAtAcq / landStdPriceAtApproval)
  //
  // 주택 출자 환산(housingStdPriceAt*)과 별개 필드.

  /**
   * §166③ 분자 — 취득당시 토지 기준시가 (원, 총액).
   * originalAssetType="land" + useEstimatedAcquisition=true 시 필수.
   */
  landStdPriceAtAcq?: number;

  /**
   * §166③ 분모 — 관리처분 직전 토지 기준시가 (원, 총액).
   * originalAssetType="land" + useEstimatedAcquisition=true 시 필수.
   */
  landStdPriceAtApproval?: number;

  // ─ 환산 케이스 (useEstimatedAcquisition=true 시 입력) ─
  //
  // 산식 (주택 — §99①1호 라목 개별주택공시가격 기준):
  //   환산취득가 = floor(권리가액 × P_A / D)
  //     D   = managementDisposalHousingPrice (관리처분 인가일 라목값, 단일)
  //     P_A = 취득당시 라목값
  //           본문 발동 시: P_A = floor(A × Sum_A / Sum_F)  (§164⑦ 본문)
  //             A     = firstDisclosureHousingPrice
  //             Sum_A = landPricePerSqmAtAcq × landArea + buildingStdPriceAtAcq
  //             Sum_F = landPricePerSqmAtFirst × landArea + buildingStdPriceAtFirst
  //           본문 미발동 시: P_A = acquisitionHousingPrice (사용자 단일 직접 입력)

  /** D — 관리처분 인가일 개별주택공시가격 (원, 단일 라목값). 환산 모드 시 필수. */
  managementDisposalHousingPrice?: number;

  /** 본문 미발동 시 — 취득당시 개별주택공시가격 (원, 단일 라목값). */
  acquisitionHousingPrice?: number;

  /**
   * 개별주택가격/공동주택가격 최초 공시일 (시행령 §164⑦ 본문 트리거).
   * 조건: acquisitionDate < firstDisclosureDate 인 경우 §164⑦ 본문 산식 발동.
   */
  firstDisclosureDate?: Date;

  /** §164⑦ 본문 — A: 최초공시 주택가격 (원, 단일 라목값). 본문 발동 시 필수. */
  firstDisclosureHousingPrice?: number;

  /** 토지면적 (㎡, 단일; 시점별 동일 가정). 본문 발동 시 필수. */
  landArea?: number;

  /** 취득시 토지 ㎡당 단가 (원/㎡). 본문 발동 시 필수. */
  landPricePerSqmAtAcq?: number;

  /** 취득시 건물 기준시가 (원, 총액). 본문 발동 시 필수. */
  buildingStdPriceAtAcq?: number;

  /** 최초공시 당시 토지 ㎡당 단가 (원/㎡). 본문 발동 시 필수. */
  landPricePerSqmAtFirst?: number;

  /** 최초공시 당시 건물 기준시가 (원, 총액). 본문 발동 시 필수. */
  buildingStdPriceAtFirst?: number;

  // §164⑦ 산식 괄호 단서(§164⑧ 준용) — 두 시점 합계가 같을 때만 필요한 전기 자료(`sec164-7-proviso.ts`)
  /** 전기 토지 ㎡당 단가 (원/㎡) */
  priorLandPricePerSqm?: number;
  /** 전기 건물 기준시가 (원, 총액) */
  priorBuildingStdPrice?: number;
  /** 기준시가 조정월수 (시행규칙 §80②1호) */
  stdPriceAdjustMonths?: number;

  // ─ deprecated 단일 합산 입력 (옛 인터페이스, schema 호환만 유지) ─

  /** @deprecated managementDisposalHousingPrice 사용 */
  acquisitionStdPrice?: number;
  /** @deprecated managementDisposalHousingPrice 사용 */
  managementDisposalStdPrice?: number;
  /** @deprecated PHD 패턴(landArea·landPricePerSqm·buildingStd) 사용 */
  firstDisclosureStdPrice?: number;

  /**
   * 🔴 `acquisitionRounding`은 2026-08-26에 **제거됐다**(P1-03).
   *
   * ⑫ Zod·이 타입·`ConvertedAcquisitionInput.rounding`에 선언돼 있었지만 산식 본문
   * (`computeConvertedAcquisitionPrice`)이 값을 **읽지 않았고**, ⑬ `buildRedevelopmentPayload`도
   * 그 키를 만들지 않아 UI 경로에서는 항상 undefined였다. API로 `"round"`를 보내면 Zod를
   * 통과하고 엔진까지 도달하지만 결과는 `"floor"`와 완전히 동일 — 설정한 쪽이 반올림이
   * 적용됐다고 오인한다. 테스트 fixture 50여 곳이 `"floor"`를 넣고 있어 필드가 존중되는
   * 것처럼 보였지만 값을 바꿔도 반응하는 테스트는 하나도 없었다.
   *
   * 「소득세법 시행령」 §166③은 rounding을 규정하지 않는다 — 정수 절사는
   * `safeMultiplyThenDivide`(BigInt floor) 단일 경로다. **선택지를 다시 만들지 말 것.**
   */

  // ─ 사례 45 (1세대1주택 + 12억 초과) 거주월수 분리 입력 ─
  //
  // 법령 근거:
  // - 시행령 §154⑧: 멸실·재건축 주택의 거주·보유기간 통산 — 재개발·재건축 신축주택의
  //   거주·보유기간은 종전주택과 통산 (제1호 멸실·재건축 주택 포섭, NTS 실무 통설)
  //   → 기존건물분(인가전+인가후 비청산) LTHD 표2 거주분 = prior + new (통산)
  // - 사전법령해석재산 2020-386 (2020-11-23):
  //   "재개발+청산금 납부+종전주택 거주 2년 충족+신축주택 거주 2년 미충족 시,
  //    청산금납부분 양도차익은 §95② 본문 표1 적용"
  //   → 청산금납부분 LTHD 표2 거주분 = new (신축거주만)
  //
  // 본 두 필드가 모두 undefined 일 때 legacy fallback:
  //   기존건물분 = TransferTaxInput.residencePeriodMonths
  //   청산금분   = 0 (보수적 — 신축거주 입력 없으면 표1 강등)

  /**
   * 종전주택 거주개월수.
   * 종전주택 취득일~관리처분 또는 그 이후 철거 전까지의 실제 거주개월수.
   * 시행령 §154⑧ 거주기간 통산 산식의 prior 분량.
   */
  priorHouseResidenceMonths?: number;

  /**
   * 신축주택 거주개월수.
   * 준공검사일~양도일 사이 신축아파트 실거주개월수.
   * 사전법령해석재산 2020-386 — 청산금납부분 LTHD 표2 진입 가드.
   */
  newHouseResidenceMonths?: number;

  // ── 거주기간 자동 산정 입력 (UI에서 입력) — 결과 카드 산정 근거 표시용 ──
  // 본 4 필드는 엔진 계산에는 사용되지 않으며 (계산은 priorHouseResidenceMonths·newHouseResidenceMonths 사용),
  // 오직 결과 카드의 "입주일 ~ 퇴거일" 보조 라인 표시용으로 pass-through 된다.

  /** 종전주택 입주일 (YYYY-MM-DD) */
  priorResidenceStartDate?: string;
  /** 종전주택 퇴거일 (YYYY-MM-DD) */
  priorResidenceEndDate?: string;
  /** 신축주택 입주일 (YYYY-MM-DD) */
  newResidenceStartDate?: string;
  /** 신축주택 퇴거일 (YYYY-MM-DD) */
  newResidenceEndDate?: string;

  // ── 사례 46 — 청산금 수령분 단독 신고 모드 ──

  /**
   * 청산금 수령분 단독 신고 모드 (사례 46).
   *
   * true 시:
   *   - 인가전 양도차익 (preApproval.gain) = 0 강제
   *   - 인가후 기존주택분 (postApprovalExistingHouse.gain) = 0 강제
   *   - settlement 분만 **분할양도** 산식으로 계산 (청산금 − 취득가액 × 청산금 ÷ 평가액)
   *   - transferPrice 입력은 무시되고 settlementAmount 가 양도가액으로 의제됨
   *
   * 법령 근거:
   *   법 §88·§95①·§100 — 청산금은 종전 부동산의 **분할양도**(법규재산2012-358, 2012.11.09).
   *   평가액만 시행령 §166④1호(관리처분계획 가격)를 빌린다.
   *   ⚠️ §166①2호 **가목이 아니다** — 가목·나목은 신축주택/입주권 양도분이고,
   *      나목이 ×(평가액−청산금)÷평가액로 이 부분을 스스로 배제한다.
   *   LTHD 보유기간 = 기획재정부 재산-439 (2014.06.09) 유권해석
   * NTS 해석: "청산금 수령분 상당액 만큼 종전주택의 일부 양도로 본다."
   */
  receiveOnlyMode?: boolean;

  /**
   * 관리처분계획인가일 기준 1세대1주택 비과세 보유·거주 요건 충족 여부.
   *
   * 청산금 수령분(완공APT)에서는 **종전주택을 조합에 제공한 때까지의 보유(거주) 요건**이다
   * (부동산거래관리과-380 후단 — 「3년 미만 보유하던 종전주택을 당해 조합에 제공한 경우 …
   * 요건을 충족하지 아니하여」). 1세대1주택(주택 수) 판정은 **청산금분 양도일 현재**이고
   * (380 전단 · 사전-2022-법규재산-1282) 아래 `oneHouseAtSettlementSale`이 담는다.
   * ⚠️ 종전 주석은 이 축의 근거를 서면2016-법령해석재산-2705로 적었으나 그 회신은 380을 인용할
   *    뿐이고 원문은 「양도일 현재」다(2026-09-28 정정 · L-12).
   *
   * false 시 (G3-8 — 대상은 「그 청산금」뿐이다):
   *   - **청산금 수령분 분기만** LTHD 표1 강제 (표2 진입 차단) · 청산금분 비과세 미적용(전부 과세)
   *   - 신축주택분(인가전·인가후 기존건물분)의 표2·비과세·12억 안분은 이 선언을 읽지 않는다 —
   *     시행령 §159의4·§154①·§154⑧1호로 판정한다 (단독신고는 신축주택분이 없어 청산금분이 신고 전부다)
   *
   * UI 자동 산정: monthsBetween(acquisitionDate, approvalDate) ≥ 24 → true
   * 사용자 override 허용. 미입력(undefined) 시 legacy `isOneHouseSingle` fallback.
   *
   * 사례 46: 자동 판정 false (1년 2개월 < 2년).
   */
  exemptionEligibleAtApproval?: boolean;

  /**
   * 토지만 출자한 조합원입주권(`originalAssetType="land"`, subject="right") — **관리처분계획 인가일과 양도일 두 시점 모두**
   * 철거되는 기존주택(건물)을 본인 또는 같은 세대원이 소유하는가 — 자기선언 (#13 · 사용자 결정 B, 2026-10-11).
   *
   * 「소득세법」 §89①4호 본문은 「인가일 … 현재 제3호가목에 해당하는 기존주택을 소유하는 세대」를 요건으로 한다.
   * 토지만 출자하고 세대도 그 건물을 소유하지 않았다면 불성립이다. 세대원이 건물을 가졌다면 세대 기준으로 성립할 여지가 있다
   * (재산세과-1748, 2008.7.17. — 기존주택을 소유한 자와 동일세대를 구성하는 1세대에 적용).
   *   · `true`  — 선언대로 기존 인가일 요건 선언(`exemptionEligibleAtApproval`)을 따라 판정
   *   · `false`/미제공 — 토지 출자 입주권은 §89①4호 비과세·12억 초과 안분 모두 불성립(미제공은 모름 = 혜택 불성립 + 확인 필요)
   * 토지 출자가 아니면 읽지 않는다.
   */
  landHouseholdOwnedBuilding?: boolean;

  /**
   * **청산금분 양도일(소유권이전 고시일 다음날) 현재 1세대1주택인가** — 자기선언 (L-12, 2026-09-28).
   *
   * 완공APT + 청산금 수령 **동시신고** 전용. 세대 입력(`householdHousingCount` 등)은 **신축주택
   * 양도일**의 사실이라, 청산금분 양도일(`settlementSaleDate`)이 그와 다르면 그 날의 주택 수를
   * 알 수 없다(사전-2022-법규재산-1282 — 이전고시 당시 입주권으로 받은 신축 2채를 함께 소유 →
   * §154① 불가).
   *
   * - `undefined` + 두 날이 같다 → 세대 입력으로 판정(종전 동작)
   * - `undefined` + 두 날이 다르다 → 판정 불가: 청산금분 비과세 미적용 + 경고
   * 판정: `resolveOneHouseAtSettlementSale` (`transfer-tax-redevelopment-settlement.ts`).
   */
  oneHouseAtSettlementSale?: boolean;

  /**
   * 완공APT + 청산금 수령 **동시신고**에서 청산금분을 빼고 신축주택분만 계산한다(SR1225-33 — 「따로 계산」 답).
   * 판정: `aptSettlementExclusion` (`transfer-tax-redevelopment-settlement.ts`). 청산금분은 단독신고(`receiveOnlyMode`)로 따로 계산한다.
   */
  settlementSeparate?: boolean;

  /**
   * 인가일 기준 종전주택 보유 월수 (C-1 안전장치 a — 자동 검증용).
   *
   * 사례 36 §89①4호 가목 1세대1입주권 비과세 카드에서 입력.
   * 24개월 미만 시 UI 경고 카드(b) 노출 — 차단이 아닌 사용자 자기선언 우선.
   * 엔진 계산에는 직접 사용되지 않음 (비과세 판단은 exemptionEligibleAtApproval 자기선언).
   *
   * 법령 근거: §89①4호 가목 → §89①3호 가목 요건 (보유 2년) → 시행령 §154
   */
  priorHouseHoldingMonths?: number;

  /**
   * **§89①4호 「나」목 전용** — 양도일 현재 세대가 보유한 「그 1주택」의 취득일.
   *
   * > 나. 양도일 현재 1조합원입주권 외에 1주택을 보유한 경우(분양권을 보유하지 아니하는 경우로
   * >    한정한다)로서 **해당 1주택을 취득한 날부터 3년 이내에** 해당 조합원입주권을 양도할 것
   * >    (3년 이내에 양도하지 못하는 경우로서 대통령령으로 정하는 사유에 해당하는 경우를 포함한다)
   *
   * 나목은 「가」목(다른 주택 0채)과 **택일**이다. 세대 주택이 1채인 경우에만 의미가 있으므로
   * `householdHousingCount === 1`에서만 입력받는다.
   *
   * ⚠️ **미입력이면 나목을 적용하지 않는다.** 3년 요건은 이 날짜 없이는 판정 자체가 불가능하고,
   *    「모르니까 준다」는 근거 없는 유리 적용이다. 반대로 미입력을 이유로 12억 안분을 걸지도
   *    않는다 — 종전에는 요건을 하나도 보지 않은 채 「세대 주택수 1」만으로 안분이 발동해
   *    과소과세가 났다(E3-03 · 실측 Δ 409,152,700).
   *
   * 괄호의 「대통령령으로 정하는 사유」는 시행령 §155⑱이다 — 아래 `otherHouseDisposalDelayReason`.
   *   (종전 주석은 「위임받은 시행령 조문을 특정하지 못했다」였다 — 틀렸다. 「소득세법 시행령」 제155조제18항이
   *    「법 제89조제1항제4호나목에서 "대통령령으로 정하는 사유"란 다른 주택을 취득한 날부터 3년이 되는 날 현재」
   *    1~5호를 정한다. §156의2는 법 §89**②** 단서의 위임을 받는 조문이라 해당하지 않는다.)
   *
   * 2026-08-25 신설 (C1-03).
   */
  otherHouseAcquisitionDate?: Date;
  /**
   * §89①4호 나목 괄호 — 「3년 이내에 양도하지 못하는 경우로서 대통령령으로 정하는 사유」(시행령 §155⑱ 1~5호).
   *
   * 「다른 주택을 취득한 날부터 **3년이 되는 날 현재**」 한국자산관리공사 매각 의뢰·법원 경매 신청·공매 진행·
   * 정비사업 현금청산금 소송·수용재결·매도청구소송에 해당하면 3년을 넘겨 양도해도 나목이 성립한다.
   * 일시적 2주택(§155①)의 `disposalDelayReason`·원조합원 입주권 행의 `originalMemberDisposalDelayReason`과
   * **같은 값**이다. 선언하지 않으면(모름 포함) 사유가 없는 것으로 본다(혜택 불성립 + 입력 경로 안내).
   *
   * 연혁은 정본 `resolveNaDisposalDelay`가 가른다 — 호별 신설 시기 · 2022.2.15. 전 양도분 「그 방법으로 양도」 요건(2016.3.16. 이후 양도분 ·
   * 그 전은 확인 필요 — 결정 Q-2 (b)) · 2026-11 리뷰 D-06.
   */
  otherHouseDisposalDelayReason?: TemporaryTwoHouseDelayReason;
  /** 나목 ⑱ 사유의 「해당 각 호의 매각 등의 방법으로 양도」 선언 — 2016.3.16.~2022.2.14. 양도분만 읽는다(D-06). */
  otherHouseDisposalDelayDisposedByThatMethod?: boolean;
}

// ──────────────────────────────────────────────────────────────────────────────
// 결과 타입
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 환산취득가 산정 메타 (환산 케이스만 노출).
 * UI 배지 및 valuationMeta anchor 검증용.
 */
export interface RedevelopmentValuationMeta {
  /**
   * 적용 산식 식별자 (legal-codes 상수와 일치):
   * - "actual": 실가 모드 (환산 미사용)
   * - "estimated_post_disclosure_decree_166_3": 일반 환산 산식 (§166③ 단독, 취득일 ≥ 최초공시일)
   * - "estimated_pre_disclosure_decree_164_7":  §164⑦ 본문 산식 (취득일 < 최초공시일)
   *     2단계: 취득당시 기준시가 = A × (B/C) → 환산취득가 = 권리가액 × (위 결과 / D)
   */
  method:
    | "actual"
    | "estimated_post_disclosure_decree_166_3"
    | "estimated_pre_disclosure_decree_164_7"
    | "successor_member_decree_162_1_4"; // 사례 48 — 승계조합원 (안분 미적용)
  /**
   * §166③ 분자 — §164⑦ 발동 시 §164⑦ 본문 산식의 결과(취득당시 기준시가).
   * "successor_member_decree_162_1_4" 분기에서는 undefined (안분 미적용).
   */
  numerator: number | undefined;
  /**
   * 개산공제 base로 실제 사용된 값 = `floor(numerator × 지분율 × 부담부증여 채무비율)`(채무비율은 부담부증여 × 완공 아파트 × §166③일 때만).
   * `numerator`는 물건 전체(100%) 값이므로 표시 산식에는 이 값을 써야 자기 값을 만든다
   * (`feedback_engine_result_display_drift`).
   */
  lumpDeductionBase?: number;
  /**
   * 부담부증여 × 기준시가 모드에서만 — 인가 전 분 개산공제에 쓴 율(3/100 · 미등기 3/1000 — 「소득세법 시행령」 §163⑥).
   * 있으면 `method: "actual"` 슬롯에 실지가 아니라 §159①1호 괄호의 «취득시 기준시가 × 채무비율»이 들어 있다는 뜻이다.
   * 표시 산식이 「실가 모드」로 적지 않고, 적힌 율이 적힌 값을 만들도록 echo한다(`DetailedStatementRedevelopmentBuilders.ts`).
   */
  burdenedGiftStdLumpRate?: number;
  /**
   * 분자(`numerator`)·개산공제 base가 **취득당시 개별공시지가**인가 — 토지만 제공한 §166③ 환산(`originalAssetType="land"`).
   * 표시 산식이 개산공제 근거를 「소득세법 시행령」 §163⑥1호(토지)와 2호 가목(주택)으로 가른다. 없으면 주택 기준시가다(표시 echo · 산식 불변).
   */
  lumpBaseIsLandPrice?: true;
  /**
   * 관리처분 인가일 기준시가 — §166③ 분모.
   * "successor_member_decree_162_1_4" 분기에서는 undefined (안분 미적용).
   */
  denominator: number | undefined;
  /** 단서 적용 근거 */
  rationale: string;
  /**
   * §164⑦ 본문 발동 시 Step 1 상세 (PHD 패턴 — A·Sum_A·Sum_F·산정 결과).
   * 본문 미발동 시 undefined.
   */
  preDisclosureStep1?: {
    /** A: 최초공시 주택가격 (단일 라목값) */
    firstDisclosureHousingPrice: number;
    /** 토지면적 (㎡) */
    landArea: number;
    /** 취득시 토지 ㎡당 단가 (원/㎡) */
    landPricePerSqmAtAcq: number;
    /** 취득시 건물 기준시가 (원) */
    buildingStdPriceAtAcq: number;
    /** 최초공시 당시 토지 ㎡당 단가 (원/㎡) */
    landPricePerSqmAtFirst: number;
    /** 최초공시 당시 건물 기준시가 (원) */
    buildingStdPriceAtFirst: number;
    /** Sum_A = 단가×면적 + 건물 (취득시 합계) */
    sumAtAcq: number;
    /** Sum_F = 단가×면적 + 건물 (최초공시 당시 합계) */
    sumAtFirst: number;
    /** P_A = floor(A × Sum_A / Sum_F) — 취득당시 라목값 추정 */
    computedAcquisitionHousingPrice: number;
    /** 산식 괄호 단서(§164⑧ 준용)로 분모(Sum_F)를 대체한 내역. 준용하지 않았으면 undefined */
    sec164_8?: Sec164_8AppliedDetail;
  };
}

/** 3분할 각 분기의 양도차익·LTHD 상세 */
export interface RedevelopmentBranchDetail {
  /**
   * 양도가액 안분 (의제 또는 안분).
   * - preApproval: 권리가액 (의제)
   * - postApprovalExistingHouse: 인가후양도가액 × 권리가액/분양가
   * - settlement: 인가후양도가액 × 청산금/분양가 (납부) 또는 청산금 수령액 (수령)
   */
  apportionedTransfer: number;

  /**
   * 취득가액 안분 (의제 또는 안분).
   * - preApproval: 실가 또는 환산취득가
   * - postApprovalExistingHouse: 권리가액 (분양가 × 권리가액/분양가)
   * - settlement: 청산금 (납부) 또는 안분 종전 취득가액 (수령)
   */
  apportionedAcquisition: number;

  /** 양도차익 (분기별) */
  gain: number;

  /**
   * 보유기간 (months 단위 — 기존 LTHD 헬퍼 호환).
   * 분기별 §166⑤ 호별 기산:
   * - preApproval (subject="apt"):  취득일 → 신축양도일 (§166⑤2호나목)
   * - preApproval (subject="right"): 취득일 → 관리처분 인가일 (§166⑤1호)
   * - postApprovalExistingHouse (apt): 취득일 → 신축양도일 (§166⑤2호나목)
   * - postApprovalExistingHouse (right): 0 (LTHD 대상 양도차익 부존재)
   * - settlement (apt+pay):     approvalDate → transferDate (§166⑤2호가목)
   * - settlement (apt+receive): acquisitionDate → settlementSaleDate (§95④ + 양도소득세 집행기준 98-162-14)
   * - settlement (right):       0 (LTHD 대상 자산 부존재)
   */
  holdingMonths: number;

  /**
   * 잔여 일수 (months 외 추가 — DATEDIF "d" 보완).
   * 신고서 양식 표 "X년 Y월 Z일" 일관 표시용 (사례 46 = 6년 9월 11일).
   * 기존 사례 44·45 anchor 영향 없음 (optional).
   */
  holdingDays?: number;

  /**
   * 분기별 LTHD 금액.
   * - subject="right" 의 인가후·청산금 분: 0 (대상 부존재 — 금액 0이 아니라 대상 자체 없음)
   * - 묶음 내 동일 LTHD율 적용 (§166⑤2호나목 동일 보유기간 → 동일 율)
   */
  lthd: number;
  /**
   * 장기보유특별공제를 계산한 기존건물분양도차익(시행령 §166②1호) — 인가 전 분과 인가 후 기존주택분의 부호가 달라
   * 두 분기를 상계한 경우에만 **양수였던 분기**에 싣는다(`existingBuildingLthdBases` — 합계가 0 이하면 0). 이때 `lthd = 이 값 × lthdRate`이고,
   * 산식 표시는 `gain` 대신 이 값을 쓴다. 상계하지 않으면 undefined.
   */
  lthdBaseGain?: number;

  /** 적용 LTHD율 (0~0.8, 표1 또는 표2) */
  lthdRate: number;
  /** 공제율 산정 근거 한 줄 — 토지 출자 원조합원의 표1·표2 선택/합산(재산세과-1693 · §95⑤ 유추)일 때만. 단계 표시용 */
  lthdRateBasis?: string;
  /**
   * 표2 단일축 시기(2009~2020 양도)의 보유 연 8%가 적용된 분기 — 거주분이 0이어도 표2라는 표지.
   * 결과 카드의 「적용 표」 라벨이 읽는다(거주분 유무로만 표를 가르면 단일축 표2가 표1로 보인다).
   */
  lthdHoldingOnlyTable2?: true;
  /**
   * 조특법 §97의3 특례를 적용한 분기의 두 항 분해(표시용) — `lthdRate`는 특례율과 일반 공제율을 섞은 값이라 산식에 쓰지 않는다.
   * `lthd = rentalDeduction + nonRentalDeduction` · `rentalGain + nonRentalGain = lthdBaseGain ?? gain`. 특례 미적용이거나 임대분 차익이 0원이면 undefined.
   */
  rental973Lthd?: {
    /** 임대기간 분 양도차익 (조특령 §97의3⑤) */
    rentalGain: number;
    nonRentalGain: number;
    /** 특례율 0.7 · 0.5 */
    overrideRate: number;
    /** 비임대분에 적용한 그 분기의 §95② 공제율 */
    baseRate: number;
    rentalDeduction: number;
    nonRentalDeduction: number;
    /** `baseRate` 중 거주기간별 공제율(표2) — 없으면 undefined. 분기 `lthdResidencePart = nonRentalGain × 이 율` */
    baseResidenceRate?: number;
    /** `baseRate`의 산정 근거(특례 전 `lthdRateBasis`) */
    baseRateBasis?: string;
    /** `baseRate`가 표2 공제율인가 */
    baseTable2?: true;
  };

  // ── 신고서 양식 표시용 부착 필드 (재개발 3분할 표 렌더링) ──

  /** 분기별 취득일자 (기산일) — §166⑤ 호별 정의에 따른 보유기간 시작일 */
  branchAcqDate?: Date;
  /** 분기별 양도일자 (의제일) — §166⑤ 호별 정의에 따른 보유기간 종료일 */
  branchTransferDate?: Date;

  /**
   * 분기별 필요경비.
   * - preApproval: redevPreApprovalExpenses (§166①1호 인가전 양도차익 산식 본문) + (환산 모드 시 개산공제)
   * - postApprovalExistingHouse: redevPostApprovalExpenses (§166①1호 인가후 양도차익 산식 본문)
   * - settlement: 0 (청산금분에는 별도 필요경비 미산정 — 의제양도차익 모형)
   */
  expenses?: number;

  /**
   * 인가 전 분 필요경비 `expenses` 중 **이월과세 증여세 상당액**(「소득세법」 §97의2①3호 — 한도 적용 후, 수령 분기는 `expenses`와 같은 비율로 안분)의 몫.
   * 부담부증여 × 이월과세 A에서만 0보다 크다. `expenses`는 이 값을 **포함**한다(개산공제 또는 실비 + 이 값).
   */
  carryoverGiftTaxExpense?: number;

  /**
   * 분기별 거주기간 시작일 (YYYY-MM-DD, 신고서 양식 입주일 행 표시용).
   * - preApproval: 종전주택 입주일
   * - postApprovalExistingHouse / settlement: 신축주택 입주일
   */
  residenceStartDate?: string;
  /** 분기별 거주기간 종료일 (YYYY-MM-DD, 퇴거일 행 표시용) */
  residenceEndDate?: string;
  /** 분기별 거주개월수 (자동산정 또는 직접입력값) — 거주기간 행 표시용 */
  residenceMonths?: number;

  /**
   * LTHD 보유기간분 금액 (표2 적용 시 분리, 표1은 전액).
   * §95② 단서 표2 = 보유분(최대 40%) + 거주분(최대 40%, 거주2년+ 가드).
   */
  lthdHoldingPart?: number;
  /** LTHD 거주기간분 금액 (표2 활성 시만 양수, 표1은 0) */
  lthdResidencePart?: number;

  /**
   * 12억 안분 전 양도차익 (분기별 원본 양도차익).
   * 1세대1주택 + 12억 초과 안분 적용 케이스에서만 부착. 미적용 케이스에서는 undefined.
   * 신고서 양식 표 "전체 양도차익" 행 표시용.
   * 산식 검산: gainBeforeAllocation = nontaxableGain + gain (안분 후 과세대상)
   */
  gainBeforeAllocation?: number;
  /**
   * 12억 이하 부분에 해당하는 비과세 양도차익 (분기별).
   * §95③·시행령 §160 — gainBeforeAllocation × (1 - taxableRatio).
   * 1세대1주택 + 12억 초과 안분 적용 케이스에서만 부착.
   */
  nontaxableGain?: number;

  /**
   * 12억 안분 직후 분기별 양도차익 (사례 47 비과세 차감 trace 보존용).
   * applyHighValueAllocation 결과 직후 값을 보존하여 settlement 마스킹 후에도
   * DetailedStatement·FilingFormTable·RedevelopmentDetailCard 에서 3단계 분해
   * 시각화 (안분 전 → 안분 후 → 비과세 차감)에 사용.
   *
   * 사례 47 (settlementExemptionApplied=true)에서만 부착. 그 외 undefined.
   * settlement 분기: 마스킹 후 gain=0이 되어도 gainAfterAllocation 보존.
   * preApproval/postApprovalExistingHouse 분기: 안분 결과 그대로 보존 (UI 대칭).
   */
  gainAfterAllocation?: number;

  /**
   * 12억 안분 직후 분기별 LTHD (사례 47 비과세 차감 trace 보존용).
   * gainAfterAllocation 과 쌍. settlement 분기는 표1 강등 후 LTHD 21M.
   * 사례 47 비과세 차감 시각화에 사용.
   */
  lthdAfterAllocation?: number;
}

/**
 * 재개발/재건축 양도 결과 — 3분할 분기별 상세 + 합계.
 *
 * §166②1호 법령은 2묶음 (청산금납부분 + 기존건물분=인가전+인가후기존)이지만,
 * 본 엔진은 UI 가독성 위해 3분할(preApproval / postApprovalExistingHouse / settlement)로 분리.
 * 분배법칙 적용으로 산술 결과는 동일 (사례 44 84,000,126 검증).
 */
export interface RedevelopmentResult {
  /** 인가전 분 (§166②1호 "기존건물분양도차익"의 일부) */
  preApproval: RedevelopmentBranchDetail;

  /**
   * 인가후 기존주택분 (§166②1호 "기존건물분양도차익"의 일부, subject="apt" 만 산출).
   * subject="right" 시 gain·lthd 모두 0 (§95② 본문 괄호 — LTHD 대상 양도차익 부존재).
   */
  postApprovalExistingHouse: RedevelopmentBranchDetail;

  /** 청산금 분 (납부: §166②1호 청산금납부분 / 수령: §166①2호가목) */
  settlement: RedevelopmentBranchDetail;

  /** 합계 */
  total: {
    /** 합계 양도차익 = ① + ②₁ + ②₂ */
    gain: number;
    /** 합계 LTHD */
    lthd: number;
    /** 양도소득금액 = 합계 양도차익 − 합계 LTHD */
    taxableIncome: number;
  };

  /**
   * 분양가 (subject="apt" 만 의미).
   * - 납부: rightsValue + settlementAmount (= 평가액 + 납부청산금)
   * - 수령: rightsValue − settlementAmount
   */
  salePriceTotal?: number;

  /**
   * receiveOnly 모드 활성 여부 — DetailedStatementFormulaBuilders / FilingFormTable의
   * 분기 산식·라벨 결정 신호. RedevelopmentInfo.receiveOnlyMode === true 시 true.
   * 사례 46 — 청산금 수령분 단독 신고에서 settlement 단독 산식 라벨 적용.
   */
  receiveOnlyMode?: boolean;

  /**
   * 완공APT + 청산금 수령 동시신고에서 청산금분 양도일(소유권이전 고시일 다음날)이 신축주택 양도일과
   * **다른 해**이거나 「따로 계산」을 골라 청산금분을 이 계산에서 뺐다 — `settlement` 분기는 0이다(`aptSettlementExclusion`).
   * 표시 계층은 청산금 분 열을 숨긴다.
   */
  settlementOtherYearExcluded?: true;

  /** 위 제외의 사유가 같은 해의 「따로 계산」 답이다(SR1225-33) */
  settlementSeparateExcluded?: true;

  /**
   * 청산금 수령 단독 신고 × 환산의 「소득세법」 §97②2호 단서 비교(지분 반영 · 안분 전 금액).
   * estimatedSide = 환산취득가액 + 개산공제, directSide = 자본적지출·양도비 등. direct면 환산취득가액을 차감하지 않는다.
   * 나목 입력이 없거나 부담부증여면 비교하지 않아 undefined다.
   */
  receiveOnlyProvisoComparison?: { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" };

  /**
   * 단독 신고가 아닌 §166③ 환산의 「소득세법」 §97②2호 단서 비교(2026-12-23 B안 — `compareRedevConversionProviso`).
   * direct면 인가 전 분에서 환산취득가액·개산공제 대신 자본적지출·양도비 합계(나목)를 뺐다. 나목이 없거나 부담부증여면 undefined.
   */
  conversionProvisoComparison?: { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" };

  /**
   * **청산금 수령분이 본 양도가액과 별개의 대가인 경우 그 금액** (표시 전용 echo).
   *
   * 완공APT 양도 + 청산금 수령 동시신고(사례 47)에서 신고 단위는 **두 개의 양도**다 —
   * 신축APT 양도(대가 = `transferPrice`)와 청산금 수령분 양도(대가 = 청산금). 그런데 폼의
   * 양도가액은 앞의 것만 담으므로, 결과탭 합계 열의 「양도가액」이 신고 단위 전체 대가보다
   * 청산금만큼 작다. 그 상태로 취득가액을 역산하면(양도가액 − 필요경비 − 양도차익)
   * **음수 취득가액**이 나온다(사례 47 실측: 2,000,000,000 − 2,100,000,000 = −100,000,000).
   *
   * ⇒ 표시 계층이 합계 양도가액에 더할 수 있도록 엔진이 그 금액을 echo한다. 이 값을 더하면
   *   역산 취득가액이 **납세자의 실제 취득가액과 정확히 일치**한다(사례 47 실측 100,000,000).
   *
   * ⚠️ 청산금 **납부**(pay)는 대가가 아니라 취득원가이므로 undefined다. `receiveOnlyMode`
   *   (청산금 분 단독 신고)도 폼 양도가액이 이미 청산금으로 치환돼 있어 undefined다.
   *   조합원입주권(subject="right") 분기는 `settlement`가 청산금액이 아니라 실지 양도가액을
   *   담으므로(사례 38 실측 320,000,000 = 양도가액) 대상이 아니다.
   *
   * 세액 무영향 — 표시 계층만 읽는다.
   */
  settlementSeparateConsideration?: number;

  /** 환산취득가 산정 메타 (환산 케이스만) */
  valuationMeta?: RedevelopmentValuationMeta;

  /**
   * 사례 48 — 승계조합원 분기 활성 여부.
   * DetailedStatementRedevelopmentBuilders.getBranchLabels() 분기·buildLthdEmitLines·
   * RedevelopmentDetailCard 산식 분기 트리거.
   *
   * true 시:
   *  - preApproval·settlement 분기는 0 fill (안분 우회)
   *  - postApprovalExistingHouse 만 primary 값 (단순 차감)
   *  - successorMemberDetail 부착
   *
   * 근거: 사전-2019-법령해석재산-0649 + 시행령 §162①4호.
   */
  successorMemberApplied?: boolean;

  /**
   * 사례 48 — 승계조합원 분기 상세 (UI 표시·anchor 검증용).
   * successorMemberApplied === true 시에만 부착.
   */
  successorMemberDetail?: {
    /** 분기 활성 (= successorMemberApplied) */
    applied: boolean;
    /** 사용검사필증 교부일 (= input.redevelopment.completionDate) */
    completionDate: Date;
    /** 보유일수 (준공일 ~ 양도일) */
    holdingDaysFromCompletion: number;
    /** 단기세율 적용 여부 (보유 < 24개월) */
    shortTermRateApplied: boolean;
    /** 취득가액 산정 방식 — 매매 승계만 추계 3종(계획서 redev-successor-apt-estimate Q-1 a) */
    acquisitionMethod?: "actual" | "appraisal" | "salesCase" | "converted";
    /** 추계 — 개산공제(§163⑥ · 사용승인일 당시 기준시가 × 율 · 지분 축소 후) */
    estimatedDeduction?: number;
    /** 추계 — 감정가액·매매사례가액 또는 환산취득가액(단서 채택이어도 비교에 쓴 값) */
    estimatedValue?: number;
    /** 추계 — 사용승인일 당시 기준시가(물건 전체) */
    standardPriceAtAcquisition?: number;
    /** 환산 — §97②2호 단서 비교(가목 환산+개산공제 vs 나목 자본적지출·양도비 등) */
    necessaryExpenseSwap?: { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" };
    /** [echo · 표시 전용] 추계 본문이라 개산공제로 갈음되어 차감하지 않은 자본적지출·양도비 등. 단서 채택·0이면 없다 */
    notDeductedExpense?: number;
    /** 감정가액·환산 · 사용승인일부터 5년 이내 — 일반 신축이면 §114의2 가산세 대상. 승계조합원에는 적용하지 않고 고지만 한다(Q-2 a) */
    penalty114_2Unapplied?: boolean;
    /**
     * 부담부증여 × 환산(K-5)·기준시가 — 승계 분기가 고른 필요경비(Q-52 a). §159 명세의 택일은 재개발 전용 칸(인가 후 필요경비)을 모르므로
     * 부담부증여 카드는 이 값으로 필요경비 줄을 그린다(계획서 remaining-4-measurements §F.4).
     */
    burdenedGiftExpense?: {
      /** 승계 분기가 읽은 §159 산정방식 — 표시 문구가 기준시가와 환산을 가른다 */
      method?: "converted" | "standard_price";
      /** §159 안분 취득가액(택일 전) */
      value: number;
      /** 개산공제(택일 전) */
      deduction: number;
      swap?: { estimatedSide: number; directSide: number; chosen: "estimated" | "direct" };
    };
  };

  /**
   * §163⑥ 개산공제 — 환산 모드 시 취득당시 라목값 × 3% (원, 정수).
   * 인가전 양도차익에서 차감됨. 실가 모드 시 0 또는 undefined.
   */
  estimatedLumpDeduction?: number;

  /** 부담부증여 × 이월과세 A — 증여세 상당액 중 인가 전 분 양도차익 한도를 적용해 필요경비에 산입한 금액(「소득세법」 §97의2①3호). 입력이 없으면 undefined. */
  carryoverGiftTaxApplied?: number;
  /** 위 한도 — 인가 전 분 양도차익(증여세 산입 전, 0 하한). */
  carryoverGiftTaxCap?: number;

  /**
   * §95③·시행령 §160 12억 초과 안분 결과.
   * 1세대1주택 + 양도가액 > 12억 시만 부착. 그 외 undefined.
   */
  highValueAllocation?: {
    /** 비과세 양도차익 = totalGain × min(transferPrice, 12억) / transferPrice */
    nontaxableGain: number;
    /** 과세 양도차익 = totalGain × max(0, transferPrice − 12억) / transferPrice */
    taxableGain: number;
    /** 과세 비율 = (transferPrice − 12억) / transferPrice (float, 표시·로그용) */
    taxableRatio: number;
    /** 비과세 기준 (= 1,200,000,000 상수) */
    nontaxableThreshold: number;
  };

  /**
   * 완공APT 청산금 **수령분** 전액 비과세 적용 여부 (사례 47 동시신고 · 사례 46 단독신고).
   *
   * 트리거 (AND · L-12 2026-09-28 개정): subject === "apt" AND settlementDirection === "receive"
   *   AND exemptionEligibleAtApproval === true AND 청산금분 양도일 현재 1세대1주택
   *   AND rightsValue ≤ 기준금액(청산금분 양도일 시점 — 6억·9억·12억).
   *   권리가액이 기준금액을 넘으면 이 플래그 대신 `settlementHighValueAllocation`.
   *
   * true 시:
   *   - settlement.gain → 0 (마스킹, totalGain 재계산용)
   *   - settlement.lthd → 0 (마스킹, totalLthd 재계산용)
   *   - settlement.gainAfterAllocation = 마스킹 전 안분 후 양도차익 (trace 보존)
   *   - settlement.lthdAfterAllocation = 마스킹 전 안분 후 LTHD (trace 보존)
   *   - exemptedGain = settlement.gainAfterAllocation (별도 메타)
   *   - exemptedLthd = settlement.lthdAfterAllocation (별도 메타)
   *
   * 44/45(pay 모드)·입주권에서는 undefined.
   * 근거: 부동산거래관리과-380 · 사전-2022-법규재산-1282 · 서면-2016-법령해석재산-2705 +
   *       PDF 사례수정 2 (2)-1번 주석.
   */
  settlementExemptionApplied?: boolean;

  /**
   * 청산금 수령분 **고가주택 안분** — 권리가격(§166④1호)이 청산금분 양도일의 기준금액을 넘을 때
   * (서면-2016-법령해석재산-2705 질의2 · 부동산납세과-1850 → 「소득세법」 §95③ · 시행령 §160①).
   *
   * 청산금분 과세대상 양도차익 = 청산금분 양도차익 × (권리가격 − 기준금액) ÷ 권리가격.
   * **신축주택의 안분 비율과 무관**하다(L-12). `settlement.gainBeforeAllocation`·`nontaxableGain`도
   * 함께 채워 신고서 비과세 행이 그대로 읽는다.
   */
  settlementHighValueAllocation?: {
    rightsValue: number;
    /** 청산금분 양도일 시점 기준금액 */
    threshold: number;
    /** (권리가격 − 기준금액) ÷ 권리가격 (float, 표시용 — 계산은 정수 분수연산) */
    taxableRatio: number;
    gainBeforeAllocation: number;
    taxableGain: number;
    nontaxableGain: number;
  };

  /**
   * 사례 47 비과세로 차감된 양도차익 (= settlement.gainAfterAllocation).
   * CalculationStep·DetailedStatement 3단계 분해 시각화·FilingFormTable 비과세 행에 사용.
   * settlementExemptionApplied === true 시에만 부착.
   */
  exemptedGain?: number;

  /**
   * 사례 47 비과세로 차감된 LTHD (= settlement.lthdAfterAllocation).
   * exemptedGain 와 쌍. settlement 분기는 표1 강등 후 LTHD 21M(사례수정 2 기준).
   * settlementExemptionApplied === true 시에만 부착.
   */
  exemptedLthd?: number;

  /**
   * 사례 36 — §89①4호 가목 1세대1입주권 비과세 적용 여부.
   *
   * 트리거 (AND 4조건):
   *   1. subject === "right"
   *   2. exemptionEligibleAtApproval === true (인가일 기준 자기선언)
   *   3. householdHousingCount === 0 AND householdRightCount === 1 (양도일 현재 1세대1입주권)
   *   4. transferPrice ≤ 12억 (단서 미발동)
   *
   * true 시: 3분기 모두 gain=0·lthd=0 마스킹 → total.taxableIncome=0 → 산출세액 0.
   * 12억 초과 시 미적용 — applyOneRightExemption 내부에서 안분 과세분만 남김.
   *
   * 법령 근거: 소득세법 §89①4호 가목 본문 + 시행령 §154 (1세대 범위)
   * 국세청 해석례: "고가주택에 해당하는 조합원입주권 양도차익 산정방법" (2010.11.01, 2008.01.10 등 7건)
   */
  oneRightExemptionApplied?: boolean;

  /**
   * 사례 36 — §89①4호 각 목 외의 부분 단서 12억 초과 안분 과세 적용 여부.
   *
   * subject="right" + 비과세 요건 충족 + transferPrice > 12억 시 true.
   * applyOneRightExemption 내부에서 안분 후 비과세분을 마스킹하고 과세분만 남김.
   * highValueAllocation (사례 45 apt 분기) 과 별개 — 두 플래그는 mutually exclusive.
   *
   * 법령 근거: §89①4호 각 목 외의 부분 단서 + §95③ + 시행령 §160 (안분 산식)
   */
  oneRightHighValueApplied?: boolean;

  /**
   * **§89①4호의 어느 목으로 비과세·안분이 성립했는가** (2026-08-25 신설 — C1-03).
   *
   *   · `"ga"` — 가목: 양도일 현재 다른 주택 **또는 분양권**을 보유하지 아니할 것
   *   · `"na"` — 나목: 1조합원입주권 외 1주택 보유(분양권 미보유) + 그 1주택 취득일부터 3년 이내 양도
   *
   * 두 목은 **택일**이고 요건·세액 효과가 다르므로, 결과 화면·신고서가 「어느 목으로 비과세가
   * 났는지」를 표시할 수 있어야 한다. 종전에는 나목 경로 자체가 없어 가목만 존재했고,
   * 12억 안분은 목과 무관하게 「세대 주택수 1」로 발동했다(E3-03).
   *
   * undefined = §89①4호 불성립(과세) 또는 subject !== "right".
   */
  oneRightExemptionClause?: "ga" | "na";

  /**
   * **완공 신축주택(subject="apt") §89①3호가목 전액 비과세 적용 여부** (2026-08-25 신설 — E3-01).
   *
   * 종전에는 재개발 분기가 `transfer-tax.ts` STEP 0.65에서 조기 반환하며 `checkExemption`을
   * 건너뛰어 **§95③ 12억 초과 안분만** 구현돼 있었다. 그 결과 1세대1주택 요건을 갖춘 완공
   * 신축주택이 양도가액 **12억 이하**면 전액 과세되고, 12억을 1원 넘기면 안분으로 세액이 0에
   * 수렴하는 **불연속**이 생겼다(실측: 12억 98,241,000원 → 12억+1원 0원).
   *
   * true 시: 3분기 모두 gain=0·lthd=0 마스킹 → total.taxableIncome=0 → 산출세액 0.
   * 판정 자체는 이 모듈이 하지 않는다 — `transfer-tax.ts`가 일반 주택 경로와 **같은**
   * `checkExemption`을 태워 넘긴 결과를 그대로 쓴다(판정 이중화 금지).
   *
   * 법령 근거: 소득세법 §89①3호 가목 + 시행령 §154①(보유·거주 요건)·§160(고가주택)
   * 대응 관계: subject="right"의 `oneRightExemptionApplied`(§89①**4호**)와 mutually exclusive.
   */
  aptOneHouseExemptionApplied?: boolean;

  /**
   * 배우자 이월과세를 적용해 기존건물분 거주에 증여 전 거주를 더한 경우(사전-2022-법규재산-0523) — 표시용.
   * `months` = 더한 개월 · `existingMonths` = 기존건물분 공제율에 쓴 거주 전체(종전 + 신축 + 더한 개월).
   */
  carriedResidence?: { months: number; existingMonths: number };

  /**
   * LTHD 분기별 거주월수 귀속 (디버그·결과카드 표시용).
   * 사전법령해석재산 2020-386 + 시행령 §154⑧ 적용 결과 노출.
   * 1세대1주택 redev 케이스에서만 부착.
   */
  lthdResidenceAttribution?: {
    /** 기존건물분 거주월수 = prior + new (§154⑧ 통산) */
    existingResidenceMonths: number;
    /** 청산금분 거주월수 = new (해석례 2020-386) */
    payResidenceMonths: number;
    /** 기존건물분 적용 표 */
    existingTable: "table1" | "table2";
    /** 청산금분 적용 표 */
    payTable: "table1" | "table2";
    /** 표2가 2009~2020 양도분의 보유 연 8% 단일축(거주분 없음)인 경우 — 라벨이 「보유 + 거주」로 나가지 않게 */
    table2HoldingOnly?: true;
    /** 종전주택 거주기간(입주일·퇴거일, YYYY-MM-DD) — 결과 카드 산정 근거 표시용. UI 자동산정 입력 시 부착 */
    priorPeriod?: { start: string; end: string };
    /** 신축주택 거주기간(입주일·퇴거일, YYYY-MM-DD) — 결과 카드 산정 근거 표시용. UI 자동산정 입력 시 부착 */
    newPeriod?: { start: string; end: string };
  };

  /**
   * 사례 39 — 주택 출자 입주권(right+receive) 환산취득가 echo 필드 (UI 결과 카드 표시용).
   *
   * originalAssetType="housing" + subject="right" + settlementDirection="receive" +
   * useEstimatedAcquisition=true 분기에서만 부착.
   * 그 외(토지 출자·실가·승계조합원) 분기에서는 undefined.
   *
   * 법령 근거:
   *   §166③ 환산취득가, §163⑥ 개산공제, §166⑤1호 LTHD 보유기간
   */
  housingContribDetail?: {
    /** §166③ 환산취득가 (원) = floor(권리가액 × 취득당시PHD / 인가당시PHD) */
    convertedAcquisition: number;
    /** §163⑥ 개산공제 (원) = floor(취득당시PHD × 3%) */
    estimatedDeduction: number;
    /** 취득당시 개별주택가격 (원, §166③ 분자) */
    housingStdPriceAtAcq: number;
    /** 인가당시 개별주택가격 (원, §166③ 분모) */
    housingStdPriceAtApproval: number;
    /** 인가전 분 LTHD (원) */
    preApprovalLTHD: number;
    /** 인가후 분 LTHD = 0 (§95② 본문 괄호) */
    postApprovalLTHD: number;
    /** LTHD 보유기간 시작일 = 취득일 (§166⑤1호) */
    lthdHoldingStartDate: Date;
    /** LTHD 보유기간 종료일 = 인가일 (§166⑤1호) */
    lthdHoldingEndDate: Date;
  };

  /**
   * 사례 37 — 토지 출자 입주권 환산취득가 echo 필드 (UI 결과 카드 표시용).
   *
   * originalAssetType="land" + useEstimatedAcquisition=true 분기에서만 부착.
   * 그 외(주택 출자·실가·승계조합원) 분기에서는 undefined.
   *
   * 법령 근거:
   *   §166③  환산취득가, §163⑥ 개산공제, §166⑤1호 LTHD 보유기간
   */
  landContribDetail?: {
    /** §166③ 환산취득가 (원) */
    convertedAcquisition: number;
    /** §163⑥ 개산공제 (원) = floor(개산공제 base × 율) */
    estimatedDeduction: number;
    /** [echo] 개산공제 base — 지분 기준시가(`computeLumpSumDeductionBase`). 이 필드가 생기기 전에 저장된 결과에는 없다. */
    estimatedDeductionBase?: number;
    /** [echo] 개산공제율 — 3/100(미등기 3/1000, 소득세법 시행령 §163⑥1호). 이 필드가 생기기 전에 저장된 결과에는 없다. */
    estimatedDeductionRate?: number;
    /** 취득당시 토지 기준시가 (원, §166③ 분자) */
    landStdPriceAtAcq: number;
    /** 관리처분인가 당시 토지 기준시가 (원, §166③ 분모) */
    landStdPriceAtApproval: number;
    /** 인가전 분 LTHD (원) */
    preApprovalLTHD: number;
    /** 인가후 분 LTHD = 0 (§95② 본문 괄호) */
    postApprovalLTHD: number;
    /** LTHD 보유기간 시작일 = 취득일 (§166⑤1호) */
    lthdHoldingStartDate: Date;
    /** LTHD 보유기간 종료일 = 인가일 (§166⑤1호) */
    lthdHoldingEndDate: Date;
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// 사례 37 — 토지 출자 입주권 환산 결과 타입
// ──────────────────────────────────────────────────────────────────────────────

/**
 * 토지 출자 입주권 환산취득가 산정 결과.
 *
 * `lib/tax-engine/redevelopment-land-contribution.ts` 의
 * `calcRedevLandContribEstimated()` 반환값.
 *
 * 법령 근거:
 * - 시행령 §166③ — 환산취득가 = floor(권리가액 × 취득당시 토지기준시가 / 관리처분 직전 토지기준시가)
 * - 시행령 §163⑥ — 개산공제 = floor(취득당시 토지기준시가 × 3%)
 * - 시행령 §166⑤ 1호 — LTHD 보유기간 = 취득일 ~ 관리처분 인가일
 * - 본법 §95② 본문 괄호 — 인가전 분만 LTHD 적용, 인가후 0
 */
export interface RedevLandContribResult {
  /** §166③ 환산취득가 (원, 정수) = floor(권리가액 × landStdPriceAtAcq / landStdPriceAtApproval) */
  convertedAcquisition: number;

  /** §163⑥ 개산공제 (원, 정수) = floor(landStdPriceAtAcq × 3%) */
  estimatedDeduction: number;

  /**
   * 인가전 양도차익 (원, 정수).
   * = 권리가액 − 환산취득가 − 개산공제
   * (preApprovalExpenses 는 본 PR에서 강제 0 — 후속 PR에서 optional 추가)
   */
  preApprovalGain: number;

  /**
   * 인가후 양도차익 (원, 정수).
   * = 양도가액 − 권리가액 − 청산금 불입액 (시행령 §166①1호 인가후 산식)
   */
  postApprovalGain: number;

  /** 양도차익 합계 = preApprovalGain + postApprovalGain */
  totalGain: number;

  /**
   * 인가전 분 LTHD (원, 정수).
   * §95② 본문 괄호: 인가전 분만 표1 보유분 적용.
   */
  preApprovalLTHD: number;

  /**
   * 인가후 분 LTHD — 항상 0.
   * 본문 괄호: "관리처분 인가 전 토지·건물분에 한정"
   * → 권리 양도이므로 인가후 분은 LTHD 배제.
   */
  postApprovalLTHD: number;

  /** LTHD 합계 = preApprovalLTHD + postApprovalLTHD */
  totalLTHD: number;

  /** LTHD 보유기간 시작일 = 취득일 (시행령 §166⑤ 1호) */
  lthdHoldingStartDate: Date;

  /** LTHD 보유기간 종료일 = 관리처분 인가일 (시행령 §166⑤ 1호) */
  lthdHoldingEndDate: Date;

  /** 만 보유 연수 (년, 정수 — 표1 공제율 조회용) */
  lthdHoldingYears: number;

  /** 표1 공제율 (0~0.30) */
  lthdRate: number;
}
