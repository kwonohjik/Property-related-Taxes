/**
 * 조특법 §97의3 — 장기일반민간임대주택등 양도소득세 과세특례 (Phase 2 본격 구현)
 *
 * 효과: 임대기간 중 발생 양도소득에 대해 장기보유특별공제율 70% 적용 (§95② 대체).
 *       세액감면이 아님 — STEP 4(장특공제) 단계에서 반영.
 *
 * 요건 (law.go.kr 2026-06-11 현행 검증):
 * - 본문: 민간건설임대 중 공공지원/장기일반민간임대를 2027.12.31까지 등록.
 *         단, 2020.7.11 이후 단기민간임대 → 장기일반 변경 신고분 제외 (① 괄호).
 * - ①1호: 10년 이상 계속 임대 (령 §97의3② — 등록 10년+ + 등록기간 중 통산 10년+ 임대)
 * - ①2호 (령 §97의3③):
 *   1. 임대료등 증가율 5% 이하 (1년 내 재증액 금지·전월세 전환 민특법 §44④ 준용)
 *   2. 국민주택규모 이하 (다가구는 가구당 전용면적)
 *   3. 임대개시일부터 10년 이상 임대
 *   4. 주택+부속토지 기준시가 합계가 임대개시일 당시 6억(수도권 밖 3억) 이하
 * - ②: §97의4와 중복 적용 불가
 * - 70%/50% 적용 범위: 임대기간 중 발생 양도차익 한정 — 기준시가 안분 (령 §97의3⑤)
 *
 * R-1 (등록일별 공제율 — 2022 세법개정):
 * - 등록 ~2022.12.31: 8년 이상 임대 50% / 10년 이상 임대 70%
 * - 등록 2023.1.1~  : 10년 이상 임대 70%만 (8년 유형 50% 폐지)
 * - 현행 §97의3① 본문은 10년 70% 단일 (law.go.kr 2026-06-11 확인). 8년 50%는 경과규정.
 * ✅ **원문 확보 (2026-09-14)** — 종전 기재(「efYd·연혁 MST NOT_FOUND로 부칙 조항 직접 인용은
 *    추후 보강」)는 **오진**이었다. 막힌 것은 도구가 아니라 조회 방식이었고, 저장소의
 *    `fetchLawVersions`/`fetchEflawArticle`(법제처 `target=eflaw`)로 과거 시행본이 조회된다.
 *    · **종전 문언 = 2022-12-08 시행본(mst 237393) §97의3①** 원문: 「…2020년 12월 31일
 *      (민간건설임대주택의 경우에는 2022년 12월 31일)까지 … 등록[…]하여 다음 각 호의 요건을
 *      모두 갖춘 경우 … 100분의 50의 공제율을 적용한다. 다만, 장기일반민간임대주택등을 10년 이상
 *      계속하여 임대한 후 양도하는 경우에는 100분의 70의 공제율을 적용한다. 1. **8년 이상**
 *      계속하여 임대한 후 양도하는 경우」
 *    · **경과조치 = 법률 제19199호 부칙 §38** — 이 파일 :110~ 주석·:129 breakdown이 이미 인용해
 *      판정에 쓰고 있다(`9b1b6edd`). 즉 근거는 진작 들어와 있었고 이 헤더만 옛 상태로 남아 있었다.
 */

import { TRANSFER_REDUCTION_ARTICLE } from "../legal-codes/transfer";
import { RENTAL_97_3_PERIOD } from "../legal-codes/transfer-rental-housing";
import { checkReductionPeriod } from "./period-check";
import { resolveRental973ProrationEra } from "../data/rental-97-3-proration-era";
import { resolveShortTermConversion, toIsoDay } from "./rental-97-short-term-conversion";
import {
  calcRentalGainFraction,
  type RentalGainFraction,
  calculateEffectiveRentalPeriod,
  RENTAL_VACANCY_GRACE_MONTHS_97,
  checkRental973Clause24,
  validateRentIncrease,
  validateRentIncreaseInterval,
  rental97EffectiveStart,
  inheritanceDatesInvalid97,
  mergedRentalYears97,
  rentViolationsFromRentalStart,
  rentCheckEnd97,
  rentIntervalViolationsFromRuleDate,
  DEFAULT_JEONSE_CONVERSION_RATE,
} from "./rental-97-shared-helpers";
import type { Rental97EvaluationInput, Rental97IneligibleReason, Rental97Result } from "./types";
import { autoCancelDeemed973Applies } from "./rental-97-3-auto-cancel";
import { AUTO_CANCEL_DEEMED_973_YEARS } from "./rental-97-3-auto-cancel";
import { AUTO_CANCEL_DEEMED_973_RATE } from "./rental-97-3-auto-cancel";
import { aptPurchase973QuestionApplies } from "./rental-97-3-apt-purchase-exclusion";
import { APT_PURCHASE_973_EXCLUDED_MESSAGE } from "./rental-97-3-apt-purchase-exclusion";
import { APT_PURCHASE_973_MISSING_MESSAGE } from "./rental-97-3-apt-purchase-exclusion";

/** §97의3 장특공제율 특례 — 10년 이상 임대 (①항 본문 — 100분의 70) */
export const RENTAL_97_3_OVERRIDE_RATE = 0.7;
/**
 * §97의3① 「민간건설임대주택」 한정이 발효한 등록일 경계 (D2-07).
 * 법률 제19199호(2022.12.31 공포) 시행일 = 2023-01-01. 부칙 §38이 그 **전 등록분**을 종전 규정으로 남긴다.
 */
const RENTAL_97_3_CONSTRUCTION_ONLY_FROM = new Date("2023-01-01");

/** R-1: 2022.12.31 이전 등록분 8년 이상 임대 경과규정 특례율 (100분의 50) */
export const RENTAL_97_3_OVERRIDE_RATE_8YEAR = 0.5;

/** §97의3 의무임대기간 — 10년 (①1호·령 §97의3③3호. 70% 기준) */
export const RENTAL_97_3_MANDATORY_YEARS = 10;

/** R-1: 2022.12.31 이전 등록분 8년 50% 경과규정 최소 임대기간 */
export const RENTAL_97_3_MANDATORY_YEARS_8YEAR = 8;

/** R-1: 8년 50% 경과규정 적용 등록일 상한 — 이 날짜 미만(=~2022.12.31) 등록만. 2023.1.1~ 등록은 10년 70%만 */
export const RENTAL_97_3_PRE_2023_REG_CUTOFF = new Date("2023-01-01");

/**
 * 매입임대(= 민간건설임대주택이 **아닌** 장기일반·공공지원민간임대)의 **등록 시한** — 2020.12.31.
 *
 * 종전 문언(2022-12-08 시행본 mst 237393 §97의3①)은 「**2020년 12월 31일**(「민간임대주택에 관한
 * 특별법」 §2 2호에 따른 **민간건설임대주택의 경우에는 2022년 12월 31일**)**까지** … 등록」이다.
 * 괄호는 건설임대에만 시한을 2년 더 준 것이라, **2021.1.1 이후 등록한 매입임대는 종전 규정으로도
 * 대상이 아니다**.
 *
 * 🔑 **D2-07의 축(범위 한정)과 이 축(등록 시한)은 다르다** — D2-07은 「건설임대 **한정**은
 * 2023.1.1부터」를 맞게 잡았지만 그 앞 구간의 **시한**을 보지 않아 2021~2022년 등록 매입임대가
 * 통과했다(실측 과소과세: 10년 임대 96,875,000원 · 8년 임대 66,950,000원).
 *
 * 근거 3층 (2026-09-14 법제처 원문 조회):
 *   1. 매입 시한 신설 = **법률 제17759호**(2020.12.29 공포, 2021.1.1 시행) — 2021-01-01 시행본
 *      (mst 224851) §97의3①에 위 괄호가 처음 등장한다(2020-01-01 시행본은 「2022.12.31까지」 단일).
 *   2. 같은 법 부칙에 **§97의3 전용 적용례·경과조치가 없다**(부칙 전문 7,182자 전수 확인) ⇒ 일반
 *      적용례 **부칙 §2③**(「양도소득세에 관한 개정규정은 이 법 시행 이후 양도하는 경우부터 적용」).
 *   3. 2023년 개정은 **법률 제19199호 부칙 §38**로 시행 전 등록분을 **종전 규정**에 남기므로,
 *      2021~2022년 등록분에 적용되는 문언이 곧 1.의 시한 문언이다.
 */
export const RENTAL_97_3_PURCHASE_REG_DEADLINE = new Date("2020-12-31");

export function evaluateRental973(input: Rental97EvaluationInput): Rental97Result {
  const legalBasis = TRANSFER_REDUCTION_ARTICLE.RENTAL_97_3;
  const reasons: Rental97IneligibleReason[] = [];

  // 0) 시한 — 등록 ~2027.12.31 (period-check 기존 로직 재사용)
  //    변경신고 주택은 장기일반 「등록」이 변경신고 수리일이다(PR-C — `longRegistrationDate`와 같은 축).
  const period = checkReductionPeriod(
    "rental_97_3",
    input.shortTermConversion ? { ...input, registrationDate: input.shortTermConversion.acceptedDate } : input,
  );
  if (!period.inPeriod) {
    reasons.push({
      code: "OUT_OF_PERIOD",
      message: period.failReason ?? "등록 시한(2027.12.31) 외",
      legalBasis,
    });
  }

  // 1) 필수 입력
  if (!input.registrationDate) {
    reasons.push({ code: "MISSING_REGISTRATION_DATE", message: "임대사업자 등록일이 입력되지 않았습니다.", legalBasis });
  }
  if (!input.rentalStartDate) {
    reasons.push({ code: "MISSING_RENTAL_START", message: "임대개시일이 입력되지 않았습니다.", legalBasis });
  }
  if (!input.isTaxRegistered) {
    reasons.push({
      code: "TAX_REGISTRATION_REQUIRED",
      message: "세무서 사업자등록(소득세법 §168)이 확인되지 않았습니다 — 등록·임대 개시 인정 요건 (조특령 §97의3④).",
      legalBasis: "조특령 §97의3④",
    });
  } else if (!input.taxRegistrationDate) {
    // §97의5와 같은 축 — 사업자등록일이 늦으면 그날부터 임대 개시(조특령 §97의3④ 후단). 미입력을 추정하지 않는다.
    reasons.push({
      code: "MISSING_TAX_REGISTRATION_DATE",
      message: "세무서 사업자등록일이 입력되지 않았습니다 — 사업자등록일이 늦으면 그날부터 임대를 개시한 것으로 봅니다 (조특령 §97의3④).",
      legalBasis: "조특령 §97의3④",
    });
  }

  // 2) 본문 괄호 — 2020.7.11 이후 단기→장기 변경 신고분 제외
  if (input.isConvertedFromShortTerm) {
    reasons.push({
      code: "CONVERTED_FROM_SHORT_TERM",
      message: "2020.7.11 이후 단기민간임대주택을 장기일반민간임대주택으로 변경 신고한 주택은 적용이 제외됩니다 (§97의3① 괄호).",
      legalBasis,
    });
  }

  /**
   * 2-0) 2020.7.10 이전 단기→장기 변경신고 주택 — 조특령 §97의3④ 후단 임대개시 의제 (PR-C #3)
   * 변경 신고일로 구간(종전 50% 산입 / 민특령 §34① 시점 / 제외)을 나눈다 — `rental-97-short-term-conversion.ts`.
   * 이 경우 `registrationDate`는 **단기 지자체 등록일**, 장기 등록일은 `shortTermConversion.acceptedDate`(수리일)이다.
   */
  const conv = input.shortTermConversion;
  if (conv && conv.acceptedDate.getTime() < conv.reportedDate.getTime()) {
    reasons.push({
      code: "INVALID_SHORT_TERM_CONVERSION_DATES",
      message: "변경신고 수리일은 변경 신고일과 같거나 그 뒤여야 합니다 (조특령 §97의3④ 후단).",
      legalBasis,
    });
  }
  const conversion =
    conv && input.registrationDate && input.rentalStartDate
      ? resolveShortTermConversion({
          registrationDate: input.registrationDate,
          rentalStartDate: input.rentalStartDate,
          taxRegistrationDate: input.taxRegistrationDate,
          reportedDate: conv.reportedDate,
          acceptedDate: conv.acceptedDate,
        })
      : undefined;
  if (conversion?.era === "excluded" && !input.isConvertedFromShortTerm) {
    reasons.push({
      code: "CONVERTED_FROM_SHORT_TERM",
      message: "변경 신고일이 2020.7.11 이후라 단기민간임대주택을 장기일반민간임대주택으로 변경 신고한 주택에 해당하여 적용이 제외됩니다 (§97의3① 괄호).",
      legalBasis,
    });
  }
  /**
   * 2-0′) 상속받은 임대주택 — 조특령 §97의3④ → §97⑤3호 피상속인 임대기간 합산 (V-14 · `inheritance973` 타입 주석).
   * 날짜 순서가 어긋나면 합산하지 않는다(§97의4·§97의5와 같은 조건). 단기→장기 변경신고와는 함께 쓸 수 없다(Q-2) —
   * 누구의 단기 기간을 어느 날부터 역산할지(령 ④ 후단·민특령 §34①3호) 정할 근거가 없다.
   */
  const inh = input.inheritance973;
  const inhInvalid = inh !== undefined && inheritanceDatesInvalid97(inh, input.transferDate);
  if (inhInvalid) {
    reasons.push({
      code: "INVALID_INHERITANCE_DATES",
      message:
        "피상속인의 임대개시일·등록등일은 상속개시일보다 앞서고, 상속개시일은 양도일 이전이어야 합니다 (조특령 §97의3④ → §97⑤3호 — 피상속인 임대기간 합산).",
      legalBasis: RENTAL_97_3_PERIOD.PERIOD_CALC,
    });
  }
  if (inh !== undefined && conv !== undefined) {
    reasons.push({
      code: "INHERITANCE_WITH_SHORT_TERM_CONVERSION",
      message:
        "피상속인 임대기간 합산(조특령 §97⑤3호)과 단기→장기 변경신고 주택의 임대개시 의제(조특령 §97의3④ 후단)는 함께 계산하지 않습니다 — " +
        "누구의 단기 임대기간을 어느 날부터 산입할지 정한 규정·해석이 없습니다. 합산을 끄면 상속인 기간만으로 계산합니다.",
      legalBasis: RENTAL_97_3_PERIOD.PERIOD_CALC,
    });
  }
  /** 합산에 쓸 상속 입력 — 날짜가 어긋나거나 변경신고와 겹치면 합산하지 않는다(위 사유로 이미 부적격) */
  const mergeInh = inh && !inhInvalid && conv === undefined ? inh : undefined;
  /** 피상속인 의제 임대개시일 — 임대개시일·장기일반·공공지원 등록등일 중 늦은 날(령 ④ 전단과 같은 규칙) */
  const decedentStart = mergeInh
    ? new Date(Math.max(mergeInh.decedentRentalStartDate.getTime(), mergeInh.decedentRegistrationDate.getTime()))
    : undefined;

  // 의제 개시일 — 변경신고 주택이면 단기 임대기간 산입을 반영한 날(Q-4·Q-5), 아니면 ④ 전단(임대일·등록일·사업자등록일 중 늦은 날)
  const deemedStart = conversion?.deemedStartDate ?? rental97EffectiveStart(input);
  // 임대료 증액 판정 기산 — 상속 합산이면 피상속인 의제 개시일(V-14 Q-4), 변경신고 주택은 장기 변경 수리일(Q-7), 아니면 의제 개시일
  const rentCheckStart = decedentStart ?? conversion?.rentCheckStartDate ?? rental97EffectiveStart(input);
  // 장기일반민간임대주택등 「등록」일 — 등록 시한·건설한정·8년 경과규정의 축. 변경신고 주택은 수리일이다.
  const longRegistrationDate = conv?.acceptedDate ?? input.registrationDate;

  /**
   * 2-0″) 종전 §97의3① 괄호 — 2020.7.11. 이후 장기일반으로 등록 신청한 아파트 민간매입임대주택 적용 제외 (G-1 · 재산세제과-954).
   * 질문 구간(장기 등록일 2020-07-11~2020-12-31 · 변경신고 주택 아님)에서 「예」면 제외, 미답이면 혜택 불성립(⑧·⑫가 먼저 막는다).
   * 자동말소 간주(구 령 ②2호)보다 먼저다(Q-4) — ①의 대상이 아니면 ②의 기간 간주는 의미가 없다. 6) 절이 간주를 계산해도
   * 사유가 있으면 부적격 반환이라 간주 echo(`autoCancelDeemed973`)는 실리지 않는다.
   */
  const aptPurchaseExcluded =
    aptPurchase973QuestionApplies({
      longRegistrationDate,
      isShortTermConversion: conv !== undefined || input.isConvertedFromShortTerm === true,
    }) && input.aptPurchaseAfter0711_973 !== false;
  if (aptPurchaseExcluded) {
    reasons.push({
      code: "APT_PURCHASE_AFTER_0711",
      message: input.aptPurchaseAfter0711_973 === true ? APT_PURCHASE_973_EXCLUDED_MESSAGE : APT_PURCHASE_973_MISSING_MESSAGE,
      legalBasis: RENTAL_97_3_PERIOD.APT_PURCHASE_EXCLUSION,
    });
  }

  /**
   * 2-1) §97의3① 본문 — 「「민간임대주택에 관한 특별법」 제2조제2호에 따른 **민간건설임대주택**
   *      으로서 같은 조 제4호 또는 제5호에 따른 공공지원민간임대주택 또는 장기일반민간임대주택」
   *      (D2-07)
   *
   * 🔑 **경과조치로 시점이 갈린다** — 법률 제19199호(2023.1.1 시행) 부칙 §38:
   *    「이 법 시행 **전에 등록을 한** … 과세특례에 관하여는 …**종전의 규정에 따른다**」
   *    ⇒ **2023-01-01 전 등록분은 매입임대라도 적용**된다(종전 문언에는 건설한정이 없었다).
   *
   * 문언 이력(법제처 `target=eflaw` 실측 2026-08-31):
   *   ~2022: 「2020.12.31(**민간건설임대주택의 경우에는 2022.12.31**)까지」 — 등록 **시한 연장
   *          괄호**이지 범위 한정이 아니다.
   *   2023.1.1~: 「민간건설임대주택**으로서**…」 — 여기서 비로소 **범위 한정**이 된다.
   *   (2023-12-21 등 이후 버전은 타법개정으로 문언만 이어받았고 §97의3 적용례가 없다.)
   */
  if (longRegistrationDate !== undefined && input.isPrivateConstructionRental !== true) {
    if (longRegistrationDate.getTime() >= RENTAL_97_3_CONSTRUCTION_ONLY_FROM.getTime()) {
      reasons.push({
        code: "NOT_PRIVATE_CONSTRUCTION_RENTAL",
        message:
          "2023.1.1 이후 등록분은 「민간임대주택에 관한 특별법」 §2 2호의 **민간건설임대주택**에 " +
          "한합니다 (조특법 §97의3① — 법률 제19199호 부칙 §38에 따라 2023.1.1 전 등록분은 종전 규정).",
        legalBasis,
      });
    } else if (longRegistrationDate.getTime() > RENTAL_97_3_PURCHASE_REG_DEADLINE.getTime()) {
      /**
       * 2021.1.1~2022.12.31 등록 + 매입임대 — **범위 한정이 아니라 등록 시한** 초과다.
       * 종전 문언의 시한이 매입임대는 2020.12.31에서 끝난다(`RENTAL_97_3_PURCHASE_REG_DEADLINE`).
       */
      reasons.push({
        code: "PURCHASE_RENTAL_REG_DEADLINE",
        message:
          "민간건설임대주택이 아닌 임대주택(민간매입임대)의 등록 시한은 2020.12.31입니다 — " +
          "2021.1.1 이후 등록분은 적용되지 않습니다 (조특법 §97의3① 종전 규정 · 민간건설임대주택은 시한이 2022.12.31).",
        legalBasis,
      });
    }
  }

  // 3·4) 령 §97의3③2호(국민주택규모)·4호(기준시가 6억/3억) — §97의5와 공용 (CA-01)
  reasons.push(...checkRental973Clause24(input, ""));

  // 5) 임대료 증액 제한 (령 §97의3③1호)
  if (input.rentHistory && input.rentHistory.length >= 2) {
    // 임대개시일(령 §97의3④·§97의5③ 기산일) 이후 체결·갱신한 계약의 증액만 판정한다
    const rentStart = rentCheckStart;
    // 종점 — 양도 전 임대 종료·등록 말소일 뒤 계약은 세지 않는다(령 ② 「그 등록 기간 동안」 · `rentCheckEnd97`)
    const rentEnd = rentCheckEnd97(input);
    const capViolations = rentViolationsFromRentalStart(
      validateRentIncrease(input.rentHistory, input.jeonseConversionRate ?? DEFAULT_JEONSE_CONVERSION_RATE).violations,
      rentStart,
      rentEnd,
    );
    if (capViolations.length > 0) {
      reasons.push({
        code: "RENT_INCREASE_VIOLATED",
        message: `임대료(환산보증금) 증액 5% 제한 위반 계약 ${capViolations.length}건이 확인되었습니다 (조특령 §97의3③1호). 임대사업자 등록일·세무서 사업자등록일·실제 임대개시일 중 가장 늦은 날 이후, 임대 종료일(등록 말소일) 이전에 체결·갱신한 계약만 셉니다.`,
        legalBasis: "조특령 §97의3③1호",
      });
    }
    // 조특령 §97의3③1호 후단 — 계약·증액 후 1년 이내 재증액 금지 (§97의5와 공용 헬퍼)
    // 직전(기준) 계약이 2020.2.11 이후 + 증액 계약이 임대개시일 이후 — 대통령령 제30390호 부칙 §16
    const intervalViolations = rentViolationsFromRentalStart(
      rentIntervalViolationsFromRuleDate(
        validateRentIncreaseInterval(input.rentHistory, input.jeonseConversionRate ?? DEFAULT_JEONSE_CONVERSION_RATE)
          .violations,
      ),
      rentStart,
      rentEnd,
    );
    if (intervalViolations.length > 0) {
      reasons.push({
        code: "RENT_INCREASE_WITHIN_1_YEAR",
        message:
          `마지막 증액일(증액 전이면 첫 계약일)로부터 1년 이내에 임대료(환산보증금)를 올린 계약 ${intervalViolations.length}건 ` +
          `— 조특령 §97의3③1호 후단 「증액이 있은 후 1년 이내에는 하지 못하고」. 1년은 민법 기간 계산으로 다음 해 같은 날에 만료합니다. 임대사업자 등록일·세무서 사업자등록일·실제 임대개시일 중 가장 늦은 날 이후, 임대 종료일(등록 말소일) 이전에 체결·갱신한 계약만 세며, 직전 계약이 2020.2.11 이후인 경우부터 적용합니다(대통령령 제30390호 부칙 §16).`,
        legalBasis: "조특령 §97의3③1호",
      });
    }
  } else if (input.rentIncreaseViolated === true) {
    reasons.push({
      code: "RENT_INCREASE_VIOLATED",
      message: "임대료 증액 5% 제한 위반 이력이 신고되었습니다 (조특령 §97의3③1호).",
      legalBasis: "조특령 §97의3③1호",
    });
  }

  // 6) 임대기간 + 등록일별 공제율 (R-1: 2022.12.31 이전 등록분 8년 50% 경과규정)
  //    · 등록 ~2022.12.31: 8년↑ 50% / 10년↑ 70%
  //    · 등록 2023.1.1~  : 10년↑ 70%만 (8년 유형 폐지)
  let eligibleRentalYears = 0;
  /** [echo] 상속 합산 구간 — 결과 카드 표시용(V-14) */
  let rentalPeriod973: { decedent: { start: string; end: string }; heir: { start: string; end: string } } | undefined;
  /** [echo] 자동말소 8년 간주(구 령 ②2호) — 결과 카드 표시용 */
  let autoCancelDeemed973: { cancelledDate: string; actualYears: number } | undefined;
  let overrideRate = RENTAL_97_3_OVERRIDE_RATE; // 10년 70% 기본
  if (input.rentalStartDate) {
    /**
     * 조특령 §97의3④ — 「…사업자등록과 임대사업자등록을 하고 장기일반민간임대주택등으로
     * **등록하여 임대하는 날부터** 임대를 개시한 것으로 본다」 (D2-02)
     *
     * ⇒ 임대개시일이 등록일보다 앞설 수 없다. 종전에는 입력된 `rentalStartDate`를 그대로 써서
     *   등록 이전 기간까지 10년 요건에 산입했다(등록 1년차에 70% 통과).
     *
     * 같은 조 ②가 「장기일반민간임대주택등으로 **10년 이상 계속하여 등록**되어 있고,
     * 그 **등록 기간 동안** 통산하여 10년 이상 임대한 경우」로 정하므로 기산점 클램프가 곧
     * 등록기간 요건이 된다 — 등록 후 10년이 지나지 않았으면 임대기간도 10년이 될 수 없다.
     *
     * ⚠️ ②의 「**계속하여** 등록」(중도 말소·재등록 없음)까지는 검증하지 않는다 —
     *    등록 말소 구간 입력 필드가 없다(`vacancyPeriods`는 공실이지 말소가 아니다).
     *    없는 입력을 추정해 판정하지 않는다.
     */
    // 「소득세법」 §168 사업자등록도 같은 문장(④ 후단)의 요건 — 늦으면 그날부터 개시한다.
    const effectiveStart = deemedStart as Date; // rentalStartDate 확인됨 (변경신고 주택은 단기 산입 반영 — PR-C)

    /**
     * 종점 — 법 §97의3①1호 「10년 이상 계속하여 임대한 **후** 양도하는 경우」.
     * 양도 전에 임대를 끝냈으면 종점은 임대 종료일이다(§97의5와 같은 결함 — 종전에는 항상 양도일).
     * 미입력은 양도일로 대체하지 않는다. 공실은 령 §97의3② 「통산」이므로 종전처럼 3월 초과 구간을 뺀다.
     */
    let periodEnd: Date | undefined = input.transferDate;
    if (input.rentalContinuesToTransfer === false) {
      periodEnd = undefined;
      if (!input.rentalEndDate) {
        reasons.push({
          code: "MISSING_RENTAL_END_DATE",
          message: "양도 전에 임대를 종료했거나 등록이 말소된 경우 임대 종료일(등록 말소일 중 먼저 온 날)을 입력해야 합니다 (§97의3①1호 — 임대기간 판정의 종점 · 조특령 §97의3② 「그 등록 기간 동안」).",
          legalBasis,
        });
      } else if (
        input.rentalEndDate.getTime() > input.transferDate.getTime() ||
        input.rentalEndDate.getTime() < effectiveStart.getTime()
      ) {
        reasons.push({
          code: "INVALID_RENTAL_END_DATE",
          message: "임대 종료일은 임대개시일(등록일·사업자등록일이 늦으면 그날)과 양도일 사이여야 합니다 — 등록 말소일을 넣은 경우도 같습니다 (§97의3①1호).",
          legalBasis,
        });
      } else {
        periodEnd = input.rentalEndDate;
      }
    }

    if (periodEnd && mergeInh) {
      // 조특령 §97⑤3호 — 피상속인 분 + 상속인 분 일수 통산(V-14 Q-0 A · 간격은 세지 않는다)
      const merged = mergedRentalYears97(
        effectiveStart,
        periodEnd,
        mergeInh,
        input.vacancyPeriods ?? [],
        RENTAL_VACANCY_GRACE_MONTHS_97,
      );
      eligibleRentalYears = merged.years;
      rentalPeriod973 = {
        decedent: { start: toIsoDay(merged.decedentStart), end: toIsoDay(merged.decedentEnd) },
        heir: { start: toIsoDay(merged.heirStart), end: toIsoDay(periodEnd) },
      };
    } else {
      eligibleRentalYears = periodEnd
        ? calculateEffectiveRentalPeriod(effectiveStart, periodEnd, input.vacancyPeriods ?? [], RENTAL_VACANCY_GRACE_MONTHS_97)
        : 0;
    }
    const isPre2023Registration =
      longRegistrationDate !== undefined &&
      longRegistrationDate.getTime() < RENTAL_97_3_PRE_2023_REG_CUTOFF.getTime();

    if (!periodEnd) {
      // 종점을 정할 수 없다 — 위에서 사유를 붙였다(기간 미달로 이중 표시하지 않는다)
    } else if (
      autoCancelDeemed973Applies({
        autoCancelled: input.autoCancelled973,
        rentalContinuesToTransfer: input.rentalContinuesToTransfer,
        cancelledDate: periodEnd,
        longRegistrationDate,
      })
    ) {
      // 구 조특령 §97의3②2호 — 자동말소(민특법 §6⑤)된 종전 장기일반 아파트 매입임대는 8년 등록·임대 간주 → 본문 50%만
      // (기준-2024-법규재산-0079 · 서면-2020-법령해석재산-3286 「단서는 적용하지 않는」). 공실·단기 산입 비율과 무관하고,
      // 실제 통산이 10년이어도 70%가 아니다. 상속 합산(V-14)보다 우선한다(Q-7) — 합산 구간은 echo로만 남는다.
      autoCancelDeemed973 = { cancelledDate: toIsoDay(periodEnd), actualYears: eligibleRentalYears };
      eligibleRentalYears = AUTO_CANCEL_DEEMED_973_YEARS;
      overrideRate = AUTO_CANCEL_DEEMED_973_RATE;
    } else if (eligibleRentalYears >= RENTAL_97_3_MANDATORY_YEARS) {
      overrideRate = RENTAL_97_3_OVERRIDE_RATE; // 10년↑ → 70% (등록일 무관)
    } else if (isPre2023Registration && eligibleRentalYears >= RENTAL_97_3_MANDATORY_YEARS_8YEAR) {
      overrideRate = RENTAL_97_3_OVERRIDE_RATE_8YEAR; // 2022.12.31 이전 등록 + 8~10년 → 50%
    } else {
      const mergeNote = rentalPeriod973
        ? ` 피상속인 임대기간(${rentalPeriod973.decedent.start}~${rentalPeriod973.decedent.end})을 합산했습니다(조특령 §97⑤3호).`
        : "";
      reasons.push({
        code: "RENTAL_PERIOD_SHORT",
        message:
          (isPre2023Registration
            ? `임대기간 ${eligibleRentalYears}년 — 2022.12.31 이전 등록분은 8년 이상(50%) 또는 10년 이상(70%) 임대 요건 미달 (§97의3①1호).`
            : `임대기간 ${eligibleRentalYears}년 — 2023.1.1 이후 등록분은 10년 이상 계속 임대 요건 미달 (§97의3①1호). 8년 50% 경과규정은 2022.12.31 이전 등록분에 한합니다.`) +
          mergeNote,
        legalBasis,
      });
    }
  }

  // 7) 임대기간 분 양도차익 안분 (령 §97의3⑤ — 기준시가 비례)
  //    양도일 구간(#4): 2020.12.31 이전 양도는 법 ①이 「양도함으로써 발생하는 소득」이라 안분하지 않는다.
  const prorationEra = resolveRental973ProrationEra(input.transferDate);
  // 조특령 §97의3⑤ C 「실제 임대기간의 개시일」 = ④가 의제한 개시일(#2 — 가정 A-2). 임대기간 판정(:6)과 같은 축.
  // 상속 합산이면 합산된 임대기간의 개시일 = 피상속인 의제 개시일(V-14 Q-3 Y) — 취득일(상속개시일) 전이라 C = E로 계산된다.
  const effectiveRentalStartDate = decedentStart ?? deemedStart;
  let rentalGainRatio = 1;
  let rentalGainFraction: RentalGainFraction | undefined;
  // 토지·건물 분리 자산 — 보유 시작은 두 취득일 중 이른 날이다. 건물 취득일만 보면 「토지 매입 → 신축 즉시 임대」에서 비율이 1이 되어
  // 임대 전 토지 양도차익까지 임대기간 분이 된다.
  const acqTimes = [input.acquisitionDate, input.landAcquisitionDate].flatMap((d) => (d ? [d.getTime()] : []));
  const [firstAcq, lastAcq] = [Math.min(...acqTimes), Math.max(...acqTimes)];
  const partDatesDiffer = input.acquisitionDate !== undefined && firstAcq !== lastAcq;
  const startTime = effectiveRentalStartDate?.getTime();
  if (prorationEra !== "whole_gain" && partDatesDiffer && startTime !== undefined && startTime > firstAcq && startTime < lastAcq) {
    // 한쪽 파트를 취득하기 전에 임대를 개시했다 — C(개시일 기준시가)에 아직 취득하지 않은 파트가 들어 산식이 성립하지 않는다.
    reasons.push({
      code: "RENTAL_START_BETWEEN_PART_ACQUISITIONS",
      message:
        "임대개시일이 토지 취득일과 건물 취득일 사이라 임대기간 분 양도차익 안분(조특령 §97의3⑤)의 개시일 기준시가를 정할 수 없습니다 — " +
        "이 경우의 안분 방법을 정한 규정·해석례를 찾지 못해 특례를 적용하지 않은 금액으로 계산했습니다. 확인이 필요합니다.",
      legalBasis: "조특령 §97의3⑤",
    });
  } else if (prorationEra !== "whole_gain" && effectiveRentalStartDate && input.acquisitionDate) {
    const fraction = calcRentalGainFraction({
      rentalStartDate: effectiveRentalStartDate,
      acquisitionDate: new Date(firstAcq),
      // 조특령 §97의3⑤ — 분자의 감수 C = 실제 임대기간 **개시일**의 기준시가
      numeratorBase: "rental_start",
      rentalContinuesToTransfer: input.rentalContinuesToTransfer !== false,
      stdPriceAtRentalEnd: input.stdPriceAtRentalEnd,
      stdPriceAtAcquisition: input.stdPriceAtAcquisition,
      stdPriceAtRentalStart: input.stdPriceAtRentalStart ?? input.officialPriceAtStart,
      stdPriceAtTransfer: input.stdPriceAtTransfer,
    });
    if (fraction === null) {
      reasons.push({
        code: "MISSING_PRORATION_PRICES",
        message: decedentStart
          ? "양도 전에 임대를 종료해 임대기간 분 양도차익 안분(조특령 §97의3⑤)이 필요하지만 취득시·임대 종료시·양도시 기준시가가 모두 입력되지 않았습니다. " +
            "피상속인 임대기간을 합산하면 임대기간 개시일이 취득일(상속개시일) 전이라 개시일 기준시가 대신 취득시 기준시가를 씁니다. 자동 안분은 수행하지 않습니다."
          : "임대개시일(임대사업자 등록일·세무서 사업자등록일·실제 임대일 중 늦은 날)이 취득일보다 늦거나 양도 전에 임대를 종료해 " +
            "임대기간 분 양도차익 안분(조특령 §97의3⑤)이 필요하지만 취득시·임대개시시·양도시 기준시가가 모두 입력되지 않았습니다. 자동 안분은 수행하지 않습니다." +
            (partDatesDiffer ? " 토지·건물 취득일이 다르면 취득시 기준시가는 감면 카드에 각 취득일 기준시가의 합계로 입력합니다." : ""),
        legalBasis: "조특령 §97의3⑤",
      });
    } else {
      rentalGainRatio = fraction.num / fraction.den;
      rentalGainFraction = fraction;
    }
  }

  if (reasons.length > 0) {
    return {
      id: "rental_97_3",
      isEligible: false,
      ineligibleReasons: reasons,
      legalBasis,
      effectCategory: "long_term_holding_special",
    };
  }

  return {
    id: "rental_97_3",
    isEligible: true,
    legalBasis,
    effectCategory: "long_term_holding_special",
    overrideRate, // 동적: 10년↑ 0.7 / (등록 ~2022.12.31) 8~10년 0.5
    rentalGainRatio,
    rentalGainFraction,
    eligibleRentalYears,
    prorationEra,
    ...(partDatesDiffer && rentalGainRatio < 1 ? { splitProrationAssumed: true } : {}),
    ...(rentalPeriod973 ? { rentalPeriod973 } : {}),
    ...(autoCancelDeemed973 ? { autoCancelDeemed973 } : {}),
    ...(conversion?.deemedStartDate
      ? {
          shortTermConversionDetail: {
            era: conversion.era as Exclude<typeof conversion.era, "excluded">,
            deemedStartDate: toIsoDay(conversion.deemedStartDate),
            ...(conversion.obligationYears !== undefined ? { obligationYears: conversion.obligationYears } : {}),
            ...(conversion.creditedDays !== undefined ? { creditedDays: conversion.creditedDays } : {}),
          },
        }
      : {}),
  };
}
