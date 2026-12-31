/**
 * 검증 매니페스트 추가분 — 상속세 및 증여세법 (KoreanLaw 실측 키워드)
 *
 * 키워드는 모두 법제처 조문 본문에 실재하는 법문 표현(강학상 용어 금지).
 */

import type { VerificationRule } from "../verifier-types";

export const INHERITANCE_ADDITIONS: VerificationRule[] = [
  {
    id: "INH.COHABIT_REASON_CONSCRIPTION",
    citation: "상증령 §20의2②1호",
    keywords: ["징집"],
    keywordMode: "ALL",
  },
  {
    id: "INH.COHABIT_REASON_RULE",
    citation: "상증칙 §9의2",
    keywords: ["초등학교 및 중학교는 제외한다", "직장의 변경이나 전근 등 근무상의 형편", "1년 이상의 치료나 요양이 필요한 질병의 치료 또는 요양"],
    keywordMode: "ALL",
  },
  {
    id: "INH.INHERITANCE_TAX_SUBJECT",
    citation: "상증법 §3",
    keywords: ["피상속인이 거주자인 경우", "모든 상속재산", "비거주자인 경우", "국내에 있는 모든 상속재산"],
    keywordMode: "ALL",
  },
  {
    id: "INH.INHERITANCE_TAX_LIABILITY",
    citation: "상증법 §3의2",
    // 「영리법인은 제외한다」(①) = 화면·신고서가 영리법인 면제 근거로 드는 문언
    keywords: ["상속인", "수유자", "각자가 받았거나 받을 재산", "연대하여 납부할 의무", "영리법인은 제외한다"],
    keywordMode: "ALL",
  },
  // 납부의무자 범위가 상속개시일로 갈린다(inheritance-corporate-shareholder-era.ts) — 범위가 다시 바뀌면 여기서 잡는다
  {
    id: "INH.TAXPAYER_CORPORATE_SHAREHOLDER",
    citation: "상증법 §3의2②",
    keywords: [
      "그 영리법인의 주주 또는 출자자",
      "상속인, 상속인의 배우자, 상속인의 직계비속 또는 그 직계비속의 배우자가 있는 경우",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_TAX_SUBJECT",
    citation: "상증법 §4",
    keywords: ["무상으로 이전받은 재산 또는 이익", "증여세를 부과", "신고기한까지 증여자에게 반환"],
    keywordMode: "ALL",
  },
  {
    id: "INH.NONTAX_WARTIME",
    citation: "상증법 §11",
    keywords: ["전쟁 또는 대통령령으로 정하는 공무의 수행 중 사망", "상속세를 부과하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.NONTAX_ESTATE",
    citation: "상증법 §12",
    keywords: ["국가, 지방자치단체", "유증", "「정당법」에 따른 정당", "사내근로복지기금", "이재구호금품, 치료비", "국가, 지방자치단체 또는 공공단체에 증여한 재산", "상속세를 부과하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.TAXABLE_VALUE",
    citation: "상증법 §13",
    keywords: ["상속개시일 전 10년 이내에 피상속인이 상속인에게 증여한 재산가액", "상속개시일 전 5년 이내에 피상속인이 상속인이 아닌 자에게 증여한 재산가액", "상속세 과세가액"],
    keywordMode: "ALL",
  },
  {
    /** §13① 후단 초과액 없는 것으로 봄 · KoreanLaw 현행(2026.1.2. 시행본)·2013.1.1. 시행본(MST 131368) 실독(2026-12-09) · RO2612 별건. */
    id: "INH.TAXABLE_VALUE_DEBT_EXCESS",
    citation: "상증법 §13① 후단",
    keywords: ["제14조에 따른 금액이 상속재산의 가액을 초과하는 경우", "그 초과액은 없는 것으로 본다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.DEBT_DEDUCTION",
    citation: "상증법 §14",
    // ②2호 담보 범위(임차권) — 비거주자 2004.1.1. 전 게이트(inheritance-collateral-debt.ts)의 현행 쪽
    keywords: ["공과금", "장례비용", "채무", "상속재산의 가액에서 뺀다", "임차권(사실상 임대차계약이 체결된 경우를 포함한다)"],
    keywordMode: "ALL",
  },
  {
    id: "INH.NONRESIDENT_BUSINESS_DEBT",
    citation: "상증법 §14②3호",
    keywords: ["피상속인의 사망 당시 국내에 사업장이 있는 경우", "장부에 의하여 확인되는 사업상의 공과금 및 채무"],
    keywordMode: "ALL",
  },
  {
    id: "INH.PRESUMED_ESTATE",
    citation: "상증법 §15",
    keywords: ["상속개시일 전 1년 이내에 재산 종류별로 계산하여 2억원 이상", "상속개시일 전 2년 이내에 재산 종류별로 계산하여 5억원 이상", "상속받은 것으로 추정"],
    keywordMode: "ALL",
  },
  {
    id: "INH.PUBLIC_CORP_EXCLUSION",
    citation: "상증법 §16",
    // ②2호 비율·다목 — 시기 구분(public-interest-stock-limit.ts)의 현행 쪽
    keywords: ["공익법인등", "출연한 재산의 가액", "상속세 과세가액에 산입하지 아니한다", "발행주식총수", "출연받은 주식등의 의결권을 행사하지 아니할 것", "제48조제11항 각 호의 요건을 충족하지 못하는 공익법인등"],
    keywordMode: "ALL",
  },
  {
    id: "INH.OTHER_PERSONAL_DEDUCTION",
    citation: "상증법 §20",
    keywords: ["자녀", "5천만원", "미성년자", "1천만원에 19세가 될 때까지의 연수", "65세 이상", "장애인"],
    keywordMode: "ALL",
  },
  {
    id: "INH.DISASTER_LOSS_DEDUCTION",
    citation: "상증법 §23",
    keywords: ["재난으로 인하여 상속재산이 멸실되거나 훼손된 경우", "손실가액을 상속세 과세가액에서 공제"],
    keywordMode: "ALL",
  },
  {
    id: "INH.DEDUCTION_CEILING",
    citation: "상증법 §24",
    keywords: ["공제할 금액", "상속세 과세가액에서", "선순위인 상속인이 아닌 자에게 유증", "상속세 과세가액이 5억원을 초과하는 경우에만 적용"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_TAX_CREDIT",
    citation: "상증법 §28",
    keywords: ["상속재산에 가산한 증여재산에 대한 증여세액", "상속세산출세액에서 공제", "상속세 과세가액이 5억원 이하인 경우에는 그러하지 아니하다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.FOREIGN_TAX_CREDIT_INH",
    citation: "상증법 §29",
    keywords: ["외국에 있는 상속재산", "외국의 법령에 따라 상속세를 부과받은 경우", "상속세산출세액에서 공제"],
    keywordMode: "ALL",
  },
  {
    id: "INH.SHORT_TERM_REINHERITANCE_CREDIT",
    citation: "상증법 §30",
    keywords: ["상속개시 후 10년 이내에 상속인이나 수유자의 사망으로 다시 상속이 개시", "전의 상속세 상당액을 상속세산출세액에서 공제", "1년 이내", "100분의100"],
    keywordMode: "ALL",
  },
  {
    id: "INH.LOW_PRICE_TRANSFER_GIFT",
    citation: "상증법 §35",
    keywords: ["특수관계인 간에", "시가보다 낮은 가액으로 양수", "시가보다 높은 가액으로 양도", "차액이 대통령령으로 정하는 기준금액 이상"],
    keywordMode: "ALL",
  },
  {
    id: "INH.SPOUSE_TRANSFER_GIFT_PRESUMPTION",
    citation: "상증법 §44",
    keywords: ["배우자 또는 직계존비속", "증여받은 것으로 추정", "양수일부터 3년 이내에"],
    keywordMode: "ALL",
  },
  {
    id: "INH.NONTAX_GIFT",
    citation: "상증법 §46",
    keywords: ["국가나 지방자치단체로부터 증여받은 재산", "사회통념상 인정되는 이재구호금품, 치료비, 피부양자의 생활비, 교육비", "증여세를 부과하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_TAXABLE_VALUE",
    citation: "상증법 §47",
    keywords: ["해당 증여일 전 10년 이내에 동일인", "받은 증여재산가액을 합친 금액이 1천만원 이상", "증여세 과세가액에 가산", "배우자 간 또는 직계존비속 간의 부담부증여"],
    keywordMode: "ALL",
  },
  {
    /** 결과 PDF 「합산배제 증여재산 세액」 행의 §47① 인용(`GIFT.AGGREGATION_EXCLUDED_PROPERTY`) · KoreanLaw 현행(2026.1.2. 시행본) 실독(2026-12-08) · RO2612 A2. */
    id: "GIFT.AGGREGATION_EXCLUDED_PROPERTY",
    citation: "상증법 §47①",
    keywords: ["증여일 현재 이 법에 따른 증여재산가액을 합친 금액", "합산배제증여재산", "가액은 제외한다"],
    keywordMode: "ALL",
  },
  {
    /** 앞 증여를 가산하지 않는 근거(`GIFT.AGGREGATION_EXCLUDED_PROVISO`) · KoreanLaw 현행(2026.1.2. 시행본) 실독 2026-12-25 */
    id: "GIFT.AGGREGATION_EXCLUDED_PROVISO",
    citation: "상증법 §47② 단서",
    keywords: ["다만, 합산배제증여재산의 경우에는 그러하지 아니하다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.PUBLIC_CORP_GIFT_EXCLUSION",
    citation: "상증법 §48",
    keywords: ["공익법인등이 출연받은 재산의 가액", "증여세 과세가액에 산입하지 아니한다", "직접 공익목적사업", "발행주식총수등"],
    keywordMode: "ALL",
  },
  {
    id: "INH.DISABLED_TRUST_EXCLUSION",
    citation: "상증법 §52의2",
    // 공포본 대조 — 엔진 한도(`disabledTrustLimitAt`)가 2027.1.1. 시행 문언(법률 제22150호)을 앞서 반영했다. 시행 후 `basis`·`announcedMst`를 지운다.
    basis: "announced",
    announcedMst: "292827",
    keywords: ["장애인", "신탁업자에게 신탁", "신탁의 이익 전부를 받는 수익자", "합산한 금액은 10억원을 한도"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DISASTER_DEDUCTION",
    citation: "상증법 §54",
    keywords: ["재난으로 인하여 증여재산이 멸실되거나 훼손된 경우", "제23조를 준용"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_TAX_BASE",
    citation: "상증법 §55",
    keywords: ["증여세의 과세표준", "과세표준이 50만원 미만이면 증여세를 부과하지 아니한다", "3천만원을 공제"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_TAX_RATE",
    citation: "상증법 §56",
    keywords: ["증여세산출세액", "제26조에 규정된 세율을 적용"],
    keywordMode: "ALL",
  },
  {
    id: "INH.PRIOR_GIFT_TAX_CREDIT",
    citation: "상증법 §58",
    keywords: ["제47조제2항에 따라 증여세 과세가액에 가산한 증여재산의 가액", "납부하였거나 납부할 증여세액", "증여세산출세액에서 공제"],
    keywordMode: "ALL",
  },
  {
    // §58① 단서 — 제척기간 만료로 부과되지 아니한 가산 증여재산 세액은 공제 배제 (GIFT.PRIOR_TAX_CREDIT_PROVISO)
    id: "GIFT.PRIOR_TAX_CREDIT_PROVISO",
    citation: "상증법 §58 ① 단서",
    keywords: ["증여세 과세가액에 가산하는 증여재산에 대하여", "제26조의2제4항 또는 제5항에 따른 기간의 만료로 인하여 증여세가 부과되지 아니하는 경우"],
    keywordMode: "ALL",
  },
  {
    id: "INH.FOREIGN_TAX_CREDIT_GIFT",
    citation: "상증법 §59",
    keywords: ["외국에 있는 증여재산", "외국의 법령에 따라 증여세를 부과받은 경우", "증여세산출세액에서 공제"],
    keywordMode: "ALL",
  },
  {
    id: "INH.VALUATION_MARKET",
    citation: "상증법 §60",
    keywords: ["평가기준일", "시가", "불특정 다수인 사이에 자유롭게 거래", "시가를 산정하기 어려운 경우"],
    keywordMode: "ALL",
  },
  {
    id: "INH.VALUATION_REALTY",
    citation: "상증법 §61",
    keywords: ["개별공시지가", "국세청장이 산정ㆍ고시하는 가액", "개별주택가격 및 공동주택가격", "사실상 임대차계약이 체결되거나 임차권이 등기된 재산"],
    keywordMode: "ALL",
  },
  {
    id: "INH.VALUATION_MOVABLES",
    citation: "상증법 §62",
    keywords: ["선박, 항공기, 차량, 기계장비", "상품, 제품", "대통령령으로 정하는 방법으로 평가"],
    keywordMode: "ALL",
  },
  {
    id: "INH.STOCK_VALUATION",
    citation: "상증법 §63",
    keywords: ["이전ㆍ이후 각 2개월 동안 공표된 매일의", "최종 시세가액", "최대주주 또는 최대출자자", "100분의 20을 가산", "대통령령으로 정하는 중견기업"],
    keywordMode: "ALL",
  },
  {
    id: "INH.VALUATION_OTHER_RIGHTS",
    citation: "상증법 §65",
    keywords: ["조건부 권리", "존속기간이 확정되지 아니한 권리", "가상자산", "신탁의 이익을 받을 권리"],
    keywordMode: "ALL",
  },
  {
    id: "INH.VALUATION_COLLATERAL",
    citation: "상증법 §66",
    keywords: ["저당권", "담보하는 채권액 등을 기준", "제60조에 따라 평가한 가액 중 큰 금액", "전세권이 등기된 재산"],
    keywordMode: "ALL",
  },
  {
    id: "INH.FILING_TAX_CREDIT",
    citation: "상증법 §69",
    keywords: ["상속세 과세표준을 신고한 경우", "100분의 3에 상당하는 금액을 공제", "산출세액에서 공제되거나 감면되는 금액", "제74조에 따라 징수를 유예받은 금액"],
    keywordMode: "ALL",
  },
  {
    id: "INH.INSTALLMENT_PAYMENT",
    citation: "상증법 §71",
    keywords: ["납부세액이 2천만원을 초과하는 경우", "연부연납", "각 회분의 분할납부 세액이 1천만원을 초과하도록", "가업상속공제를 받았거나"],
    keywordMode: "ALL",
  },
  {
    id: "INH.INSTALLMENT_SURCHARGE",
    citation: "상증법 §72",
    keywords: ["연부연납의 허가를 받은 자", "분할납부 세액에 가산하여 납부", "신고기한 또는 납부고지서에 의한 납부기한의 다음 날부터", "대통령령으로 정하는 비율을 곱하여 계산한 금액"],
    keywordMode: "ALL",
  },
  {
    id: "INH.PAYMENT_IN_KIND",
    citation: "상증법 §73",
    keywords: ["물납", "부동산과 유가증권", "해당 상속재산가액의 2분의 1을 초과", "상속세 납부세액이 2천만원을 초과", "상속재산에 가산하는 증여재산 중 상속인 및 수유자가 받은 증여재산을 포함한다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.PUBLIC_TRUST",
    citation: "상증법 §17",
    keywords: ["「공익신탁법」에 따른 공익신탁", "공익법인등에 출연하는 재산의 가액", "상속세 과세가액에 산입하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.APPRAISAL_FEE",
    citation: "상증법 §25",
    keywords: ["상속세의 과세표준은 제13조에 따른 상속세 과세가액에서", "상속재산의 감정평가 수수료", "과세표준이 50만원 미만이면 상속세를 부과하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.SPLIT_PAYMENT",
    citation: "상증법 §70",
    keywords: ["각 신고기한까지 각 산출세액에서", "납부할 금액이 1천만원을 초과하는 경우", "납부기한이 지난 후 2개월 이내에 분할납부"],
    keywordMode: "ALL",
  },
  {
    id: "INH.CULTURAL_HERITAGE_DEFERRAL",
    citation: "상증법 §74",
    keywords: ["상당하는 상속세액의 징수를 유예한다", "박물관자료 또는 미술관자료", "유상으로 양도하거나", "징수유예한 상속세를 징수하여야 한다"],
    keywordMode: "ALL",
  },

  // ── 증여로 보는 경우 (증여의제·증여추정) §33~§45의5 ────────────────────
  {
    id: "INH.GIFT_DEEMED_TRUST_BENEFIT",
    citation: "상증법 §33",
    keywords: ["신탁의 이익을 받을 권리의 가액", "원본(元本) 또는 수익(收益)", "수익자(受益者)로 지정"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_INSURANCE",
    citation: "상증법 §34",
    keywords: ["보험사고(만기보험금 지급의 경우를 포함한다)", "보험금 수령인과 보험료 납부자가 다른 경우", "보험금 수령인의 증여재산가액"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_DEBT_FORGIVENESS",
    citation: "상증법 §36",
    keywords: ["채무를 면제받거나", "제3자로부터 채무의 인수 또는 변제", "면제등으로 인한 이익에 상당하는 금액"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_FREE_REALESTATE",
    citation: "상증법 §37",
    keywords: [
      "타인의 부동산",
      "무상으로 사용함에 따라 이익을 얻은 경우",
      "부동산 무상 사용자의 증여재산가액",
      // ① 괄호 — 함께 거주하는 주택 제외(「이하 이 조에서 같다」로 ②에도 미침)
      "그 부동산 소유자와 함께 거주하는 주택과 그에 딸린 토지는 제외한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_MERGER",
    citation: "상증법 §38",
    keywords: ["법인 간의 합병(분할합병을 포함한다", "그 합병등기일을 증여일로 하여", "대주주등의 증여재산가액"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_CAPITAL_INCREASE",
    citation: "상증법 §39",
    // ⚠️ 종전 3개는 전부 **①항 본문·1호**에서 와서, ①1호 가목의 공모 제외 괄호·①2호(고가)·
    //    ①3호(전환주식)·②(소액주주 합산)가 개정·삭제돼도 전건 통과했다. 엔진이 그 넷을 모두
    //    분기로 구현하고 있으므로(`capital-increase.ts`·`convertible-stock.ts`) 여기서 고정한다.
    keywords: [
      "새로운 주식 또는 지분",
      "보다 낮은 가액으로 발행하는 경우",
      "신주인수권",
      // ①1호 가목 괄호 — 주권상장법인 모집방법 배정은 제외(엔진 `publicOfferingExcluded`)
      "같은 법 제9조제7항에 따른 유가증권의 모집방법(대통령령으로 정하는 경우를 제외한다)으로 배정하는 경우는 제외한다",
      // ①1호 나목 — 실권주 미배정 시 「포기자의 특수관계인」이 수증자
      "실권주를 배정하지 아니한 경우에는 그 신주 인수를 포기한 자의 특수관계인이 신주를 인수함으로써 얻은 이익",
      // ①2호 — 고가 발행 축 전체의 진입 문언
      "신주를 시가보다 높은 가액으로 발행하는 경우",
      // ①3호 — 전환주식(§29②6호 = 전환시 이익 − 발행당시 이익)
      "발행 이후 다른 종류의 주식으로 전환함에 따라 얻은",
      // ①2호 가·나목·①2호 다·라목·①3호 나목 — 특수관계 귀속 문언(전환주식 시점별 특수관계 판정
      //   `capitalBranchNeedsRelatedParty`가 고가 전부를 의존 갈래로 보는 근거). KoreanLaw MCP 현행 본문 2026-12-03.
      "그의 특수관계인에 해당하는 신주 인수 포기자가 얻은 이익",
      "그의 특수관계인인 주주등이 얻은 이익",
      "그 주식을 교부받은 자의 특수관계인이 얻은 이익",
      // ② — 소액주주 2명 이상이면 1명으로 보고 계산
      "이익을 증여한 소액주주가 1명인 것으로 보고 이익을 계산한다",
      // ② 첫머리 — **적용 범위 한정**. 엔진(`capital-increase-allocation.ts`)이 1인 의제를
      //   저가에만 걸고 고가(①2호)를 제외하는 근거가 이 한 구절이다. 이 한정이 풀리면
      //   코드가 곧바로 과소적용이 되므로 문언 자체를 감시한다.
      "제1항제1호를 적용할 때 이익을 증여한 자가",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_CAPITAL_DECREASE",
    citation: "상증법 §39의2",
    keywords: ["자본금을 감소시키기 위하여 주식등을 소각", "감자(減資)를 위한 주주총회결의일", "시가보다 낮은 대가로 소각"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_CONTRIBUTION",
    citation: "상증법 §39의3",
    keywords: ["현물출자(現物出資)", "현물출자 납입일을 증여일로", "현물출자자가 얻은 이익"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_CONVERTIBLE_BOND",
    citation: "상증법 §40",
    keywords: ["전환사채, 신주인수권부사채", "전환사채등", "전환가액등"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_EXCESS_DIVIDEND",
    citation: "상증법 §41의2",
    keywords: ["초과배당금액", "균등하지 아니한 조건으로 배당등을 받은", "정산증여재산가액"],
    keywordMode: "ALL",
  },
  // §41의2③ — 정산 신고기한 (KoreanLaw 시행 2026.1.2. 본문 실독 2026-12-09)
  {
    id: "INH.GIFT_DEEMED_EXCESS_DIVIDEND_FILING",
    citation: "상증법 §41의2",
    keywords: [
      "초과배당금액이 발생한 연도의 다음 연도 5월 1일부터 5월 31일",
      "성실신고확인대상사업자의 경우에는 6월 30일로 한다",
    ],
    keywordMode: "ALL",
  },
  // §68① 단서 — §41의3·§41의5 정산 신고기한 (KoreanLaw 시행 2026.1.2. 본문 실독 2026-12-05)
  {
    id: "INH.GIFT_FILING_SEC68_PROVISO_SETTLEMENT",
    citation: "상증법 §68",
    keywords: ["증여세 과세표준 정산 신고기한은 정산기준일이 속하는 달의 말일부터 3개월이 되는 날로 하며"],
    keywordMode: "ALL",
  },
  // §68① 단서 — §45의3·§45의5 신고기한(법인세 신고기한 기준) — 가산세 서식별 산정 게이트(FILING_DEADLINE_PROVISO)의 근거 문장
  {
    id: "INH.GIFT_FILING_SEC68_PROVISO_CORP_TAX",
    citation: "상증법 §68",
    keywords: ["제45조의3 및 제45조의5에 따른 증여세 과세표준 신고기한은 수혜법인 또는 특정법인의"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_LISTING_GAIN",
    citation: "상증법 §41의3",
    // ⑨ 문구 — KoreanLaw 시행 2026.1.2. 본문 실독 2026-12-05(S3 ⑨ 판정 근거)
    keywords: [
      "주식등의 상장 등에 따른 이익의 증여",
      "상장됨에 따라 그 가액이 증가",
      "정산기준일",
      "특수관계인이 아닌 자 간의 증여에 대해서도 제1항 및 제2항을 적용한다",
      "제1항 중 기간에 관한 규정은 없는 것으로 본다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_FREE_LOAN",
    citation: "상증법 §41의4",
    keywords: ["금전 무상대출 등에 따른 이익의 증여", "적정 이자율보다 낮은 이자율로 대출", "대출금액에 적정 이자율을 곱하여 계산한 금액"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_MERGER_LISTING_GAIN",
    citation: "상증법 §41의5",
    keywords: ["합병에 따른 상장 등 이익의 증여", "주권상장법인과 합병되어 그 주식등의 가액이 증가", "제41조의3제3항부터 제9항까지의 규정을 준용"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_PROPERTY_SERVICE_USE",
    citation: "상증법 §42",
    keywords: [
      "재산사용 및 용역제공 등에 따른 이익의 증여",
      "시가와 대가의 차액",
      "무상으로 타인의 재산",
      "부동산과 금전은 제외한다",
      "그 기간을 1년으로 하고",
      "1년이 되는 날의 다음 날에 매년 새로",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_ORG_CHANGE",
    citation: "상증법 §42의2",
    keywords: ["법인의 조직 변경 등에 따른 이익의 증여", "주식의 포괄적 교환 및 이전", "소유지분이나 그 가액의 변동 전ㆍ후 재산의 평가차액"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_VALUE_INCREASE",
    citation: "상증법 §42의3",
    keywords: ["재산 취득 후 재산가치 증가에 따른 이익의 증여", "재산가치증가사유", "통상적인 가치상승분"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_VALUE_INCREASE_FRAUD",
    citation: "상증법 §42의3③",
    keywords: ["거짓이나 그 밖의 부정한 방법으로 증여세를 감소시킨 것으로 인정되는 경우", "특수관계인이 아닌 자 간의 증여에 대해서도", "기간에 관한 규정은 없는 것으로 본다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_DUP_EXCLUSION",
    citation: "상증법 §43",
    keywords: ["증여세 과세특례", "이익이 가장 많게 계산되는 것 하나만을 적용", "둘 이상 동시에 적용되는 경우"],
    keywordMode: "ALL",
  },
  {
    id: "INH.PUBLIC_INTEREST_PENALTY",
    citation: "상증법 §78",
    keywords: ["운용소득 중 사용하지 아니한 금액", "제1호와 제3호에 동시에 해당하는 경우에는 더 큰 금액으로 한다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_PRESUMED_ACQUISITION_FUND",
    citation: "상증법 §45",
    keywords: ["재산 취득자금 등의 증여 추정", "자력으로 취득하였다고 인정하기 어려운 경우", "그 재산의 취득자금을 그 재산 취득자가 증여받은 것으로 추정"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_NOMINEE_TRUST",
    citation: "상증법 §45의2",
    keywords: ["명의신탁재산의 증여 의제", "실제소유자와 명의자가 다른 경우", "조세 회피의 목적", "실제소유자가 명의자에게 증여한 것으로 본다"],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_SPECIFIC_CORP",
    citation: "상증법 §45의5",
    // 🔴 종전 키워드 3개는 **2026.1.1. 개정에 대해 구별력이 0이었다**.
    //    개정(법률 제21219호)은 거래상대방을 「지배주주의 특수관계인」 →
    //    「지배주주 **및 그** 특수관계인」으로 넓혔는데, 제목·30%·법인세차감 세 문구는
    //    개정 전후 본문에 **모두** 그대로 있어 ALL 모드가 계속 통과했다.
    //    ⇒ 개정으로 실제 바뀐 구절을 건다. 개정 전 문언으로 되돌아가면 즉시 FAIL한다.
    keywords: [
      "특정법인과의 거래를 통한 이익의 증여 의제",
      "지배주주 및 그 특수관계인과",
      "주식보유비율이 100분의 30 이상인 법인",
      "특정법인이 부담한 법인세 상당액을 차감",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH.GIFT_DEEMED_RELATED_CORP",
    citation: "상증법 §45의3",
    // 종전 4개는 전부 용어(명사)라 과세요건이 바뀌어도 통과한다 — 위 §45의5와 같은 약점.
    // ①1호나목2)(대기업 추가 과세요건)의 문언을 걸어 요건 자체의 개정을 잡는다.
    keywords: [
      "수혜법인",
      "특수관계법인거래비율",
      "특수관계법인거래비율이 정상거래비율의 3분의 2를 초과하는 경우",
      "한계보유비율",
      "증여의제이익",
    ],
    keywordMode: "ALL",
  },
  {
    // GIFT.BUSINESS_OPPORTUNITY — 사업기회 제공 증여의제(`business-opportunity.ts`).
    // 요건(30%)·증여시기(개시사업연도 종료일)·보유비율 기준일(④)·신고기한(②)을 문언으로 고정한다.
    id: "INH.GIFT_DEEMED_BUSINESS_OPPORTUNITY",
    citation: "상증법 §45의4",
    keywords: [
      "특수관계법인으로부터 제공받은 사업기회로 발생한 이익의 증여 의제",
      "주식보유비율이 100분의 30 이상인 법인",
      "의 종료일에 그 수혜법인의 지배주주등이 다음 계산식에 따라 계산한 금액",
      "지배주주등의 주식보유비율은 개시사업연도 종료일을 기준으로 적용한다",
      "과세표준의 신고기한이 속하는 달의 말일부터 3개월이 되는 날로 한다",
    ],
    keywordMode: "ALL",
  },

  // ── 증여세 납부의무·무체재산권 평가·경정청구 특례 (커버리지 보강) ────────
  {
    // 「수증자」 정의 자체가 **영리법인을 배제**한다 — §39 등 증여의제의 납세의무자 축이
    // 이 한 문장에 달려 있다(「비영리법인을 **포함**한다」가 「법인」으로 개정되면 축이 뒤집힌다).
    id: "INH.DEFINITIONS",
    citation: "상증법 §2",
    keywords: [
      "증여재산을 받은 거주자",
      "본점이나 주된 사무소의 소재지가 국내에 있는 비영리법인을 포함한다",
      "타인에게 무상으로 유형ㆍ무형의 재산 또는 이익을 이전",
    ],
    keywordMode: "ALL",
  },
  {
    // 배분할 수 없는 사람을 수유자로 바꾸라는 안내(lib/calc/inheritance-required-inputs.ts)의 근거 · KoreanLaw 현행 본문 실독 2026-12-25
    id: "INH.LEGATEE_DEFINITION",
    citation: "상증법 §2 5호",
    keywords: [
      "\"수유자\"(受遺者)란 다음 각 목에 해당하는 자를 말한다",
      "유증을 받은 자",
      "사인증여에 의하여 재산을 취득한 자",
      "신탁의 수익권을 취득한 자",
    ],
    keywordMode: "ALL",
  },
  {
    // ④는 종전에 감시망 밖이었다 — 키워드 3개가 ①②⑥만 봤다. 「해당 법인의 주주등」
    // 납세의무 게이트가 이 항에 통째로 달려 있으므로 **요건·수범자·단서 셋을 각각** 고정한다.
    // 특히 단서의 조문 열거가 바뀌면 게이트가 발동하면 안 되는 유형에서 발동한다.
    id: "INH.GIFT_TAX_LIABILITY",
    citation: "상증법 §4의2",
    keywords: [
      "수증자는 다음 각 호의 구분에 따른 증여재산에 대하여 증여세를 납부할 의무가 있다",
      "실제소유자가 해당 재산에 대하여 증여세를 납부할 의무가 있다",
      // §4의2③ 효과(7-16 GIFT.DONEE_INCOME_OR_CORP_TAXED) — 「부과되는 경우에는」은 ③만의 문언이다
      //   (④는 「부과되는 경우(법인세가 …)」로 괄호가 붙는다). 둘째 문장 비과세·감면 포함도 함께 고정한다.
      "법인세가 부과되는 경우에는 증여세를 부과하지 아니한다",
      "비과세되거나 감면되는 경우에도 또한 같다",
      "수증자가 납부할 증여세를 연대하여 납부할 의무가 있다",
      // §4의2④ 요건 — 「영리법인이」 받은 것이어야 한다(수증자 자신이 아니다)
      "영리법인이 증여받은 재산 또는 이익에 대하여",
      // §4의2④ 수범자 — 「해당 법인의 주주등」
      "해당 법인의 주주등에 대해서는",
      // §4의2④ 단서 — 이 열거가 바뀌면 배제 범위가 뒤집힌다
      "제45조의3부터 제45조의5까지의 규정에 따른 경우를 제외하고는",
      // ── §4의2⑥ 증여자 연대납부의무 ─────────────────────────────────────────
      // 종전에는 ⑥의 **효과**(연대납부 의무가 있다)만 고정돼 있었고 **단서의 조문 열거**
      // 196자는 어느 키워드도 덮지 않았다(실측 0건). 저장소는 그 열거에 기대어
      // §40 전체(`convertible-bond.ts:15` — `donorJointLiabilityExempt: true`)·
      // §39의3(`contribution-in-kind.ts:18`)·§41의2(`ExcessDividendDetailSection.tsx:278`)·
      // §41의3(`other-forms.tsx:363`)에 「연대납부의무를 지지 않음」을 **단언**한다.
      // 열거에서 한 조문이 빠지면 그 단언이 조용히 거짓이 된다 — 납세자에게 불리한 방향이다.
      // ⚠️ ④ 단서 키워드는 ⑥ 단서를 덮지 않는다 — 문자열이 다르다
      //    (④ 「…까지의 규정에 따른 경우를 제외하고는」 / ⑥ 「…까지 및 제48조」).
      // 수범자 — ⑥은 「증여자」가 주어다(①②의 수증자와 다르다)
      "증여자는 다음 각 호의 어느 하나에 해당하는 경우에는",
      // 단서 열거 3구간 — 구간을 쪼개야 어느 쪽이 바뀌었는지 실패 메시지가 지목한다
      "제4조제1항제2호 및 제3호, 제35조부터 제39조까지, 제39조의2, 제39조의3, 제40조",
      "제41조의2부터 제41조의5까지, 제42조, 제42조의2, 제42조의3",
      "제45조, 제45조의3부터 제45조의5까지 및 제48조",
      // §48의 조건부 괄호 — 열거 중 **조건이 붙은 것은 제48조뿐**이라는 판단의 근거다
      // (`legal-codes/inheritance-gift.ts:176` JSDoc이 그렇게 단언한다).
      "출연자가 해당 공익법인의 운영에 책임이 없는 경우로서 대통령령으로 정하는 경우만 해당한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH.VALUATION_INTANGIBLE_IP",
    citation: "상증법 §64",
    keywords: ["무체재산권", "금액 중 큰 금액으로 한다", "감가상각비를 뺀 금액", "장래의 경제적 이익"],
    keywordMode: "ALL",
  },
  {
    id: "INH.RECTIFICATION_CLAIM",
    citation: "상증법 §79",
    keywords: [
      "그 사유가 발생한 날부터 6개월 이내에",
      "그 사유가 발생한 날부터 3개월 이내에",
      "결정 또는 경정을 청구할 수 있다",
    ],
    keywordMode: "ALL",
  },

  // ── 조세특례제한법 — 영농자녀등 농지 증여세 감면 (증여세 세목) ──────────
  {
    id: "SPECIAL.FARMLAND_GIFT_REDUCTION",
    citation: "조특법 §71",
    keywords: [
      "자경농민등",
      "영농자녀등",
      "증여세의 100분의 100에 상당하는 세액을 감면한다",
      "상속세 과세가액에 가산하는 증여재산가액에 포함시키지 아니한다",
      "이자상당액을 가산하여 징수한다",
    ],
    keywordMode: "ALL",
  },
  // ── 🆕 2026-08-03 커버리지 갭 해소 (E2E `legal-coverage-button`이 드러낸 미등록분) ──
  {
    // inheritance-gift.ts PUBLIC_TRUST_GIFT — 공익신탁재산 증여세 과세가액 불산입
    id: "GIFT.PUBLIC_TRUST",
    citation: "상증법 §52",
    keywords: [
      "공익신탁으로서 종교ㆍ자선ㆍ학술 또는 그 밖의 공익을 목적으로 하는 신탁",
      "공익법인등에 출연하는 재산의 가액은 증여세 과세가액에 산입하지 아니한다",
    ],
    keywordMode: "ALL",
  },
  // ── 조특법 §30의6② 가업승계 특례 수증자 2인 이상 1인 의제 — KoreanLaw MCP 현행(시행 2026.9.18.) 실독 2026-12-08 ──
  {
    // inheritance-gift.ts TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE — 사전증여 과세표준 자동 도출 차단(⑧·⑫)
    id: "TAX_CREDIT.FAMILY_BUSINESS_MULTI_DONEE",
    citation: "조특법 §30의6②",
    keywords: [
      "가업을 승계한 거주자가 2인 이상인 경우에는",
      "1인이 모두 증여받은 것으로 보아 증여세를 부과한다",
    ],
    keywordMode: "ALL",
  },
  // ── 상증법 §70①1호·6호 — 분납·연부연납·물납 기준과 가산세 기준에서 §74 징수유예·물납 신청액 차감 (KoreanLaw MCP 현행 시행 2026.1.2. 실독 2026-12-09) ──
  {
    // inheritance-gift.ts TAX_CREDIT.PAYABLE_EXCLUDES_CULTURAL_DEFERRAL
    id: "TAX_CREDIT.PAYABLE_EXCLUDES_CULTURAL_DEFERRAL",
    citation: "상증법 §70",
    keywords: [
      "각 산출세액에서 다음 각 호의 어느 하나에 규정된 금액을 뺀 금액을",
      "제69조제1항제1호 및 제2호에 규정된 금액",
      "제1항에 따라 납부할 금액이 1천만원을 초과하는 경우에는",
    ],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.PAYABLE_EXCLUDES_PAYMENT_IN_KIND
    id: "TAX_CREDIT.PAYABLE_EXCLUDES_PAYMENT_IN_KIND",
    citation: "상증법 §70",
    keywords: ["제73조에 따라 물납을 신청한 금액", "그 납부할 금액의 일부를 납부기한이 지난 후 2개월 이내에 분할납부할 수 있다"],
    keywordMode: "ALL",
  },
  // ── 상증법 §30③ 단기재상속공제 상한 — KoreanLaw MCP 현행(시행 2026.1.2.) 실독 2026-12-09 ──
  {
    // inheritance-gift.ts TAX_CREDIT.SHORT_TERM_REINH_LIMIT — §30 공제 상한(§26 산출세액 − §28 − §29)
    id: "TAX_CREDIT.SHORT_TERM_REINH_LIMIT",
    citation: "상증법 §30③",
    keywords: [
      "상속세 산출세액에서 제28조에 따라 공제되는 증여세액 및 제29조에 따라 공제되는 외국 납부세액을 차감한 금액을 한도로 한다",
    ],
    keywordMode: "ALL",
  },
  // ── 조특법 §30의5①·§30의6① 연령 요건 — KoreanLaw MCP 현행(시행 2026.9.18.) 실독 2026-12-09 ──
  {
    // inheritance-gift.ts TAX_CREDIT.STARTUP_FUND_AGE — 특례 스트림 연령 게이트(special-treatment-eras.ts)
    id: "TAX_CREDIT.STARTUP_FUND_AGE",
    citation: "조특법 §30의5①",
    keywords: ["18세 이상인 거주자가", "창업할 목적으로 60세 이상의 부모"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.STARTUP_FUND_DONOR — 특례 증여자 게이트(gift-special-donor-gate.ts)
    id: "TAX_CREDIT.STARTUP_FUND_DONOR",
    citation: "조특법 §30의5①",
    keywords: ["증여 당시 아버지나 어머니가 사망한 경우에는 그 사망한 아버지나 어머니의 부모를 포함한다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.STARTUP_FUND_EXCLUDES_FAMILY_BUSINESS — 특례 중복 적용 배제(gift-special-exclusion-gate.ts)
    // KoreanLaw MCP 현행(시행 2026.9.18.) 실독 2026-12-10
    id: "TAX_CREDIT.STARTUP_FUND_EXCLUDES_FAMILY_BUSINESS",
    citation: "조특법 §30의5⑭",
    keywords: ["제1항을 적용받는 거주자는 제30조의6을 적용하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.STARTUP_FUND_AGGREGATION — 특례 증여 기간 무관 가산 · §24 3호 제외(화면 인용)
    id: "TAX_CREDIT.STARTUP_FUND_AGGREGATION",
    citation: "조특법 §30의5⑨",
    keywords: ["증여받은 날부터 상속개시일까지의 기간과 관계없이 상속세 과세가액에 가산하되"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.STARTUP_FUND_TAX_CREDIT — 특례 증여세 §28 공제·비환급(배부표 고지 인용)
    id: "TAX_CREDIT.STARTUP_FUND_TAX_CREDIT",
    citation: "조특법 §30의5⑩",
    keywords: ["그 차액에 상당하는 증여세액은 환급하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES — 가업승계 §30의5 ⑧~⑬ 준용
    id: "TAX_CREDIT.FAMILY_BUSINESS_APPLIES_STARTUP_RULES",
    citation: "조특법 §30의6⑤",
    keywords: ["제30조의5제8항부터 제13항까지의 규정을 준용한다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP
    id: "TAX_CREDIT.FAMILY_BUSINESS_EXCLUDES_STARTUP",
    citation: "조특법 §30의6⑦",
    keywords: ["제1항을 적용받는 거주자는 제30조의5를 적용하지 아니한다"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.FAMILY_BUSINESS_DONOR — 현행 §30의6①은 괄호 없이 「60세 이상의 부모로부터」
    id: "TAX_CREDIT.FAMILY_BUSINESS_DONOR",
    citation: "조특법 §30의6①",
    keywords: ["60세 이상의 부모로부터"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts TAX_CREDIT.FAMILY_BUSINESS_AGE
    id: "TAX_CREDIT.FAMILY_BUSINESS_AGE",
    citation: "조특법 §30의6①",
    keywords: ["18세 이상인 거주자가 60세 이상의 부모로부터"],
    keywordMode: "ALL",
  },
  {
    // inheritance-gift.ts INH.FILING_FOREIGN_ADDRESS — 신고기한 9개월(inheritance-gift-filing-era.ts). KoreanLaw MCP 현행(시행 2026.1.2.) 실독 2026-12-25
    id: "INH.FILING_FOREIGN_ADDRESS",
    citation: "상증법 §67④",
    keywords: ["피상속인이나 상속인이 외국에 주소를 둔 경우에는 제1항의 기간을 9개월로 한다"],
    keywordMode: "ALL",
  },
  {
    // 가업 중소기업 안내(FamilyBusinessEligibilitySection) — 2016·2017.2.6. 전 상속. 문언은 당시와 현행이 같다(2026-12-30 실독)
    id: "INH.SME_CRITERIA_AMENDMENT_GRACE",
    citation: "조특령 §2⑤",
    keywords: ["제3조제1항제2호, 별표 1 및 별표 2의 개정으로", "그 다음 3개 과세연도까지 중소기업으로 본다"],
    keywordMode: "ALL",
  },
];
