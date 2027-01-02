import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { UrbanRedevDetail } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { UrbanRedevClause } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { UrbanRedevRoute } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { StackedReduction } from "@/lib/tax-engine/types/acquisition-replacement.types";
import { ACQUISITION_REPLACEMENT } from "@/lib/tax-engine/legal-codes";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

const won = (n: number) => n.toLocaleString("ko-KR");
const AMOUNT_CLS = "text-right font-mono tabular-nums whitespace-nowrap";

const ROUTE_LABEL: Record<UrbanRedevRoute, string> = {
  current: "현행 §74④⑤⑥",
  legacy_a: "종전 규정 — 사업시행계획 인가 2020.1.1. 전 (종전 §74①·③)",
  legacy_bc: "종전 규정 — 재개발 소유자 (종전 §74①② + 종전 ⑤3호)",
};
const CLAUSE_LABEL: Record<UrbanRedevClause, string> = {
  developer_site: "시행자 대지조성 취득",
  developer_reserved: "시행자 체비지·보류지 취득",
  developer_plan_house: "시행자 관리처분계획 주택 취득",
  developer_compulsory: "시행자 협의·수용·매도청구 취득",
  owner: "정비구역지정 고시일 현재 소유자",
};

/**
 * 주거환경개선·재개발 취득세 감면 상세 — 지특법 §74④⑤ · §177의2
 * `urbanRedevDetail`(엔진 `assessUrbanRedevReduction`)을 그대로 보여준다. 산식 문장은 엔진이 한국어로 만든다.
 * 종전 규정 소유자는 면제분·과세분·과세분 경감으로 나뉜다. 다른 감면은 §180 종전 단서로 순차 적용(`stacked`: §74 감면 뒤 남은 세액에 적용한 1건).
 */
export function UrbanRedevReductionDetailCard({ detail, stacked }: { detail: UrbanRedevDetail; stacked?: StackedReduction }) {
  const split = detail.exemptTax !== undefined;
  return (
    <div data-testid="urban-redev-reduction-detail">
      <ToneCard tone="violet" title="주거환경개선·재개발 감면 (지특법 §74④⑤⑥)" bodyClassName="space-y-1 text-sm">
      <div className="space-y-1 text-muted-foreground text-xs">
        {detail.isEligible ? (
          <>
            <p>
              구분: {detail.project === "housing_improvement" ? "주거환경개선사업(④)" : "재개발사업(⑤)"}
              {detail.clause ? ` · ${CLAUSE_LABEL[detail.clause]}` : ""}
            </p>
            {detail.route && <p data-testid="urban-redev-route">적용 규정: {ROUTE_LABEL[detail.route]}</p>}
            {detail.formula && <p>산식: <FormulaText value={detail.formula} /></p>}
            {split && (
              <div className="space-y-1 border-t pt-1">
                <div className="flex justify-between">
                  <span>면제분 취득세 (청산금·초과액 과세분 제외)</span>
                  <span className={AMOUNT_CLS}>{won(detail.exemptTax ?? 0)}원</span>
                </div>
                <div className="flex justify-between">
                  <span>과세분 과세표준 (청산금·초과액)</span>
                  <span className={AMOUNT_CLS}>{won(detail.taxablePart ?? 0)}원</span>
                </div>
                <div className="flex justify-between">
                  <span>과세분 취득세</span>
                  <span className={AMOUNT_CLS}>{won(detail.taxablePartTax ?? 0)}원</span>
                </div>
              </div>
            )}
            {detail.minTaxApplied && detail.minTaxJudgedTax !== undefined && (
              <p>최소납부(§177의2): 산출세액 {won(detail.minTaxJudgedTax)}원이 200만원을 넘어 면제 대신 100분의 85 감면</p>
            )}
            <div className="flex justify-between border-t pt-1 mt-1 text-foreground">
              <span>감면 취득세</span>
              <span className={AMOUNT_CLS}>{won(detail.amount)}원</span>
            </div>
            {(detail.localEducationTaxReduction ?? 0) > 0 && (
              <div className="flex justify-between">
                <span>감면되는 지방교육세</span>
                <span className={AMOUNT_CLS}>{won(detail.localEducationTaxReduction ?? 0)}원</span>
              </div>
            )}
            {(detail.ruralSpecialTaxReduction ?? 0) > 0 && (
              <div className="flex justify-between">
                <span>줄어드는 농어촌특별세(본세분)</span>
                <span className={AMOUNT_CLS}>{won(detail.ruralSpecialTaxReduction ?? 0)}원</span>
              </div>
            )}
            {stacked && (
              <div data-testid="urban-redev-stacked" className="mt-1 space-y-1 border-t pt-1">
                <p className="text-foreground">
                  함께 적용된 다른 감면 — {stacked.label} ({ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서)
                </p>
                <p>§74 감면 뒤 남은 세액 {won(stacked.remainingTax)}원에 적용합니다.</p>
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
