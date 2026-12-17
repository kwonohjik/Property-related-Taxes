"use client";

/**
 * LegacyGenerationSkipCard — 옛 이력에 남은 세대생략 할증 전역 입력 안내·지우기 (사용자 결정 2026-12-18 A안)
 *
 * 차단 술어·문구는 lib/calc/inheritance-legacy-generation-skip.ts — 1단계 단계 오류·계산 직전 폼 검사와 같다.
 * 지우기는 사용자가 누를 때만(자동으로 지우면 할증이 조용히 사라진다).
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { hasLegacyGlobalGenerationSkip } from "@/lib/calc/inheritance-legacy-generation-skip";
import { LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE } from "@/lib/calc/inheritance-legacy-generation-skip";
import { CLEARED_LEGACY_GENERATION_SKIP } from "@/lib/calc/inheritance-legacy-generation-skip";
import type { LegacyGenerationSkipFields } from "@/lib/calc/inheritance-legacy-generation-skip";

interface Props {
  form: LegacyGenerationSkipFields;
  onClear: (patch: LegacyGenerationSkipFields) => void;
}

export function LegacyGenerationSkipCard({ form, onClear }: Props) {
  if (!hasLegacyGlobalGenerationSkip(form)) return null;
  const amount = parseAmount(form.generationSkipAssetAmount);
  return (
    <div data-testid="legacy-global-genskip-card">
      <ToneCard tone="rose" title="옛 이력의 세대생략 할증 입력">
        <p className="text-xs">{LEGACY_GLOBAL_GENERATION_SKIP_MESSAGE}</p>
        <p data-testid="legacy-global-genskip-values" className="mt-1 text-xs">
          옛 입력값: 세대생략 상속재산 {amount > 0 ? `${formatKRW(amount)}원` : "입력 없음(산출세액 전액 할증)"} · 미성년{" "}
          {form.isMinorHeir ? "예" : "아니오"}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          data-testid="legacy-global-genskip-clear"
          onClick={() => onClear(CLEARED_LEGACY_GENERATION_SKIP)}
        >
          옛 입력 지우기
        </Button>
      </ToneCard>
    </div>
  );
}
