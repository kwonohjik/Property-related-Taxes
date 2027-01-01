/**
 * 상속인·동거가족·주주 정보 타입 — inheritance-gift.types.ts에서 분리 (800줄 정책, 2026-06-19).
 *
 * Heir·CohabitantDependent·ShareholderInfo·HeirAllocation + §23의2② 부득이사유.
 * leaf 파일(외부 타입 의존 없음). estate·deduction 타입이 HeirAllocation·Heir·CohabitantDependent를 import.
 */

// ============================================================
// §23의2② 부득이사유 타입 (Phase 4 — 2026-06-07)
// ============================================================

/**
 * 함께 살지 못한 사유 (§23의2② · 상증령 §20의2② · 상증칙 §9의2).
 *
 *   conscription          징집 (영 §20의2②1호)
 *   mobilization          소집 — 영에는 「징집」만 있다. 징집과 같게 계산하고 확인 필요를 알린다 (사용자 결정 2026-12-25)
 *   schooling             취학 (칙 §9의2 1호 — 초·중등교육법(초·중학교 제외)·고등교육법에 따른 학교)
 *   work                  직장의 변경·전근 등 근무상의 형편 (칙 §9의2 2호)
 *   medical               1년 이상의 치료나 요양이 필요한 질병의 치료·요양 (칙 §9의2 3호)
 *   reconstruction_lease  재건축 기간 전세로 함께 산 기간 — 동거기간에 넣는다 (재산세과-248, 2012.7.4.)
 *   overseas_grad         국외 학교 취학 — 사유가 아니다 (사전-2024-법규재산-0419 · 조심 2022서1899)
 *
 * 효과: 인정되는 사유 = 계속 동거로 보되 그 날수를 뺀다(§23의2②) / 인정되지 않는 사유 = 단절 — 다시 함께 산 날부터 센다.
 */
export type CohabitReasonType =
  | "conscription"
  | "mobilization"
  | "schooling"
  | "work"
  | "medical"
  | "reconstruction_lease"
  | "overseas_grad";

/**
 * 함께 살지 못한 기간 1건.
 *   - startDate·endDate: YYYY-MM-DD. startDate < endDate 는 Zod·⑧이 검증한다
 *   - 동거기간 밖은 엔진이 잘라 낸다. 끝나는 날(다시 함께 산 날)은 떨어져 산 날로 세지 않는다
 */
export interface CohabitReason {
  type: CohabitReasonType;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  /** medical 전용 — 1년 이상의 치료나 요양이 필요한 질병인가 (칙 §9의2 3호). 답이 없으면 ⑧·⑫가 막는다 */
  needsOverOneYearTreatment?: boolean;
}

// ============================================================
// 상속인 정보
// ============================================================

/** 상속인 관계 */
export type HeirRelation =
  | "spouse"
  | "child"
  | "lineal_ascendant"
  | "sibling"
  | "other"
  // ===== 종합사례 PDF 확장 (Design §2-0) =====
  | "legatee"         // 비상속인 수유자 (자연인, 예: 손녀)
  | "corporate";      // 비상속인 영리법인 수증자

/** 상속인 정보 */
export interface Heir {
  id: string;
  relation: HeirRelation;
  name?: string;
  /** 주민등록번호 (각 신고서 인적사항 칸 — 계산 미사용, 식별정보) */
  residentNumber?: string;
  birthDate?: string;
  isDisabled?: boolean;
  /**
   * 성별 — 장애인공제(§20①4호) 성별·연령별 기대여명 계산용.
   * 장애인(isDisabled===true) 시 필수. 미입력 시 validation 차단 (자동추정 금지).
   * 미성년자·연로자공제는 성별 불필요.
   */
  gender?: "male" | "female";
  /**
   * 장애인공제(§20①4호) 기대여명 직접 입력(년, 생명표 값 소수 그대로) — 상속개시일에 쓸 생명표가 데이터에 없는
   * 구간(2016.12.2. 전·다음 표 미수록)은 필수, 그 밖은 선택(생명표 조회 대신 사용). 버림/올림은 엔진이 시기별로 한다.
   */
  lifeExpectancyOverride?: number;
  /**
   * 태아 여부 — §20①1호·2호 "태아를 포함한다" (2023.1.1.~).
   * 자녀공제(1호): count 포함. 미성년자공제(2호): 만 0세 간주 → (19−0)×1천만=1.9억.
   * 시행령 §18② 신고기한 내 임신 확인 서류 제출 요건.
   */
  isFetus?: boolean;
  /**
   * @deprecated 2026-05-26 — 전역 협의분할 비율 폐지. 협의분할은 자산별 `heirAllocations`로 일원화,
   * 미입력 자산은 법정상속분 자동 배분(`inheritance-legal-share.ts`). 엔진 미사용 —
   * sessionStorage 기존 데이터 호환을 위해 타입만 잔류(validator/UI 제거됨).
   */
  actualShareRatio?: number;
  isCohabitant?: boolean;
  // ===== 종합사례 PDF 확장 =====
  /** 상속인 vs 수유자·영리법인 구분. 미입력 시 relation으로 자동 추론. */
  isHeir?: boolean;
  /**
   * 영리법인 여부 (relation === "corporate"일 때만 의미) — Step1에서 결정 (donee-phase2).
   * undefined·true = 영리법인(§3의2① 면제·산출세액 상당액 자동), false = 비영리법인(§3의2① 면제 미적용).
   * 미설정 시 영리법인으로 간주(기존 corporate Heir 호환).
   */
  isForProfit?: boolean;
  /** 세대생략 수유자(직계비속 손자녀) — §27 30%/40% 할증 대상 */
  isGenerationSkipBeneficiary?: boolean;
  /**
   * 상속포기 — `isHeir`를 다른 뜻으로 쓰는 카드(손자녀 수유자·4촌 「기타」·대습상속인)만 쓴다.
   * 배우자·자녀·직계존속·형제자매의 포기는 `isHeir: false`다. 판정은 `isRenouncedHeir`.
   */
  renounced?: boolean;
  /** 민법 §1000② 촌수 — 직계존속 1~3, 4촌 이내 방계(「기타」 상속인) 3·4, 세대생략 수유자(직계비속) 2~4. 그 밖의 관계는 읽지 않는다 */
  kinshipDegree?: 1 | 2 | 3 | 4;
  /**
   * 수유자(relation "legatee")의 피상속인과의 관계 — 사전증여 증여재산공제(상증법 §53) 관계 도출용.
   * 세대생략 토글(isGenerationSkipBeneficiary)이 꺼진 수유자에게만 쓴다. 토글이 켜진 수유자는 피상속인의 직계비속
   * (손자녀·증손)이라 §53 2호(직계존속으로부터의 증여)로 도출하고 이 값은 읽지 않는다.
   * §53은 증여자와 수증자의 관계만 묻고 수증자가 상속인인지 수유자인지는 요건이 아니다.
   * 값은 피상속인 관점이다(엔진이 `toGiftDeductionDonorRelation`으로 수증자 관점으로 바꾼다):
   *   - lineal_ascendant — 수유자가 피상속인의 부모·조부모 → 피상속인은 수증자의 직계비속(§53 3호)
   *   - stepparent — 수유자가 피상속인의 계부·계모(피상속인의 부모와 혼인 중) → 「수증자와 혼인 중인 배우자의 직계비속」(§53 3호 괄호)
   *   - stepchild — 수유자가 피상속인 배우자의 자녀(의붓자녀) → 「수증자의 직계존속과 혼인 중인 배우자」(§53 2호 괄호, 미성년 단서 포함)
   *     두 괄호는 2010.1.1. 이후 증여분부터다(같은 법 2010.1.1. 시행 개정 부칙 제2조) — 그 전 증여는 ⑧·⑫가 막고 기타 친족으로 안내한다.
   *   - other_relative — §53 4호(2025.3.14. 이후 증여: 4촌 이내 혈족·3촌 이내 인척 / 그 전 증여: 6촌 이내 혈족·
   *     4촌 이내 인척 — 법률 제20777호 부칙 제4조). 사람 단위 값이라 경계 촌수 친족이 그 날 앞뒤로 모두 증여받은
   *     경우는 표현하지 못한다(확인 필요).
   *   - none — §53 각 호 밖(공제 없음)
   * 미입력이면 도출하지 않는다 — 이 수유자를 사전증여 수증자로 고르면 ⑧·⑫가 막는다(prior-gift-legatee-kinship-rule.ts).
   */
  legateeKinship?: "lineal_ascendant" | "stepparent" | "stepchild" | "other_relative" | "none";
  /**
   * 민법 §1001 대습상속 여부 — 상증법 §27 단서(세대생략 할증 배제).
   * isGenerationSkipBeneficiary(직계비속 세대생략)이면서 대습상속(부모 사망·결격으로 갈음 상속)인 경우 true
   * → §27 할증 전액 배제(30%·40% 모두). 자동 판정 불가 → 사용자 명시.
   * v1: 직계비속 대습(§1001)·배우자 대습(§1003②) 미구분 — generic 1플래그가 양자 포괄.
   * 신규(2026-06-09): substituteGroupId 보유 시 cohabit-helpers가 본 플래그와 동치 처리(파생).
   */
  isSubstituteInheritance?: boolean;

  // ===== 대습상속 법정상속분 반영 (민법 §1001·§1003②·§1010, 2026-06-09) =====
  /**
   * 대습상속 그룹 식별자 — 같은 피대습자(상속개시 전 사망·결격된 자녀·형제)를 갈음하는
   * 대습상속인들이 공유. 존재 시 이 Heir는 **대습상속인**(실제 상속인) —
   * computeLegalShares가 피대습 슬롯을 §1010②로 재분배한다.
   * 피대습자는 별도 Heir 엔트리로 만들지 않음(그룹키 방식). relation은 표시용,
   * 그룹 판정은 본 필드 단독(enum substring 매칭 금지).
   */
  substituteGroupId?: string;
  /**
   * 피대습자의 원래 상속순위 — §1001은 1순위(직계비속)·3순위(형제자매)만 대습 가능.
   * "child"=사망 자녀 / "sibling"=사망 형제자매. (2순위 직계존속·배우자 본인 대습 없음)
   * computeLegalShares가 어느 그룹 슬롯을 차지하는지 결정.
   */
  substituteForRelation?: "child" | "sibling";
  /**
   * 대습 그룹 내 역할 — §1010②/§1009 재분배 비율(통일 가중치 spouse=3·descendant=2).
   * "spouse"=피대습자의 배우자(며느리·사위·형수·매부, §1003②) /
   * "descendant"=피대습자의 직계비속(손자녀·조카).
   */
  substituteRole?: "spouse" | "descendant";
  /**
   * 피대습자(상속개시 전 사망·결격된 자녀·형제) 성명 — **표시 전용**(엔진 미사용).
   * 같은 substituteGroupId 멤버가 공유. UI 그룹 라벨("故 {name} 갈음")·신고서 표시에만 사용.
   */
  substituteAncestorName?: string;
  /** 세대생략 수유자 카드에서 「대습상속」을 켜 바꾼 사람 — **화면 전용**(엔진 미사용). 대습상속인을 끄면 세대생략 수유자로 되돌린다. */
  substituteFromLegatee?: boolean;

  /**
   * §27 미성년 여부 수동 override (3-state).
   * - undefined: birthDate 기반 자동 판정 (differenceInYears(deathDate, birthDate) < 19, 민법 §4)
   * - true:  강제 미성년 처리 (연령 개정 대비 or birthDate 미입력 시 수동)
   * - false: 강제 성년 처리 (자동 판정 결과 무효화)
   */
  isMinorOverride?: boolean;
  /**
   * 영리법인 수증자 사전증여 당시 증여세 산출세액 (§3의2① 면제 한도용).
   * ※ 현재 입력 UI·API 경로 없음 — ⑩a 배부 표는 PriorGift.corporateGiftComputedTax(doneeId 합산)를
   *   단일 진실로 사용(inheritance-allocation.ts). 이 Heir 필드는 하위호환 fallback만 잔류.
   */
  corporateGiftComputedTax?: number;

  // ===== PR 2 (2026-05-22) — 부표 5 영리법인 면제 및 납부 명세서 =====
  /**
   * 영리법인 사업자등록번호 — 별지 제9호서식 부표 5 ② 컬럼.
   * relation === "corporate" 일 때만 의미.
   */
  businessRegistrationNumber?: string;
  /**
   * 영리법인 사업장 소재지 — 별지 제9호서식 부표 5 ③ 컬럼.
   * relation === "corporate" 일 때만 의미.
   */
  businessAddress?: string;
  /**
   * 영리법인 주주 중 상속인·직계비속 명세 (부표 5 나. 표).
   *
   * 상증법 §3의2② 작성방법 6:
   *   ⑪ 면제분 납부세액 = [면제세액(⑤) − 유증가액(④)×10%] × 지분율(⑩)
   *
   * relation === "corporate" 일 때만 의미.
   * 합 ≤ 1.0 (외부 주주 — 상속인 아닌 자 — 보유분은 명세 제외, validate 미차단)
   */
  shareholders?: ShareholderInfo[];

  // ===== Phase 2 (2026-06-07) — §23의2①1호 동거기간 검증 =====
  /**
   * §23의2①1호 동거 시작일 (ISO date, YYYY-MM-DD).
   * - 입력 시: 엔진이 deathDate와의 차이로 동거연수 계산, result.cohabitDeductionDetail.heirJudgments[].cohabitYears에 상속인별 echo.
   * - 미입력 시: 동거기간 자동 검증 생략 — isCohabitant 체크박스(사용자 확인) 신뢰.
   *   (자동 안분 fallback 금지 정책 부합 — validation 오류 아님)
   */
  cohabitStartDate?: string;

  /**
   * §23의2② + 상증령 §20의2 부득이한 사유(징집·취학·근무상 형편·질병 요양)로 동거에서 제외할 연수.
   * 해당 기간은 계속 동거로 인정되나 동거기간에는 산입하지 아니함.
   *
   * @deprecated Phase 4에서 cohabitReasons(구조화 배열)로 대체. 역직렬화 호환을 위해 타입에 잔류.
   *  신규 입력 UI에서는 숨김. 엔진: cohabitReasons가 존재하면 cohabitReasons 우선,
   *  undefined이면 이 필드 fallback.
   */
  cohabitExcludedYears?: number;

  // ===== Phase 4 (2026-06-07) — §23의2② 부득이사유 구조화 배열 =====
  /**
   * §23의2② 부득이한 사유 배열 (Phase 4 신규).
   *
   * - undefined: 사유 미입력 → cohabitExcludedYears(legacy) fallback 또는 차감 없음.
   * - []:        사유 없음 → excludedYears=0.
   * - [...]:     사유 입력됨 → 유형별 자동 집계.
   *
   * 법령 근거 (KoreanLaw MST 283637·284609 실측):
   *   CohabitReasonType 참조.
   */
  cohabitReasons?: CohabitReason[];

  /**
   * 2022.1.1. 전 상속의 대습상속인이 된 직계비속의 배우자 — 과세표준과 세액을 2022.1.1. 이후에 결정·경정하는가.
   * 그러면 §23의2①1호 개정규정을 적용한다(법률 제18591호 부칙 제3조). 미입력 = 적용하지 않는다.
   */
  cohabitAssessedFrom2022?: boolean;
}

/**
 * 동거가족 (시행령 §18① — 상속개시일 현재 피상속인이 사실상 부양하는
 * 직계존비속(배우자의 직계존속 포함)·형제자매). 상속인이 아닌 부양가족.
 * §20①2~4호 미성년·연로자·장애인공제 대상 (자녀공제 §20①1호는 제외).
 * P1 — 별도 배열(옵션 B): heirs[] 무변경, calcPersonalDeductions 3rd 인자.
 */
export interface CohabitantDependent {
  id: string;
  name?: string;
  /** YYYY-MM-DD — 미성년·연로자 판정 (상속개시일 현재 만 나이) */
  birthDate?: string;
  isDisabled?: boolean;
  /** 장애인(isDisabled) 시 필수 — §20①4호 성별·연령별 기대여명 */
  gender?: "male" | "female";
  /** 장애인공제 기대여명 직접 입력 — Heir.lifeExpectancyOverride와 같다 */
  lifeExpectancyOverride?: number;
  /**
   * 시령 §18① 제한: 직계존비속(배우자의 직계존속 포함)·형제자매.
   * - lineal_ascendant: 부·모·조부모·장인·장모(배우자 직계존속 포함)
   * - lineal_descendant: 손자·손녀 (HeirRelation엔 없는 신규 값 — 본 타입 전용)
   * - sibling: 형제자매
   */
  relation: "lineal_ascendant" | "lineal_descendant" | "sibling";
  /** 태아 — §20①2호 「동거가족 중 미성년자(태아를 포함한다)」. 직계존속에는 쓸 수 없다(⑧·⑫) */
  isFetus?: boolean;
}

/**
 * PR 2 — 영리법인 주주 명세 (부표 5 나. 표).
 *
 * §3의2② 본문: "그 영리법인의 주주 또는 출자자 중 상속인, 상속인의 배우자,
 * 상속인의 직계비속 또는 그 직계비속의 배우자"
 */
export interface ShareholderInfo {
  id: string;
  /**
   * 부표 5 ⑦ 구분.
   *   - "heir": 상속인
   *   - "heir_spouse": 상속인의 배우자
   *   - "lineal_descendant_of_heir": 상속인의 직계비속
   *   - "spouse_of_lineal_descendant": 직계비속의 배우자
   */
  relation:
    | "heir"
    | "heir_spouse"
    | "lineal_descendant_of_heir"
    | "spouse_of_lineal_descendant";
  /**
   * ⑦에서 "입력된 상속인"을 선택한 경우 그 Heir.id.
   * 미설정 = 기타 관계(수동 입력).
   * 엔진 미사용 — 신고서 표시·연결 추적 전용.
   */
  heirRef?: string;
  /** 부표 5 ⑧ 성명 */
  name: string;
  /** 부표 5 ⑨ 주민등록번호 (옵션 — 신고서 표시용) */
  residentNumber?: string;
  /** 부표 5 ⑩ 지분율. 0 ≤ r ≤ 1 (1=100%). 합 ≤1 (외부 주주분 제외) */
  shareRatio: number;
}

// ============================================================
// 자산-수준 협의분할 (Design §2-1)
// ============================================================

export interface HeirAllocation {
  /** Heir.id 참조 */
  heirId: string;
  /** 분배 금액 (원). 합계 = 자산 평가액 */
  amount: number;
  /** 분배 면적 (선택, 표시용) */
  areaM2?: number;
}
