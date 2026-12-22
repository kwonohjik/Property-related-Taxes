import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { BusinessReductionDetail } from "@/lib/tax-engine/types/acquisition-business.types";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

const won = (n: number) => n.toLocaleString("ko-KR");
const AMOUNT_CLS = "text-right font-mono tabular-nums whitespace-nowrap";
/** 0.35 → 35% · 0.15 → 15% · 0.85 → 85% (부동소수 꼬리 제거) */
const pctText = (rate: number) => `${Number((rate * 100).toFixed(2))}%`;

const Row = ({ label, value }: { label: string; value: number }) => (
  <div className="flex justify-between">
    <span>{label}</span>
    <span className={AMOUNT_CLS}>{won(value)}원</span>
  </div>
);

const PATH_LABEL: Record<string, string> = {
  founder: "설립자(§58의2①) — 신축·증축 또는 건축할 토지 매매",
  first_buyer: "설립자로부터 최초 분양받은 입주자(§58의2②)",
};

interface BodyProps {
  testId: string;
  title: string;
  detail: BusinessReductionDetail;
  /** 감면 취득세 줄 라벨 */
  amountLabel: string;
  /** 감면율 줄 라벨 */
  rateLabel: string;
  /** §58의3 — 취득 기간 만료일 줄 라벨 */
  periodLabel?: string;
}

/**
 * 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 상세 공통 틀 —
 * 산식 문장은 엔진이 한국어로 만든다(`detail.formula`). 성립이면 경로·감면율·기간 만료일·초과액·초과액 세액·최소납부 여부와 감면 취득세를
 * 변수명 라벨과 함께 보이고, 불성립이면 엔진 사유를 그대로 보인다. 근거 조문(`legalBasis`)은 「근거: …」 줄로 보인다.
 */
function DetailBody({ testId, title, detail, amountLabel, rateLabel, periodLabel }: BodyProps) {
  return (
    <div data-testid={testId}>
      <ToneCard tone="violet" title={title} bodyClassName="space-y-1 text-sm">
        <div className="space-y-1 text-muted-foreground text-xs">
          {detail.isEligible ? (
            <>
              {detail.path && <p>경로: {PATH_LABEL[detail.path]}</p>}
              {detail.formula && <p>산식: <FormulaText value={detail.formula} /></p>}
              {detail.reductionRate !== undefined && (
                <div className="flex justify-between">
                  <span>{rateLabel}</span>
                  <span className={AMOUNT_CLS}>{pctText(detail.reductionRate)}</span>
                </div>
              )}
              {periodLabel && detail.periodEnd && (
                <div className="flex justify-between">
                  <span>{periodLabel}</span>
                  <span className={AMOUNT_CLS}>{detail.periodEnd}</span>
                </div>
              )}
              {(detail.excess ?? 0) > 0 && <Row label="초과액 중 이번 취득분(토지·건축물 가액 비율로 나눈 몫)" value={detail.excess ?? 0} />}
              {detail.excessTax !== undefined && (detail.excess ?? 0) > 0 && <Row label="초과액에 부과하는 취득세(면제하지 않음)" value={detail.excessTax} />}
              {detail.minTaxApplied && <p>산출세액이 200만원을 넘어 면제 대상 세액의 85%만 감면했습니다(지방세특례제한법 §177의2①).</p>}
              <div className="flex justify-between border-t pt-1 mt-1 text-foreground">
                <span>{amountLabel}</span>
                <span className={AMOUNT_CLS}>{won(detail.amount)}원</span>
              </div>
              {(detail.localEducationTaxReduction ?? 0) > 0 && <Row label="줄어드는 지방교육세" value={detail.localEducationTaxReduction ?? 0} />}
              {(detail.ruralSpecialTaxReduction ?? 0) > 0 && <Row label="줄어드는 농어촌특별세(본세분)" value={detail.ruralSpecialTaxReduction ?? 0} />}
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

/** 지식산업센터 감면 상세 — 지특법 §58의2 */
export function KnowledgeCenterDetailCard({ detail }: { detail: BusinessReductionDetail }) {
  return <DetailBody testId="knowledge-center-detail" title="지식산업센터 감면 (지특법 §58의2)" detail={detail} amountLabel="감면 취득세" rateLabel="취득세 감면율(지방교육세 연동)" />;
}

/** 창업중소기업 감면 상세 — 지특법 §58의3 */
export function StartupDetailCard({ detail }: { detail: BusinessReductionDetail }) {
  return (
    <DetailBody
      testId="startup-detail"
      title="창업중소기업 감면 (지특법 §58의3)"
      detail={detail}
      amountLabel="감면 취득세"
      rateLabel="취득세 감면율(지방교육세 연동)"
      periodLabel="창업일(벤처는 확인일)부터 취득 기간 만료일"
    />
  );
}

/** 공장 지방 이전 감면 상세 — 지특법 §80 */
export function FactoryRelocDetailCard({ detail }: { detail: BusinessReductionDetail }) {
  return <DetailBody testId="factory-reloc-detail" title="공장 지방 이전 감면 (지특법 §80)" detail={detail} amountLabel="감면(면제) 취득세" rateLabel="면제 대상 세액에 거는 감면율(100%는 면제 유지 · 85%는 최소납부)" />;
}
