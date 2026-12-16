"use client";

/**
 * 「최초 취득일」 칸 아래 — 장기보유 세액공제 보유기간의 기산일 특례 안내 (집행기준 9-4의5-1·2).
 *
 * 엔진은 사용자가 넣은 날짜 하나로 보유기간(과세기준일 6.1. 현재 만 N년)을 계산한다(`getLongTermRate`).
 * 이 안내는 재건축·재개발·배우자 상속·재산분할 주택에 현재 주택의 등기일을 넣는 실수를 막기 위한 것이며
 * 세액 계산을 바꾸지 않는다. 직전연도 자동계산도 같은 날짜를 직전 6.1. 기준으로 다시 판정한다.
 *
 * 조문 번호 (KoreanLaw 실독 — 시행령):
 * - 2022년분~: §4의5(법 §9⑧⑨ 인용) · 2021년분: §4의4(법 §9⑦ 인용) — 본문 동일.
 * - 재산분할·이혼위자료(9-4의5-2)는 영 본문에 없는 집행기준 해석이므로 조문 모달 밖에 따로 적는다.
 */
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { COMPREHENSIVE } from "@/lib/tax-engine/legal-codes/comprehensive";

/** 보유기간 산정 조문 번호 — 2021년분은 §4의4, 2022년분부터 §4의5 */
export function holdingPeriodDecreeArticle(assessmentYear: number): "§4의4" | "§4의5" {
  return assessmentYear >= 2022 ? "§4의5" : "§4의4";
}

export function HoldingPeriodHint({ assessmentYear }: { assessmentYear: number }) {
  const article = holdingPeriodDecreeArticle(assessmentYear);
  return (
    <div data-testid="comprehensive-holding-period-hint">
      <CollapsibleHintCard tone="sky" summary="보유기간 기산일 — 재건축·재개발, 배우자 상속, 재산분할">
        <div className="space-y-1 text-sky-900 dark:text-sky-200">
          <p>
            보유기간은 위 날짜부터 과세기준일(6월 1일) 현재까지 계산합니다. 아래 주택은 현재 주택의
            등기일이 아니라 해당 날짜를 넣으세요 (
            {article === "§4의5" ? (
              <LawArticleModal legalBasis={COMPREHENSIVE.HOLDING_PERIOD} label="시행령 §4의5①②" />
            ) : (
              "시행령 §4의4①②"
            )}
            ).
          </p>
          <p>
            · 소실·도괴·노후 등으로 멸실되어 재건축 또는 재개발하는 주택: 멸실된 주택을 취득한 날
          </p>
          <p>· 배우자로부터 상속받은 주택: 피상속인이 해당 주택을 취득한 날</p>
          <p>
            · 배우자로부터 재산분할 또는 이혼위자료로 취득한 주택: 재산분할 등으로 인한 소유권이전등기
            접수일 (집행기준 9-4의5-2)
          </p>
        </div>
      </CollapsibleHintCard>
    </div>
  );
}
