"use client";

/**
 * 일괄양도 양도가액 모드 토글 + 자산별 가액 입력 블록
 *
 * 소득세법 시행령 §166 ⑥
 *   - 본문(actual):     계약서에 자산별 가액이 구분 기재된 경우 그 실제 가액 사용
 *   - 단서(apportioned): 구분 불분명한 경우 기준시가 비율 안분
 *
 * 모드는 계약서 단위 단일 결정이므로 Step1 상단에 토글을 두고,
 * 각 동반자산 카드는 모드를 prop으로 받아 입력 필드만 분기한다.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import { useState } from "react";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { buildingStdTransferTwoPartsApplies } from "@/lib/calc/building-std-two-parts";
import { BuildingSaleStdParts } from "./BuildingSaleStdParts";
import { derivedSaleStdKind } from "@/lib/calc/building-std-two-parts";
import { DerivedSaleStdKey } from "./DerivedSaleStdKey";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";

export type BundledSaleMode = "actual" | "apportioned";

interface ToggleProps {
  value: BundledSaleMode;
  onChange: (mode: BundledSaleMode) => void;
}

const BUNDLED_SALE_MODE_OPTIONS: RadioCardOption<BundledSaleMode>[] = [
  {
    value: "actual",
    label: "실가 (계약서 구분 기재)",
    description: "계약서에 자산별 가액이 명시됨 — 그대로 사용 (§166⑥ 본문)",
  },
  {
    value: "apportioned",
    label: "안분 (기준시가 비율)",
    description: "구분 불분명 — 양도시 기준시가 비율로 안분 (§166⑥ 단서)",
  },
];

/**
 * 양도가액 결정 방식 토글 (Step1 일괄양도 섹션 상단 배치)
 */
export function BundledSaleModeToggle({ value, onChange }: ToggleProps) {
  return (
    <div className="space-y-2">
      <label className="block text-sm font-medium">양도가액 결정 방식 (§166⑥)</label>
      <RadioCardGroup<BundledSaleMode>
        name="bundledSaleMode"
        options={BUNDLED_SALE_MODE_OPTIONS}
        value={value}
        onChange={onChange}
        tone="amber"
        columns={2}
      />
    </div>
  );
}

// ─── 자산 카드 내부 양도가액 입력 ───────────────────────────────

interface BlockProps {
  bundledSaleMode: BundledSaleMode;
  assetKind: "housing" | "land" | "building" | "right_to_move_in" | "presale_right" | "redevelopment_apt";
  // actual 모드용
  actualSalePrice: string;
  onActualSalePriceChange: (v: string) => void;
  // apportioned 모드용
  standardPriceAtTransfer: string;
  onStandardPriceAtTransferChange: (v: string) => void;
  /** 단일 자산 모드: §166⑥ 관련 문구 제거, 레이블 단순화 */
  singleMode?: boolean;
  /** 공시가격 조회용 지번 주소 */
  jibun?: string;
  /** 공동주택 기준시가 조회용 동(예: "201동") — 세대 식별 */
  dong?: string;
  /** 공동주택 기준시가 조회용 호(예: "3204") — 세대 식별 */
  ho?: string;
  /** 양도일 (기준연도 자동 계산용) */
  transferDate?: string;
  /** 양도 당시 면적 (㎡) — 안분 모드 토지에서 기준시가 자동 계산에 사용 */
  transferArea?: string;
  onTransferAreaChange?: (v: string) => void;
  /** ㎡당 양도시 기준시가 (외부 저장 — 없으면 내부 state fallback) */
  standardPricePerSqmAtTransfer?: string;
  onStandardPricePerSqmAtTransferChange?: (v: string) => void;
  /**
   * 공유 지분율 분자 — 지분 모드(분자<분모) 시 양도가액 입력란을 자동 계산값으로 대체.
   */
  ownershipNumerator?: string;
  /** 공유 지분율 분모 */
  ownershipDenominator?: string;
  /** 폼-수준 총 양도가액 (지분 모드 자동 계산: total × ratio) */
  contractTotalPrice?: string;
  /**
   * 지분 분할 모드(같은 물건 분할취득) 여부 — splitMode==="fractional".
   * true면 지분율 미입력(공란→100/100)이라도 양도가액 자동계산 안내로 대체하고
   * 양도시 기준시가(§166⑥ 안분) 입력을 노출하지 않는다(모드 기반 게이트).
   */
  isFractionalSplit?: boolean;
  /** 자산 전체 — 건물(토지 제외) 두 칸 경로(`buildingStdTransferTwoPartsApplies`)면 안분 키를 토지분 + 건물분으로 받는다(`BuildingSaleStdParts`). */
  asset?: AssetForm;
  onAssetChange?: (patch: Partial<AssetForm>) => void;
  /** 함께 양도하는 두 번째 이후 자산 — 이월과세 C가 꺼진다(두 칸 술어 위치 인자 · V-5). */
  isNonPrimary?: boolean;
}

/**
 * assetKind → StandardPriceInput propertyKind 변환.
 *
 * ⚠️ **부담부증여 「취득시 기준시가」 칸(`AssetSectionTransfer`)이 같은 함수를 쓴다** —
 * 같은 물건의 취득·양도가 다른 모드(총액 vs 단가×면적)로 갈리지 않도록 단일 소스로 둔다.
 * 복제하지 말 것.
 *
 * ※ `CompanionAcqPurchaseBlock.types.ts`에 같은 이름의 함수가 하나 더 있다(재개발 APT의 «취득시 기준시가» 칸용). 두 함수는 재개발 APT를
 *   같은 모양(공동주택가격 총액)으로 돌려줘야 한다 — 한쪽만 고치면 같은 물건의 취득·양도 칸이 갈린다
 *   (계획서 redev-companion-apportion-key-std-widget).
 */
export function toPropertyKind(
  assetKind: BlockProps["assetKind"],
): "land" | "building_non_residential" | "house_individual" | "house_apart" {
  if (assetKind === "housing") return "house_individual";
  if (assetKind === "land") return "land";
  // 재개발 완공 APT는 공동주택이다 — 총액 칸 하나이고 공시가격 조회도 공동주택(동·호) 경로다. 엔진은 총액만 읽는다.
  if (assetKind === "redevelopment_apt") return "house_apart";
  return "building_non_residential";
}

// ─── 안분 모드 기준시가 입력 + 공시가격 조회 ─────────────────────

function ApportionedPriceBlock({
  assetKind,
  standardPriceAtTransfer,
  onStandardPriceAtTransferChange,
  jibun,
  dong,
  ho,
  transferDate,
  transferArea,
  onTransferAreaChange,
  pricePerSqm,
  onPricePerSqmChange,
  shareNote,
}: {
  /** 함께양도 묶음의 지분 자산 — 물건 전체(100%) 기준시가를 받고 지분율을 곱한다는 안내(없으면 종전 hint) */
  shareNote?: string;
  assetKind: BlockProps["assetKind"];
  standardPriceAtTransfer: string;
  onStandardPriceAtTransferChange: (v: string) => void;
  jibun?: string;
  dong?: string;
  ho?: string;
  transferDate?: string;
  transferArea?: string;
  onTransferAreaChange?: (v: string) => void;
  pricePerSqm: string;
  onPricePerSqmChange: (v: string) => void;
}) {
  const propertyKind = toPropertyKind(assetKind);

  function handleAreaChange(v: string) {
    onTransferAreaChange?.(v);
    // StandardPriceInput이 area 변경 시 totalPrice를 자동계산하므로
    // 여기서는 onTransferAreaChange만 호출하면 됨
  }

  return (
    <div data-testid="sale-std-price-transfer">
      {/* 입력칸 이동 앵커는 입력 칸에 단다 — 감싸는 div에 달면 첫 포커스 요소인 연도 선택으로 커서가 간다.
          단가 × 면적 모드(토지·비주거 건물)는 사용자가 넣는 칸이 ㎡당 단가라 그 칸에도 단다(DOM 순서상 먼저라 이동이 단가 칸으로 간다). */}
      <StandardPriceInput
        data-field="standardPriceAtTransfer"
        fieldPricePerSqm="standardPriceAtTransfer"
        propertyKind={propertyKind}
        totalPrice={standardPriceAtTransfer}
        onTotalPriceChange={onStandardPriceAtTransferChange}
        pricePerSqm={pricePerSqm}
        onPricePerSqmChange={onPricePerSqmChange}
        area={transferArea}
        onAreaChange={handleAreaChange}
        jibun={jibun}
        dong={dong}
        ho={ho}
        referenceDate={transferDate}
        label={
          assetKind === "land"
            ? "양도시 기준시가 (공시지가 × 양도 당시 면적, 원)"
            : "양도시 기준시가 (원)"
        }
        hint={shareNote ?? "안분 비율 분모 (§166⑥ 단서)"}
      />
    </div>
  );
}

/**
 * 자동 계산 양도가액 표시 카드 (지분 모드 전용 read-only)
 * 양도가액 = contractTotalPrice × (numerator / denominator) — `applyRatio`(지분 규약, ④와 같은 값).
 */
function FractionalAutoSalePriceCard({
  numerator,
  denominator,
  contractTotalPrice,
}: {
  numerator: string;
  denominator: string;
  contractTotalPrice: string;
}) {
  const total = Number((contractTotalPrice || "").replace(/,/g, "")) || 0;
  const num = parseFloat(numerator);
  const den = parseFloat(denominator);
  const ratio = isFinite(num) && isFinite(den) && den > 0 ? num / den : 0;
  const allocated = total > 0 && ratio > 0 ? applyRatio(total, ratio) : 0;
  const ratioPct = ratio > 0 ? (ratio * 100).toFixed(2).replace(/\.?0+$/, "") : "—";
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50/50 px-3 py-2 dark:bg-amber-950/40">
      <div className="text-caption font-medium text-amber-700 mb-0.5 dark:text-amber-300">
        자동 계산 (총 양도가액 × 지분율)
      </div>
      <div className="font-mono tabular-nums text-base font-semibold text-amber-900 dark:text-amber-200">
        {allocated.toLocaleString("ko-KR")} 원
      </div>
      <div className="text-micro text-amber-700 mt-0.5 dark:text-amber-300">
        {total.toLocaleString("ko-KR")} × {numerator || "?"}/{denominator || "?"} = {ratioPct}% × 총양도가
      </div>
    </div>
  );
}

/**
 * 동반자산 카드 내부 — 모드별 양도가액 입력
 *
 * 지분 모드(ownershipNumerator < ownershipDenominator) 시:
 *   - actual 모드: 양도가액 입력란을 자동계산값 카드로 대체 (read-only)
 *   - apportioned 모드: 안분 키(기준시가) 입력란을 안내 메시지로 대체 (지분율 자체가 안분 키)
 */
type SaleModeGateProps = Pick<
  BlockProps,
  "bundledSaleMode" | "singleMode" | "ownershipNumerator" | "ownershipDenominator" | "contractTotalPrice" | "isFractionalSplit"
>;

/** 개별 자산 지분율이 입력돼 자동계산 가능한 상태 — 분자<분모 + contractTotalPrice 존재 */
function saleRatioReady(props: SaleModeGateProps): boolean {
  const ownN = parseFloat(props.ownershipNumerator || "100");
  const ownD = parseFloat(props.ownershipDenominator || "100");
  return isFinite(ownN) && isFinite(ownD) && ownD > 0 && ownN > 0 && ownN < ownD && !!props.contractTotalPrice;
}

/**
 * 지분 분할 모드: 양도가액은 총양도가 × 지분율로 자동 결정 → actual 입력·기준시가(§166⑥) 안분 입력
 * 모두 불필요. 모드(isFractionalSplit)로 게이트해 지분율 미입력(공란) 상태에서도 안분 입력을 숨긴다.
 * ⚠️ 함께양도(다른 물건) 묶음의 지분 자산은 여기 오지 않는다 — 총양도가가 여러 물건의 합이라 지분율을 곱할 대상이 아니다.
 *    그 자산은 아래 일반 칸(물건 전체 100% 기준)을 받고 ④가 지분율을 곱한다(2026-10-10 — 종전엔 자동가를 보여 주고
 *    서버는 그 값을 쓰지 않아 500·양도가액 0). 단건(`singleMode`)의 지분 자동가는 종전 그대로.
 */
function saleFractionalActive(props: SaleModeGateProps): boolean {
  return !!props.isFractionalSplit || (saleRatioReady(props) && !!props.singleMode);
}

/** 이 블록이 양도시 기준시가(안분 키) 칸을 그리는가 — 양도 주택 기준시가 칸(`selling-std-price-scope.ts`)의 중복 판정이 같은 값을 쓴다 */
export function saleModeBlockShowsStdPrice(props: SaleModeGateProps): boolean {
  return props.bundledSaleMode === "apportioned" && !saleFractionalActive(props);
}

export function CompanionSaleModeBlock(props: BlockProps) {
  // 내부 fallback state (외부 props 없을 때 사용)
  const [internalPricePerSqm, setInternalPricePerSqm] = useState("");
  const pricePerSqm = props.standardPricePerSqmAtTransfer ?? internalPricePerSqm;
  const onPricePerSqmChange = props.onStandardPricePerSqmAtTransferChange ?? setInternalPricePerSqm;

  const ownN = parseFloat(props.ownershipNumerator || "100");
  const ownD = parseFloat(props.ownershipDenominator || "100");
  const ratioReady = saleRatioReady(props);
  const fractionalActive = saleFractionalActive(props);
  const sharePct = ownN > 0 && ownN < ownD ? Number(((ownN / ownD) * 100).toFixed(4)) : undefined;
  const shareInCompanion = !props.singleMode && sharePct !== undefined;
  if (fractionalActive) {
    return (
      <div className="space-y-2">
        {ratioReady ? (
          <FractionalAutoSalePriceCard
            numerator={props.ownershipNumerator!}
            denominator={props.ownershipDenominator!}
            contractTotalPrice={props.contractTotalPrice!}
          />
        ) : (
          <p className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 dark:bg-amber-950/40">
            취득 지분율(분자/분모)을 입력하면 양도가액이 총양도가 × 지분율로 자동 계산됩니다.
          </p>
        )}
        <p className="text-xs text-muted-foreground italic px-1">
          지분 모드 — 양도가액은 총양도가 × 지분율로 자동 결정됩니다. 양도시 기준시가(안분) 입력은 불필요합니다.
        </p>
      </div>
    );
  }

  if (props.bundledSaleMode === "actual") {
    return (
      // 단건 모드의 이 칸은 곧 **총 양도가액**이다 — `Step1.updateAssets`가 contractTotalPrice로
      // 동기화한다. 단건에서는 「계약서상 양도가액」 오류(자산 2개 이상 전용)가 나지 않아 키가 겹치지 않는다.
      <div data-field={props.singleMode ? "contractTotalPrice" : "actualSalePrice"}>
        <CurrencyInput
          label={props.singleMode ? "양도가액 (원)" : shareInCompanion ? "계약서상 양도가액 — 물건 전체(100%) 기준 (원)" : "계약서상 양도가액 (원)"}
          value={props.actualSalePrice}
          onChange={props.onActualSalePriceChange}
          required
          // 단건 모드는 힌트 없음 — "양도가액" 라벨만으로 자명(2026-07-16).
          // 다건 모드는 자산별 가액이라는 구분이 필요해 §166⑥ 근거 힌트를 유지한다.
          hint={
            props.singleMode
              ? undefined
              : shareInCompanion
                ? `물건 전체의 매매가액을 입력하세요 — 지분율 ${sharePct}%를 곱한 금액이 이 자산의 양도가액입니다 (§166⑥ 본문)`
                : "이 자산의 매매계약서 명시 가액 (§166⑥ 본문)"
          }
          data-testid="companion-actual-sale-price"
        />
      </div>
    );
  }

  const shareNote = shareInCompanion
    ? `물건 전체(100%) 기준시가를 입력하세요 — 지분율 ${sharePct}%를 곱한 값이 이 자산의 안분 비율 분모입니다 (§166⑥ 단서)`
    : undefined;
  // 건물(토지 제외) · 양쪽 소유 · 같은 날(매수 — 안분 키 · 부담부증여 — §159 평가·환산 분모) = 토지분 + 건물분(계획서 building-std-land-only-other-paths PR-1·PR-3).
  if (props.asset && props.onAssetChange && buildingStdTransferTwoPartsApplies(props.asset, { isNonPrimary: props.isNonPrimary })) {
    return <BuildingSaleStdParts asset={props.asset} onAssetChange={props.onAssetChange} transferDate={props.transferDate} shareNote={shareNote} isNonPrimary={props.isNonPrimary} />;
  }
  // 일반건물·상가 — 안분 키를 gb·cb 칸에서 파생한다(계획서 building-std-remaining-fixes §5 V-2 · 위 건물 분기와 자산 종류가 겹치지 않는다).
  const derivedKind = props.asset ? derivedSaleStdKind(props.asset) : undefined;
  if (props.asset && props.onAssetChange && derivedKind) {
    return <DerivedSaleStdKey kind={derivedKind} asset={props.asset} onAssetChange={props.onAssetChange} shareNote={shareNote} />;
  }
  return (
    <ApportionedPriceBlock
      assetKind={props.assetKind}
      standardPriceAtTransfer={props.standardPriceAtTransfer}
      onStandardPriceAtTransferChange={props.onStandardPriceAtTransferChange}
      jibun={props.jibun}
      dong={props.dong}
      ho={props.ho}
      transferDate={props.transferDate}
      transferArea={props.transferArea}
      onTransferAreaChange={props.onTransferAreaChange}
      pricePerSqm={pricePerSqm}
      onPricePerSqmChange={onPricePerSqmChange}
      shareNote={shareNote}
    />
  );
}
