/**
 * 검증 매니페스트 추가분 — 소득세법 시행령 §89①3호 (상속·증여 자산 취득가액의 취득세 등 부대비용 가산)
 *
 * 상수: `TRANSFER.INHERITED_INCIDENTAL_COST` (`legal-codes/transfer.ts`). 구현: `lib/tax-engine/inheritance-acquisition-price.ts`
 * (`incidentalCost`). 계획서: docs/00-pm/mokdong-share-followups.plan.md §1·§7.
 *
 * 키워드는 KoreanLaw MCP 현행 본문(2026-12-22 조회, 시행 2026-12-03)의 verbatim.
 */

import type { VerificationRule } from "../verifier-types";

export const TRANSFER_INHERITANCE_INCIDENTAL_ADDITIONS: VerificationRule[] = [
  {
    id: "TRANSFER_DECREE.INHERITED_INCIDENTAL_COST",
    citation: "소득세법 시행령 §89",
    keywords: [
      "제1호 및 제2호의 자산 외의 자산은 해당 자산의 취득 당시의",
      "시가에 취득세ㆍ등록면허세 기타 부대비용을 가산한 금액",
    ],
    keywordMode: "ALL",
  },
];
