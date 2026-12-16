import type { ReplacementDetail } from "@/lib/tax-engine/types/acquisition-replacement.types";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";

const won = (n: number) => n.toLocaleString("ko-KR");
const AMOUNT_CLS = "text-right font-mono tabular-nums whitespace-nowrap";

/**
 * 토지수용 등 대체취득 취득세 면제 상세 — 지특법 §73 · 영 §34
 * `replacementDetail`(엔진 `assessReplacementReduction`)을 그대로 보여준다. 산식 문장은 엔진이 한국어로 만든다.
 */
export function ReplacementReductionDetailCard({ detail, applied }: { detail: ReplacementDetail; applied: boolean }) {
  return (
    <div data-testid="replacement-reduction-detail" className="rounded-lg border border-violet-200 bg-violet-50/30 p-3 text-sm dark:border-violet-800 dark:bg-violet-950/40">
      <p className="font-semibold text-violet-800 mb-1 dark:text-violet-200">토지수용 등 대체취득 면제 (지특법 §73)</p>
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
            {!applied && (
              <p data-testid="replacement-not-applied" className="text-amber-700 dark:text-amber-300">
                요건은 충족하지만 지방세특례제한법 §180에 따라 감면세액이 더 큰 다른 감면 1건이 적용되어 이 면제는 적용되지 않았습니다.
              </p>
            )}
            <div className="flex justify-between border-t pt-1 mt-1 text-foreground">
              <span>{applied ? "면제 취득세" : "면제 취득세(미적용)"}</span>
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
          </>
        ) : (
          <>
            <p className="text-amber-700 dark:text-amber-300">요건 미충족 — 감면 미적용</p>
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
    </div>
  );
}
