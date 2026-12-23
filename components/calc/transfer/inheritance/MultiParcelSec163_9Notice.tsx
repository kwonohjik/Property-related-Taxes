"use client";

/**
 * 다필지 상속·증여 토지 — 자산 전체 평가액 칸 대신 띄우는 안내(⑤).
 *
 * 다필지 엔진은 필지 칸(`parcels[].acquisitionPrice`)만 읽어 자산 단위 상속세·증여세 신고가액·§164 가액·환산 입력이 세액에 닿지 않는다.
 * ④·⑧과 같은 술어(`multiParcelIgnoresAssetSec163_9`)로 칸을 숨기고, 필지 칸에 평가액과 부대비용을 합쳐 넣으라는 2차 안내를 함께 둔다.
 * 계획서 docs/00-pm/inheritance-incidental-remaining-closed.plan.md C-4 · Q-4 a.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { inheritanceIncidentalCostClosedNote } from "@/lib/calc/inheritance-incidental-cost";

export function MultiParcelSec163_9Notice({ cause }: { cause: "inheritance" | "gift" }) {
  const label = cause === "gift" ? "증여 신고가액" : "상속개시일 평가액(상속세 신고가액)";
  return (
    <div data-testid="multi-parcel-sec163-9-notice">
    <ToneCard
      tone="amber"
      title="취득가액 — 필지별 「취득가액」 칸"
      titleExtra={<LawArticleModal legalBasis="소득세법 시행령 §163 ⑨" label="소령 §163⑨" />}
    >
      <p className="text-xs text-amber-800 dark:text-amber-200">
        여러 필지로 나눠 계산하는 토지는 아래 필지마다 입력한 「취득가액」으로 계산합니다(1990.8.30. 전에 받은 필지는 필지 카드의
        평가액과 영 §164④ 가액 중 큰 금액). 자산 전체의 {label}은 계산에 쓰이지 않으므로
        이 화면에는 입력란을 표시하지 않습니다.
      </p>
      <p className="mt-1 text-caption text-muted-foreground">{inheritanceIncidentalCostClosedNote("multi_parcel")}</p>
    </ToneCard>
    </div>
  );
}
