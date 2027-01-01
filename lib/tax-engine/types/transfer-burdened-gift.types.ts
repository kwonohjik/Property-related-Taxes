/**
 * 부담부증여(Burdened Gift) 양도세 전용 타입.
 *
 * 소득세법 시행령 §159 — 양도가액 = 채무액, 자산별 안분은 상증법 §60~§66 평가가액 기준.
 *
 * ⚠️ 동일 이름 `BurdenedGiftBreakdown`이 `./acquisition.types.ts`에도 정의되어 있음 (취득세 측).
 *    이름 충돌 방지를 위해 양도세 측은 `TransferBurdenedGiftBreakdown`으로 명명.
 */

import type { FilingFormRow } from "./inheritance-gift-form-detail.types";
import type { RedevExpenseParts } from "../redev-acquisition-inverse";

/**
 * 상증법 §60~§66 증여재산 평가 모드.
 *
 * - `sangjeungbeop_standard`: 상증법 §61(기준시가) 기반 보충적 평가.
 *   사례 34. 양도가액을 기준시가로 산정 → 소령 §159①1호 A 괄호에 따라
 *   취득가액도 기준시가로 산정.
 *
 * - `sangjeungbeop_market`: 상증법 §60②~④ 시가(매매사례·감정가·보상·경매·공매가).
 *   사용자가 양도시·취득시 시가 평가액을 직접 입력.
 */
export type BurdenedGiftValuationMode = "sangjeungbeop_standard" | "sangjeungbeop_market";

/**
 * 부담부증여 sub-form 입력.
 *
 * TransferTaxInput.burdenedGiftInfo 로 부착.
 * acquisitionCause === "burdened_gift" 일 때만 의미 있음.
 *
 * 채무액(B) = lendingDepositTotal + mortgageDebtAmount (연간 임대료는 채무가 아님).
 * 증여가액(C) = Max(보충적평가, 담보평가, 임대평가) [§60~§66].
 */
/**
 * 조합원입주권 증여재산 평가 3항 (상증령 §51② 본문 괄호 + 프리미엄).
 *
 * > 부동산을 취득할 수 있는 권리 … 의 가액은 평가기준일까지 납입한 금액(「소득세법」
 * > 제89조제2항에 따른 **조합원입주권**의 경우 「도시 및 주거환경정비법」 제74조제1항에 따른
 * > 관리처분계획을 기준으로 하여 재정경제부령으로 정하는 **조합원권리가액**과 평가기준일까지
 * > 납입한 **계약금, 중도금 등**을 합한 금액으로 한다)과 평가기준일 현재의 **프레미엄**에
 * > 상당하는 금액을 합한 금액으로 한다.
 *
 * ⚠️ 같은 항 **단서**(「소득세법 시행령」 §165⑧3호에 따른 가액이 있으면 그 가액)는
 *    **시설물이용권** 축이라 조합원입주권에 적용되지 않는다(계획서 §2.2 실측).
 */
export interface RightToMoveInValuation {
  /** 조합원권리가액 (상증칙 §16③ — 종전 토지·건축물 가격 × 비례율). 필수. */
  memberRightsValue: number;
  /** 평가기준일까지 납입한 계약금·중도금 등 (상증령 §51② 본문 괄호). 0 허용. */
  paidInstallments: number;
  /** 평가기준일 현재의 프리미엄 (상증령 §51② 본문). 0 허용. */
  premium: number;
  /**
   * 승계조합원(매수·상속·증여로 승계한 입주권)인가. 담보(§66)·임대(§61⑤) 승으로 소령 §159①1호 A 괄호가 발동하는 시기(`rtmiParenEnumerated`)에는
   * 취득가액을 입주권 기준시가(소령 §165① — 취득일까지 납입한 금액 + 취득일 현재의 프리미엄)로 정하는데, 승계는 그 두 값이 명확하지만
   * 원조합원은 「취득일」·「납입한 금액」의 범위가 불명확해(질의 H-2 대기) 계산하지 않는다 — 엔진이 이 표지로 가른다. 미전달 = 원조합원.
   */
  isSuccessor?: boolean;
}

export interface BurdenedGiftInfo {
  /** 양도(증여)시 평가 모드 (상증법 기준시가 vs 시가). */
  valuationMode: BurdenedGiftValuationMode;

  // === 인수 채무 (양도가액 산정: B = lendingDepositTotal + mortgageDebtAmount) ===
  /** 임대보증금 총액 (채무로 인수). 미입력 시 0. */
  lendingDepositTotal: number;
  /** 담보차입금 (채무로 인수, 실제 채무잔액). 미입력 시 0. */
  mortgageDebtAmount: number;

  /**
   * **신고(증여계약) 단위 B를 자산가액 비율로 재배분한 이 카드의 채무액** — 컴패니언
   * (다른 물건) 함께 부담부증여 전용. 있으면 `computeDebtRatio`가 B로 쓴다.
   *
   * 🔑 **왜 위 두 필드를 스케일하지 않고 별도 override인가**
   *
   * 소령 §159①의 B/C는 **신고 단위 단일 비율**이고 자산 간 배분은 A가 수행한다.
   * 카드별로 재현하려면 Bᵢ = B × Aᵢ/ΣA를 실어야 하는데, 이를 「입력 채무 × 비율」로
   * 만들 수 없다:
   *
   * - 입력 채무가 **0인 자산**(무담보 물건)에는 어떤 비율을 곱해도 0 — 그 몫이 사라진다.
   * - 채무를 스케일하면 담보평가(§66)·임대평가(§61⑤) 성분이 함께 움직여 **Aᵢ 자체가
   *   바뀐다**. Aᵢ로 비율을 정하는데 비율이 Aᵢ를 바꾸는 **자기참조**가 된다.
   *
   * override는 평가를 건드리지 않으므로 Aᵢ가 고정된다.
   *
   * ⚠️ `scaleBurdenedGiftInfo`는 이 값을 **축소하지 않는다** — 다른 채무 필드와 같은
   *    규약이다. ④가 Aᵢ를 **지분 축소 후** 값으로 계산하므로 Bᵢ도 이미 그 스케일이고,
   *    엔진이 한 번 더 곱하면 이중 축소가 된다.
   *
   * 계획서: `docs/02-design/features/transfer-companion-burdened-gift.plan.md`
   */
  assumedDebtOverride?: number;

  // === 임대 평가 보조 (Max 비교용 — 채무 아님) ===
  /** 연간 임대료 총액. 환산가액 산식(상증령 §50⑦)에만 사용. 0 허용. */
  annualRentTotal: number;

  // === 담보평가 보조 (선택, v2 본격 분기) ===
  /**
   * (근)저당권 등 설정액(채권최고액). 미입력 시 mortgageDebtAmount로 fallback.
   * 실무에서 (근)저당 설정액 ≠ 실제 채무잔액인 경우 분리 입력.
   *
   * ⚠️ 담보평가는 **설정액 자체가 아니라** `min(설정액, 담보채권액)`이다
   * (상증령 §63①3호 = 채권액 원칙, §63② 전단 = 최고액이 더 작을 때만 최고액).
   * 즉 이 값은 담보평가의 **상한**으로만 작용한다 — 통상 설정액(채권액의 120%)이
   * 입력돼도 평가액을 끌어올리지 않는다. 산정은 `computeMortgageValuation()` 단일 지점.
   */
  mortgageSetAmount?: number;

  // === 시가 모드 직접 입력 (valuationMode === "sangjeungbeop_market" 시 필수) ===
  /** 양도시 시가 평가액(총액). 시가 모드에서 필수. */
  marketValueAtTransfer?: number;
  /**
   * 시가 모드 양도시 평가액의 토지분·건물분(합계 = `marketValueAtTransfer`) — 주택·건물 토지·건물 취득일이 다를 때 화면이 받는다.
   * 있으면 §159①의 파트 A로 그대로 쓴다. 없으면 양도시 기준시가 비율로 나눈다(「소득세법 시행령」 제166조 제6항 — 종전 그대로).
   */
  marketValueByPart?: { land: number; building: number };
  /** 취득시 시가 평가액(총액). 시가 모드에서 필수. */
  marketValueAtAcquisition?: number;
  /**
   * 토지·건물 소유자 분리(`selfOwns` building_only·land_only) 전용 — 인수한 채무(임대보증금 포함)가 증여자 본인 채무이고 증여한 부분에만 관련된다는 확인.
   * 소유자 분리면 `true`여야 한다(`bgOwnerSplitContractViolation` — 엔진 throw·⑫ 400 공용). 타인 소유 부분과 함께 담보로 잡힌 채무는
   * 「상속세 및 증여세법 시행령」 제63조 제1항 제2호 안분이 필요한데 입력 칸이 없어 계산하지 않는다. 그 밖의 부담부증여는 읽지 않는다.
   */
  ownerSplitDebtConfirmed?: boolean;

  // === Phase 2 증여세 통합용 필드 ===
  /**
   * 증여자-수증자 관계 (상증법 §53) — **증여자**가 수증자의 무엇인가. 증여재산공제 산정.
   * 아래 금액은 현행(2016.1.1.~) — 증여일별 값은 `resolveGiftDeductionRule`.
   * - "lineal_ascendant_adult": 증여자가 직계존속(부모·조부모), 수증자 성년. 공제 5천만.
   * - "lineal_ascendant_minor": 증여자가 직계존속, 수증자 미성년. 공제 2천만.
   * - "lineal_descendant": 증여자가 직계비속(자녀·손자녀가 부모·조부모에게). 공제 5천만.
   * - "spouse": 배우자. 공제 6억.
   * - "other_relative": 기타 친족 (2025.3.14. 이후 증여: 4촌 이내 혈족·3촌 이내 인척 / 그 전 증여: 6촌 이내 혈족·4촌 이내 인척 — 상증법 §53 4호·법률 제20777호 부칙 제4조). 공제 1천만.
   * 미입력 시 "lineal_ascendant_adult" 기본값(부모 → 성년 자녀).
   */
  donorRelation?:
    | "spouse"
    | "lineal_ascendant_adult"
    | "lineal_ascendant_minor"
    | "lineal_descendant"
    | "other_relative";

  /**
   * 10년 내 기사용 증여재산공제 (상증법 §53 후단) — 이 건에 합산되지 않는 증여(같은 공제 구분의 다른 증여자분,
   * 1천만원 미만·증여자 사망으로 합산되지 않는 사전증여분)에서 이미 받은 공제. 미입력 = 0.
   * `priorGiftsWithin10Years`(이번 증여자 합산분)의 공제는 엔진이 자동 계산하므로 넣지 않는다.
   */
  priorUsedDeduction?: number;

  /** 법정신고기한 내 신고 여부 (§69 신고세액공제 3%). 기본 true. */
  isFiledOnTime?: boolean;

  /** 세대생략 증여 여부 (§57). 기본 false. */
  isGenerationSkip?: boolean;

  /** 수증자 미성년 여부 (세대생략 20억 초과 40% 판정). 기본 false. */
  isMinorDonee?: boolean;

  /**
   * Phase 3 후속 (2026-05-12) — 10년 이내 사전증여 내역 (상증법 §47 ② 합산).
   * 동일 증여자가 동일 수증자에게 10년 이내 한 증여재산가액을 합산하여 누진세율 적용. 다른 사람의 증여는 `fromOtherDonor`로 구분한다.
   * 각 항목: 증여일·증여가액·당시 납부세액. 미입력 시 빈 배열로 처리(합산 0).
   */
  priorGiftsWithin10Years?: Array<{
    /** 증여일 (ISO YYYY-MM-DD) */
    giftDate: string;
    /** 당시 증여재산가액 */
    giftAmount: number;
    /** 당시 납부한 증여세액 (§47② 합산 표시·totalTaxPaid용) */
    giftTaxPaid: number;
    /**
     * 당시 증여세 산출세액 (§58① "증여 당시 산출세액") — §58 기납부세액공제 대상·한도 분자.
     * 입력 시 calcGiftTax의 aggregatePriorGiftsForGift가 Phase A 안분을 적용한다.
     * 미입력(undefined) 시 priorAggregation 0 → §58 미적용 (validation에서 입력 강제).
     */
    computedTax?: number;
    /** 당시 증여세 과세표준 (§58 한도 분자 = 가산 증여재산 과세표준). Phase A 필수 */
    giftTaxBase?: number;
    /**
     * 그 회차 신고서에서 실제 공제받은 §53의2 혼인·출산 증여재산공제액 (별지 제10호서식 부표 3 ⑨ 재차감용).
     * 이번 증여가 2024.1.1. 이후·증여자 직계존속일 때 합산 대상 앞 회차의 값을 이번 공제에 다시 넣는다
     * (`calcGiftTax` · `computePriorMarriageBirthReapply`). 미입력 = 0(재차감 없음) — 화면·⑧·⑫가 필수 회차의 공란을 막는다.
     * ⚠️ 이 입력 모델은 단일 증여자라 증여자가 다른 회차(부↔모)가 섞인 경우의 `crossDonor` 판정은 이 경로에서 할 수 없다.
     */
    roundMarriageBirthDeduction?: number;
    /** 그 회차 증여자 사망일(YYYY-MM-DD) — `PriorGift.donorDeceasedDate`와 같은 뜻(이번 증여일 전이면 §47② 합산 제외·§58 곱셈 안분). */
    donorDeceasedDate?: string;
    /** 그 회차 증여세 부과제척기간 만료로 부과되지 아니함 — `PriorGift.giftTaxTimeBarred`와 같은 뜻(상증법 §58① 단서 — 공제 제외·합산 유지). */
    giftTaxTimeBarred?: boolean;
    /** 그 회차 납부세액공제 — `PriorGift.roundPriorTaxCredit`와 같은 뜻(겹쳐 쌓이지 않는 합산 ⑭ = Σ(⑦ − 이 값), 재산세과-602). */
    roundPriorTaxCredit?: number;
    /** 그 회차 증여세 과세가액 — `PriorGift.roundGiftTaxableValue`와 같은 뜻(탈락 회차 빠진 더 이른 증여 확인 — ⑧·⑫만 읽음). */
    roundGiftTaxableValue?: number;
    /**
     * 이번 증여자와 다른 사람이 한, §53 같은 공제 구분의 증여(예: 이번 부, 앞 증여 조부). 합산하지 않고 그 증여가 쓴 공제를 앞 회차
     * 순차 공제(상증령 §46①)에 넣는 데만 쓴다. 배우자 증여에는 없다(⑫ 차단).
     */
    fromOtherDonor?: boolean;
    /** 그 증여 때 수증자가 미성년(`fromOtherDonor` 행 · 지금은 성년) — 그 증여가 쓴 직계존속 공제 한도를 미성년 한도로 본다(§53 2호 단서) */
    doneeWasMinorAtGift?: boolean;
    /** 당시 세대생략 할증세액 — `PriorGift.additionalGenerationSkipSurcharge`(상증령 §46의3② 종전 납부 할증과세액) */
    additionalGenerationSkipSurcharge?: number;
  }>;

  // === 자산별 기준시가 — 보충적평가·취득가액 안분 (소령 §159 ① 1호) ===
  /**
   * 양도시 토지 기준시가 (개별공시지가 × 면적). 보충적평가 산정 분자.
   * 필수 — 부담부증여 분기 진입 시 항상 입력.
   */
  landStdPriceAtTransfer: number;
  /** 양도시 건물 기준시가 합계 (층별 합계). 보충적평가 산정. */
  buildingStdPriceAtTransfer: number;
  /**
   * 취득시 토지 기준시가 (개별공시지가 × 면적).
   * 소령 §159 ① 1호 A 괄호 — 기준시가 모드일 때 취득가액도 기준시가로 산정.
   */
  landStdPriceAtAcquisition: number;
  /** 취득시 건물 기준시가 합계. */
  buildingStdPriceAtAcquisition: number;

  /**
   * 증여재산 평가용 양도시 건물 기준시가 (상증법 §61 — 층별 가감율 적용).
   * 양도세 보충적평가는 `buildingStdPriceAtTransfer` (양도세 §99 기준시가),
   * 증여세 보충적평가는 본 필드 (층별 가감율 반영) — 토지는 동일 값 사용.
   * 미입력 시 `buildingStdPriceAtTransfer`로 fallback (양도세=증여세 가정) — 엔진 직접 호출 호환용이다. 건물·일반건물 × 기준시가 평가는
   * 화면(⑧)·API(⑫)가 이 값을 필수로 받는다(`lib/calc/bg-gift-building-std-required.ts` — 상증법 건물 기준시가는 조정률이 붙어 양도세용과 다르다).
   *
   * 산식에서 채무비율 분모 C = `landStdPriceAtTransfer + giftBuildingStdPriceAtTransfer`.
   * Excel C37 = D37(=D31) + E37(층별 합계)에 대응.
   */
  giftBuildingStdPriceAtTransfer?: number;

  // === K-4/K-5 취득가액 산정방식 (valuationMode === "sangjeungbeop_market" 시) ===
  /**
   * 취득가액 산정방식 (시가 모드 `sangjeungbeop_market` 선택 시 필수).
   * 증여재산을 상증법 §60② 시가로 평가한 경우, §100①·§159①1호 본문에 따라 취득가액도 실지/환산.
   *
   * - `"actual"`: K-4. 증여자 실지취득가액 × 채무비율 (§97①1호가목). 개산공제 미적용 — 실비(자본적지출·양도비) 공제.
   * - `"converted"`: K-5. 환산취득가액 = 자산별 양도가액 × (취득시 기준시가 ÷ 양도시 기준시가) (§176의2②2호). 개산공제 적용.
   *
   * 미지정(undefined) 시: backward-compat — 기존 `marketValueAtAcquisition` 기반 산정.
   * `sangjeungbeop_standard` 모드에서는 무시 — §159①1호 A괄호가 취득가액 기준시가를 강제(K-1~K-3).
   */
  acquisitionMethod?: "actual" | "converted" | "appraisal" | "salesCase";

  /** K-4: 증여자 실지취득가액 — 토지 (general_building·land). 미입력 시 validation 차단. */
  actualLandAcquisitionPrice?: number;
  /** K-4: 증여자 실지취득가액 — 건물 (general_building). */
  actualBuildingAcquisitionPrice?: number;
  /** K-4: 증여자 실지취득가액 — 단일자산 (housing·building·commercial_building). 취득시 기준시가 비율로 토지·건물 분배. */
  actualAcquisitionTotal?: number;
  /**
   * K-4 · 증여자가 상속 · 증여로 취득한 자산 — 그때 낸 취득세 등 부대비용(영 §89①3호 · 물건 전체 값). 실지 A에 더한 뒤 × 채무비율(영 §159①1호).
   * §163⑨ 단서 구간 · 의제취득일 전은 STEP 0.45 `inheritedAcquisition.incidentalCost`가 처리하므로 ④가 싣지 않는다(계획서 inheritance-incidental-closed-paths.plan.md C-3).
   */
  incidentalCost?: number;

  /**
   * K-6(`"salesCase"` 매매사례가액)·K-7(`"appraisal"` 감정가액) — 증여자 **취득 당시** 추계가액.
   * 「소득세법」 §97①1호나목 · 소령 §163⑫ → §176의2③1호(매매사례)·2호(감정). 두 방식이 칸을 공유한다.
   *
   * 입력 형태는 K-4 실지취득가액과 같다 — 토지·건물 분리(general_building·land) 또는 단일 총액
   * (housing·building·commercial_building, 취득시 기준시가 비율로 토지·건물 분배).
   * 필요경비는 개산공제(취득시 기준시가 × 율 × 채무비율)뿐이다 — 실비 택일(§97②2호 단서)은 환산 전용.
   *
   * ❌ 최상위 `appraisalValue`·`similarSalesValue`를 재사용하지 않는다 — 부담부증여 step이 그 필드를
   *    stale 방어로 무력화한다(`burdened-gift-stale-acquisition-method.plan.md`).
   * ⚠️ `scaleBurdenedGiftInfo` 스케일 대상이다(공유지분 A·C 축소) — 열거에서 빠지면 100% 값이 남는다.
   * 계획서: docs/00-pm/burdened-gift-appraisal-sales-case-acquisition.plan.md §5.1
   */
  presumedLandAcquisitionPrice?: number;
  presumedBuildingAcquisitionPrice?: number;
  presumedAcquisitionTotal?: number;
  /**
   * K-7 × **증축** 5년 이내 — 「**증축한 부분에 한정한** 감정가액」(소득세법 §114조의2① 가산세 base). 물건 전체 기준·채무 안분 **전**.
   * 엔진이 신축 base와 같은 방식으로 채무비율(소령 §159①1호)을 곱해 가산세 base로 쓴다. 증축 × 감정가액 × 85㎡ 초과 × 5년 이내일 때만 필수 —
   * 그 밖에는 읽지 않는다(신축은 건물 전체 감정가액 안분값이 base). 건물 전체로 대신하지 않는다(과대부과).
   * ⚠️ `scaleBurdenedGiftInfo` 스케일 대상이다. 계획서: docs/00-pm/burdened-gift-appraisal-extension-penalty.plan.md §2
   */
  presumedExtensionAppraisalValue?: number;

  // === 조합원입주권 평가 명세 (상증법 §61③ · 상증령 §51② · 상증칙 §16③) ===
  /**
   * 조합원입주권 증여재산 평가의 **구성 내역** — `propertyType === "right_to_move_in"` 전용.
   *
   * 🔴 **평가액 «자체»는 `buildingStdPriceAtTransfer`에 싣는다.** 이 객체는 그 값이 어떻게
   *    구성됐는지를 담아 결과 표시와 자기일관 검증에 쓴다.
   *
   *    이 객체만 채우고 std 4필드를 0으로 두면 **세액이 조용히 0이 된다** —
   *    `sangjeungbeopValuation.supplementary`(양도가액 안분 **분모**)와
   *    `wholePropertySupplementary`(12억 분모)가 동시에 0이 되어
   *    `transferDenominator === 0` 가드가 발동하고 양도가액이 land·building 모두 0이 된다.
   *    단일자산 3종(housing·building·commercial_building)이 이미 쓰는 관행과 같다.
   *
   * ⚠️ **`redevelopment.rightsValue`와 다른 값이다.**
   *    · 소령 §166④1호 「평가액」 = 관리처분계획등에 따라 **정하여진 가격**
   *    · 상증칙 §16③ 「조합원권리가액」 = 종전 토지·건축물 가격 × 비례율
   *      (비례율 = (완료 후 총 수입추산액 − 총 소요사업비) ÷ 종전 토지·건축물 총 가액)
   *    법문이 다르므로 한쪽을 다른 쪽으로 **재사용하지 않는다**(UI 프리필만 허용).
   */
  rightValuation?: RightToMoveInValuation;

  // === 이월과세(§97의2) — 시나리오 A 전용 취득 값 「두 번째 벌」 (2026-08-10 D-7a) ===
  /**
   * **당초 증여자** 취득 당시 값 한 벌 (「소득세법」 §97의2①1호).
   *
   * ## 왜 「덮어쓰기」가 아니라 「추가」인가
   *
   * §97의2②3호 비교는 **두 시나리오를 동시에** 요구한다
   * (계획서 `burdened-gift-carryover-159-97-2.plan.md` §5.6.2):
   *
   * · 시나리오 **B**(미적용) = **양도인** 취득 당시 값 = 위 기존 필드들
   * · 시나리오 **A**(적용)   = **당초 증여자** 취득 당시 값 = **이 객체**
   *
   * 한 칸의 의미를 토글로 바꾸면 비교 자체가 성립하지 않는다 ⇒ 별도 칸이 **필수**다.
   *
   * ## ⚠️ 용어 — 「증여자」가 두 사람을 가리킨다
   *
   * · **양도인**      = 부담부증여를 하는 사람(기존 UI의 「증여자」)
   * · **당초 증여자** = 그 양도인에게 자산을 증여한 사람(= 이월과세의 증여자)
   *
   * ## 모드별 필수 칸 (§5.6.3)
   *
   * | 모드 | 필수 |
   * |---|---|
   * | K-1~K-3 `sangjeungbeop_standard` | `landStdPriceAtAcquisition` · `buildingStdPriceAtAcquisition` |
   * | K-4 `acquisitionMethod: "actual"` | `actualLandAcquisitionPrice`+`actualBuildingAcquisitionPrice` **또는** `actualAcquisitionTotal` |
   * | K-5 `acquisitionMethod: "converted"` | 위 기준시가 두 칸 (**환산은 이를 분자로 자동 추종** — 전용 칸 신설 금지) |
   * | legacy (market·미지정) | `marketValueAtAcquisition` |
   *
   * ❌ 미입력 시 **양도인 값으로 fallback 금지** — 시나리오 A = B가 되어 §97의2가 조용히
   *    무력화된다. `assertCarryoverDonorBasis()`가 fail-fast로 막는다.
   */
  carryoverDonorBasis?: BurdenedGiftCarryoverDonorBasis;

  /**
   * ⚠️ **엔진 내부 전달용 — 사용자 입력 칸이 아니다.**
   *
   * `calcCarryoverScenarios`가 시나리오 A의 `burdenedGiftInfo` 사본에만 실어 보내는
   * 증여세 상당액(원본 총액)이다. §159 안분 단계가 **채무비율로 안분한 뒤 한도**를 적용해
   * 필요경비에 산입한다(§97의2①3호 · 「소득세법 시행령」 §163의2②).
   *
   * ❌ `transferExpense`에 얹지 말 것 — ①기준시가·환산 모드는 실비를 읽지 않아 세액에
   *    도달하지 않고(계획서 §5.7.4), ②§97②2호 단서(swap)의 나목에 섞여 판정을 오염시킨다.
   */
  carryoverGiftTaxAmount?: number;
  /**
   * ⚠️ 엔진 내부 전달용 — `carryoverGiftTaxAmount`가 **한 파트에만** 대응할 때 그 파트(`applyCarryoverDonorBasis`가 싣는다).
   * 영 §163의2②는 상당액과 한도를 「해당 자산」 단위로 정한다 — 미지정이면 종전대로 두 파트 합계 한도·양도가액 비율 배분.
   */
  carryoverGiftTaxPart?: "land" | "building";
  /**
   * ⚠️ 엔진 내부 전달용 — 한 파트만 이월과세일 때 `capitalExpenditure`에 들어 있는 당초 증여자 자본적지출(「소득세법」 제97조의2 제1항 제2호 · `applyCarryoverDonorBasis`가 싣는다).
   * 그 지출은 증여받은 파트(`carryoverGiftTaxPart`)에 대한 것이라 취득시 기준시가로 나누지 않고 그 파트에 귀속한다(`splitBgRealExpenseByNature`).
   */
  carryoverDonorCapexDirect?: number;
  /**
   * ⚠️ 엔진 내부 전달용 — K-5·K-6/K-7 이월과세에서 **한 파트만** 증여받았을 때 시나리오 B의 그 파트(`toTransferorBasisInfo`가 싣는다).
   * 그 파트는 양도인 증여일 평가액(`actual*` · 「소득세법 시행령」 제163조 제9항)이 실지거래가액이고, 다른 파트는 양도인 자기 방식(환산·매매사례가액·감정가액) 그대로다
   * (`resolvePartwiseBgAcquisition` · 계획서 `bg-carryover-k5-one-part-b.plan.md`).
   */
  transferorGiftValuationPart?: "land" | "building";

  /**
   * 이 입력을 보내는 화면에 **세대 보유 주택 목록 입력 칸이 없다**는 표식 (1h-G1-12 · 결정 #27).
   *
   * 증여세 마법사의 부담부증여 양도세 섹션만 `true`를 싣는다. 목록 입력 칸이 있는 양도세 계산기(부담부증여 모드 포함)·
   * 판정 메뉴·API 직접 호출은 싣지 않는다 — 표식이 없으면 §155④⑤ 합가 전 구성 「모름」은 불성립 + 확인 필요다(원칙 1).
   * 엔진은 `transferType === "burdened_gift"` 자체가 아니라 **이 표식**을 보고 `noMergeRosterInputPath`를 세운다
   * (`one-house/roster-input-path.ts`) — 양도 형태로 화면을 짐작하지 않는다.
   *
   * ⚠️ 합가 비과세·중과 배제 두 판정에만 쓴다. 재개발 아파트 비과세·§155⑳ 세대 구성에는 번지지 않게
   *    `TransferTaxInput.noMergeRosterInputPath`(echo)를 공개 입력으로 열지 않고 이 표식에서 파생한다.
   */
  houseRosterInputUnavailable?: boolean;

  /**
   * 수증자 증여세를 부르는 화면이 따로 계산한다(증여세 마법사만 `true`) — 엔진은 증여세를 계산하지 않고 `giftTax`를 비운다.
   * 같은 세액을 두 번 계산하면 입력이 갈릴 때 값이 달라진다.
   */
  giftTaxCalculatedByCaller?: boolean;

  /**
   * 수증자가 증여자와 같은 세대인가 — `true` 같은 세대 · `false` 별도세대 · 미입력 = 모름. 관계가 배우자면 이 값과 무관하게 같은 세대로 본다.
   * 같은 세대이거나 모르면 §155①·②·④⑤ 의제를 적용하지 않는다(`one-house/donee-household.ts`).
   */
  doneeSameHousehold?: boolean;

  /**
   * **겸용주택 전용** — 인수 채무의 «주택 / 상가» 귀속 선언 (원). 겸용에서 **필수**(기본값 없음), 그 밖의 자산에서는 ⑫가 거부한다.
   *
   * 국세청 부동산거래관리과-119(2010.01.22.): 「…증여가액 중 그 채무액에 상당하는 부분이 주택 또는 상가에 대한 부분으로 구분이 분명한
   * 경우에는 그 채무액이 속하는 주택 또는 상가의 양도로 보아 양도차익을 산정하는 것입니다.」
   * 합계는 `lendingDepositTotal + mortgageDebtAmount`와 같아야 한다. `unallocated`(구분 불분명)는 주택·상가 증여가액 비율로 나눈다
   * (해석례가 답하지 않은 부분 — 확인 필요, 설계서 V-17). 전부 `unallocated`로 두면 균일 `B/C`와 같다.
   * 설계: docs/02-design/features/transfer-burdened-gift-mixed-use.engine.design.md §3.1A
   */
  debtAttribution?: { housing: number; commercial: number; unallocated: number };

  /**
   * **겸용주택 + 시가 모드 전용** — 주택·상가로 구분된 감정평가가액의 유무 선언(G-13, 부가가치세법 시행령 §64①1호 단서).
   * `exists:true`이면 주택분 시가(`housingValue`)를 한 칸 받는다(상가분 = 시가 총액 − 주택분, 4부분 내부는 기준시가 비례).
   * `exists:false`이면 기준시가 비례(같은 호 본문). 시가 모드 겸용에서 **선언 필수**(기본값 없음), 기준시가 모드에서는 거부.
   */
  housingAppraisal?: { exists: boolean; housingValue?: number };
}

/**
 * 부담부증여 × 이월과세 — **당초 증여자 취득 당시** 값 한 벌 (§97의2①1호).
 *
 * 각 필드는 `BurdenedGiftInfo`의 동명 필드와 **같은 의미·같은 단위**이며, 기준 시점만
 * 「양도인 취득 당시」 → 「당초 증여자 취득 당시」로 옮긴 것이다.
 *
 * ⚠️ 일반 양도 경로의 `carryoverTaxation.donorAcquisitionPrice`는 **단일 총액**이라
 *    단위가 다르다. 부담부증여에서는 §159가 자산별로 안분하므로 **토지·건물 분리**가 정본이고
 *    `donorAcquisitionPrice`는 쓰지 않는다(계획서 §5.7.6).
 *    ❌ 단일 총액을 기준시가 비율로 자동 분배하지 말 것 — 분리 미입력은 차단한다.
 */
export interface BurdenedGiftCarryoverDonorBasis {
  /** K-1~K-3·K-5: 당초 증여자 취득 당시 토지 기준시가. */
  landStdPriceAtAcquisition?: number;
  /** K-1~K-3·K-5: 당초 증여자 취득 당시 건물 기준시가 합계. 건물이 없으면 **0**(undefined 아님). */
  buildingStdPriceAtAcquisition?: number;
  /** K-4: 당초 증여자의 실지취득가액 — 토지. */
  actualLandAcquisitionPrice?: number;
  /** K-4: 당초 증여자의 실지취득가액 — 건물. */
  actualBuildingAcquisitionPrice?: number;
  /** K-4: 당초 증여자의 실지취득가액 — 단일자산 총액(토지·건물 분리 입력이 없을 때). */
  actualAcquisitionTotal?: number;
  /** legacy(market·미지정): 당초 증여자 취득 당시 시가 평가액. */
  marketValueAtAcquisition?: number;
  /**
   * K-6/K-7: **당초 증여자**의 취득 당시 매매사례가액·감정가액(소법 §97의2①1호 → §97①1호나목 · 소령 §176의2③1·2호).
   * 이월과세 × 새 방식에서 `info.acquisitionMethod`(salesCase·appraisal)는 당초 증여자 쪽 방식이다 — 양도인 쪽은
   * 증여받은 자산이라 소령 §163⑨가 증여일 상증법 평가액을 실지거래가액으로 보므로 `actual*` 칸(시나리오 B)을 쓴다.
   * 토지 / 건물 분리 또는 단일 총액(`BurdenedGiftInfo.presumed*`와 같은 규칙).
   */
  presumedLandAcquisitionPrice?: number;
  presumedBuildingAcquisitionPrice?: number;
  presumedAcquisitionTotal?: number;
  /**
   * **당초 증여자가 신축·증축한 건물**(소득세법 §114조의2 가산세 — PR-4). K-5(환산)·K-7(감정)에서만 의미가 있다.
   * 양도인 본인 신축(`TransferTaxInput.isSelfBuilt` — K-5/K-7 기존 가산세)과 **다른 축**이다 — 둘을 함께 보내면 엔진이 거부한다.
   * 이월과세 A 채택일 때만 가산세가 붙고(R2), base 는 채무비율 안분 후 건물분이다(기존 본인 신축 K-5/K-7 과 같은 규칙).
   */
  donorBuilt?: import("./transfer-carryover.types").DonorBuiltInput;
  /**
   * 일반건물 — **어느 파트를 증여받았는가**(소득세법 §97의2① 「해당 자산」 · 계획서 `gb-bg-part-carryover-calc.plan.md` Q-1 a).
   * 미지정이면 토지·건물 **둘 다**다(종전 본문·분리 OFF). 한 파트만이면 시나리오 A가 그 파트의 취득가액·기산일·증여세 상당액만 당초 증여자 기준으로 바꾼다.
   */
  parts?: { land: boolean; building: boolean };
  /**
   * 일반건물 · 토지·건물 **둘 다** 이월과세 — 증여 당시 **토지분·건물분** 평가액(「소득세법 시행령」 제163조의2 제2항 제2호 「양도한 해당 자산가액」).
   * STEP 5.7이 증여세 상당액을 이 비율로 두 파트에 나눈다(계획서 `gb-bg-carryover-gift-tax-part-limit.plan.md` Q-2 a · Q-3 b). 비율에만 쓰므로 지분 축소 전 값이어도 같다.
   * 없으면(종전 본문·직접 호출) 양도가액 비율이다. 한 파트만 이월과세(`parts`)와 함께 보내면 ⑫가 거부한다.
   */
  giftValuationByPart?: { land: number; building: number };
  /**
   * 일반건물 · 토지·건물 **둘 다** 이월과세 — 당초 증여자가 **건물을** 취득한 날(「소득세법」 제95조 제4항 단서 「해당 자산을 취득한 날」 ·
   * 신축이면 사용승인서 교부일 등 — 「소득세법 시행령」 제162조 제1항 제4호). 시나리오 A 건물 기산일이다(계획서 `gb-bg-donor-building-acquisition-date.plan.md` Q-1 a).
   * 없으면(종전 본문·직접 호출) 증여 사건의 증여자 취득일 하나로 기산한다. 한 파트만 이월과세·일반건물 밖이면 ⑫가 거부한다.
   */
  buildingDonorAcquisitionDate?: Date;
}

/**
 * 일반건물 파트별 3자 max의 한 파트(PR-7b-6 · `burdened-gift-part-pre-deemed.ts`). 금액은 지분 축소 후·채무비율 안분 전이다.
 * `stdAtDeemed` = 그 파트의 취득시(의제취득일) 기준시가 슬롯 · `converted` = ③(파트 증여가액 × 의제취득일 기준시가 ÷ 양도시 기준시가).
 */
export interface BgPartPreDeemedEcho {
  stdAtDeemed: number;
  /** ③의 양도가액 — 증여가액 C를 양도시 기준시가 비율로 나눈 이 파트 몫(Q-24 · 결과 산식 표시용) */
  giftValue: number;
  reported: number | null;
  sec164: number | null;
  converted: number;
  selected: "reported" | "sec164" | "converted";
  wholeAcquisition: number;
}

/** 실제 적용된 취득가액 산정 경로 — `TransferBurdenedGiftBreakdown.acquisitionMethodUsed`·`perAsset.*.acquisitionMethod`. */
export type TransferBurdenedGiftAcquisitionMethodUsed =
  | "standard_price"
  | "actual"
  | "converted"
  | "salesCase"
  | "appraisal";

/**
 * 부담부증여 양도세 결과 명세.
 *
 * TransferTaxResult.transferBurdenedGiftBreakdown 으로 부착.
 * Phase 2(증여세 통합) 입력 보호용 export 필드 포함.
 */
export interface TransferBurdenedGiftBreakdown {
  /**
   * 인수 채무액 B = lendingDepositTotal + mortgageDebtAmount.
   * = 양도가액 (소령 §159 ① 2호).
   * 사례 34: 4,120,000,000원.
   */
  assumedDebtAmount: number;

  /**
   * 상증법 §60~§66 평가 Max 산정 결과.
   * 사례 34: max = supplementary = 8,578,295,360원 (보충적평가 채택).
   */
  sangjeungbeopValuation: {
    /** 보충적평가 (상증법 §61): 자산별 기준시가 합계. 시가 모드일 때 marketValueAtTransfer로 대체. */
    supplementary: number;
    /** 담보평가 (상증법 §66): (근)저당 설정액 + 임대보증금. */
    mortgage: number;
    /** 임대평가 (상증법 §61⑤·시행령 §50⑦): 임대보증금 + 연간임대료 ÷ 율(상증칙 §15의2 — 증여일 2009.4.22. 이전 18% · 이후 12%). */
    rental: number;
    /** Max 채택 모드. */
    selectedMode: "supplementary" | "mortgage" | "rental";
    /** Max 값 (= 증여가액 C, 소령 §159 분모). */
    max: number;
  };

  /**
   * 채무비율 = B / C = 인수채무 / 증여가액 (소령 §159).
   * 분모 C = giftValuation.max (= 증여재산 평가액, 층별 가감율 적용 건물기준시가 사용).
   * 사례 34: 4,120,000,000 / 8,578,295,360 ≈ 0.480278051...
   */
  debtRatio: number;

  /**
   * 증여재산 평가 (취득가액 안분 분모용 — 상증법 §60~§66).
   * supplementary = landStdPriceAtTransfer + giftBuildingStdPriceAtTransfer (층별 가감율 적용).
   * 양도세 분모(`sangjeungbeopValuation`)와 분리 — 건물 기준시가 산정 방식 차이 반영.
   */
  giftValuation: {
    supplementary: number;
    mortgage: number;
    rental: number;
    selectedMode: "supplementary" | "mortgage" | "rental";
    max: number;
  };

  /**
   * **물건 전체(100%)** 보충적평가액 — §89 12억 고가주택 판정·안분 분모 전용.
   *
   * 지분 모드에서 `sangjeungbeopValuation.max`(= 지분분 C)를 12억 분모로 쓰면 문턱이
   * 1/지분율만큼 올라 24억 물건의 1/2 지분이 비과세로 빠진다(A4/#849와 동형 결함).
   * 고가주택 가액 요건은 **물건 전체 가액** 기준이므로 이 값을 쓴다.
   *
   * max가 아닌 supplementary인 이유: 담보(§66)·임대(§61⑤) 평가항은 사용자가 입력한
   * **지분 인수분**이라 물건 전체 스케일로 되돌릴 수 없다(역산 = 자동 안분 금지).
   * 단독 소유에서는 `sangjeungbeopValuation.supplementary`와 항상 같다.
   */
  wholePropertySupplementary: number;

  /**
   * **지분 모드 전용** — 12억 고가주택 판정 가액 = 지분 증여가액 ÷ 지분율 (소령 §156①, 1h-G1-14 · 결정 #28 A).
   * 보충적평가가 이기면 `wholePropertySupplementary`와 같고, 담보(§66)·임대(§61⑤)가 이기면 그 C ÷ 지분율이다.
   * 단독 소유(지분 100%)에서는 없다 — 판정 가액은 `sangjeungbeopValuation.max` 그대로다.
   * 엔진이 12억 판정·안분 분모(`burdenedGiftDenominator`)로 쓰는 값의 echo다.
   */
  fractionalHighValueDenominator?: number;

  /**
   * 시가 평가(상증법 §60②)인데 담보채권액 평가(§66)가 시가보다 커서 증여가액 C가 담보평가가 되었고, 그래서 취득가액을
   * 「소득세법 시행령」 §159①1호 괄호대로 취득시 기준시가로 산정했다(1h-G1-2 · 결정 #23 하위 2). 해석례가 없어 확인 필요 고지가 붙는다.
   */
  acquisitionStdForcedByCollateral?: true;
  /**
   * 자산 종류 — 결과 표시가 행 라벨을 고르는 근거.
   * ❌ 모드 플래그(`valuationMode` 등)로 자산을 추론하지 않는다
   *    (`feedback_ui_mode_flag_not_domain_semantics`).
   */
  assetKind?: "right_to_move_in" | "redevelopment_apt";
  /**
   * 조합원입주권 평가 구성 내역 (표시·검증 전용).
   * `total`은 `buildingStdPriceAtTransfer`와 일치해야 한다 — ⑧ validate가 그것을 확인한다.
   */
  rightValuationDetail?: {
    memberRightsValue: number;
    paidInstallments: number;
    premium: number;
    total: number;
  };

  /** 적용된 공유지분율(0<r<1). 단독 소유면 undefined — 결과 화면 표시·감사 추적용. */
  ownershipRatio?: number;

  /**
   * 무상이전분 = C − B.
   * Phase 2(증여세 통합)에서 증여세 과세대상 가액의 출발점.
   * 사례 34: 8,578,295,360 − 4,120,000,000 = 4,458,295,360원.
   */
  gratuitousPortion: number;

  /**
   * 양도세 납세의무자.
   * 부담부증여 채무인수 양도분 = 증여자 본인 (수증자 아님).
   * Phase 2에서 증여세는 `taxpayer: "donee"`로 별도 계산.
   */
  taxpayer: "donor";

  /**
   * 실제 적용된 취득가액 산정 경로 (감사·결과카드·테스트 활용).
   * - "standard_price": K-1~K-3 (기준시가 × 채무비율, §159①1호 A괄호)
   * - "actual": K-4 (실지취득가액 × 채무비율, §159①1호 본문) — 개산공제 미적용
   * - "converted": K-5 (환산취득가액, §176의2②2호) — 개산공제 적용
   * - "salesCase": K-6 (매매사례가액 × 채무비율, §176의2③1호) — 개산공제 적용
   * - "appraisal": K-7 (감정가액 × 채무비율, §176의2③2호) — 개산공제 적용
   */
  acquisitionMethodUsed: TransferBurdenedGiftAcquisitionMethodUsed;

  /**
   * 의제취득일(1985.1.1.) 전 상속·증여 자산의 §159①1호 A (계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §18).
   * · `deemed_std`(기준시가 평가 — 괄호): 취득시 기준시가 = 의제취득일 기준시가(`stdAtDeemed`) × B/C (Q-25)
   * · `three_way`(시가 평가): max(①,②,③) 안분 전 전체 금액 × B/C (Q-24 — ③의 양도가액 = 증여가액 C).
   *   ①② 채택이면 `acquisitionMethodUsed` = "actual"(실제 필요경비), ③ 채택이면 "converted"(개산공제 + §97②2호 단서).
   * 금액은 지분 축소 후·채무비율 안분 전이다(`stdAtDeemed`만 물건 전체).
   */
  /**
   * 묶음(함께 양도·축 B) 결과 — 카드별 §159 결과(세액에 쓰인 값). 엔진 M-0.5(`transfer-tax-aggregate-burdened-gift.ts`)가 의제취득일 전
   * 카드·이월과세 A 카드가 있을 때(사용자 결정 Q-33 · PR-7b-5)와 축 B일 때(`bg-axis-b-card-acquisition-sum.plan.md` Q-1 a) 싣는다.
   * 이때 `perAsset` 취득가액·개산공제는 이 카드들의 합이다(물건 전체 재계산값이 아니다).
   * `redevFilingAcquisition` — §166 자산(원조합원 입주권 등) 카드의 신고서 취득가액. 그 카드의 §159 슬롯은 인가 전 분뿐이다.
   * `redevFilingExpenses` — 같은 카드의 신고서 필요경비 분기별 구성(인가 전 · 인가 후 · 청산금 분 — 합이 신고서 필요경비).
   * `redevSec166` — 완공 아파트 × ③ 환산(K-5)에서 재개발 경로가 §166③으로 계산한 값(단건 `redevSec166DisplayOf`와 같다).
   * `redevSuccessorExpense` — 승계조합원 완공 아파트 × 환산·기준시가 카드에서 승계 분기가 고른 필요경비(단건 `successorMemberDetail.burdenedGiftExpense`와 같다).
   *   단서(나목)를 골랐으면 그 카드의 취득가액은 0 · 필요경비는 나목으로 합에 넣는다(§F.5).
   */
  cards?: Array<{
    propertyId: string;
    label?: string;
    breakdown: TransferBurdenedGiftBreakdown;
    redevFilingAcquisition?: number;
    redevFilingExpenses?: RedevExpenseParts;
    /** 승계조합원 신축주택 카드 — §166 밖이라 「종전 부동산」 · 「§166①1호」 문구를 쓰지 않는다(§J) */
    redevFilingSuccessor?: boolean;
    redevSec166?: import("@/lib/calc/redev-pre-approval-acq-mode").RedevSec166Display;
    redevSuccessorExpense?: NonNullable<NonNullable<import("./transfer-redevelopment.types").RedevelopmentResult["successorMemberDetail"]>["burdenedGiftExpense"]>;
  }>;

  preDeemed?: {
    /** `three_way_parts` — 일반건물 파트별 3자 max(사용자 결정 Q-28 · PR-7b-6). 값은 `parts`에 있고 `stdAtDeemed`는 그 파트들의 합이다. */
    basis: "deemed_std" | "three_way" | "three_way_parts";
    stdAtDeemed: number;
    reported?: number | null;
    sec164?: number | null;
    converted?: number;
    /**
     * ③ 환산취득가액의 분모 — 엔진이 ③에 쓴 양도시 기준시가(`PreDeemedBreakdown.convertedDenominator` echo · 수용·공매·경락이면 차액을 뺀 값).
     * 결과 산식 「의제취득일 기준시가 ÷ 양도시 기준시가」의 분모 금액이다. `three_way`(단일 자산)에만 있고, 구 이력에는 없다.
     */
    convertedDenominator?: number;
    selected?: "reported" | "sec164" | "converted";
    wholeAcquisition?: number;
    parts?: { land?: BgPartPreDeemedEcho; building?: BgPartPreDeemedEcho };
  };

  /**
   * 🔴 §97②2호 **단서** 판정 — **K-5(환산취득가액) 전용** (2026-08-07 W-6).
   *
   * 「다만, 제1항제1호나목에 따라 취득가액을 **환산취득가액**으로 하는 경우로서 **가목의 금액이
   *  나목의 금액보다 적은 경우**에는 나목의 금액을 필요경비로 할 수 있다.」
   *
   * · `estimatedSide` **가목** = 환산취득가액 + 개산공제 (채무비율 안분 후 · 필요경비 **전체**)
   * · `directSide`    **나목** = 자본적지출 + 양도비 (채무비율 안분 후)
   *
   * 실비를 명시 입력하지 않으면(`capitalExpenditure`·`transferExpense` 둘 다 undefined)
   * 비교 자체를 하지 않으므로 **undefined**다 — 본문(개산공제)이 그대로 적용된다.
   *
   * ⚠️ `chosen === "direct"`이면 `perAsset.*.acquisitionPrice`가 **0**이 된다.
   *    가목이 「환산취득가액 **과** 개산공제의 **합계액**」이라 둘은 필요경비 전체를 놓고 겨루고,
   *    나목 채택 시 환산취득가액을 별도 차감하면 **이중차감**이기 때문이다.
   *    환산취득가액 자체가 필요한 소비자(§114조의2 가산세 base 등)는
   *    `convertedAcquisitionBeforeSwap`을 읽어야 한다.
   */
  necessaryExpenseSwap?: {
    estimatedSide: number;
    directSide: number;
    chosen: "estimated" | "direct";
  };

  /**
   * 실비(자본적지출·양도비) 입력 echo — 표시 전용(계획서 `bg-card-necessary-expense-row.plan.md` Q-4 b). 실비를 명시 입력한 경우에만 채운다.
   * 값은 엔진이 쓴 그대로다: `capitalExpenditure`·`transferExpense`는 이 계산에 들어온 입력(지분·스케일은 호출자가 정한 값),
   * `debtApportioned` = (자본적지출 + 양도비) × 채무비율 — 실지 경로 필요경비 슬롯과 환산 단서 나목(`necessaryExpenseSwap.directSide`)의 값이다.
   * 이월과세 증여세 상당액(`carryoverGiftTax`) 산입분은 포함하지 않는다.
   */
  necessaryExpenseInput?: {
    capitalExpenditure: number;
    transferExpense: number;
    debtApportioned: number;
  };

  /** [echo] K-4 실지 A에 더한 증여자 취득세 등 부대비용(영 §89①3호 · 지분 축소 후 · 채무 안분 전). 더했을 때만 */
  acquisitionIncidentalCost?: number;

  /**
   * 단서(나목) 채택으로 `acquisitionPrice`를 0으로 만들기 **직전**의 환산취득가액(채무비율 안분 후).
   * 미발동 시 undefined. §114조의2 가산세 base처럼 「환산을 썼다는 사실」에 붙는 계산이 읽는다.
   */
  convertedAcquisitionBeforeSwap?: { land: number; building: number };

  /**
   * Phase 2: 증여세 명세 (calcGiftTax 결과 요약).
   *
   * 채워지는 조건은 **증여일 + 무상이전분 > 0**이다
   * (`burdened-gift-apportionment.ts:437` `params.giftDate && gratuitousPortion > 0`).
   * ⚠️ 종전 주석은 "donorRelation 제공 시만"이라 적혀 있었으나 **부정확**하다 —
   * `burdened-gift-gift-tax.ts`에 `info.donorRelation ?? "lineal_ascendant_adult"` fallback이 있어
   * 관계를 고르지 않아도 채워진다. 채무액이 증여가액 전부를 덮으면(B = C) 무상이전분이
   * 0이 되어 이 필드가 undefined가 된다(anchor BG-B10-5). `giftTaxCalculatedByCaller`면 계산하지 않아 undefined다.
   */
  giftTax?: {
    /**
     * 증여재산가액 = **채무 차감 전 총 평가액(C)** = `sangjeungbeopValuation.max`.
     *
     * ⚠️ 무상이전분(C − B)이 아니다. 상증법 §47①이 「증여재산가액에서 수증자가 인수한 채무를
     * 뺀 금액」을 과세가액으로 정하므로, 별지 제10호서식은 ⑰(총 평가액)과 ㉒(채무액)을
     * 각각 표시하고 ㉔에서 차감한다. 무상이전분은 `gratuitousPortion`이 갖는다.
     * (2026-08-12 정정 — 종전에는 여기에 C − B를 담아 ⑰에 이미 뺀 값이 표시됐다. 세액은 불변.)
     */
    grossGiftValue: number;
    /** 증여재산공제 (직계비속 5천만 등) */
    deduction: number;
    /** 입력 echo — 10년 내 기사용 증여재산공제(§53 후단). 한도에서 이미 빠졌다(산식 불변 · 표시용). 0·미입력은 undefined */
    priorUsedDeduction?: number;
    /** 과세표준 = gross − deduction */
    taxBase: number;
    /** 산출세액 (§56 누진세율) — §57 할증 전 값 */
    computedTax: number;
    /**
     * 상증법 §57 할증과세액(세대생략) — `calcGiftTax` 결과 `generationSkipSurcharge` echo(산식 불변).
     * `finalTax` = computedTax + 이 값 − 공제. 이 echo가 없던 저장 결과는 undefined(R-c04-01).
     */
    generationSkipSurcharge?: number;
    /** 신고세액공제 (§69 — 증여일 기준 연도율: 2016 이전 10%·2017 7%·2018 5%·2019 이후 3%) */
    filingCredit: number;
    /** §69 적용 공제율 echo(`creditDetail.filingCreditRate` — 산식 불변). 이 echo 전 저장 결과는 undefined → 율 없이 표시 */
    filingCreditRate?: number;
    /**
     * §58 기납부세액공제 — 사전증여 산출세액 안분 공제액 (PR3).
     * = Min(직전 증여 산출세액, floor(금번 산출세액 × 직전 과세표준 / 합산 과세표준)).
     * 사전증여 미입력 시 0. (= calcGiftTaxCredits 결과의 giftTaxCredit)
     */
    priorGiftCredit?: number;
    /** 결정세액 (수증자 자진납부세액) */
    finalTax: number;
    /** 적용 관계 */
    donorRelation: string;
    /**
     * 별지 제10호서식 행 배열 — `calcGiftTax` 결과를 그대로 전달(재계산 없음).
     *
     * 양도세 결과탭의 증여세 신고서 서식이 이 배열만 읽는다
     * (`GiftTaxFilingFormTable` · `FilingForm10PdfPage` 공통 소비 형태).
     * 요약 필드들과 같은 `giftResult`에서 나오므로 값이 어긋날 수 없다 —
     * 그 일치는 `burdened-gift-besshi10.anchor.test.ts` BG-B10-3이 고정한다.
     */
    besshi10Rows: FilingFormRow[];
  };

  /**
   * 이월과세 증여세 상당액 산입 명세 (§97의2①3호 · 시행령 §163의2②) — 2026-08-10 D-7a.
   *
   * `info.carryoverGiftTaxAmount`가 있을 때만 채워진다(= 시나리오 A 전용).
   *
   * ## 순서가 곧 법령이다 — **안분 먼저, 한도 나중**
   *
   * · 시행령 §163의2② **본문**: 증여세 상당액 = 산출세액 × (2호 **「양도한 해당 자산가액」** ÷ 3호 과세가액).
   *   부담부증여에서 「양도한」 것은 **채무액에 해당하는 부분뿐**이므로 여기가 `apportioned`다.
   * · 같은 항 **후단**: 「**필요경비로 산입되는** 증여세 상당액은 양도가액에서 법 §97①·②의
   *   금액을 공제한 잔액을 **한도**」 ⇒ 한도는 **산입액**에 걸린다 = 안분 **후** 값에 건다.
   *
   * ⚠️ 순서를 뒤집으면(한도 → 안분) 한도가 **과소 적용**된다. 안분으로 다시 줄어들기 때문이다.
   */
  carryoverGiftTax?: {
    /** 입력된 증여세 상당액 원본(총액). */
    raw: number;
    /** 채무비율 안분 후 = raw × B ÷ C (시행령 §163의2②2호). */
    apportioned: number;
    /** 한도 = 「양도로 보는 부분」의 양도차익 (같은 항 후단) — 증여받은 파트마다 그 파트 잔액을 구해 더한 값(파트별 한도). */
    cap: number;
    /** 실제 필요경비 산입액 = Σ min(파트 몫, 파트 한도) — 넘친 몫은 다른 파트로 옮기지 않는다. */
    applied: number;
    /** 한도가 한 파트라도 깎았는가. */
    limitApplied: boolean;
    /** 파트별 산입액 — `perAsset.*.estimatedDeduction`에 더해진 몫(토지·건물 분리 계산이 필요경비 칸을 성질별로 가를 때 읽는다). */
    landApplied?: number;
    buildingApplied?: number;
  };

  /**
   * 자산-수준 안분 결과 (감사·결과카드 표시용).
   * 토지·건물 각각 양도가액·취득가액·개산공제.
   */
  perAsset: {
    land: {
      /** 양도시 자산 평가가액 (분배 전 — 토지 기준시가 또는 시가). */
      sangjeungbeopValue: number;
      /** 취득시 자산 기준시가 (산식 빌더에서 §159①1호 분자로 표시용 — 부동소수 역산 회피). */
      stdPriceAtAcquisition: number;
      /** 자산별 양도가액 = sangjeungbeopValue × debtRatio (소령 §159 ① 2호). */
      transferPrice: number;
      /** 자산별 취득가액 = 취득시 자산 기준시가 × debtRatio (소령 §159 ① 1호, 기준시가 모드). */
      acquisitionPrice: number;
      /** 자산별 개산공제 = acquisitionPrice × 3% (소령 §163 ⑥). K-4(actual)는 안분 실비(자본적지출·양도비). */
      estimatedDeduction: number;
      /**
       * 개산공제율로 **실제 사용된 값**(§163⑥ 3/100 · 1호 단서 미등기 3/1000) — 표시 산식 echo.
       * 표시 층이 「× 3%」를 다시 적으면 미등기에서 적힌 산식이 적힌 값을 못 만든다.
       * **K-4(실비 안분)·§97②2호 swap 경로에서는 undefined** — 율이라는 개념이 없다.
       */
      estimatedDeductionRate?: number;
      /** 취득가액 산정 경로 (결과카드 산식 분기): standard_price·actual·converted. */
      acquisitionMethod: TransferBurdenedGiftAcquisitionMethodUsed;
      /** 환산(K-5) 산식 분모 — 양도시 자산 기준시가. sangjeungbeopValue(시가 안분값)와 구분. */
      stdPriceAtTransfer: number;
      /** K-4 입력 실지취득가 (채무비율 적용 전, 산식 표시용). */
      actualAcquisition?: number;
      /** K-6/K-7 입력 매매사례가액·감정가액 (채무비율 적용 전, 산식 표시용). */
      presumedAcquisition?: number;
    };
    building: {
      sangjeungbeopValue: number;
      stdPriceAtAcquisition: number;
      transferPrice: number;
      acquisitionPrice: number;
      estimatedDeduction: number;
      /** 개산공제율 echo — land와 같다(§163⑥). 실비 안분 경로에서는 undefined. */
      estimatedDeductionRate?: number;
      acquisitionMethod: TransferBurdenedGiftAcquisitionMethodUsed;
      stdPriceAtTransfer: number;
      actualAcquisition?: number;
      presumedAcquisition?: number;
    };
  };
}
