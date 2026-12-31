"use client";

/**
 * ② 양도정보 — 양도형태(TransferModeBlock)·부담부증여 안내·양도가액(CompanionSaleModeBlock).
 * CompanionAssetCard L474–533 JSX를 그대로 이동.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { AcqBuildingStdField } from "../AcqBuildingStdField";
import { BuildingStdTwoPartsTotal } from "../BuildingStdTwoPartsTotal";
import { buildingStdBgTwoPartsApplies } from "@/lib/calc/building-std-two-parts";
import { buildingAcqStdExpected } from "@/lib/calc/building-std-two-parts";
import { usesTransferAreaForAcqStdPrice } from "@/lib/calc/transfer-tax-api-helpers";
import { TransferModeBlock } from "../TransferModeBlock";
import { isExprValuationEligibleAssetKind } from "@/lib/tax-engine/expropriation-scope";
import { CompanionSaleModeBlock, saleModeBlockShowsStdPrice, toPropertyKind, type BundledSaleMode } from "../CompanionSaleModeBlock";
import { SellingStdPriceField } from "../SellingStdPriceField";
import { RelatedPartySalePriceSection } from "../RelatedPartySalePriceSection";
import { BuyerPaidTaxSection } from "../BuyerPaidTaxSection";
import {
  sellingStdPriceInScope,
  sellingStdPriceInputElsewhere,
  sellingStdPriceRequired,
} from "@/lib/calc/selling-std-price-scope";
import { GeneralBuildingSaleSplitSection } from "../GeneralBuildingSaleSplitSection";
import { MixedUseSaleSplitSection } from "../mixed-use/MixedUseSaleSplitSection";
import { SameAdjustmentPeriodSection } from "../SameAdjustmentPeriodSection";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { replotIncrementStdPriceAtTransfer } from "@/lib/calc/replot-increment-std-price";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { needsBgAcqStdPriceInput } from "@/lib/calc/burdened-gift-acq-std-price";
import { bgCollateralForcesStdAcq } from "@/lib/calc/burdened-gift-collateral-win";
import { BG_COLLATERAL_PAREN_ERA_SUFFIX } from "@/lib/calc/burdened-gift-collateral-win";
import { bgCollateralParenEraUncertain } from "@/lib/calc/burdened-gift-collateral-win";
import { isMixedBurdenedGift } from "@/lib/calc/burdened-gift-mixed-use-scope";
import {
  stdPriceAtTransferComesFromElsewhere,
  usesSelfComputedTransferPrice,
} from "@/lib/calc/burdened-gift-transfer-price-scope";


interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  singleMode?: boolean;
  bundledSaleMode: BundledSaleMode;
  transferDate?: string;
  contractTotalPrice?: string;
  /** 주 자산(assets[0]) — 증환지 증가분의 양도시 기준시가 live fallback 소스 */
  primaryAsset?: AssetForm;
  /** 지분 분할 모드(splitMode==="fractional") — 양도가액 자동계산·기준시가 안분 입력 숨김 게이트 */
  isFractionalSplit?: boolean;
  isCompanionBundle?: boolean;
  /** 함께 양도 묶음 안 겸용 부담부증여 — 재배분 채무. 묶음 밖·겸용 아님은 undefined(`mixedBgBundleMember`). */
  mixedBgBundle?: { debt: number | undefined };
  /** 신고서 자산이 1건뿐인가 — 겸용주택 양도가액 안분 방식은 단건만 받는다(`mixedSaleSplitScope`). */
  isSingleAsset?: boolean;
  /** 첫 자산(양도 주택) — 다주택 중과의 양도 주택 행은 첫 자산만 싣는다(`buildHousesPayload`) */
  isPrimary?: boolean;
  /** 축 B 첫 카드 — 지분 전체(부담부증여 산정방식 노출 판정 · PR-7b-5) */
  fractionalShares?: readonly AssetForm[];
}

export function AssetSectionTransfer({
  asset,
  onChange,
  singleMode,
  bundledSaleMode,
  transferDate,
  contractTotalPrice,
  primaryAsset,
  isFractionalSplit,
  isCompanionBundle,
  mixedBgBundle,
  isSingleAsset,
  isPrimary,
  fractionalShares,
}: Props) {
  // 증환지 증가분: 당초분(assets[0]) 양도시 기준시가에서 live fallback (증가분 추가 순서와 무관하게 자동).
  // 사용자가 증가분 카드에서 직접 입력하면 자기 값이 우선(override). API·validate도 동일 fallback.
  const isReplotInc = !!asset.isReplotIncrement && !!primaryAsset;
  const fbPerSqm = isReplotInc ? (primaryAsset!.standardPricePerSqmAtTransfer || "") : "";
  const effPerSqm = asset.standardPricePerSqmAtTransfer || fbPerSqm;
  // ④⑥⑧과 **같은 leaf**로 파생한다 — 규칙을 각자 복제하면 한 곳만 빠져도 조용히 어긋난다.
  const fbTotalNum = replotIncrementStdPriceAtTransfer(asset, primaryAsset);
  const fbTotal = fbTotalNum !== undefined ? String(fbTotalNum) : "";
  const effTotal = parseAmount(asset.standardPriceAtTransfer) > 0 ? asset.standardPriceAtTransfer : fbTotal;
  const saleBlockMode: BundledSaleMode = usesSelfComputedTransferPrice(asset) ? "apportioned" : singleMode ? "actual" : bundledSaleMode;
  // 지분 분할 모드는 양도가액 자동계산 — 기준시가 안분 입력 숨김. 부담부증여(§159)는 standardPriceAtTransfer가 분모(C) 산정에 필요하므로 제외.
  const saleBlockFractional = isFractionalSplit && asset.transferType !== "burdened_gift";
  // 양도 주택의 양도 당시 기준시가(§167의3①1호) — 같은 사실을 받는 칸이 이 카드에 없을 때만 그린다(`selling-std-price-scope.ts`).
  const showSellingStdPrice =
    !!isPrimary &&
    sellingStdPriceInScope(asset, transferDate) &&
    !sellingStdPriceInputElsewhere(
      asset,
      !stdPriceAtTransferComesFromElsewhere(asset) &&
        saleModeBlockShowsStdPrice({
          bundledSaleMode: saleBlockMode,
          singleMode,
          ownershipNumerator: asset.ownershipNumerator,
          ownershipDenominator: asset.ownershipDenominator,
          contractTotalPrice,
          isFractionalSplit: saleBlockFractional,
        }),
    );
  return (
    <>
      {/*
       * 「양도 형태·원인」 카드 — 부담부증여(소령 §159)는 "양도" 사건이므로 취득원인과 분리하여 별도 노출.
       * 양도가액 입력 위로 이동 — 사용자가 양도 형태를 먼저 결정한 뒤 그 결과에 따라 분기.
       */}
      <TransferModeBlock
        asset={asset}
        onChange={onChange}
        transferDate={transferDate ?? ""}
        isFractionalSplit={isFractionalSplit}
        isCompanionBundle={isCompanionBundle}
        mixedBgBundle={mixedBgBundle}
        fractionalShares={fractionalShares}
        isNonPrimaryAsset={isPrimary === false}
      />

      {/* 양도가액 — 부담부증여 시 엔진 자동 도출 (소령 §159) 안내 + 기준시가는 별도 유지 */}
      {asset.transferType === "burdened_gift" && (
        <div className="rounded-lg border border-fuchsia-300 bg-fuchsia-50/60 p-3 space-y-1.5 dark:bg-fuchsia-950/40">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-fuchsia-200 text-micro font-bold text-fuchsia-800 select-none">
              §159
            </span>
            <p className="text-sm font-semibold text-fuchsia-900 dark:text-fuchsia-200">
              양도가액은 자동 산정됩니다 (직접 입력 불필요)
            </p>
          </div>
          <p className="text-xs text-fuchsia-800 dark:text-fuchsia-200">
            부담부증여(소득세법 시행령 §159)에서는{" "}
            <b>
              양도가액 = 인수 채무액 × <Frac top="자산별 평가가액" bottom="증여가액" />
            </b>
            으로 자동 산정합니다. 채무액·평가액은 위 <b>인수 채무 + 임대 평가 보조</b> 카드에서 입력하세요.
          </p>
          {/* 양도시 기준시가의 입력 위치·쓰임은 자산종류·평가 모드마다 다르다 — 칸이 없는 경우(시가 모드
              실지취득가·입주권)는 안내하지 않는다. 술어는 아래 CompanionSaleModeBlock 렌더 게이트와 같다. */}
          {isMixedBurdenedGift(asset) ? (
            <p className="text-caption text-fuchsia-700 dark:text-fuchsia-300">
              ※ <b>양도시·취득시 기준시가</b>(주택·상가 4부분)는 ③ 취득정보의 겸용주택 기준시가에서 입력합니다 —
              위 부담부증여 카드의 「증여재산 평가」는 그 합계를 보여 줍니다.
            </p>
          ) : asset.assetKind === "general_building" ? (
            <p className="text-caption text-fuchsia-700 dark:text-fuchsia-300">
              ※ <b>양도시 기준시가</b>(토지 공시지가·건물기준시가)는 ③ 취득정보의 일반건물 카드에서 입력합니다.
            </p>
          ) : !stdPriceAtTransferComesFromElsewhere(asset) && (
            <p className="text-caption text-fuchsia-700 dark:text-fuchsia-300">
              {asset.bgValuationMode === "sangjeungbeop_market" ? (
                <>※ 아래 <b>양도시 기준시가</b> 입력은 환산취득가액(양도가액 × 「취득시 기준시가를 양도시 기준시가로 나눈 비율」)의 분모로 쓰입니다. 증여가액은 시가 평가액입니다.</>
              ) : (
                <>※ 아래 <b>양도시 기준시가</b> 입력은 §159 분모(증여가액 C)의 보충적 평가 산정에 사용됩니다.</>
              )}
            </p>
          )}
        </div>
      )}
      {/*
        부담부증여 모드에서도 standardPriceAtTransfer는 §159 분모(C)의 보충적 평가 산정 입력으로 필요.
        general_building은 GeneralBuildingBlock의 gb* 필드, 시가 모드는 bgMarketValueAtTransfer 사용.
        따라서 housing/land/building/commercial_building + 기준시가 모드일 때만 표시.
      */}
      {/* 술어는 `burdened-gift-transfer-price-scope.ts` 단일 소스 — ⑧이 같은 것을 읽는다
          (종전에는 ⑧이 폼-전역 모드만 보고 화면에 없는 칸을 요구했다). */}
      {!stdPriceAtTransferComesFromElsewhere(asset) && (
        <CompanionSaleModeBlock
          bundledSaleMode={saleBlockMode}
          assetKind={(asset.assetKind === "commercial_building" || asset.assetKind === "general_building") ? "building" : asset.assetKind}
          actualSalePrice={asset.actualSalePrice}
          onActualSalePriceChange={(v) => onChange({ actualSalePrice: v })}
          standardPriceAtTransfer={effTotal}
          onStandardPriceAtTransferChange={(v) => onChange({ standardPriceAtTransfer: v })}
          singleMode={singleMode}
          jibun={asset.addressJibun || undefined}
          dong={asset.addressDong || undefined}
          ho={asset.addressHo || undefined}
          transferDate={transferDate}
          // D11 — §164⑨ 적격 자산은 면적을 **store에 저장**해야 특례 분모(min[] × 면적)가 산출된다.
          // 종전엔 land만 controlled라 건물·상가는 값이 StandardPriceInput 내부 state로 빠져
          // 엔진 게이트 `area > 0`에 걸려 **특례가 조용히 죽었다**(게이트만 넓히면 무효인 이유).
          // ※ 주택은 isAreaMode === false라 면적 칸 자체가 없다(총액 직접입력) — P5 총액 트랙 대상.
          transferArea={
            isExprValuationEligibleAssetKind(asset.assetKind) ? asset.transferArea : undefined
          }
          onTransferAreaChange={
            isExprValuationEligibleAssetKind(asset.assetKind)
              ? (v) => onChange({ transferArea: v })
              : undefined
          }
          ownershipNumerator={asset.ownershipNumerator}
          ownershipDenominator={asset.ownershipDenominator}
          contractTotalPrice={contractTotalPrice}
          isFractionalSplit={saleBlockFractional}
          standardPricePerSqmAtTransfer={effPerSqm}
          onStandardPricePerSqmAtTransferChange={(v) => onChange({ standardPricePerSqmAtTransfer: v })}
          // 건물(토지 제외) 두 칸 경로 — 안분 키를 토지분 + 건물분으로 받는다(`BuildingSaleStdParts`).
          asset={asset}
          onAssetChange={onChange}
          isNonPrimary={isPrimary === false}
        />
      )}

      {/* 매수자 부담 양도소득세 합산 — 매매대금을 정한 직후. 첫 자산만 · 범위 밖이면 이유 한 줄 */}
      <BuyerPaidTaxSection asset={asset} onChange={onChange} isPrimary={isPrimary !== false} />

      {/* 특수관계인 가격 조정(§96③) — 양도가액을 정한 직후(계산 순서). 첫 자산만 · 범위 밖이면 이유 한 줄 */}
      <RelatedPartySalePriceSection asset={asset} onChange={onChange} isPrimary={isPrimary !== false} />

      {showSellingStdPrice && (
        <SellingStdPriceField
          asset={asset}
          onChange={onChange}
          transferDate={transferDate}
          required={sellingStdPriceRequired(asset, transferDate)}
        />
      )}

      {/*
        🔴 **취득시 기준시가** — 부담부증여 기준시가 모드 전용 (2026-08-12 신설).

        ## 왜 여기 있나

        §159①1호 A괄호의 취득가액은 **취득시 기준시가 × 채무비율**이다. 그런데 이 값을 입력할
        화면이 **어디에도 없었다** — `CompanionAcqPurchaseBlock`의 기준시가 입력이
        `transferType !== "burdened_gift"` 게이트(:366) 안에 있어 통째로 사라지고, 대신 뜨는
        안내가 「자동 도출됩니다」라고 **사실과 다르게** 말해 왔다.

        결과는 조용한 과대과세였다(실측: 취득가액 0 · 개산공제 0 → 양도차익 257,500,000원 과대).
        validate도 기준시가 모드는 검사하지 않아 아무도 알려주지 않았다.

        ⇒ **양도시 기준시가 바로 아래**에 둔다. 두 값의 비율이 곧 계산이라 나란히 놓여야 검증되고,
           계산 순서(양도시 → 채무비율 → 취득가액)와도 일치한다.

        ## 게이트가 위 양도시 칸과 다른 점

        양도시 칸과 **같은 조건**(부담부증여 아님·GB·시가 모드 제외)에 더해, 이 칸은 부담부증여
        **전용**이다 — 일반 양도의 취득시 기준시가는 환산취득가 모드에서
        `CompanionAcqPurchaseBlock`이 이미 받는다(중복 입력 금지).

        ⚠️ `general_building`은 제외한다 — `gbAcqLandPricePerSqm`·`gbAcqBuildingValue` 전용 입력이
           있고 API가 그것을 쓴다(`transfer-tax-api-burdened-gift.ts:169-180`). 여기 칸을 만들면
           **두 곳 입력 → 엔진은 gb* 만 사용**이라 조용히 무시되는 칸이 된다.

        설계: docs/02-design/features/burdened-gift-acq-std-price-input-path.plan.md §5 D-1
      */}
      {needsBgAcqStdPriceInput(asset, isFractionalSplit === true) && (
          <div
            className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-2 dark:bg-amber-950/40"
            data-testid="bg-acq-std-price"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">
                §159
              </span>
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">취득시 기준시가</p>
              <LawArticleModal legalBasis="소득세법 시행령 §159" label="시행령 §159" />
            </div>
            {/* 시가 + 환산(K-5)에서도 이 칸이 열린다(B2) — 그때는 채무비율이 아니라 환산 분자다 */}
            <p className="text-caption text-amber-700 dark:text-amber-300">
              {bgCollateralForcesStdAcq(asset, isFractionalSplit === true) ? (
                <>
                  담보평가액이 시가보다 커서 증여가액이 담보평가액(상증법 §66)이므로 취득가액 = <b>취득시 기준시가 × 채무비율</b>(소령 §159①1호 괄호{bgCollateralParenEraUncertain(transferDate) && BG_COLLATERAL_PAREN_ERA_SUFFIX}).
                  위 양도시 기준시가와 같은 기준으로 취득 당시 값을 입력하세요.
                </>
              ) : asset.bgValuationMode === "sangjeungbeop_market" ? (
                <>
                  환산취득가액 = 양도가액 × <Frac top="취득시 기준시가" bottom="양도시 기준시가" />(소령 §176의2②2호).
                  위 양도시 기준시가와 같은 기준으로 취득 당시 값을 입력하세요.
                </>
              ) : (
                <>
                  취득가액 = <b>취득시 기준시가 × 채무비율</b>(소령 §159①1호). 위 양도시 기준시가와
                  같은 기준(상증법 §60~§66)으로 취득 당시 값을 입력하세요.
                </>
              )}
            </p>
            {buildingStdBgTwoPartsApplies(asset) ? (
              // 건물(토지 제외) · 양쪽 소유 · 같은 날 — 토지분 + 건물분 두 칸 · 총액은 읽기 전용 합계(계획서 building-std-land-only-other-paths PR-3).
              //   종전 단가×면적 위젯은 총액에 토지분만 썼고 ④가 그 총액을 건물 기준시가 자리에 통째로 실었다(P3).
              <div className="space-y-2">
                <LandPriceLookupField
                  label="취득시 토지 공시지가"
                  data-field="standardPricePerSqmAtAcq"
                  pricePerSqm={asset.standardPricePerSqmAtAcq}
                  onPricePerSqmChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
                  area={parseDecimal(usesTransferAreaForAcqStdPrice(asset.areaScenario) ? asset.transferArea : asset.acquisitionArea) || undefined}
                  onAreaChange={(v) => onChange(usesTransferAreaForAcqStdPrice(asset.areaScenario) ? { transferArea: v } : { acquisitionArea: v })}
                  referenceDate={asset.acquisitionDate || undefined}
                  jibun={asset.addressJibun || undefined}
                  hint="토지분(소득세법 §99①1호 가목) = 취득일 직전 고시 ㎡당 개별공시지가 × 토지 면적(① 기본정보)"
                  landStdPriceTestId="bg-land-std-acq"
                  pricePerSqmTestId="bg-land-std-acq-persqm"
                />
                <AcqBuildingStdField asset={asset} onChange={onChange} transferDate={transferDate} variant="bundled" />
                <BuildingStdTwoPartsTotal label="취득시 기준시가" total={asset.standardPriceAtAcq} expected={buildingAcqStdExpected(asset)} testId="bg-std-total-acq" />
              </div>
            ) : (
            <StandardPriceInput
              // 위 양도시 칸과 **같은 매핑 함수**를 쓴다(모드 불일치 방지 — 그 함수 JSDoc 참조).
              // `CompanionSaleModeBlock`의 assetKind 축소 타입에 맞춰 좁힌다.
              propertyKind={toPropertyKind(
                asset.assetKind === "housing" || asset.assetKind === "land" || asset.assetKind === "redevelopment_apt"
                  ? asset.assetKind
                  : "building",
              )}
              totalPrice={asset.standardPriceAtAcq} data-field="standardPriceAtAcq"
              onTotalPriceChange={(v) => onChange({ standardPriceAtAcq: v })}
              pricePerSqm={asset.standardPricePerSqmAtAcq}
              onPricePerSqmChange={(v) => onChange({ standardPricePerSqmAtAcq: v })}
              area={asset.acquisitionArea || undefined}
              onAreaChange={(v) => onChange({ acquisitionArea: v })}
              jibun={asset.addressJibun || undefined}
              dong={asset.addressDong || undefined}
              ho={asset.addressHo || undefined}
              // 공시가격 조회 기준일은 **취득일**이다 — 양도일을 넘기면 취득 당시가 아닌 값이 조회된다
              referenceDate={asset.acquisitionDate || undefined}
              label="취득시 기준시가 (원)"
              hint={
                bgCollateralForcesStdAcq(asset, isFractionalSplit === true)
                  ? "§159①1호 A괄호(담보평가 승) — 채무비율을 곱해 취득가액이 된다"
                  : asset.bgValuationMode === "sangjeungbeop_market"
                  ? "§176의2②2호 — 환산취득가액의 분자"
                  : "§159①1호 A괄호 — 채무비율을 곱해 취득가액이 된다"
              }
            />
            )}
          </div>
        )}

      {/*
        🔀 **양도가액 토지·건물 안분 방식** — ③ 취득의 `GeneralBuildingBlock`에서 이전했다
           (2026-08-07 · 사용자 요청). 양도가액을 토지·건물로 어떻게 나눌지는 **양도 정보**다.

        양도가액(`CompanionSaleModeBlock`) **바로 뒤**에 둔다 — 총액을 정한 다음 그것을 나누는
        순서라 로직 순서와 화면 순서가 일치한다(components/calc/CLAUDE.md 「UI 순서 = 로직 순서」).
      */}
      {/*
        §164⑧ 동일조정기간 환산 — **양도시 기준시가 입력 바로 뒤**.

        취득·양도 기준시가가 같아지는 구간에서만 의미가 있고, 그 판정에 두 값이 모두 필요하다.
        환산 모드가 아니면 기준시가가 세액 산식에 들어가지 않으므로 노출하지 않는다.

        ⚠️ 기간 요건(§80①1호) 미충족은 **숨기지 않는다** — 섹션 안에서 안내한다.
           숨기면 사용자가 왜 칸이 없는지 알 수 없고, 그것이 곧 「입력 경로 부재」가 된다.
      */}
      {/*
        🔴 **`sapEnabled`가 켜져 있으면 조건과 무관하게 **항상** 렌더한다.**

        이 섹션은 토글을 **끌 수 있는 유일한 위젯**이다. 조건이 어긋났다고 숨기면
        ⑧ validation(`sameAdjustmentPeriodError`)은 `sapEnabled`만 보고 계속 차단하는데
        사용자는 끌 방법이 없어 마법사에서 빠져나오지 못한다 —
        「validate 차단은 dead-end」(memory `feedback_ui_gate_removes_sole_input_path`).

        겸용주택·부담부증여 차단 메시지가 *"「…환산」을 꺼주세요"*라고 말하는데 정작 그 조건에서
        토글이 사라지는 것이 같은 함정이었다.
      */}
      {(asset.sapEnabled ||
        (asset.useEstimatedAcquisition &&
          !asset.isMixedUseHouse &&
          asset.transferType !== "burdened_gift" &&
          parseAmount(effTotal) > 0 &&
          parseAmount(effTotal) === parseAmount(asset.standardPriceAtAcq))) && (
          <SameAdjustmentPeriodSection
            asset={asset}
            onChange={onChange}
            transferDate={transferDate}
            jibun={asset.addressJibun || undefined}
            dong={asset.addressDong || undefined}
            ho={asset.addressHo || undefined}
            assetKind={asset.assetKind}
            landAreaSqm={parseDecimal(asset.acquisitionArea) || undefined}
          />
        )}

      {asset.assetKind === "general_building" && (
        <GeneralBuildingSaleSplitSection
          asset={asset}
          onChange={onChange}
          blockedReason={
            asset.transferType === "burdened_gift"
              ? "부담부증여는 양도가액이 인수 채무액 기준으로 자동 산정되어 구분 기재가 성립하지 않습니다 (소득세법 시행령 §159)."
              : undefined
          }
          hasExtension={asset.gbHasExtension === true}
          transferDate={transferDate}
        />
      )}

      {/* 겸용주택 — 양도가액(위)을 정한 다음 나누는 방식. 범위 밖이면 이유만 표시한다. */}
      <MixedUseSaleSplitSection
        asset={asset}
        onChange={onChange}
        isSingleAsset={isSingleAsset === true}
        transferDate={transferDate}
      />
    </>
  );
}
