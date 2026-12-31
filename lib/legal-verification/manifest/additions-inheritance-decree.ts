/**
 * 검증 매니페스트 추가분 — 상속세 및 증여세법 **시행령·시행규칙**
 *
 * 배경은 `additions-transfer-decree.ts` 상단과 같다 — `LAW_ALIAS` 키 집합이
 * 커버리지 화이트리스트를 겸하므로, 등재 전까지 이 조문들은 모수에서 빠져 있었다.
 *
 * ⚠️ 이쪽 갭이 가장 컸다(37개 조문). 축약 약칭 때문이다 —
 *    `상증령`·`상증칙`·`상증규`·`상증세법 시행규칙`처럼 **같은 법령을 가리키는 표기가
 *    넷**이었고, 어느 것도 화이트리스트에 없었다. 표기 통일 대신 `LAW_ALIAS`에
 *    별칭으로 모아 정규명 하나로 수렴시켰다(표시 문자열은 그대로 둔다).
 *
 * 재산평가(§49~§61·시행규칙 §15~§19의2)가 대부분이다 — 상속·증여세액을 직접
 * 좌우하는 산식·이자율이라 개정 추적의 실익이 크다(시행규칙 이자율은 2026.1.2. 개정).
 *
 * 키워드는 모두 법제처 조문 본문에 실재하는 법문 표현(강학상 용어 금지).
 */

import type { VerificationRule } from "../verifier-types";
import { INHERITANCE_DECREE_GIFT_DEEMED_ADDITIONS } from "./additions-inheritance-decree-gift-deemed";

export const INHERITANCE_DECREE_ADDITIONS: VerificationRule[] = [
  // ── §3① 상속세 납부의무 비율 — KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-08) ──
  {
    id: "INH_DECREE.TAXPAYER_SHARE_RATIO",
    citation: "상증령 §3",
    keywords: ["대통령령으로 정하는 비율", "상속세 과세표준 상당액", "나누어 계산한 비율"],
    keywordMode: "ALL",
  },
  // ── §3② 영리법인 주주 지분상당액 — KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-25). 계산식 상자는 줄이 나뉘어 짧은 구절만 쓴다 ──
  {
    id: "INH_DECREE.CORPORATE_SHARE_FORMULA",
    citation: "상증령 §3②",
    keywords: ["대통령령으로 정하는 바에 따라 계산한 지분상당액", "그 직계비속의 배우자의"],
    keywordMode: "ALL",
  },
  // ── §41의3 증권시장(유가증권·코스닥) — KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-05) ──
  {
    id: "INH_DECREE.LISTING_GAIN_MARKET",
    citation: "상증령 §31의3",
    keywords: ["대통령령으로 정하는 증권시장", "유가증권시장 및 코스닥시장을 말한다"],
    keywordMode: "ALL",
  },
  // ── §41의3 기업가치 실질증가 — 결손 시 순자산 증가분(령 §31의3⑤ 후단)·상장연도 순손익 추정(칙 §10의4③). KoreanLaw 본문 실독(2026-12-06) ──
  {
    id: "INH_DECREE.LISTING_GAIN_CORP_GROWTH_NET_ASSET",
    citation: "상증령 §31의3",
    keywords: ["1주당 순손익액으로 당해이익을 계산하는 것이 불합리한 경우", "1주당 순자산가액의 증가분으로 당해이익을 계산할 수 있다"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.LISTING_GAIN_LISTING_YEAR_NET_INCOME",
    citation: "상증칙 §10의4",
    keywords: ["상장일의 전일까지의 1주당 순손익액을 산정하기 어려운 경우", "직전 사업연도의 1주당 순손익액을 해당 사업연도의 월수로 나눈 금액"],
    keywordMode: "ALL",
  },
  // ── §41의5 합병 상대 「특수관계에 있는 주권상장법인」 — KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-05) ──
  {
    id: "INH_DECREE.MERGER_LISTING_GAIN_COUNTERPART",
    citation: "상증령 §31의5",
    keywords: ["특수관계에 있는 주권상장법인", "제28조제1항제2호 및 제3호의 규정에 의한 법인"],
    keywordMode: "ALL",
  },
  // ── 공익법인 운용소득 사용기준 — KoreanLaw MST 290845 실독(2026-12-04) ──
  {
    id: "INH_DECREE.PUBLIC_INTEREST_OPERATING_INCOME",
    citation: "상증령 §38",
    keywords: ["100분의 80에 상당하는 금액", "법 제78조제9항에 따른 가산세를 뺀 금액을 말한다", "직전 4과세기간 또는 사업연도와의 5년간의 평균금액"],
    keywordMode: "ALL",
  },
  // ── 공익법인 의무지출 사용실적 5년 평균(§38⑲) — KoreanLaw MST 290845 실독(2026-12-04) ──
  {
    id: "INH_DECREE.PUBLIC_INTEREST_MANDATORY_AVERAGE",
    citation: "상증령 §38",
    keywords: ["공익법인등이 해당 공익목적사업 개시 후 5년이 지난 경우", "직전 4개 과세기간 또는 사업연도의 5년간 평균금액을 기준으로 계산할 수 있다"],
    keywordMode: "ALL",
  },
  // ── 공익법인 불법행위·분실·도난 차감(§38⑨) — KoreanLaw MST 290845 실독(2026-12-04) ──
  {
    id: "INH_DECREE.PUBLIC_INTEREST_LOSS_EXCLUSION",
    citation: "상증령 §38",
    keywords: ["이사 또는 사용인의 불법행위로 인하여 출연받은 재산등이 감소된 경우", "출연받은 재산등을 분실하거나 도난당한 경우", "해당 금액을 출연받은 재산등의 가액에서 뺀 금액을 기준으로 한다"],
    keywordMode: "ALL",
  },
  // ── §15 상속추정 기준금액(§11④) — KoreanLaw 현행(2026.10.1. 시행) 본문 실독(2026-12-07). 2003.1.1. 전 「차감」 없는 종전 문언은 부칙으로 가른다(엔진 presumed-inheritance.ts) ──
  {
    id: "INH_DECREE.PRESUMPTION_UNVERIFIED_BASE",
    citation: "상증령 §11",
    keywords: [
      "적은 금액을 차감한 금액을 용도가 객관적으로 명백하지 아니한 것으로 추정한다",
      "상속개시일전 1년 또는 2년 이내에 실제 수입한 금액",
    ],
    keywordMode: "ALL",
  },
  // ── §15 상속추정 통장·위탁자계좌 순인출액(§11①2호) — KoreanLaw MST 290845 실독(2026-12-24) ──
  {
    id: "INH.PRESUMPTION_PASSBOOK_NET",
    citation: "상증령 §11",
    keywords: [
      "인출한 금전등의 합계액에서 당해 기간중 예입된 금전등의 합계액을 차감한 금전등으로 하되",
      "당해 통장 또는 위탁자계좌등에서 인출한 금전등이 아닌 것을 제외한다",
    ],
    keywordMode: "ALL",
  },
  // ── 재산취득자금 등의 증여추정 — KoreanLaw MST 290845 실독(2026-12-03) ──
  {
    id: "INH.GIFT_PRESUMED_ACQUISITION_FUND_DECREE",
    citation: "상증령 §34",
    keywords: ["100분의 20에 상당하는 금액과 2억원중 적은 금액", "재산취득일 전 또는 채무상환일 전 10년 이내", "국세청장이 정하는 금액"],
    keywordMode: "ALL",
  },
  // ── 가업상속 재산가액(법인가업 사업무관자산)·§18의2⑩ 양도소득세 상당액 — KoreanLaw MST 290845 실독(2026-11-26) ──
  {
    id: "INH_DECREE.FAMILY_BUSINESS_NON_BUSINESS_ASSETS",
    citation: "상증령 §15",
    keywords: [
      "\"가업상속 재산가액\"이란",
      "\"사업무관자산\"이라 한다",
    ],
    keywordMode: "ALL",
  },
  // 가업상속인이 받은 몫·200% 판정·대표이사 재직·선행 가업상속 — 화면·고지 문구가 인용(KoreanLaw 시행 2026.10.1. 본문 실독 2026-12-25)
  {
    id: "INH_DECREE.FAMILY_BUSINESS_HEIR_SHARE_AND_LIMIT",
    citation: "상증령 §15",
    keywords: [
      "이 경우 가업상속이 이루어진 후에 가업상속 당시 최대주주 또는 최대출자자",
      "상속개시일부터 소급하여 10년 중 5년 이상의 기간",
      "피상속인이 65세 이전에 사망하거나",
      "받거나 받을 상속재산의 가액을 말한다",
      "해당 가업상속인이 부담하는 채무로서 제10조제1항에 따라 증명되는 채무의 금액",
      "해당 가업상속인이 납부할 의무가 있는 상속세액에 100분의 200을 곱한 금액",
    ],
    keywordMode: "ALL",
  },
  {
    id: "GIFT_DECREE.FAMILY_BUSINESS_SPECIAL_STOCK_AT_DEATH",
    citation: "조특령 §27의6⑨",
    keywords: [
      "상속개시일 현재 다음 각 호의 요건을 모두 갖춘 경우",
      "수증자가 증여받은 주식등을 처분하거나 지분율이 낮아지지 아니한 경우로서 가업에 종사하거나 대표이사로 재직하고 있을 것",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.FAMILY_BUSINESS_CGT_EQUIVALENT",
    citation: "상증령 §15",
    keywords: [
      "「소득세법」 제97조의2제4항을 적용하여 계산한 양도소득세액에서 같은 법 제97조를 적용하여 계산한 양도소득세액을 뺀 금액",
    ],
    keywordMode: "ALL",
  },
  // ── 영농상속공제 피상속인 요건 §16②1호가·2호가 — 8년·수용등 1년(연혁 게이트의 현행 쪽). KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-27) ──
  {
    id: "INH_DECREE.FARMING_DECEDENT_YEARS",
    citation: "상증령 §16",
    keywords: [
      "상속개시일 8년 전부터 계속하여 직접 영농에 종사할 것",
      "상속개시일 8년 전부터 계속하여 해당 기업을 경영",
      "1년 이내의 기간으로 한정한다",
    ],
    keywordMode: "ALL",
  },
  // ── 영농상속공제 사후관리 이자상당액 — §16⑧(법 §18의3④ 후단)·§16⑩(법 §18의3⑥2호 후단). KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-08) ──
  {
    id: "INH_DECREE.FARMING_POSTMGMT_INTEREST",
    citation: "상증령 §16",
    keywords: [
      "법 제18조의3제4항 각 호 외의 부분 후단에서",
      "법 제18조의3제6항제2호 후단에서",
    ],
    keywordMode: "ALL",
  },
  // ══ 상속세 및 증여세법 시행령 ═══════════════════════════════════════
  // ── 비과세·공제·세액공제 ───────────────────────────────────────────
  {
    id: "INH_DECREE.INSURANCE_PROCEEDS_RATIO",
    citation: "상증령 §4",
    // 계산식 상자는 줄이 나뉘어 문장 부분만 쓴다
    keywords: ["다음 계산식에 따라 계산한 금액으로 한다", "피상속인이 부담한 보험료는 보험증권에 기재된 보험료의 금액에 의하여 계산"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.NON_TAXABLE_ESTATE",
    citation: "상증령 §8",
    // ③ 단서의 두 한도 — 시기 게이트(GRAVE_GROUP_LIMIT_FROM·RITUAL_LIMIT_FROM)의 현행 쪽
    // ①·④·⑤ — §12 1호 공공단체·5호 단체·6호 재산 (비과세 항목 설명)
    keywords: ["비과세되는 상속재산", "제사를 주재하는 상속인", "금양임야", "묘토인 농지", "2억원을 한도로 하고", "1천만원을 한도로 한다", "지방자치단체조합", "우리사주조합, 공동근로복지기금 및 근로복지진흥기금", "불우한 자를 돕기 위하여 유증한 재산"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.FUNERAL_EXPENSE",
    citation: "상증령 §9",
    keywords: ["장례에 직접 소요된 금액", "500만원 미만인 경우에는 500만원으로", "1천만원을 초과하는 경우에는 1천만원으로", "봉안시설 또는 자연장지"],
    keywordMode: "ALL",
  },
  // ── §22 금융재산 범위·§23 재해손실 — KoreanLaw 현행(영 2026.10.1.·칙 2026.3.20. 시행) 본문 실독(2026-12-25) ──
  {
    id: "INH_DECREE.FINANCIAL_ASSET_SCOPE",
    citation: "상증령 §19",
    keywords: ["금융회사등이 취급하는", "금전신탁재산에 한한다", "해당 주주등 1인과 그의 특수관계인 모두를 말한다", "입증된 금융회사등에 대한 채무"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.FINANCIAL_ASSET_SCOPE",
    citation: "상증칙 §8",
    keywords: ["직접 모집하거나 매출하는 방법으로 발행한 회사채", "금융회사등이 취급하지 아니하는 것"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.DISASTER_DEDUCTION",
    citation: "상증령 §20",
    keywords: ["재난으로 인하여 손실된 상속재산의 가액으로 한다", "재해손실공제신고서"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.APPRAISAL_FEE_DEDUCTION",
    citation: "상증령 §20의3",
    keywords: ["감정평가 수수료", "500만원", "상속세 납부목적용으로 한정"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.FOREIGN_TAX_CREDIT",
    citation: "상증령 §21",
    keywords: ["외국납부세액공제", "상속세산출세액", "외국납부세액공제신청서"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.GIFT_DEDUCTION_METHOD",
    citation: "상증령 §46",
    keywords: [
      "증여재산공제의 방법",
      "최초의 증여세과세가액에서부터 순차로 공제",
      "안분하여 공제",
      "약혼자의 사망",
    ],
    keywordMode: "ALL",
  },
  // ── §54 재해손실공제 준용 — KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-19) ──
  {
    id: "INH_DECREE.GIFT_DISASTER_DEDUCTION",
    citation: "상증령 §47",
    keywords: ["제20조의 규정은 증여세에 관하여 이를 준용한다", "증여세과세표준신고"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.GIFT_APPRAISAL_FEE_DEDUCTION",
    citation: "상증령 §46의2",
    keywords: ["증여재산의 감정평가 수수료", "제20조의3에 따른 수수료"],
    keywordMode: "ALL",
  },
  {
    // GIFT.SURCHARGE_MINOR_AGGREGATED_VALUE — §57 40% 판정 가액에 §47② 가산분 포함 (2016.2.5. 신설)
    id: "INH_DECREE.GIFT_GENERATION_SKIP_SURCHARGE_METHOD",
    citation: "상증령 §46의3",
    keywords: [
      "법 제47조제2항에 따라 증여세 과세가액에 가산하는 증여재산을 포함한다",
      "증여재산가액이 20억원을 초과하는 경우",
      "종전에 납부한 할증과세액",
    ],
    keywordMode: "ALL",
  },

  // ── 증여의제 이익 계산 — `additions-inheritance-decree-gift-deemed.ts`(800줄 분리, 순서 유지) ──
  ...INHERITANCE_DECREE_GIFT_DEEMED_ADDITIONS,

  // ── 재산평가 ───────────────────────────────────────────────────────
  {
    id: "INH_DECREE.VALUATION_PRINCIPLE",
    citation: "상증령 §49",
    keywords: [
      "평가기준일",
      "평가기준일 전 6개월부터 평가기준일 후 3개월까지",
      "매매ㆍ감정ㆍ수용ㆍ경매",
      "평가심의위원회",
    ],
    keywordMode: "ALL",
  },
  // ── §49①2호 괄호 주식 감정가액 제외 — KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-09, SV-A5 ⑫ 차단 근거) ──
  {
    id: "INH_DECREE.STOCK_APPRAISAL_NOT_MARKET",
    citation: "상증령 §49①2호",
    keywords: ["법 제63조제1항제1호 및 제65조제2항에 따른 재산을 제외한다", "감정가액의 평균액"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.REAL_ESTATE_VALUATION",
    citation: "상증령 §50",
    keywords: ["부동산의 평가", "개별공시지가가 없는", "비교표에 따라", "국세청장이 지정한 지역"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.LISTED_STOCK_VALUATION",
    citation: "상증령 §52의2",
    keywords: [
      "유가증권시장",
      "코스닥시장",
      "평가기준일 전후 2개월 이내",
      "관리종목으로 지정된",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.KOSDAQ_LISTING_APPLICANT",
    citation: "상증령 §53",
    keywords: [
      "코스닥시장에 상장신청을 한 법인의 주식등의 평가",
      "최대주주등",
      "중소기업",
      "중견기업",
    ],
    keywordMode: "ALL",
  },
  {
    // §63③ 할증 배제 1호 — 간편평가는 순손익액으로 자동 판정하지 않는 근거(MST 290845 실독 2026-11-29, U-26 후속)
    id: "INH_DECREE.PREMIUM_EXCLUSION_CONTINUOUS_LOSS",
    citation: "상증령 §53",
    keywords: [
      "평가기준일이 속하는 사업연도 전 3년 이내의 사업연도부터 계속하여 「법인세법」 제14조제2항에 따른 결손금이 있는 경우",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.UNLISTED_STOCK_VALUATION",
    citation: "상증령 §54",
    keywords: [
      "비상장주식등",
      "순손익가치",
      "순자산가치",
      "각각 3과 2의 비율",
      "100분의 80을 곱한 금액",
    ],
    keywordMode: "ALL",
  },
  {
    // U-10 — 2호 문구(사업개시 전·3년 미만)와 적격분할 기산 후단이 바뀌면 자동 판정(section-54-4-2-business-period.ts)을 다시 본다
    id: "INH_DECREE.UNLISTED_NET_ASSET_ONLY_BUSINESS_PERIOD",
    citation: "상증령 §54",
    keywords: [
      "사업개시 전의 법인, 사업개시 후 3년 미만의 법인 또는 휴업ㆍ폐업 중인 법인의 주식등",
      "분할 전 동일 사업부분의 사업개시일부터 기산한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.NET_ASSET_VALUE",
    citation: "상증령 §55",
    // U-10 — §55③2호 「제54조제4항제2호에 해당하는 경우」(영업권 배제 사실 요건)
    keywords: [
      "순자산가액",
      "장부가액",
      "영업권평가액",
      "제54조제4항제2호에 해당하는 경우",
      // U-10 F — §55③1호 「제54조제4항제1호 또는 제3호에 해당하는 경우」(화면 영업권 배제 라벨)
      "제54조제4항제1호 또는 제3호에 해당하는 경우",
      // §55① 전단 0원 하한(VALUATION.UNLISTED_NET_ASSET_ZERO_FLOOR)
      "순자산가액이 0원 이하인 경우에는 0원으로 한다",
      // PR-0b — §55① 후단 장부가액 하한·정당한 사유 단서(VALUATION.UNLISTED_NET_ASSET_BOOK_FLOOR)
      "법 제60조제3항 및 법 제66조의 규정에 의하여 평가한 가액이 장부가액",
      "장부가액보다 적은 정당한 사유가 있는 경우",
      // PR-0d — §55③2호 단서 가·나목(VALUATION.UNLISTED_GOODWILL_BUSINESS_PERIOD_PROVISO)
      "그 법인이 해당 사업용 무형자산을 소유하면서 사업용으로 계속 사용하는 경우",
      "개인사업자와 법인의 사업 영위기간의 합계가 3년 이상인 경우",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.THREE_YEAR_NET_PROFIT",
    citation: "상증령 §56",
    keywords: [
      "1주당 최근 3년간의 순손익액의 가중평균액",
      "1주당 추정이익",
      "신용평가전문기관",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.IPO_PREPARING_STOCK",
    citation: "상증령 §57",
    keywords: ["기업공개준비중인 주식등의 평가", "공모가격", "배당차액", "큰 가액으로 평가"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.BOND_OTHER_SECURITIES",
    citation: "상증령 §58",
    keywords: ["국채ㆍ공채 및 사채", "최종 시세가액", "집합투자증권", "입회금ㆍ보증금 등의 채무가액"],
    keywordMode: "ALL",
  },
  {
    id: "VALUATION.FOREIGN_CURRENCY",
    citation: "상증령 §58의4",
    keywords: ["외화자산 및 부채의 평가", "기준환율 또는 재정환율에 따라 환산한 가액"],
    keywordMode: "ALL",
  },
  {
    id: "VALUATION.STRUCTURE",
    citation: "상증령 §51④",
    keywords: ["시설물 및 구축물", "재취득가액등", "감가상각비상당액", "재취득가액등을 산정하기 어려운 경우"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.INTANGIBLE_PROPERTY",
    citation: "상증령 §59",
    keywords: [
      "영업권의 평가",
      "초과이익금액",
      "영업권지속연수",
      "특허권ㆍ실용신안권ㆍ상표권ㆍ디자인권 및 저작권",
      // PR-0d — §59② 단서 「아」(UNLISTED_GOODWILL_PURCHASED_INTANGIBLE) · 괄호 개인사업 기간(UNLISTED_GOODWILL_PERSONAL_PERIOD)
      "매입한 무체재산권으로서 그 성질상 영업권에 포함시켜 평가되는 무체재산권",
      "개인사업자로서 사업을 영위한 기간을 포함한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.CONDITIONAL_RIGHT",
    citation: "상증령 §60",
    keywords: [
      "조건부 권리",
      "존속기간이 확정되지 않은 권리",
      "소송 중인 권리",
      "가상자산",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.TRUST_BENEFIT_RIGHT",
    citation: "상증령 §61",
    keywords: [
      "신탁의 이익을 받을 권리",
      "원본을 받을 권리와 수익을 받을 권리",
      "기대여명",
    ],
    keywordMode: "ALL",
  },

  {
    /** 공동저당 채권액 안분 — 부담부증여 × 토지·건물 소유자 분리의 채무 확인 근거(`BURDENED_GIFT_TRANSFER.SANGJEUNGBEOP_DECREE_JOINT_MORTGAGE_63_1_2`) · KoreanLaw 현행 MST 290845 실측(2026-11-13). */
    id: "INH_DECREE.JOINT_MORTGAGE_VALUATION",
    citation: "상증령 §63",
    keywords: ["공동저당권이 설정된 재산의 가액은", "공동저당된 재산의 평가기준일 현재의 가액으로 안분하여 계산한 가액"],
    keywordMode: "ALL",
  },

  // ── 납부·물납·징수유예·경정청구 ────────────────────────────────────
  {
    id: "INH_DECREE.SELF_PAYMENT",
    citation: "상증령 §66",
    keywords: ["자진납부", "분납할 수 있는 세액", "2천만원", "100분의 50 이하의 금액"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.PAYMENT_IN_KIND_SCOPE",
    citation: "상증령 §73",
    keywords: [
      "물납을 신청할 수 있는 납부세액",
      "물납에 충당할 수 있는 부동산 및 유가증권",
      "비상장주식등",
      // U-48 — §73④ 비상장 물납 한도의 거주주택·비상장 가액(담보채무 차감)
      "해당 자산에 담보된 채무액을 차감한 가액",
      // N-08 — §73④는 ①(허용한도)·②(적합한 물건이 없을 때의 초과 허가)보다 먼저 걸린다
      "제1항 및 제2항에도 불구하고",
      // N-52 — 한도②에서 금융재산을 줄이는 금융회사 채무
      "금융회사등에 대한 채무의 금액을 차감한 금액을 말한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.PAYMENT_IN_KIND_ASSETS",
    citation: "상증령 §74",
    keywords: [
      "물납에 충당할 수 있는 부동산 및 유가증권",
      "국내에 소재하는 부동산",
      "국채 및 공채",
      "상속개시일 현재 상속인이 거주하는 주택",
      // N-51 — 비상장주식은 ②1~3호 재산으로 부족할 때만, 3호 부동산은 거주주택을 뺀다
      "제2항제1호부터 제3호까지의 상속재산으로 상속세 물납에 충당하더라도 부족하면",
      "제6호의 재산을 제외한다",
    ],
    keywordMode: "ALL",
  },
  {
    // §67① — §70①이 물납 신청에 준용(신고·수정신고·기한 후 신고와 함께, 결정통지를 받으면 납부고지서의 납부기한까지) · 2026-12-25 KoreanLaw 실독
    id: "INH_DECREE.INSTALLMENT_APPLICATION",
    citation: "상증령 §67",
    keywords: [
      "기한 후 신고를 하는 경우를 포함한다",
      "해당 납부고지서의 납부기한",
    ],
    keywordMode: "ALL",
  },
  {
    // §70⑧ 수납가액 재평가 신청 의무(2020.2.11. 신설) — 현행 본문 verbatim(KoreanLaw 2026-12-07 실독)
    id: "INH_DECREE.PAYMENT_IN_KIND_APPLICATION",
    citation: "상증령 §70",
    keywords: [
      "물납재산의 수납일을 지정하여야 한다",
      "물납 재산 수납가액 재평가를 신청해야 한다",
    ],
    keywordMode: "ALL",
  },
  {
    // §75①3호 유가증권 하락 시 수납가액 — 현행 본문 verbatim(KoreanLaw 2026-12-07 실독).
    // 2020.2.10. 이전(100분의 50·부실 경영)·2002.12.31. 이전(3호 없음)은 부칙으로 가른다(엔진 payment-in-kind-acceptance.ts).
    id: "INH_DECREE.PAYMENT_IN_KIND_ACCEPTANCE",
    citation: "상증령 §75",
    keywords: [
      "물납에 충당할 부동산 및 유가증권의 수납가액",
      "물납허가통지서 발송일 전일",
      "100분의 30 이상 하락한 경우",
      "해당 미달하는 세액을 물납신청한 유가증권의 전체평가액에 가산한다",
      // N-08 — §75② 사전증여재산의 수납가액
      "상속재산에 가산하는 증여재산의 수납가액은 상속개시일 현재 법 제4장에 따라 평가한 가액으로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.CULTURAL_HERITAGE_DEFERRAL",
    citation: "상증령 §76",
    keywords: [
      "징수를 유예하는 상속세액",
      "상속세산출세액",
      "보호구역의 토지",
      "박물관 또는 미술관",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.CORRECTION_CLAIM_GROUNDS",
    citation: "상증령 §81",
    keywords: [
      "결정 또는 경정청구서",
      "상속회복청구소송 또는 유류분반환청구소송",
      "할증평가",
    ],
    keywordMode: "ALL",
  },

  // ══ 상속세 및 증여세법 시행규칙 ═════════════════════════════════════
  {
    // §20의2 물납 수납가액 증자·감자 산식 — 현행 본문 verbatim(KoreanLaw 2026-12-11 실독). 산식은 박스 표라 표 밖 문구만.
    id: "INH_RULE.PAYMENT_IN_KIND_ACCEPTANCE_CAPITAL_CHANGE",
    citation: "상증칙 §20의2",
    keywords: [
      "무상으로 주식을 발행한 경우",
      "유상으로 주식을 감소시킨 경우",
      "공모증자하는 경우의 신주의 발행",
      "특별법에 의하여 증자하는 경우의 신주의 발행",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.INTEREST_LOSS_CALC",
    citation: "상증칙 §10의2",
    keywords: ["이자손실분", "만기상환금액", "사채발행이율", "현재가치로 할인"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.INCOME_TAX_EQUIVALENT",
    citation: "상증칙 §10의3",
    // 세율표가 박스 표라 "100분의 35"처럼 셀 경계에서 끊기는 표현은 쓸 수 없다
    // (표 안에서 "100분의 || 35"로 줄바꿈된다). 한 줄에 온전히 담기는 표현만 고른다.
    keywords: ["초과배당금액 × 100분의 14", "5천760만원 이하", "8천800만원 이하"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.VALUATION_PRINCIPLE",
    citation: "상증칙 §15",
    keywords: [
      "공신력 있는 감정기관",
      "기준환율 또는 재정환율",
      "공동주택가격",
      "공동주택가격 차이가 가장 작은 주택",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.RENTAL_CONVERSION_RATE",
    citation: "상증칙 §15의2",
    // 율이 바뀌면(현행 100분의 12) `valuation/rental-conversion-rate.ts`의 연혁 표를 함께 고친다.
    keywords: ["임대가액의 계산", "영 제50조제7항", "100분의 12"],
    keywordMode: "ALL",
  },
  {
    id: "VALUATION.RENTAL_CONVERSION_LAND_BUILDING_SPLIT",
    citation: "상증령 §50⑧1호",
    // 화면 경고(lib/calc/rental-split-cards.ts) — 토지·건물을 다른 카드로 넣었을 때 기준시가 안분을 안내한다.
    // 둘째 키워드는 1호에만 있다(「각각 토지와 건물의 평가가액으로 한다」는 2호 가·나목에도 있어 1호를 못 집는다).
    keywords: ["토지와 건물의 소유자가 동일한 경우", "토지 및 건물의 소유자가 임차인으로부터 받은 임대료 등의 환산가액"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.LISTED_STOCK_TRADING_RESTRICTION_EXCEPTION",
    citation: "상증칙 §16의3",
    // 령 §52의2③ 괄호 「재정경제부령으로 정하는 경우」 = ②항. 키워드는 KoreanLaw 본문(2026-12-10 조회) verbatim.
    keywords: ["공시의무 위반 및 사업보고서제출의무 위반", "적정하게 시가를 반영하여 정상적으로 매매거래가 이루어지는 경우"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.UNLISTED_STOCK_RATE",
    citation: "상증칙 §17",
    keywords: ["영 제54조제1항의 계산식", "연간 100분의 10"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.NET_ASSET_CALC",
    citation: "상증칙 §17의2",
    keywords: ["무형고정자산ㆍ준비금ㆍ충당금등", "지급받을 권리가 확정된 가액", "선급비용", "기타 지급의무가 확정된 금액", "충당금중 평가기준일 현재 비용으로 확정된 것"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.THREE_YEAR_NET_PROFIT_CALC",
    citation: "상증칙 §17의3",
    keywords: [
      "자산수증이익, 채무면제이익, 보험차익 및 재해손실",
      "50퍼센트를 초과하는 경우",
      "합병 또는 분할",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.DIVIDEND_DIFFERENCE",
    citation: "상증칙 §18",
    keywords: ["배당차액", "1주당 액면가액", "직전기 배당률", "배당기산일"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.FACE_VALUE_BOND",
    citation: "상증칙 §18의2",
    keywords: [
      "액면가액으로 직접 매입한 국채등의 평가",
      "적정할인율",
      "원본의 회수기간이 5년을 초과",
      "둘 이상의 자가",
      "평가한 금액의 평균액",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.CONVERTIBLE_BOND_RATE",
    citation: "상증칙 §18의3",
    keywords: ["전환사채등의 평가", "연간 100분의 8"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.INTANGIBLE_PROPERTY_CALC",
    citation: "상증칙 §19",
    keywords: [
      "100분의 10",
      "특허권ㆍ실용신안권ㆍ상표권ㆍ디자인권 및 저작권",
      "20년을 초과하는 때에는 20년",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.TRUST_ANNUITY_RATE",
    citation: "상증칙 §19의2",
    keywords: [
      "신탁의 이익 및 정기금을 받을 권리의 평가",
      "연간 1,000분의 30",
      "원본의 가액에 1,000분의 30을 곱하여",
    ],
    keywordMode: "ALL",
  },

  // ══ 🆕 복합 인용 파서가 드러낸 조문 ═════════════════════════════════
  // "상증법 §61③·상증령 §51·상증규 §16"처럼 한 문자열에 여러 조문이 들어 있어
  // 앞 조문만 파싱되던 것들. `parseCitations`로 전부 펴면서 모수에 들어왔다.
  {
    id: "INH_DECREE.GAIN_CALC_METHOD",
    citation: "상증령 §32의4",
    keywords: [
      "이익의 계산방법",
      "해당 이익별로 합산하여 각각의 금액기준을 계산",
      "저가 양수 및 고가 양도에 따른 이익",
      "금전무상대출에 따른 이익",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.SUPERFICIES_VALUATION",
    citation: "상증령 §51",
    keywords: [
      "지상권등의 평가",
      "지상권이 설정되어 있는 토지의 가액",
      "잔존연수",
      "특정시설물을 이용할 수 있는 권리",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.CONVERTIBLE_BOND_VALUATION",
    citation: "상증령 §58의2",
    keywords: [
      "전환사채등의 평가",
      "신주인수권증서",
      "적정할인율",
      "사채발행이율",
      "제58조제1항제2호나목 단서에 따라 평가한 가액",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.ANNUITY_VALUATION",
    citation: "상증령 §62",
    keywords: [
      "정기금을 받을 권리의 평가",
      "유기정기금",
      "무기정기금",
      "종신정기금",
      "1년분 정기금액의 20배",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.SUPERFICIES_RATE",
    citation: "상증칙 §16",
    keywords: ["지상권의 평가등", "연간 100분의 2", "조합원권리가액"],
    keywordMode: "ALL",
  },

  {
    // TAX_CREDIT.FILING_CREDIT_REPORTED_BASE — 과소신고 신고세액공제의 신고분 기준. KoreanLaw MCP 현행(시행 2026.10.1.) 실독 2026-12-25
    id: "TAX_CREDIT.FILING_CREDIT_REPORTED_BASE",
    citation: "상증령 §65의2",
    keywords: ["신고세액공제", "이내에 신고한 과세표준에 대한 각각의 산출세액을 말한다"],
    keywordMode: "ALL",
  },
  // ── 상증령 §68②·③ 연부연납 가업상속재산분 — KoreanLaw MCP 현행(시행 2026.10.1.) 실독 2026-12-25 ──
  {
    id: "TAX_CREDIT.INSTALLMENT_FAMILY_BUSINESS_SHARE",
    citation: "상증령 §68②",
    keywords: ["기업상속재산가액", "총 상속재산가액", "가업상속공제 금액"],
    keywordMode: "ALL",
  },
  {
    // credits/installment-family-business.ts 의 비율·연수 — 개정되면 판정이 틀어진다
    id: "TAX_CREDIT.INSTALLMENT_FAMILY_BUSINESS_REQUIREMENTS",
    citation: "상증령 §68③",
    keywords: [
      "100분의 40(거래소에 상장되어 있는 법인이면 100분의 20) 이상을 5년 이상 계속하여 보유할 것",
      "피상속인이 해당 기업을 5년 이상 계속하여 경영한 경우",
      "100분의 30 이상의 기간",
      "상속개시일부터 소급하여 5년 중 3년 이상의 기간",
      "상속세 신고기한부터 2년 이내에 대표이사등으로 취임할 것",
    ],
    keywordMode: "ALL",
  },

  // ══ 조세특례제한법 시행령 (증여세 감면) ═════════════════════════════
  {
    id: "GIFT_DECREE.FARMING_CHILD_EXEMPTION",
    citation: "조특령 §68",
    keywords: [
      "영농자녀등이 증여받는 농지 등에 대한 증여세의 감면",
      "자경농민등",
      "직선거리 30킬로미터 이내",
      "18세 이상인 직계비속",
    ],
    keywordMode: "ALL",
  },
  // ── 조특령 §27의5② 창업자금의 뜻 — KoreanLaw MCP 현행(시행 2026.12.3.) 실독 2026-12-26 ──
  {
    // inheritance-gift-tax-credit.ts TAX_CREDIT.STARTUP_FUND_USE — 특정법인 이익의 창업자금 특례 귀속 차단(gift-special-stream.ts)
    id: "TAX_CREDIT.STARTUP_FUND_USE",
    citation: "조특령 §27의5②",
    keywords: ["창업에 직접 사용되는 다음 각 호의 어느 하나에 해당하는 자금", "사업장의 임차보증금"],
    keywordMode: "ALL",
  },
  // ── 조특령 §27의6② 가업승계 특례 수증자 2인 이상 각자 세액 — KoreanLaw MCP 현행(시행 2026.12.3.) 실독 2026-12-10 ──
  {
    // inheritance-gift.ts TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE_TAX_METHOD — 증여세 ⑤ 안내(GiftSpecialTreatmentSection)
    id: "TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE_TAX_METHOD",
    citation: "조특령 §27의6②",
    keywords: [
      "2인 이상의 거주자가 같은 날에 주식등을 증여받은 경우",
      "다른 거주자가 해당 가업의 주식등을 증여받고",
      "그 다른 거주자를 해당 주식등의 수증자로 보아",
    ],
    keywordMode: "ALL",
  },
  // ── 가업승계 증여세 과세특례 가업자산상당액 — KoreanLaw MST 288915 실독(2026-11-28) ──
  {
    id: "GIFT_DECREE.FAMILY_BUSINESS_ASSET_EQUIVALENT",
    citation: "조특령 §27의6",
    keywords: [
      "\"대통령령으로 정하는 가업자산상당액\"이란",
      "제15조제5항제2호를 준용하여 계산한 금액",
      "\"상속개시일\"은 \"증여일\"로 본다",
    ],
    keywordMode: "ALL",
  },
];
