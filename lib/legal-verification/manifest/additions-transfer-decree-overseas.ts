/**
 * 검증 매니페스트 추가분 — 양도소득세: 국외자산·국외전출자(소득세법 시행령) · 소득세법 시행규칙 · 조세특례제한법 시행령.
 *
 * `additions-transfer-decree.ts`가 800줄을 넘어 그 파일의 뒤쪽 묶음을 옮겼다. 규칙 작성 기준(법문 verbatim 키워드)은 그 파일 머리 주석과 같고,
 * `verifier-manifest.ts`가 그 파일 바로 뒤에 합쳐 규칙 순서는 그대로다.
 */

import type { VerificationRule } from "../verifier-types";

export const TRANSFER_DECREE_OVERSEAS_ADDITIONS: VerificationRule[] = [
  // ── 국외자산·국외전출자 ────────────────────────────────────────────
  {
    id: "TRANSFER_DECREE.OVERSEAS_ASSET_MARKET_VALUE",
    citation: "소득세법 시행령 §178의3",
    keywords: [
      "국외자산의 시가",
      "외국정부",
      "양도일 또는 취득일전후 6월이내에 이루어진 실지거래가액",
      "보상가액",
    ],
    keywordMode: "ALL",
  },
  {
    /** 국외주식 이월과세 §97의2① — 국외자산 필요경비 틀(§118의4 위임). KoreanLaw 현행 MST 290841 실독(2026-11-26). */
    id: "TRANSFER_DECREE.OVERSEAS_NECESSARY_EXPENSES",
    citation: "소득세법 시행령 §178의4",
    keywords: [
      "취득에 소요된 실지거래가액을 산정하는 경우에는 제163조제1항 및 제2항의 규정을 준용한다",
      "대통령령으로 정하는 자본적 지출액",
      "대통령령으로 정하는 양도비",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.OVERSEAS_FX_CONVERSION",
    citation: "소득세법 시행령 §178의5",
    keywords: [
      "국외자산 양도차익의 외화환산",
      "기준환율 또는 재정환율",
      "장기할부조건",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.OVERSEAS_FOREIGN_TAX_CREDIT",
    citation: "소득세법 시행령 §178의7",
    keywords: [
      "국외자산 양도소득세액",
      "개인의 양도소득금액을 과세표준으로 하여 과세된 세액",
      "국외자산양도소득세액공제(필요경비 산입)신청서",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.EXPATRIATE_MAJOR_SHAREHOLDER",
    citation: "소득세법 시행령 §178의8",
    // ⚠️ **시행예정 조문을 선반영한 규칙**이라 `basis: "announced"`다.
    //    현행 시행본(2026.7.1.) §178의8은 제목이 「대주주의 범위」이고 본문이 한 문장뿐이다 —
    //    아래 세 키워드(국외주식등 제외 사유)는 2026.2.27. 공포 제36129호가 신설한 ②항의
    //    문언이고 **아직 시행 전**이다. 코드는 이미 그 ②항을 전제로 화면을 만들었다
    //    (`components/calc/results/ExitTaxHoldingReportForm.tsx:186`이 「제178조의8제2항」을 인용).
    //    ⇒ 시행되면 basis를 "enforced"로 되돌릴 것.
    basis: "announced",
    keywords: ["국외전출자 주식등", "양도가액의 합계가 5억원 이하", "외국인근로자"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.EXPATRIATE_DEPARTURE_VALUE",
    citation: "소득세법 시행령 §178의9",
    // ⚠️ 위 §178의8과 같은 이유로 공포본 기준이다 — 「국외주식등」을 시가 산정 대상에
    //    넣는 ②3호가 2026.2.27. 공포분의 신설이고 현행 시행본에는 없다.
    basis: "announced",
    keywords: [
      "출국일 당시의 해당 주식등의 거래가액",
      "출국일 전후 각 3개월 이내에 해당 주식등의 매매사례",
      "국외주식등",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.EXPATRIATE_TAX_CREDIT",
    citation: "소득세법 시행령 §178의10",
    keywords: [
      "조정공제",
      "외국납부세액공제",
      "비거주자의 국내원천소득 세액공제",
      "2년 이내에",
    ],
    keywordMode: "ALL",
  },

  {
    // 복합 인용 "소득세법 §102 ② + 시행령 §167의2" 뒤쪽 조문
    id: "TRANSFER_DECREE.LOSS_OFFSET",
    citation: "소득세법 시행령 §167의2",
    keywords: [
      "양도차손의 통산",
      "같은 세율을 적용받는 자산의 양도소득금액",
      "안분하여 공제",
    ],
    keywordMode: "ALL",
  },

  // ══ 소득세법 시행규칙 ═══════════════════════════════════════════════
  {
    id: "TRANSFER_RULE.STD_PRICE_LAND_BUILDING",
    citation: "소득세법 시행규칙 §80",
    // ③2호(건물 전기 기준시가 대체산정) 문언 — KoreanLaw 현행 본문(시행 2026-07-01) verbatim, 2026-12-01 조회.
    keywords: [
      "기준시가 조정월수",
      "전기의 기준시가",
      "취득당시의 기준시가",
      "최초로 고시한 기준시가",
      "국세청장이 고시한 기준율",
    ],
    keywordMode: "ALL",
  },
  {
    // 영 §155⑩1호 연고지 정의(①②) — 2017.3.10. 삭제. 엔진은 삭제 전 문언(MST 169188)을 2016.2.17. 전 취득 귀농주택 고지에 인용한다(D-85).
    //   현행 본문이 「삭제」가 아니게 되면(재도입·개정) 인용을 다시 본다. KoreanLaw MST 286379 본문 확인 2026-11-20.
    id: "TRANSFER_RULE.RURAL_HOMETOWN_73_DELETED",
    citation: "소득세법 시행규칙 §73",
    //   삭제 표기 공백 형식(「삭제<…>」/「삭제 <…>」)에 기대지 않도록 날짜 괄호만 보고, 연고지 정의가 다시 나타나면 실패시킨다.
    keywords: ["<2017.3.10>"],
    forbiddenKeywords: ["연고지"],
    keywordMode: "ALL",
  },
  {
    // 영 §176의2④2호의 「생산자물가상승률」 정의 — 의제취득일 전 취득 주식·기타자산 취득가액(Z-1)
    id: "TRANSFER_RULE.PPI_RATE_85_2",
    citation: "소득세법 시행규칙 §85의2",
    keywords: ["연간생산자물가지수", "월간생산자물가지수", "한국은행이 조사한"],
    keywordMode: "ALL",
  },
  {
    // 영 §155㉒2호가목 「재정경제부령으로 정하는 부득이한 사유」 — ㉒ 사후 추징 예외 안내(수용·사망 상속). KoreanLaw MST 286379 본문 확인.
    id: "TRANSFER_RULE.RENTAL_155_22_FORCE_MAJEURE_74_2",
    citation: "소득세법 시행규칙 §74의2",
    keywords: ["계속 임대로 보는 부득이한 사유", "수용(협의매수를 포함한다)된 경우", "사망으로 상속되는 경우"],
    keywordMode: "ALL",
  },
  {
    // 복합 인용 "소득세법 시행령 §168조의11 ② + 소득세법 시행규칙 §83조의4" 뒤쪽 조문 —
    // 앞 조문만 파싱되던 탓에 그동안 모수 밖이었다.
    id: "TRANSFER_RULE.NBL_OTHER_LAND_AREA",
    citation: "소득세법 시행규칙 §83의4",
    keywords: [
      "선수전용 체육시설의 기준면적",
      "종업원 체육시설의 기준면적",
      "대한체육회에 가맹된 경기단체",
      // NBL2611-B4 — ⑫2·3호 «상한 이내의 면적»(KoreanLaw 현행 본문 MST 286379, 2026-11-20 조회)
      "설치기준면적의 2배 이내의 부설주차장용 토지의 면적",
      "면적 범위 안의 건축물 부속토지의 면적",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_RULE.NBL_UNAVOIDABLE_PERIOD",
    citation: "소득세법 시행규칙 §83의5",
    keywords: [
      "부득이한 사유가 있어 비사업용 토지로 보지 아니하는 토지의 판정기준",
      "건축허가가 제한된 기간",
      "착공이 제한된 기간",
      "공공공지",
      // NBL2611-V3-PR05 — ①9호 현행(양도일 2025.3.21. 이후 5년). 2년은 그 전 시행본.
      "멸실ㆍ철거되거나 무너진 날부터 5년",
      // NBL2611-B2 — ④3~7호 «지원하지 않음» 고지(`NBL_UNCONDITIONAL_RULE_4_UNSUPPORTED_NOTICE`)가 기댄 사유 문언.
      "부실징후기업과 채권금융기관협의회", "회생계획의 수행을 위하여 양도하는 토지",
      // ①11호 요건·⑤ 제외신청서 · ①12호 「도시계획의 변경 등」 — 사유별 안내(`GraceReasonGuide.tsx`)가 기댄 문언(KoreanLaw 현행 본문, 2026-12-16 조회)
      "농지의 형질이 변경되어 황지(荒地)가 됨으로써 자경하지 못하는 토지",
      "천재지변 등으로 인한 농지의 비사업용토지 제외신청서",
      "도시계획의 변경 등 정당한 사유로 인하여 사업에 사용하지 아니하는 토지",
      // 양도일 의제 ②2·3호(신문 매각공고·재공고 요건 안내 `NBL_DEEMED_NEWSPAPER_NOTICE`가 기댄 문언)
      "전국을 보급지역으로 하는 일간신문을 포함한 3개 이상의 일간신문",
      "매각대금의 100분의 70이상을 매각계약 체결일부터 6월 이후에 결제할 것",
      "직전 매각공고시의 매각예정가격에서 동 금액의 100분의 10을 차감한 금액 이하",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_RULE.STD_PRICE_OTHER_ASSET",
    citation: "소득세법 시행규칙 §81",
    keywords: [
      "「상속세 및 증여세법 시행규칙」 제17조에 따른 이자율",
      "생산자물가지수",
      "시가표준액",
    ],
    keywordMode: "ALL",
  },

  // ══ 조세특례제한법 시행령 (양도세 감면) ═════════════════════════════
  {
    id: "TRANSFER_DECREE.SELF_FARMING_REDUCTION",
    citation: "조특령 §66",
    keywords: [
      "자경농지에 대한 양도소득세의 감면",
      "농지소재지에 거주하는",
      "직선거리 30킬로미터 이내의 지역",
      "영농조합법인",
    ],
    keywordMode: "ALL",
  },
  {
    // 결정 #42 — 인구감소지역주택의 범위·과세특례신고서(양도세 ①). 원문 MST 288915 실독 2026-10-11.
    id: "TRANSFER_DECREE.POP_DECLINE_HOUSE_68_2",
    citation: "조특령 §68의2",
    // I-23 — 가액 한도(9억·4억·관심 4억)와 소재지 단서(접경·광역시 군)는 엔진 상수·leaf(`CAP_4`·`CAP_9`·`populationDeclineLocationExcluded`)가
    //   걸려 있는 문언이다. 원문 MST 288915 실독 2026-11-20.
    keywords: [
      "인구감소지역주택",
      "취득 당시 인구감소지역에 소재할 것",
      "과세특례신고서를 제출해야 한다",
      "수도권 밖의 지역에 지정된 인구감소지역에 소재한 주택의 경우: 9억원",
      "수도권에 지정된 인구감소지역에 소재한 주택의 경우: 4억원",
      "현재 4억원을 초과하지 않을 것",
      "제2조제1호에 따른 접경지역은 제외한다",
      "광역시(광역시에 있는 군은 제외한다)",
    ],
    keywordMode: "ALL",
  },
  {
    // §68의2①1호 가목 1) 「수도권(접경지역은 제외한다)」의 접경지역 범위 — 가평군 2025.3.11. 편입(`TRANSFER.CAPITAL_BORDER_AREA_DECREE_2_2`).
    // 원문 MST 269703(시행 2025.3.11.) 실독 2026-11-20. 개정되면(시·군 추가) `CAPITAL_BORDER_FROM`에 편입일을 더한다.
    id: "TRANSFER.CAPITAL_BORDER_AREA_DECREE_2_2",
    citation: "접경지역 지원 특별법 시행령 §2",
    keywords: ["대통령령으로 정하는 시ㆍ군", "고양시, 양주시, 동두천시, 포천시, 가평군"],
    keywordMode: "ALL",
  },
  {
    // §99의4 가액 한도 한옥 4억의 「대통령령으로 정하는 한옥」(`NEW_99_4_HANOK_DECREE`). 원문 MST 288915 실독 2026-11-05.
    id: "TRANSFER_DECREE.NEW_99_4_HANOK",
    citation: "조특령 §99의4",
    keywords: [
      "대통령령으로 정하는 한옥",
      "지방자치단체의 장에게 등록된 한옥",
    ],
    keywordMode: "ALL",
  },
  {
    // ③1호 5% 한도·1년 이내 재증액 금지(후단은 대통령령 제30390호 2020.2.11 신설) · ④ 임대개시 기산일.
    // `rental-97-3.ts`·`rental-97-5.ts`(①3호 준용)·`rental-97-shared-helpers.ts`. 원문 MST 288915 실독 2026-11-01.
    id: "TRANSFER_DECREE.LONG_GENERAL_RENTAL_97_3",
    citation: "조특령 §97의3",
    keywords: [
      "임대보증금 또는 임대료(이하 이 호에서 \"임대료등\"이라 한다)의 증가율이 100분의 5를 초과하지 않을 것",
      "임대료등 증액 청구는 임대차계약 또는 약정한 임대료등의 증액이 있은 후 1년 이내에는 하지 못하고",
      "등록하여 임대하는 날부터 임대를 개시한 것으로 보며",
      // ④ 전단 임대기간 계산 준용 → §97⑤3호 피상속인 임대기간 합산(`RENTAL_97_3_PERIOD` · V-14). 원문 MST 288915 실독 2026-11-13.
      "장기일반민간임대주택등의 임대기간의 계산에 관하여는 제97조제5항제1호ㆍ제3호 및 제5호를 준용한다",
    ],
    keywordMode: "ALL",
  },
  {
    // §97의4 임대기간 계산 준용·임대개시 의제(`RENTAL_97_4_PERIOD.EFFECTIVE_START`). 원문 MST 288915 실독 2026-11-02.
    id: "TRANSFER_DECREE.LONG_RENTAL_97_4",
    citation: "조특령 §97의4",
    keywords: [
      "제97조제5항제1호ㆍ제3호 및 제5호를 준용한다",
      "임대하는 날부터 임대를 개시한 것으로 본다",
    ],
    keywordMode: "ALL",
  },
  {
    // §97의5 임대기간 계산 준용·임대개시 의제(`RENTAL_97_5_PERIOD.PERIOD_CALC`). 원문 MST 288915 실독 2026-11-13 (V-13).
    id: "TRANSFER_DECREE.LONG_RENTAL_97_5_PERIOD",
    citation: "조특령 §97의5",
    keywords: [
      "제97조제5항제1호 및 제3호를 준용한다",
      "장기일반민간임대주택등으로 등록하여 임대하는 날부터 임대를 개시한 것으로 본다",
    ],
    keywordMode: "ALL",
  },
  {
    // ⑤1호 기산일·3호 상속 합산(`RENTAL_97_4_PERIOD.INHERITANCE_MERGE`). 원문 MST 288915 실독 2026-11-02.
    id: "TRANSFER_DECREE.LONG_RENTAL_97",
    citation: "조특령 §97",
    keywords: [
      "주택임대기간의 기산일은 주택의 임대를 개시한 날로 할 것",
      "피상속인의 주택임대기간을 상속인의 주택임대기간에 합산할 것",
    ],
    keywordMode: "ALL",
  },
  {
    // ④ 분양가격 인하율 산식(`UNSOLD_98_5_DECREE.PRICE_REDUCTION_RATE`). `unsold-98-5.ts` `resolve985Reduction`. 원문 MST 288915 실독 2026-11-09.
    id: "TRANSFER_DECREE.UNSOLD_98_5_PRICE_REDUCTION",
    citation: "조특령 §98의4",
    keywords: [
      "법 제98조의5제1항에 따른 분양가격 인하율은 다음의 계산식에 따라 산정한다",
      "입주자 모집공고안에 공시된 분양가격",
      "매매계약서상의 매매가격",
    ],
    keywordMode: "ALL",
  },
  {
    // §98의6 임대기간 계산 ⑤1호 기산일·2호 상속 합산(`TRANSFER.UNSOLD_98_6_DECREE_RENTAL_PERIOD`). 원문 MST 288915 실독 2026-11-09.
    id: "TRANSFER_DECREE.UNSOLD_98_6_RENTAL_PERIOD",
    citation: "조특령 §98의5",
    keywords: [
      "임대를 개시하는 날부터 기산할 것",
      "피상속인의 임대기간을 상속인의 임대기간에 합산할 것",
    ],
    keywordMode: "ALL",
  },
];
