/**
 * 검증 매니페스트 추가분 — 소득세법 시행령 §153③ 본문 괄호 (농지소재지 — 행정구역 개편 전 연접 인정)
 *
 * 상수: `NBL.FARMLAND_RESIDENCE_REORG` (`legal-codes/transfer-nbl.ts`). 구현: `lib/geo/admin-reorg-adjacency.ts`.
 * 계획서: docs/00-pm/nbl-farmland-admin-reorg-adjacency.plan.md
 *
 * 키워드는 KoreanLaw MCP 현행 본문(2026-12-14, 시행 2026-12-03)의 verbatim — 법문은 「경작개시 당시」이고
 * 집행기준 104의3-168의8-4는 「취득당시」라 쓴다(구현은 법문 기준).
 */

import type { VerificationRule } from "../verifier-types";

export const TRANSFER_FARMLAND_REORG_ADDITIONS: VerificationRule[] = [
  {
    id: "TRANSFER_DECREE.FARMLAND_RESIDENCE_REORG",
    citation: "소득세법 시행령 §153",
    keywords: [
      "경작개시 당시에는 당해 지역에 해당하였으나",
      "행정구역의 개편 등으로 이에 해당하지 아니하게 된 지역을 포함한다",
    ],
    keywordMode: "ALL",
  },
];
