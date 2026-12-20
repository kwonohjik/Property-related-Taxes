import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { AgriReductionDetail } from "@/lib/tax-engine/types/acquisition-agri.types";
import type { SeominHouseDetail } from "@/lib/tax-engine/types/acquisition-seomin.types";
import { selfCultivationShareText } from "@/lib/tax-engine/acquisition-self-cultivation-reduction";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

const won = (n: number) => n.toLocaleString("ko-KR");
const AMOUNT_CLS = "text-right font-mono tabular-nums whitespace-nowrap";

interface BodyProps {
  testId: string;
  title: string;
  detail: AgriReductionDetail | SeominHouseDetail;
  /** 감면 취득세 줄 라벨 */
  amountLabel: string;
}

/**
 * 감면 상세 카드 공통 틀 — 산식 문장은 엔진이 한국어로 만든다(`detail.formula`).
 * 성립이면 감면율·경감 대상 면적 비율·감면 취득세를 변수명 라벨과 함께 보이고, 불성립이면 엔진 사유를 그대로 보인다.
 */
function ReductionDetailBody({ testId, title, detail, amountLabel }: BodyProps) {
  const share = "eligibleAreaShare" in detail ? detail.eligibleAreaShare : undefined;
  return (
    <div data-testid={testId}>
      <ToneCard tone="violet" title={title} bodyClassName="space-y-1 text-sm">
      <div className="space-y-1 text-muted-foreground text-xs">
        {detail.isEligible ? (
          <>
            {detail.formula && <p>산식: <FormulaText value={detail.formula} /></p>}
            {detail.reductionRate !== undefined && (
              <div className="flex justify-between">
                <span>감면율</span>
                <span className={AMOUNT_CLS}>{Math.round(detail.reductionRate * 100)}%</span>
              </div>
            )}
            {share && (
              <p>경감 대상 면적 — 취득 면적 {share.totalArea.toLocaleString("ko-KR")}㎡ 중 {selfCultivationShareText(share)} (한도 초과분은 경감 대상에서 제외)</p>
            )}
            <div className="flex justify-between border-t pt-1 mt-1 text-foreground">
              <span>{amountLabel}</span>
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

/** 농업용 시설 감면 상세 — 지특법 §6② */
export function AgriFacilityDetailCard({ detail }: { detail: AgriReductionDetail }) {
  return <ReductionDetailBody testId="agri-facility-detail" title="농업용 시설 감면 (지특법 §6②)" detail={detail} amountLabel="감면 취득세" />;
}

/** 귀농인 감면 상세 — 지특법 §6④ */
export function ReturnFarmerDetailCard({ detail }: { detail: AgriReductionDetail }) {
  return <ReductionDetailBody testId="return-farmer-detail" title="귀농인 감면 (지특법 §6④)" detail={detail} amountLabel="감면 취득세" />;
}

/** 서민주택 면제 상세 — 지특법 §33② */
export function SeominHouseDetailCard({ detail }: { detail: SeominHouseDetail }) {
  return <ReductionDetailBody testId="seomin-house-detail" title="서민주택 면제 (지특법 §33②)" detail={detail} amountLabel="면제 취득세" />;
}
