"use client";

/**
 * 의제취득일(1985.1.1.) 전 상속·증여 상가 — ③ 환산취득가액의 분모(양도시 기준시가).
 *
 * 상가의 양도시 기준시가는 「소득세법」 §99①1호 다목(토지를 포함한 일괄 고시 가액) = 양도시 ㎡당 호별고시가 × (① 전용 + 공유)이다.
 * ③ 분자(§164⑥)도 다목 척도라 분모와 일괄양도 안분 키가 같은 사실이다 — 그래서 한 칸으로 받는다
 * (계획서 `docs/00-pm/building-std-pre-deemed-key.plan.md` V-9 PR-B · Q-1 a). 칸은 판매 블록과 같은 필드(`cbUnitPriceAtTransfer`)이고,
 * 합계는 자산 패치 시점에 `withBuildingStdTotals`가 `standardPriceAtTransfer`에 쓴다(useEffect 미러링 아님). 판매 블록은 읽기 전용 합계만 보인다.
 * 옛 총액(호별고시가 없이 총액만 저장된 이력)은 ⑧이 모든 모드에서 막는다(Q-3 a).
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import { round2 } from "@/lib/tax-engine/area-utils";
import { cbTransferStdExpected } from "@/lib/calc/building-std-two-parts";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export function PreDeemedCbTransferStd({ asset, onChange }: { asset: AssetForm; onChange: (patch: Partial<AssetForm>) => void }) {
  const expected = cbTransferStdExpected(asset);
  const stored = parseAmount(asset.standardPriceAtTransfer ?? "");
  const legacy = stored > 0 && String(stored) !== expected;
  const area = round2(parseDecimal(asset.cbExclusiveArea) + parseDecimal(asset.cbSharedArea));
  return (
    <div className="space-y-1.5" data-testid="pre-deemed-cb-transfer-std">
      <FieldCard
        label="양도시 ㎡당 호별고시가"
        field="cbUnitPriceAtTransfer"
        unit="원/㎡"
        hint="양도일 현재 국세청 고시 상업용 건물·오피스텔 기준시가 (원/㎡). 환산취득가 공식 분모 = 이 값 × (① 기본정보 전용면적 + 공유면적)."
      >
        <CurrencyInput
          label=""
          hideUnit
          value={asset.cbUnitPriceAtTransfer}
          onChange={(v) => onChange({ cbUnitPriceAtTransfer: v })}
          data-testid="pre-deemed-cb-unit-transfer"
        />
      </FieldCard>
      <p className="text-xs text-muted-foreground" data-testid="pre-deemed-cb-area">
        면적(전용 + 공유): {area > 0 ? `${area.toLocaleString("ko-KR")}㎡` : "① 기본정보에서 전용면적·공유면적을 입력하세요"}
      </p>
      <div className="flex items-baseline justify-between gap-3 rounded-md border px-3 py-2">
        <span className="text-sm font-medium">양도시 기준시가 합계</span>
        <span className="text-right font-mono tabular-nums whitespace-nowrap text-sm" data-testid="pre-deemed-cb-transfer-total">
          {expected ? `${Number(expected).toLocaleString("ko-KR")}원` : "—"}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        토지를 포함한 일괄 고시 가액입니다 (소득세법 §99①1호 다목). 함께 양도하면 이 합계가 안분 비율 분모이기도 합니다.
      </p>
      {legacy && (
        <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="pre-deemed-cb-transfer-legacy">
          전에 저장한 양도시 기준시가 {stored.toLocaleString("ko-KR")}원은 위 합계와 다릅니다. 양도시 ㎡당 호별고시가를 다시 입력하면 합계를 다시 계산하고, 그 전에는 계산하지 않습니다.
        </p>
      )}
    </div>
  );
}
