import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { natHousingResultLines, type NatHousingLinesInput } from "@/lib/print/acquisition-nat-housing-lines";

/**
 * 농특세 서민주택 판정 상세 — 농어촌특별세법 §4 9호·11호 · 시행령 §4⑤ (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §7.4)
 * 일부만 서민주택(partial)일 때만 그린다. 값은 엔진 echo 그대로이며 화면이 세액을 다시 계산하지 않는다.
 */
export function NatHousingDetailCard({ result }: { result: NatHousingLinesInput }) {
  const lines = natHousingResultLines(result);
  if (!lines) return null;
  return (
    <div data-testid="nat-housing-detail">
      <ToneCard tone="violet" title="농특세 서민주택 판정 (농어촌특별세법 시행령 §4⑤)" bodyClassName="space-y-1 text-sm">
        <div className="space-y-1 text-xs text-muted-foreground">
          <p data-testid="nat-housing-detail-verdict" className="text-foreground">{lines.verdict}</p>
          {lines.formulas.map((f, i) => (
            <p key={i} data-testid="nat-housing-detail-formula"><FormulaText value={f} /></p>
          ))}
          {lines.notices.map((w, i) => (
            <p key={i} data-testid="nat-housing-detail-notice" className="text-amber-700 dark:text-amber-400">• {w}</p>
          ))}
          <p>근거: {lines.legalBasis}</p>
        </div>
      </ToneCard>
    </div>
  );
}
