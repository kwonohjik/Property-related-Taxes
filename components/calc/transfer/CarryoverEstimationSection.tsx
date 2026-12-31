"use client";

/**
 * 이월과세(증여) ② 증여자 취득가액 — 환산 방식 선택 + 입력 패널
 *
 * useEstimatedAcquisition === true 시에만 렌더됨.
 * 환산 방식 3가지: general(일반 기준시가) / phd(개별주택가격 미공시) / apd(공동주택 최초고시 전)
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DEBT_GIFT_PART_ONLY_HINT } from "./CarryoverGiftDebtSection";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { PreHousingDisclosureSection } from "./PreHousingDisclosureSection";
import { CarryoverLandStdPriceFields } from "./CarryoverLandStdPriceFields";
import { isFractionalOwnership } from "@/lib/calc/transfer-tax-api-helpers";
import { estimatedDeductionRate } from "@/lib/tax-engine/legal-codes/transfer-nbl";
import { applyRate } from "@/lib/tax-engine/tax-utils";
import { useAssetUnregistered } from "./use-asset-unregistered";
import { carryoverEstimationModeSupported } from "@/lib/calc/phd-toggle-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { CarryoverTaxationForm, CarryoverEstimationMode } from "@/lib/stores/calc-wizard-asset-carryover";
import { CARRYOVER_DEFAULTS } from "@/lib/stores/calc-wizard-asset-carryover";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

// ── 법령 배지 ────────────────────────────────────────────────────
function LegalBadge({ text }: { text: string }) {
  return (
    <span className="inline-flex items-center rounded border border-border bg-background px-1.5 py-0.5 text-micro font-medium text-muted-foreground">
      {text}
    </span>
  );
}

// ── 환산 방식 옵션 ────────────────────────────────────────────────
const ESTIMATION_MODE_OPTIONS: {
  value: CarryoverEstimationMode;
  label: string;
  description: string;
}[] = [
  {
    value: "general",
    label: "일반 기준시가 환산",
    description: "취득시·양도시 공동주택가격(또는 개별주택가격)을 직접 입력 (§97①1호 나목, 시행령 §176의2②)",
  },
  {
    value: "phd",
    label: "개별주택가격 미공시 §164⑦",
    description: "증여자 취득 당시 개별주택가격이 공시되지 않은 경우 — 3-시점 환산 방식 적용",
  },
  {
    value: "apd",
    label: "공동주택 최초고시 전 취득",
    description: "공동주택(아파트 등) 최초 공시일 이전에 증여자가 취득한 경우",
  },
];

const LAND_GENERAL_DESCRIPTION = "취득시·양도시 토지 기준시가(개별공시지가 × 면적)를 입력 (§97①1호 나목, 시행령 §176의2②)";

/** 분양권·입주권 기준시가 = 납입액 + 프리미엄(「소득세법 시행령」 제165조 제1항). */
const RIGHT_STD_DESCRIPTION = "취득일·양도일까지 납입한 금액 + 프리미엄(시행령 §165①)을 합계로 입력 (§97①1호 나목, 시행령 §176의2②)";
const RIGHT_STD_HINT = "까지 납입한 금액 + 프리미엄 상당액의 합계(「소득세법 시행령」 제165조 제1항)";

const BUILDING_TOTAL_HINT = "토지분(㎡당 개별공시지가 × 토지 면적 — 소득세법 §99①1호 가목) + 건물분(국세청 건물 기준시가 — 같은 호 나목) 합계";

interface Props {
  asset: AssetForm;
  carryover: CarryoverTaxationForm;
  transferDate: string;
  onCarryoverChange: (patch: Partial<CarryoverTaxationForm>) => void;
  onAssetChange: (patch: Partial<AssetForm>) => void;
  /** 일반건물 건물 파트면 앵커 키가 `buildingCarryover.*` — `CarryoverGiftBlock`의 같은 prop */
  part?: "land" | "building";
  /** 함께 양도하는 두 번째 이후 자산 — 환산 방식은 `general`만(PR-0c). `CarryoverGiftBlock`의 같은 prop */
  isNonPrimaryAsset?: boolean;
  /** 당초 증여 때 채무를 인수해 시나리오 A를 증여분·채무 인수 부분으로 나누는 입력인가 — 환산 기준시가가 증여분에만 적용된다는 안내(`CarryoverGiftBlock`이 같은 술어로 만든다) */
  debtPiecesOn?: boolean;
}

export function CarryoverEstimationSection({
  asset,
  carryover: c,
  transferDate,
  onCarryoverChange,
  onAssetChange,
  part = "land",
  isNonPrimaryAsset,
  debtPiecesOn,
}: Props) {
  const unregistered = useAssetUnregistered(asset, part);
  const isBuildingPart = part === "building";
  // 건물(토지 제외) — 기준시가는 토지분(가목) + 건물분(나목) 합계다. 주택 문구(공동·개별주택가격)를 보이면 토지분만 넣기 쉽고, 그러면 소유자 분리 건물 파트 취득가액이
  //   조용히 0이 된다(계획서 building-std-remaining-fixes §3 V8-3). 건물 파트(`part="building"`)는 일반건물 전용이라 여기 걸리지 않는다.
  const buildingOnlyLand = !isBuildingPart && asset.assetKind === "building";
  /**
   * 이 자산이 지원하는 환산 방식만 연다(`carryoverEstimationModeSupported` — ⑧·④와 같은 술어, H-6).
   * 일반건물은 `general`만 — 엔진이 PHD·APD를 읽지 않아 고르면 칸이 없는 막다른 길이거나 고른 방식이 반영되지 않는다.
   * 세션에 PHD·APD가 남은 경우(구형 입력)엔 라디오가 비선택 상태가 되고 ⑧이 다시 고르게 한다.
   */
  const supportOpts = { isNonPrimary: isNonPrimaryAsset, separateLand: asset.hasSeperateLandAcquisitionDate };
  const isLand = asset.assetKind === "land";
  const isRight = asset.assetKind === "presale_right" || asset.assetKind === "right_to_move_in";
  const modeOptions = ESTIMATION_MODE_OPTIONS.filter((o) => carryoverEstimationModeSupported(asset.assetKind, o.value, supportOpts))
    .map((o) => {
      if (o.value !== "general") return o;
      if (isLand) return { ...o, description: LAND_GENERAL_DESCRIPTION };
      return isRight ? { ...o, description: RIGHT_STD_DESCRIPTION } : o;
    });
  // 개산공제율 — 엔진과 같은 판정(분양권·입주권은 §163⑥4호 1%).
  const deductionRate = estimatedDeductionRate(unregistered, asset.assetKind);
  const deductionPct = `${deductionRate * 100}%`;
  const phdPanelsOpen = carryoverEstimationModeSupported(asset.assetKind, "phd", supportOpts);
  /** 컴패니언에 phd·apd 가 남은 옛 입력 — 라디오는 비선택이 되고 ⑧이 막으므로, 왜 다시 고르는지 알린다(선택을 바꿀 입력 경로는 위 라디오가 유지한다). */
  const staleUnsupportedMode =
    !!isNonPrimaryAsset && (c.estimationMode === "phd" || c.estimationMode === "apd");
  return (
    <div className="space-y-3">
      {/* 환산 방식 선택 */}
      <div className="space-y-1.5">
        <p className="text-sm font-medium text-amber-800 dark:text-amber-200">환산 방식 선택</p>
        <RadioCardGroup
          name={`carryoverEstimationMode-${asset.assetId ?? "primary"}`}
          data-field={isBuildingPart ? "buildingCarryover.estimationMode" : "carryover.estimationMode"}
          tone="amber"
          layout="stack"
          options={modeOptions}
          value={modeOptions.some((o) => o.value === c.estimationMode) ? (c.estimationMode ?? "") : ""}
          onChange={(v) =>
            onCarryoverChange({ estimationMode: v as CarryoverEstimationMode })
          }
        />
        {staleUnsupportedMode && (
          <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="carryover-companion-mode-notice">
            함께 양도 자산의 이월과세는 「일반 기준시가 환산」만 지원합니다 — 이전에 고른 방식은 계산에 반영되지 않으므로 환산 방식을 다시 선택하세요.
          </p>
        )}
      </div>

      {/* 일반 기준시가 환산 입력 */}
      {c.estimationMode === "general" && (
        <div className="rounded-md border border-amber-200/70 bg-amber-50/60 p-3 space-y-3 dark:bg-amber-950/40">
          <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
            취득시·양도시 기준시가 입력
          </p>
          <p className="text-xs text-muted-foreground">
            환산취득가 = 양도가액 × <Frac top="취득시 기준시가" bottom="양도시 기준시가" />
            <br />
            개산공제 = 취득시 기준시가 × {deductionPct} (소득세법 시행령 §163⑥)
          </p>

          {/*
            지분(공유) 모드 — 기준시가 2칸은 ④ 변환에서 **의도적으로 미스케일**이다
            (`transfer-tax-api-carryover.ts` topLevelOverrides · `-gb-carryover.ts` PART_SCALE).
            위 환산 산식에서 분자·분모로 함께 나타나 지분율이 약분되므로, 두 칸 모두
            공시된 가격(물건 전체 기준)을 그대로 넣어야 기준이 맞는다.
            판정 술어는 `OwnershipRatioInput`과 동일 소스(`isFractionalOwnership`).
          */}
          {isFractionalOwnership(asset) && (
            <p className="text-xs text-amber-800 dark:text-amber-200">
              지분 모드 — 취득시·양도시 기준시가는 공시된 가격(물건 전체 기준)을 두 칸 모두 그대로
              입력합니다. 지분율로 나누지 않습니다.{isLand && " 면적도 물건 전체 면적을 입력합니다."}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <LawArticleModal legalBasis="소득세법 시행령 §163 ⑥" label="시행령 §163⑥" />
          </div>

          {isLand ? (
            <CarryoverLandStdPriceFields
              asset={asset}
              carryover={c}
              transferDate={transferDate}
              onCarryoverChange={onCarryoverChange}
              onAssetChange={onAssetChange}
              debtPiecesOn={debtPiecesOn}
            />
          ) : (
            <>
              <FieldCard
                field={isBuildingPart ? "buildingCarryover.donorStandardPriceAtAcquisition" : "carryover.donorStandardPriceAtAcquisition"}
                label="취득시 기준시가"
                hint={(isRight ? "증여자 취득일" + RIGHT_STD_HINT : buildingOnlyLand ? "증여자 취득일 기준 " + BUILDING_TOTAL_HINT : "증여자 취득일 기준 공동주택가격 또는 개별주택가격 (부동산공시가격알리미 조회)") + (debtPiecesOn ? DEBT_GIFT_PART_ONLY_HINT : "")}
                trailing={<LegalBadge text="시행령 §176의2②" />}
              >
                <CurrencyInput
                  label=""
                  value={c.donorStandardPriceAtAcquisition}
                  onChange={(v) => onCarryoverChange({ donorStandardPriceAtAcquisition: v })}
                />
              </FieldCard>

              <FieldCard
                field="carryover.donorStandardPriceAtTransfer"
                label="양도시 기준시가"
                hint={(isRight ? "양도일" + RIGHT_STD_HINT : buildingOnlyLand ? "양도일 기준 " + BUILDING_TOTAL_HINT : "양도일 기준 공동주택가격 또는 개별주택가격 (부동산공시가격알리미 조회)") + (debtPiecesOn ? DEBT_GIFT_PART_ONLY_HINT : "")}
              >
                <CurrencyInput
                  label=""
                  value={c.donorStandardPriceAtTransfer}
                  onChange={(v) => onCarryoverChange({ donorStandardPriceAtTransfer: v })}
                />
              </FieldCard>
            </>
          )}

          {/* 환산취득가 미리보기 */}
          {parseAmount(c.donorStandardPriceAtAcquisition) > 0 &&
            parseAmount(c.donorStandardPriceAtTransfer) > 0 && (
              <div className="rounded bg-amber-100/60 border border-amber-200 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 dark:bg-amber-900/40">
                <span className="font-medium">개산공제 (참고{isFractionalOwnership(asset) && " · 지분율 적용 전"})</span>
                <br />
                개산공제 = 취득시 기준시가{" "}
                <span className="font-mono tabular-nums whitespace-nowrap">
                  {parseAmount(c.donorStandardPriceAtAcquisition).toLocaleString("ko-KR")}
                </span>{" "}
                × {deductionPct} ={" "}
                <span className="font-mono tabular-nums whitespace-nowrap">
                  {applyRate(parseAmount(c.donorStandardPriceAtAcquisition), deductionRate).toLocaleString("ko-KR")}
                </span>
              </div>
            )}
        </div>
      )}

      {/* PHD §164⑦ 입력 — PreHousingDisclosureSection 재사용 */}
      {phdPanelsOpen && c.estimationMode === "phd" && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground text-amber-700 dark:text-amber-300">
            증여자 취득일이 개별주택가격 최초 고시 이전인 경우, 3-시점 기준시가로 취득시가를 역산합니다.
            <br />
            취득일은 증여자 취득일(위 ① 섹션 입력값)을 사용합니다.
          </p>
          <PreHousingDisclosureSection
            asset={{
              ...asset,
              // 증여자 취득일을 acquisitionDate로 주입 — PHD 3-시점 역산의 취득 시점
              acquisitionDate: c.donorAcquisitionDate || asset.acquisitionDate,
              usePreHousingDisclosure: true,
            }}
            transferDate={transferDate}
            onChange={(patch) => {
              // PHD 필드는 asset 수준 phdXxx 필드에 저장 (기존 PHD와 동일 경로)
              // usePreHousingDisclosure 변경은 무시 (carryover 모드 선택으로 제어)
              const { usePreHousingDisclosure: _, ...rest } = patch;
              onAssetChange(rest);
            }}
          />
        </div>
      )}

      {/* APD — 공동주택 최초고시 전 (PHD와 동일 경로 재사용) */}
      {phdPanelsOpen && c.estimationMode === "apd" && (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground text-amber-700 dark:text-amber-300">
            공동주택(아파트 등)이 최초로 공시된 날 이전에 증여자가 취득한 경우,
            최초공시일을 기준으로 공동주택가격 3-시점 역산을 적용합니다.
          </p>
          <PreHousingDisclosureSection
            asset={{
              ...asset,
              acquisitionDate: c.donorAcquisitionDate || asset.acquisitionDate,
              usePreHousingDisclosure: true,
            }}
            transferDate={transferDate}
            // APD는 방식이 공동주택이다 — 라디오 없이 공동주택으로 그린다(`isPhdApartment`)
            housingTypeFixed
            onChange={(patch) => {
              const { usePreHousingDisclosure: _, ...rest } = patch;
              onAssetChange(rest);
            }}
          />
        </div>
      )}
    </div>
  );
}

const _defaults = CARRYOVER_DEFAULTS;
