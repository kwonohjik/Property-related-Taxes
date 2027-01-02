/**
 * 검증 매니페스트 추가분 — 국세기본법(가산세·부과제척) + 농어촌특별세법 (KoreanLaw 실측)
 *
 * 키워드는 모두 법제처 조문 본문에 실재하는 법문 표현(강학상 용어 금지).
 */

import type { VerificationRule } from "../verifier-types";

/** 2027.1.1. 시행 국세기본법 개정본(2026.12.22. 공포)의 법령일련번호 — 시행 전 공포본은 검색으로 닿지 않아 직접 지정한다 */
const NATIONAL_TAX_BASIC_ACT_22143 = "292967";

export const COMMON_ADDITIONS: VerificationRule[] = [
  {
    // common.ts PERIOD_CALCULATION_4 — 세법 기간 계산의 민법 준용(L-1 · civil-period.ts)
    id: "NTBL.PERIOD_CALCULATION",
    citation: "국세기본법 §4",
    keywords: ["기간의 계산", "「민법」에 따른다"],
    keywordMode: "ALL",
  },
  {
    // common.ts PERIOD_CALCULATION_LOCAL_23 — 지방세관계법 기간 계산의 민법 준용(L-13 · civil-period.ts)
    id: "LOCAL_TAX_BASIC.PERIOD_CALCULATION",
    citation: "지방세기본법 §23",
    keywords: ["기간의 계산", "「민법」을 따른다"],
    keywordMode: "ALL",
  },
  {
    // common.ts CIVIL_ADULT_AGE_4 — 성년 19세(§53 직계존속 미성년 공제·§57① 미성년 판정, civil-adult-age.ts)
    id: "CIVIL.ADULT_AGE",
    citation: "민법 §4",
    keywords: ["19세로 성년에 이르게 된다"],
    keywordMode: "ALL",
  },
  {
    // common.ts CIVIL_FIRST_DAY_157 — 0시 시작 기간의 첫날 산입(사후관리 5년에서 빼는 기간의 날수, postmgmt-excluded-period.ts)
    id: "CIVIL.FIRST_DAY_FROM_MIDNIGHT",
    citation: "민법 §157",
    keywords: ["기간의 초일은 산입하지 아니한다", "그 기간이 오전 영시로부터 시작하는 때에는 그러하지 아니하다"],
    keywordMode: "ALL",
  },
  {
    // common.ts DEADLINE_HOLIDAY_EXTENSION_161 — 「~이내」 기한 말일 토요일·공휴일 → 익일(L-1)
    id: "CIVIL.DEADLINE_HOLIDAY_EXTENSION",
    citation: "민법 §161",
    keywords: ["기간의 말일이 토요일 또는 공휴일에 해당한 때에는 기간은 그 익일로 만료한다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts INH.COHABIT_JEONSE_PRIORITY — 동거주택 임대보증금·전세금 안내
    id: "CIVIL.JEONSE_PRIORITY",
    citation: "민법 §303①",
    keywords: ["전세권자", "전세금의 우선변제를 받을 권리가 있다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts INH.CIVIL_NEAREST_KIN — 직계존속·4촌 이내 방계의 촌수(2026.3.17. 시행본 실독 2026-12-31)
    id: "CIVIL.NEAREST_KIN",
    citation: "민법 §1000②",
    keywords: ["상속의 순위", "최근친을 선순위로 하고 동친등의 상속인이 수인인 때에는 공동상속인이 된다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts INH.CIVIL_SPOUSE_RANK — 후순위 배분 차단 안내(2026.3.17. 시행본 실독 2026-12-25)
    id: "CIVIL.SPOUSE_RANK",
    citation: "민법 §1003①",
    keywords: ["배우자의 상속순위", "그 상속인과 동순위로 공동상속인이 되고 그 상속인이 없는 때에는 단독상속인이 된다"],
    keywordMode: "ALL",
  },
  {
    // 대습상속인 배우자 안내(SubstituteHeirPanel) — 2026.3.17. 개정 문언 「사망한 사람의 배우자」(2026-12-28 실독, N-32)
    id: "CIVIL.SPOUSE_SUBSTITUTION",
    citation: "민법 §1003②",
    keywords: ["상속개시전에 사망한 사람의 배우자"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts INH.CIVIL_LEGAL_SHARE — 합산 입력 공과금·채무 상속인별 배분(RO2612 확인 필요 1 · 2026-12-09 현행 본문 실독)
    id: "CIVIL.LEGAL_SHARE",
    citation: "민법 §1009",
    keywords: ["법정상속분", "동순위의 상속인이 수인인 때에는 그 상속분은 균분으로 한다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts INH.NATIONAL_TAX_SUCCESSION_SHARE — 국세 승계 비율(2026.10.2. 시행본 실독 2026-12-09)
    id: "NTBL.TAX_SUCCESSION_SHARE",
    citation: "국세기본법 §24",
    keywords: ["상속으로 인한 납세의무의 승계", "제1009조ㆍ제1010조ㆍ제1012조 및 제1013조에 따른 상속분"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts INH.NATIONAL_TAX_SUCCESSION_SHARE — §24③ 「대통령령으로 정하는 비율」(2026.7.1. 시행본 실독 2026-12-09)
    id: "NTBL_DECREE.TAX_SUCCESSION_SHARE",
    citation: "국세기본법 시행령 §11",
    keywords: ["상속재산의 가액", "상속으로 받은 재산 가액의 합계액으로 나누어 계산한 비율"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts INH.LOCAL_TAX_SUCCESSION_SHARE — 지방세 승계 비율(2026.10.2. 시행본 실독 2026-12-09)
    id: "LOCAL_TAX_BASIC.TAX_SUCCESSION_SHARE",
    citation: "지방세기본법 §42",
    keywords: ["상속으로 인한 납세의무의 승계", "제1009조ㆍ제1010조ㆍ제1012조 및 제1013조에 따른 상속분"],
    keywordMode: "ALL",
  },
  {
    // common.ts NATIONAL_TAX_DEADLINE_SPECIAL_5(신고·납부 기한 연장 — civil-period nationalTaxDeadlineEnd) · comprehensive.ts COMPREHENSIVE_EXCL.RECAPTURE_DEADLINE_CARRY_BASIS·RECAPTURE_HOLIDAY_TABLE_*_NOTICE 가 인용 — 납부 기한이 토요일·일요일·공휴일이면 그 다음날(종부세 추징 이자 기산일 · 2026-11-17 현행 본문 실독)
    // 연혁(2009.2.6.·2018.4.1. 시행본)은 「공휴일, 토요일」 문언이라 12월 기한에는 같은 결과다.
    id: "NTBL.DEADLINE_SPECIAL",
    citation: "국세기본법 §5",
    keywords: ["토요일 및 일요일", "그 다음날을 기한으로 한다"],
    keywordMode: "ALL",
  },
  // ── 삭제된 소득세법 시행령 §154①4호 경과조치 (OH-38 · legal-codes/transfer-house.ts RENTAL_REGISTRATION_4HO) ──
  // 키워드는 KoreanLaw MCP 현행 본문 verbatim(소득세법 2026-07-01 시행본 · 민간임대주택법 MST 276995, 2026-09-28 조회).
  {
    id: "INCOME_TAX.BUSINESS_REGISTRATION",
    citation: "소득세법 §168",
    keywords: ["사업자등록 및 고유번호의 부여", "새로 사업을 시작하는 사업자는"],
    keywordMode: "ALL",
  },
  {
    id: "PRIVATE_RENTAL.REGISTRATION",
    citation: "민간임대주택에 관한 특별법 §5",
    keywords: ["임대사업자의 등록", "주택을 임대하려는 자는"],
    keywordMode: "ALL",
  },
  {
    id: "PRIVATE_RENTAL.CANCELLATION",
    citation: "민간임대주택에 관한 특별법 §6",
    keywords: [
      "임대사업자 등록의 말소",
      "임대사업자가 임대의무기간 내 등록 말소를 신청",
      "임대의무기간이 종료한 날 등록이 말소된다",
      "임대의무기간이 지난 후 등록 말소를 신청하는 경우",
    ],
    keywordMode: "ALL",
  },
  {
    // 4년·8년은 2020.8.18. 개정 전 §2 4~6호 본문(시행 2019.10.24., MST 208479 실독)이다. 현행은 장기·공공지원 10년,
    // 단기 6년(6의2호)이라 숫자를 키워드로 두면 영구 실패한다 — 용어가 남아 있는지만 지킨다(없어지면 인용을 다시 본다).
    id: "PRIVATE_RENTAL.MANDATORY_PERIOD_TERMS",
    citation: "민간임대주택에 관한 특별법 §2",
    keywords: ["공공지원민간임대주택", "장기일반민간임대주택", "단기민간임대주택", "임대할 목적으로 취득하여 임대하는 민간임대주택"],
    keywordMode: "ALL",
  },
  {
    id: "PRIVATE_RENTAL.MANDATORY_PERIOD",
    citation: "민간임대주택에 관한 특별법 §43",
    keywords: ["임대의무기간 및 양도 등", "그 기간이 지나지 아니하면 이를 양도할 수 없다"],
    keywordMode: "ALL",
  },
  {
    id: "NTBL.ASSESSMENT_PERIOD",
    citation: "국세기본법 §26의2",
    keywords: ["부과제척기간", "5년", "10년", "역외거래"],
    keywordMode: "ALL",
  },
  {
    id: "NTBL.NO_FILING_PENALTY",
    citation: "국세기본법 §47의2",
    // ⑤ — 예정신고에서 가산세가 부과되는 부분은 확정신고에서 다시 매기지 않는다(주식 이력 합산 진입)
    keywords: ["무신고가산세", "무신고납부세액", "100분의 40", "100분의 20", "예정신고 및 중간신고와 관련하여 이 조 또는 제47조의3에 따라 가산세가 부과되는 부분에 대해서는"],
    keywordMode: "ALL",
  },
  {
    id: "NTBL.UNDER_FILING_PENALTY",
    citation: "국세기본법 §47의3",
    // NH-39 — 「농어촌특별세법」에 따른 신고 제외 괄호가 빠지면 농특세 추가분에 과소신고가산세를 붙이지 않는 근거가 사라진다.
    // §47의3④ — 적용제외는 사유에 해당하는 「부분」에만(상속·증여 적용제외 금액 칸)
    keywords: ["과소신고", "초과신고", "과소신고납부세액등", "100분의 10", "「농어촌특별세법」에 따른 신고는 제외한다", "이와 관련하여 과소신고하거나 초과신고한 부분에 대해서는"],
    keywordMode: "ALL",
  },
  {
    id: "NTBL.LATE_PAYMENT_PENALTY",
    citation: "국세기본법 §47의4",
    // NH-38 — 괄호가 빼는 국세는 인지세뿐이다(농어촌특별세 미납분에도 붙는 근거).
    keywords: ["납부지연가산세", "과소납부", "초과환급", "100분의 3", "「인지세법」 제8조제1항에 따른 인지세는 제외한다"],
    keywordMode: "ALL",
  },
  {
    // common.ts PENALTY.DELAYED_PAYMENT_RURAL_SURTAX — 「국세」의 정의에 농어촌특별세 포함(NH-38)
    id: "NTBL.DEFINITION_NATIONAL_TAX",
    citation: "국세기본법 §2",
    keywords: ["국가가 부과하는 조세 중 다음 각 목의 것을 말한다", "농어촌특별세"],
    keywordMode: "ALL",
  },
  {
    // common.ts RURAL_SURTAX_FILING_7_1 — 본세와 함께 신고·납부(NH-39)
    id: "SURTAX.FILING_AND_PAYMENT",
    citation: "농어촌특별세법 §7",
    keywords: ["해당 본세를 신고ㆍ납부(중간예납은 제외한다)하는 때에 그에 대한 농어촌특별세도 함께 신고ㆍ납부하여야 하며"],
    keywordMode: "ALL",
  },
  {
    // transfer.ts RURAL_SURTAX_993 등 — 농어촌특별세 납세의무자
    id: "SURTAX.TAX_LIABILITY",
    citation: "농어촌특별세법 §3",
    keywords: ["농어촌특별세를 납부할 의무를 진다", "취득세 또는 레저세의 납세의무자", "종합부동산세의 납세의무자"],
    keywordMode: "ALL",
  },
  {
    id: "SURTAX.NON_TAXABLE",
    citation: "농어촌특별세법 §4",
    keywords: [
      "농어촌특별세를 부과하지 아니한다",
      "농어업인",
      "취득세",
      "감면",
      // 10호의4 — 지방세법 §15①1호~3호 취득세 비과세(acquisition-tax.ts 농특세 분기)
      "「지방세법」 제15조제1항제1호부터 제3호까지의 규정에 따른 취득세",
      // 9호·10호 — 감면분 농특세 비과세(acquisition-reduction-surtax.ts)
      "대통령령으로 정하는 서민주택에 대한 취득세",
      "제6조제1항의 적용대상이 되는 농지 및 임야에 대한 취득세",
    ],
    keywordMode: "ALL",
  },
  {
    /**
     * ⑤ 키워드 추가(2026-09-12) — 간주취득(「지방세법」 §15②)의 농특세 과세표준 근거.
     * §5①6호는 §11·§12의 표준세율을 전제하는데 §15② 취득에는 그 표준세율이 없다.
     * 그 공백을 §5⑤이 메우므로, 이 항이 개정되면 간주취득 농특세가 통째로 달라진다.
     */
    id: "SURTAX.BASE_AND_RATE",
    citation: "농어촌특별세법 §5",
    keywords: [
      "과세표준에 대한 세율",
      "조합법인",
      "100분의 14",
      "이자소득",
      "제15조제2항에 해당하는 경우에는 같은 항에 따라 계산한 취득세액",
      // 6호 셋째 줄(「…「지방세특례제한법」 및 「조세특례제한법」에 따라 산출한 취득세액」) — 생애최초 감면 뒤 6호 재산정 근거
      // (acquisition-reduction-surtax.ts) · 표 칸 줄바꿈 때문에 한 줄 안의 조각만 verbatim으로 맞는다
      "「조세특례제한법」에 따라 산출한 취득세액",
    ],
    keywordMode: "ALL",
  },
  {
    /**
     * 결과탭이 인용한다 — 조특법 §98(양도소득세 세율 20% 단일)은 이 조가 정의한 「감면」
     * (1호 비과세·세액면제·세액감면·세액공제·소득공제 / 2호 **열거된** 특례세율)에 해당하지
     * 않아 §5①1호의 과세표준(감면세액)이 성립하지 않는다
     * (`IncomeDeductionDetailCard.tsx` — 결과탭 코드리뷰 #032).
     */
    id: "SURTAX.DEFINITIONS",
    citation: "농어촌특별세법 §2",
    keywords: [
      "감면",
      "비과세ㆍ세액면제ㆍ세액감면ㆍ세액공제 또는 소득공제",
      "특례세율의 적용",
      "본세",
    ],
    keywordMode: "ALL",
  },
  // ── 🆕 2026-08-03 커버리지 갭 해소 (E2E `legal-coverage-button` 실패가 드러낸 미등록분) ──
  // 신규 조문을 legal-codes에 인용하면 여기에도 등록해야 커버리지 100%가 유지된다.
  {
    // common.ts AMENDMENT_45 — 수정신고
    id: "NTBL.AMENDMENT",
    citation: "국세기본법 §45",
    keywords: [
      "과세표준수정신고서를 제출할 수 있다",
      "신고하여야 할 과세표준 및 세액에 미치지 못할 때",
      "결손금액이나 환급세액을 초과할 때",
    ],
    keywordMode: "ALL",
  },
  {
    // common.ts CORRECTION_CLAIM_45_2 — 경정 등의 청구
    id: "NTBL.CORRECTION_CLAIM",
    citation: "국세기본법 §45의2",
    keywords: [
      "법정신고기한이 지난 후 5년 이내에 관할 세무서장에게 청구할 수 있다",
      "신고하여야 할 과세표준 및 세액을 초과할 때",
      "그 사유가 발생한 것을 안 날부터 3개월 이내",
    ],
    keywordMode: "ALL",
  },
  {
    // common.ts LATE_FILING_45_3 — 기한 후 신고 (🔴 G-07 B1)
    id: "NTBL.LATE_FILING",
    citation: "국세기본법 §45의3",
    keywords: [
      "법정신고기한까지 과세표준신고서를 제출하지 아니한 자",
      "기한후과세표준신고서를 제출할 수 있다",
      "결정하여 통지하기 전까지",
    ],
    keywordMode: "ALL",
  },
  {
    /**
     * common.ts AMENDMENT_48_2(②1호 수정신고 감면율)·AMENDMENT_48_1_2(①2호 정당한 사유)
     * + 🔴 G-07 B1 LATE_FILING_REDUCTION_48_2_2(②2호 기한후신고 감면 50/30/20%)
     * + 🔴 G-05 LATE_FILING_REDUCTION_48_2_3_RA(②3호**라목** 예정신고 무신고 → 확정신고기한
     *   이내 기한후신고 **일률 50%**).
     *
     * ⚠️ **세 감면 표가 같은 조문에 있으나 계단이 다르다** — ②1호는 90~10%(수정신고,
     *    §47의3 대상), ②2호는 50/30/20%(기한후신고, §47의2 대상), ②3호라목은 **일률 50%**
     *    (「제2호에도 불구하고」 — 2호를 배제한다). 혼용 금지.
     */
    id: "NTBL.PENALTY_REDUCTION",
    citation: "국세기본법 §48",
    keywords: [
      // 수정신고 감면의 배제 괄호(§48②1호)
      "경정할 것을 미리 알고 과세표준수정신고서를 제출한 경우는 제외한다",
      "납세자가 의무를 이행하지 아니한 데에 정당한 사유가 있는 경우",
      "1개월 이내에 수정신고한 경우: 해당 가산세액의 100분의 90에 상당하는 금액",
      "1년 6개월 초과 2년 이내에 수정신고한 경우: 해당 가산세액의 100분의 10에 상당하는 금액",
      "1개월 이내에 기한 후 신고를 한 경우: 해당 가산세액의 100분의 50에 상당하는 금액",
      // 🔴 G-05 — ②3호라목. 이 문장이 사라지면 「라목 우선」 모델이 근거를 잃는다.
      "제2호에도 불구하고 세법에 따른 예정신고기한 및 중간신고기한까지 예정신고 및 중간신고를 하지 아니하였으나 확정신고기한까지 제45조의3에 따른 기한 후 신고를 한 경우",
    ],
    keywordMode: "ALL",
  },
  {
    /**
     * common.ts LATE_FILING_REDUCTION_48_2_2_TABLE_2027 — §48②2호가목 1주일 이내 75% (2027.1.1. 이후 기한 후 신고분, 2026.12.22. 개정 부칙 §6).
     */
    id: "NTBL.LATE_FILING_REDUCTION_2027",
    citation: "국세기본법 §48",
    keywords: [
      "1주일 이내에 기한 후 신고를 한 경우: 해당 가산세액의 100분의 75에 상당하는 금액",
      "1주일 초과 1개월 이내에 기한 후 신고를 한 경우: 해당 가산세액의 100분의 50에 상당하는 금액",
    ],
    keywordMode: "ALL",
  },
  {
    // late-payment-period.ts — 법정납부기한이 2027.1.1. 이후면 납부일까지(2026.12.22. 개정 부칙 §5①).
    id: "NTBL.LATE_PAYMENT_PERIOD_2027",
    citation: "국세기본법 §47의4",
    keywords: [
      "법정납부기한의 다음 날부터 납부고지일의 전날(납부고지일 전에 납부한 경우에는 그 납부일)까지의 기간",
    ],
    keywordMode: "ALL",
  },
  {
    // common.ts REFUND_GAIN_52 — 국세환급가산금
    id: "NTBL.REFUND_INTEREST",
    citation: "국세기본법 §52",
    keywords: [
      "국세환급가산금 기산일부터 충당하는 날 또는 지급결정을 하는 날까지의 기간",
      "국세환급금에 가산하여야 한다",
    ],
    keywordMode: "ALL",
  },
  {
    // common.ts FINAL_RETURN_SETTLEMENT — 확정신고납부 시 예정신고 산출세액 공제
    id: "TRANSFER.FINAL_RETURN_SETTLEMENT",
    citation: "소득세법 §111",
    keywords: [
      "양도소득 산출세액에서 감면세액과 세액공제액을 공제한 금액",
      "예정신고 산출세액",
      "이를 공제하여 납부한다",
    ],
    keywordMode: "ALL",
  },

  // ── 🆕 2026-08-05 시행령 커버리지 개방분 ────────────────────────────
  {
    // common.ts DAILY_RATE — 납부지연가산세 이자율 (일 0.022% = 1일 10만분의 22)
    id: "NTBL_DECREE.LATE_PAYMENT_RATE",
    citation: "국세기본법 시행령 §27의4",
    keywords: ["납부지연가산세", "1일 10만분의 22의 율", "등기우편에 관한 요금"],
    keywordMode: "ALL",
  },
  {
    // common.ts FRAUDULENT_DEF — 부정행위 위임 체인 1단: 시행령이 조세범 처벌법 §3⑥으로 지정
    id: "NTBL_DECREE.FRAUD_TYPES",
    citation: "국세기본법 시행령 §12의2",
    keywords: [
      "부정행위의 유형",
      "대통령령으로 정하는 사기나 그 밖의 부정한 행위",
      "조세범 처벌법",
    ],
    keywordMode: "ALL",
  },
  {
    // common.ts AMENDMENT_NOTIFIED_DECREE_29 — 「미리 알고」의 뜻
    id: "NTBL_DECREE.AMENDMENT_NOTIFIED",
    citation: "국세기본법 시행령 §29",
    keywords: [
      "경정 또는 결정할 것을 미리 알고 신고를 한 경우는 다음 각 호의 어느 하나에 해당하는 경우로 한다",
      "세무공무원이 조사에 착수한 것을 알고",
      "과세자료 해명 통지를 받고",
    ],
    keywordMode: "ALL",
  },
  {
    // common.ts REFUND_GAIN_RATE_ANNUAL(0.031) — 국세환급가산금 이율 연 1천분의 31
    id: "NTBL_RULE.REFUND_GAIN_RATE",
    citation: "국세기본법 시행규칙 §19의3",
    keywords: ["국세환급가산금의 이율", "연 1천분의 31"],
    keywordMode: "ALL",
  },
  {
    // common.ts FRAUDULENT_DEF — 부정행위 위임 체인 2단: 부정행위 유형 7호 열거
    id: "PUNISH.FRAUD_DEFINITION",
    citation: "조세범 처벌법 §3",
    keywords: [
      "사기나 그 밖의 부정한 행위",
      "이중장부의 작성 등 장부의 거짓 기장",
      "거짓 증빙 또는 거짓 문서의 작성 및 수취",
      "재산의 은닉",
    ],
    keywordMode: "ALL",
  },
  {
    // stock.ts STX_DECREE_5_* — 증권거래세 탄력세율 (시장별)
    id: "STX_DECREE.FLEXIBLE_RATE",
    citation: "증권거래세법 시행령 §5",
    // 🔴 「1만분의 15」는 **2025년까지의 코스닥·K-OTC 세율**이고 현행 본문에 없다
    //    (영 제36001호, 2025.12.31. 공포·2026.1.1. 시행 → 코스피 5 / 코넥스 10 / 코스닥·K-OTC 20).
    //    엔진 매트릭스(`data/securities-transaction-tax-rates.ts`)는 이미 개정을 반영하고 있었는데,
    //    검증이 **공포본**을 보느라 낡은 키워드가 계속 통과하고 있었다 — 세율 3종을 전부 건다.
    keywords: [
      "탄력세율",
      "주권: 1만분의 5",
      "주권: 1만분의 10",
      "주권의 경우: 1만분의 20",
    ],
    keywordMode: "ALL",
  },

  // ── 🆕 2026-08-05 본법 약칭 개방분 ──────────────────────────────────
  // 세법이 아니거나 약칭이 `LAW_ALIAS`에 없어 모수 밖이던 조문들.
  {
    // stock.ts STX_TAXABLE / STX_RATE — 증권거래세 과세대상·세율 본칙
    id: "STX.TAXABLE_OBJECT",
    citation: "증권거래세법 §2",
    keywords: ["주권 또는 지분", "외국증권시장", "증권거래세를 부과하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "STX.TAX_RATE",
    citation: "증권거래세법 §8",
    // ⚠️ 법제처 본문의 한자는 **CJK 호환 한자**일 수 있다 — 이 조문의 "영(零)"은
    //    U+F9B2이고 일반 零(U+96F6)과 눈으로 구별되지 않아 includes가 조용히 실패한다.
    //    ⇒ 괄호 한자를 낀 표현은 키워드로 쓰지 말 것.
    keywords: [
      "증권거래세의 세율은 1만분의 35",
      "1만분의 43",
      "자본시장 육성을 위하여 긴급히 필요하다고 인정될 때",
    ],
    keywordMode: "ALL",
  },
  {
    // 지방세 제2차 납세의무 — 과점주주 판정
    id: "LOCAL_BASIC.SECONDARY_LIABILITY",
    citation: "지방세기본법 §46",
    keywords: ["출자자의 제2차 납세의무", "무한책임사원", "과점주주", "100분의 50을 초과"],
    keywordMode: "ALL",
  },
  // ── 양도소득분 개인지방소득세 가산세 (US-29 · common.ts LOCAL_PENALTY) ──────────────
  // 키워드는 KoreanLaw 원문 verbatim(지방세기본법 MST 290139 · 시행령 MST 290497, 2026-11-10 실독).
  {
    id: "LOCAL_BASIC.DEADLINE_SPECIAL",
    citation: "지방세기본법 §24",
    keywords: ["토요일 및 일요일", "공휴일에 관한 법률", "그 다음 날을 기한으로 한다"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_BASIC.NON_FILING_PENALTY",
    citation: "지방세기본법 §53",
    keywords: ["무신고납부세액", "100분의 20에 상당하는 금액을 가산세로 부과한다", "100분의 40에 상당하는 금액"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_BASIC.UNDER_FILING_PENALTY",
    citation: "지방세기본법 §54",
    keywords: ["과소신고납부세액등", "100분의 10에 상당하는 금액을 가산세로 부과한다", "부정과소신고납부세액등"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_BASIC.DELAYED_PAYMENT_PENALTY",
    citation: "지방세기본법 §55",
    keywords: [
      "납부지연가산세",
      "100분의 75에 해당하는 금액을 한도로 하고",
      "법정납부기한의 다음 날부터 자진납부일 또는 납세고지일까지의 일수",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_BASIC.PENALTY_REDUCTION",
    citation: "지방세기본법 §57",
    keywords: [
      "가산세의 감면 등",
      "법정신고기한이 지난 후 1개월 이내에 수정신고한 경우",
      "법정신고기한이 지난 후 1개월 이내에 기한 후 신고를 한 경우",
      "예정신고기한 이후 확정신고기한까지 과세표준 신고 및 수정신고를 한 경우",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_BASIC.ROUNDING",
    citation: "지방세기본법 §59",
    keywords: ["끝수 계산", "「국고금 관리법」 제47조를 준용한다"],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_BASIC_DECREE.DAILY_RATE",
    citation: "지방세기본법 시행령 §34",
    keywords: ["납부지연가산세의 이자율", "1일 10만분의 22"],
    keywordMode: "ALL",
  },
  {
    // 지방소득세 등 원 미만 절사의 근거
    id: "TREASURY.ROUNDING",
    citation: "국고금 관리법 §47",
    keywords: ["국고금의 끝수 계산", "10원 미만의 끝수", "1원 미만의 끝수"],
    keywordMode: "ALL",
  },
  {
    // 조합원입주권 취득시기 — 관리처분계획인가일
    id: "URBAN_RENEWAL.MANAGEMENT_PLAN_APPROVAL",
    citation: "도시 및 주거환경정비법 §74",
    keywords: [
      "관리처분계획의 인가",
      "분양신청기간이 종료된 때",
      "사업시행계획인가 고시가 있은 날을 기준으로 한 가격",
      "정비사업비의 추산액",
    ],
    keywordMode: "ALL",
  },
  {
    // 청산금의 정의 — 분양받은 자의 종전 가격과 분양 가격의 차액 (수령액이 평가액에 이르지 못하는 근거)
    id: "URBAN_RENEWAL.SETTLEMENT_DEFINITION",
    citation: "도시 및 주거환경정비법 §89",
    keywords: ["분양받은 자가 종전에 소유하고 있던", "그 차액에 상당하는 금액", "분양받은 자에게 지급"],
    keywordMode: "ALL",
  },
  {
    // 청산금 수령분 양도시기 — 이전고시 다음 날 소유권 취득 (사전-2022-법규재산-1282)
    id: "URBAN_RENEWAL.OWNERSHIP_TRANSFER_NOTICE",
    citation: "도시 및 주거환경정비법 §86",
    keywords: ["이전고시 등", "고시가 있은 날의 다음 날"],
    keywordMode: "ALL",
  },
  {
    // 소규모주택정비사업 — 사업시행계획인가 (조합원입주권 판정의 대응 조문)
    id: "SMALL_SCALE_RENEWAL.PLAN_APPROVAL",
    citation: "빈집 및 소규모주택 정비에 관한 특례법 §29",
    keywords: [
      "사업시행계획인가",
      "소규모주택정비사업",
      "60일 이내에 인가 여부를 결정",
      "취약주택정비사업",
    ],
    keywordMode: "ALL",
  },
  {
    // 소령 §167조의3⑪3호 단서 — 협의·수용재결·매도청구소송 양도는 3호 기한 내 양도로 본다
    id: "URBAN_RENEWAL.NON_APPLICANT_MEASURES",
    citation: "도시 및 주거환경정비법 §73",
    keywords: [
      "분양신청을 하지 아니한 자",
      "손실보상에 관한 협의",
      "수용재결을 신청하거나 매도청구소송을 제기하여야 한다",
    ],
    keywordMode: "ALL",
  },
  {
    // 소령 §167조의3⑪3호 단서 — 소규모주택정비사업의 대응 조문
    id: "SMALL_SCALE_RENEWAL.NON_APPLICANT_MEASURES",
    citation: "빈집 및 소규모주택 정비에 관한 특례법 §36",
    keywords: [
      "분양신청을 하지 아니한 자",
      "손실보상에 관한 협의",
      "수용재결을 신청하거나 제35조에 따른 매도청구소송을 제기하여야 한다",
    ],
    keywordMode: "ALL",
  },
  {
    // 상증법 §39 증자 이익 — 실권주 배정 방식의 근거 조문
    id: "CAPITAL_MARKET.NEW_SHARE_ALLOCATION",
    citation: "자본시장법 §165의6",
    keywords: [
      "주식의 발행 및 배정 등에 관한 특례",
      "실권주",
      "신주인수의 청약을 할 기회를 부여하는 방식",
    ],
    keywordMode: "ALL",
  },

  // ── 🆕 2026-08-05 복합 인용 파서가 드러낸 조문 ──────────────────────
  // "A법 §1 · B법 §2" 한 문자열에서 앞 조문만 파싱되던 탓에 모수 밖이던 것들.
  {
    // stock.ts SECTION_118_5_TAX_RATE "소득세법 §118의5 (§55①준용)" — 국외전출세 세율의 준용처
    id: "TRANSFER.GLOBAL_INCOME_RATE",
    citation: "소득세법 §55",
    // 세율표가 박스 표라 셀 경계에서 끊기지 않는 표현만 고른다
    keywords: ["종합소득산출세액", "과세표준의 6퍼센트", "1,400만원 이하"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts — 상증법 §39①·§40①1호나목 괄호가 인용하는 "인수인" 정의
    id: "CAPITAL_MARKET.DEFINITIONS",
    citation: "자본시장법 §9",
    keywords: ["그 밖의 용어의 정의", "전문투자자", "투자권유", "사외이사"],
    keywordMode: "ALL",
  },
  {
    id: "COMPREHENSIVE.ASSESSMENT_AND_COLLECTION",
    citation: "종합부동산세법 §16",
    keywords: ["12월 1일부터 12월 15일", "납부기간", "신고납부방식", "납부고지서"],
    keywordMode: "ALL",
  },
  {
    // burdened-gift-mixed-use.ts VAT_DECREE_APPORTION_64_1 — 겸용 부담부증여 시가의 주택·상가 안분 (KoreanLaw 실측, 부가가치세법 시행령 MST 283641, 시행 2026-02-27)
    id: "VAT_DECREE.LAND_BUILDING_APPORTION",
    citation: "부가가치세법 시행령 §64",
    keywords: ["건물 등의 공급가액 계산", "기준시가에 따라 계산한 가액에 비례하여 안분", "감정평가가액", "그 가액에 비례하여 안분 계산한 금액"],
    keywordMode: "ALL",
  },
  {
    // transfer.ts NBL REVENUE_DEEMED_RENT — 비사업용 토지 수입금액 판정의 간주임대료 산식
    id: "VAT_DECREE.DEEMED_RENT",
    citation: "부가가치세법 시행령 §65",
    keywords: ["부동산 임대용역의 공급가액 계산", "전세금이나 임대보증금", "정기예금 이자율"],
    keywordMode: "ALL",
  },
  {
    id: "VAT_RULE.DEPOSIT_INTEREST_RATE",
    citation: "부가가치세법 시행규칙 §47",
    keywords: ["정기예금 이자율", "1,000분의 31"],
    keywordMode: "ALL",
  },
  {
    // 상증령 §54③ 다른 비상장주식 평가 시 준용하는 재고자산 평가방법
    id: "CORP_DECREE.INVENTORY_VALUATION",
    citation: "법인령 §74",
    keywords: ["재고자산의 평가", "원가법", "저가법", "선입선출법", "후입선출법"],
    keywordMode: "ALL",
  },
  {
    // 농특세법 §4 7호 단서가 위임하는 비과세 감면 열거
    id: "SURTAX_DECREE.NON_TAXABLE",
    citation: "농어촌특별세법 시행령 §4",
    keywords: [
      "「조세특례제한법」 제66조부터 제70조까지",
      "「지방세특례제한법」",
      // ⑦1호(법 §4 12호 위임) 열거 — §98의3·§98의5는 있고 §98의6·§98의7은 없다(US-82/83 · 엔진 `ruralSurtaxExempt`)
      "제95조의2, 제98조의3, 제98조의5, 제99조의9",
      // ⑤ 법 §4 9호·11호 서민주택 = 국민주택 규모 (ACQUISITION.RURAL_RURAL_REGION_EXEMPT)
      "「주택법」 제2조제6호에 따른 국민주택 규모",
      // ⑤ 서민주택 정의 — 다가구 가구당 전용면적 · 부수토지 배율 (ACQUISITION.RURAL_RURAL_REGION_EXEMPT · 2026-12-23 실독)
      "가구당 전용면적을 기준으로 한다",
      "주택바닥면적",
      "용도지역별 적용배율",
      // ⑦5호 민간임대사업자 취득세 감면분 비과세 (ACQUISITION_RENTAL.RURAL_EXEMPT_RENTAL) — §31의3은 영 제35360호(2025.2.28.)
      // 추가 · 부칙 제2조③으로 법률 제20632호 시행(2025.1.1.) 이후 감면분부터 적용. 현행 본문 KoreanLaw 실독 2026-12-17
      "제31조제1항ㆍ제2항, 제31조의3제1항ㆍ제2항",
      // ⑦5호 토지수용 대체취득 감면분 비과세 (ACQUISITION_REPLACEMENT.RURAL_EXEMPT_REPLACEMENT) · ④ 환매권 매수분 (RURAL_EXEMPT_REPURCHASE) — 현행 본문 실독 2026-12-17
      "제72조제1항, 제73조제1항, 제73조의2",
      "제73조제3항, 제74조제4항ㆍ제5항",
    ],
    keywordMode: "ALL",
  },
  {
    // 「주택법 시행규칙」 §2 — 주거전용면적 산정 (ACQUISITION.HOUSING_ACT_RULE_2) · KoreanLaw 현행 본문 실독 2026-12-23
    id: "HOUSING_ACT_RULE.EXCLUSIVE_AREA",
    citation: "주택법 시행규칙 §2",
    keywords: [
      "지하실(거실로 사용되는 면적은 제외한다)",
      "본 건축물과 분리된 창고ㆍ차고 및 화장실의 면적을 제외한 면적",
      "2세대 이상이 공동으로 사용하는 부분의 면적도 제외한다",
    ],
    keywordMode: "ALL",
  },
  {
    // 차감형 감면(소득공제 방식)의 농특세 근거 — `TRANSFER.RURAL_SURTAX_DEDUCTION`. 원문 MST 285905 실독 2026-11-09.
    id: "SURTAX.DEDUCTION_METHOD",
    citation: "농어촌특별세법 §5",
    keywords: [
      "비과세 및 소득공제를 받는 경우에는 대통령령으로 정하는 계산방법에 의하여 계산한 금액을 감면을 받는 세액으로 보아 제1항제1호를 적용한다",
      "감면세액(제2호의 경우는 제외한다)",
    ],
    keywordMode: "ALL",
  },
  {
    // 위 ③의 위임 계산방법 — 법 §5③ 인용이 가리키는 시행령 항. 원문 MST 280835 실독 2026-11-09.
    id: "SURTAX_DECREE.DEDUCTION_COMPUTATION",
    citation: "농어촌특별세법 시행령 §5",
    keywords: ["비과세소득 및 소득공제액을 과세표준에 산입하여 계산한 세액", "비과세소득ㆍ소득공제액을 과세표준에서 제외하고 계산한 세액"],
    keywordMode: "ALL",
  },
  {
    // 상증령 §29③·§30④가 인용하는 모집·매출 50인 산정
    id: "CAPITAL_MARKET_DECREE.PUBLIC_OFFERING",
    citation: "자본시장법 시행령 §11",
    keywords: ["증권의 모집", "50인을 산출하는 경우", "전문투자자", "연고자"],
    keywordMode: "ALL",
  },
];
