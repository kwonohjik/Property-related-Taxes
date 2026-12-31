"use client";

/**
 * 최대주주 답이 어긋난 주식에 「해당 / 해당 안 함」을 묻는 카드 — 상속 모드의 주식 카드(상장·간편·정식 공통).
 *
 * 할증평가를 켰거나 가업·영농 법인 주식으로 분류했는데 금융재산공제에 들어 있으면 나온다. 답이 없으면 계산이 막힌다
 * (`section22ConflictIssues` — ⑧·⑫·단계 진행 공용). 이미 금융재산공제에서 빠진 주식에는 나오지 않는다.
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { resolveUnlistedMode } from "@/lib/calc/unlisted-valuation-mode";
import { section22QuestionReasons, section22ReasonText } from "@/lib/tax-engine/section22-major-shareholder-conflict";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 「해당」 — 정식평가는 V2 카드 토글이 V2 칸을 읽고 쓰므로 같은 칸에 싣는다(StockItemEditor onSection22Change와 같다) */
function withSection22Major(item: EstateItem): EstateItem {
  const next = { ...item, isSection22NotMajorConfirmed: undefined };
  return item.category === "unlisted_stock" && resolveUnlistedMode(item) === "formal" && item.unlistedStockValuationV2
    ? { ...next, unlistedStockValuationV2: { ...item.unlistedStockValuationV2, isSection22MajorShareholder: true } }
    : { ...next, isSection22MajorShareholder: true };
}

export function Section22MajorShareholderQuestion({
  item,
  onUpdate,
}: {
  item: EstateItem;
  onUpdate: (updated: EstateItem) => void;
}) {
  const reasons = section22QuestionReasons(item);
  if (reasons.length === 0) return null;
  const sameDefinition = reasons.some((r) => r !== "premium");

  return (
    <div data-testid={`section22-question-${item.id}`}>
      <ToneCard tone="amber" title="이 주식이 금융재산공제의 최대주주 주식인가요?" bodyClassName="space-y-2">
        <p className="text-caption text-amber-800 dark:text-amber-200">
          {section22ReasonText(reasons)}에서 최대주주 주식으로 다루는데 금융재산공제에도 들어 있습니다. 최대주주 1인과 그의
          특수관계인이 보유한 주식은 금융재산공제에서 빠집니다(상증법 §22②, 상증령 §19②).
          {sameDefinition && " 가업·영농상속공제 요건의 최대주주등은 같은 정의입니다."}
        </p>
        <RadioCardGroup
          name={`section22-question-${item.id}`}
          tone="amber"
          value={item.isSection22NotMajorConfirmed === true ? "no" : ""}
          onChange={(v) =>
            onUpdate(v === "yes" ? withSection22Major(item) : { ...item, isSection22NotMajorConfirmed: true })
          }
          options={[
            { value: "yes", label: "해당", description: "금융재산공제에서 뺍니다." },
            { value: "no", label: "해당 안 함", description: "금융재산공제에 넣고, 결과에 확인 필요로 표시합니다." },
          ]}
        />
      </ToneCard>
    </div>
  );
}
