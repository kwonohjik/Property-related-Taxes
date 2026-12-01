/**
 * 특수관계인 등 고가양도·저가양수 가격 조정 — **폼 단위 범위 판정** (소득세법 §96③ · 소득세법 시행령 §163⑩)
 *
 * 계획서: docs/01-plan/features/related-party-price-adjustment.plan.md §4.2 · §5.1 (PR-4)
 *
 * ## 단일 소스
 * 범위·평가 술어는 `evaluateRelatedPartyPrice`(lib/calc/related-party-price-scope.ts — ⑫ Zod refine·route 치환과 같은 함수) 하나다.
 * 그 함수는 **API 본문 모양**을 받으므로, 폼 쪽은 ④ 변환이 실제로 보내는 본문(`buildTransferTaxRequestBody`)을 그대로 넣는다 —
 * 폼 → 본문 조건을 따로 복제하면(다필지·지분·겸용·재개발 …) 한 곳만 빠져도 「⑧은 통과, ⑫는 차단」 모순이 생긴다.
 * ⑤ 안내 · ⑥ 사이드바 · ⑧ validate가 이 모듈 하나를 쓴다.
 *
 * ## 본문을 만들 수 없는 폼
 * 국외 자산·자산 없음·입력이 덜 끝나 ④가 던지는 폼은 `body: null`이다 — 그 폼은 다른 ⑧ 검사가 먼저 막으므로 조용히 조정 없음으로 둔다.
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { rpCounterpartyOf } from "@/lib/stores/calc-wizard-asset-related-party-price";
import { buildTransferTaxRequestBody } from "./transfer-tax-api";
import {
  evaluateRelatedPartyPrice,
  relatedPartyAcquisitionStructureIssue,
  relatedPartyCommonStructureIssue,
  type RelatedPartyPriceEvaluation,
  type RelatedPartyStructureIssue,
} from "./related-party-price-scope";

export interface RelatedPartyFormScope {
  /** ④가 보내는 본문 — 만들 수 없으면 null */
  body: Record<string, unknown> | null;
  /** 양쪽 공통 구조 범위 밖 사유(양도측은 이것만) — 범위 안이면 null */
  commonIssue: RelatedPartyStructureIssue | null;
  /** 취득측 범위 밖 사유(공통 사유가 먼저) — 범위 안이면 null */
  acquisitionIssue: RelatedPartyStructureIssue | null;
  /** 상대방을 고른 쪽의 평가(⑧·⑥이 읽는다). 둘 다 `none`이면 이슈 없는 빈 평가 */
  evaluation: RelatedPartyPriceEvaluation | null;
}

/** 첫 자산이 어느 쪽이든 상대방을 골랐는가 — 아니면 본문을 만들 필요가 없다(⑥·⑧ 빠른 길). */
export function relatedPartyRequested(form: TransferFormData): boolean {
  const a = form.assets?.[0];
  return !!a && (rpCounterpartyOf(a.rpSaleCounterparty) !== "none" || rpCounterpartyOf(a.rpAcqCounterparty) !== "none");
}

export function relatedPartyFormScope(form: TransferFormData): RelatedPartyFormScope {
  let body: Record<string, unknown> | null = null;
  try {
    body = buildTransferTaxRequestBody(form);
  } catch {
    body = null;
  }
  if (!body) return { body: null, commonIssue: null, acquisitionIssue: null, evaluation: null };
  const commonIssue = relatedPartyCommonStructureIssue(body);
  return {
    body,
    commonIssue,
    acquisitionIssue: commonIssue ?? relatedPartyAcquisitionStructureIssue(body),
    evaluation: evaluateRelatedPartyPrice(body),
  };
}
