/**
 * §45의3 일감몰아주기 — ⑫ 서버측 cross-field 검증(소유 그래프·⑭2호·4호).
 *
 * `gift-deemed-input.ts`(718줄)의 superRefine에서 호출한다 — 줄 수 때문에 새 파일로 분리했다(800줄 정책).
 * 그래프 정합은 ⑧(클라이언트)과 **같은 함수**(`validateOwnershipGraph` + `formatGraphError`)다 — 같은 입력이 두 층에서
 * 다르게 판정되지 않는다. ⑭2호·4호 술어도 ⑧(`gift-deemed-validate-phase3.ts` R-6)의 거울이다.
 */
import { z } from "zod";
import { validateOwnershipGraph } from "@/lib/tax-engine/gift-deemed/related-corp-ownership-graph";
import { formatGraphError } from "@/lib/tax-engine/gift-deemed/related-corp-graph-errors";
import { isRcSec14Candidate } from "@/lib/tax-engine/gift-deemed/related-corp-helpers";
import type { RelatedCorpInput } from "@/lib/tax-engine/gift-deemed/types";

export function refineRelatedCorpGraph(
  data: Pick<RelatedCorpInput, "shareholders" | "intermediaryCorps" | "salesPartners">,
  ctx: z.RefinementCtx,
): void {
  const nodes = data.intermediaryCorps ?? [];
  const graphError = validateOwnershipGraph(nodes, data.shareholders ?? []);
  if (graphError) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["intermediaryCorps", ...(graphError.nodeIndexes.length > 0 ? [graphError.nodeIndexes[0]] : [])],
      message: formatGraphError(graphError, (i) => `간접출자법인 ${i + 1}번`),
    });
  }
  const nodeIds = new Set(nodes.map((n) => n.corpShareholderId));
  (data.salesPartners ?? []).forEach((p, i) => {
    for (const [key, clause] of [["sec14n2", 2], ["sec14n4", 4]] as const) {
      const link = p[key];
      if (!link) continue;
      const bad = (message: string) =>
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["salesPartners", i, key], message: `매출처 ${i + 1}: ⑭${clause}호 ${message}` });
      // ⑭ 본문 「제10항 각 호의 어느 하나에 해당하지 아니하는 경우」 — ⑩ 전액 호를 고른 매출처에는 2·4호를 보낼 수 없다(④가 이미 막는다).
      // ⑩3호만 고른 매출처는 잔여 매출에 ⑭를 적용한다(재산세제과-228) — ④·⑧·엔진과 같은 단일 술어
      if (!isRcSec14Candidate({ isRelated: true, exclusionTypes: p.exclusionTypes })) bad("는 과세제외유형(⑩ 전액 호)을 고른 매출처에 적용할 수 없습니다");
      if (!p.isRelated) bad("는 특수관계법인 매출처에만 적용됩니다");
      if (!nodeIds.has(link.viaCorpShareholderId)) bad("의 선택 법인이 간접출자법인 목록에 없습니다");
      if (link.stakeInPartner.numer <= 0) bad("의 주식보유비율이 필요합니다 — 0%로는 과세제외매출액을 산출할 수 없습니다");
      if (link.stakeInPartner.numer > link.stakeInPartner.denom) bad("의 주식보유비율은 100%를 넘을 수 없습니다");
      if (p.intermediaryCorpShareholderId && p.intermediaryCorpShareholderId === link.viaCorpShareholderId)
        bad("에서 이 매출처 자신을 지주회사·간접출자법인으로 고를 수 없습니다");
    }
  });
}
