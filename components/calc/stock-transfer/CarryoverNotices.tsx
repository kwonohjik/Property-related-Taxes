"use client";

/**
 * 주식 이월과세 §97의2① — «여기서는 입력이 쓰이지 않는다» 안내 3종
 *
 * 대상 판정은 ④⑧과 같은 술어를 부르는 쪽에서 한다(`isCarryoverExcludedBy94_2Form` · `isLotsModeForm`).
 */

import { Button } from "@/components/ui/button";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import type { StockTransferFormData } from "@/lib/stores/calc-wizard-stock-store";

/** 증여자 입력 칸 자리 — §94② 제4호(기타자산) 주식 (1단계 취득 카드 · 매수 건 카드) */
export function CarryoverExcluded942Notice() {
  return (
    <div data-testid="carryover-94-2-excluded-notice">
      <ToneCard tone="amber">
        <p className="text-xs text-amber-800 dark:text-amber-200">
          이 주식은 제4호(기타자산) 자산이라 §97의2① 이월과세 대상이 아닙니다(소득세법 §94②·§97의2①, 시행령
          §163의2①). 취득가액은 증여받은 날의 평가액이고 보유기간은 증여받은 날부터 셉니다.
        </p>
      </ToneCard>
    </div>
  );
}

/** 기타자산 판정 토글 아래 — 켠 자리에서 결과를 알 수 있게 한다 */
export function CarryoverIgnored942Note() {
  return (
    <p className="mt-3 text-xs text-amber-800 dark:text-amber-200" data-testid="carryover-94-2-ignored-note">
      위 취득원인의 이월과세 입력은 이 주식에 적용되지 않습니다.
    </p>
  );
}

/**
 * 2단계 「일자별 다건」 매수 표 위 — 1단계에 「매매」가 아닌 원인이 남아 있을 때.
 * 계산에 쓰지 않는 값이라 ⑧은 막지 않는다.
 */
export function SingleCauseUnusedInLotsNotice({
  form,
  onChange,
}: {
  form: Pick<StockTransferFormData, "acquisitionCause" | "donorAcquisitionMethod" | "transferredAssetValue">;
  onChange: (patch: Partial<StockTransferFormData>) => void;
}) {
  const cause = form.acquisitionCause || "purchase"; // 3중 패턴 default
  if (cause === "purchase") return null;
  const isCarryover = cause === "carryover_gift";

  return (
    <div data-testid="single-cause-unused-in-lots">
      <ToneCard tone="amber">
        <div className="space-y-1 text-xs text-amber-800 dark:text-amber-200">
          <p>
            1단계에서 고른 취득원인과 보조 입력은 일자별 다건에서 쓰지 않습니다. 매수 건의 취득원인을 확인하세요.
          </p>
          <p>1단계 값을 옮긴 매수 건의 주식수는 양도 주식수입니다. 매수 건 주식수를 확인하세요.</p>
          {isCarryover && !!form.transferredAssetValue && (
            <p>
              「양도한 해당 자산가액」은 매수 건으로 옮기지 않습니다 — 매수 건은 매도 주식수 × 증여 당시 평가액으로
              계산합니다.
            </p>
          )}
          {isCarryover && (form.donorAcquisitionMethod || "actual") !== "actual" && (
            <p>
              매수 건 입력은 증여자 실지거래가액만 받습니다. 환산·매매사례는 「1주당 단가」 방식에서 계산하세요.
            </p>
          )}
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange({ acquisitionCause: "purchase" })}>
          1단계 취득원인을 매매로 되돌리기
        </Button>
      </ToneCard>
    </div>
  );
}
