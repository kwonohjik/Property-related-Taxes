"use client";

/**
 * 기타토지 «수입금액비율 필지별 계산» 입력 — 영 §168의11② 후단 (계획서 `docs/01-plan/features/nbl-revenue-per-parcel.plan.md` §0 · §3).
 *
 * §168의11② 수입금액비율 카드(업종 선택 아래 · 영위 기간 토글 직전)의 ToggleCard 한 장 — 기본 꺼짐 = 현행(토지 전체를 하나로 합산해 계산).
 * 켜면 필지마다 면적·당해 수입금액·당해 토지가액·직전 수입금액·직전 토지가액을 받는다. 업종·개시일·직전 영위일수는 모든 필지에 같이 적용한다(아래 기존 칸).
 * 켜진 동안 자산 단위 수입금액·토지가액·간주임대료·공통수입 칸은 숨긴다(`OtherLandDetailSection`) — 엔진이 읽지 않는 칸이다.
 *
 * 켜짐·꺼짐 판단은 단일 술어(`nbl-revenue-parcel-scope.ts`)만 읽는다 — 화면이 따로 정의하지 않는다. 영위 기간(개시·폐업)과는 서로 배타다.
 * 쓰기는 모두 onChange 핸들러에서만 한다(`useEffect → store` 미러링 없음). 빈 칸은 빈 칸이다 — 화면 fallback·자동 채움 없음(⑧이 차단한다).
 * 행 키·검증 앵커는 인덱스가 아니라 필지 `id`다(`nblRevenueParcels.{id}.{칸}`) — 행을 지워도 오류가 엉뚱한 행을 가리키지 않는다.
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import { nblRevenueParcelPeriodConflict, nblRevenueParcelRowsOf, nblRevenuePerParcelApplies, REVENUE_PARCEL_MIN } from "@/lib/calc/nbl-revenue-parcel-scope";
import { nblRevenuePeriodOn } from "@/lib/calc/nbl-revenue-period-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import type { NblRevenueParcelFormItem } from "@/lib/stores/calc-wizard-asset-nbl-other";
import { sumAreas, toAreaMicro } from "@/lib/tax-engine/area-limit";
import { REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE } from "@/lib/tax-engine/non-business-land/revenue-parcels-issue";

export interface RevenueParcelSectionProps {
  asset: AssetForm;
  onAssetChange: (patch: Partial<AssetForm>) => void;
}

type Part = "landArea" | "currentRevenue" | "currentLandValue" | "priorRevenue" | "priorLandValue";

/** 행 칸 정의 — 순서 = 계산 순서(면적 → 당해 → 직전). `testId`는 `nbl-revenue-parcel-row-{i}-{testId}`. */
const PARTS: { part: Part; testId: string; label: string; unit: "㎡" | "원"; hint: string }[] = [
  { part: "landArea", testId: "area", label: "면적", unit: "㎡", hint: "필지 면적의 합이 양도하는 토지 면적과 같아야 합니다." },
  { part: "currentRevenue", testId: "revenue", label: "당해 과세기간 수입금액", unit: "원", hint: "그 필지에서 난 수입금액(연환산 전)입니다. 수입이 없는 필지는 0을 입력하세요." },
  { part: "currentLandValue", testId: "landvalue", label: "당해 토지가액 (양도일 기준시가)", unit: "원", hint: "양도일 현재 그 필지의 기준시가입니다." },
  { part: "priorRevenue", testId: "prior-revenue", label: "직전 과세기간 수입금액 (선택)", unit: "원", hint: "입력하면 (당해+직전) 합산 비율과 비교해 큰 값을 적용합니다. 입력했으면 직전 토지가액도 필요합니다." },
  { part: "priorLandValue", testId: "prior-landvalue", label: "직전 토지가액", unit: "원", hint: "직전 수입금액을 입력했으면 필수입니다." },
];

function newParcel(): NblRevenueParcelFormItem {
  return { id: crypto.randomUUID(), landArea: "", currentRevenue: "", currentLandValue: "", priorRevenue: "", priorLandValue: "" };
}

export function RevenueParcelSection({ asset, onAssetChange }: RevenueParcelSectionProps) {
  if (!nblRevenuePerParcelApplies(asset)) return null;
  const on = asset.nblRevenuePerParcel === true;
  const rows = nblRevenueParcelRowsOf(asset);
  const conflict = nblRevenueParcelPeriodConflict(asset);
  // 영위 기간이 켜져 있으면 켤 수 없다. 둘 다 켜진 저장 상태에서는 끌 수 있어야 해소되므로 막지 않는다.
  const blockedByPeriod = !on && nblRevenuePeriodOn(asset);

  const areaSum = sumAreas(...rows.map((r) => parseFloat(r.landArea) || 0));
  const landArea = parseFloat(asset.acquisitionArea || "0") || 0;

  // 켤 때 행이 2건 미만이면 빈 행으로 2건까지 채운다 — 핸들러에서만(useEffect 금지). 끌 때는 행을 보존한다(다시 켜면 복원).
  function toggle(checked: boolean) {
    if (!checked) return onAssetChange({ nblRevenuePerParcel: false });
    const filled = [...rows];
    while (filled.length < REVENUE_PARCEL_MIN) filled.push(newParcel());
    onAssetChange({ nblRevenuePerParcel: true, nblRevenueParcels: filled });
  }
  const patchRow = (i: number, patch: Partial<NblRevenueParcelFormItem>) => onAssetChange({ nblRevenueParcels: rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)) });

  return (
    <ToggleCard
      data-testid="nbl-revenue-parcel-toggle"
      data-field="nblRevenuePerParcel"
      tone="violet"
      title="이 토지의 수입금액을 필지별로 구분할 수 있습니다"
      description={
        conflict ? (
          <span data-testid="nbl-revenue-parcel-period-exclusive-notice">{REVENUE_PARCEL_PERIOD_EXCLUSIVE_MESSAGE}</span>
        ) : (
          "영 §168의11② 후단 — 필지마다 수입금액비율을 따로 계산해, 기준을 충족한 필지의 면적만 사업용으로 봅니다. 미달한 필지는 다른 요건으로 다시 따집니다."
        )
      }
      checked={on}
      onCheckedChange={toggle}
      disabled={blockedByPeriod}
      disabledReason={
        <span data-testid="nbl-revenue-parcel-period-exclusive-notice">
          아래 「소유기간 중 이 업종을 개시했거나 폐업했습니다」를 켠 상태에서는 필지별 계산을 쓸 수 없습니다. 그 토글을 끄면 켤 수 있습니다.
        </span>
      }
    >
      {/* 둘 다 켠 저장 상태(복원)에서는 행 입력을 펼치지 않는다 — 엔진은 영위 기간을 따르고 행을 읽지 않으며, 두 토글 중 하나를 꺼야 풀린다. 카드가 짧아야 검증 점프가 토글 스위치로 간다. */}
      {!conflict && (
        <div className="space-y-3" data-testid="nbl-revenue-parcel">
          <ToneCard tone="amber">
            <p className="text-caption leading-snug" data-testid="nbl-revenue-parcel-unsupported-notice">
              필지별로 계산할 때는 전세금·보증금 간주임대료와 공통수입 안분을 반영하지 못합니다. 보증금이나 공통수입이 있으면 이 토글을 끄세요 — 끄면 필지를 합친 하나의 토지로 계산합니다.
            </p>
          </ToneCard>
          <ToneCard tone="amber">
            <p className="text-caption leading-snug" data-testid="nbl-revenue-parcel-period-exclusive-notice">
              필지별 계산을 켜면 「소유기간 중 이 업종을 개시했거나 폐업했습니다」는 쓸 수 없습니다. 업종·개시일·직전 영위일수는 모든 필지에 같이 적용합니다.
            </p>
          </ToneCard>

          <div className="space-y-2" data-testid="nbl-revenue-parcel-rows">
            {rows.map((r, i) => (
              <div key={r.id} data-testid={`nbl-revenue-parcel-row-${i}`} data-field={`nblRevenueParcels.${r.id}.id`}>
                <ToneCard
                  tone="slate"
                  title={`필지 ${i + 1}`}
                  titleExtra={
                    rows.length > REVENUE_PARCEL_MIN ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="xs"
                        className="ml-auto"
                        data-testid={`nbl-revenue-parcel-remove-${i}`}
                        onClick={() => onAssetChange({ nblRevenueParcels: rows.filter((_, idx) => idx !== i) })}
                      >
                        삭제
                      </Button>
                    ) : undefined
                  }
                >
                  {PARTS.map(({ part, testId, label, unit, hint }) => (
                    <FieldCard key={part} field={`nblRevenueParcels.${r.id}.${part}`} label={label} unit={unit} hint={hint} stacked>
                      {part === "landArea" ? (
                        <DecimalInput value={r[part]} onChange={(v) => patchRow(i, { [part]: v })} data-testid={`nbl-revenue-parcel-row-${i}-${testId}`} />
                      ) : (
                        <CurrencyInput label={`필지 ${i + 1} ${label}`} hideLabel hideUnit value={r[part]} onChange={(v) => patchRow(i, { [part]: v })} data-testid={`nbl-revenue-parcel-row-${i}-${testId}`} />
                      )}
                    </FieldCard>
                  ))}
                </ToneCard>
              </div>
            ))}
            {/* 목록 수준 오류(면적 합)의 앵커 — 행 전체가 아니라 추가 버튼·면적 합 안내만 감싼다(검증 점프가 가운데로 스크롤하고 첫 입력칸에 포커스를 둔다 — 행 전체면 화면 밖이 된다). */}
            <div className="space-y-2" data-field="nblRevenueParcels">
              <Button type="button" variant="outline" size="sm" data-testid="nbl-revenue-parcel-add" onClick={() => onAssetChange({ nblRevenueParcels: [...rows, newParcel()] })}>
                + 필지 추가
              </Button>
              <p className="text-caption text-muted-foreground leading-snug" data-testid="nbl-revenue-parcel-area-sum">
                {landArea > 0
                  ? `필지 면적의 합 ${areaSum.toLocaleString("ko-KR")}㎡ / 토지 면적 ${landArea.toLocaleString("ko-KR")}㎡${toAreaMicro(areaSum) !== toAreaMicro(landArea) ? " — 두 값이 같아야 계산할 수 있습니다." : ""}`
                  : "양도하는 토지의 면적(㎡)을 먼저 입력하세요 — 필지 면적의 합이 그 면적과 같아야 합니다."}
              </p>
            </div>
          </div>
        </div>
      )}
    </ToggleCard>
  );
}
