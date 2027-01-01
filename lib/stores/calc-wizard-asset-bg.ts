/**
 * 부담부증여(burdened gift) 폼 슬라이스.
 *
 * calc-wizard-asset.ts 800줄 정책으로 분리 (2026-05-12 Phase 3 후속).
 * AssetForm은 이 slice를 extends하여 합성. 다른 도메인(general_building·mixed-use 등)도
 * 향후 동일 패턴으로 점진 분리 가능.
 *
 * 법령 근거: 소득세법 시행령 §159 (부담부증여 양도차익), 상증법 §53·§56·§57·§69 (증여세 통합).
 */

/** 부담부증여 평가·채무·증여세 통합·사전증여 입력 묶음 — AssetForm에 mix-in. */
export interface BurdenedGiftFormSlice {
  // ── 평가·채무 (Phase 1·2) ──
  /**
   * 부담부증여 평가 모드.
   * "sangjeungbeop_standard": 상증법 기준시가 (사례 34, 가장 일반적)
   * "sangjeungbeop_market": 상증법 시가 (매매사례·감정·보상·경매·공매가)
   * "": 미선택 (transferType !== "burdened_gift" 시 무시)
   */
  bgValuationMode: "" | "sangjeungbeop_standard" | "sangjeungbeop_market";
  /** 임대보증금 총액 (채무로 인수). 원, string. */
  bgLendingDepositTotal: string;
  /** 담보차입금 (채무로 인수, 실제 채무잔액). 원, string. */
  bgMortgageDebtAmount: string;
  /** 연간 임대료 (환산평가용 — 채무 아님). 원, string. */
  bgAnnualRentTotal: string;
  /** (근)저당 설정액 (선택). 미입력 시 bgMortgageDebtAmount fallback. */
  bgMortgageSetAmount: string;
  /** 시가 모드 양도시 평가액 (총액). sangjeungbeop_market 시 필수. */
  bgMarketValueAtTransfer: string;
  /**
   * 시가 모드 양도시 평가액의 토지분·건물분 — 주택·건물 부담부증여에서 토지·건물 취득일이 다를 때만 받는다(`bgHouseSplitActive`).
   * 합계 = `bgMarketValueAtTransfer`. 「소득세법 시행령」 제159조 제1항의 파트 A다(설계서 `bg-house-building-split.design.md` Q-3 a).
   */
  bgMarketValueLand: string;
  bgMarketValueBuilding: string;
  /**
   * 시가 모드 × 토지·건물 소유자 분리(`bgOwnerSplitActive`) — **증여한 부분(본인 소유분)** 의 양도시 시가. ④가 기존 info 키 `marketValueAtTransfer`로 싣는다(새 와이어 키 없음).
   * 총액 칸(`bgMarketValueAtTransfer`)과 갈라 둔 이유: 소유자 분리를 끄거나 켜도 두 값이 서로를 덮어쓰지 않아 저장값을 잘못 읽지 않는다(계획서 Q-4).
   */
  bgMarketValueOwnedPart: string;
  /**
   * 소유자 분리 × 부담부증여 — 「채무(보증금 포함)가 증여자 본인 채무이고 증여한 부분에만 관련된다」는 확인(계획서 Q-3 a). 공동담보 안분은 입력 칸이 없어 계산하지 않는다.
   * 폼 확인 항목이라 요청 본문에 키가 없다 — ⑧만 요구한다.
   */
  bgOwnerSplitDebtConfirmed: boolean;
  /** 시가 모드 취득시 평가액 (총액). sangjeungbeop_market 시 필수. */
  bgMarketValueAtAcquisition: string;
  /**
   * 증여재산 평가용 양도시 건물 기준시가 (상증법 §61 — 층별 가감율 적용).
   * 양도세용 양도시 건물기준시가와 분리. 건물·일반건물 × 기준시가 평가는 필수(⑧·⑫ `bg-gift-building-std-required.ts`) — 그 밖은 미입력 시 양도세용 값 fallback.
   * 산식: 채무비율 분모 C = 토지 양도시 기준시가 + 본 필드.
   */
  bgGiftBuildingStdPriceAtTransfer: string;

  // ── 취득가액 산정방식 (K-4/K-5, 시가 모드 전용) ──
  /**
   * [신설] 취득가액 산정방식 (시가 모드 `sangjeungbeop_market` 선택 시 필수).
   * "": 미선택, "actual": 실지취득가액 안분(§159①1호 본문), "salesCase": 매매사례가액(§176의2③1호),
   * "appraisal": 감정가액(§176의2③2호), "converted": 환산취득가액(§176의2②2호). 법령 순차 적용 순서.
   * 기준시가 모드에서는 무시 — §159①1호 A괄호가 취득가 기준시가를 강제(K-1~K-3).
   */
  bgAcquisitionMethod: "" | "actual" | "salesCase" | "appraisal" | "converted";
  /** [신설] K-4 실지취득가액 — 토지 (general_building·land). 원, string. */
  bgActualAcquisitionLand: string;
  /** [신설] K-4 실지취득가액 — 건물 (general_building). 원, string. */
  bgActualAcquisitionBuilding: string;
  /** [신설] K-4 실지취득가액 — 단일자산 (housing·building·commercial_building). 원, string. */
  bgActualAcquisitionTotal: string;
  /**
   * 축 B(지분 분할) 지분 카드(자산 2~N) — 이 지분의 취득가액 산정방식 · 실지취득가액을 **자산 1과 따로** 받는다(소령 §159①1호 A = 그 지분 취득가액).
   * 꺼짐(기본) = 자산 1 값 승계(`mergePrimaryBasic`). 켜짐은 `bgShareOwnAcquisitionActive`가 참일 때만 쓰인다
   * (계획서 `companion-inherit-valuation-share-vp2c.plan.md` §14 D-2 · Q-6 a).
   */
  bgShareOwnAcquisition?: boolean;
  /**
   * [K-6/K-7] 매매사례가액·감정가액(취득 당시) — 토지 (general_building·land). 원, string.
   * 두 방식이 칸을 **공유**한다 — `bgAcquisitionMethod`가 `salesCase`↔`appraisal`로 바뀌면 onChange 핸들러가 비운다
   * (의미가 달라 stale 값을 다른 방식의 금액으로 읽을 위험). `bgActualAcquisition*`와 별개 필드다(재사용 금지).
   */
  bgPresumedAcquisitionLand: string;
  /** [K-6/K-7] 매매사례가액·감정가액 — 건물 (general_building). 원, string. */
  bgPresumedAcquisitionBuilding: string;
  /** [K-6/K-7] 매매사례가액·감정가액 — 단일자산 (housing·building·commercial_building). 원, string. */
  bgPresumedAcquisitionTotal: string;
  /**
   * [K-7 × 증축] 증축한 부분의 감정가액 — 물건 전체 기준·채무 안분 전. 원, string.
   * 「소득세법」 §114조의2① 가산세 base(증축은 증축한 부분에 한정). 증축 × 감정가액 × 85㎡ 초과 × 5년 이내일 때만 쓴다(`bgAppraisalExtensionPenaltyApplies`).
   * 감정가액 3칸과 같이 방식 전환 시 비운다. 계획서 docs/00-pm/burdened-gift-appraisal-extension-penalty.plan.md
   */
  bgPresumedExtensionAppraisal: string;

  // ── 조합원입주권 증여재산 평가 (상증법 §61③ · 상증령 §51② · 상증칙 §16③) ──
  /**
   * 조합원권리가액 (상증칙 §16③ — 종전 토지·건축물 가격 × 비례율). 원, string.
   *
   * ⚠️ 재개발 정보의 `redevRightsValue`(소령 §166④1호 「정하여진 가격」)와 **법문이 다른 값**이다.
   *    미입력 시 그 값을 **파생 표시**하되(`lib/calc/burdened-gift-right-valuation.ts`),
   *    store에 써 넣지는 않는다 — 사용자가 서로 다른 값을 입력할 수 있어야 한다.
   */
  bgRightMemberRightsValue: string;
  /** 증여일까지 납입한 계약금·중도금 등 (상증령 §51② 본문 괄호). 0 허용. 원, string. */
  bgRightPaidInstallments: string;
  /** 증여일 현재 프리미엄 (상증령 §51② 본문). 0 허용. 원, string. */
  bgRightPremium: string;

  // ── 이월과세(§97의2) — 「당초 증여자」 취득 당시 값 **두 번째 벌** (2026-08-10 D-7b) ──
  /**
   * ## ⚠️ 「증여자」가 두 사람을 가리킨다 — 용어를 먼저 고정한다
   *
   * · **양도인**      = 부담부증여를 하는 사람. 위 `bgActualAcquisition*` 등이 이 사람 기준이다.
   * · **당초 증여자** = 그 양도인에게 자산을 증여한 사람. 아래 `bgCoDonor*`가 이 사람 기준이다.
   *
   * ## 왜 「덮어쓰기」가 아니라 「한 벌 더」인가
   *
   * 「소득세법」 §97의2②3호 비교는 **두 시나리오를 동시에** 요구한다:
   * 시나리오 B(미적용)는 **양도인** 기준 값을, 시나리오 A(적용)는 **당초 증여자** 기준 값을 쓴다.
   * 한 칸의 의미를 토글로 바꾸면 비교 자체가 성립하지 않는다.
   * (계획서 `burdened-gift-carryover-159-97-2.plan.md` §5.6.2)
   *
   * ## 언제 필수인가
   *
   * `transferType === "burdened_gift"` **그리고** `acquisitionCause === "carryover_gift"`일 때만.
   * 그 밖에는 빈 문자열로 두며 API 변환에서 `undefined`가 된다.
   * ❌ 미입력 시 양도인 값으로 fallback 금지 — 시나리오 A = B가 되어 §97의2가 조용히 무력화된다.
   */
  /** 당초 증여자 취득 당시 **토지** 기준시가(총액). K-1~K-3·K-5에서 필수. 원, string. */
  bgCoDonorLandStdPriceAtAcq: string;
  /** 당초 증여자 취득 당시 **건물** 기준시가(총액). K-1~K-3·K-5에서 필수(건물 없으면 0). 원, string. */
  bgCoDonorBuildingStdPriceAtAcq: string;
  /** K-4: 당초 증여자의 실지취득가액 — 토지. 원, string. */
  bgCoDonorActualAcquisitionLand: string;
  /** K-4: 당초 증여자의 실지취득가액 — 건물. 원, string. */
  bgCoDonorActualAcquisitionBuilding: string;
  /** K-4: 당초 증여자의 실지취득가액 — 단일자산 총액. 원, string. */
  bgCoDonorActualAcquisitionTotal: string;
  /** legacy(시가·산정방식 미선택): 당초 증여자 취득 당시 시가 평가액. 원, string. */
  bgCoDonorMarketValueAtAcquisition: string;
  /**
   * K-6/K-7(매매사례가액·감정가액) × 이월과세: **당초 증여자**의 취득 당시 금액 — 소법 §97의2①1호가 당초 증여자 취득 당시 §97①1호 금액을 쓰게 한다.
   * 입력 형태는 `bgPresumedInputKind`(일반건물 토지·건물 2칸 / 토지 1칸 / 그 밖 총액). 이때 양도인 쪽 값은 `bgActualAcquisition*`(증여일 상증법 평가액, 소령 §163⑨)다.
   */
  bgCoDonorPresumedAcquisitionLand: string;
  bgCoDonorPresumedAcquisitionBuilding: string;
  bgCoDonorPresumedAcquisitionTotal: string;

  // ── 겸용주택 × 부담부증여 — 채무 귀속(D-7)·구분 감정평가 선언(G-13) ──
  /**
   * 겸용주택에서만 읽는다(`isMixedBurdenedGift`). 인수 채무가 주택·상가 중 어디에 속하는지의 **사실 선언**이다
   * (국세청 부동산거래관리과-119, 2010.01.22. — 채무액이 주택 또는 상가에 속함이 분명하면 그 부분의 양도).
   * `""` = 미선택. **기본값이 없다** — 기본값을 두면 «구분 불분명 안분»이라는 쟁점을 사용자가 모르게 고르게 된다(자동 안분 fallback 금지).
   * 총액(`bgLendingDepositTotal`·`bgMortgageDebtAmount`)은 정본으로 그대로 두고, 이 필드들은 그 총액을 **나누는** 선언만 받는다.
   */
  bgDepositAttribution: "" | "housing" | "commercial" | "unallocated" | "split";
  /** `bgDepositAttribution === "split"`일 때만 읽는 분할 금액(원, string). 합 = 임대보증금 총액이어야 한다. */
  bgDepositSplitHousing: string;
  bgDepositSplitCommercial: string;
  bgDepositSplitUnallocated: string;
  bgMortgageAttribution: "" | "housing" | "commercial" | "unallocated" | "split";
  bgMortgageSplitHousing: string;
  bgMortgageSplitCommercial: string;
  bgMortgageSplitUnallocated: string;
  /**
   * 시가 모드 × 겸용: 주택·상가로 구분된 감정평가가액이 있는가(부가가치세법 시행령 §64①1호 단서, G-13).
   * `""` = 미선택(**필수·기본값 없음**). `"exists"`이면 `bgHousingAppraisalValue`(주택분 시가) 필수 — 상가분 = 시가 총액 − 주택분.
   */
  bgHousingAppraisalDeclared: "" | "none" | "exists";
  /** 주택분 구분 감정평가가액(원, string). `bgHousingAppraisalDeclared === "exists"`일 때만 읽는다. */
  bgHousingAppraisalValue: string;

  // ── 증여세 통합 입력 (Phase 3) ──
  /**
   * 증여자-수증자 관계 (상증법 §53 증여재산공제) — **증여자**가 수증자의 무엇인가
   * (`lineal_descendant` = 증여자가 직계비속). "" = 미선택(⑧ 차단 · 엔진 default: lineal_ascendant_adult).
   */
  bgDonorRelation:
    | ""
    | "spouse"
    | "lineal_ascendant_adult"
    | "lineal_ascendant_minor"
    | "lineal_descendant"
    | "other_relative";
  /** 받는 사람이 증여자와 같은 세대인가 — "" = 미선택. 배우자면 묻지 않는다(`lib/calc/transfer-bg-donee-household.ts`). */
  bgDoneeSameHousehold: "" | "yes" | "no";
  /** 수증자 미성년 여부 (세대생략 20억 초과 40% 판정). 기본 false. */
  bgIsMinorDonee: boolean;
  /** 세대생략 증여 여부 (§57 30%/40% 할증). 기본 false. */
  bgIsGenerationSkip: boolean;
  /** 법정신고기한 내 신고 여부 (§69 신고세액공제 3%). 기본 true. */
  bgIsFiledOnTime: boolean;
  /** 10년 내 기사용 증여재산공제 (상증법 §53 후단 · 원, string) — 이 건에 합산되지 않는 증여에서 받은 공제. "" = 0. */
  bgPriorUsedDeduction: string;

  // ── 사전증여 합산 (Phase 3 후속, 상증법 §47②·§58) ──
  /**
   * 10년 이내 사전증여 내역. 동일 증여자→동일 수증자 — 다른 사람의 증여는 `fromOtherDonor`로 표시한다.
   * 각 항목은 string 폼 보관 (사용자 입력 그대로). 빈 배열은 사전증여 없음.
   */
  bgPriorGifts: Array<{
    /** 증여일 (YYYY-MM-DD) */
    giftDate: string;
    /** 당시 증여재산가액 (원, string) */
    giftAmount: string;
    /** 당시 납부 증여세액 (원, string) */
    giftTaxPaid: string;
    /** 당시 증여세 산출세액 (원, string) — §58① 기납부세액공제 대상·한도 분자 (PR3) */
    computedTax?: string;
    /** 당시 증여세 과세표준 (원, string) — §58 한도 분자 (PR3) */
    giftTaxBase?: string;
    /**
     * 그 회차 신고서에서 실제 공제받은 §53의2 혼인·출산 증여재산공제액 (원, string · 별지 제10호서식 부표 3 ⑨).
     * 3-state — undefined/"" = 미입력(이번 증여 합산 대상 회차면 ⑧ 차단), "0" = 공제 없음(통과), 양수 = 실제 공제액.
     * 옛 저장분엔 없다 — normalize가 "0"으로 채우지 않는다(자동 채움 금지).
     */
    roundMarriageBirthDeduction?: string;
    /**
     * 그 회차 신고서의 납부세액공제(§58 — 원, string). 겹쳐 쌓이지 않는 합산(재산세과-602)의 합산 회차에서만 칸이 열리고 ⑧·⑫가 요구한다.
     * 3-state — 공란 = 미입력, "0" = 공제 없음. 옛 저장분엔 없다(normalize가 채우지 않는다).
     */
    roundPriorTaxCredit?: string;
    /** 그 회차 증여세 과세가액(원, string) — 탈락 회차 역산 공제가 한도보다 작을 때만 칸이 열리고 ⑧·⑫가 요구한다. 3-state 같음. */
    roundGiftTaxableValue?: string;
    /**
     * 당시 세대생략 할증세액(§57 — 상증령 §46의3② 「종전에 납부한 할증과세액」, 원, string). 세대생략(`bgIsGenerationSkip`)일 때만
     * 칸이 열리고 필수(공란 차단 · "0" 통과). 세대생략이 아니면 ④가 싣지 않는다(남은 값 무시).
     */
    surcharge?: string;
    /**
     * 그 회차 증여자(이번 증여자의 배우자)의 사망일 — 이번 증여일 전 사망이면 §47② 합산 제외·§58 곱셈 안분(재산-58·서일46014-11750).
     * undefined = 토글 끔, "" = 켬·미입력(⑧ 차단). 관계가 직계존속일 때만 칸이 열리고 ④가 싣는다.
     */
    donorDeceasedDate?: string;
    /**
     * 이번 증여자와 다른 사람이 한 같은 공제 구분의 증여(예: 이번 부, 앞 증여 조부). 합산하지 않고 §53 순차 공제에만 넣어 증여일·가액만
     * 받는다. 관계가 배우자면 칸이 없고 ④가 싣지 않는다. 옛 저장분엔 없다(= 이번 증여자).
     */
    fromOtherDonor?: boolean;
    /** 그 증여 때 수증자가 미성년 — 다른 사람의 증여 행 · 관계가 직계존속(성년 수증자)일 때만 칸이 열리고 ④가 싣는다 */
    doneeWasMinorAtGift?: boolean;
    /** 그 회차 증여세 부과제척기간 만료(§58① 단서 — 그 세액은 납부세액공제에서 빼고 합산은 유지). true만 싣는다. */
    giftTaxTimeBarred?: boolean;
  }>;
}
