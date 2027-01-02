/**
 * 검증 매니페스트 추가분 — 국외전출세 2027.1.1. 개정(소득세법 §118의9·§118의11, 시행령 §178의8·§178의9, 지방세법 §103의3)
 *
 * 상수: `STOCK_EXIT_TAX_2027.*` (`legal-codes/stock-exit-tax-2027.ts`).
 *
 * 2027.1.1. 시행 문언이다(소득세법 부칙 제21221호 제1조 2호 · 시행령 제36129호 · 지방세법 제21308호). 시행 전에는 공포본과 대조했고,
 * 시행 후 시행본(enforced) 대조로 되돌렸다(계획서 PR-8).
 *
 * 키워드는 KoreanLaw MCP로 **2027.1.1. 시행본**을 조회한 본문(2026-11-27)에서 verbatim으로 뽑았다.
 *   · 소득세법: `get_law_text(lawId=001565, efYd=20270101)` — 본문에 `<개정 2025.12.23>` 표시 확인
 *   · 시행령: `lawId=003956, efYd=20270101` → MST 283631(공포 제36129호)로 폴백됨. MST 290841을 efYd 없이
 *     조회해도 같은 개정 문언이 나오지만, 종전/개정 판정은 `efYd`만 믿는다.
 *   · 지방세법: `lawId=001649, efYd=20270101`
 * 부칙(소득세법 제21221호 제1조 2호·제8조)은 조문 API 대상이 아니라 규칙이 없다 — `legal-codes` 상수만 둔다.
 *
 * 계획서: docs/02-design/features/stock-transfer-exit-tax-2027.engine.plan.md §6
 */

import type { VerificationRule } from "../verifier-types";

export const TRANSFER_EXIT_2027_ADDITIONS: VerificationRule[] = [
  {
    // STOCK_EXIT_TAX.SECTION_118_17_5_REENTRY_ACQ_PRICE — 법률 제22151호 신설(2027.1.1. 이후 재입국분)
    id: "TRANSFER.EXIT_TAX_REENTRY_ACQ_PRICE",
    citation: "소득세법 §118의17 ⑤",
    keywords: [
      "출국일부터 5년 후에 국내에 다시 입국한 거주자가",
      "주식등의 양도가액과 같거나 높은 경우에는 제97조제1항에도 불구하고",
      "양도가액을 취득가액으로 한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_2027_SCOPE",
    citation: "소득세법 §118의9",
    keywords: [
      "제94조제1항제3호가목부터 다목까지",
      "국외전출자 주식등",
      "제94조제1항제3호다목에 해당하는 주식등은 제외한다",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_2027_RATE",
    citation: "소득세법 §118의11",
    keywords: [
      "다음 각 호의 세율을 적용",
      "제94조제1항제3호다목에 따른 주식등",
      "중소기업의 주식등",
      "양도소득과세표준의 100분의 10",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.EXIT_2027_FOREIGN_EXCLUSION",
    citation: "소득세법 시행령 §178의8 ②",
    keywords: [
      "양도가액의 합계가 5억원 이하인 것",
      "100분의 80 이상의 기간 동안 국내에서 근로를 제공한 사람",
      "20세가 되는 날과 그 이전 기간을 말한다",
      "근로를 제공하기 시작한 날 전에 취득한 것",
    ],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.EXIT_2027_FOREIGN_VALUE",
    citation: "소득세법 시행령 §178의9 ②",
    keywords: ["국외주식등: 제178조의3에 따라 산정한 시가"],
    keywordMode: "ALL",
  },
  {
    // PR-7a — §118의14① 비거주자 세액공제 대상 판정(종목 발행 법인). 현행(enforced) 조문이라 basis 없음.
    id: "TRANSFER.EXIT_TAX_2027_NONRESIDENT_SOURCE_119_11",
    citation: "소득세법 §119",
    keywords: [
      "국내원천 유가증권양도소득",
      "내국법인이 발행한 주식 또는 출자지분과 그 밖의 유가증권",
      "외국법인이 발행한 주식 또는 출자지분(증권시장에 상장된 것만 해당한다)",
    ],
    keywordMode: "ALL",
  },
  {
    // 종전 문언은 「국내주식 등」이라 아래 키워드(「주식 등」 앞에 「국내」 없음)가 개정본만 구분한다.
    id: "LOCAL.EXIT_TAX_2027_VALUATION_GAIN_RATE",
    citation: "지방세법 §103의3 ⑧",
    keywords: ["양도소득으로 보는 주식 등의 평가이익"],
    keywordMode: "ALL",
  },
  {
    // STOCK_EXIT_TAX_2027.LOCAL_CREDIT_167_2 — 2호·혼합 지방소득세의 경정 공제 10%(ST-67). 현행 조문이라 basis 없음.
    // 적용기한(부칙)은 조문 API 대상이 아니다.
    id: "LOCAL.EXIT_TAX_LOCAL_CREDIT_167_2",
    citation: "지방세특례제한법 §167의2 ①",
    keywords: ["100분의 10에 해당하는 개인지방소득세를 공제ㆍ감면한다"],
    keywordMode: "ALL",
  },
  // ── 아래는 2027 개정분이 아닌 조문 (ST-68 납부유예 사유 · ST-73 경정청구 기한) ──
  {
    id: "TRANSFER.EXIT_TAX_DEFERRAL_TERM",
    citation: "소득세법 §118의16 ②",
    // 「이하 이 절에서 같다」 — §118의17①⑤의 「5년」도 유학이면 10년인 근거
    keywords: ["국외전출자의 국외유학 등 대통령령으로 정하는 사유에 해당하는 경우에는 10년으로 한다", "이하 이 절에서 같다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER.EXIT_TAX_CORRECTION_CLAIM_TERM",
    citation: "소득세법 §118의15 ⑤",
    keywords: ["국외전출자 주식등을 실제 양도한 날부터 2년 이내에"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.EXIT_TAX_DEFERRAL_REQUIREMENTS",
    citation: "소득세법 시행령 §178의12 ①",
    keywords: ["다음 각 호의 요건을 모두 갖춘 경우", "납세담보를 제공할 것", "납세관리인을 납세지 관할 세무서장에게 신고할 것"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.EXIT_TAX_DEFERRAL_STUDY_ABROAD",
    citation: "소득세법 시행령 §178의12 ②",
    keywords: ["「국외유학에 관한 규정」 제2조제1호에 따른 유학을 말한다"],
    keywordMode: "ALL",
  },
  {
    id: "TRANSFER_DECREE.EXIT_TAX_CORRECTION_CLAIM_ATTACH",
    citation: "소득세법 시행령 §178의11 ④",
    keywords: ["경정청구서에 제178조의10에 따른 세액공제신청서를 첨부하여"],
    keywordMode: "ALL",
  },
  {
    id: "ETC.STUDY_ABROAD_REG_2_DEFINITION",
    citation: "국외유학에 관한 규정 §2",
    keywords: ["6월이상의 기간에 걸쳐 수학하거나 학문ㆍ기술을 연구 또는 연수하는 것"],
    keywordMode: "ALL",
  },
];
