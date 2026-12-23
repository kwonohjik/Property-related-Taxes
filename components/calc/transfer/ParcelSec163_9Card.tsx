"use client";

/**
 * 다필지 필지 카드 — 1990.8.30. 전 상속·증여 토지의 「평가액 vs 영 §164④ 가액」(소득세법 시행령 §163⑨ 단서 1호 · 필지별).
 *
 * 노출은 호출부(`ParcelListInput`)가 `parcelInLandFirstDisclosureWindow` + 자산 술어(`multiParcelSec163_9Proviso1Asset`)로 정한다 —
 * ④(`buildParcelsPayload`)·⑥(`parcelAcqSum`)·⑧(`validateParcelMode`)과 같은 술어다.
 * - 「§164④ 가액」은 필지 100% 값 — 「§164④ 환산 계산」 버튼(등급 저장 안 함)이 ㎡당 가액 × 필지 면적을 쓴다(④ 면적 헬퍼와 같은 면적).
 * - 의제취득일(1985.1.1.) 전 필지는 ③ 환산취득가액까지 셋 중 큰 금액 — 분모 「양도시 ㎡당 기준시가」 칸을 같이 받는다(계획서 Q-3 a).
 * - 부대비용은 이 칸에 따로 받는다 — 필지 「취득가액」 칸은 평가액만(계획서 Q-2 a). max 뒤에 더한다.
 * - §164④ 가액이 비면 평가액만으로 계산한다(Q-4 a — 단건과 같은 동작).
 * 계획서: docs/00-pm/multi-parcel-pre1990-inherit-163-9.plan.md
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Label } from "@/components/ui/label";
import { LandSec164PerSqmButton } from "@/components/calc/transfer/LandSec164PerSqmButton";
import type { ParcelFormItem } from "@/lib/stores/calc-wizard-parcel";
import { parseAmount } from "@/lib/calc/number-parse";
import { calcLandStdPriceAtAcq } from "@/lib/calc/transfer-tax-split-acq-mode";
import { parcelAcqAreaForStdPrice } from "@/lib/calc/transfer-tax-api-parcels";
import { parcelBeforeDeemedDate } from "@/lib/calc/transfer-tax-api-parcels";
import { parcelEffectiveAcquisitionDate } from "@/lib/calc/transfer-tax-api-parcels";
import { sec164AcqTimePointLabel } from "@/lib/calc/transfer-163-9-base-date";

export function ParcelSec163_9Card(props: {
  index: number;
  parcel: ParcelFormItem;
  cause: "inheritance" | "gift";
  transferDate: string | undefined;
  jibun: string | undefined;
  inputClassName: string;
  onChange: (patch: Partial<ParcelFormItem>) => void;
}) {
  const { index: i, parcel: p, cause, onChange } = props;
  const preDeemed = parcelBeforeDeemedDate(p);
  const area = parcelAcqAreaForStdPrice(p);
  const dateLabel = cause === "gift" ? "증여일" : "상속개시일";
  const sec164Blank = !(parseAmount(p.inheritedSec164Value ?? "") > 0);

  return (
    <div data-testid={`parcel-${i}-sec163-9`}>
      <ToneCard tone="amber" title="1990.8.30. 전 상속·증여 토지 — 평가액과 영 §164④ 가액 중 큰 금액">
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            개별공시지가가 처음 고시된 1990.8.30. 전에 받은 토지는 위 「{dateLabel} 평가액」과 영 §164④ 가액(토지등급으로 환산한
            취득당시 기준시가) 중 많은 금액이 취득가액입니다(소득세법 시행령 §163⑨ 단서 1호).
            {preDeemed && " 1985.1.1. 전에 받은 토지는 환산취득가액까지 셋 중 많은 금액입니다(같은 법 시행령 §176조의2④)."}
            {" "}필지마다 따로 비교합니다 — 여러 필지를 합쳐 비교해야 하는지는 해석례를 찾지 못해 확인 필요입니다.
          </p>
          <CurrencyInput
            // 시점 통제점은 라벨이다 — 1985.1.1. 전이면 의제취득일 현재 가액(단건 B-1 결정 · `sec164AcqTimePointLabel`).
            label={`영 §164④ 가액 — ${sec164AcqTimePointLabel(parcelEffectiveAcquisitionDate(p), dateLabel)} 현재 (원)`}
            data-field={`parcels.${i}.inheritedSec164Value`}
            data-testid={`parcel-${i}-sec164-value`}
            value={p.inheritedSec164Value ?? ""}
            onChange={(v) => onChange({ inheritedSec164Value: v })}
          />
          <LandSec164PerSqmButton
            testIdPrefix={`parcel-${i}-sec164`}
            area={String(area)}
            acquisitionDate={parcelEffectiveAcquisitionDate(p)}
            transferDate={props.transferDate}
            jibun={props.jibun}
            onApply={(perSqm) => {
              const total = calcLandStdPriceAtAcq(parseFloat(perSqm), area);
              if (total != null) onChange({ inheritedSec164Value: String(total) });
            }}
          />
          {sec164Blank && (
            <p className="text-xs text-amber-700 dark:text-amber-300" data-testid={`parcel-${i}-sec164-blank`}>
              비워 두면 평가액만으로 계산합니다 — 영 §164④ 가액이 더 크면 취득가액이 달라집니다.
            </p>
          )}
          {preDeemed && (
            <div className="space-y-1.5">
              <Label className="text-sm">양도시 ㎡당 기준시가 (원)</Label>
              <input
                type="number"
                className={props.inputClassName}
                data-field={`parcels.${i}.standardPricePerSqmAtTransfer`}
                data-testid={`parcel-${i}-sec164-std-at-transfer`}
                value={p.standardPricePerSqmAtTransfer}
                onChange={(e) => onChange({ standardPricePerSqmAtTransfer: e.target.value })}
                placeholder="양도일 현재 개별공시지가"
              />
            </div>
          )}
          <CurrencyInput
            label="취득세 등 부대비용 (원)"
            data-field={`parcels.${i}.inheritedIncidentalCost`}
            data-testid={`parcel-${i}-incidental`}
            value={p.inheritedIncidentalCost ?? ""}
            onChange={(v) => onChange({ inheritedIncidentalCost: v })}
          />
          <p className="text-caption text-muted-foreground">
            부대비용은 큰 금액을 고른 뒤 더합니다(소득세법 시행령 §163①1호 → §89①3호). 환산취득가액이 채택되면 더하지 않고
            개산공제를 적용합니다.
          </p>
        </div>
      </ToneCard>
    </div>
  );
}
