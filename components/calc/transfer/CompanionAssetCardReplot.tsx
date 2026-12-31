/** 환지처분(감환지·증환지) 입력 섹션 — CompanionAssetCard 800줄 정책 분리 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { multiplyByArea } from "@/lib/tax-engine/area-utils";

export const AREA_INPUT_CLASS = "w-full border rounded-md px-3 py-2 text-sm bg-background";

export function calcDayAfter(dateStr: string): string {
  const d = new Date(dateStr);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().split("T")[0];
}

export function calcEffectiveArea(prior: string, allocated: string, entitlement: string): string {
  const p = parseFloat(prior);
  const a = parseFloat(allocated);
  const e = parseFloat(entitlement);
  if (p > 0 && a > 0 && e > 0) return String((p * a / e).toFixed(4));
  return "";
}

/** 환지처분 (감환지) 입력 섹션 */
export function ReplotReductionFields({
  asset,
  onChange,
}: {
  asset: AssetForm;
  onChange: (d: Partial<AssetForm>) => void;
}) {
  const effArea = calcEffectiveArea(asset.priorLandArea, asset.allocatedArea, asset.entitlementArea);
  const ent = parseFloat(asset.entitlementArea ?? "");
  const alloc = parseFloat(asset.allocatedArea ?? "");
  const isIncrease = ent > 0 && alloc > 0 && ent < alloc;

  return (
    <div className="space-y-3 rounded-md border border-amber-200 bg-amber-50/40 p-3 dark:bg-amber-950/40">
      <p className="text-xs text-amber-800 dark:text-amber-200">
        권리면적·교부면적·종전면적을 입력하면 의제 취득면적이 자동 계산됩니다.
        <span className="ml-1 text-muted-foreground">(소득령 §162①9호 단서)</span>
      </p>

      <div className="space-y-1.5">
        <label className="text-sm font-medium">환지처분 공고일</label>
        <DateInput
          data-field="replottingConfirmDate"
          value={asset.replottingConfirmDate}
          onChange={(v) => onChange({ replottingConfirmDate: v })}
        />
        {asset.replottingConfirmDate && (
          <p className="text-xs text-blue-700 dark:text-blue-400">
            취득일은 ③ 취득정보에 환지 이전 원취득일을 입력하세요
          </p>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="space-y-1" data-field="entitlementArea">
          <label className="text-xs text-muted-foreground">
            권리면적 (㎡)
            <span title="환지예정지 지정 시 받기로 한 면적" className="ml-1 cursor-help text-muted-foreground">ⓘ</span>
          </label>
          <DecimalInput
            value={asset.entitlementArea}
            onChange={(v) => {
              const eff = calcEffectiveArea(asset.priorLandArea, asset.allocatedArea, v);
              onChange({ entitlementArea: v, acquisitionArea: eff });
            }}
          />
        </div>
        <div className="space-y-1" data-field="allocatedArea">
          <label className="text-xs text-muted-foreground">
            교부면적 (㎡)
            <span title="환지처분 확정 후 실제 교부받은 면적. 양도면적으로 자동 적용됩니다." className="ml-1 cursor-help text-muted-foreground">ⓘ</span>
          </label>
          <DecimalInput
            value={asset.allocatedArea}
            onChange={(v) => {
              const eff = calcEffectiveArea(asset.priorLandArea, v, asset.entitlementArea);
              onChange({ allocatedArea: v, transferArea: v, acquisitionArea: eff });
            }}
          />
        </div>
        <div className="space-y-1" data-field="priorLandArea">
          <label className="text-xs text-muted-foreground">
            종전면적 (㎡)
            <span title="환지 전 보유했던 원래 면적. 의제취득면적 = 종전면적 × 「교부면적을 권리면적으로 나눈 비율」" className="ml-1 cursor-help text-muted-foreground">ⓘ</span>
          </label>
          <DecimalInput
            value={asset.priorLandArea}
            onChange={(v) => {
              const eff = calcEffectiveArea(v, asset.allocatedArea, asset.entitlementArea);
              onChange({ priorLandArea: v, acquisitionArea: eff });
            }}
          />
        </div>
      </div>

      {isIncrease ? (
        <p className="text-xs text-orange-700 dark:text-orange-300">
          ⚠ 증환지(권리 {ent}㎡ &lt; 교부 {alloc}㎡) — 증환지는 아래 옵션을 선택하세요.
        </p>
      ) : effArea ? (
        <div className="rounded bg-amber-100 dark:bg-amber-950/30 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 space-y-0.5">
          <div>
            의제 취득면적:{" "}
            <strong>
              {asset.priorLandArea}㎡ × <Frac top={`${asset.allocatedArea}㎡`} bottom={`${asset.entitlementArea}㎡`} /> = {effArea}㎡
            </strong>{" "}(자동 적용)
          </div>
          <div>양도면적: <strong>{asset.allocatedArea}㎡</strong> (= 교부면적)</div>
        </div>
      ) : null}
    </div>
  );
}

/** 환지처분 (증환지) 입력 섹션 */
export function ReplotIncreaseFields({
  asset,
  onChange,
  onAddAsset,
  hasIncrementAsset = false,
}: {
  asset: AssetForm;
  onChange: (d: Partial<AssetForm>) => void;
  onAddAsset?: (patch: Partial<AssetForm>) => void;
  /**
   * 증환지 **증가분 자산이 이미 목록에 있는가** — 폼의 사실이다.
   *
   * 🔴 종전에는 이 자리에 `useState(false)`가 있었다. 자산 카드를 접었다 펴거나 단계를
   *    오가면 컴포넌트가 재마운트되어 false로 돌아가고, 「+ 증가분 자산 자동 추가」 버튼이
   *    다시 떠 **중복 자산이 만들어졌다**(2026-09-07 대장 재대조). 추가 여부는 컴포넌트의
   *    기억이 아니라 `assets`에 그 자산이 있는지로 판정한다.
   */
  hasIncrementAsset?: boolean;
}) {
  const increaseAdded = hasIncrementAsset;

  const alloc = parseFloat(asset.allocatedArea ?? "");
  const ent = parseFloat(asset.entitlementArea ?? "");
  const increaseM2 = alloc > 0 && ent > 0 && alloc > ent ? alloc - ent : null;

  function handleAddIncrease() {
    if (!increaseM2 || !onAddAsset) return;
    const areaStr = increaseM2.toFixed(4);
    // 양도당시 ㎡당 기준시가는 동일 필지라 복사, 총액은 증가분 면적으로 재계산(§166⑥ 안분 키)
    const perSqm = parseFloat(asset.standardPricePerSqmAtTransfer || "");
    const stdTotalAtTransfer =
      isFinite(perSqm) && perSqm > 0 ? String(multiplyByArea(perSqm, increaseM2)) : "";
    onAddAsset({
      assetLabel: "증환지 증가분",
      assetKind: "land",
      // 증가분 취득일 = 환지처분 공고일 익일 (당초분은 원취득일이라 그대로 복사하지 않음)
      acquisitionDate: asset.replottingConfirmDate ? calcDayAfter(asset.replottingConfirmDate) : "",
      acquisitionArea: areaStr,
      transferArea: areaStr,
      areaScenario: "same",
      acquisitionCause: "purchase",
      isPrimaryForHouseholdFlags: false,
      isReplotIncrement: true, // 당초분(assets[0])에서 양도시 기준시가 live fallback 대상
      // ── 당초분과 동일 필드 자동 복사 (동일 필지·동일 양도시점) ──
      addressRoad: asset.addressRoad,
      addressJibun: asset.addressJibun,
      addressDetail: asset.addressDetail,
      addressDong: asset.addressDong,
      addressHo: asset.addressHo,
      buildingName: asset.buildingName,
      longitude: asset.longitude,
      latitude: asset.latitude,
      landNature: asset.landNature,
      standardPricePerSqmAtTransfer: asset.standardPricePerSqmAtTransfer,
      standardPriceAtTransfer: stdTotalAtTransfer,
      standardPriceAtTransferLabel: asset.standardPriceAtTransferLabel,
      regionCode: asset.regionCode,
      addressPnu: asset.addressPnu, // 건물 기준시가 모달 건축물대장 조회용(당초분과 동일 필지)
      acquisitionSigunguCode: asset.acquisitionSigunguCode,
      nblLandSigunguCode: asset.nblLandSigunguCode,
      nblLandSigunguName: asset.nblLandSigunguName,
      nblLandBjdongCode: asset.nblLandBjdongCode,
    });
  }

  return (
    <div className="space-y-3 rounded-md border border-orange-200 bg-orange-50/40 p-3 dark:bg-orange-950/40">
      <p className="text-xs text-orange-800 dark:text-orange-200">
        증환지: 권리면적 초과분은 환지처분 공고일 익일에 별도 취득한 것으로 봅니다.
        이 자산에는 <strong>원래 토지분</strong>만 입력하고,
        증가분 자산을 자동 추가하여 취득가액을 별도 입력하세요.
      </p>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 md:items-start">
        <div className="space-y-1.5">
          <label className="text-sm font-medium">환지처분 공고일</label>
          <DateInput
            value={asset.replottingConfirmDate}
            onChange={(v) => onChange({ replottingConfirmDate: v })}
            data-testid="replot-inc-confirm-date"
            data-field="replottingConfirmDate"
          />
          {asset.replottingConfirmDate && (
            <p className="text-xs text-blue-700 dark:text-blue-400">
              증가분 취득일 = {asset.replottingConfirmDate} 다음날 · 당초분 취득일은 ③ 취득정보에 원취득일을 입력하세요
            </p>
          )}
        </div>
        {/*
          종전토지 면적 = 당초분의 **취득 당시 면적**(`acquisitionArea`) — 산정 방식과 무관하게 여기서 받는다
          (2026-09-30 A1). 종전에는 ③ 취득정보의 기준시가 면적 칸(환산 모드 전용)에만 있어 실거래가
          모드에서는 ⑧이 요구하는데 **넣을 칸이 없었다**. 실거래가 모드에서도 비사업용 토지 판정이 이
          면적을 쓴다(`non-business-land/form-mapper.ts`). 환산 모드의 ③ 칸은 같은 값을 공유한다
          (「일반」·「일부 양도」의 ① 면적 칸과 같은 배치).
        */}
        <div className="space-y-1.5" data-field="acquisitionArea">
          <label className="text-sm font-medium">
            종전토지 면적 (취득 당시 ㎡)
            <span title="환지 전에 취득한 원래 토지의 면적 — 당초분 자산의 취득면적입니다." className="ml-1 cursor-help text-muted-foreground">ⓘ</span>
          </label>
          <DecimalInput
            value={asset.acquisitionArea}
            onChange={(v) => onChange({ acquisitionArea: v })}
            data-testid="replot-inc-prior-area"
          />
        </div>
        <div className="space-y-1.5" data-field="transferArea">
          <label className="text-sm font-medium">
            권리면적 (양도 당시 ㎡)
            <span title="환지처분 전 권리면적 — 환지예정지 지정 시 받기로 한 면적. 당초분 자산의 양도면적이 됩니다." className="ml-1 cursor-help text-muted-foreground">ⓘ</span>
          </label>
          <DecimalInput
            value={asset.entitlementArea}
            onChange={(v) => onChange({ entitlementArea: v, transferArea: v })}
            data-testid="replot-inc-entitlement-area"
          />
        </div>
        <div className="space-y-1.5">
          <label className="text-sm font-medium">
            교부면적 (전체 받은 ㎡)
            <span title="환지처분으로 실제 교부받은 전체 면적. 증환지는 교부>권리이며, 초과분(교부−권리)이 증가분 자산으로 분리됩니다. 당초분 자산의 양도면적은 권리면적입니다." className="ml-1 cursor-help text-muted-foreground">ⓘ</span>
          </label>
          <DecimalInput
            value={asset.allocatedArea}
            onChange={(v) => onChange({ allocatedArea: v })}
            data-testid="replot-inc-allocated-area"
          />
        </div>
      </div>

      {increaseM2 !== null && (
        increaseAdded ? (
          <div className="rounded bg-green-100 dark:bg-green-950/30 px-3 py-2 text-xs text-green-800 dark:text-green-200 flex items-center gap-1.5">
            <span>✓</span>
            <span>
              증가분 자산 <strong>{increaseM2.toFixed(2)}㎡</strong>가 추가됨 — 양도가액은 <strong>맨 위 “총 양도가액”</strong>에, 취득가액(청산금)은 <strong>아래 “증환지 증가분” 카드</strong>에 입력하세요.
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="rounded bg-orange-100 dark:bg-orange-950/30 px-3 py-2 text-xs text-orange-800 dark:text-orange-200">
              증가분 <strong>{increaseM2.toFixed(2)}㎡</strong> (= 교부 {alloc}㎡ − 권리 {ent}㎡) 별도 취득
            </div>
            {onAddAsset && (
              <button
                type="button"
                onClick={handleAddIncrease}
                data-testid="replot-inc-add-btn"
                className="w-full rounded-md border border-orange-300 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-orange-700 hover:bg-orange-50 transition-colors dark:text-orange-300"
              >
                + 증가분 {increaseM2.toFixed(2)}㎡ 자산 자동 추가
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}
