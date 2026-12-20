import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { PrivateRentalDetail } from "@/lib/tax-engine/types/acquisition-rental.types";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import type { RentalReductionPath, RentalReductionTier } from "@/lib/tax-engine/types/acquisition-rental.types";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

const won = (n: number) => n.toLocaleString("ko-KR");
const AMOUNT_CLS = "text-right font-mono tabular-nums whitespace-nowrap";

const PATH_LABEL: Record<RentalReductionPath, string> = {
  build: "건축(신축)한 임대용 부동산 — 한도 없음",
  presale: "건축주로부터 최초 분양·유상거래로 취득",
  land: "건축할 토지",
};

const TIER_LABEL: Record<RentalReductionTier, string> = {
  exempt: "취득세 면제",
  exempt_min_tax: "면제 대상이나 최소납부로 100분의 85 감면",
  half: "장기임대주택 50% 경감",
  quarter: "장기임대주택 25% 경감",
};

/**
 * 민간임대사업자 취득세 감면 상세 — 지특법 §31①②(~2024.12.31.) · §31의3①②(2025.1.1.~) · §177의2①
 * `privateRentalDetail`(엔진 `assessPrivateRentalReduction`)을 그대로 보여준다. 산식 문장은 엔진이 한국어로 만든다.
 */
export function RentalReductionDetailCard({ detail }: { detail: PrivateRentalDetail }) {
  const sec = detail.provision === "sec31_3" ? "§31의3①②" : "§31①②";
  return (
    <div data-testid="rental-reduction-detail">
      <ToneCard tone="violet" title={<>민간임대사업자 감면 (지특법 {sec})</>} bodyClassName="space-y-1 text-sm">
      <div className="space-y-1 text-muted-foreground text-xs">
        {detail.path && <p>감면 경로: {PATH_LABEL[detail.path]}</p>}
        {detail.isEligible ? (
          <>
            {detail.tier && <p>감면 구분: {TIER_LABEL[detail.tier]}</p>}
            {detail.reductionRate !== undefined && <p>취득세 감면율: {Math.round(detail.reductionRate * 10000) / 100}%</p>}
            {detail.minTaxJudgedTax !== undefined && (
              <p>
                최소납부(§177의2①) 판정: 산출 취득세(1년 이내 동일 소유자·연접 부동산 합산 포함) {won(detail.minTaxJudgedTax)}원 →{" "}
                {detail.minTaxApplied ? "200만원 초과로 100분의 85 감면 적용" : "200만원 이하로 면제 유지"}
              </p>
            )}
            {detail.formula && <p>산식: <FormulaText value={detail.formula} /></p>}
            <div className="flex justify-between border-t pt-1 mt-1 text-foreground">
              <span>감면 취득세</span>
              <span className={AMOUNT_CLS}>{won(detail.amount)}원</span>
            </div>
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
