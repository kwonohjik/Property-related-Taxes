/**
 * 검증 목록 — 재개발 시행자 협의·수용·매도청구 취득 감면(지특법 §74⑥ · 법률 제22178호)과 수용재결 취득의 원시취득 제외(지방세법 §6)
 * KoreanLaw 2027.1.1. 시행본 실독 2027-01-01. (§74④⑤는 `additions-local.ts`)
 */
import type { VerificationRule } from "../verifier-types";

export const LOCAL_URBAN_REDEV_ADDITIONS: VerificationRule[] = [
  {
    id: "LOCAL_SPECIAL.URBAN_REDEV_74_6",
    citation: "지방세특례제한법 §74",
    keywords: [
      "수용재결 또는 매도청구소송을 통하여 취득하는 부동산에 대해서는 다음 각 호의 구분에 따라 취득세를 감면한다",
      "2027년 1월 1일부터 2027년 12월 31일까지 취득하는 부동산에 대해서는 취득세의 100분의 100을 감면한다",
      "2028년 1월 1일부터 2028년 12월 31일까지 취득하는 부동산에 대해서는 취득세의 100분의 75를 감면한다",
      "2029년 1월 1일부터 2029년 12월 31일까지 취득하는 부동산에 대해서는 취득세의 100분의 50을 감면한다",
      "그 취득일부터 2년 이내에 착공하지 아니하는 경우에는 감면된 취득세를 추징한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "LOCAL_TAX.ACQUISITION_DEF_6_1",
    citation: "지방세법 §6",
    keywords: ["원시취득(수용재결로 취득한 경우 등 과세대상이 이미 존재하는 상태에서 취득하는 경우는 제외한다)"],
    keywordMode: "ALL",
  },
];
