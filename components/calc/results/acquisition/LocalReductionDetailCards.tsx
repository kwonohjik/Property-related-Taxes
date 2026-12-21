import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { RegionalHousingDetail } from "@/lib/tax-engine/types/acquisition-regional-housing.types";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { notAppliedHeading } from "@/lib/tax-engine/acquisition-reduction-unselected";

const won = (n: number) => n.toLocaleString("ko-KR");
const AMOUNT_CLS = "text-right font-mono tabular-nums whitespace-nowrap";
/** 0.4 → 40 · 0.25 → 25 (부동소수 꼬리 제거) */
const pctText = (rate: number) => `${Number((rate * 100).toFixed(2))}%`;

const Row = ({ label, value }: { label: string; value: number }) => (
  <div className="flex justify-between">
    <span>{label}</span>
    <span className={AMOUNT_CLS}>{won(value)}원</span>
  </div>
);

interface BodyProps {
  testId: string;
  title: string;
  detail: RegionalHousingDetail;
  /** 감면 취득세 줄 라벨 */
  amountLabel: string;
}

/**
 * 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 상세 공통 틀 —
 * 산식 문장은 엔진이 한국어로 만든다(`detail.formula`). 성립이면 법률분 25% 경감(한도 적용 전·후)·조례 추가 경감·감면 취득세를 변수명 라벨과 함께 보이고,
 * 불성립이면 엔진 사유를 그대로 보인다. 근거 조문(`legalBasis`)은 「근거: …」 줄로 보인다.
 */
function DetailBody({ testId, title, detail, amountLabel }: BodyProps) {
  const capped = detail.baseUncapped !== undefined && detail.baseAmount !== undefined && detail.baseAmount < detail.baseUncapped;
  return (
    <div data-testid={testId}>
      <ToneCard tone="violet" title={title} bodyClassName="space-y-1 text-sm">
        <div className="space-y-1 text-muted-foreground text-xs">
          {detail.isEligible ? (
            <>
              {detail.formula && <p>산식: <FormulaText value={detail.formula} /></p>}
              {detail.reductionRate !== undefined && (
                <div className="flex justify-between">
                  <span>취득세 감면율(지방교육세 연동)</span>
                  <span className={AMOUNT_CLS}>{pctText(detail.reductionRate)}</span>
                </div>
              )}
              {detail.baseUncapped !== undefined && <Row label="법률분 25% 경감 (한도 적용 전)" value={detail.baseUncapped} />}
              {capped && detail.baseAmount !== undefined && <Row label="법률분 25% 경감 (한도 적용 후)" value={detail.baseAmount} />}
              {detail.ordinanceExtra !== undefined && detail.ordinanceExtra > 0 && <Row label="지자체 조례 추가 경감" value={detail.ordinanceExtra} />}
              {detail.ordinanceExtra !== undefined && detail.ordinanceExtra > 0 && detail.baseAmount !== undefined && detail.amount < detail.baseAmount + detail.ordinanceExtra && (
                <p>법률분과 조례 추가 경감의 합산이 합산 한도를 넘어 한도까지만 경감했습니다(한도 금액은 위 산식).</p>
              )}
              <div className="flex justify-between border-t pt-1 mt-1 text-foreground">
                <span>{amountLabel}</span>
                <span className={AMOUNT_CLS}>{won(detail.amount)}원</span>
              </div>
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

/** 인구감소지역 주택 감면 상세 — 지특법 §75의5④~⑥ */
export function PopDeclineDetailCard({ detail }: { detail: RegionalHousingDetail }) {
  return <DetailBody testId="pop-decline-detail" title="인구감소지역 주택 감면 (지특법 §75의5④)" detail={detail} amountLabel="감면 취득세" />;
}

/** 지방 미분양 아파트 감면 상세 — 지특법 §33의3④⑤ */
export function UnsoldAptDetailCard({ detail }: { detail: RegionalHousingDetail }) {
  return <DetailBody testId="unsold-apt-detail" title="지방 미분양 아파트 감면 (지특법 §33의3④)" detail={detail} amountLabel="감면 취득세" />;
}

/** 농어촌 주택개량 감면 상세 — 지특법 §16 */
export function RuralHousingDetailCard({ detail }: { detail: RegionalHousingDetail }) {
  return <DetailBody testId="rural-housing-detail" title="농어촌 주택개량 감면 (지특법 §16)" detail={detail} amountLabel="감면 취득세" />;
}

/** 빈집 정비 감면 상세 — 지특법 §75의6 */
export function VacantHouseDetailCard({ detail }: { detail: RegionalHousingDetail }) {
  return <DetailBody testId="vacant-house-detail" title="빈집 정비 감면 (지특법 §75의6)" detail={detail} amountLabel="감면 취득세" />;
}
