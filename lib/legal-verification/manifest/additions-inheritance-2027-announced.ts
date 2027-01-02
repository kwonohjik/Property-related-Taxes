/**
 * 검증 매니페스트 추가분 — 상증법 법률 제22150호(2026.12.22.) 중 시행 전이지만 선반영한 조문.
 * 키워드는 MST 292827 본문 실독(2027-01-02). 시행일이 지나면 basis·announcedMst를 지운다
 * (§72의2 2027.7.1. · 그 밖은 2028.1.1.).
 */
import type { VerificationRule } from "../verifier-types";

export const INHERITANCE_ANNOUNCED_2027_ADDITIONS: VerificationRule[] = [
  {
    id: "INH.DEFERRAL_RECAPTURE_AMENDMENT_2027",
    citation: "상증법 §72의2③",
    basis: "announced",
    announcedMst: "292827",
    keywords: [
      "상속개시일부터 10년(피상속인의 경영기간이 20년 이상 30년 미만인 경우에는 30년에서 피상속인의 경영 연수를 뺀 기간을 더한다",
      "제6항에 따른 납부유예에 관하여는 제2항부터 제5항까지의 규정(제3항제4호는 제외한다)을 준용한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "INH.LISTED_STOCK_NAV_FLOOR_2028",
    citation: "상증법 §63④",
    basis: "announced",
    announcedMst: "292827",
    keywords: ["계산한 순자산가치에 100분의 80을 곱한 금액보다 낮은 경우"],
    keywordMode: "ALL",
  },
  {
    id: "GIFT.BARGAIN_EXCLUSION_LISTED_2028",
    citation: "상증법 §35③2호",
    basis: "announced",
    announcedMst: "292827",
    keywords: ["제63조제4항에 따른 평가방법이 적용되는 상장주식을 양수 또는 양도한 경우"],
    keywordMode: "ALL",
  },
  {
    id: "INH.PAYMENT_IN_KIND_LISTED_2028",
    citation: "상증법 §73②",
    basis: "announced",
    announcedMst: "292827",
    keywords: ["제63조제4항 본문의 평가방법이 적용되는 상장주식이 있는 경우"],
    keywordMode: "ALL",
  },
  {
    id: "INH.DEPOSIT_CLAUSE_2028",
    citation: "상증법 §63 ⑦",
    basis: "announced",
    announcedMst: "292827",
    keywords: ["예금ㆍ저금ㆍ적금 등의 평가는 평가기준일 현재 예입(預入) 총액과"],
    keywordMode: "ALL",
  },
];
