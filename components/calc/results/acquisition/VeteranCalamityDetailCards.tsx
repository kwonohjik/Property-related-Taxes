import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { CalamityDetail, VeteranLoanDetail } from "@/lib/tax-engine/types/acquisition-veteran-calamity.types";
import type { StackedReduction } from "@/lib/tax-engine/types/acquisition-replacement.types";
import { ACQUISITION_REPLACEMENT } from "@/lib/tax-engine/legal-codes";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

const won = (n: number) => n.toLocaleString("ko-KR");
const AMOUNT_CLS = "text-right font-mono tabular-nums whitespace-nowrap";

const Row = ({ label, value }: { label: string; value: number }) => (
  <div className="flex justify-between">
    <span>{label}</span>
    <span className={AMOUNT_CLS}>{won(value)}원</span>
  </div>
);

interface BodyProps {
  testId: string;
  title: string;
  detail: VeteranLoanDetail | CalamityDetail;
  /** 구분·기한 줄 */
  lead?: string[];
  /** 면제 취득세 줄 라벨 */
  amountLabel: string;
  /** 순차 적용(§180 단서)으로 함께 적용된 다른 감면 1건 — §92가 1차 감면일 때만 */
  stacked?: StackedReduction;
  stackedLead?: string;
}

/**
 * 국가유공자 대부금(§29①)·천재지변 피해(§92) 감면 상세 공통 틀 — 산식 문장은 엔진이 한국어로 만든다(`detail.formula`).
 * 성립이면 초과분 과세표준·초과분 취득세·면제 취득세·줄어드는 지방교육세·농특세 6호를 변수명 라벨과 함께 보이고,
 * 불성립이면 엔진 사유를 그대로 보인다. 근거 조문(`legalBasis`)은 「근거: …」 줄로 보인다.
 */
function DetailBody({ testId, title, detail, lead, amountLabel, stacked, stackedLead }: BodyProps) {
  return (
    <div data-testid={testId}>
      <ToneCard tone="violet" title={title} bodyClassName="space-y-1 text-sm">
      <div className="space-y-1 text-muted-foreground text-xs">
        {detail.isEligible ? (
          <>
            {lead?.map((l, i) => <p key={i}>{l}</p>)}
            {detail.formula && <p>산식: <FormulaText value={detail.formula} /></p>}
            {detail.excess !== undefined && detail.excess > 0 && <Row label="초과분 과세표준" value={detail.excess} />}
            {detail.excessTax !== undefined && <Row label="초과분에 부과하는 취득세" value={detail.excessTax} />}
            <div className="flex justify-between border-t pt-1 mt-1 text-foreground">
              <span>{amountLabel}</span>
              <span className={AMOUNT_CLS}>{won(detail.amount)}원</span>
            </div>
            {detail.localEducationTaxReduction > 0 && <Row label="줄어드는 지방교육세" value={detail.localEducationTaxReduction} />}
            {detail.ruralSpecialTaxReduction > 0 && <Row label="줄어드는 농어촌특별세(본세분)" value={detail.ruralSpecialTaxReduction} />}
            {stacked && (
              <div data-testid={`${testId}-stacked`} className="mt-1 space-y-1 border-t pt-1">
                <p className="text-foreground">함께 적용된 다른 감면 — {stacked.label} ({ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 단서)</p>
                <p>{stackedLead} 남은 초과분 세액 {won(stacked.remainingTax)}원에 적용합니다.</p>
                {stacked.formula && <p>산식: <FormulaText value={stacked.formula} /></p>}
                <Row label={`${stacked.label} 취득세 감면`} value={stacked.amount} />
              </div>
            )}
          </>
        ) : (
          <>
            <p className="text-amber-700 dark:text-amber-300">{notAppliedHeading(detail.ineligibleReasons)}</p>
            {detail.ineligibleReasons.map((r, i) => <p key={i}>• {r}</p>)}
          </>
        )}
        {detail.warnings.map((w, i) => <p key={i} className="text-amber-700 dark:text-amber-400">• {w}</p>)}
        {detail.legalBasis.length > 0 && <p>근거: {detail.legalBasis.join(" · ")}</p>}
      </div>
      </ToneCard>
    </div>
  );
}

/** 국가유공자 대부금 감면 상세 — 지특법 §29① */
export function VeteranLoanDetailCard({ detail }: { detail: VeteranLoanDetail }) {
  const lead = [
    detail.clause === "ho1" ? "구분: 전용 85㎡ 이하 주택(1호) — 대부금 초과분 포함 전액 면제" : detail.clause === "ho2" ? "구분: 그 밖의 부동산(2호) — 대부금을 초과하는 부분은 과세" : "",
    detail.receiptDeadline ? `대부금 수령 기한: ${detail.receiptDeadline}` : "",
  ].filter(Boolean);
  return <DetailBody testId="veteran-loan-detail" title="국가유공자 대부금 감면 (지특법 §29①)" detail={detail} lead={lead} amountLabel="면제 취득세" />;
}

/** 천재지변 등 피해 감면 상세 — 지특법 §92①⑤ */
export function CalamityDetailCard({ detail, stacked }: { detail: CalamityDetail; stacked?: StackedReduction }) {
  const lead = [
    detail.path === "bereaved" ? "구분: 유족 상속(§92⑤) — 취득세 전액 면제" : detail.path === "building" ? "구분: 복구·대체취득(§92①) — 연면적 초과분은 과세" : "",
    detail.deadline ? `복구·대체취득 기한: ${detail.deadline}` : "",
  ].filter(Boolean);
  return (
    <DetailBody
      testId="calamity-detail"
      title="천재지변 피해 감면 (지특법 §92)"
      detail={detail}
      lead={lead}
      amountLabel="면제 취득세"
      stacked={stacked}
      stackedLead="§92 면제 뒤"
    />
  );
}
