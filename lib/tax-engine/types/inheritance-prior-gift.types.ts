/**
 * 사전증여(PriorGift) 관련 타입 (상증법 §13·§47·§57·§58)
 *
 * 800줄 정책으로 inheritance-gift.types.ts에서 분리 (2026-05-22).
 * barrel: inheritance-gift.types.ts에서 re-export.
 */

import type { DonorRelation, GiftDonorRelation } from "./inheritance-gift.types";

/** 10년 이내 사전증여 내역 */
export interface PriorGift {
  giftDate: string; // ISO date
  /**
   * 수증인 상속인 여부 (상속인 10년 / 비상속인 5년).
   * @deprecated beneficiaryType 사용 권장. beneficiaryType="heir"에서 자동 도출.
   */
  isHeir: boolean;
  giftAmount: number;
  /** 당시 납부한 증여세 (§28 증여세액공제 계산용, 정보용) */
  giftTaxPaid: number;
  /**
   * 당시 증여세 과세표준 ⑤ (§58 ① 안분 한도 분자용).
   * 가장 최근 합산 회차의 ⑤가 §58·§57 한도 산식의 분자로 사용됨.
   */
  giftTaxBase?: number;
  /**
   * 상속세 모드 — 그 회차 증여세 과세표준에서 뺀 감정평가수수료(상증법 §55①·상증령 §46의2). 증여재산공제가 아니라 §24 3호 차감액과
   * §53 한도 소비에 넣지 않는다(`lib/calc/prior-gift-tax-base-rule.ts` `recordedGiftDeduction`). undefined = 0.
   */
  giftAppraisalFee?: number;
  /**
   * 상속세 모드 — 앞 회차를 합산한 행에서 직전 회차 과세표준에 빠져 있던 감정평가수수료(직접 입력 또는 이력 불러오기). 이 행
   * 과세표준은 (이번 합산 ⑤ − 직전 ⑤)라 「가액 − 과세표준」이 그만큼 작아 §24 3호 차감액에 다시 더한다. 음수는 이력 불러오기만
   * 만든다(10년 밖으로 탈락한 회차의 수수료가 더 큰 경우). undefined = 0.
   */
  giftPriorAppraisalFee?: number;
  /**
   * 증여세 부과제척기간(국기법 §26의2④⑤: 10년, 무신고·부정·거짓누락 15년) 만료로
   * 증여세를 부과할 수 없는 사전증여. true면 상증법 §28① 단서 전단에 따라 상속세
   * 증여세액공제 합계에서 제외한다. §28② 한도 분자(가산한 증여재산의 과세표준)와 §13 상속재산
   * 가산(상속 제척기간)은 그대로 유지. 증여세 모드는 §58① 단서(gift-prior-aggregation.ts). 기본 undefined=미만료.
   */
  giftTaxTimeBarred?: boolean;
  /**
   * 상속세 모드 · 과소신고 전용 — 기한 내 상속세 신고에 들어 있던 이 증여의 증여세 과세표준. undefined = 전부 신고, 0 = 전부 빠뜨림.
   * 신고세액공제(§69) 기준에서 뺄 증여세액공제를 신고한 증여분으로 줄인다(기준-2016-법령해석재산-0261). §28 공제 자체는 그대로다.
   * 증여세 모드 · 과소신고 — 0 = 이번 증여세 신고서에 합산하지 않은 앞 증여, 그 밖 = 합산(credits/gift-filing-credit.ts). §58 공제 자체는 그대로다.
   */
  filedGiftTaxBase?: number;
  /** 수증인 관계 */
  doneeRelation?: DonorRelation;
  // ===== Phase A: 동일인 §47 합산 + §58·§57 한도 산식용 =====
  /** 그 회차의 증여자 관계 (동일인 그룹화 판정용) */
  donor?: GiftDonorRelation;
  /** 그 회차의 산출세액 ⑦ (§58 ⑭/⑧ — 가장 최근 합산 회차의 ⑦ + 그 회차가 합산하지 않은 앞 회차의 ⑦) */
  computedTax?: number;
  /**
   * 증여세 모드 — 그 회차 신고서·결정 내역의 납부세액공제(§58 — 그 회차에 실제로 공제받은 앞 회차 세액, 앞 회차 합산이 없으면 0).
   * 이번 합산기간이 지난 앞 회차가 더 이른 증여까지 합산해 겹쳐 쌓이지 않는 합산(R-6 nested)에서 읽는다:
   * ⑭ = Σ(합산 회차 ⑦ − 그 회차 납부세액공제) — 재산세과-602(2011.12.20.). 그때 합산 회차마다 비우면 ⑧·⑫가 막는다.
   * 뒤 회차가 §47② 1천만원 미달로 합산하지 않은 앞 회차(⑦ > 0)에서도 읽는다(`gift-prior-separate-rounds.ts`).
   */
  roundPriorTaxCredit?: number;
  /**
   * 증여세 모드 — 그 회차 신고서·결정 내역의 증여세 과세가액(그 회차 증여재산가액 + 증여재산가산액 − 채무 등).
   * 이번 합산기간이 지난 앞 회차(R-6 탈락 회차)의 ⑤로 역산한 증여재산공제가 그 회차 §53 한도보다 작을 때만 읽는다 — 이 값이
   * 그 회차 합산 행 가액 합보다 크면 입력하지 않은 더 이른 증여가 있다(⑧·⑫ — `lib/calc/gift-dropped-round-taxable-value.ts`).
   * 그 회차가 앞선 증여를 합산했는지(§47② 1천만원) 입력 행만으로 정할 수 없을 때도 이 값으로 정한다 — 그 판정이 §58 공제를 바꾼다
   * (`roundAggregatedEarlier`).
   */
  roundGiftTaxableValue?: number;
  /** 그 회차의 추가 할증세액 ⑫ (§57 ⑨ 누적용, 세대생략 회차에만 입력) */
  additionalGenerationSkipSurcharge?: number;
  /** 그 회차에 §57 세대생략 할증 적용 여부 (미입력 시 donor=grandparent에서 자동 도출) */
  wasGenerationSkip?: boolean;

  // ===== 종합사례 PDF 확장 (Design §2-2) =====
  /** 수증자 ID — Heir.id 참조. 상속인별 배부에 필수. */
  doneeId?: string;
  /**
   * 수증자 이름 — 수증자(doneeId)를 고르지 않은 자연인 일반 행 전용. 같은 이름 행끼리 같은 수증자로 보아
   * 증여재산공제(상증법 §53 「수증자가 그 증여를 받기 전 10년 이내에 공제받은 금액」)·§53의2 1억 한도를 통산한다
   * (`priorGiftDoneeKey` — 비교는 공백 제거·NFC). 그런 행이 2개 이상이면 ⑧·⑫가 필수로 막는다. doneeId가 있으면 쓰지 않는다.
   * 입력한 원문 그대로 저장한다(신고서 수증자 칸 표시).
   */
  manualDoneeName?: string;
  /**
   * 수증자 유형:
   *   - "heir": 상속인 (§13 ① 10년)
   *   - "legatee": 비상속인 수유자 (§13 ② 5년) — 자연인
   *   - "corporate": 비상속인 영리법인 (§13 ② 5년 + §3의2① 면제)
   * 미설정 시 legacy isHeir에서 자동 추론.
   */
  beneficiaryType?: "heir" | "legatee" | "corporate";
  /** 영리법인 사전증여 당시 증여세 산출세액 (§3의2① 면제 한도). beneficiaryType="corporate" 시 필수. */
  corporateGiftComputedTax?: number;
  /**
   * 본 PriorGift가 사용자 이력에서 조회되어 자동 채워졌을 때의 출처 CalculationRecord.id.
   * UI 메타 — "📋 이력 기반" 배지 + 결과 화면 출처 링크용. 엔진은 무시.
   * GiftTaxForm.buildInput 변환 시 strip되어 GiftTaxInput에 전달되지 않음 (지점 ④).
   * priorGiftSchema에도 optional로 정의되어 있음 (지점 ⑨ 안전망).
   */
  sourceCalculationId?: string;
  /**
   * 증여세 모드 ⑤·⑦이 자동 채움(단독 1건·증여일의 §53 한도 추정) 값 그대로 남아 있음 — UI 메타, 엔진은 무시.
   * 사용자가 ⑤ 또는 ⑦을 직접 고치면 해제. ⑧이 「추정이 틀릴 수 있는 회차」(앞 회차 합산·2000.1.1. 전·낡은 값)를
   * 차단하는 근거(`lib/calc/gift-prior-prefill-gate.ts`). ④(`buildGiftTaxInput`)에서 strip.
   */
  baseTaxPrefilled?: boolean;
  /**
   * 상속세 모드 세액 칸(일반·특례 행 giftTaxPaid, 영리법인 corporateGiftComputedTax)의 출처 — UI 메타, 엔진은 무시.
   * "auto" = 자동 산식이 쓴 값(빈칸으로 지운 값 포함 — 다시 열면 자동 복귀. 영리법인 ⑩a는 친 0도), "manual" = 사용자가 친 값(0 포함).
   * undefined = 표지 도입(RO2612 별건 M, 2026-12-11) 전 저장분·이력에서 불러온 행 → 저장값 추정 판정(`isUserEnteredPriorGiftTax`).
   * ⑫ priorGiftSchema가 통과시킨다 — ⑧·⑫ 공용 `isLegacyGeneralAutoTax`가 manual을 예전 자동값으로 보지 않고, ④
   * `applySpecialPriorGiftTaxMigration`은 manual 행을 바꾸지 않는다(RO2612 별건 O — 결정 M의 「Zod에 넣지 않음」을 바꿈). `hasUserEditedFields` 키도 아니다
   * (표지가 바뀌었다고 이력 링크를 풀지 않는다). 증여 모드 행에는 쓰지 않는다.
   */
  priorGiftTaxSource?: "auto" | "manual";

  // 신고서 부표 1 표시 메타 (2026-05-20) — 사전증여 행 ②/③ 컬럼. propertyCategory만 비상장주식 물납 한도(§73④ echo)가 읽는다.
  /** ② 재산종류코드. 미입력 시 fallback "12 기타재산". */
  propertyCategory?: GiftPriorPropertyCategory;
  /** 증여·상속 부표 1 ⑧ · 상속 부표 2 ⑯ 평가기준코드 — 증여 이력의 당초 평가방법 또는 사용자가 고른 값(표시 전용, 계산에 쓰지 않는다) */
  valuationMethodCode?: string;
  /** `valuationMethodCode`를 사용자가 직접 골랐다 — 가액·증여일을 고쳐도 지우지 않는다 */
  valuationMethodCodeByUser?: boolean;
  /** 자산 명칭. ③ 보조. */
  propertyName?: string;
  /** 소재지·법인명. ③ 주. 미입력 시 fallback "사전증여 (YYYY-MM-DD)". */
  propertyLocation?: string;
  /**
   * PR 3 (부표 1 enum 정합화) — 토지II 부수토지 토글.
   * propertyCategory="real_estate_land" 일 때만 의미.
   *   true  → 부표 03 토지II (일반건물 부수토지)
   *   false → 부표 02 토지I (순수토지)
   *   undefined → 부표 02/03 (구분 미지정, legacy 호환)
   */
  isAttachedLandToBuilding?: boolean;

  /**
   * 그 사전증여에 적용된 §53의2 혼인·출산 증여재산공제액 (직계존속, 통합 1억 한도).
   * §24 3호·§19 분자에서 giftTaxBase 미설정 분기(branch 2)에서만 사용.
   * giftTaxBase 명시 시 과세표준에 이미 반영되어 있으므로 무시 — 이중차감 방지.
   * 값은 증여 시점에 §53의2③ 1억 캡이 적용된 실액. 엔진 내부에서 추가로 per-gift 캡 적용.
   */
  marriageBirthDeduction?: number;
  /**
   * 상속세 모드 — 이 회차와 §47② 합산하는 다른 부모(피상속인의 배우자) 증여의 증여일·가액.
   * 기납부 증여세 자동값에만 쓴다(`lib/calc/prior-gift-other-parent.ts`) — 상속재산에 가산하지 않고 엔진에 보내지 않는다.
   */
  otherParentGiftDate?: string;
  otherParentGiftAmount?: number;
  /**
   * 증여세 모드 전용 — 그 회차 증여에서 실제로 공제받은 §53의2 혼인·출산 증여재산공제액(혼인+출산 합친 값).
   * 별지 제10호서식 부표 3 ⑨ 「10년 이내에 이미 공제받은 금액」 — 이번 증여의 증여재산공제(⑯ = ⑨ + ⑭)에 다시 빼는 값이다.
   * 상속세 모드의 `marriageBirthDeduction`(상속 §13 가산 이중차감 방지)과 의미가 달라 재사용하지 않는다.
   * undefined는 입력 전(⑧·⑫가 합산 대상 행의 공란을 차단), 0은 그 회차에 혼인·출산 공제가 없음.
   */
  roundMarriageBirthDeduction?: number;
  /**
   * 그 증여 때 수증자가 미성년 — §53 2호 단서(직계존속 증여의 작은 한도) 판정.
   * 상속세 모드: 상속인 생년월일이 없을 때의 선택값. doneeRelation(피상속인 관점, 자녀=lineal_descendant)을 수증자 관점으로 바꿀 때 읽는다.
   * 증여세 모드(양도세 부담부증여 포함): 앞 회차 순차 공제·탈락 회차 한도·감면 농지 회차 공제·⑤·⑦ 자동 채움이 읽는다. 직계존속의 일반 증여 행에만
   *   뜻이 있고, 주민등록번호 등 판정 결과로 맞춰 보낸다(`lib/calc/gift-donee-minor.ts` `priorDoneeAge`).
   */
  doneeWasMinorAtGift?: boolean;
  /**
   * [B] 상속세 모드 과세표준 산정 방식 — UI 메타(엔진 무시, giftTaxBase 유무로만 branch).
   *   - undefined·"auto": §53 관계공제 자동 도출 (derivePriorGiftTaxBase).
   *   - "manual": giftTaxBase 직접 입력(증여세 신고서 과세표준). manual인데 giftTaxBase 미입력 = validation 차단.
   * 3-state 모드 토글 — giftTaxBase 유무에서 derive 금지(빈 입력 중 auto 오판). 명시 플래그로 구분.
   */
  priorGiftTaxBaseInputMode?: "auto" | "manual";

  // ===== 조특법 특례 2-스트림 분리과세 (2026-06-11, §30의5①후단·§30의5⑪·§30의6⑤) =====
  /**
   * 과거 특례 회차 구분 — 특례 스트림 합산용(창업자금 §30의5①후단 · 가업승계 별지 제10호의2서식 부표 2 ⑦).
   *
   * 법령 근거:
   *   §30의5①후단: "창업자금을 2회 이상 증여받거나 부모로부터 각각 증여받는 경우에는
   *                 각각의 증여세 과세가액을 합산하여 적용한다" (기간 무관)
   *   §30의5⑪: 창업자금 외의 일반 증여재산은 특례 과세가액에 §47② 합산 금지.
   *             → specialTreatmentType 설정 prior는 일반 §47② 합산에서 제외,
   *               특례 스트림에서만 기간무관 합산됨.
   *   §30의6⑤: §30의5 제8항~제13항 준용 → §30의5⑪·⑫ 동일 적용.
   *
   * - "startup": 창업자금 (§30의5) — 특례 스트림 합산, §47② 일반 합산 제외
   * - "family_business": 가업승계 (§30의6) — 특례 스트림 합산, §47② 일반 합산 제외
   * - undefined: 일반 증여 (§47② 10년 cutoff 합산)
   */
  specialTreatmentType?: "startup" | "family_business";

  /**
   * 과거 특례 회차에서 실제 납부한 특례세액 (상증법 §58 납부세액공제용).
   *
   * 법령 근거:
   *   상증법 §58①② — 특례 조문(조특법 §30의5①·⑩·⑪, §30의6⑤ 준용)이 배제하지 않는다(§30의5⑬). §30의5① 후단은 합산만 정한다.
   *   산식: 공제 = min(Σ priorSpecialTaxPaid, floor(특례 산출세액 × 종전 특례분 과세표준 ÷ 특례 과세표준)),
   *         종전 특례분 과세표준 = 종전 특례 가액 합계 − 가장 최근 종전 회차 증여일 구간 특례 공제 (gift-special-prior-credit.ts)
   *   최종특례세액 = max(0, 합산기준특례산출세액 − 공제)
   *
   * specialTreatmentType 있을 때만 유효.
   * 미입력/undefined 시 0으로 처리.
   */
  priorSpecialTaxPaid?: number;

  /**
   * 가업승계 특례 행(specialTreatmentType "family_business") — 그 회차 증여일 현재 부모가 가업을 계속하여 경영한 기간(년, 완성된 햇수).
   * 조특법 §30의6① 각 호(2023.1.1. 이후 증여분 — 법률 제19199호): 10년 이상 20년 미만 300억 · 20년 이상 30년 미만 400억 ·
   * 30년 이상 600억 한도. 그 회차 한도 검사(lib/calc/special-treatment-era-rule.ts `checkSpecialTreatmentLimitRule`)만 읽는다 —
   * 엔진 계산은 읽지 않는다(한도를 넘는 행은 ⑧·⑫가 막는다). 2027.7.1. 이후 증여분은 20년 이상·연수 × 20억(50년 이상 1,000억)이고 빈칸은 ⑧·⑫가 막는다. 그 전은 비우면 10년(이번 증여 칸 `familyBusinessYears`와 같은 기본값 —
   * 사용자 결정 2026-12-21). 2023.1.1. 전 증여는 한도가 영위기간과 무관해 읽지 않는다.
   */
  familyBusinessYears?: number;

  /**
   * 창업자금 특례 행(specialTreatmentType "startup") — 그 증여의 창업을 통하여 10명 이상을 신규 고용했는가.
   * 조특법 §30의5① 괄호(2016.1.1. 이후 증여분 — 법률 제13560호 30억(50억), 제19199호 50억(100억)). 그 회차 한도 검사
   * (lib/calc/special-treatment-era-rule.ts `checkSpecialTreatmentLimitRule`)만 읽는다 — 엔진 계산은 읽지 않는다(한도를 넘는 행은
   * ⑧·⑫가 막는다). 꺼져 있으면(undefined) 낮은 한도 — 이번 증여 토글 `startupNewHiresAtLeast10`과 같다. 2016.1.1. 전 증여는 읽지 않는다.
   */
  startupNewHiresAtLeast10?: boolean;

  // ===== 조특법 §71 영농자녀 농지 감면 (gift-farmland-reduction-71) =====
  /** 그 회차가 조특법 §71 농지 감면 적용 회차였는지 (5년 1억 한도 누계 대상 식별) */
  farmlandReductionApplied?: boolean;
  /**
   * 그 회차에 감면받은 증여세액(원) — 조특법 §133 5년 1억 한도 누계용.
   * farmlandReductionApplied=true 시 필수(validation 차단). 5년 필터는 엔진이 giftDate로 처리.
   */
  farmlandReductionAmount?: number;
  /**
   * 조특법 §71 합산 배제 — 그 회차 감면농지의 과세부분(㉯ 감면한도 초과분 농지가액).
   * 설정 시 §47② 동일인 합산에서 giftAmount(전액) 대신 이 값으로 합산 (감면부분 ㉮ 제외).
   * 법령: 조특법 §71⑦(금번 증여일 2022.12.31.까지 ⑥) — 감면받은 농지등은 §47② 합산 증여재산가액에 미포함(과세부분만).
   * 예규: 재산세과-2450·법규재산-2314 (3차+ 증여, 직전 감면농지 ㉯만 합산).
   * farmlandReductionApplied=true 일 때만 유효. 미설정이면 전액 합산(2차 = 재재산-1454 불변).
   * 결과 화면 FarmlandReductionCard의 ㉯(excessFarmlandValue) 출력을 다음 회차 입력으로 사용.
   */
  farmlandTaxablePortion?: number;
  /**
   * 증여세 모드 감면 농지 행 — 그 회차 전 10년 안에, 그 회차에 합산되지 않은 직계존속 증여(조부모 · 그 회차 전에 사망한 부·모)에서 이미
   * 공제받은 증여재산공제(혼인·출산 제외). 그 회차 ⑤가 감면분을 뺀 값인지 가리고(`usedDeductionBeforeRound`) 그때 공제받지 못한 금액을
   * 구하는 데 쓴다(`priorUndeductedAmount`) — 이번 증여 기준인 「10년 내 기사용 공제」와 다르다. undefined = 그 증여 행의 가액 − ⑤로 구한다. 이력 불러오기는 그 회차 입력값을 옮긴다.
   */
  roundOtherUsedDeduction?: number;
  /** 내부값 — ㉯가 빈 감면 농지 행인데 다른 직계존속 증여가 쓴 공제를 알 수 없어 채우지 못했다(⑧·⑫가 묻는다) */
  farmlandPortionNeedsUsedDeduction?: boolean;
  /** 내부값 — 이번 증여가 감면 농지라 ㉯를 지운 행의 원래 ㉯(`priorRowsForCurrentRound`). 지난 회차가 합산한 금액에만 쓴다 */
  pastRoundTaxablePortion?: number;

  // ===== 증여자 사망 합산제외 (재산-58·재삼46014-1228·서일46014-11750) =====
  /**
   * 그 회차 증여자의 사망일(ISO "YYYY-MM-DD"). opt-in.
   * 설정 시 금번 증여일이 이 날짜 이후이면 §47② 합산에서 제외 (사망자 생전 증여재산 합산 배제).
   * 부·모 동일그룹(A)이라도 사망한 부(父)분만 선별 제외.
   * 사망일 ≥ 금번 증여일(증여 후 사망)은 무효 → 합산 유지. 미설정이면 현행 동작 100% 보존.
   * 엔진은 parseISO로 비교(new Date 직접 호출 금지). Route handler는 string pass-through.
   * 법령: 서일46014-11750 — 기납부세액공제 = 부·모 합산 산출세액 × 생존(모)분/(부+모) 가액.
   */
  donorDeceasedDate?: string;

  // ===== §47② 동일인 판정 =====
  /**
   * 이 회차의 증여자가 이번 증여자와 같은 사람(직계존속이면 그 배우자 포함)인가.
   * 관계 값만으로는 사람을 구별할 수 없는 그룹(조부모·직계비속·형제자매·기타친족·타인)에서만 읽는다 —
   * false면 §47② 합산에서 뺀다. 부·모와 배우자는 읽지 않는다.
   * undefined는 미선택(화면·API는 입력을 요구, 순수 엔진은 같은 사람으로 계산).
   */
  sameDonorAsCurrent?: boolean;
}

/**
 * PriorGift.propertyCategory — 별지 제9호서식 부표 1 재산종류코드 매핑.
 * KoreanLaw MCP 검증 (2026-05-21).
 *
 *   01 현금 = "cash"
 *   02/03 토지I/II = "real_estate_land" (isAttachedLandToBuilding 토글)
 *   04 개별주택 = "real_estate_individual_house"
 *   05 공동주택 = "real_estate_apartment"
 *   06 오피스텔·상업용 = "real_estate_officetel"
 *   07 일반건물 = "real_estate_building"
 *   08 부동산을 취득할 수 있는 권리 = "real_estate_acquisition_right"
 *   09 유가증권(상장) = "listed_stock"
 *   10 유가증권(비상장) = "unlisted_stock"
 *   11 금융재산 = "financial" / "deposit"
 *   12 기타재산 = "other"
 *
 * Out-of-Scope: 13 가상자산 / 14 서화·골동품 등
 */
export type GiftPriorPropertyCategory =
  | "cash"
  | "real_estate_land"
  | "real_estate_individual_house"
  | "real_estate_apartment"
  | "real_estate_officetel"
  | "real_estate_building"
  | "real_estate_acquisition_right"
  | "listed_stock"
  | "unlisted_stock"
  | "financial"
  | "deposit"
  | "other";

/**
 * PR 3 — 별지 제9호서식 부표 1 재산구분코드 (12종).
 * 자동 추론 — `inferPropertyKindCode(gift, specialTreatment)` 헬퍼 사용.
 *   A11 상속재산 (상속인) / A12 (상속인 외) / A13 상속개시 전 처분재산
 *   A21~A24 증여재산 가산 (상속인·외·창업·가업)
 *   B11~B22 비과세·과세가액불산입 (본 PR 범위 외)
 */
export type EstatePropertyKindCode =
  | "A11" | "A12" | "A13"
  | "A21" | "A22" | "A23" | "A24"
  | "B11" | "B12" | "B13" | "B21" | "B22";
