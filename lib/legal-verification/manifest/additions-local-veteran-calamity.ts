/**
 * 검증 매니페스트 추가분 — 지방세특례제한법 §29①(국가유공자 등 대부금)·§92(천재지변 등 피해)
 * KoreanLaw MCP 현행 본문(2026.6.2. 시행본 MST 286607) 실독 2026-12-18. 키워드는 법문 verbatim.
 * 일몰 「2029년 12월 31일까지 면제한다」(2027.1.1. 시행본 MST 294285)는 연장 개정 감지용으로 일부러 넣는다(연장되면 이 검증이 깨져 상수를 재확인한다).
 * §177의2①2호·§180·농특세령 §4는 기존 등록분(additions-local*.ts)이 다룬다.
 */
import type { VerificationRule } from "../verifier-types";

export const LOCAL_VETERAN_CALAMITY_ADDITIONS: VerificationRule[] = [
  {
    id: "LOCAL_SPECIAL.VETERAN_LOAN_29_1",
    citation: "지방세특례제한법 §29",
    keywords: [
      "따른 대부금을 받은 사람이 취득(부동산 취득일부터 60일 이내에 대부금을 수령하는 경우를 포함한다)하는 다음 각 호의 부동산에 대해서는 취득세를 2029년 12월 31일까지 면제한다",
      "전용면적 85제곱미터 이하인 주택(대부금을 초과하는 부분을 포함한다)",
      "제1호 외의 부동산(대부금을 초과하는 부분은 제외한다)",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.CALAMITY_92_1",
    citation: "지방세특례제한법 §92",
    keywords: [
      "천재지변, 그 밖의 불가항력으로 멸실 또는 파손된 건축물ㆍ선박ㆍ자동차 및 기계장비를 그 멸실일 또는 파손일부터 2년 이내에",
      "복구를 위하여 건축물을 건축 또는 개수하는 경우",
      "건축물ㆍ선박ㆍ자동차 및 기계장비를 대체취득하는 경우",
      "새로 취득한 건축물의 연면적이 종전의 건축물의 연면적을 초과하거나",
      "그 초과부분에 대해서는 취득세를 부과한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_SPECIAL.CALAMITY_92_5",
    citation: "지방세특례제한법 §92",
    keywords: [
      "특별재난지역의 선포와 관련된 재난으로 인하여 사망한 자",
      "사망자의 부모, 배우자 및 자녀(이하 이 항에서 \"유족\"이라 한다)",
      "당해 재난으로 인한 사망자 소유의 부동산등(「지방세법」 제7조에 따른 부동산등을 말한다)을 상속으로 취득하는 경우로 한정한다",
    ],
    keywordMode: "ALL",
  },
  {
    // §177의2①2호 — 최소납부 제외 목록의 「제29조」·「제92조」 (ACQUISITION_VETERAN_CALAMITY.MIN_TAX_EXCLUDED_177_2)
    id: "LOCAL_SPECIAL.MIN_TAX_EXCLUDES_29_92",
    citation: "지방세특례제한법 §177의2",
    keywords: ["제20조제1항제1호, 제29조, 제30조제3항", "제85조의2제1항제4호ㆍ제5호 및 제92조에 따른 감면"],
    keywordMode: "ALL",
  },
];
