"use client";

/**
 * 토지 입력 방식 바로 아래 — 재산세 감면 토지의 공시가격 안내 (집행기준 6-0-1 · 종합부동산세법 §6③).
 *
 * 재산세가 비과세·과세면제·경감되는 토지는 공시가격 − 공시가격 × 감면비율(비과세·과세면제 100%)을
 * 공시가격으로 본다. 주택은 주택별 「재산세 감면율」 칸으로 엔진이 반영하지만, 토지는 감면율 칸이 없다.
 * - 집계 직접 입력: 공시가격(합산)에 감면 후 금액을 넣으면 반영된다.
 * - 필지별 자동 계산: 감면을 반영할 방법이 없다 → 감면 토지는 집계 직접 입력으로 안내.
 * 세액 계산은 바꾸지 않는다. 재산세 공제 분모(재산세 과세표준)도 감면 후 공시가격 기준(집행기준 14-5의3-5·10) —
 * 집계 입력의 「재산세 과세표준」 칸 hint가 안내한다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { COMPREHENSIVE } from "@/lib/tax-engine/legal-codes/comprehensive";

export function LandReductionNotice({
  kind,
  mode,
}: {
  kind: "aggregate" | "separate";
  mode: "summary" | "parcels";
}) {
  return (
    <div data-testid={`land-${kind}-reduction-notice`}>
      <ToneCard tone="sky">
        <p className="text-xs text-sky-900 dark:text-sky-200">
          재산세가 비과세·과세면제·경감되는 토지는 공시가격에서 (공시가격 × 감면비율)을 뺀 금액이
          종부세 공시가격입니다(비과세·과세면제는 감면비율 100%).{" "}
          <LawArticleModal legalBasis={COMPREHENSIVE.PROPERTY_TAX_REDUCTION_PRICE} label="§6③" />
        </p>
        <p className="mt-1 text-xs text-sky-900 dark:text-sky-200">
          {mode === "summary"
            ? "감면 토지는 공시가격에 감면 후 금액을 넣으세요. 예: 공시가격 20억원, 경감 25% → 15억원."
            : "필지별 자동 계산은 재산세 감면을 반영하지 않습니다. 감면 토지가 있으면 「집계 직접 입력」에서 감면 후 공시가격으로 입력하세요."}
        </p>
      </ToneCard>
    </div>
  );
}
