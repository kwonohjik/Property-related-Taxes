/**
 * 법령 조문 자동 검증 — 매니페스트 (순수 데이터)
 *
 * 서버 전용 의존(fs 등)이 없어 client·server 양쪽에서 안전하게 import 가능.
 * verifier.ts가 이 파일을 re-export하므로 기존 import 사이트는 변경 불필요.
 * 검증 로직(verifyRule/verifyAll)은 verifier.ts에 있다.
 *
 * 규칙 타입은 verifier-types.ts, 세목별 추가분은 manifest/additions-*.ts 에 있다.
 * (legal-codes 인용을 전수 커버 — `npm run check:legal-coverage` 로 갭 확인)
 */

import type { VerificationRule } from "./verifier-types";
import { TRANSFER_ADDITIONS } from "./manifest/additions-transfer";
import { TRANSFER_DECREE_ADDITIONS } from "./manifest/additions-transfer-decree";
import { TRANSFER_DECREE_OVERSEAS_ADDITIONS } from "./manifest/additions-transfer-decree-overseas";
import { TRANSFER_DECREE_UNSOLD98_ADDITIONS } from "./manifest/additions-transfer-decree-unsold98";
import { TRANSFER_GIFT_RESALE_101_ADDITIONS } from "./manifest/additions-transfer-gift-resale-101";
import { TRANSFER_RELATED_PRICE_ADDITIONS } from "./manifest/additions-transfer-related-price";
import { TRANSFER_FACILITY_RIGHT_ADDITIONS } from "./manifest/additions-transfer-facility-right";
import { TRANSFER_DECREE_SURCHARGE_ADDITIONS } from "./manifest/additions-transfer-decree-surcharge";
import { TRANSFER_DECREE_NBL_HO_ADDITIONS } from "./manifest/additions-transfer-decree-nbl-ho";
import { TRANSFER_NEW_HOUSING_ADDITIONS } from "./manifest/additions-transfer-new-housing";
import { TRANSFER_NEW_HOUSING_994_5_ADDITIONS } from "./manifest/additions-transfer-new-housing-994-5";
import { TRANSFER_FOREIGN_REALESTATE_ADDITIONS } from "./manifest/additions-transfer-foreign-realestate";
import { TRANSFER_EXIT_2027_ADDITIONS } from "./manifest/additions-transfer-exit-2027";
import { TRANSFER_AMENDMENT_2027_ADDITIONS } from "./manifest/additions-transfer-amendment-2027";
import { TRANSFER_FARMLAND_REORG_ADDITIONS } from "./manifest/additions-transfer-farmland-reorg";
import { TRANSFER_INHERITANCE_INCIDENTAL_ADDITIONS } from "./manifest/additions-transfer-inheritance-incidental";
import { INHERITANCE_ADDITIONS } from "./manifest/additions-inheritance";
import { INHERITANCE_CAPITAL_2027_ADDITIONS } from "./manifest/additions-inheritance-capital-2027";
import { INHERITANCE_FAMILY_BUSINESS_2027_ADDITIONS } from "./manifest/additions-inheritance-family-business-2027";
import { INHERITANCE_ANNOUNCED_2027_ADDITIONS } from "./manifest/additions-inheritance-2027-announced";
import { INHERITANCE_DECREE_ADDITIONS } from "./manifest/additions-inheritance-decree";
import { INHERITANCE_POSTMGMT_ADDITIONS } from "./manifest/additions-inheritance-postmgmt";
import { LOCAL_ADDITIONS } from "./manifest/additions-local";
import { LOCAL_DECREE_ADDITIONS } from "./manifest/additions-local-decree";
import { LOCAL_VETERAN_CALAMITY_ADDITIONS } from "./manifest/additions-local-veteran-calamity";
import { LOCAL_MERGER_ADDITIONS } from "./manifest/additions-local-merger";
import { LOCAL_HOUSE_LAND_ADDITIONS } from "./manifest/additions-local-house-land";
import { LOCAL_RULE_ADDITIONS } from "./manifest/additions-local-rule";
import { LOCAL_REGIONAL_HOUSING_ADDITIONS } from "./manifest/additions-local-regional-housing";
import { LOCAL_BUSINESS_ADDITIONS } from "./manifest/additions-local-business";
import { LOCAL_URBAN_REDEV_ADDITIONS } from "./manifest/additions-local-urban-redev";
import { LOCAL_NON_REALTY_ADDITIONS } from "./manifest/additions-local-non-realty";
import { COMPREHENSIVE_ADDITIONS } from "./manifest/additions-comprehensive";
import { COMMON_ADDITIONS } from "./manifest/additions-common";

// 기존 import 사이트(verifier.ts 등) 호환을 위해 타입 re-export
export type { VerificationRule };

// ── 검증 규칙 매니페스트 (핵심 43건 — 세목별 대표 조문) ────────────────────
// legal-codes.ts의 상수값 변경 시 이 목록도 함께 업데이트한다.
// 키워드는 강학상 용어가 아닌 "법제처 조문의 실제 법문 표현"이어야 한다.

const BASE_MANIFEST: VerificationRule[] = [
  // ── 양도소득세 ────────────────────────────────────────────────────
  {
    id: "TRANSFER.ONE_HOUSE_EXEMPT",
    citation: "소득세법 §89 ①",
    // 뒤 2개는 **§89①4호(조합원입주권 비과세)** 문언 — 재개발 축의 비과세 게이트가 전적으로
    // 여기에 의존하는데 종전 키워드 4개로는 4호가 통째로 사라져도 통과했다(L1-09).
    keywords: [
      "1세대",
      "1주택",
      "비과세",
      "12억원",
      "다른 주택 또는 분양권을 보유하지 아니할 것",
      "12억원을 초과하는 경우에는 양도소득세를 과세한다",
      // 뒤 2개는 **§89②**(주택+조합원입주권·분양권 보유 중 그 주택 양도 → ①3호 부적용) 문언.
      // 커버리지는 **조 단위**라 §89② 자체는 §89 키로 흡수돼 별도 규칙을 만들 수 없다 ⇒
      // 이 조의 키워드로 항을 감시한다(P0 · 2026-09-20). `legal-verification-coverage-complete`
      // 의 REQUIRED 블록이 이 두 문언을 동결한다.
      "조합원입주권 또는 분양권을 보유하다가 그 주택을 양도하는 경우",
      "제1항에도 불구하고 같은 항 제3호를 적용하지 아니한다",
    ],
  },
  {
    id: "TRANSFER.LONG_TERM_DEDUCTION",
    citation: "소득세법 §95 ②",
    /**
     * 뒤 3개는 **재개발 축 전용 문언**이다 (L1-09 · 2026-08-26 신설).
     *
     * 입주권 축의 두 핵심 판정 — 승계조합원 LTHD 배제(`REDEVELOPMENT.LTHD_RIGHT_PROVISO`)와
     * 인가전 분 한정(`LTHD_RIGHT_GAIN_LIMIT`) — 은 §95② **본문 괄호**의 두 문언에 전적으로
     * 의존한다. 그런데 종전 키워드는 「장기보유·공제액·보유기간·공제율」 넷뿐이라 그 괄호가
     * 개정·삭제돼도 전부 통과했다. 커버리지 게이트는 **조 단위** 비교라(`coverage.ts:8`)
     * 항·호 오기도 100%로 집계하므로 이쪽에서 막지 않으면 감시 공백이 남는다.
     *
     * 세 문자열 모두 2026-08-26 법제처 조문 본문(MST 280405, 시행 2026-07-01) verbatim이며
     * `fetchArticle`이 돌려주는 `fullText`에 실재함을 캐시로 실측했다.
     */
    keywords: [
      "장기보유",
      "공제액",
      "보유기간",
      "공제율",
      "조합원으로부터 취득한 것은 제외한다",
      "토지분 또는 건물분의 양도차익으로 한정한다",
      "같은 조 제7항 각 호에 따른 자산은 제외한다",
    ],
  },
  {
    id: "TRANSFER.BASIC_DEDUCTION",
    citation: "소득세법 §103",
    keywords: ["기본공제", "250만원"],
  },
  {
    id: "TRANSFER.TAX_RATE",
    citation: "소득세법 §104 ①",
    keywords: ["세율", "양도소득"],
  },
  {
    id: "TRANSFER.SURCHARGE",
    citation: "소득세법 §104 ⑦",
    keywords: ["조정대상지역", "2주택", "100분의 20"],
  },
  {
    id: "TRANSFER.UNREGISTERED_SURCHARGE",
    citation: "소득세법 §104 ①10호",
    keywords: ["미등기양도자산", "100분의 70"],
  },

  // ── 배우자등 이월과세 + 비교과세 (소득세법 §97조의2) ──────────────
  {
    id: "TRANSFER.CARRYOVER_TAXATION",
    citation: "소득세법 §97조의2",
    keywords: ["배우자", "직계존비속", "증여", "취득가액"],
  },
  {
    id: "TRANSFER.CARRYOVER_DONOR_BASIS",
    citation: "소득세법 §97조의2 ① 1호",
    // 조문 실제 법문은 "증여자"가 아니라 "거주자의 배우자 또는 직계존비속" (증여자는 강학상 용어)
    keywords: ["취득가액", "배우자 또는 직계존비속"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.CARRYOVER_GIFT_TAX_EXPENSE",
    citation: "소득세법 §97조의2 ①",
    keywords: ["증여세", "필요경비"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.CARRYOVER_EXCLUSION",
    citation: "소득세법 §97조의2 ②",
    // 조문 실제 법문은 "이월과세"가 아니라 "제1항을 적용하지 아니한다" (이월과세는 강학상 용어)
    keywords: ["적용하지 아니", "협의매수 또는 수용"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.CARRYOVER_COMPARISON",
    citation: "소득세법 §97조의2 ②",
    keywords: ["결정세액", "적은"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.CARRYOVER_PERIOD_REGISTRY",
    citation: "소득세법 §97조의2 ③",
    keywords: ["등기부", "소유기간"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.CARRYOVER_HOLDING_PERIOD",
    citation: "소득세법 §95 ④",
    // 조문 실제 법문은 "증여자"가 아니라 "증여한 배우자 또는 직계존비속" (증여자는 강학상 용어)
    keywords: ["취득일", "증여한 배우자 또는 직계존비속"],
    keywordMode: "ALL",
  },
  {
    // X2-8 — 보유기간 기산의 법 근거(초일 산입). 종전 상수는 영 §159(부담부증여)를 가리켰다.
    id: "TRANSFER.HOLDING_PERIOD_CALC",
    citation: "소득세법 §95 ④",
    keywords: ["보유기간은 그 자산의 취득일부터 양도일까지로 한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.CARRYOVER_GIFT_TAX_FORMULA",
    citation: "소득세법 시행령 §163의2",
    keywords: ["증여세", "자산가액"],
    keywordMode: "ALL",
  },

  // ── 비사업용 토지 ──────────────────────────────────────────────────
  {
    id: "NBL.MAIN",
    citation: "소득세법 §104조의3",
    keywords: ["비사업용 토지", "농지", "임야"],
  },

  // ── 상속세 ────────────────────────────────────────────────────────
  {
    id: "INH.BASIC_DEDUCTION",
    citation: "상증법 §18",
    keywords: ["2억원"],
  },
  {
    id: "INH.FARMING_DEDUCTION",
    citation: "상증법 §18의3",
    keywords: ["영농", "30억원"],
    forbiddenKeywords: ["가업"],
  },
  {
    id: "INH.FAMILY_BUSINESS_DEDUCTION",
    citation: "상증법 §18의2",
    keywords: ["가업", "600억"],
    forbiddenKeywords: ["영농"],
  },
  {
    id: "INH.FARMING_FAMILY_EXCLUSION",
    citation: "상증법 §18의4",
    keywords: ["동일한 상속재산에 대하여 동시에 적용하지 아니한다"],
  },
  // §18의2⑧ 괄호 — 조세포탈·회계부정 행위 기간(영농 §18의3에도 적용). 영농 사후관리 행위일 판정이 인용. MST 276123 본문(2026-12-26 확인).
  {
    id: "INH.FRAUD_ACT_WINDOW",
    citation: "상증법 §18의2",
    keywords: ["상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내의 기간 중의 행위로 한정한다", "이하 제18조의3에서 같다"],
    keywordMode: "ALL",
  },
  // 법률 제22150호(2026.12.22.) 공포본 — ① 등은 2027.7.1. 시행 전이라 announced. 키워드는 MST 292827 본문(2026-12-26 확인).
  // 시행되면 basis·announcedMst를 지운다(2027.7.1.부터는 위 「600억」 규칙도 함께 고친다).
  {
    id: "INH.FAMILY_BUSINESS_AMENDMENT_2027",
    citation: "상증법 §18의2",
    basis: "announced",
    announcedMst: "292827",
    keywords: ["피상속인이 20년 이상 계속하여 경영하였을 것", "1,000억원", "상속개시일부터 10년"],
    keywordMode: "ALL",
  },
  {
    // ⑩은 2027.1.1. 시행 — 시행본 대조(2027-01-01 확인)
    id: "INH.FAMILY_BUSINESS_CGT_CREDIT_AMENDMENT_2027",
    citation: "상증법 §18의2⑩",
    keywords: ["「소득세법」 제17조제5항제2호 및 제97조의2제4항에 따라 납부하였거나 납부할 소득세"],
    keywordMode: "ALL",
  },
  // 위 ⑩이 가리키는 조문 — 법률 제22151호(2027.1.1. 시행) 시행본 대조.
  {
    id: "INH.FAMILY_BUSINESS_CGT_INCOME_TAX_17_5_2",
    citation: "소득세법 §17 ⑤ 2호",
    keywords: ["적용된 주식 또는 출자지분의 경우: 제97조의2제4항에 따라 계산한 금액"],
    keywordMode: "ALL",
  },
  {
    id: "INH.SPOUSE_DEDUCTION",
    citation: "상증법 §19",
    keywords: ["배우자", "30억원", "5억원", "배우자상속재산분할기한"],
  },
  {
    id: "INH.LUMP_SUM",
    citation: "상증법 §21",
    keywords: ["5억원"],
  },
  {
    id: "INH.FINANCIAL_DEDUCTION",
    citation: "상증법 §22",
    keywords: ["금융재산", "2억원"],
  },
  {
    id: "INH.COHABIT_DEDUCTION",
    citation: "상증법 §23의2",
    keywords: ["동거주택"],
  },
  {
    id: "INH.TAX_RATE",
    citation: "상증법 §26",
    keywords: ["상속세", "세율"],
  },
  {
    id: "INH.GENERATION_SKIP",
    citation: "상증법 §27",
    keywords: ["세대를 건너", "100분의 30"],
  },

  // ── 증여세 ────────────────────────────────────────────────────────
  {
    id: "GIFT.GIFT_DEDUCTION",
    citation: "상증법 §53",
    keywords: ["배우자", "6억원", "5천만원", "직계존속", "4촌 이내의 혈족, 3촌 이내의 인척"],
  },
  {
    id: "GIFT.MARRIAGE_DEDUCTION",
    citation: "상증법 §53의2",
    keywords: ["혼인", "출산", "1억원"],
  },
  {
    id: "GIFT.GENERATION_SKIP",
    citation: "상증법 §57",
    keywords: ["직계비속", "100분의 30"],
  },

  // ── 종합부동산세 ───────────────────────────────────────────────────
  {
    id: "COMPREHENSIVE.BASIC_DEDUCTION_ONE_HOUSE",
    citation: "종합부동산세법 제8조제1항 제1호 (12억)",
    keywords: ["1세대 1주택자", "12억원"],
  },
  {
    id: "COMPREHENSIVE.BASIC_DEDUCTION_GENERAL",
    citation: "종합부동산세법 제8조제1항 제3호 (9억)",
    keywords: ["9억원"],
  },
  {
    id: "COMPREHENSIVE.TAX_RATE",
    citation: "종합부동산세법 §9①",
    keywords: ["세율", "주택", "2주택 이하"],
  },
  {
    id: "COMPREHENSIVE.ONE_HOUSE_SENIOR_CREDIT",
    citation: "종합부동산세법 §9⑥",
    keywords: ["60세", "공제율", "1세대 1주택자"],
  },
  {
    id: "COMPREHENSIVE.ONE_HOUSE_LONG_TERM_CREDIT",
    citation: "종합부동산세법 §9⑧",
    keywords: ["5년 이상", "공제율", "1세대 1주택자"],
  },
  {
    id: "COMPREHENSIVE.TAX_CAP_GENERAL",
    citation: "종합부동산세법 제10조 (150%)",
    keywords: ["100분의 150"],
    forbiddenKeywords: ["100분의 300"],
  },

  // ── 재산세 ────────────────────────────────────────────────────────
  {
    id: "PROPERTY.TAX_RATE",
    citation: "지방세법 §111",
    keywords: ["재산세", "표준세율"],
  },
  {
    id: "PROPERTY.ONE_HOUSE_SPECIAL",
    citation: "지방세법 §111의2",
    keywords: ["1세대 1주택", "9억원"],
  },
  {
    id: "PROPERTY.BUILDING_LUXURY_RATE",
    citation: "지방세법 §111①2호 가목",
    keywords: ["골프장", "고급오락장", "1천분의 40"],
  },
  {
    id: "PROPERTY.BUILDING_FACTORY_RATE",
    citation: "지방세법 §111①2호 나목",
    keywords: ["공장", "1천분의 5"],
  },
  {
    id: "PROPERTY.BUILDING_GENERAL_RATE",
    citation: "지방세법 §111①2호 다목",
    keywords: ["1천분의 2.5"],
  },
  {
    id: "PROPERTY.TAX_CAP",
    citation: "지방세법 §122",
    // RO2612 prop-122-urban-cap — 비주택 도시지역분도 본세와 각각 상한(괄호 「각각의 세액」). KoreanLaw 2026.7.1. 시행본 실독(2026-12-08).
    keywords: ["세 부담", "100분의 150", "제112조제1항 각 호 및 같은 조 제2항에 따른 각각의 세액을 말한다"],  // 조문: "세 부담의 상한" (띄어쓰기)
  },

  // ── 취득세 ────────────────────────────────────────────────────────
  {
    id: "ACQUISITION.BASIC_RATE",
    citation: "지방세법 §11",
    keywords: ["취득세", "표준세율"],
  },
  {
    id: "ACQUISITION.SURCHARGE",
    citation: "지방세법 §13",
    keywords: ["중과기준세율"],
  },
  {
    id: "ACQUISITION.CORP_SURCHARGE",
    citation: "지방세법 §13의2",
    keywords: ["법인", "주택", "중과"],
  },
  {
    id: "ACQUISITION.FIRST_HOME_REDUCTION",
    citation: "지방세특례제한법 §36의3",
    // 현행(법률 제22178호, 2027.1.1. 시행) 실독 2027-01-01 — 기한(`FIRST_HOME_UNTIL`)·국민·거주 목적 요건 고지의 근거.
    // 연장·개정되면 여기서 깨진다.
    keywords: [
      "12억원 이하인 주택등을 유상거래(부담부증여는 제외한다)로 취득하는 경우",
      "2028년 12월 31일까지 지방세를 감면",
      "본인(대한민국 국민으로 한정한다)",
      "본인이 거주할 목적으로",
      "준주택 중 오피스텔",
    ],
    keywordMode: "ALL",
  },
];

/**
 * 전체 검증 매니페스트 = 핵심 43건 + 세목별 KoreanLaw 실측 추가분.
 * legal-codes가 인용하는 조문을 전수 검증 대상으로 포함한다.
 */
export const VERIFICATION_MANIFEST: VerificationRule[] = [
  ...BASE_MANIFEST,
  ...TRANSFER_ADDITIONS,
  ...TRANSFER_DECREE_ADDITIONS,
  ...TRANSFER_DECREE_OVERSEAS_ADDITIONS,
  ...TRANSFER_DECREE_SURCHARGE_ADDITIONS,
  ...TRANSFER_DECREE_NBL_HO_ADDITIONS,
  ...TRANSFER_DECREE_UNSOLD98_ADDITIONS,
  ...TRANSFER_GIFT_RESALE_101_ADDITIONS,
  ...TRANSFER_RELATED_PRICE_ADDITIONS,
  ...TRANSFER_FACILITY_RIGHT_ADDITIONS,
  ...TRANSFER_NEW_HOUSING_ADDITIONS,
  ...TRANSFER_NEW_HOUSING_994_5_ADDITIONS,
  ...TRANSFER_FOREIGN_REALESTATE_ADDITIONS,
  ...TRANSFER_EXIT_2027_ADDITIONS,
  ...TRANSFER_AMENDMENT_2027_ADDITIONS,
  ...TRANSFER_FARMLAND_REORG_ADDITIONS,
  ...TRANSFER_INHERITANCE_INCIDENTAL_ADDITIONS,
  ...INHERITANCE_ADDITIONS,
  ...INHERITANCE_CAPITAL_2027_ADDITIONS,
  ...INHERITANCE_FAMILY_BUSINESS_2027_ADDITIONS,
  ...INHERITANCE_ANNOUNCED_2027_ADDITIONS,
  ...INHERITANCE_DECREE_ADDITIONS,
  ...INHERITANCE_POSTMGMT_ADDITIONS,
  ...LOCAL_ADDITIONS,
  ...LOCAL_DECREE_ADDITIONS,
  ...LOCAL_VETERAN_CALAMITY_ADDITIONS,
  ...LOCAL_MERGER_ADDITIONS,
  ...LOCAL_HOUSE_LAND_ADDITIONS,
  ...LOCAL_RULE_ADDITIONS,
  ...LOCAL_REGIONAL_HOUSING_ADDITIONS,
  ...LOCAL_BUSINESS_ADDITIONS,
  ...LOCAL_URBAN_REDEV_ADDITIONS,
  ...LOCAL_NON_REALTY_ADDITIONS,
  ...COMPREHENSIVE_ADDITIONS,
  ...COMMON_ADDITIONS,
];
