/**
 * 이월과세(증여) §97조의2 AssetForm 서브타입 + 기본값 + 마이그레이션
 * calc-wizard-asset.ts 800줄 정책에 따라 분리 (2026-05-04).
 */

/** 이월과세 적용배제 선언 서브객체 — ② 1호·2호는 자동 판정이라 옛 이력의 값만 있다 */
export interface CarryoverExclusionDeclared {
  /** §97조의2 ② 1호(사업인정고시일 2년 이전 증여 자산의 협의매수·수용) — 옛 이력의 선택값. 새 폼에는 세우는 칸이 없다. 수용인데 고시일이 없을 때만 엔진이 읽는다. */
  expropriationWithin2Years: boolean;
  /**
   * **레거시** — 저장 당시 직접 선언한 §97조의2 ② 2호 (D45 · Q-3).
   * ② 2호는 자동 판정으로 옮겼고 선언 토글은 없다. 옛 record의 `oneHouseExemptionApplies: true`를
   * ③ `migrateCarryoverFields`가 이 값으로 옮긴다 — **이 값을 세우는 UI는 없다**(새 계산에 붙을 수 없다).
   * 화면의 「자동 판정으로 전환」이 false로 지운다.
   */
  legacyOneHouseExemptionDeclared: boolean;
  /** §97조의2 ④ — 가업상속공제 적용 자산 (v1 미지원) */
  isFamilyBusinessInheritedAsset: boolean;
}

/**
 * 환산 방식 선택 — useEstimatedAcquisition === true 시 활성.
 * - "general": 일반 기준시가 환산 (취득시·양도시 기준시가 직접 입력)
 * - "phd": 개별주택가격 미공시 §164⑦ 3-시점 환산
 * - "apd": 공동주택 최초고시 전 환산
 */
export type CarryoverEstimationMode = "general" | "phd" | "apd";

/**
 * 이월과세(증여) 서브객체 — acquisitionCause === "carryover_gift" 시만 사용.
 * 소득세법 §97조의2 비교과세 입력 데이터.
 */
export interface CarryoverTaxationForm {
  /** 증여 등기접수일 (YYYY-MM-DD) — §97조의2 ③ 이월과세 적용기간 기산일 */
  giftRegistryDate: string;
  /** 증여자 취득일 (YYYY-MM-DD) — 보유기간·장기보유공제 기산일 §95④ */
  donorAcquisitionDate: string;
  /**
   * 증여자 취득원인 — **참고 표시 전용. ④·⑧·엔진 어디에도 전송되지 않는다.**
   *
   * 법령상으로는 경로가 갈린다: 법 §97의2①1호가 취득가액을 「증여자가 해당 자산을 취득할
   * 당시의 **§97①1호에 따른 금액**」으로 정하고, 증여자가 상속·증여로 취득했다면 그 금액은
   * 영 §163⑨(상속개시일·증여일 현재 상증법 평가액을 실지거래가액으로 의제)로 이어진다.
   *
   * 그런데 이 폼은 그 경로의 **결과**를 직접 받는다 — `donorAcquisitionPrice`(직접 입력)
   * 또는 `estimationMode` 환산 3종. 사용자가 이미 산정한 금액이 들어오므로 엔진이 취득원인을
   * 알 필요가 없다. ⇒ 배관하지 말 것. 사용자가 ② 취득가액을 어떤 기준으로 채울지 판단하는
   * 데 쓰는 안내 축이다(UI hint 참조).
   */
  donorAcquisitionCause: "purchase" | "inheritance" | "gift";
  /** 환산취득가 사용 여부 */
  useEstimatedAcquisition: boolean;
  /**
   * 환산 방식 선택 (useEstimatedAcquisition === true 시 필수).
   * null = 선택 전 초기 상태 (validation에서 차단됨).
   */
  estimationMode: CarryoverEstimationMode | null;
  /**
   * 일반 기준시가 환산 — 취득시 기준시가 (원).
   * 자산 전체: estimationMode === "general" 시 필수 · 주택 split 파트: `partEstimated` 시 필수(증여자 취득 당시 그 파트 기준시가 총액).
   */
  donorStandardPriceAtAcquisition: string;
  /**
   * 일반 기준시가 환산 — 양도시 기준시가 (원).
   * estimationMode === "general" 시 필수.
   */
  donorStandardPriceAtTransfer: string;
  /** 증여자 취득가액 (원, 문자열) — 환산 미사용 시 직접 입력 */
  donorAcquisitionPrice: string;
  /**
   * **주택 split 파트 이월과세 전용**(P6) — 증여자가 이 파트(토지/건물)를 취득할 당시의 실지거래가액을 모를 때 환산취득가액으로 계산한다.
   * 켜면 증여자 취득가액 칸 대신 `donorStandardPriceAtAcquisition`(증여자 취득 당시 이 파트 기준시가 총액)을 받는다.
   *
   * ⚠️ 자산 전체 이월과세의 `useEstimatedAcquisition`·`estimationMode`와 **별개**다. 건물 파트 서브폼(`carryover`)은 자산 전체 이월과세와 같은 한 벌이라,
   * 그 옛 값을 재사용하면 보이지 않던 환산 잔재가 건물 파트로 새어 세액이 바뀐다. 이 값은 `partCarryover` 술어가 참인 파트에서만 읽는다(`partDonorEstimated`).
   */
  partEstimated: boolean;
  /**
   * 증여세 상당액 (§163의2 산식 기반, **사용자가 이미 안분한 값**).
   *
   * ⚠️ 일반건물처럼 자산이 **토지·건물로 갈리는** 경우에는 이 칸을 쓰지 않는다 —
   *    아래 `giftTaxCalculated`·`giftTaxBase`를 받아 엔진이 영 §163의2②로 파트별 산정한다.
   *    의미가 다른 값이므로 **재정의하지 않고 병존**시킨다(설계 D9-4).
   */
  giftTaxAmount: string;
  /**
   * 영 §163의2②1호 — 증여받은 자산에 대한 **증여세 산출세액** (증여 사건 1개).
   * 일반건물 파트별 안분의 곱하는 수. 비워 두면 기존 `giftTaxAmount` 방식으로 동작한다.
   */
  giftTaxCalculated: string;
  /**
   * 영 §163의2②3호 — 「상속세 및 증여세법」 §47 **증여세 과세가액** (안분 **분모**).
   * `giftTaxCalculated`와 **짝**이다 — 하나만 채우면 안분이 발동하지 않는다.
   */
  giftTaxBase: string;
  /** 증여자 자본적지출 (§97조의2 ① 2호, 2024.1.1. 이후 양도분) */
  donorCapitalExpenditure: string;
  /** 증여 당시 평가액 — 비교과세 시나리오 B 취득가액 */
  giftDateValuation: string;
  /**
   * 당초 증여 때 수증자가 인수한 채무가 증여세 과세가액에서 빠졌는가(「상속세 및 증여세법」 제47조 제1항 · 제3항 단서) — **증여 사건** 서브폼의 값만 읽는다.
   * 켜면 영 §163의2②2호 분자 「해당 자산가액(증여세가 과세된 증여세 과세가액)」이 평가액 − 인수채무가 된다(계획서 `carryover-gift-tax-numerator-net.plan.md` Q-2 a).
   */
  giftDebtAssumed: boolean;
  /** 이 서브폼 파트(자산 전체·토지·건물)에 담보된 채무로서 당초 증여 때 인수한 금액 — `giftDebtAssumed`가 켜졌을 때만 읽는다. 파트마다 받는다(자동 안분 금지 · Q-3 a). */
  giftAssumedDebt: string;
  /**
   * §97조의2 ① 증여자와의 관계. "" = 미선택(⑧에서 차단).
   * 배제 문언·시행시기 게이트가 이 축으로 갈린다.
   */
  donorRelation: "spouse" | "lineal" | "other" | "";
  /**
   * §97조의2 ① 괄호 — 관계별로 묻는 사실이 다르다.
   * spouse=「사망으로 혼인관계 소멸」(이혼은 false) · lineal=「양도 당시 사망」.
   */
  donorDeceased: boolean;
  /**
   * 배우자 예외 사실 (D45) — 「증여일 현재 1세대1주택(소득세법 §89①3호)이던 주택을 배우자로부터
   * 증여받았다」. `donorRelation === "spouse"`일 때만 묻고(⑤) 보낸다(④).
   */
  spouseGiftOneHouseAtGiftDate: boolean;
  /**
   * 증여일부터 양도일까지 증여자와 **계속 같은 세대**였는가 (결정 #33·#34). 필수 질문이다 — 배우자·직계존비속이고 증여자가 사망하지
   * 않았으며 양도 대상이 주택일 때 ⑧이 막는다. `""` = 아직 답하지 않음(옛 이력 포함 — 엔진은 미확인으로 보수 판정하고 확인 필요를 고지).
   * 배우자는 소득세법 §88 6호 기준 혼인 유지(법률상 이혼했어도 사실상 이혼으로 보기 어려우면 같은 세대).
   * `"rejoined"` = 증여 뒤 이혼했다가 같은 배우자와 재결합 — 「아니오」로 계산하고 확인 필요를 고지한다(결정 #34 조건 · #38-6, 배우자만 고른다).
   */
  donorSameHousehold: "" | "yes" | "no" | "rejoined";
  /** 세대가 이 주택 보유를 시작한 날 — `donorSameHousehold === "yes"`일 때 필수(증여자 취득일 ≤ 이 날 < 증여 등기접수일). */
  donorHouseholdHoldingStartDate: string;
  /**
   * 증여 전 증여자와 같은 세대로 이 주택에 거주한 기간(개월) (결정 #38-7) — `donorSameHousehold === "yes"`일 때만 묻는다. `""` = 미답(통산 없이 판정, 거주했다면
   * 결론이 달라질 때만 확인 필요) · `"0"` = 거주한 적 없음. §154① 비과세 거주요건과 표2 대상 판정(거주 2년)에 통산한다. 표2 거주기간별 공제율에는 배우자 증여에 이월과세가 적용될 때만 더한다(사전-2022-법규재산-0523).
   */
  donorPriorHouseholdResidenceMonths: string;
  // ── 증여자가 신축·증축한 건물(소득세법 §114조의2) — 환산취득가액일 때만 묻는다(`donor-built-scope.ts`) ──
  /** 증여자가 신축·증축한 건물인가 — 켜면 아래 칸이 필수. 범위 밖(실가 승계·PHD·분리 계산 등)에서 켜 둔 값은 stale이라 전송하지 않는다. */
  donorBuilt: boolean;
  /** 신축 / 증축. ""(미선택) = ⑧이 선택을 요구 */
  donorBuiltType: "" | "new" | "extension";
  /** 증여자의 신축 취득일(사용승인서 교부일 등) 또는 증축 완공일 — 5년 기산점. **증여자 취득일로 자동 채우지 않는다**(증축은 날짜가 다르고 일체 주택은 취득일이 토지 선취득일일 수 있다) */
  donorBuiltDate: string;
  /** 증축 바닥면적 합계(㎡) — 85㎡ 초과만 대상 */
  donorBuiltExtensionArea: string;
  /** 증축 부분의 증여자 취득(완공) 당시 기준시가 총액 (원) */
  donorBuiltExtensionStdPrice: string;
  /** 일체 주택 건물분 — 증여자 취득 당시 ㎡당 개별공시지가 (원/㎡) */
  donorBuiltLandPricePerSqm: string;
  /** 토지 · 일반 기준시가 환산 — 취득시·양도시 ㎡당 개별공시지가. 화면 전용(총액 칸을 채운다 · ④ 미전송). */
  donorStandardPricePerSqmAtAcquisition: string;
  donorStandardPricePerSqmAtTransfer: string;
  /** 일체 주택 건물분 — 토지 면적 (㎡) */
  donorBuiltLandArea: string;
  /** 일체 주택 건물분 — 증여자 취득 당시 건물 기준시가 (원, 국세청 고시 산식) */
  donorBuiltBuildingStdAtAcq: string;
  /** 이월과세 적용배제 선언 */
  exclusionDeclared: CarryoverExclusionDeclared;
}

/** 이월과세 서브객체 기본값 */
export const CARRYOVER_DEFAULTS: CarryoverTaxationForm = {
  giftRegistryDate: "",
  donorAcquisitionDate: "",
  donorAcquisitionCause: "purchase",
  useEstimatedAcquisition: false,
  estimationMode: null,
  donorStandardPriceAtAcquisition: "",
  donorStandardPriceAtTransfer: "",
  donorAcquisitionPrice: "",
  partEstimated: false,
  giftTaxAmount: "",
  giftTaxCalculated: "",
  giftTaxBase: "",
  donorCapitalExpenditure: "",
  giftDateValuation: "",
  giftDebtAssumed: false,
  giftAssumedDebt: "",
  donorRelation: "",
  donorDeceased: false,
  spouseGiftOneHouseAtGiftDate: false,
  donorSameHousehold: "",
  donorHouseholdHoldingStartDate: "",
  donorPriorHouseholdResidenceMonths: "",
  donorBuilt: false,
  donorBuiltType: "",
  donorBuiltDate: "",
  donorBuiltExtensionArea: "",
  donorBuiltExtensionStdPrice: "",
  donorBuiltLandPricePerSqm: "",
  donorStandardPricePerSqmAtAcquisition: "",
  donorStandardPricePerSqmAtTransfer: "",
  donorBuiltLandArea: "",
  donorBuiltBuildingStdAtAcq: "",
  exclusionDeclared: {
    expropriationWithin2Years: false,
    legacyOneHouseExemptionDeclared: false,
    isFamilyBusinessInheritedAsset: false,
  },
};

/**
 * 이월과세 서브폼 한 벌의 필드별 정규화 — `carryover`(자산 전체)와 `landCarryover`(파트 이월과세의 토지 서브폼)가 **같은 본문**을 쓴다.
 * 구형 sessionStorage에 없는 필드는 기본값으로 채우고, 형이 틀린 값은 기본값으로 되돌린다(값 비교 판별자 금지 — D45).
 */
export function normalizeCarryoverForm(rawInput: unknown): CarryoverTaxationForm {
  const raw = (rawInput ?? {}) as Record<string, unknown>;
  const excl = (raw.exclusionDeclared ?? {}) as Record<string, unknown>;

  const validDonorCauses = ["purchase", "inheritance", "gift"];
  const validEstimationModes: CarryoverEstimationMode[] = ["general", "phd", "apd"];

  return {
    giftRegistryDate: typeof raw.giftRegistryDate === "string" ? raw.giftRegistryDate : "",
    donorAcquisitionDate: typeof raw.donorAcquisitionDate === "string" ? raw.donorAcquisitionDate : "",
    donorAcquisitionCause: validDonorCauses.includes(raw.donorAcquisitionCause as string)
      ? (raw.donorAcquisitionCause as "purchase" | "inheritance" | "gift")
      : "purchase",
    useEstimatedAcquisition:
      typeof raw.useEstimatedAcquisition === "boolean" ? raw.useEstimatedAcquisition : false,
    // 신규 필드 — 구형 sessionStorage에 없으면 null (선택 안 됨 상태)
    estimationMode: validEstimationModes.includes(raw.estimationMode as CarryoverEstimationMode)
      ? (raw.estimationMode as CarryoverEstimationMode)
      : null,
    donorStandardPriceAtAcquisition:
      typeof raw.donorStandardPriceAtAcquisition === "string" ? raw.donorStandardPriceAtAcquisition : "",
    donorStandardPriceAtTransfer:
      typeof raw.donorStandardPriceAtTransfer === "string" ? raw.donorStandardPriceAtTransfer : "",
    donorAcquisitionPrice:
      typeof raw.donorAcquisitionPrice === "string" ? raw.donorAcquisitionPrice : "",
    // ③ normalize — P6 파트 환산 플래그. 구 세션·이력에는 없다 → OFF(환산 아님).
    partEstimated: raw.partEstimated === true,
    giftTaxAmount: typeof raw.giftTaxAmount === "string" ? raw.giftTaxAmount : "",
    // ③ normalize — 신규 2필드(영 §163의2②1호·3호). 기존 sessionStorage에는 없으므로 빈 문자열.
    giftTaxCalculated: typeof raw.giftTaxCalculated === "string" ? raw.giftTaxCalculated : "",
    giftTaxBase: typeof raw.giftTaxBase === "string" ? raw.giftTaxBase : "",
    donorCapitalExpenditure:
      typeof raw.donorCapitalExpenditure === "string" ? raw.donorCapitalExpenditure : "",
    giftDateValuation:
      typeof raw.giftDateValuation === "string" ? raw.giftDateValuation : "",
    // ③ normalize — 인수채무 2필드. 구형 sessionStorage에는 없다 → OFF(채무 0 = 종전 세액).
    giftDebtAssumed: raw.giftDebtAssumed === true,
    giftAssumedDebt: typeof raw.giftAssumedDebt === "string" ? raw.giftAssumedDebt : "",
    // ③ normalize — §97의2① 관계요건 2필드. 구형 sessionStorage에는 없다.
    // ⚠️ donorDeceased 기본값이 true로 새면 **기존 이월과세가 전부 배제**된다.
    donorRelation:
      raw.donorRelation === "spouse" ||
      raw.donorRelation === "lineal" ||
      raw.donorRelation === "other"
        ? raw.donorRelation
        : "",
    donorDeceased: raw.donorDeceased === true,
    spouseGiftOneHouseAtGiftDate: raw.spouseGiftOneHouseAtGiftDate === true,
    // ③ normalize — 결정 #33·#34 신규 2필드. 구형 sessionStorage에는 없다 → 미답("")이라 ⑧이 답을 요구한다.
    donorSameHousehold:
      raw.donorSameHousehold === "yes" || raw.donorSameHousehold === "no" || raw.donorSameHousehold === "rejoined"
        ? raw.donorSameHousehold
        : "",
    donorHouseholdHoldingStartDate:
      typeof raw.donorHouseholdHoldingStartDate === "string" ? raw.donorHouseholdHoldingStartDate : "",
    // ③ normalize — 결정 #38-7. 구형 이력에는 없다 → 미답(""). 숫자 문자열(0 이상 정수)만 받는다.
    donorPriorHouseholdResidenceMonths:
      typeof raw.donorPriorHouseholdResidenceMonths === "string" && /^\d+$/.test(raw.donorPriorHouseholdResidenceMonths)
        ? raw.donorPriorHouseholdResidenceMonths
        : "",
    // ③ normalize — 증여자 신축·증축(§114조의2). 구 세션·이력에는 없다 → OFF("" )라 가산세가 붙지 않는다(회귀 0). 형이 틀린 값은 기본값.
    donorBuilt: raw.donorBuilt === true,
    donorBuiltType: raw.donorBuiltType === "new" || raw.donorBuiltType === "extension" ? raw.donorBuiltType : "",
    donorBuiltDate: typeof raw.donorBuiltDate === "string" ? raw.donorBuiltDate : "",
    donorBuiltExtensionArea: typeof raw.donorBuiltExtensionArea === "string" ? raw.donorBuiltExtensionArea : "",
    donorBuiltExtensionStdPrice: typeof raw.donorBuiltExtensionStdPrice === "string" ? raw.donorBuiltExtensionStdPrice : "",
    donorBuiltLandPricePerSqm: typeof raw.donorBuiltLandPricePerSqm === "string" ? raw.donorBuiltLandPricePerSqm : "",
    donorStandardPricePerSqmAtAcquisition: typeof raw.donorStandardPricePerSqmAtAcquisition === "string" ? raw.donorStandardPricePerSqmAtAcquisition : "",
    donorStandardPricePerSqmAtTransfer: typeof raw.donorStandardPricePerSqmAtTransfer === "string" ? raw.donorStandardPricePerSqmAtTransfer : "",
    donorBuiltLandArea: typeof raw.donorBuiltLandArea === "string" ? raw.donorBuiltLandArea : "",
    donorBuiltBuildingStdAtAcq: typeof raw.donorBuiltBuildingStdAtAcq === "string" ? raw.donorBuiltBuildingStdAtAcq : "",
    exclusionDeclared: {
      expropriationWithin2Years: !!excl.expropriationWithin2Years,
      /**
       * D45 · Q-3 — 옛 record는 **옛 필드의 존재**(`oneHouseExemptionApplies: true`)로만 판별한다.
       * 값 비교 판별자는 새 계산에도 상시 붙는다(문서 리뷰 critical #8). 새 폼에는 옛 필드가 없으므로
       * 한 번 전환(false)하고 저장하면 다시 붙지 않는다.
       */
      legacyOneHouseExemptionDeclared:
        excl.legacyOneHouseExemptionDeclared === true || excl.oneHouseExemptionApplies === true,
      isFamilyBusinessInheritedAsset: !!excl.isFamilyBusinessInheritedAsset,
    },
  };
}

/**
 * 구형 sessionStorage 데이터에서 carryover 서브객체 마이그레이션.
 * acquisitionCause !== "carryover_gift" 이면 기본값으로 초기화.
 */
export function migrateCarryoverFields(a: Record<string, unknown>): void {
  const cause = a.acquisitionCause as string;

  // carryover_gift 이외 취득원인에서는 carryover 스트리핑 (sessionStorage 잔재 정리)
  if (cause !== "carryover_gift") {
    a.carryover = { ...CARRYOVER_DEFAULTS };
    return;
  }

  // carryover_gift: 각 서브필드 개별 migrate
  a.carryover = normalizeCarryoverForm(a.carryover);
}

/**
 * 주택 split **파트 이월과세**(소득세법 §97의2①)의 신규 키 3종을 정규화한다 — 구 세션·이력에는 없다.
 *
 * ⚠️ `carryover`와 달리 **호스트 스트리핑을 하지 않는다**: `landCarryover`는 취득 원인을 바꿔도 값을 보존한다(토글 OFF·재ON 복원).
 *    유효 여부는 읽는 쪽 술어(`effectiveCarryoverDonorSplit`)가 정한다 — 잔재는 「없음」으로 읽고 지우지 않는다(D0 G-6).
 */
export function migrateSplitPartCarryoverFields(a: Record<string, unknown>): void {
  a.carryoverDonorSplit = a.carryoverDonorSplit === true;
  a.landCarryover = normalizeCarryoverForm(a.landCarryover);
}
