"use client";

/**
 * 토지/건물 취득·양도가액 독립 산정 섹션 (소득세법 시행령 §166⑥)
 *
 * `hasSeperateLandAcquisitionDate === true` 시 항상 렌더(토지·건물 취득일이 다른 자산).
 *
 * 취득 축: 토지·건물 각각 4방식(실거래가·환산취득가·감정가액·매매사례가액) **독립** 선택.
 *
 * ⚠️ **양도 축(구분/일괄 + 양도시 기준시가)은 `LandBuildingSaleSplitSection`으로 분리**됐다
 * (2026-07-29) — 계산 규칙 순서가 ① 양도가액 구분 → ② 취득가액이라 축 A가 **앞**에 렌더된다.
 *
 * 계획서: docs/02-design/features/transfer-land-building-independent-valuation-mode.plan.md (§8)
 * · UI 설계: transfer-land-building-independent-valuation-mode.ui.design.md (§2)
 *
 * 미입력 시 엔진 동작(`transfer-tax-split-gain.ts`):
 *   실가·감정: 한쪽만 입력 → 반대쪽 = 총액 − 입력값(잔액) / 둘 다 미입력 → 취득시 기준시가 비율 안분.
 *   매매사례: 파트별 입력 우선, 미입력 시 §166⑥ "구분 불분명" → 취득시 기준시가 비율 안분.
 *   환산: 파트 양도가 × (파트 취득시/양도시 기준시가).
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { InheritanceIncidentalCostField } from "./inheritance/InheritanceIncidentalCostField";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { AcqBuildingStdField } from "./AcqBuildingStdField";
import { TransferLandStdPartCard } from "./TransferStdPriceCards";
import { TransferBuildingStdPartCard } from "./TransferStdPriceCards";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { stdPriceAddressOf } from "@/components/calc/transfer/asset-std-price-address";
import type { PartAcqMode } from "@/lib/calc/transfer-tax-split-acq-mode";
import { capexHint } from "./capexHint";
import { partDonorEstimated } from "@/lib/calc/transfer-land-part-cause";
import { ACQ_MODE_OPTIONS, PartAcqInputs } from "./PartAcqInputs";
import { LandSec164Card } from "./LandSec164Card";
import { BuildingSec164Card } from "./BuildingSec164Card";
import { HouseLandSec164Card } from "./HouseLandSec164Card";
import { HouseFirstDisclosureEntryCard } from "./HouseFirstDisclosureFields";
import { houseLandSec164Applies } from "@/lib/calc/transfer-house-land-sec164-bridge";
import { buildingSec164Applies } from "@/lib/calc/transfer-building-sec164-bridge";
import { BUILDING_CAUSE_META, LAND_CAUSE_META } from "./land-cause-meta";
import { isPreDeemedLandPart } from "@/lib/tax-engine/transfer-split-part-cause";
import { sharesAcqLandPriceYear } from "@/lib/calc/building-std-batch-apply";
import { acqLandPriceFillOf } from "@/lib/calc/building-std-batch-apply";
import { landPriceFillPatch } from "@/lib/calc/building-std-batch-apply";
import { LandSec164PerSqmButton } from "./LandSec164PerSqmButton";
import { splitLandSec164ButtonShown } from "@/lib/calc/building-land-sec164";

export type { PartAcqMode };

interface Props {
  /**
   * 토지를 상속·증여로 취득한 매매 건물(D1-2) — 호출부가 `effectiveLandAcquisitionCause`로 **1회 계산해 주입**한다.
   * 있으면 토지 방식은 실거래가(평가액) 고정 안내, 토지 가액 칸 라벨은 평가액 문구가 된다(추계 불가 — 영 §163⑨).
   * P3 A `"carryover_gift"`(토지 이월과세)도 같은 고정·라벨이고, 영 §163⑨ 단서 카드(1990.8.30.·2005.4.30. 전 상속·증여)는 열지 않는다 —
   * 이월과세 증여는 양도일 전 10년 안이라 단서 구간에 닿지 않는다(`landCauseDisplay`).
   */
  landCause?: "" | "inheritance" | "gift" | "carryover_gift";
  /**
   * 건물을 상속·증여로 취득하고 토지는 매수한 자산(D2-2) — 호출부가 `effectiveBuildingCauseMix`로 1회 계산해 주입. 있으면 건물 방식은
   * 실거래가(평가액) **고정 칩**이고 건물 가액 칸 라벨은 「건물 상속개시일 평가액」·「건물 증여 신고가액」이다(영 §163⑨ — 추계 불가).
   * 토지는 매매라 4방식 그대로다. `landCause`(토지가 상속·증여인 D1)와 동시에 서지 않는다.
   */
  buildingCause?: "" | "inheritance" | "gift" | "carryover_gift";
  /** 토지·건물 소유자 분리 — 본인 소유하지 않는 파트는 모드 선택 비노출 */
  selfOwns: "both" | "building_only" | "land_only";
  /** 부담부증여(§159 자동 산정) — 파트별 모드·양도 분리 선택 자체를 숨긴다(안내만 표시) */
  isBurdenedGift?: boolean;

  landAcqMode: PartAcqMode;
  onLandAcqModeChange: (v: PartAcqMode) => void;
  buildingAcqMode: PartAcqMode;
  onBuildingAcqModeChange: (v: PartAcqMode) => void;

  landAcquisitionPrice: string;
  onLandAcquisitionPriceChange: (v: string) => void;
  buildingAcquisitionPrice: string;
  onBuildingAcquisitionPriceChange: (v: string) => void;
  landSalesCaseValue: string;
  onLandSalesCaseValueChange: (v: string) => void;
  buildingSalesCaseValue: string;
  onBuildingSalesCaseValueChange: (v: string) => void;
  landDirectExpenses: string;
  onLandDirectExpensesChange: (v: string) => void;
  buildingDirectExpenses: string;
  onBuildingDirectExpensesChange: (v: string) => void;

  /** 별개 취득(취득시기 상이) — 축 A 파트별 필수 + 축 B 파트별 독립 입력 게이트 */
  isSeparateAcq?: boolean;
  /**
   * 취득시 기준시가가 **실제로 계산에 쓰이는가** — `requiresAcqStdPrice` 술어 결과.
   * 엔진·validate와 단일 소스를 공유하기 위해 **호출부가 계산해 주입**한다(재파생 금지).
   */
  acqStdPriceRequired: boolean;
  /**
   * **파트별** 필요 판정(`requiresAcqStdPricePart`) — 2026-07-30.
   * 자산 전체 술어는 "어느 한쪽이라도 필요하면 true"라 파트 카드 게이팅에 쓸 수 없다:
   * 토지 실거래가 + 건물 환산에서 계산에 등장하지 않는 토지 카드까지 필수가 된다.
   */
  acqStdRequiredLand: boolean;
  acqStdRequiredBuilding: boolean;
  /** §164⑦ PHD + 양쪽 환산 — 엔진이 3-시점 경로로 early-return해 이 입력을 쓰지 않는다 */
  isPhdBothEstimated: boolean;
  /**
   * 양도시 기준시가를 파트 섹션에 두는가 — `saleStdPlacement(...)`의 파트 2값.
   * **호출부가 계산해 주입**한다(`CompanionAcqPurchaseBlock`) — 축 A와 같은 1회 계산을 공유해야
   * "같은 카드가 축 A·축 B에 동시 노출"이 구조적으로 불가능해진다(하위 재파생 금지).
   */
  saleStdInLandPart: boolean;
  saleStdInBuildingPart: boolean;
  /** 축 B 취득시 기준시가 — 토지분은 주택·건물 공통, 건물분 명시 입력만 `building` 전용 */
  asset?: AssetForm;
  onAssetChange?: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
}

/**
 * 축 B — 취득시 기준시가 파트별 독립 입력 (`building` + 별개 취득 전용).
 *
 * 토지는 개별공시지가(§99①1호 **가목**, 기준일 = **토지 취득일**), 건물은 국세청장 산정
 * 기준시가(**나목**, 기준일 = **건물 취득일**)로 각각 별도 공시된다. 취득시점이 다르면
 * 각자 자기 취득일의 직전 고시분(소득령 §164③)이어야 하므로, 결합 총액에서 역산하면
 * 건물분에 토지 취득시점이 섞인다.
 *
 * **토지분·건물분 모두 자산 종류와 무관하게 노출한다**(2026-07-30). 종전엔 건물분을 `building`
 * 전용으로 두고 주택은 `결합 총액 − 토지분` 역산만 허용했으나, 그 근거인 §163⑥2호가목은
 * "라목의 주택 **취득당시**의 라목 가액"을 전제한다 — 토지를 먼저 취득하고 건물을 나중에
 * 신축·취득했다면 **토지 취득 당시엔 주택이 없어** 라목 결합 공시가 애초에 존재하지 않는다.
 * 그 경우 §163⑥1호(토지)·2호(건물)가 각각 적용되므로 파트별 독립이 정본이다.
 */
export function PartAcqStdPrice(props: {
  part: "land" | "building";
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  /** 비소유 파트에 렌더할 때의 사유 안내 (`selfOwns ≠ both` — 소유는 없어도 계산에는 필요) */
  notOwnedReason?: string;
  /**
   * (land 전용) 이 파트가 실거래가라 **취득가액 계산에는 쓰이지 않는** 상태 —
   * 「건물 기준시가 계산」의 위치지수·부속토지 소스로만 쓰인다. 필수 표시를 하지 않는다.
   */
  calcUnusedNote?: string;
  /** (building 전용) 양도시 칸을 같은 카드에 배치하고 런처를 2시점 통합 모달로 전환 */
  showTransfer?: boolean;
  /** (building · showTransfer 전용) 양도시 칸 hint 문안 — 기본은 환산취득가 분모 안내. 부담부증여 소유자 분리는 증여한 건물분의 평가액이다. */
  transferHint?: string;
}) {
  const { asset, onChange } = props;
  const stdPriceAddress = stdPriceAddressOf(asset);

  if (props.part === "land") {
    // P6 — 토지 취득일이 1990.8.30. 전이면 「§164④ 환산 계산」(계산에 쓰이는 소유 토지 칸만 — 비소유·실거래가 안내가 붙은 카드는 뺀다).
    const sec164Shown = !props.notOwnedReason && !props.calcUnusedNote && splitLandSec164ButtonShown(asset);
    return (
      // testid는 **카드 wrapper**에 둔다 — 내부 면적 input으로 카드 존재를 대리 판정하면
      // 카드가 남고 면적 칸만 빠졌을 때 거짓 통과한다(계획서 §7 testid 계획).
      <div data-testid="split-land-std-acq-card">
      <ToneCard tone="amber" title="토지 취득시 기준시가 (§99①1호 가목)">
        {props.notOwnedReason && (
          <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="split-land-std-not-owned-note">
            {props.notOwnedReason}
          </p>
        )}
        {props.calcUnusedNote && (
          <p className="text-xs text-amber-800 dark:text-amber-200" data-testid="split-land-std-calc-unused-note">
            {props.calcUnusedNote}
          </p>
        )}
        <LandPriceLookupField
          label="취득시 토지 공시지가"
          data-field="standardPricePerSqmAtAcq"
          pricePerSqm={asset.standardPricePerSqmAtAcq}
          onPricePerSqmChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
          // 채운 연도를 함께 남긴다 — 건물 계산기 위치지수 공유 판정(`sharesAcqLandPriceYear`)이 그 연도를 읽는다(결정 5)
          onLookupFill={(v, f) => onChange(landPriceFillPatch("standardPricePerSqmAtAcq", v, f))}
          area={parseDecimal(asset.acquisitionArea) || undefined}
          referenceDate={asset.landAcquisitionDate}
          jibun={asset.addressJibun}
          hint={
            sec164Shown
              ? "토지 취득일이 1990.8.30. 개별공시지가 고시 전 — 아래 「§164④ 환산 계산」으로 ㎡당 가액을 구해 넣으세요(소득세법 시행령 §164④)"
              : "토지 취득일 직전 고시 개별공시지가 (원/㎡) — 건물 취득일이 아니다 (소득령 §164③)"
          }
          landStdPriceTestId="split-land-std-acq-total"
        />
        {sec164Shown && (
          <LandSec164PerSqmButton
            testIdPrefix="split-land-sec164"
            area={asset.acquisitionArea}
            acquisitionDate={asset.landAcquisitionDate}
            transferDate={props.transferDate}
            jibun={asset.addressJibun}
            onApply={(v) => onChange({ standardPricePerSqmAtAcq: v })}
          />
        )}
        <FieldCard field="acquisitionArea" label="토지 면적" unit="㎡" hint="토지분 기준시가 = ㎡당 공시지가 × 이 면적">
          <DecimalInput
            value={asset.acquisitionArea}
            onChange={(v) => onChange({ acquisitionArea: v })}
            data-testid="split-land-std-acq-area"
          />
        </FieldCard>
      </ToneCard>
      </div>
    );
  }

  // 양도시 칸이 같은 카드에 오면 **취득·양도를 한 번에 계산**하는 통합 모달을 쓴다(2026-07-30).
  // 두 시점 값이 하나의 건물 계산서에서 나오므로 런처를 2개 두는 것이 오히려 중복이었다.
  const both = !!props.showTransfer;
  // 취득시 단독 칸은 비-별개(소유자 분리) 경로와 **같은 컴포넌트**를 쓴다(S3-1 — 모달 prefill 사본 3중화 방지).
  if (!both) {
    return (
      <ToneCard tone="amber" title="건물 기준시가 (§99①1호 나목)">
        <AcqBuildingStdField asset={asset} onChange={onChange} transferDate={props.transferDate} variant="separate" />
      </ToneCard>
    );
  }
  return (
    <ToneCard tone="amber" title="건물 기준시가 (§99①1호 나목)">
      <div className={both ? "grid grid-cols-1 gap-2 sm:grid-cols-2 items-start" : undefined}>
        <div data-testid="split-building-std-acq-card">
          <FieldCard
            field="buildingStandardPriceAtAcq"
            label="취득시 건물기준시가"
            unit="원"
            hint="건물 취득일 직전 고시분 (§164③). 취득시기가 다르므로 결합 공시액을 나눠 쓰면 건물분에 토지 취득시점이 섞인다."
          >
            <CurrencyInput
              label=""
              hideUnit
              value={asset.buildingStandardPriceAtAcq}
              onChange={(v) => onChange({ buildingStandardPriceAtAcq: v })}
              data-testid="split-building-std-acq"
            />
          </FieldCard>
        </div>
        {both && (
          <div data-testid="split-building-std-transfer-card">
            <FieldCard
              field="buildingStandardPriceAtTransfer"
              label="양도시 건물 기준시가"
              unit="원"
              hint={props.transferHint ?? "환산취득가 분모 (§99①1호 나목). 위치지수·부속토지 값은 계산기 안에서 입력합니다"}
            >
              <CurrencyInput
                label=""
                hideUnit
                value={asset.buildingStandardPriceAtTransfer ?? ""}
                onChange={(v) => onChange({ buildingStandardPriceAtTransfer: v })}
                data-testid="split-building-std-transfer"
              />
            </FieldCard>
          </div>
        )}
      </div>
      <div className="flex justify-end">
        <BuildingStdPriceModalButton
          lockedTaxType="transfer"
          buttonLabel={both ? "건물 기준시가 계산" : "취득시 건물 기준시가 계산"}
          initialAddress={stdPriceAddress}
          // 「건물 기준시가 계산서」 서식 출력의 스냅샷 소스 — 키가 없으면 서식이 비어 출력된다.
          // 2시점 통합 모달은 시점 세그먼트 없는 `-split-both` 키를 쓴다(규약: building-std-snapshot-keys.ts).
          snapshotKey={`bsp-${asset.assetId}-split-${both ? "both" : "acq"}`}
          {...(both ? {} : { applyTimePoint: "acquisition" as const })}
          prefill={{
            landAreaM2: asset.acquisitionArea,
            // 축 B — 기본정보 「건물 연면적」이 정본(anchor A-3).
            floorArea: asset.buildingFloorArea || undefined,
            acquisitionDate: asset.acquisitionDate,
            transferDate: props.transferDate,
            // 취득시 위치지수 소스. 트랙 분기(취득 ≤2000이면 2001 기준)는 모달이
            // `pickAcqLocationIndexLandPrice`로 처리한다. 이 칸은 **토지 취득일** 기준 조회값이라(위 토지 카드
            // referenceDate) 건물 취득일과 공시지가 기준연도가 다르면 넘기지 않는다(G-9 — AcqBuildingStdField와 같은 leaf).
            acqLandPricePerSqm: sharesAcqLandPriceYear(asset, acqLandPriceFillOf(asset)) ? asset.standardPricePerSqmAtAcq : undefined,
            ...(both ? { transferLandPricePerSqm: asset.standardPricePerSqmAtTransfer } : {}),
          }}
          onApply={(v: number) => onChange({ buildingStandardPriceAtAcq: String(v) })}
          {...(both
            ? {
                // 한 번의 계산으로 두 시점 필드를 동시에 채운다 — 개별 적용 버튼은 숨겨져
                // 반대 시점 필드를 덮어쓰는 오적용이 구조적으로 불가능해진다.
                onApplyBoth: (acq: number, transfer: number) =>
                  onChange({
                    buildingStandardPriceAtAcq: String(acq),
                    buildingStandardPriceAtTransfer: String(transfer),
                  }),
              }
            : {})}
        />
      </div>
    </ToneCard>
  );
}


export function LandBuildingSplitSection(props: Props) {
  // 영 §163⑨ 단서 카드는 상속·증여 토지(D1)만 — 이월과세 토지(P3 A)는 단서 구간에 닿지 않는다.
  const d1Cause = props.landCause === "inheritance" || props.landCause === "gift" ? props.landCause : undefined;
  // 축 B 취득시 기준시가 입력 — 별개 취득 전용.
  //
  // **토지분은 자산 종류와 무관하게 필요하다** — `㎡당 개별공시지가 × 면적`(§99①1호 가목)이
  // 안분 비율·환산 분자·개산공제 base의 유일한 소스이기 때문이다(engine `calcAcqStdPair`).
  // 종전에는 이 블록 전체가 `building` 전용이라, **주택은 이 두 값을 입력할 칸이 앱 어디에도
  // 없었다** — 공용 `StandardPriceInput`은 주택(`house_individual`)에서 총액 칸만 렌더하고
  // (area 모드는 land·building_non_residential 전용), 면적 블록은 `assetKind === "land"`
  // 게이트다(`AssetSectionBasic`). 그래서 주택 별개취득의 환산·감정·매매사례 파트는
  // 취득가액이 조용히 0으로 산출됐다.
  //
  // **별개 취득의 건물분 명시 입력은 주택·건물 공통이다** — 이 카드는 토지·건물 취득일이 다른 경우의
  // 파트 독립 입력이다. 같은 날 취득한 주택(소유자 분리)은 개별주택가격(부수토지 포함 결합 공시)을
  // 가목:나목 **비례로 안분**하며 그 나목 칸은 `CompanionAcqStdPriceSection`·`NonPurchaseSplitInputsBlock`가
  // 같은 `AcqBuildingStdField`로 받는다(S3-1). 종전의 「결합 총액 − 토지분 역산」은 제거됐다.
  //
  // **노출 게이트는 `requiresAcqStdPrice` 술어**다(2026-07-29). 취득시 기준시가는 취득가액을
  // **환산해야 할 때만** 필요하므로, 양쪽 파트가 실지거래가액이면 계산 어디에도 등장하지 않는다.
  // 종전에는 게이트에 파트 모드가 없어, 같은 값을 받는 자산 전체 블록
  // (`CompanionAcqPurchaseBlock.tsx:554` — 이미 같은 술어로 게이팅)과 **노출/숨김이 서로 모순**이었다.
  // 술어는 호출부가 계산해 내려준다 — 여기서 재파생하면 dual-truth가 된다.
  const isHousingAsset = props.asset?.assetKind === "housing";
  // 두 파트 카드의 공통 전제 — 별개취득 · PHD 양쪽환산 제외 · 자산 종류 · 콜백 존재.
  // §164⑦ PHD + **양쪽** 환산은 `calcSplitGainPreDisclosure`로 early-return되어
  // (transfer-tax-split-gain.ts) 이 입력이 엔진에 도달하지 않는다. 한쪽만 환산이면
  // early-return이 걸리지 않아 카드가 실제로 필요하므로 `양쪽 estimated`로 한정한다.
  const stdCardBase =
    !!props.isSeparateAcq &&
    !props.isPhdBothEstimated &&
    (props.asset?.assetKind === "building" || isHousingAsset) &&
    !!props.asset &&
    !!props.onAssetChange;

  // **주택도 파트 독립 입력**(2026-07-30 사용자 확정 + §163⑥2호가목 실측). 종전엔 주택을 제외하고
  // `결합 총액 − 토지분` 역산만 허용했으나, 그 규정은 "**취득당시**의 라목 가액"을 전제한다 —
  // 토지를 먼저 취득하고 건물을 나중에 신축·취득했다면 토지 취득 당시엔 주택이 없어 라목 결합
  // 공시가 애초에 없다. 역산하면 건물분에 토지 취득시점이 섞인다(§164③ 직전 고시분 위반).
  const showBuildingStdPrice = stdCardBase && props.acqStdRequiredBuilding;

  /**
   * 토지 카드는 **계산에 쓰이지 않아도** 건물이 환산이면 노출한다 (2026-07-30, 안 ①).
   *
   * `standardPricePerSqmAtAcq`·`acquisitionArea`는 「건물 기준시가 계산」 모달의 prefill 소스
   * (`acqLandPricePerSqm` 위치지수 · `landAreaM2` 부속토지)이고, 별개취득에서는 이 카드가
   * 두 값의 **유일한 입력 경로**다(자산 전체 블록은 별개취득에서 완전히 숨겨진다).
   * 숨기면 건물 환산에 필요한 값을 모달 안에서 수기로만 넣게 된다.
   *
   * ⚠️ **양쪽 실가 + 안분 근거 있음**에서는 종전대로 숨긴다 — `acqStdRequiredLand`도
   *    `buildingAcqMode === "estimated"`도 false다(e2e/split-mode-gating.spec.ts가 검증).
   */
  const landStdForBuildingPrefillOnly =
    !props.acqStdRequiredLand && props.buildingAcqMode === "estimated";
  const showLandStdPrice =
    stdCardBase && (props.acqStdRequiredLand || landStdForBuildingPrefillOnly);
  // P6 — 증여자 취득가액을 몰라 환산하는 이월과세 파트의 자본적지출은 «환산 ↔ 자본적지출 택일» 안내를 쓴다(수증자 쪽 방식은 실가 고정이지만 그 파트 필요경비는 환산 규칙이다).
  const donorEst = props.asset ? partDonorEstimated(props.asset) : { land: false, building: false };
  const landOwned = props.selfOwns !== "building_only";
  const buildingOwned = props.selfOwns !== "land_only";

  // 부담부증여 안내(`split-burdened-note`)는 **축 A(LandBuildingSaleSplitSection)에만** 둔다.
  // 양쪽에 두면 같은 testid가 2개가 되어 E2E strict mode가 깨진다.
  if (props.isBurdenedGift) return null;

  return (
    <div className="space-y-3 rounded-md border border-dashed border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <p className="text-xs font-semibold text-muted-foreground">
          취득가액 산정 방식 — 토지·건물 독립 선택
        </p>
        <LawArticleModal legalBasis="소득세법 시행령 §166⑥" label="§166⑥ 안분" />
      </div>

      {/* ① 토지 취득가액 방식 */}
      {landOwned && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">
              1
            </span>
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">토지 취득가액 방식</p>
          </div>
          {props.landCause ? (
            <ToneCard tone="amber">
              <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="part-acq-mode-land-fixed">
                <strong>{LAND_CAUSE_META[props.landCause].fixedMode}</strong> — 상속·증여로 취득한 토지는 평가액이
                취득당시 실지거래가액이라 환산·감정·매매사례로 산정하지 않습니다 (소득세법 §97①1호·같은 법 시행령 §163⑨).
              </p>
              {/* 1985.1.1. 전 상속·증여 토지 — 3자 max(계획서 inheritance-pre-deemed-clause-b-revisit.plan.md §13). 엔진 `isPreDeemedLandPart`와 같은 술어. */}
              {isPreDeemedLandPart(props.landCause, props.asset?.landAcquisitionDate) && (
                <p className="mt-1 text-xs text-amber-900 dark:text-amber-200" data-testid="part-acq-mode-land-pre-deemed">
                  다만 1985.1.1. 전에 {LAND_CAUSE_META[props.landCause].label}받은 토지는 평가액·영 §164④ 가액·환산취득가액(토지 양도가액에 의제취득일 기준시가와
                  양도시 토지 기준시가의 비율을 곱한 금액) 중 많은 금액이 취득가액이고, 환산취득가액이 채택되면 개산공제가 함께
                  적용됩니다 (같은 영 §163⑨·§176조의2④). 의제취득일 기준시가는 아래 영 §164④ 가액을, 양도시 토지 기준시가는 「양도시
                  기준시가」 칸을 씁니다.
                </p>
              )}
            </ToneCard>
          ) : (
            // data-field — ⑧ 오류 → 이 라디오로 이동(같은 날 취득 주택의 파트 방식 ≠ 자산 단위 방식 · 배율 한도 이내·함께 양도 주택 카드 포함 · `housingExcessPartModeMismatch`)
            <div data-testid="part-acq-mode-land" data-field="landAcqMode">
              <RadioCardGroup
                name={`landAcqMode-${props.asset?.assetId ?? "primary"}`}
                tone="amber"
                layout="inline"
                options={ACQ_MODE_OPTIONS}
                value={props.landAcqMode}
                onChange={props.onLandAcqModeChange}
              />
            </div>
          )}
          {showLandStdPrice && (
            <PartAcqStdPrice
              part="land"
              asset={props.asset!}
              onChange={props.onAssetChange!}
              transferDate={props.transferDate}
              calcUnusedNote={
                !landStdForBuildingPrefillOnly
                  ? undefined
                  : // G-9 — 기준연도가 다르면 건물 계산기가 이 공시지가를 위치지수에 채우지 않는다(런처와 같은 `sharesAcqLandPriceYear` leaf).
                    sharesAcqLandPriceYear(props.asset!, acqLandPriceFillOf(props.asset!))
                    ? "토지가 실거래가여서 취득가액 계산에는 쓰이지 않습니다. 「건물 기준시가 계산」의 위치지수·부속토지 산정에만 사용됩니다."
                    : "토지가 실거래가여서 취득가액 계산에는 쓰이지 않습니다. 토지 면적은 「건물 기준시가 계산」의 부속토지 산정에만 사용됩니다. 토지 취득일과 건물 취득일의 공시지가 기준연도가 달라 이 공시지가는 위치지수에 채우지 않습니다 — 계산기에서 건물 취득일 기준연도로 조회하거나 직접 입력하세요."
              }
            />
          )}
          {props.saleStdInLandPart && props.asset && props.onAssetChange && (
            <TransferLandStdPartCard
              asset={props.asset}
              onChange={props.onAssetChange}
              transferDate={props.transferDate}
            />
          )}
          <PartAcqInputs
            part="land"
            mode={props.landAcqMode}
            isSeparateAcq={!!props.isSeparateAcq}
            acquisitionPrice={props.landAcquisitionPrice}
            onAcquisitionPriceChange={props.onLandAcquisitionPriceChange}
            salesCaseValue={props.landSalesCaseValue}
            onSalesCaseValueChange={props.onLandSalesCaseValueChange}
            saleStdInPart={props.saleStdInLandPart}
            actualLabel={props.landCause ? LAND_CAUSE_META[props.landCause].priceLabel : undefined}
            actualHint={props.landCause ? LAND_CAUSE_META[props.landCause].hint : undefined}
          />
          {/* D1-4b — 1990.8.30. 전 상속·증여 토지: 평가액(①) 바로 아래에서 영 §164④ 가액(②)을 구한다(단서 구간일 때만 렌더). */}
          {d1Cause && props.asset && props.onAssetChange && (
            <LandSec164Card asset={props.asset} onChange={props.onAssetChange} transferDate={props.transferDate} />
          )}
          {/* D1-H — 1990.8.30.~2005.4.29. 상속·증여 주택 부수토지(건물 매매): 평가액 아래에서 영 §164⑦ 가액의 토지 몫(②)을 구한다(구간일 때만 렌더). */}
          {d1Cause && props.asset && props.onAssetChange && (
            <HouseLandSec164Card asset={props.asset} onChange={props.onAssetChange} />
          )}
          {/* 2005.4.30. 이후에 받은 토지 — 이 주택이 더 늦게 처음 공시됐으면 최초 공시일을 받아 위 카드를 연다(주택별 최초공시일, 매매 호스트만 — D1-H Q-2). */}
          {d1Cause && props.asset && props.onAssetChange && props.asset.acquisitionCause === "purchase" && (
            <HouseFirstDisclosureEntryCard
              asset={props.asset}
              onChange={props.onAssetChange}
              baseDate={props.asset.landAcquisitionDate}
              baseDateLabel={`토지 ${LAND_CAUSE_META[d1Cause].dateLabel}`}
              open={houseLandSec164Applies(props.asset)}
            />
          )}
        </div>
      )}

      {/* ①' 토지 비소유(`selfOwns === "building_only"`) — 기준시가 카드만 별도 렌더.
          **소유 여부 ≠ 계산 입력 필요 여부.** 토지분 기준시가는 소유권이 아니라 건물분 도출·안분의
          소스다 — 주택(라목)은 토지분 기준시가(가목)가 개별주택가격을 토지·건물로 나누는 비례의
          분자이므로, 이 카드가 없으면 `calcAcqStdPair`가 null → `TaxCalculationError`("취득시 ㎡당
          개별공시지가와 토지 면적이 필요합니다")로 **입력 칸 없는 차단**이 된다(계획서 D6, probe 실측).
          엔진도 같은 비대칭을 전제한다 — 취득가액 미입력은 비소유 파트에 한해 허용하면서
          (transfer-tax-split-gain.ts:298) 기준시가는 소유와 무관하게 요구한다(:46-48).
          ⚠️ 취득가액 방식 라디오·금액 칸은 렌더하지 않는다 — 토지 gain은 폐기되므로
             (transfer-tax.ts:315-316) 입력을 요구하면 거짓 요구다. */}
      {!landOwned && showLandStdPrice && (
        <PartAcqStdPrice
          part="land"
          asset={props.asset!}
          onChange={props.onAssetChange!}
          transferDate={props.transferDate}
          notOwnedReason="토지는 타인 소유이나, 토지분 기준시가는 환산취득가·개산공제 계산에 필요합니다 (소득세법 §99①1호 가목)."
        />
      )}

      {/* ② 건물 취득가액 방식 */}
      {buildingOwned && (
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">
              2
            </span>
            <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">건물 취득가액 방식</p>
          </div>
          {props.buildingCause ? (
            <ToneCard tone="amber">
              <p className="text-xs text-amber-900 dark:text-amber-200" data-testid="part-acq-mode-building-fixed">
                <strong>{BUILDING_CAUSE_META[props.buildingCause].fixedMode}</strong> —{" "}
                {props.buildingCause === "carryover_gift"
                  ? "이월과세 건물은 위 이월과세 정보의 증여자 취득가액(모르면 «환산취득가액»으로 증여자 취득 당시 기준시가 환산)과 아래 증여 신고가액으로 계산하며, 수증자 쪽 환산·감정·매매사례로는 산정하지 않습니다 (소득세법 §97의2①·같은 법 시행령 §163⑨)."
                  : "상속·증여로 취득한 건물은 평가액이 취득당시 실지거래가액이라 환산·감정·매매사례로 산정하지 않습니다 (소득세법 §97①1호·같은 법 시행령 §163⑨)."}
              </p>
            </ToneCard>
          ) : (
            <div data-testid="part-acq-mode-building" data-field="buildingAcqMode">
              <RadioCardGroup
                name={`buildingAcqMode-${props.asset?.assetId ?? "primary"}`}
                tone="amber"
                layout="inline"
                options={ACQ_MODE_OPTIONS}
                value={props.buildingAcqMode}
                onChange={props.onBuildingAcqModeChange}
              />
            </div>
          )}
          {showBuildingStdPrice && (
            <PartAcqStdPrice
              part="building"
              asset={props.asset!}
              onChange={props.onAssetChange!}
              transferDate={props.transferDate}
              // 두 시점이 한 카드에 오면 런처가 2시점 통합 모달이 된다(중복 런처 제거).
              showTransfer={props.saleStdInBuildingPart}
            />
          )}
          {/* 취득시 카드가 없는 조합(§164⑦ PHD 양쪽 환산)에서만 양도시 단독 카드 */}
          {!showBuildingStdPrice && props.saleStdInBuildingPart && props.asset && props.onAssetChange && (
            <TransferBuildingStdPartCard
              asset={props.asset}
              onChange={props.onAssetChange}
              transferDate={props.transferDate}
            />
          )}
          <PartAcqInputs
            part="building"
            mode={props.buildingAcqMode}
            isSeparateAcq={!!props.isSeparateAcq}
            acquisitionPrice={props.buildingAcquisitionPrice}
            onAcquisitionPriceChange={props.onBuildingAcquisitionPriceChange}
            salesCaseValue={props.buildingSalesCaseValue}
            onSalesCaseValueChange={props.onBuildingSalesCaseValueChange}
            saleStdInPart={props.saleStdInBuildingPart}
            actualLabel={props.buildingCause ? BUILDING_CAUSE_META[props.buildingCause].priceLabel : undefined}
            actualHint={props.buildingCause ? BUILDING_CAUSE_META[props.buildingCause].hint : undefined}
          />
          {/* D2-4b — 2005.4.30. 전 상속·증여 주택 건물: 평가액(①) 바로 아래에서 영 §164⑦ 가액의 건물 몫(②)을 구한다(단서 구간일 때만 렌더).
              P4 B(이월과세 건물)는 이 비교를 받지 않는다 — 고시 전 증여는 ⑤ 안내·⑧ 차단(`buildingCarryoverPreDisclosure`), 주택별 최초공시일도 열지 않는다(C와 같다). */}
          {props.buildingCause && props.buildingCause !== "carryover_gift" && props.asset && props.onAssetChange && (
            <BuildingSec164Card asset={props.asset} onChange={props.onAssetChange} />
          )}
          {/* 2005.4.30. 이후에 받은 건물 — 이 주택이 더 늦게 처음 공시됐으면 최초 공시일을 받아 위 카드를 연다(주택별 최초공시일). */}
          {props.buildingCause && props.buildingCause !== "carryover_gift" && props.asset && props.onAssetChange && (
            <HouseFirstDisclosureEntryCard
              asset={props.asset}
              onChange={props.onAssetChange}
              baseDate={props.asset.acquisitionDate}
              baseDateLabel={LAND_CAUSE_META[props.buildingCause].dateLabel}
              open={buildingSec164Applies(props.asset)}
            />
          )}
          {/* 건물 상속·증여 취득세 등 부대비용(영 §89①3호) — 위 평가액(②와 비교한 큰 금액) 뒤에 더한다(계획서 inheritance-incidental-closed-paths.plan.md C-2) */}
          {props.buildingCause && props.buildingCause !== "carryover_gift" && props.asset && props.onAssetChange && (
            <InheritanceIncidentalCostField asset={props.asset} onChange={props.onAssetChange} part="building" />
          )}
        </div>
      )}

      {/* 자본적지출 — 모드·양도 방식과 무관하게 항상 입력 가능.
          ⚠️ hint는 **파트 모드별**로 갈린다(2026-07-30). 실가 파트는 전액 필요경비로 차감되지만
             (§97①2호), 추계 파트는 개산공제(§163⑥)가 적용되어 차감되지 않거나 §97②2호 단서의
             택일 대상이 된다 — 안내가 없으면 "입력했는데 세액이 안 변한다"는 오인을 부른다.

          🔴 **비소유 파트는 렌더하지 않는다** (2026-09-07 UI 리뷰). `selfOwns`가 한쪽이면
             엔진은 그 파트의 양도차익을 **통째로 버리고**(`transfer-tax.ts:315~316`·`:371~373`)
             신규 입력 경로에서는 파트 자본적지출이 독립값으로만 쓰이므로
             (`transfer-tax-split-gain.ts:169~172`) 그 칸은 **입력해도 세액이 변하지 않는다**.
             같은 파일이 바로 그 이유로 비소유 파트의 취득가액 방식 라디오·금액 칸은 이미
             숨기고 있었다(위 ①' 주석) — 자본적지출만 빠져 있었다.
             ⚠️ 기준시가 카드는 다르다 — 그쪽은 건물분 도출·안분의 소스라 **소유와 무관하게**
                필요하다(그래서 위 ①'가 남는다). */}
      <div className="grid grid-cols-2 gap-2">
        {landOwned && (
          <FieldCard field="landDirectExpenses" label="토지 자본적지출" hint={capexHint("토지", donorEst.land ? "estimated" : props.landAcqMode)}>
            <CurrencyInput label="" value={props.landDirectExpenses} onChange={props.onLandDirectExpensesChange} placeholder="없으면 비워두세요" />
          </FieldCard>
        )}
        {buildingOwned && (
          <FieldCard field="buildingDirectExpenses" label="건물 자본적지출" hint={capexHint("건물", donorEst.building ? "estimated" : props.buildingAcqMode)}>
            <CurrencyInput label="" value={props.buildingDirectExpenses} onChange={props.onBuildingDirectExpensesChange} placeholder="없으면 비워두세요" />
          </FieldCard>
        )}
      </div>
    </div>
  );
}
