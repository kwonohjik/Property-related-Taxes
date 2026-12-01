"use client";

/**
 * ⑤ 특수관계인 가격 조정 섹션이 읽는 범위 판정 — 지금 편집 중인 폼(마법사 store)에서 ④와 같은 본문으로 만든다.
 * (`relatedPartyFormScope` — ⑥ 사이드바·⑧ validate와 같은 함수). store에 쓰지 않는 읽기 전용이다 — useEffect 미러링 아님.
 * 단위 테스트가 카드를 store 없이 그려도 기본 폼으로 판정되어 깨지지 않는다.
 */
import { useMemo } from "react";
import { useCalcWizardStore } from "@/lib/stores/calc-wizard-store";
import { relatedPartyFormScope, type RelatedPartyFormScope } from "@/lib/calc/related-party-price-form-scope";

export function useRelatedPartyFormScope(): RelatedPartyFormScope {
  const formData = useCalcWizardStore((s) => s.formData);
  return useMemo(() => relatedPartyFormScope(formData), [formData]);
}
