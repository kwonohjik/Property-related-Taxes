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

export const INHERITANCE_DECREE_ADDITIONS: VerificationRule[] = [
  // ── §3① 상속세 납부의무 비율 — KoreanLaw 시행 2026.10.1. 본문 실독(2026-12-08) ──
  {
    id: "INH_DECREE.TAXPAYER_SHARE_RATIO",
    citation: "상증령 §3",
    keywords: ["대통령령으로 정하는 비율", "상속세 과세표준 상당액", "나누어 계산한 비율"],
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
  {
    id: "INH_DECREE.FAMILY_BUSINESS_CGT_EQUIVALENT",
    citation: "상증령 §15",
    keywords: [
      "「소득세법」 제97조의2제4항을 적용하여 계산한 양도소득세액에서 같은 법 제97조를 적용하여 계산한 양도소득세액을 뺀 금액",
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
    id: "INH_DECREE.NON_TAXABLE_ESTATE",
    citation: "상증령 §8",
    keywords: ["비과세되는 상속재산", "제사를 주재하는 상속인", "금양임야", "묘토인 농지"],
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

  // ── 증여의제 이익 계산 ─────────────────────────────────────────────
  {
    id: "INH_DECREE.MERGER_GAIN",
    citation: "상증령 §28",
    keywords: [
      "합병에 따른 이익의 계산방법",
      "합병등기일",
      "대주주등",
      "액면가액이 3억원 이상",
      // §28① 단서 — 특수관계 법인 간 합병(과세요건) 판정의 상장법인 합병 제외
      "특수관계에 있는 법인 간의 합병으로 보지 아니한다",
      // §28⑤ — 「주권상장법인등」의 **정의 조항**. §29②1호 가목 단서(저가 Min)·3호 나목
      // 단서(고가 Max)가 적용되는 모집단을 이 문장이 정한다. 두 단서는 §29 규칙이 감시하지만
      // 그 단서가 가리키는 **모집단 정의**는 여기가 유일한 감시점이다.
      "주권상장법인으로서 그 주권이 같은 법에 따른 증권시장에서 거래되는 법인",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.CAPITAL_INCREASE_GAIN",
    citation: "상증령 §29",
    // ⚠️ 커버리지 비교 단위가 **조**라(`coverage.ts:8-10`) §29②·③·④·⑤는 별도 규칙을 만들 수
    //    없다 ⇒ 이 조의 키워드로 **항·호를 감시한다**. 종전 4개는 전부 ①항 본문·조문 제목에서
    //    와서, 세액을 정하는 §29②(30%·3억·상장 단서)가 개정·삭제돼도 전건 통과했다.
    //    아래 verbatim은 저장소 `fetchArticle` 현행 시행본으로 28건 일괄 실측했다(MISS 0).
    keywords: [
      "증자에 따른 이익의 계산방법",
      "권리락",
      "주식대금 납입일",
      "실권주",
      // ①3호 — 신주인수권증서 교부일이 증여일이 되는 갈래(capital-increase 증여시기 축)
      "신주인수권증서를 교부받은 경우에는 그 교부일",
      // ①2호 — 전환주식의 증여일(§39①3호 전환주식 축)
      "전환주식을 다른 종류의 주식으로 전환한 날",
      // ② 본문 단서 — 증자 전·후 모두 영 이하면 이익 없음
      "증자 전ㆍ후의 주식 1주당 가액이 모두 영 이하인 경우에는 이익이 없는 것으로 본다",
      // ②1호 가목 단서 — 주권상장법인등 저가 Min
      "주권상장법인등의 경우로서 증자후의 1주당 평가가액이 다음 산식에 의하여 계산한 1주당 가액보다 적은 경우",
      // ②3호 나목 단서 — 주권상장법인등 고가 Max
      "증자후의 1주당 평가가액이 다음 산식에 의하여 계산한 1주당 가액보다 큰 경우",
      // ②2호·4호 — 과세 게이트의 두 arm(엔진 상수 0.3 · 300_000_000)
      "100분의 30",
      "3억원 이상",
      // ②6호 나목 — 전환주식 발행 당시 이익 차감
      "전환주식 발행 당시",
      // ③ — 자시령 §11③ 간주모집이면 공모 제외가 취소되어 과세(이중부정 축)
      "제11조제3항",
      // ④ — §39①1호 다목 「대통령령으로 정하는 방법으로 인수ㆍ취득」
      "제3자에게 증권을 취득시킬 목적으로",
      // ⑤ — 소액주주 정의(§39② 1인 의제). **세액 축이다**(2026-09-26 1-F로 전제가 바뀌었다) —
      //   `capital-increase-allocation.ts`가 이 두 요건으로 증여자 병합 여부를 판정하고, 병합은
      //   §47②(동일인 합산) → §26·§56 누진구간에 닿는다. 종전 주석의 「세액 축은 아니나」는
      //   호출처 0건이던 시점의 기재라 더 이상 사실이 아니다.
      "100분의 1미만",
      "액면가액의 합계액이 3억원 미만",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.CAPITAL_DECREASE_GAIN",
    citation: "상증령 §29의2",
    // `capital-decrease.ts`의 3억(ABSOLUTE_THRESHOLD)·30%·액면 미달 한정이 전부 이 조에서 온다.
    // 종전에는 legal-codes에 인용 상수가 없어 **커버리지 모수에도 들어오지 않았다**(#43·#57).
    keywords: [
      "감자에 따른 이익의 계산방법",
      // ①1호 / ①2호 — 저가소각·고가소각 갈래
      "보다 낮은 대가로 소각한 경우",
      "주식등을 시가보다 높은 대가로 소각한 경우",
      // ①2호 — 1주당 평가액이 액면가액에 미달하는 경우로 한정(엔진 faceGate)
      "에 미달하는 경우로 한정한다",
      // ② — 기준금액 3억원, 단서로 30% 이상이면 기준금액 영(零)
      "3억원을 말한다",
      "감자한 주식등의 1주당 평가액의 100분의 30 이상인 경우에는 기준금액은 영(零)으로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.FREE_REALESTATE_GAIN",
    citation: "상증령 §27",
    // `free-realestate-use.ts`의 5년 무상사용 기간·1년 담보 갱신·기준금액(④ 1억·⑥ 1천만원)이 이 조에서 온다.
    //   엔진 주석이 「§27③」처럼 「영」 없이 적혀 스캐너에 잡히지 않다가, §43² 사용이익 축에서 「영 §27④」를
    //   인용하면서 드러났다(`gift-deemed-decree-coverage.test.ts` DC-1).
    keywords: [
      "부동산 무상사용에 따른 이익의 계산방법",
      "무상사용 기간은 5년으로 하고",
      "이란 1억원을 말한다",
      "이란 1천만원을 말한다",
      "1년이 되는 날의 다음 날에 새로 해당 부동산의 담보 이용을 개시한 것으로 본다",
      // ② 여러 명이 함께 무상사용(이 사람 몫) · ⑤ 적정 이자율 위임 · ⑦ 점포 섞인 주택 판정
      "해당 부동산사용자들이 각각 동일한 면적을 사용한 것으로 본다",
      "제31조의4제1항 본문에 따른 적정 이자율",
      "주택의 면적이 주택외의 면적을 초과하는 경우에 한하여",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.FREE_REALESTATE_RULE_10",
    citation: "상증칙 §10",
    // `free-realestate-use.ts` — 영 §27② 대표사용자(최근친·최연장자)와 연 2% 이익률(영 §27③).
    keywords: ["부동산소유자와 최근친인 사람", "최연장자", "연간 100분의 2"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.FREE_LOAN_APPROPRIATE_RATE",
    citation: "상증령 §31의4",
    // `free-realestate-use.ts` — §37② 무상담보 적정 이자율(영 §27⑤가 ① 본문을 끌어 쓴다 · 단서 법인 대출 율은 아님).
    keywords: ["당좌대출이자율을 고려하여", "법인으로부터 대출받은 경우에는"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.FREE_LOAN_RATE_RULE_10_5",
    citation: "상증칙 §10의5",
    // `gift-deemed-rates.ts` FREE_LOAN_RATE_HISTORY — 4.6% 구간 시작(2016.3.21., 제557호 부칙 §2)의 근거.
    keywords: ["「법인세법 시행규칙」 제43조제2항에 따른 이자율"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.RELATED_PARTY_KIN",
    citation: "상증령 §2의2",
    // `gift-deemed-input-types.ts` — 영 §27② 대표사용자 판정의 「제2조의2제1항제1호의 관계」(친족 등).
    keywords: ["특수관계인의 범위", "직계비속의 배우자의 2촌 이내의 혈족과 그 배우자"],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.CONTRIBUTION_GAIN",
    citation: "상증령 §29의3",
    // `contribution-in-kind.ts`의 30% 게이트·3억·일반공모 제외가 전부 이 조에서 온다.
    keywords: [
      "현물출자에 따른 이익의 계산방법",
      // ① 단서 — 현물출자 전·후 모두 영 이하면 이익 없음
      "현물출자 전ㆍ후의 주식 1주당 가액이 모두 영 이하인 경우에는 이익이 없는 것으로 본다",
      // ①1호·2호 괄호 — 자본시장법 §165의6①3호 일반공모 배정분 제외
      "제165조의6제1항제3호에 따른 방식으로 배정하는 경우는 제외한다",
      // ② — 고가(§39의3①2호) 한정 게이트
      "100분의 30 이상이거나 그 이익이 3억원 이상인 경우에 한정하여",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.CONVERTIBLE_BOND_GAIN",
    citation: "상증령 §30",
    keywords: [
      "전환사채등",
      "이자손실분",
      "최대주주",
      "양도가액에서 취득가액을 차감한 금액을 초과하지 못한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.PROPERTY_SERVICE_USE_GAIN",
    citation: "상증령 §32",
    // `property-service-use.ts`의 기준금액(무상 1천만원 · 저가·고가 시가 30%)이 ②에서 온다.
    //   엔진은 「§32②1호」로만 적어 스캐너에 잡히지 않다가, §43² 축 정리(router 주석)에서 「영 §32②2호」를
    //   인용하면서 드러났다(`gift-deemed-decree-coverage.test.ts` DC-1).
    keywords: [
      "재산사용 및 용역제공 등에 따른 이익의 계산방법",
      "제1항제1호의 경우: 1천만원",
      "시가의 100분의 30에 상당하는 가액",
      // ①1호 가목 — 무상담보 금전 차입(`property-service-use.ts`의 collateralLoan 분기)
      "타인의 재산을 무상으로 담보로 제공하고 금전 등을 차입한 경우",
      "차입금에 제31조의4제1항 본문에 따른 적정 이자율을 곱하여 계산한 금액",
      "실제로 지급하였거나 지급할 이자를 뺀 금액",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH_DECREE.EXCESS_DIVIDEND_GAIN",
    citation: "상증령 §31의2",
    keywords: ["초과배당금액", "최대주주등의 특수관계인", "과소배당금액", "소득세 상당액"],
    keywordMode: "ALL",
  },
  {
    // GIFT.RELATED_CORP_DECREE — 일감몰아주기(법 §45의3)의 계산 실체.
    //
    // 🔑 키워드는 **엔진 상수를 그대로 담은 문언**을 고른다. 조문 제목이나
    //    "정상거래비율" 같은 용어만 넣으면 비율이 바뀌어도 통과한다
    //    (같은 함정의 실례가 아래 §34의5 주석에 있다).
    //    ⑦ 정상거래비율 30/50/40 · ⑨ 한계보유비율 3/10 · ⑱1호 간접출자법인 30%는
    //    각각 `related-corp.ts`의 NORMAL_TRADE_RATIO·MARGINAL_OWNERSHIP_RATIO·
    //    `related-corp-helpers.ts`의 간접출자 판정에 1:1로 대응한다.
    //    ⑰ 1천억원은 W8에서 구현됐다(`related-corp.ts` LARGE_RELATED_SALES_THRESHOLD).
    //    ⑩3호(W9)·⑬(W10)·⑮(W11)도 구현 완료 — 각 키워드가 해당 산식에 1:1로 대응한다.
    id: "INH_DECREE.RELATED_CORP_GAIN",
    citation: "상증령 §34의3",
    keywords: [
      "특수관계법인과의 거래를 통한 이익의 증여 의제",
      "100분의 30(중소기업에 해당하는 경우에는 100분의 50, 중견기업에 해당하는 경우에는 100분의 40)",
      "100분의 3(수혜법인이 중소기업 또는 중견기업에 해당하는 경우에는 100분의 10",
      "그 특수관계법인에 대한 수혜법인의 주식보유비율을 곱한 금액",
      "간접보유비율이 1천분의 1 미만인 경우의 해당 출자관계는 제외한다",
      "발행주식총수등의 100분의 30 이상을 출자하고 있는 법인",
      "1천억원",
      // ⑮ 배당공제 단서 — `related-corp.ts` 단계9의 클램프가 이 문언 그대로다.
      "공제 후의 금액이 음수(陰數)인 경우에는 영으로 본다",
      // 화면 안내(`related-corp-form.tsx` 미반영 규정 카드·세후영업이익 hint)가 인용하는 문언.
      "사업부문별로 회계를 구분하여 기록하는 등 대통령령으로 정하는 요건을 갖춘 경우",
      "둘 이상의 거래를 거치는 방법으로 발생한 수혜법인의 매출액",
      "토지등 양도소득에 대한 법인세액은 제외한다",
      "제23조ㆍ제33조ㆍ제34조ㆍ제40조ㆍ제41조 및 같은 법 시행령 제44조의2ㆍ제74조에 따른 세무조정사항을 반영한 가액",
    ],
    keywordMode: "ALL",
  },
  {
    // GIFT.RELATED_CORP_RULING_RULE — 지배주주 2인 이상일 때의 판정 순서(영 §34의3① 후단 위임).
    id: "INH_RULE.RELATED_CORP_RULING",
    citation: "상증칙 §10의7",
    keywords: [
      "본인과 그 친족의 수혜법인에 대한 주식보유비율",
      "사업연도 종료일을 기준으로 가장 최근에 수혜법인의 대표이사였던 자",
    ],
    keywordMode: "ALL",
  },
  {
    // GIFT.SPECIFIC_CORP_DECREE — 특정법인과의 거래(법 §45의5)의 계산 실체.
    //
    // ④ 특정법인의 이익(법인세 안분) · ⑤ 1억원 문턱 · ⑦ 현저대가(30%·3억원) ·
    // ⑨ 한도 산정이 전부 이 조문이고, `specific-corp.ts`가 그대로 구현한다.
    // ②는 3의2호 자본거래의 준용 대상 열거다.
    id: "INH_DECREE.SPECIFIC_CORP_GAIN",
    citation: "상증령 §34의5",
    keywords: [
      "특정법인과의 거래를 통한 이익의 증여 의제",
      "증여의제이익이 1억원 이상인 경우로 한정",
      "차액이 시가의 100분의 30 이상이거나 그 차액이 3억원 이상",
      "토지등 양도소득에 대한 법인세액은 제외한다",
      "1을 초과하는 경우에는 1로 한다",
      "불균등 감자 등 대통령령으로 정하는 자본거래",
      "해당 지배주주등의 주식보유비율을 곱한 금액",
    ],
    keywordMode: "ALL",
  },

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
    id: "INH_DECREE.INTANGIBLE_PROPERTY",
    citation: "상증령 §59",
    keywords: [
      "영업권의 평가",
      "초과이익금액",
      "영업권지속연수",
      "특허권ㆍ실용신안권ㆍ상표권ㆍ디자인권 및 저작권",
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
    id: "INH_RULE.UNLISTED_STOCK_RATE",
    citation: "상증칙 §17",
    keywords: ["영 제54조제1항의 계산식", "연간 100분의 10"],
    keywordMode: "ALL",
  },
  {
    id: "INH_RULE.NET_ASSET_CALC",
    citation: "상증칙 §17의2",
    keywords: ["무형고정자산ㆍ준비금ㆍ충당금등", "지급받을 권리가 확정된 가액", "선급비용"],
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
    keywords: ["전환사채등의 평가", "신주인수권증서", "적정할인율", "사채발행이율"],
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
