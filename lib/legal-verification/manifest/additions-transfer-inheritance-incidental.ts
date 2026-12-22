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
  {
    /** 상수 `TRANSFER.ACQ_PURCHASE_INCIDENTAL_COST` — 매입 자산 취득가액의 부대비용 가산(§89①1호). KoreanLaw 현행(시행 2026-12-03) 2026-12-22 실독. */
    id: "TRANSFER_DECREE.PURCHASE_INCIDENTAL_COST",
    citation: "소득세법 시행령 §89",
    keywords: ["타인으로부터 매입한 자산은 매입가액에 취득세ㆍ등록면허세 기타 부대비용을 가산한 금액"],
    keywordMode: "ALL",
  },
  {
    /** 상수 `TRANSFER.ACQ_PURCHASE_INCIDENTAL_COST` — §163①1호가 §89①을 준용(취득에 든 실지거래가액). 2026-12-22 실독. */
    id: "TRANSFER_DECREE.PURCHASE_INCIDENTAL_COST_163",
    citation: "소득세법 시행령 §163",
    keywords: ["제89조제1항 및 제3항을 준용하여 계산한 취득원가에 상당하는 가액"],
    keywordMode: "ALL",
  },
];
