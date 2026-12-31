/**
 * 재개발/재건축(redevelopment) 폼 슬라이스.
 *
 * calc-wizard-asset.ts 800줄 정책으로 분리.
 * AssetForm은 이 slice를 extends하여 합성.
 *
 * 법령 근거: 소득세법 시행령 §166 (재개발/재건축 양도차익 산정 본문) + §164⑦ 단서 + §166⑤ LTHD 분기.
 *
 * 본 PR UI 는 사례 44 (APT-환산-납부-주택출자) 만 노출.
 * 엔진은 사례 36~46 매트릭스 전체 지원.
 */

/** 재개발/재건축 입력 묶음 — AssetForm에 mix-in. */
export interface RedevelopmentFormSlice {
  // ── 분기 결정 ToggleCard·RadioCardGroup ──

  /**
   * 양도 대상.
   * - "right": 입주권 양도 (사례 36~39)
   * - "apt":   완공 APT 양도 (사례 40~46)
   * - "":      미선택
   * 본 PR UI 는 "apt" 만 노출 (입주권 후속 PR).
   */
  redevSubject: "" | "right" | "apt";

  /**
   * 인가 법령 근거 — §95② 본법 단서에 등재된 두 가지.
   * - "urban_renovation_art_74": 도시정비법 §74 관리처분계획 인가 (재개발/재건축 본류)
   * - "small_housing_art_29":    빈집소규모정비법 §29 사업시행계획 인가 (소규모정비)
   * 본 PR UI 는 §74 만 노출. §29 슬롯은 후속 PR 마이그레이션 회피용 사전 도입.
   */
  redevApprovalLawBasis: "" | "urban_renovation_art_74" | "small_housing_art_29";

  /**
   * 출자 자산 — subject="apt" 시 필요.
   * - "land":    토지출자 (사례 40~43)
   * - "housing": 주택출자 (사례 44~46)
   * subject="right" 시 무시.
   * 본 PR UI 는 "housing" 만 노출.
   */
  redevOriginalAssetType: "" | "land" | "housing";

  /** 청산금 방향. 본 PR UI 는 "pay" 만 노출. */
  redevSettlementDirection: "" | "pay" | "receive";

  // ── 일정·금액 (CurrencyInput / DateInput) ──

  /** 관리처분/사업시행계획 인가일 (도정법 §74 또는 빈집소규모법 §29, YYYY-MM-DD) */
  redevApprovalDate: string;

  /**
   * 청산금 수령 시 양도일 — 소유권이전 고시일 다음날.
   * 소득세법 시행령 §162①9호 단서 · 양도소득세 집행기준 98-162-14.
   * redevSettlementDirection === "receive" 시 필수. YYYY-MM-DD.
   */
  redevSettlementSaleDate: string;

  /**
   * 권리가액 (원, 인가전 분 양도가액으로 의제).
   * 시행령 §166④ 평가액 = 관리처분계획에 따라 정하여진 가격.
   */
  redevRightsValue: string;

  /** 청산금 (원, 절댓값) */
  redevSettlementAmount: string;

  /** 인가전 분 필요경비 (원). 법 §97①2·3호 + 시행령 §163⑥. */
  redevPreApprovalExpenses: string;

  /** 인가후 분 필요경비 (원, 사례 44 = 0). §166①1호 인가후양도차익 산식 본문에 등장. */
  redevPostApprovalExpenses: string;

  // ── 환산 모드 입력 (useEstimatedAcquisition=true 시) ──

  /**
   * @deprecated 단일 합산 입력 — 옛 인터페이스. 신규 케이스에선 PHD 패턴 필드 사용.
   * sessionStorage 호환을 위해 필드 자체는 유지하되 UI 노출 제거.
   */
  redevAcquisitionStdPrice: string;

  /**
   * @deprecated 단일 합산 입력 — 옛 인터페이스. 신규 케이스에선 redevManagementDisposalHousingPrice 사용.
   */
  redevManagementDisposalStdPrice: string;

  /**
   * @deprecated 단일 합산 입력 — 옛 인터페이스. 신규 케이스에선 PHD 패턴 Sum_F 산정으로 대체.
   */
  redevFirstDisclosureStdPrice: string;

  /**
   * 개별주택/공동주택가격 최초 공시일 (§164⑦ 본문 트리거, YYYY-MM-DD).
   * acquisitionDate < redevFirstDisclosureDate 시 §164⑦ 본문 산식 발동.
   */
  redevFirstDisclosureDate: string;

  /**
   * §164⑦ 본문 산식 — A: 최초공시 주택가격 (원, 단일 라목값).
   * 산식: 취득당시 라목값 = A × (Sum_A / Sum_F)
   * 본문 발동 시 필수.
   */
  redevFirstDisclosureHousingPrice: string;

  // ── PHD 패턴 (토지 ㎡당 단가 × 면적 + 건물 기준시가) ──
  // §164⑦ 본문 발동 시 Sum_A·Sum_F 산정용. 본문 미발동 시 사용 안 함.

  /**
   * 토지면적 (㎡) — **단일 면적, 시점별 동일**.   *
   * ⚠️ **단일 필드를 2시점 쌍으로 확장하지 말 것**(2026-07-30 F2 검토 결론).
   *    엔진이 시점별 **단가**에 **같은 면적**을 곱하므로 환산 산식에서 면적이 약분되고
   *    비율은 단가비만 반영한다 — 즉 단일성이 **정확성의 근거**다. 2시점으로 나누면
   *    취득/양도에 다른 면적이 들어가 면적비가 단가비를 상쇄해 **양도차익이 0이 되는**
   *    왜곡(B-4)이 재발한다. anchor `area-axis-single-field-invariant.anchor.test.ts`.
   */
  redevLandArea: string;

  /** 취득시 토지 ㎡당 단가 (원/㎡) — Vworld API 조회 + 면적 자동계산 */
  redevLandPricePerSqmAtAcq: string;

  /** 취득시 건물 기준시가 (원, 총액) — 수동 입력 */
  redevBuildingStdPriceAtAcq: string;

  /** 최초공시 당시 토지 ㎡당 단가 (원/㎡) — Vworld API 조회 + 면적 자동계산 */
  redevLandPricePerSqmAtFirst: string;

  /** 최초공시 당시 건물 기준시가 (원, 총액) — 수동 입력 */
  redevBuildingStdPriceAtFirst: string;

  // ─ §164⑦ 산식 괄호 단서(§164⑧ 준용) 전기 자료 — 두 시점 합계가 같을 때만 쓴다(`lib/calc/redev-phd-same-sum.ts`) ─
  /** 전기(취득 직전 고시분) 토지 ㎡당 개별공시지가 (원/㎡) */
  redevPhdPriorLandPricePerSqm: string;
  /** 전기 건물 기준시가 (원, 총액) — "0"은 자료 있음, ""은 미입력 */
  redevPhdPriorBuildingStdPrice: string;
  /** 기준시가 조정월수 (「소득세법 시행규칙」 §80②1호) — 비우면 계산하지 않는다(12로 대신하지 않음) */
  redevPhdAdjustMonths: string;
  /** 위 자료를 적용할 때의 취득일·최초공시일·지번. 지금 값과 다르면 다른 취득의 자료라 쓰지 않는다. 서버로 보내지 않는다. */
  redevPhdPriorBasis: string;

  /**
   * D — 관리처분 인가일 주택공시가격 (원, 단일 라목값).
   * 환산 모드 + 환산취득가 산정 시 필수 (§166③ 분모).
   * 관리처분 인가일에는 라목값이 이미 공시되어 있으므로 단일 입력으로 충분.
   */
  redevManagementDisposalHousingPrice: string;

  /**
   * 본문 미발동 시 — 취득당시 주택공시가격 (원, 단일 라목값).
   * 취득일 ≥ 최초공시일 또는 최초공시일 미입력 케이스 (사례 44 회귀 경로).
   */
  redevAcquisitionHousingPrice: string;

  /**
   * 출자한 종전 공동주택의 동·호 — 위 공시가격 조회 전용(UI only, API·엔진 미전달).
   * 소재지의 `addressDong`·`addressHo`는 완공된 신축 세대라 종전 세대를 가리키지 못한다.
   */
  redevPriorHouseDong: string;
  redevPriorHouseHo: string;

  /**
   * 실가 모드 인가전 분 종전 주택 취득가액 (실거래가, 원).
   * useEstimatedAcquisition === false 시 §166①1호 인가전 분 차감 기준.
   * 환산 모드 시 무시 (validate skip).
   *
   * 직전 PR(C안)에서 상단 일반 `fixedAcquisitionPrice` 입력 영역이 재개발 케이스에서 숨겨졌으므로
   * §166 섹션 내부 별도 입력 위치로 분리. 사례 45/46 시나리오 브라우저 재현 보장.
   */
  redevActualAcquisitionPrice: string;

  // ── 사례 45 — 거주월수 분리 입력 (1세대1주택 + 12억 초과 분기) ──
  //
  // 법령 근거: 시행령 §154⑧1호 (재건축 보유·거주 통산) + 사전법령해석재산 2020-386 (청산금분 거주 분리).
  // 가시성: assetKind === "redevelopment_apt" + isOneHousehold + householdHousingCount === 1.
  // 미입력 시 빈문자열. silent 0 채우기 금지.

  /**
   * 종전주택 거주개월수 (정수, 개월 단위).
   * 종전주택 취득일~관리처분 또는 그 이후 철거 전까지 실제 거주개월수.
   * 기존건물분 LTHD 표2 거주분 = prior + new (§154⑧1호 통산).
   */
  redevPriorHouseResidenceMonths: string;

  /**
   * 신축주택 거주개월수 (정수, 개월 단위).
   * 준공검사일~양도일 사이 신축아파트 실거주개월수.
   * 청산금납부분 LTHD 표2 진입 가드 (해석례 2020-386).
   */
  redevNewHouseResidenceMonths: string;

  // ── 거주기간 자동산정 입력 (입주일·퇴거일, YYYY-MM-DD) ──
  //
  // 사용자가 거주개월수를 직접 계산하지 않고 입주일/퇴거일을 입력하면 UI 가 monthsBetween으로
  // 자동 산정해 위 *ResidenceMonths 필드에 함께 기록한다.
  // 4필드 모두 비어있으면 기존 *ResidenceMonths 직접 입력 경로(legacy fallback)를 사용한다.

  /** 종전주택 입주일 (YYYY-MM-DD) */
  redevPriorResidenceStartDate: string;
  /** 종전주택 퇴거일 (YYYY-MM-DD) — 일반적으로 관리처분 인가일 또는 철거일 */
  redevPriorResidenceEndDate: string;
  /** 신축주택 입주일 (YYYY-MM-DD) — 일반적으로 준공검사일·입주가능일 */
  redevNewResidenceStartDate: string;
  /** 신축주택 퇴거일 (YYYY-MM-DD) — 일반적으로 양도일 */
  redevNewResidenceEndDate: string;

  // ── 사례 46 — 청산금 수령분 단독 신고 ──

  /**
   * 청산금 수령분 단독 신고 모드 (사례 46).
   * "yes" 시 인가전·인가후 양도차익 0 강제, settlement 단독 산정.
   * 근거는 §166①2호 가목이 아니라 **분할양도**(법 §88·§95①·§100 · 법규재산2012-358).
   * - "":   기본값 (legacy 사례 44·45 동일 분기 진입)
   * - "yes": 단독 신고 모드 진입
   * - "no":  명시적 OFF (사용자 의도 — UI 상에서 미러)
   */
  redevReceiveOnlyMode: "" | "yes" | "no";

  /**
   * 관리처분계획인가일 기준 1세대1주택 비과세 보유·거주 요건 충족 여부 (override).
   * 청산금 수령분에서는 종전주택을 **조합에 제공한 때까지의 보유(거주) 요건**이다
   * (부동산거래관리과-380 후단). 판정 기준일(1세대1주택)은 청산금분 양도일이다 — 아래
   * `redevOneHouseAtSettlementSale`. (종전 주석의 「서면2016-법령해석재산-2705 — 판정 시점」은 L-12 정정.)
   * UI 자동 산정: monthsBetween(acquisitionDate, redevApprovalDate) ≥ 24 → "yes".
   * 빈문자열 = 자동 산정값 사용. "yes"/"no" = 사용자 override.
   */
  redevExemptionEligibleAtApproval: "" | "yes" | "no";

  /**
   * **청산금분 양도일(소유권이전 고시일 다음날) 현재 1세대1주택인가** — 자기선언 (L-12, 2026-09-28).
   *
   * 완공APT + 청산금 수령 **동시신고** 전용(`settlementOneHouseAtSaleInScope`). 세대 입력은 신축주택
   * 양도일의 사실이라 청산금분 양도일의 주택 수를 대신하지 못한다(사전-2022-법규재산-1282).
   * - "":    미선택 → 두 날이 같으면 세대 입력으로 판정, 다르면 판정 불가(청산금분 비과세 미적용 + 경고)
   * - "yes": 그 날 현재 1세대1주택
   * - "no":  그 날 현재 1세대1주택 아님
   */
  redevOneHouseAtSettlementSale: "" | "yes" | "no";

  /**
   * 완공APT + 청산금 수령 동시신고에서 **청산금분을 빼고 신축주택분만 계산**하는가(SR1225-33 · 범위 `settlementSeparateInScope`).
   * 두 양도일의 다주택 중과 결론이 갈리는 입력은 이 답이 있어야 계산한다 — 청산금분은 단독 신고로 따로 계산한다.
   */
  redevSettlementSeparate: "" | "yes";

  /**
   * 관리처분계획인가일 **이후에도 기존주택이 철거되지 않고 사실상 주거용으로 사용**되었는가
   * (사전-2019-법령해석재산-0739 · 2021.07.23). `"yes"`면 아래 종료일까지를 보유기간에 합산한다.
   *
   * ⚠️ **표시 전용 — API로 보내지 않는다.** 엔진은 `exemptionEligibleAtApproval` 불리언만 보고,
   *    그 판정은 국세청이 「**사실판단할 사항**」이라 못박은 영역이라 사용자 선언이 정본이다.
   *    이 두 필드는 ③-c 카드의 **자동 제안 기간**을 정확하게 만드는 데만 쓴다.
   */
  redevPostApprovalHousingUse: "" | "yes";

  /**
   * 위 사실상 주거용 사용의 **종료일**(철거일 또는 주거용 사용 종료일) — `yyyy-MM-dd`.
   *
   * 「양도일까지」가 아니다 — 예규는 **철거되지 않고 사실상 주거용으로 사용된 기간**만 합산한다.
   * 철거 후 양도일까지의 기간을 포함하면 과대 산정이다.
   */
  redevPostApprovalHousingUseEndDate: string;

  // ── 사례 36 — 1세대1입주권 비과세 C-1 안전장치 ──

  /**
   * 인가일 기준 종전주택 보유 월수 (C-1 안전장치 a — 자동 검증용).
   *
   * 24개월 미만 시 UI 경고 카드(b) 노출 (차단 X — 자기선언 우선).
   * 빈문자열 = 미입력 (UI 경고 미발동). 음수 불가.
   * 법령 근거: §89①4호 가목 → §89①3호 가목 보유 2년 요건.
   */
  redevPriorHouseHoldingMonths: string;

  /**
   * **§89①4호 「나」목 전용** — 양도일 현재 세대가 보유한 「그 1주택」의 취득일 (YYYY-MM-DD).
   *
   * 나목: 「양도일 현재 1조합원입주권 외에 **1주택**을 보유한 경우(분양권을 보유하지 아니하는
   * 경우로 한정한다)로서 **해당 1주택을 취득한 날부터 3년 이내**에 해당 조합원입주권을 양도할 것」
   *
   * 세대 주택 수가 **1채일 때만** 의미가 있다(0채는 가목·2채 이상은 어느 목도 불성립).
   * 빈문자열 = 미입력 → 3년 요건을 판정할 수 없으므로 나목 미적용(비과세·12억 안분 모두 없음).
   */
  redevOtherHouseAcquisitionDate: string;
  /**
   * **§89①4호 「나」목 괄호** — 「3년 이내에 양도하지 못하는 경우로서 대통령령으로 정하는 사유」(시행령 §155⑱ 1~5호).
   *
   * 「다른 주택을 취득한 날부터 **3년이 되는 날 현재**」 한국자산관리공사 매각 의뢰·법원 경매 신청·공매 진행·
   * 정비사업 현금청산금 소송·수용재결·매도청구소송에 해당하면 3년을 넘겨도 나목이 성립한다(S05-4).
   * 빈문자열 = 해당 없음/모름 → 사유가 없는 것으로 보아 3년 기한만 본다(모름 = 혜택 불성립).
   */
  redevOtherHouseDisposalDelayReason: "" | "kamco" | "auction" | "public_sale" | "cash_settlement_suit" | "expropriation_suit";
  /** 나목 ⑱ 사유의 「해당 각 호의 매각 등의 방법으로 양도」 선언 — 2016.3.16.~2022.2.14. 양도분만 묻는다(2026-11 리뷰 D-06 · Q-2 (b)). */
  redevOtherHouseDisposalDelayDisposedByThatMethod: boolean;
  /**
   * **§89①4호 본문 — 토지만 출자한 입주권의 「기존주택 소유 세대」** (#13 · 2026-10-11 결정 B).
   *
   * 관리처분계획 인가일과 양도일 **두 시점 모두**, 철거되는 기존주택(건물)을 본인 또는 같은 세대원이 소유하는가.
   * 출자 자산(계산기 §166 입력 · 판정 메뉴 §89①4호 카드 공용)이 「토지」인 입주권에만 읽힌다(`landHouseholdBuildingInScope`) —
   * 판정 메뉴 §89①4호 카드에서 선언하고 계산기로 넘어온다.
   * `""` = 미답(토지 출자면 불성립 + 확인 필요) · `"yes"` = 기존 인가일 요건 선언대로 판정 · `"no"` = 불성립.
   */
  redevLandHouseholdOwnedBuilding: "" | "yes" | "no";

  // ── 사례 37 — 토지 출자 §166③ 환산 (subject="right" + originalAssetType="land") ──

  /**
   * @deprecated §166③ 분자 — 취득당시 토지 기준시가 (원, 총액).
   * 구형 CurrencyInput 총액 직접 입력 인터페이스.
   * 신규 입력 경로는 redevLandPricePerSqmAtAcq × redevLandArea 계산값 우선 사용.
   * sessionStorage 호환을 위해 필드 자체는 유지 (legacy fallback).
   */
  redevLandStdPriceAtAcq: string;

  /**
   * @deprecated §166③ 분모 — 관리처분 직전 토지 기준시가 (원, 총액).
   * 구형 CurrencyInput 총액 직접 입력 인터페이스.
   * 신규 입력 경로는 redevLandPricePerSqmAtApproval × redevLandArea 계산값 우선 사용.
   * sessionStorage 호환을 위해 필드 자체는 유지 (legacy fallback).
   */
  redevLandStdPriceAtApproval: string;

  /**
   * §166③ 분자 — 취득당시 토지 ㎡당 단가 (원/㎡).
   * LandPriceLookupField 입력: Vworld API 조회 + 면적 자동 곱셈.
   * redevOriginalAssetType === "land" + useEstimatedAcquisition=true 시 신규 입력 경로.
   * redevLandArea × 이 값 = 취득당시 토지 기준시가 총액.
   * 기존 housing 분기의 redevLandPricePerSqmAtAcq(PHD 패턴용)와 이름이 같으나
   * land 분기에서는 §166③ 분자 산정에 사용.
   */
  // redevLandPricePerSqmAtAcq 는 기존 필드 재사용 (위 PHD 패턴 주석 참조)

  /**
   * §166③ 분모 — 관리처분 직전 토지 ㎡당 단가 (원/㎡).
   * LandPriceLookupField 입력: Vworld API 조회 + 면적 자동 곱셈.
   * redevOriginalAssetType === "land" + useEstimatedAcquisition=true 시 필수.
   * referenceDate = redevApprovalDate (관리처분 인가일).
   * §99①1호 공시기준일 시점 모호성(2007.1.1 vs 2006.1.1) 주의 — UI 안내 카드 포함.
   */
  redevLandPricePerSqmAtApproval: string;

  // ── 사례 38/39 — 단독주택 출자 §166③ 환산취득가 (subject="right" + originalAssetType="housing" + useEstimatedAcquisition=true 시) ──

  /**
   * §166③ 분자 — 취득당시 개별주택가격 (원, 총액).
   * 환산취득가 = floor(권리가액 × housingStdPriceAtAcq / housingStdPriceAtApproval)
   * originalAssetType="housing" + subject="right" + direction="receive" + useEstimated=true 시 필수.
   */
  redevHousingStdPriceAtAcq: string;

  /**
   * §166③ 분모 — 인가당시 개별주택가격 (원, 총액).
   * originalAssetType="housing" + subject="right" + direction="receive" + useEstimated=true 시 필수.
   */
  redevHousingStdPriceAtApproval: string;

  // ── 사례 48 — 승계조합원 신축APT 양도 ──

  /**
   * 사례 48 — 승계조합원 모드.
   * 관리처분 인가일 이후 입주권을 상속·증여·매매로 승계 취득한 경우 "yes".
   *
   * "yes" 시:
   *  - §166 인가전·인가후 안분 우회 (preApprovalGain=0 강제)
   *  - 양도차익 = transferPrice − rightsValue − postApprovalExpenses (단순 차감)
   *  - LTHD/세율 보유기간 기산일 = redevCompletionDate (사전-2019-법령해석재산-0649)
   *  - settlement·12억 안분·환산 모드는 본 PR 미지원 (validate 차단)
   *
   * "":   기본값 (원조합원 분기 — 사례 44~47 동일 진입)
   * "no": 명시적 OFF (사용자 의도)
   */
  redevIsSuccessorMember: "" | "yes" | "no";

  /**
   * 증여받은 입주권(승계조합원 + 취득원인 증여)을 **증여자와 증여일부터 양도일까지 계속 같은 세대**로 보유했는가
   * (사전-2020-법령해석재산-0691). `"yes"` = 증여자와 같은 세대로서 종전주택에서 거주한 기간(`redevPriorHouseResidenceMonths`)을
   * 표2 대상 판정(영 §159의3)과 비과세 거주요건에 통산한다. `"no"`·`""` = 통산하지 않는다(미답은 확인 필요 고지).
   * 범위 밖이면 ④가 보내지 않는다(`successorGiftHouseholdInScope`).
   */
  redevSuccessorGiftSameHousehold: "" | "yes" | "no";

  /**
   * 증여 승계에서 **증여자가 관리처분계획 인가 전부터 종전주택(건물)을 보유한 원조합원**이었는가(계획서 `redev-successor-gift-holding.plan.md` Q-1 a).
   * `"yes"`이고 같은 세대(`redevSuccessorGiftSameHousehold === "yes"`)이면 ④가 세대 사실을 실어 §154① 비과세 보유기간을 세대 보유 시작일부터
   * 통산한다(부동산거래관리과-1503). `"no"` = 입주권을 사서 승계했거나 토지만 출자 — 통산할 주택 보유가 없다. 범위 밖이면 ④가 보내지 않는다.
   */
  redevSuccessorGiftDonorHouseMember: "" | "yes" | "no";

  /** 위 「예」일 때 — 세대가 종전주택 보유를 시작한 날(증여자 취득일, 그 뒤 혼인·합가했으면 그 날). 관리처분계획 인가일 이전이어야 한다. */
  redevSuccessorGiftHouseholdStartDate: string;

  /**
   * 사례 48 — 신축APT 사용검사필증 교부일(준공일).
   * redevIsSuccessorMember === "yes" 시 LTHD/세율 보유기간 기산일.
   * 시행령 §162①4호 "건축법 §22②에 따른 사용승인서 교부일".
   */
  redevCompletionDate: string;
  /**
   * **세대원 건물 출자 통산**(#12) — 토지만 출자한 원조합원 완공APT에서 같은 세대의 세대원이 철거된 기존 건물을 소유했으면
   * 그 건물의 보유·거주기간을 §154① **비과세** 보유·거주 요건에 통산한다. `"yes"` = 통산 적용. 장기보유특별공제 공제율은 통산하지 않는다
   * (조심 2025서3843 · 재산세제과-37 · 법규과-1721). 토지 출자 원조합원 완공APT에서만 읽힌다 — ④가 그 밖에는 보내지 않는다.
   */
  redevHouseholdBuildingCarryover: "" | "yes";
  /** 세대원이 기존 건물을 취득한 날(YYYY-MM-DD) — 통산 보유 기산일. 통산 적용(`yes`)일 때 필수 */
  redevHouseholdBuildingAcquisitionDate: string;
  /** 기존 건물에서 세대가 거주한 개월 수(관리처분 인가 전까지) — 거주요건 통산. 비우면 0 */
  redevHouseholdBuildingResidenceMonths: string;
}
