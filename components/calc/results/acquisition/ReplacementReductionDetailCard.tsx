import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { ReplacementDetail } from "@/lib/tax-engine/types/acquisition-replacement.types";
import type { StackedReduction } from "@/lib/tax-engine/types/acquisition-replacement.types";
import { ACQUISITION_REPLACEMENT } from "@/lib/tax-engine/legal-codes";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

const won = (n: number) => n.toLocaleString("ko-KR");
const AMOUNT_CLS = "text-right font-mono tabular-nums whitespace-nowrap";

/**
 * 토지수용 등 대체취득 취득세 면제 상세 — 지특법 §73 · 영 §34
 * `replacementDetail`(엔진 `assessReplacementReduction`)을 그대로 보여준다. 산식 문장은 엔진이 한국어로 만든다.
 * 성립하면 항상 적용된다 — 다른 감면은 §180 단서로 함께 적용(`stacked`: §73 면제 뒤 남은 초과액 세액에 적용한 1건).
 */
export function ReplacementReductionDetailCard({ detail, stacked }: { detail: ReplacementDetail; stacked?: StackedReduction }) {
  return (
    <div data-testid="replacement-reduction-detail">
      <ToneCard tone="violet" title="토지수용 등 대체취득 면제 (지특법 §73)" bodyClassName="space-y-1 text-sm">
      <div className="space-y-1 text-muted-foreground text-xs">
        {detail.isEligible ? (
          <>
            {detail.path === "repurchase" ? <p>구분: 환매권 행사 매수(§73③) — 취득세 전액 면제</p> : <p>구분: 대체취득(§73①)</p>}
            {detail.deadline && <p>대체취득 기한: {detail.deadline}</p>}
            {detail.formula && <p>산식: <FormulaText value={detail.formula} /></p>}
            {detail.excessTax !== undefined && (
              <div className="flex justify-between">
                <span>초과액에 부과하는 취득세</span>
                <span className={AMOUNT_CLS}>{won(detail.excessTax)}원</span>
              </div>
            )}
            <div className="flex justify-between border-t pt-1 mt-1 text-foreground">
              <span>면제 취득세</span>
              <span className={AMOUNT_CLS}>{won(detail.amount)}원</span>
            </div>
            {detail.localEducationTaxReduction > 0 && (
              <div className="flex justify-between">
                <span>면제되는 지방교육세</span>
                <span className={AMOUNT_CLS}>{won(detail.localEducationTaxReduction)}원</span>
              </div>
            )}
            {detail.ruralSpecialTaxReduction > 0 && (
              <div className="flex justify-between">
                <span>줄어드는 농어촌특별세(본세분)</span>
                <span className={AMOUNT_CLS}>{won(detail.ruralSpecialTaxReduction)}원</span>
              </div>
            )}
            {stacked && (
              <div data-testid="replacement-stacked" className="mt-1 space-y-1 border-t pt-1">
                <p className="text-foreground">
                  함께 적용된 다른 감면 — {stacked.label} ({ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서)
                </p>
                <p>§73 면제 뒤 남은 초과액 세액 {won(stacked.remainingTax)}원에 적용합니다.</p>
                {stacked.formula && <p>산식: <FormulaText value={stacked.formula} /></p>}
                <div className="flex justify-between text-foreground">
                  <span>{stacked.label} 취득세 감면</span>
                  <span className={AMOUNT_CLS}>{won(stacked.amount)}원</span>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-amber-700 dark:text-amber-300">{notAppliedHeading(detail.ineligibleReasons)}</p>
            {detail.ineligibleReasons.map((r, i) => (
              <p key={i}>• {r}</p>
            ))}
          </>
        )}
        {detail.warnings.map((w, i) => (
          <p key={i} className="text-amber-700 dark:text-amber-400">• {w}</p>
        ))}
        {detail.legalBasis.length > 0 && <p>근거: {detail.legalBasis.join(" · ")}</p>}
      </div>
      </ToneCard>
    </div>
  );
}
