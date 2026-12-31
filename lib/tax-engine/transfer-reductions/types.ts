/**
 * 양도세 감면 25개 조문 — 공통 타입
 *
 * 🔴 **2026-09-02 정정** — 종전 헤더는 「Phase 1 (골격) 단계: 모든 조문 stub은 동일 시그니처를
 * 따른다. 각 stub은 `evaluate()` 단일 함수를 export — 시한 검증만 수행하고 후속 단계는 미구현」
 * 이었다. **셋 다 더 이상 사실이 아니다**:
 *   · 통합 stub `evaluateReduction`은 호출부 0건 dead code여서 **삭제**했다(D9-04 · `index.ts:13`).
 *   · 조문별 evaluator는 시그니처가 서로 다르다(`evaluateRental973` · `resolveHouseCountExclusion`
 *     · `resolveSpecialHouseExclusions` 등 — 진입점 목록은 `index.ts` 헤더가 정본).
 *   · `metadata.ts` 기준 **25개 조문 전부 `isFullyImplemented: true`**다.
 * 같은 「Phase 1 골격」 허위 서술이 Step5 배너에도 복제돼 있었다(D9-08에서 제거).
 *
 * 매핑 감사: docs/02-design/features/transfer-reduction-mapping-audit.md
 * 인벤토리 표: docs/00-pm/transfer-reduction-expansion.plan.md §3
 */

import type { ReductionEffectCategory } from "../legal-codes/transfer";
import type { AptTransferDeadlineExtension } from "../rental-article/rules";

/** 25개 조문 식별자 (rental 6 + new_housing 4 + unsold_housing 10 + standalone 5) */
export type TransferReductionId =
  // 장기임대 §97 시리즈 (6)
  | "rental_97_main"
  | "rental_97_proviso"
  | "rental_97_2"
  | "rental_97_3"
  | "rental_97_4"
  | "rental_97_5"
  // 신축 §99 시리즈 (4)
  | "new_99"
  | "new_99_3"
  | "new_99_4_rural"
  | "new_99_4_hometown"
  // 미분양 §98 시리즈 + §99의2 (10)
  | "unsold_98"
  | "unsold_98_2"
  | "unsold_98_3"
  | "unsold_98_4"
  | "unsold_98_5"
  | "unsold_98_6"
  | "unsold_98_7"
  | "unsold_98_8"
  | "unsold_98_9"
  | "unsold_99_2"
  // 별도 (5)
  | "self_farming"
  | "public_expropriation"
  | "gb_designated_land"
  | "replacement_land_comp"
  | "public_rental_land";

/** 25개 조문 카테고리 분류 — UI 펼침 그룹 매핑 */
export type ReductionCategory =
  | "rental"           // 장기임대 §97 시리즈
  | "new_housing"      // 신축 §99·§99의3·§99의4
  | "unsold_housing"   // 미분양 §98 시리즈 + §99의2
  | "standalone";      // §69 자경농지, §77 공익수용

/** 시한 검증 입력 컨텍스트 */
export interface PeriodCheckContext {
  /** 양도일 (필수) */
  transferDate: Date;
  /** 취득일 — 대부분 조문 사용 */
  acquisitionDate?: Date;
  /** 분양/매매계약일 — §99·§99의3·§99의2·§98 시리즈 일부 (계약 시점이 시한 판정 기준) */
  contractDate?: Date;
  /**
   * 조문별 「최초 매매계약일」 칸 값(Q-19, US-41) — §98·§98의2·§98의3·§98의4·§98의5·§98의7·§99의2는 조문 칸이 정본이다.
   * **키(객체)가 있으면** 이 일곱 조문은 자산-수준 `contractDate`를 읽지 않고 이 값만 본다(칸이 비면 undefined = 낙관 통과).
   * 키가 없으면(엔진 직접 호출·옛 테스트) 종전대로 `contractDate`를 쓴다.
   */
  articleContractDates?: Partial<Record<string, Date | undefined>>;
  /** 임대 등록일 — §97의3·§97의5 (장기일반민간임대 등록 시점) */
  registrationDate?: Date;
  /** 임대 개시일 — §97 ① 본문 (2000.12.31 이전 임대개시 요건) */
  rentalStartDate?: Date;
  /** 사용승인·사용검사일 — §99 ①항 1호, §99의3 ①항 2호 (자기건설) */
  usageApprovalDate?: Date;
  /**
   * §97의2 시한 판정의 **축**을 가른다 (D1-10).
   * 1호(건설임대) = 신축일(`usageApprovalDate`) / 2호(매입임대) = 매매계약일(`contractDate`).
   * 조특법 §97의2①이 호마다 다른 시점을 지정하므로 한 fallback 체인으로 합칠 수 없다.
   */
  rental972Type?: "construction" | "purchase";
  /**
   * 재개발·재건축 완공 아파트 조합원(청산금 수령 단독신고 제외) — §99·§99의3 시한은 준공일(`usageApprovalDate`) 축이다 (NH-36).
   * 준공일이 기간 경과 후여도 조합의 기간 내 잔여주택 계약 사실이 있으면 성립하므로(조특령 §99③2호 · §99의3③2호 단서) 상한은 막지 않는다.
   * 준공일이 비어 있으면 막는다 — 칸은 감면 패널(주택 출자) 또는 재개발 카드(승계·토지 출자)에 있다.
   */
  redevMember?: boolean;
}

/** 시한 검증 결과 */
export interface PeriodCheckResult {
  inPeriod: boolean;
  /** 시한 외 사유 — `inPeriod === false` 일 때만 채움 */
  failReason?: string;
  /** UI에 표시할 시한 라벨 (예: "2001.5.23~2003.6.30") */
  periodLabel?: string;
}

// ============================================================
// 장기임대 §97 시리즈 — Phase 2 본격 구현 (2026-06-11)
// 법령 검증: 조특법 §97·§97의2·§97의3·§97의4·§97의5 + 조특령 §97의3·§97의4·§97의5
// (law.go.kr 2026-06-11 현행 조회. §97의4 추가율 표 수치는 당시 API 응답에서 누락됐으나
//  ✅ **R-3 확정** — 법제처 `target=eflaw` 본문 실측으로 6년 2% / 7년 4% / 8년 6% / 9년 8% /
//  10년 10%를 확인했고 `rental-97-4.ts`의 `RENTAL_97_4_ADDITIONAL_RATE_TABLE`과 일치한다.)
// ============================================================

export type Rental97ArticleId =
  | "rental_97_main" | "rental_97_proviso" | "rental_97_2"
  | "rental_97_3" | "rental_97_4" | "rental_97_5";

export interface Rental97RentHistoryItem {
  contractDate: Date;
  monthlyRent: number;
  deposit: number;
  contractType: "jeonse" | "monthly" | "semi_jeonse";
}

export interface Rental97VacancyPeriod {
  startDate: Date;
  endDate: Date;
}

/**
 * §97 시리즈 평가 입력 — 기존 stub 패턴(ReductionEvaluationInput)과 동일하게
 * PeriodCheckContext를 extends (registrationDate·rentalStartDate·contractDate·
 * usageApprovalDate 키를 ctx 그대로 사용 — 변환 매핑 불요).
 */
export interface Rental97EvaluationInput extends PeriodCheckContext {
  id: Rental97ArticleId;
  /**
   * §97의3 — 토지·건물을 모두 소유한 분리 자산의 **토지** 취득일(`acquisitionDate`는 건물). 임대기간 분 안분(조특령 §97의3⑤)에만 쓴다.
   * 없거나 건물 취득일과 같으면 종전과 같다.
   */
  landAcquisitionDate?: Date;
  /** 세무서 사업자 등록 (소법 §168) — §97의3·§97의5 임대개시 인정 요건 (조특령 §97의3④·§97의5③) */
  isTaxRegistered?: boolean;
  /**
   * 유예를 **초과하는** 공실 구간 — §97·§97의2·§97의3·§97의4는 구간 전체를 유효임대기간에서 차감.
   * 유예는 조문마다 다르다(D1-03) — §97·§97의2·§97의3·§97의4 = 3월(조특칙 §44) /
   * §97의5 = 6개월(조특령 §97의5①1호). 상수는 `rental-97-shared-helpers.ts` 참조.
   * ⚠️ §97의5는 차감이 아니라 **계속성 단절**(그 공실 종료일부터 10년을 다시 셈) — `rental-97-5-period.ts`.
   */
  vacancyPeriods?: Rental97VacancyPeriod[];
  /** 간소화 모드 — 사용자 명시 신고 (true = 임대료 5% 증액 위반 있음 → 불적용) */
  rentIncreaseViolated?: boolean;
  /** 정밀 모드 — 제공 시 validateRentIncrease로 검증 (간소화 신고보다 우선) */
  rentHistory?: Rental97RentHistoryItem[];
  /** 전월세 전환율 (정밀 모드 환산보증금용, 기본 0.04) */
  jeonseConversionRate?: number;
  // ── §97의3 (조특령 §97의3③) ──
  /** 임대개시일 당시 주택+부속토지 기준시가 합계 (원) — 6억(수도권 밖 3억) 한도 (령 §97의3③4호) */
  officialPriceAtStart?: number;
  /** 국민주택규모 이하 여부 — 사용자 확인 입력 (령 §97의3③2호. 다가구는 가구당 전용면적 기준) */
  isNationalHousingScale?: boolean;
  /** 대통령령 제29241호 부칙 §2② — 2018.9.13. 이전 주택(분양권·입주권 포함) 취득 또는 매매계약·계약금 지급을 사용자가 확인 → 6억/3억 한도 미적용 (PR-B) */
  clause4Grandfathered?: boolean;
  region?: "capital" | "non_capital";
  /**
   * §97의3① 「「민간임대주택에 관한 특별법」 제2조제2호에 따른 **민간건설임대주택**으로서…」 (D2-07)
   *
   * ⚠️ **경과조치가 있다** — 법률 제19199호(2022.12.31 공포, 2023.1.1 시행) 부칙 **제38조**:
   *   「이 법 시행 전에 **등록을 한** 공공지원민간임대주택 또는 장기일반민간임대주택에 대한
   *    양도소득세 과세특례에 관하여는 제97조의3제1항의 개정규정에도 불구하고
   *    **종전의 규정에 따른다**.」
   *   ⇒ **2023-01-01 전 등록분은 매입임대라도 그대로 적용**된다. 건설한정을 무조건 걸면
   *     법 근거 없는 불리 적용이 된다.
   */
  isPrivateConstructionRental?: boolean;
  /**
   * §97의4 대상 목 구분 — 조특령 §97의4① → 소령 §167의3①2호 (D2-04).
   * - `purchase_a` = **가목** 민간매입임대 1호 이상 (한도 6억 / 수도권 밖 3억)
   * - `construction_c` = **다목** 건설임대 2호 이상·대지 298㎡·연면적 149㎡ 이하 (한도 6억)
   * 나목은 §97의4 대상이 아니다(조특령 §97의4①이 「가목 및 다목」만 인용).
   */
  rental974Category?: "purchase_a" | "construction_c";
  /**
   * §97의4 — 상속받은 임대주택 (조특령 §97의4② → 조특령 §97⑤3호 「피상속인의 주택임대기간을 상속인의
   * 주택임대기간에 합산할 것」). 있으면 `registrationDate`·`taxRegistrationDate`·`rentalStartDate`는 **상속인 본인** 값이다.
   * - 피상속인 분 = [max(피상속인 임대개시일, 피상속인 사업자등록등일), 상속개시일]
   * - 소령 §167의3①2호 가·다목 단서 「2018.3.31까지 사업자등록등을 한 주택」은 **피상속인** 사업자등록등일로 본다
   *   (사용자 결정 2026-11-02 — 조문 주어가 「주택」이고 기간 합산 취지와 맞음. 정면 해석례 미확보 → 결과에 확인 필요 고지).
   * - 기준시가 한도의 「임대개시일 당시」도 피상속인 임대개시일 기준 (`officialPriceAtStart` 입력 의미 — 같은 결정).
   */
  inheritance974?: {
    /** 상속개시일 — 피상속인 분의 종점 */
    inheritanceDate: Date;
    /** 피상속인 사업자등록등일 — 세무서 사업자등록·임대사업자등록 중 늦은 날 */
    decedentRegistrationDate: Date;
    /** 피상속인이 그 주택을 임대하기 시작한 날 */
    decedentRentalStartDate: Date;
  };
  /**
   * §97의5 — 상속받은 임대주택 (조특령 §97의5③ → §97⑤3호 「피상속인의 주택임대기간을 상속인의 주택임대기간에 합산」 · V-13).
   * 모양은 `inheritance974`와 같다. 있으면 `registrationDate`·`taxRegistrationDate`·`rentalStartDate`는 **상속인 본인** 값이다.
   * - 피상속인 분 = [max(피상속인 임대개시일, 피상속인 장기일반·공공지원 등록등일), 상속개시일] — 10년 「계속 등록·임대」에 합산(Q-A)
   * - 상속개시일 ~ 상속인 의제 임대개시일 간격은 공실로 본다 — 6개월을 넘으면 계속 임대가 끊긴다(Q-D)
   * - 임대료 5% 증액 제한은 피상속인 분 계약부터 센다(Q-E) · 3개월 등록·취득 시한은 상속인(상속개시일) 기준 그대로
   * 사용자 결정 2026-11-13 (`docs/01-plan/features/rental-97-5-inheritance-merge.plan.md` §7) — §97의5 정면 해석례 없음.
   */
  inheritance975?: NonNullable<Rental97EvaluationInput["inheritance974"]>;
  /**
   * §97의3 — 상속받은 임대주택 (조특령 §97의3④ → §97⑤3호 「피상속인의 주택임대기간을 상속인의 주택임대기간에 합산」 · V-14).
   * 모양은 `inheritance974`와 같다. 있으면 `registrationDate`·`taxRegistrationDate`·`rentalStartDate`는 **상속인 본인** 값이다.
   * - 령 ② 「통산」 — 피상속인 분 [max(피상속인 임대개시일, 장기일반·공공지원 등록등일), 상속개시일]과 상속인 분
   *   [max(상속인 의제 개시일, 상속개시일), 종점]의 일수를 더한다. 그 사이 간격은 세지 않는다(Q-0 · §97의4와 같은 식)
   * - 기준시가 한도·안분 ⑤의 개시일은 피상속인 의제 개시일(Q-3 Y) · 임대료 5%는 피상속인 분 계약부터(Q-4)
   * - 등록 시한·건설 한정·8년 경과규정의 등록일은 상속인 기준 그대로(Q-1) · 단기→장기 변경신고와 함께 쓸 수 없다(Q-2)
   * 사용자 결정 2026-11-13 (`docs/01-plan/features/rental-97-3-inheritance-merge.plan.md` §7 권장안) — §97의3 정면 해석례 없음.
   */
  inheritance973?: NonNullable<Rental97EvaluationInput["inheritance974"]>;
  /**
   * §97의3 — 등록이 임대의무기간 종료로 자동말소됐다(민간임대주택에 관한 특별법 §6⑤ · 종전 장기일반 아파트 매입임대).
   * 말소일은 `rentalEndDate`(`rentalContinuesToTransfer === false`)다. 말소일 ≥ 2020-08-18 · 장기 등록일 < 2020-08-18이면
   * 구 조특령 §97의3②2호로 8년 등록·임대 간주 → 50% (`rental-97-3-auto-cancel.ts` · 기준-2024-법규재산-0079).
   */
  autoCancelled973?: boolean;
  /**
   * §97의3 — 2020.7.11. 이후 장기일반으로 등록 신청한 아파트 민간매입임대주택인가(종전 §97의3① 괄호 · 재산세제과-954).
   * 장기 등록일 2020-07-11~2020-12-31 · 변경신고 주택 아님일 때만 의미가 있다 — true면 적용 제외, 미답이면 혜택 불성립
   * (`rental-97-3-apt-purchase-exclusion.ts`).
   */
  aptPurchaseAfter0711_973?: boolean;
  /**
   * §97의4 — 임대사업자 등록이 자동말소된 날(민간임대주택에 관한 특별법 §6⑤ — 임대의무기간 종료일).
   * 임대기간 종점 = min(양도일, 이 날) (국세청 서면-2021-법규재산-1422, 2022.6.21. — 「임대개시일부터 자동말소일까지」).
   */
  autoCancelledDate974?: Date;
  /**
   * §97의4 — 임대사업자가 임대의무기간 내 말소를 신청해 등록이 말소된 날(민간임대주택에 관한 특별법 §6①11호 · 자진말소).
   * - 임대기간 종점 = min(양도일, 이 날) — 자동말소 해석(서면-2021-법규재산-1422)을 유추(사용자 결정 2026-11-03 · 정면 해석례 없음 → 결과 카드 확인 필요).
   * - 가목 아파트면 소령 §167의3①2호 가목2) 단서 — ⑪ 기한 대신 사목 양도기한(말소일부터 1년) (`rental-97-4-apt-deadline.ts`).
   */
  voluntaryCancelledDate974?: Date;
  /**
   * §97의4 가목 — 아파트(「주택법」 도시형 생활주택인 아파트 제외) 여부. 소령 §167의3①2호 가목2): 아파트를 임대하는
   * 민간매입임대주택은 「제11항에 따른 기한까지 양도할 것」. 미입력 = 모름 — 기한(⑪)을 넘긴 양도면 입력 누락으로 막는다.
   * 다목(건설임대)에는 이 요건이 없다.
   */
  isApartment974?: boolean;
  /** §97의4 가목2) — 소령 §167의3⑪ 기한 연장 사실 (미입력 = 모름 → 기한 2027.12.31. + 확인 필요 고지) */
  aptDeadlineExtension974?: AptTransferDeadlineExtension;
  /** 2020.7.11 이후 단기민간임대 → 장기일반 변경 신고분 — 적용 제외 (§97의3① 괄호) */
  isConvertedFromShortTerm?: boolean;
  /**
   * §97의3 — 2020.7.10 이전 단기민간임대 → 장기일반 **변경신고 주택** (조특령 §97의3④ 후단, PR-C #3).
   * 있으면 `registrationDate`는 **단기 지자체 등록일**이고, 장기 등록일은 `acceptedDate`(수리일)다.
   * 계산: `rental-97-short-term-conversion.ts`.
   */
  shortTermConversion?: {
    /** 변경 신고일 — 구간 판정(≤2019-02-11 종전 50% / ~2020-07-10 민특령 §34① 시점 / ≥2020-07-11 제외) */
    reportedDate: Date;
    /** 변경신고 수리일 = 장기 등록일 */
    acceptedDate: Date;
  };
  // ── §97 본문/단서 ──
  /**
   * 조특령 §97① 주체 요건 — 「임대주택을 **5호 이상** 임대하는 거주자」 자기확인.
   * 공동소유는 호수 × 지분비율로 산정한다(같은 항 후단).
   * `undefined`(미입력)는 **충족으로 읽지 않는다** — 엔진이 불적용 사유를 반환한다.
   */
  hasMin5RentalUnits?: boolean;
  /**
   * 조특령 §97⑤4호 — 「**5호 미만**의 주택을 임대한 기간은 주택임대기간으로 보지 아니할 것」.
   * 주체 요건(①)과 **별개**다: 지금 5호 이상이어도 3호였던 기간은 임대기간에서 빠진다.
   * 공실과 달리 유예가 없어 구간 전체를 무조건 차감한다.
   *
   * ⚠️ §97의2에는 적용하지 않는다 — §97의2①이 「2호 이상」을 요건으로 삼으므로
   *    §97의2②의 준용(「§97②~⑥」)에도 불구하고 5호 기준을 그대로 가져오면
   *    §97의2가 통째로 무력화되어 성질에 반한다.
   */
  belowMin5UnitsPeriods?: Rental97VacancyPeriod[];
  /**
   * 조특령 §97의2① 주체 요건 — 「**1호 이상의 신축임대주택**을 포함하여 **2호 이상**의
   * 임대주택을 5년 이상 임대하는 거주자」 자기확인.
   * §97의 5호 요건과 **다른 조문·다른 숫자**이므로 필드를 공유하지 않는다.
   */
  hasNewRentalPlus2Units?: boolean;
  /** 신축 연도 (1986~2000 — §97①1호) */
  constructionYear?: number;
  /** 국민주택 여부 — 사용자 확인 입력 (§97①·§97의2① 공통 요건) */
  isNationalHousing?: boolean;
  /** §97① 단서 분기: (a) 건설임대 5년+ / (b) 매입임대 5년+ (1995.1.1 이후 취득·미입주) / (c) 10년+ */
  provisoCase?: "a_construction" | "b_purchase" | "c_10years";
  /**
   * §97①2호 — 「1985년 12월 31일 이전에 신축된 **공동주택**」 (D1-06).
   * 2호는 ⓐ공동주택일 것과 ⓑ1986.1.1 현재 미입주일 것 **두 사실**을 모두 요구한다.
   */
  isMultiUnitHousing?: boolean;
  /** §97①2호 — 「1986년 1월 1일 현재 입주된 사실이 없는 주택」 (D1-06) */
  isUnoccupiedAt1986?: boolean;
  /**
   * §97① 단서 **나목** / §97의2①2호 — 「**취득 당시 입주된 사실이 없는 주택만 해당한다**」
   * (D1-07). 두 조문이 같은 문언을 쓰지만 각 감면 유형의 폼 variant에 따로 둔다.
   */
  isUnoccupiedAtAcquisition?: boolean;
  // ── §97의2 ──
  /** 건설임대(1호) vs 매입임대(2호) */
  rental972Type?: "construction" | "purchase";
  /**
   * §97의2①1호 **나목** 선언 (D9-01).
   * 「**1999년 8월 19일 이전에 신축된 공동주택**으로서 **1999년 8월 20일 현재 입주된 사실이
   * 없는 주택**」 — 가목(1999.8.20~2001.12.31 신축)과 **별개 분기**다.
   *
   * ⚠️ 시한창을 1999.8.19 이전까지 넓히는 것만으로는 **과다포섭**이 된다 —
   *    1999.8.20 현재 이미 입주돼 있던 구축 건설임대까지 적격이 되기 때문이다.
   *    두 사실(공동주택 · 미입주)을 자기확인으로 받아야 나목이 성립한다.
   */
  isMultiUnitHousing972?: boolean;
  isUnoccupiedAt19990820?: boolean;
  /** §97①·§97의2① 양도기한 — 수도권에 소재하는 아파트인가 (2030~2031년 양도에서만 결과를 가른다) */
  isCapitalAreaApartment?: boolean;
  // ── 임대기간 안분 (조특령 §97의3⑤·§97의5②) ──
  /**
   * 임대기간 중 발생 양도차익 안분용 기준시가 3점 (원).
   * rentalStartDate ≤ acquisitionDate(취득 즉시 임대)이면 불요 — ratio 1.
   * 그 외에는 3점 모두 필요 (미입력 시 불적용 사유 반환 — silent 안분 금지).
   */
  stdPriceAtAcquisition?: number;
  stdPriceAtRentalStart?: number;
  stdPriceAtTransfer?: number;
  /**
   * 임대가 **양도일까지 계속**되었는가 (D2-06).
   * 조특령 §97의3⑤ B·§97의5②는 「실제 임대기간의 **마지막 날**의 기준시가」를
   * 양도일 기준시가 D와 **별개 변수로** 정의한다. 계속 임대했으면 B = D다.
   * 3-state 입력의 「아니오」이면 `stdPriceAtRentalEnd`가 필수다.
   */
  rentalContinuesToTransfer?: boolean;
  /** B — 실제 임대기간 마지막 날의 기준시가 (원). 계속 임대한 경우 불요. */
  stdPriceAtRentalEnd?: number;
  /**
   * 실제 임대기간의 **마지막 날** — `rentalContinuesToTransfer === false`일 때 필수 (§97의5 전용).
   *
   * 조특법 §97의5①2호 「…10년 이상 계속하여 … 임대한 **후 양도**할 것」 — 10년 판정의 종점은
   * 임대 종료일이다. 양도일까지 계속 임대했으면 양도일과 같으므로 받지 않는다.
   * 종전에는 조기 종료를 선언해도 종점이 양도일이라 임대 7년·보유 11년 사안이 10년 요건을 통과했다.
   * 등록이 말소(자진·자동)됐으면 말소일과 임대 종료일 중 먼저 온 날이다 — 조특령 §97의5① 「그 등록한 기간 동안」·
   * §97의3② 「그 등록 기간 동안」. 화면은 이 칸 하나로 받는다(`rental-97-5-deregistration-end.plan.md` Q-1 a).
   * 이 날 뒤 계약의 임대료 증액은 위반으로 세지 않는다(`rentCheckEnd97`).
   */
  rentalEndDate?: Date;
  /**
   * §97의5①1호 — 매입임대주택(민특법 §2 3호 「매매 등으로 소유권을 취득」 · 공공매입임대)인가.
   * `true`만 충족 — 미입력·`false`(건설임대)는 불적용 사유 (§97의5 전용).
   */
  isPurchaseRental?: boolean;
  /** 「소득세법」 §168 세무서 사업자등록일 — §97의5 임대개시 기산의 한 축 (조특령 §97의5③). `isTaxRegistered`면 필수 */
  taxRegistrationDate?: Date;
  /**
   * 조특령 §97의5①2호·3호 — 수용·협의매수 / 정비사업으로 임대할 수 없던 기간 (§97의5 전용).
   * 「계속하여 임대한 것으로 본다」 — 공실 판정에서 빼고 기간에 산입한다. 상세: `rental-97-5-period.ts`.
   */
  deemedRentalPeriods?: import("./rental-97-5-period").DeemedRentalPeriod975[];
  // ── 세액감면 계열 컨텍스트 ──
  /** 산출세액 (tax_amount 계열 — §97·§97의2·§97의5) */
  calculatedTax?: number;
  /**
   * 「소득세법」 §90① 감면세액 산식의 입력 — §97의5 안분 시 사용 (calcReductions가 주입).
   *   감면액 = 산출세액 × (B − C) ÷ D × 감면율
   *   B 감면대상 양도소득금액 = transferIncome × 임대기간 분 비율
   *   C 감면소득에 배정되는 기본공제 — §103② 「감면소득금액 외의 양도소득금액에서 먼저 공제」
   *   D 양도소득 과세표준 = taxBase
   * 셋 중 하나라도 없으면(단위 호출) 산출세액 × 비율로 계산한다.
   */
  transferIncome?: number;
  basicDeduction?: number;
  taxBase?: number;
  /**
   * B의 기준 소득 — 감면대상 **임대주택분** 양도소득금액 (없으면 `transferIncome` 전체).
   * 겸용주택은 양도소득금액이 주택분·상가분·비사업용토지분으로 갈리는데 §97의5 감면은 임대주택의
   * 「임대기간 중 발생한 양도소득」에 한정되므로 주택분만 B에 넣는다(상가분 세액을 감면하지 않는다).
   */
  reducibleBaseIncome?: number;
}

export interface Rental97IneligibleReason {
  code: string;
  message: string;
  legalBasis: string;
}

/** §97의3·§97의4 — 장기보유특별공제 단계(STEP 4) 효과 */
export interface RentalLthdEffect {
  effectCategory: "long_term_holding_special" | "long_term_holding_additional";
  /** §97의3: 0.70 — 일반 공제율 대체 (임대기간 분 양도차익 한정) */
  overrideRate?: number;
  /** §97의4: 0.02~0.10 — 보유기간 공제율에 가산 (R-3 ✅원문 확정 — `RENTAL_97_4_ADDITIONAL_RATE_TABLE`) */
  additionalRate?: number;
  /**
   * 임대기간 분 양도차익 비율 (0~1) — 조특령 §97의3⑤ 기준시가 안분.
   * 취득 즉시 임대(rentalStartDate ≤ acquisitionDate)면 1.
   */
  rentalGainRatio: number;
  /** 같은 비율의 정수 분수 — 금액 안분은 이것으로(`applyRentalGainShare`). 비율 1이면 없을 수 있다. */
  rentalGainFraction?: { num: number; den: number };
  eligibleRentalYears: number;
  /**
   * [echo] §97의4 — 임대기간 산정 구간(YYYY-MM-DD). 결과 카드 표시 전용 — 계산에는 관여하지 않는다. 구 이력은 없다.
   * `heir` = 본인(상속이면 상속인) 분 [의제 임대개시일, 종점] · `decedent` = 피상속인 분(상속일 때만).
   * `endReason` = 종점이 양도일인지 자동말소일·자진말소일인지.
   */
  rentalPeriod974?: {
    heir?: { start: string; end: string };
    decedent?: { start: string; end: string };
    endReason: "transfer" | "auto_cancel" | "voluntary_cancel";
  };
  /**
   * [echo] §97의3 상속 합산(V-14) — 피상속인 분·상속인 분 임대기간 구간(YYYY-MM-DD). 결과 카드 표시 전용.
   * 합산하지 않았으면 undefined.
   */
  rentalPeriod973?: {
    decedent: { start: string; end: string };
    heir: { start: string; end: string };
  };
  /**
   * [echo] §97의3 자동말소 8년 등록·임대 간주(구 조특령 §97의3②2호) — 말소일과 간주 전 실제 통산 연수. 결과 카드 표시 전용.
   * 간주했으면 `eligibleRentalYears`는 8, `overrideRate`는 0.5다. 간주하지 않았으면 undefined.
   */
  autoCancelDeemed973?: { cancelledDate: string; actualYears: number };
  /**
   * [echo] §97의3 — 양도일 기준 안분 구간(`data/rental-97-3-proration-era.ts`). 결과 카드 고지용.
   * `whole_gain`이면 안분하지 않았다(비율 1). §97의4는 undefined.
   */
  prorationEra?: "whole_gain" | "pre_decree" | "no_formula" | "formula";
  /**
   * [echo] §97의3 단기→장기 변경신고 주택의 임대개시 의제 결과(PR-C #3). 결과 카드 표시용.
   * `deemedStartDate`는 YYYY-MM-DD 문자열(JSON 직렬화 안전).
   */
  shortTermConversionDetail?: {
    era: "old" | "old_grandfathered" | "new_before_end" | "new_after_end";
    deemedStartDate: string;
    obligationYears?: number;
    creditedDays?: number;
  };
  /**
   * [echo] 결과 카드 산식 표시용 — `transfer-tax-lthd.ts`가 공제액 산출 직후 채운다.
   * 계산에는 관여하지 않는다(표시 전용). 평가 시점(`rental-97-3.ts`)에는 양도차익을 모르므로
   * 여기서는 optional이고, LTHD 단계를 거치지 않은 경로에서는 undefined다.
   */
  /** 일반 장기보유특별공제율(§95② 표) — 특례율과 대비해 보여준다 */
  baseLthdRate?: number;
  /** 임대기간 분 양도차익 = 양도차익 × rentalGainRatio */
  rentalGainApplied?: number;
  /** 비임대 분 양도차익 = 양도차익 − 임대분 */
  nonRentalGainApplied?: number;
  /** 실제 적용된 장기보유특별공제액 */
  deductionApplied?: number;
  /**
   * [echo] §97의3 — 특례 채택 여부(조특법 §97의3③ 신청 선택 — `transfer-tax-lthd-rental97.ts`).
   * false = 일반 장기보유특별공제액이 더 커서 특례를 적용하지 않음(요건은 충족 — `isEligible` true 유지).
   * undefined = 비교 이전 구 이력 → 적용으로 렌더.
   */
  specialApplied?: boolean;
  /** [echo] §97의3 — 특례를 적용했을 때의 공제액 */
  deductionWithSpecial?: number;
  /** [echo] §97의3 — 특례를 적용하지 않았을 때(일반 공제율)의 공제액 */
  deductionWithoutSpecial?: number;
  /** 안분 전 양도차익 (음수 clamp 후) */
  gainApplied?: number;
  /**
   * [echo] §98의2 특칙 장특이 이 조문의 공제액을 대체한 경우 엔진이 실제 공제한 §98의2 공제액 (US-16 · Q-2).
   * `transfer-tax-lthd-982-step.ts`가 결과 사본에 덧붙인다. 대체하지 않았으면 undefined. 결과 카드 표시·신고서 코드 판정 전용.
   */
  replacedBy982Deduction?: number;
  /**
   * [echo] 토지·건물 분리 자산 — 파트별 적용 내역(`transfer-tax-lthd-rental97-split.ts`). 소유 파트만, 토지 → 건물 순서.
   * 파트마다 일반 공제율(자산의 보유기간별)이 달라 `baseLthdRate` 하나로 쓰지 않는다. 결과 카드 표시 전용.
   */
  splitParts?: Rental97SplitPartEcho[];
  /**
   * [echo] 토지·건물 취득일이 다른 주택에 임대기간 분 안분을 적용했다 — 취득일 기준시가를 두 파트의 취득일 값 합계로 본 계산이라
   * 결과 카드가 「확인 필요」를 적는다(정면 해석례 없음).
   */
  splitProrationAssumed?: boolean;
  /** [echo] 겸용주택의 주택부분(부수토지 포함)에만 적용했다 — 겸용주택을 직접 다룬 해석례가 없어 결과 카드가 「확인 필요」를 적는다. */
  mixedUseHousingOnly?: true;
  /** [echo] 겸용주택 파트 카드 — §97의3 채택을 정한 주택 토지·건물 **합계** 공제액. 카드 자신의 두 금액과 대소가 다를 수 있어 「미적용」 문구는 이 값으로 적는다. */
  houseComparison?: { deductionWithSpecial: number; deductionWithoutSpecial: number };
}

export interface Rental97SplitPartEcho {
  part: "land" | "building";
  /** 과세대상 양도차익(음수 clamp 후) */
  gain: number;
  /** §97의3 — 임대기간 분·그 밖의 양도차익. §97의4는 undefined */
  rentalGain?: number;
  nonRentalGain?: number;
  /** 그 파트의 §95② 공제율(보유기간별) */
  baseRate: number;
  /** 적용한 공제액 */
  deduction: number;
  /** 적힌 율로 곱한 값과의 차이 — 공제율이 같은 파트의 절사 잔액을 뒤 파트가 받는다(`lthd-same-piece.ts`) */
  remainder: number;
}

/** §97 본문/단서·§97의2·§97의5 — 산출세액 단계(STEP 7) 효과 */
export interface RentalTaxAmountEffect {
  effectCategory: "tax_amount";
  reductionRate: number;       // 0.5 | 1.0
  /** applyRate(calculatedTax × rentalGainRatio, rate) — §133 한도 미적용 (§133 열거 외 — law.go.kr 확인) */
  reductionAmount: number;
  /** 임대기간 분 비율 (§97의5만 안분 — §97·§97의2는 1) */
  rentalGainRatio: number;
  /** 같은 비율의 정수 분수(§97의5 안분 시) — 금액 안분은 이것으로(`applyRentalGainShare`). */
  rentalGainFraction?: { num: number; den: number };
  isFullExemption: boolean;
  /**
   * [echo] §97의5 상속 합산 구간(YYYY-MM-DD, V-13) — 결과 카드 표시 전용. 상속 합산이 없으면 undefined.
   * `decedent` = 피상속인 분 [의제 임대개시일, 상속개시일] · `heir` = 상속인 분 [의제 임대개시일, 종점].
   */
  rentalPeriod975?: {
    decedent: { start: string; end: string };
    heir: { start: string; end: string };
  };
  /**
   * [echo] 「소득세법」 §90① 산식 값 — §97의5 안분 사안에서만 채운다(결과 카드 표시용).
   * 감면세액 = 산출세액 × (reducibleIncome − basicDeductionAllocated) ÷ taxBase × 감면율
   */
  section90?: {
    /** B — 감면대상 양도소득금액 */
    reducibleIncome: number;
    /** C — 감면소득에 배정된 기본공제 (§103②) */
    basicDeductionAllocated: number;
    /** D — 양도소득 과세표준 */
    taxBase: number;
  };
}

export type Rental97Result =
  | ({ id: Rental97ArticleId; isEligible: true; legalBasis: string } & (RentalLthdEffect | RentalTaxAmountEffect))
  | {
      id: Rental97ArticleId;
      isEligible: false;
      ineligibleReasons: Rental97IneligibleReason[];
      legalBasis: string;
      effectCategory: ReductionEffectCategory;
    };

// ============================================================
// §99의4 농어촌주택·고향주택 — 주택수 제외 (2026-06-11)
// 법령 검증: 조특법 §99의4 본문 ①~⑧ + 령 ①~⑭ (law.go.kr 원문 전문 확보)
// 설계: docs/02-design/features/transfer-99-4-rural-hometown.engine.design.md
// ============================================================

export type New994ArticleId = "new_99_4_rural" | "new_99_4_hometown";

export interface New994EvaluationInput {
  id: New994ArticleId;
  /** 양도하는 일반주택의 취득일 (자산-수준 acquisitionDate 재사용 — ① "취득 전 보유" 순서 판정).
   *  기존 패턴(acquisitionDate)과 달리 명시 명명 — 농어촌주택 취득일과의 모호성 제거. */
  generalHouseAcquisitionDate: Date;
  transferDate: Date;
  /** 농어촌주택등 취득일 — 시한(rural 2003.8.1~ / hometown 2009.1.1~, ~2028.12.31)·3년 보유·취득순서 */
  ruralHouseAcquisitionDate?: Date;
  /** 취득 당시 주택+부속토지 기준시가 합계 (원) — 한도는 양도일·취득일별(2억·3억, 등록 한옥 4억 — `resolveNew994StdPriceLimit`) (①1호나목·2호다목) */
  ruralHouseStdPrice?: number;
  /** 령⑭ 지자체 등록 한옥 — 2014.1.1. 이후 구입분 한도 4억 전환 */
  isRegisteredHanok?: boolean;
  /**
   * ③ 일반주택과 같은/연접 행정구역(비교 단위는 시기별 — `new-99-4-area.ts`) — 「예」면 배제.
   * 「모름」·미입력(직접 API·옛 이력)은 불성립 + 확인 필요(리뷰 NH-30 · Q-13).
   */
  adjacentArea994?: "yes" | "no" | "unknown";
  /** 대지면적(㎡) — 2021.1.1. 전 양도분 660㎡ 이내(종전 ①1호나목·2호다목). 범위 안에서 미입력이면 불성립 + 확인 필요 */
  ruralLandAreaSqm994?: number;
  /** 주택 유형 — 공동주택이면 전용면적 116㎡, 그 밖의 주택이면 연면적 150㎡(2017.1.1. 전 양도분 · 종전 령) */
  ruralHouseType994?: "multi_unit" | "other";
  /** 주택 면적(㎡) — 공동주택은 전용면적, 그 밖의 주택은 연면적 */
  ruralHouseAreaSqm994?: number;
  /** ①1호가목/2호나목 소재지 요건 — 사용자 확인 토글 (별표12·배제지역 자동판정 범위 외) */
  meetsLocationRequirement?: boolean;
  /** ①2호가목·령⑥ 고향 요건 (등록기준지/거주 10년) — hometown 전용 */
  meetsHometownRequirement?: boolean;
}

export type New994IneligibleCode =
  | "OUT_OF_PERIOD"
  | "MISSING_RURAL_ACQ_DATE"
  | "MISSING_STD_PRICE"
  | "STD_PRICE_EXCEEDED"
  | "ADJACENT_AREA"
  | "LOCATION_UNCONFIRMED"
  | "HOMETOWN_UNCONFIRMED"
  | "ACQUISITION_ORDER"
  // §98의9 검토 발견(2026-06-11): ① "취득한 후 … 양도" — 농어촌 취득 전 양도 배제
  | "TRANSFER_BEFORE_ACQUISITION"
  // ① 「1채의 주택」 — 2채 이상 보유 중에는 미적용(재산세과-1096·부동산납세과-91)
  | "MULTIPLE_HOUSES"
  // ③ 연접 여부 「모름」·미입력 — 불성립 + 확인 필요(NH-30)
  | "ADJACENT_UNCONFIRMED"
  // 종전 ①1호나목·2호다목 면적 요건(대지 660㎡ — 2021.1.1. 전 양도 / 주택 150㎡·공동주택 전용 116㎡ — 2017.1.1. 전 양도)
  | "LAND_AREA_EXCEEDED"
  | "HOUSE_AREA_EXCEEDED"
  | "AREA_UNCONFIRMED";

export interface New994IneligibleReason {
  code: New994IneligibleCode;
  message: string;
  legalBasis: string;
}

export type New994Result =
  | {
      id: New994ArticleId;
      isEligible: false;
      ineligibleReasons: New994IneligibleReason[];
      legalBasis: string;
      effectCategory: "house_count_exclusion";
    }
  | {
      id: New994ArticleId;
      isEligible: true;
      legalBasis: string;
      effectCategory: "house_count_exclusion";
      /** 소유주택에서 제외하는 농어촌주택등 수 (§99의4① — 1채) */
      houseCountExclusion: 1;
      /** 농어촌주택등 보유연수 (결과 카드 표시·추징 경고 근거) */
      ruralHoldingYears: number;
      /** ④ 선적용 (3년 미보유 양도) — ⑥ 추징 경고 */
      clawbackWarning: boolean;
      /** R-D: 다주택 중과 주택수에는 미반영 (소령 §167의3 별개 체계) */
      surchargeNotAffected: true;
      /** 적용한 가액 한도(`resolveNew994StdPriceLimit`) — 결과 카드·판정 메뉴 echo(계획서 Q-9 (a)) */
      appliedLimit?: { limit: number; label: string; legalBasis: string };
      /** 해석례 없는 칸의 「확인 필요」 고지(계획서 Q-4·Q-5 (c)) — 결론을 가를 수 있을 때만 */
      notices?: string[];
    };

// ============================================================
// §98의9 수도권 밖 준공후미분양주택 — 주택수 제외 (2026-06-11)
// 법령 검증: 법 §98의9 ①~④ + 령 §98의8 ①~④ (법 §98의9의 위임 시행령은
// 조번호가 어긋난 령 §98의8 — law.go.kr 원문 전문 확보)
// 설계: docs/02-design/features/transfer-98-9-unsold.engine.design.md
// ============================================================

export interface Unsold989EvaluationInput {
  id: "unsold_98_9";
  /** 양도하는 종전주택의 취득일 (자산-수준 acquisitionDate — 취득순서 판정) */
  generalHouseAcquisitionDate: Date;
  transferDate: Date;
  /** 준공후미분양주택 취득일 — 시한(2024.1.10~2027.12.31)·취득순서·양도시점 */
  unsoldHouseAcquisitionDate?: Date;
  /** 취득가액 (원) — 6억 이하, 2026.2.27. 이후 취득분 7억 이하 (령 §98의8①2호. 기준시가 아님) */
  unsoldHouseAcquisitionPrice?: number;
  /** 전용면적 (㎡) — 85 이하 (령 §98의8①1호) */
  unsoldHouseExclusiveArea?: number;
  /** 수도권 밖 소재 (법 §98의9①1호) — 사용자 확인 토글 */
  isNonCapitalRegion?: boolean;
  /** 취득 당시 1주택 보유 1세대 (법 §98의9① 본문) — 사용자 확인 토글 */
  wasOneHouseholdAtAcquisition?: boolean;
  /** 양도자 자격·최초계약·선착순·확인날인 (령 §98의8①3~5호·②) — 묶음 토글 */
  meetsSellerAndContractRequirement?: boolean;
}

export type Unsold989IneligibleCode =
  | "OUT_OF_PERIOD"
  | "MISSING_UNSOLD_ACQ_DATE"
  | "MISSING_PRICE"
  | "MISSING_AREA"
  | "PRICE_EXCEEDED"
  | "AREA_EXCEEDED"
  | "ACQUISITION_ORDER"
  // 법 ① "취득한 후 … 양도" — 양도일 ≤ 미분양 취득일 배제 (검토 발견)
  | "TRANSFER_BEFORE_ACQUISITION"
  | "REGION_UNCONFIRMED"
  | "ONE_HOUSE_UNCONFIRMED"
  | "SELLER_UNCONFIRMED";

export interface Unsold989IneligibleReason {
  code: Unsold989IneligibleCode;
  message: string;
  legalBasis: string;
}

export type Unsold989Result =
  | {
      id: "unsold_98_9";
      isEligible: false;
      ineligibleReasons: Unsold989IneligibleReason[];
      legalBasis: string;
      effectCategory: "house_count_exclusion";
    }
  | {
      id: "unsold_98_9";
      isEligible: true;
      legalBasis: string;
      effectCategory: "house_count_exclusion";
      /** 소유주택에서 제외하는 준공후미분양주택 수 (법 §98의9① — 1채) */
      houseCountExclusion: 1;
      /** 종부세 ② 1세대1주택자 의제 — 별도 신청(9.16~9.30) 안내 (계산기 범위 외) */
      comprehensiveTaxNote: true;
      /**
       * §99의4 농어촌·고향주택 특례와 **동시 적격** — 두 조문이 각각 1채씩 제외된다 (D4-01).
       *
       * 두 조문 모두 「소유주택이 아닌 것으로 보아 소득세법 §89①3호를 적용한다」로 효과가
       * 주택수 의제에 그치고 감면세액이 없어 §127⑦(감면규정 중복배제) 대상이 아니다.
       * §127⑨도 §98의2·§98의3만 열거한다. 각 조문의 요건은 서로를 인용하지 않으므로
       * 취득 순서가 「일반주택 → 준공후미분양 → 농어촌주택」이면 양쪽 요건이 함께 성립한다.
       */
      dualExclusionApplied?: boolean;
      /** R-D: 다주택 중과 주택수에는 미반영 (소령 §167의3 별개 체계) */
      surchargeNotAffected: true;
    };
