"use client";

/**
 * 부담부증여 입력 블록 (소득세법 시행령 §159).
 *
 * Phase 1: propertyType === "general_building" + acquisitionCause === "burdened_gift" 시 노출.
 * - 평가 모드 라디오 (상증법 기준시가 / 시가)
 * - 인수 채무 3분리 입력 (보증금·차입금·임대료)
 * - (선택) 근저당 설정액 분리 입력 — v2 본격 분기
 * - 시가 모드 시 양도시·취득시 평가액 입력
 *
 * 가시성 원칙:
 *  - 펼침 카드 tone="fuchsia" — 부담부증여 전용 tone
 *  - 양도가액 = 인수채무 자동 표시 (소령 §159, 사용자 입력 차단)
 *  - useEffect 미러링 금지 (useMemo 순수 계산만)
 */

import { BurdenedGiftHouseSplitCard } from "./BurdenedGiftHouseSplitCard";
import { InheritanceIncidentalCostField } from "./inheritance/InheritanceIncidentalCostField";
import { bgHouseSplitActive } from "@/lib/calc/bg-house-split";
import { bgOwnerSplitActive, bgOwnerSplitGiftBuildingStdOpen } from "@/lib/calc/bg-owner-split-scope";
import { BgOwnerSplitDebtConfirm, BgOwnerSplitMarketValueField, BurdenedGiftOwnerSplitCard } from "./BurdenedGiftOwnerSplitCard";
import { useMemo } from "react";
import { redevPreApprovalAcqMode } from "@/lib/calc/redev-pre-approval-acq-mode";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { stdPriceAddressOf } from "@/components/calc/transfer/asset-std-price-address";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { BgPreDeemedNotice } from "./BgPreDeemedNotice";
import { isBgPreDeemedAsset } from "@/lib/calc/bg-pre-deemed";
import { bgFractionalHasOutOfScopeShare } from "@/lib/calc/bg-pre-deemed-shares";
import { gbBgFractionalHasPartialShare } from "@/lib/calc/bg-pre-deemed-shares";
import { gbBgFractionalPreDeemedPartsAll } from "@/lib/calc/bg-pre-deemed-shares";
import { bgFractionalHasOriginalRightShare } from "@/lib/calc/bg-pre-deemed-shares";
import { gbBgThreeWayParts } from "@/lib/calc/bg-pre-deemed-mode";
import { GbBgPreDeemedMethodNotice } from "./GbBgPreDeemedMethodNotice";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { BurdenedGiftRightValuationSection } from "./BurdenedGiftRightValuationSection";
import { BurdenedGiftPriorGiftsBlock } from "./BurdenedGiftPriorGiftsBlock";
import { BurdenedGiftCarryoverBlock } from "./BurdenedGiftCarryoverBlock";
import { BurdenedGiftDonorTaxBlock } from "./BurdenedGiftDonorTaxBlock";
import { VALUATION_MODE_OPTIONS } from "./burdened-gift-block-options";
import { GIFT_STD_PRICE_FIELD, OWNER_SPLIT_GIFT_STD_FIELD } from "./burdened-gift-block-options";
import { getOwnershipRatio } from "@/lib/calc/transfer-tax-api-helpers";
import { formatOwnershipPercent } from "@/lib/calc/transfer-tax-api-helpers";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import { bgGiftStdPriceLauncherSpec } from "@/lib/calc/burdened-gift-std-price-launcher";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { isBgPresumedMethod } from "@/lib/calc/burdened-gift-presumed-acquisition";
import { BG_PRESUMED_LABEL } from "@/lib/calc/burdened-gift-presumed-acquisition";
import { bgCoDonorNeedsStdPrice } from "@/lib/calc/burdened-gift-acq-std-price";
import {
  BurdenedGiftAcquisitionMethodField,
  BurdenedGiftPresumedAcquisitionSection,
} from "./BurdenedGiftPresumedAcquisitionSection";
import { isMixedBurdenedGift } from "@/lib/calc/burdened-gift-mixed-use-scope";
import { isMixedBgDeemedPath } from "@/lib/calc/burdened-gift-mixed-use-scope";
import { isMixedBgPreDeemedInherited } from "@/lib/calc/burdened-gift-mixed-use-scope";
import { BurdenedGiftDebtAttributionCard } from "./BurdenedGiftDebtAttributionCard";
import { BurdenedGiftHousingAppraisalField, BurdenedGiftMixedUsePanel } from "./BurdenedGiftMixedUsePanel";
import { bgCollateralForcesStdAcq } from "@/lib/calc/burdened-gift-collateral-win";
import { bgCollateralParenEraUncertain } from "@/lib/calc/burdened-gift-collateral-win";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { computeMortgageValuation } from "@/lib/tax-engine/burdened-gift-valuation";
import type { BurdenedGiftInfo } from "@/lib/tax-engine/types/transfer-burdened-gift.types";
import { bgAnyCarryover } from "@/lib/calc/bg-carryover-parts";
import { bgConvertedCarryoverReadsGiftValuation } from "@/lib/calc/bg-carryover-parts";
import { bgPartialCarryoverGiftValuationPart } from "@/lib/calc/bg-carryover-parts";
import { isBgSuccessorRight } from "@/lib/calc/transfer-successor-right";
import { bgActualFieldSec163_9Cause } from "@/lib/calc/bg-share-own-acquisition";
import { sec163_9Hint } from "@/lib/calc/bg-share-own-acquisition";
import { bgSec163_9ProvisoKind } from "@/lib/calc/bg-163-9-proviso";
import { BgSec163_9ProvisoSection } from "./BgSec163_9ProvisoSection";
import { bgGiftBuildingStdRequired } from "@/lib/calc/bg-gift-building-std-required";
import { effectiveSelfOwns } from "@/lib/calc/self-owns-scope";
import { capitalizeAnnualRentAt } from "@/lib/tax-engine/valuation/rental-conversion-rate";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /**
   * 폼-전역 양도일 = **증여일**(YYYY-MM-DD). ④ 상속·증여 계산기의 평가 기준일로 넘긴다 —
   * 모달이 `eventDate`로 받아 상증 평가연도를 도출한다(`BuildingStdPriceForm.tsx:124-127`).
   */
  transferDate?: string;
  /**
   * 지분 분할 모드(축 B) 여부 — **채무 입력 규약이 축에 따라 반대**다.
   *
   * - 축 A(공유 소유·단건): 공유자마다 **별개 증여계약**이라 인수채무는 **사실**이다
   *   ⇒ 사용자가 **지분 인수분**을 입력하고 엔진은 스케일하지 않는다.
   * - 축 B(지분 분할 취득): 갑 한 사람의 **하나의 계약**이라 tranche는 계산 단위일 뿐이다
   *   ⇒ **물건 전체**를 입력하고 ④가 §159의 B/C 보존을 위해 지분 안분한다.
   *
   * 자산 하나만 보면 두 축이 구별되지 않는다(둘 다 `ownershipRatio < 1`).
   * 이 prop이 없으면 축 B에서 「(지분 인수분)」이라는 **정반대 안내**가 뜬다.
   */
  isFractionalSplit?: boolean;
  /**
   * 컴패니언(다른 물건) 함께 부담부증여 여부 — **채무 입력 규약이 제3의 것**이다.
   *
   * - 축 A(공유지분): 그 지분의 **인수분**을 입력.
   * - 축 B(지분 분할): **물건 전체**를 입력하고 ④가 지분 안분.
   * - **컴패니언(이 축)**: **각 물건에 붙은 채무**를 입력. 상증법 §66(담보)·§61⑤(임대) 평가가
   *   재산별이라 자산별 채무가 평가액 Aᵢ 산정에 필요하다. 소령 §159①의 B/C는 증여계약
   *   단위이므로 ④가 총채무를 자산가액 비율로 **재배분**한다(§159②와 같은 안분식).
   *
   * 침묵하면 사용자가 총액을 각 카드에 넣어 **자산 수만큼 곱해진다**(실측 2배).
   */
  isCompanionBundle?: boolean;
  /** 함께 양도 묶음 안 겸용 부담부증여 — 이 자산의 재배분 채무(`debt`). 있으면 채무 귀속은 「구분 불분명」으로 고정된다(Q-3 ①). 묶음 밖·겸용 아님은 undefined. */
  mixedBgBundle?: { debt: number | undefined };
  /** 축 B 첫 카드 — 지분 전체. 의제취득일 전 범위 밖 지분이 있으면 산정방식을 받는다(PR-7b-5 · `bgFractionalHasOutOfScopeShare`) */
  fractionalShares?: readonly AssetForm[];
}


export function BurdenedGiftBlock({ asset, onChange, transferDate, isFractionalSplit, isCompanionBundle, mixedBgBundle, fractionalShares }: Props) {
  /**
   * ④ 상속·증여 계산기 런처 사양 — null이면 미노출.
   * ⚠️ 주입 규칙(건물분 단독 vs 부수토지 합산)이 자산마다 반대다. 판단은 전부 이 함수에 있다.
   */
  /** 건물만 증여(소유자 분리) — 증여일 기준시가 칸은 증여한 건물분만(부수토지 제외 · 계산기도 토지를 더하지 않는다). */
  const ownerSplitGiftBuilding = bgOwnerSplitGiftBuildingStdOpen(asset);
  const stdPriceLauncher = bgGiftStdPriceLauncherSpec(asset, { ownerSplitBuilding: ownerSplitGiftBuilding });
  // 건물 기준시가 모달 prefill — 자산 카드 소재지 재사용(이중입력 방지)
  const stdPriceAddress = stdPriceAddressOf(asset);
  // 인수 채무액 = 임대보증금 + 담보차입금 (소령 §159 — 양도가액)
  const lendingDeposit = parseAmount(asset.bgLendingDepositTotal) || 0;
  const mortgageDebt = parseAmount(asset.bgMortgageDebtAmount) || 0;
  const assumedDebtAmount = lendingDeposit + mortgageDebt;
  // 축 B 스케일 — ④(`buildBurdenedGiftInfo`)와 **같은 함수**로 같은 비율을 쓴다.
  const ownRatio = getOwnershipRatio(asset);

  // 공유지분 부담부증여 — 채무는 **해당 지분 인수분**을 입력받는다.
  // 엔진은 평가액(§159의 A·C)만 지분분으로 축소하고 채무는 입력값 그대로 쓴다
  // (물건 전체 채무를 ×지분율로 쪼개면 자동 안분 fallback 정책 위반).
  /**
   * 「지분 인수분 직접 입력」 규약이 적용되는 축인가 — **축 A 전용**이다.
   * 축 B(`isFractionalSplit`)에서는 물건 전체를 입력하므로 이 라벨을 쓰면 안 된다.
   */
  const isFractional = getOwnershipRatio(asset) < 1 && !isFractionalSplit;
  // 화면 위젯과 같은 백분율 표기 — 분자/분모는 화면에 없다(`formatOwnershipPercent` 주석).
  const shareLabel = formatOwnershipPercent(
    asset.ownershipNumerator,
    asset.ownershipDenominator,
  );

  // 상증법 §60~§66 평가 미리보기 (useMemo — store 미러링 금지)
  const valuationPreview = useMemo(() => {
    const annualRent = parseAmount(asset.bgAnnualRentTotal) || 0;
    const rental = lendingDeposit + capitalizeAnnualRentAt(annualRent, transferDate); // 엔진과 같은 율(증여일 = 양도일 · 2009.4.22. 이전 18%)
    // 담보평가 = 임대보증금 + min(채권최고액, 담보채무) — 엔진 함수 그대로(상증령 §63②). ④와 같은 값(채권최고액 미입력 = undefined)을 넣는다.
    // 종전에는 채권최고액을 그대로 더해 엔진(#1124 이후 min)과 갈렸다(실측 720,000,000 ↔ 600,000,000 — O-5).
    const mortgage = computeMortgageValuation({
      lendingDepositTotal: lendingDeposit,
      mortgageDebtAmount: mortgageDebt,
      mortgageSetAmount: asset.bgMortgageSetAmount ? parseAmount(asset.bgMortgageSetAmount) : undefined,
    } as BurdenedGiftInfo);
    return { rental, mortgage };
  }, [asset.bgAnnualRentTotal, asset.bgMortgageSetAmount, lendingDeposit, mortgageDebt, transferDate]);

  const isMarketMode = asset.bgValuationMode === "sangjeungbeop_market";
  /**
   * 시가 모드 · 담보 승(「상속세 및 증여세법」 제66조) — 취득가액이 산정방식과 무관하게 취득시 기준시가 × 채무비율이다(§159①1호 괄호).
   * 방식별 금액 칸(K-4 박스·K-6/K-7·K-5 안내)을 숨기고 한 줄로 알린다. ②의 취득시 기준시가 칸·⑧은 같은 leaf로 연다(O-5).
   */
  const collateralForced = bgCollateralForcesStdAcq(asset, isFractionalSplit === true);
  /**
   * 겸용주택 × 부담부증여 — 4부분 기준시가의 정본은 ③ 겸용 패널이다. 이 블록은 요약(읽기 전용)과 채무 귀속·구분 감정평가 선언만 받는다
   * (엔진이 읽지 않는 ④ 「증여일 주택 기준시가」·② 총액 칸은 숨긴다 — 설계 UI R2 §4).
   */
  const isMixed = isMixedBurdenedGift(asset);
  /**
   * 조합원입주권 — 증여재산 평가가 상증법 §61③이라 §159①1호 A괄호가 **발동하지 않는다**.
   * ⇒ 취득가액이 실지거래가액(K-4)으로 고정되고, 취득시·양도시 기준시가 칸을 쓰지 않는다.
   */
  const isRightToMoveIn = asset.assetKind === "right_to_move_in";
  /** 승계조합원 입주권 — 실지취득가액은 ③ 승계 블록 2칸이 정본이라 「종전 부동산」 칸·§166 안내를 보이지 않는다(④·⑧과 같은 술어). */
  const isSuccessorRight = isBgSuccessorRight(asset);
  /**
   * 축 B 첫 카드(승계) — 둘째 이후 원조합원 지분이 있으면 그 지분이 병합해 쓰는 「종전 부동산 실지취득가액」을 이 카드가 받는다
   * (`methodForOtherShares`와 같은 규칙 · 계획서 `bg-axis-b-right-share-inputs.plan.md`). 이 카드 자신의 계산에는 쓰이지 않는다.
   */
  const originalShareAcqOnSuccessor =
    isSuccessorRight && isFractionalSplit === true && bgFractionalHasOriginalRightShare(fractionalShares);
  /**
   * 이월과세(「소득세법」 §97의2) 조합인가 — **화면의 「증여자」가 두 사람이 되는 순간**이다.
   *
   * · **양도인**      = 부담부증여를 하는 사람(기존 입력 전부가 이 사람 기준)
   * · **당초 증여자** = 그 양도인에게 이 자산을 증여한 사람(§97의2가 취득가액·보유기간을 여기로 옮긴다)
   *
   * 그래서 이 플래그가 켜지면 라벨을 「양도인」으로 못박고 「당초 증여자」 입력 한 벌을 연다.
   * (계획서 `burdened-gift-carryover-159-97-2.plan.md` §5.6)
   */
  // 일반건물은 토지·건물 중 한 파트라도 이월과세면 연다 — 블록은 증여받은 파트의 칸만 보인다(④·⑧과 같은 술어 · `gb-bg-part-carryover-calc.plan.md` §4.6).
  const isCarryover = bgAnyCarryover(asset);
  /** 의제취득일 전 상속·증여 토지·주택·상가·건물 — 산정방식 대신 ①②③ 중 큰 금액(시가)·의제취득일 기준시가(기준시가)다(계획서 §18). */
  const preDeemed = isBgPreDeemedAsset(asset);
  /**
   * 축 B에서 이 카드(첫 지분)는 의제취득일 전이지만 범위 밖 지분(매매 등)이 있다 — 그 지분이 쓸 산정방식을 여기서 받는다(Q-34).
   * 종전에는 첫 카드만 보고 숨겨 그 지분이 막혔거나(⑧) 숨은 값이 쓰였다. 이 카드 자신의 계산에는 쓰이지 않는다(④는 지분별로 싣는다).
   */
  const methodForOtherShares = preDeemed && isFractionalSplit === true && bgFractionalHasOutOfScopeShare(fractionalShares);
  /**
   * 일반건물 · 시가 평가(담보 패) — 의제취득일 전 상속·증여 파트만 3자 max(사용자 결정 Q-28 · PR-7b-6b). 두 파트 다면 산정방식이 없고(라디오·방식별 칸을 숨긴다),
   * 한 파트면 라디오는 남고 그 파트의 방식별 금액 칸만 숨긴다. 축 B에서 이 카드가 두 파트 다여도 그렇지 않은 지분이 있으면 그 지분용으로 라디오를 남긴다(Q-34와 같다).
   */
  const gbParts = gbBgThreeWayParts(asset, isFractionalSplit === true);
  const gbMethodForOtherShares = gbParts.all && isFractionalSplit === true && gbBgFractionalHasPartialShare(fractionalShares);
  const gbNoMethod = gbParts.all && !gbMethodForOtherShares;
  /** 겸용주택 · 시가 평가 · 증여자 상속·증여 취득 — 주택분·상가분 평가액이 취득가액(소령 §163⑨)이라 산정방식이 없다(PR-7b-7a · ④·⑧과 같은 술어). */
  const mixedDeemed = isMixedBgDeemedPath(asset);
  const noMethod = gbNoMethod || mixedDeemed;
  // 숨길 금액 칸 — 축 B 첫 카드는 모든 지분이 의제인 파트만(다른 지분이 그 칸을 쓴다 · 리뷰 F-1), 그 밖에는 이 카드의 의제 파트
  const gbHideScope = isFractionalSplit === true && fractionalShares ? gbBgFractionalPreDeemedPartsAll(fractionalShares) : gbParts;
  const gbHidePart =
    gbNoMethod || (gbHideScope.land && gbHideScope.building)
      ? undefined
      : gbHideScope.land
        ? ("land" as const)
        : gbHideScope.building
          ? ("building" as const)
          : undefined;
  /** K-1~K-3(기준시가) · K-5(환산 분자) · K-6/K-7(개산공제 base) — ⑧·둘째 지분 박스와 같은 leaf. */
  const coDonorNeedsStdPrice = bgCoDonorNeedsStdPrice(asset, isFractionalSplit === true);
  /** 이월과세 × K-6/K-7 — 당초 증여자 값은 이월과세 박스, 양도인 값은 실지취득가액 블록(증여일 상증법 평가액)에서 받는다. */
  const isCarryoverPresumed = isCarryover && isBgPresumedMethod(asset.bgAcquisitionMethod);
  /** 이월과세 × K-5(두 파트 모두 증여받음) — 시나리오 B도 증여일 상증법 평가액(소령 §163⑨)이라 K-6/K-7과 같은 칸을 연다(④·⑧과 같은 leaf). */
  const isCarryoverConverted = bgConvertedCarryoverReadsGiftValuation(asset);
  /** 이월과세 × K-5 · 한 파트만 증여받은 일반건물 — 그 파트 평가액 칸만 연다(다른 파트는 양도인 환산 · ④·⑧과 같은 leaf). */
  const partialGiftedPart = bgPartialCarryoverGiftValuationPart(asset);
  const readsTransferorGiftValuation = isCarryoverPresumed || isCarryoverConverted || partialGiftedPart !== undefined;
  /** 주택·건물 × 토지·건물 취득일 다름 — 실지취득가액도 토지·건물 두 칸(총액 칸 없음 · ④·⑧과 같은 술어). */
  const houseSplit = bgHouseSplitActive(asset);
  /** 토지·건물 소유자 분리 범위 안 — 증여한 부분(본인 소유분)만 입력한다(시가·실지취득가·기준시가 · ④·⑧·⑫와 같은 술어). */
  const ownerSplit = bgOwnerSplitActive(asset);
  const ownedName = asset.selfOwns === "land_only" ? "토지" : "건물";
  /** §163⑨ 단서 구간(토지 1호 · 단독주택 2호) — 실지 칸 아래에 ② §164 칸을 연다(④와 같은 술어). */
  const bgProvisoKind = bgSec163_9ProvisoKind(asset);
  const fmt = (n: number) => n.toLocaleString("ko-KR");

  return (
    <div className="rounded-lg border border-fuchsia-200 bg-fuchsia-50/40 p-3 space-y-3 dark:bg-fuchsia-950/40">
      <div className="space-y-1">
        <p className="text-sm font-semibold text-fuchsia-900 dark:text-fuchsia-200">
          부담부증여 (소득세법 시행령 §159)
        </p>
        <p className="text-xs text-fuchsia-700 dark:text-fuchsia-300">
          납세의무자: <b>양도인</b>(증여하는 사람) · 양도가액 = 인수 채무액 ·{" "}
          {isCarryover ? (
            <>
              보유기간 = <b>당초 증여자</b>의 취득일~증여일 (이월과세 §95④ 단서)
            </>
          ) : (
            <>보유기간 = 양도인의 취득일~증여일</>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-1.5">
          <LawArticleModal legalBasis="소득세법 시행령 §159" label="시행령 §159" />
        </div>
      </div>

      {/* ① 평가 모드 라디오 */}
      <FieldCard
        stacked
        label="양도(증여) 평가 유형"
        badge={
          <span className="grid grid-cols-3 gap-1.5">
            <LawArticleModal legalBasis="상속세및증여세법 §60" label="상증법 §60" />
            <LawArticleModal legalBasis="상속세및증여세법 §61" label="상증법 §61" />
            <LawArticleModal legalBasis="상속세및증여세법 §66" label="상증법 §66" />
          </span>
        }
      >
        <RadioCardGroup
          name={`bgValuationMode-${asset.assetId ?? "primary"}`} data-field="bgValuationMode"
          layout="stack"
          columns={2}
          value={asset.bgValuationMode || ""}
          onChange={(v) => onChange({ bgValuationMode: v as AssetForm["bgValuationMode"] })}
          options={VALUATION_MODE_OPTIONS.map((o) => ({
            value: o.value,
            label: o.label,
            description: o.description,
          }))}
        />
      </FieldCard>

      {/* ② 인수 채무 입력 (3분리: 보증금·차입금·임대료) */}
      <div className="rounded-lg border border-rose-200 bg-rose-50/60 p-3 space-y-2 dark:bg-rose-950/40">
        <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">인수 채무 + 임대 평가 보조</p>
        {isFractional && !isCompanionBundle && (
          <p className="text-caption text-rose-700 dark:text-rose-300">
            공유지분({shareLabel}) 부담부증여 — 아래 채무·보증금·임대료는 <b>이 지분에 대응하는
            인수분</b>을 입력하세요. 기준시가·시가 등 <b>평가액은 물건 전체로 입력</b>하면
            지분분으로 환산합니다(소령 §159 — 평가액 A·C만 지분분, 채무 B는 실제 인수액).
          </p>
        )}
        {/* 컴패니언 × 공유지분 — 두 규약이 겹친다. 문구를 따로 띄우면 「인수분」과 「이 물건에 설정된 금액」이 다른 지시처럼 읽혀 한 문단으로 합친다(계획서 `bg-single-fractional-and-debt-excess.plan.md` 3). */}
        {isFractional && isCompanionBundle && (
          <p className="text-caption text-rose-700 dark:text-rose-300">
            공유지분({shareLabel}) 여러 물건 함께 부담부증여 — 아래 채무·보증금·임대료는 <b>이 물건에 설정된 금액 중
            이 지분에 대응하는 인수분</b>을 입력하세요. 채무가 없는 물건은 비워 둡니다. 기준시가·시가 등 <b>평가액은
            물건 전체로 입력</b>하면 지분분으로 환산하고, 하나의 증여계약이므로 시스템이 채무 합계를 <b>자산별
            평가액 비율로 재배분</b>합니다(소령 §159 — 평가액 A·C만 지분분, 채무 B는 실제 인수액, 채무비율 B/C는 증여계약 단위).
          </p>
        )}
        {/* 컴패니언 — 축 A·축 B와 또 다른 제3의 규약. 상세는 `isCompanionBundle` 주석. */}
        {isCompanionBundle && !isFractional && (
          <p className="text-caption text-rose-700 dark:text-rose-300">
            여러 물건 함께 부담부증여 — 아래 채무·보증금·임대료는 <b>이 물건에 설정된 금액</b>을
            입력하세요. 채무가 없는 물건은 비워 둡니다. 하나의 증여계약이므로 시스템이 채무
            합계를 <b>자산별 평가액 비율로 재배분</b>합니다(소령 §159 — 채무비율 B/C는 증여계약
            단위이고, §159②가 같은 안분식을 정하고 있습니다).
          </p>
        )}
        {/* 축 B — 축 A와 **반대** 규약이라 침묵하면 사용자가 지분분을 넣어 세액이 조용히 틀린다. */}
        {isFractionalSplit && (
          <p className="text-caption text-rose-700 dark:text-rose-300">
            지분 분할 취득 — 채무·보증금·임대료를 <b>물건 전체(100%) 기준</b>으로 입력하세요.
            하나의 증여계약이므로 시스템이 지분별로 안분합니다(소령 §159 — 채무비율 B/C는
            물건 단위로 하나입니다).
          </p>
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <FieldCard
            stacked
            label={isFractional ? "임대보증금 (지분 인수분)" : "임대보증금 총액"}
            trailing={<LawArticleModal legalBasis="상속세및증여세법 시행령 §50 ⑦" label="상증령 §50⑦" />}
          >
            <CurrencyInput label=""
              hideUnit
              value={asset.bgLendingDepositTotal} data-field="bgLendingDepositTotal"
              onChange={(v) => onChange({ bgLendingDepositTotal: v })}
            />
          </FieldCard>
          <FieldCard
            stacked
            label={isFractional ? "담보차입금 (지분 인수분)" : "담보차입금 (실제 채무잔액)"}
          >
            <CurrencyInput label=""
              hideUnit
              value={asset.bgMortgageDebtAmount} data-field="bgMortgageDebtAmount"
              onChange={(v) => onChange({ bgMortgageDebtAmount: v })}
            />
          </FieldCard>
          <FieldCard stacked label="연간 임대료 (선택)">
            <CurrencyInput label=""
              hideUnit
              value={asset.bgAnnualRentTotal}
              onChange={(v) => onChange({ bgAnnualRentTotal: v })}
            />
          </FieldCard>
          <FieldCard stacked label="(근)저당권 설정액 (선택)">
            <CurrencyInput label=""
              hideUnit
              value={asset.bgMortgageSetAmount}
              onChange={(v) => onChange({ bgMortgageSetAmount: v })}
            />
          </FieldCard>
        </div>
        {/* 토지·건물 소유자 분리 — 증여한 부분에 대한 채무만 + 공동담보 아님 확인(⑧ 필수) */}
        <BgOwnerSplitDebtConfirm asset={asset} onChange={onChange} />
        {/* 겸용주택 — 채무가 주택·상가 어디에 속하는지(부동산거래관리과-119). 총액은 위 두 칸이 정본이다. */}
        {isMixed && <BurdenedGiftDebtAttributionCard asset={asset} onChange={onChange} bundle={mixedBgBundle} />}
      </div>

      {/* ③ 시가 모드 — 양도시 시가 + 취득가액 산정방식 (K-4 실지 / K-5 환산) */}
      {isMarketMode && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-3 dark:bg-amber-950/40">
          <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">시가 모드 — 상증법 §60②~④</p>
          <BgOwnerSplitMarketValueField asset={asset} onChange={onChange} />

          {/* 겸용주택 — 구분 감정평가가액 유무 선언(G-13): 시가를 주택·상가로 나누는 법정 안분의 근거 */}
          {/* 담보 승이면 증여가액이 담보평가액이라 시가를 나누지 않는다(사용자 결정 H-1 · 엔진도 읽지 않는다) */}
          {isMixed && !collateralForced && <BurdenedGiftHousingAppraisalField asset={asset} onChange={onChange} />}

          {/* 취득가액 산정방식 (§100① 일치 원칙) — 4옵션 라디오는 분리 파일(800줄 한도). 의제취득일 전 자산은 산정방식이 없다(아래 안내). */}
          {methodForOtherShares && (
            <ToneCard tone="violet">
              <p className="text-xs text-violet-900 dark:text-violet-200" data-testid="bg-pre-deemed-share-method-notice">
                아래 산정방식은 의제취득일(1985.1.1.) 전에 상속·증여받은 지분이 아닌 <b>다른 지분</b>(매매 등)의 취득가액에만 씁니다. 의제취득일 전
                지분은 시가 평가면 ①②③ 중 큰 금액, 기준시가 평가면 의제취득일 기준시가에 채무비율을 곱합니다(소득세법 시행령 §159①1호).
              </p>
            </ToneCard>
          )}
          {gbParts.any && <GbBgPreDeemedMethodNotice parts={gbParts} forOtherShares={gbMethodForOtherShares} />}
          {mixedDeemed && isMixedBgPreDeemedInherited(asset) && (
            <ToneCard tone="violet">
              {/* 의제취득일 전 상속·증여 — 3자 자산 합계 비교 × 부분별 채무비율(Q-31·Q-36·Q-37 · PR-7b-7b) */}
              <p className="text-xs text-violet-900 dark:text-violet-200" data-testid="bg-mixed-deemed-notice">
                증여자가 의제취득일(1985.1.1.) 전에 {asset.acquisitionCause === "gift" ? "증여" : "상속"}로 취득한 겸용주택입니다 — ①{" "}
                {asset.acquisitionCause === "gift" ? "증여일" : "상속개시일"} 현재 상증법 평가액, ②의제취득일 기준시가(주택분은 §164⑦ 환산가액), ③환산취득가액(증여가액의
                주택·상가 몫에 의제취득일 기준시가를 양도시 기준시가로 나눈 비율을 곱한 금액)을 주택분·상가분 합계로 비교해 큰 금액을 쓰고(소득세법 시행령 §163⑨·§176조의2④), 그 주택분·상가분에
                주택·상가별 채무비율을 곱합니다(같은 영 §159①1호). 산정방식은 고르지 않습니다. 평가액은 ③ 취득정보의 신고가액 칸에 입력하고
                {asset.acquisitionCause === "gift" ? "(증여는 필수)" : "(상속은 비워 두어도 됩니다)"}, 「주택 기준시가」의 개별주택가격 미공시(§164⑦) 토글을 켜고 환산 입력을 채우세요.
                자본적지출·양도비는 아래 「④ 자본적 지출, 필요경비」에 입력하세요 — ③이 채택되면 그 대신 개산공제(같은 영 §163⑥)를 적용합니다.
              </p>
            </ToneCard>
          )}
          {mixedDeemed && !isMixedBgPreDeemedInherited(asset) && (
            <ToneCard tone="violet">
              <p className="text-xs text-violet-900 dark:text-violet-200" data-testid="bg-mixed-deemed-notice">
                증여자가 {asset.acquisitionCause === "gift" ? "증여" : "상속"}로 취득한 겸용주택입니다 —{" "}
                {asset.acquisitionCause === "gift" ? "증여일" : "상속개시일"} 현재 주택분·상가분 상증법 평가액이 취득 당시 실지거래가액이므로(소득세법 시행령 §163⑨)
                산정방식을 고르지 않습니다. 평가액은 ③ 취득정보의 「주택 기준시가」·「상가 기준시가」에 있는 신고가액 칸에 입력하고, 취득가액은 그 평가액에 주택·상가별
                채무비율을 곱합니다(같은 영 §159①1호). {asset.acquisitionCause === "gift" ? "증여일" : "상속개시일"} 당시 이 주택의 개별주택가격이 아직 공시되지 않았으면
                「주택 기준시가」의 개별주택가격 미공시(§164⑦) 토글을 켜고 최초 고시일을 입력하세요 — 평가액과 §164 기준시가 중 큰 금액을 씁니다(같은 영 §163⑨ 단서).
                자본적지출·양도비는 아래 「④ 자본적 지출, 필요경비」에 입력하세요.
              </p>
            </ToneCard>
          )}
          {(!preDeemed || methodForOtherShares) && !noMethod && (
            <BurdenedGiftAcquisitionMethodField
              asset={asset}
              onChange={onChange}
              transferDate={transferDate}
              fractionalSplit={isFractionalSplit}
            />
          )}

          {/* 담보 승 — 방식별 칸(K-6/K-7 · K-5 안내 · K-4 박스)은 쓰이지 않는다. 산정방식 선택은 ⑫가 요구해 남긴다(Q-2). */}
          {collateralForced && !preDeemed && (
            <ToneCard tone="violet">
              <p className="text-xs text-violet-900 dark:text-violet-200" data-testid="bg-collateral-forced-notice">
                담보평가액 {fmt(valuationPreview.mortgage)}원이 시가 {fmt(parseAmount(ownerSplit ? asset.bgMarketValueOwnedPart : asset.bgMarketValueAtTransfer) || 0)}원보다 커서 증여가액이 담보평가액입니다
                (「상속세 및 증여세법」 제66조). 취득가액은 위 산정방식과 관계없이 <b>취득시 기준시가 × 채무비율</b>로 산정하고(「소득세법 시행령」 제159조
                제1항 제1호 괄호), 필요경비는 개산공제입니다.{" "}
                {isMixed
                  ? "취득시 기준시가는 「③ 취득정보」 겸용주택 기준시가의 취득시 값(주택·상가 4부분)을 씁니다. 주택·상가 증여가액은 각 부분에 귀속된 채무에 구분 불분명 채무의 기준시가 비율 몫을 더한 금액으로 봅니다(법령·해석례가 없어 확인 필요)."
                  : asset.assetKind === "general_building"
                  ? "취득시 기준시가는 아래 일반건물 취득 정보의 취득시 토지·건물 기준시가를 씁니다."
                  : ownerSplit ? `취득시 기준시가는 아래 「증여한 ${ownedName}분의 기준시가」 카드에 입력하세요.` : "취득시 기준시가는 「② 양도정보」에 입력하세요."}
                {isCarryover && " 이월과세이므로 당초 증여자의 취득 당시 기준시가도 아래 「이월과세」 칸에 입력하세요."}
                {bgCollateralParenEraUncertain(transferDate) &&
                  " 다만 양도일이 2023.2.28. 전이라 그 당시 괄호에는 담보채권액 평가(「상속세 및 증여세법」 제66조)가 열거되어 있지 않았습니다 — 이 취득가액은 현행 문언대로 계산한 것이라 확인이 필요합니다(결과 화면에서 다시 안내합니다)."}
              </p>
            </ToneCard>
          )}

          {/* K-6/K-7: 매매사례가액·감정가액 입력 (§97①1호나목 · 시행령 §176의2③1·2호) */}
          {/* 한 파트만 증여받은 일반건물 — 양도인 자기 값은 증여받지 않은 파트 칸만(증여받은 파트는 이월과세 박스의 당초 증여자 칸 · ④·⑧과 같은 leaf) */}
          {isBgPresumedMethod(asset.bgAcquisitionMethod) && (!isCarryover || partialGiftedPart !== undefined) && !collateralForced && !preDeemed && !noMethod && (
            <BurdenedGiftPresumedAcquisitionSection
              asset={asset}
              onChange={onChange}
              method={asset.bgAcquisitionMethod}
              fractionalSplit={isFractionalSplit}
              transferDate={transferDate}
              hidePart={partialGiftedPart ?? gbHidePart}
            />
          )}

          {/* K-5: 환산취득가액 안내 (별도 입력 없음 — 취득시 기준시가 재사용) */}
          {collateralForced || preDeemed || noMethod ? null : asset.bgAcquisitionMethod === "converted" && redevPreApprovalAcqMode(asset, isFractionalSplit === true) === "estimated" ? (
            // 재개발 완공 아파트 — 취득가액은 종전 부동산의 취득가액이라 §166③으로 환산한다(일반 환산식이 아니다).
            <div className="rounded border border-amber-300 bg-amber-100/60 p-2 text-caption text-amber-800 dark:text-amber-200 dark:bg-amber-900/40">
              종전 부동산 취득가액 = 평가액 × <Frac top="취득일 기준시가" bottom="관리처분계획 인가일 기준시가" /> (시행령 §166③) × 채무비율.
              아래 재개발·재건축 「⑤ 인가전 분 종전 부동산 취득가액」에서 기준시가를 입력하세요. 개산공제(§163⑥ 3%) 자동 적용.
            </div>
          ) : asset.bgAcquisitionMethod === "converted" && (
            <div className="rounded border border-amber-300 bg-amber-100/60 p-2 text-caption text-amber-800 dark:text-amber-200 dark:bg-amber-900/40">
              환산취득가액 = 양도가액(채무액) × <Frac top="취득시 기준시가" bottom="양도시 기준시가" /> (시행령 §176의2②2호).
              {asset.assetKind === "general_building"
                ? " 아래 일반건물 취득 정보의 취득시 토지·건물 기준시가를 입력하세요."
                : isMixed
                  ? " 겸용주택은 「③ 취득정보 > 겸용주택」의 양도시·취득시 기준시가(주택·상가 4부분)로 계산합니다."
                  : ownerSplit ? ` 아래 「증여한 ${ownedName}분의 기준시가」 카드에서 양도시·취득시 기준시가를 입력하세요.` : " 아래 「② 양도정보」에서 양도시·취득시 기준시가를 입력하세요."}
              {" "}개산공제(§163⑥ 3%) 자동 적용.
            </div>
          )}
        </div>
      )}

      {/*
        K-4 실지취득가액 — **두 경로가 여기로 온다**.

        ① 시가 모드(§60②) + 산정방식 「실지」  ② **조합원입주권**(자산 종류로 고정)

        ②는 §159①1호 A괄호의 열거(상증법 §61①·②·⑤ 및 §66)에 §61③이 **없어서** 괄호가
        발동하지 않기 때문이다 — 평가 모드(기준시가/시가)와 무관하게 취득가액이 실지거래가액이다.
        그래서 이 블록을 「시가 모드」 카드 **밖으로** 뺐다. 안에 두면 기준시가 모드를 고른
        입주권 사용자에게 칸이 뜨지 않아 ⑧이 요구하는 값을 넣을 곳이 없어진다.
      */}
      {/* 의제취득일 전 상속·증여 토지·주택·상가·건물 — 시가·기준시가 모두 이 안내가 산정 기준을 알린다 */}
      <BgPreDeemedNotice asset={asset} />

      {/* 주택·건물 × 토지·건물 취득일 다름 — 파트 평가액·기준시가(설계서 `bg-house-building-split.design.md` §5.2) */}
      <BurdenedGiftHouseSplitCard asset={asset} onChange={onChange} transferDate={transferDate} />
      {/* 토지·건물 소유자 분리 — 증여한 부분의 양도시·취득시 기준시가(단일 기준시가 칸은 숨는다 · 술어 `bgOwnerSplitActive`) */}
      <BurdenedGiftOwnerSplitCard asset={asset} onChange={onChange} transferDate={transferDate} />

      {/* 의제 첫 지분이라도 범위 밖 지분이 있으면 그 지분의 실지취득가액을 여기서 받는다(위 라디오와 같은 판정 · ⑧이 요구 — PR-7b-5) */}
      {((isMarketMode && !collateralForced && (!preDeemed || methodForOtherShares) && !noMethod && (asset.bgAcquisitionMethod === "actual" || readsTransferorGiftValuation)) || isRightToMoveIn) && (
          <div className="rounded-lg border border-amber-300 bg-amber-100/60 p-3 space-y-2 dark:bg-amber-900/40">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                {readsTransferorGiftValuation ? "양도인이 증여받은 때의 상증법 평가액 입력" : isSuccessorRight ? "실지취득가액 — ③ 승계취득 정보에서 입력" : "실지취득가액 입력"}
              </span>
              <LawArticleModal legalBasis="소득세법 §97" label="§97①1호가목" />
            </div>
            {readsTransferorGiftValuation ? (
              <div className="rounded border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 p-2 text-caption text-violet-800 dark:text-violet-200" data-testid="bg-carryover-presumed-transferor-notice">
                이월과세를 적용하지 않는 경우(시나리오 B)의 <b>양도인</b> 취득가액입니다. 양도인은 이 자산을 증여받았으므로 증여일 현재 상증법 평가액이
                취득 당시 실지거래가액으로 간주됩니다(소득세법 시행령 §163⑨) — {partialGiftedPart
                  ? <>증여받은 <b>{partialGiftedPart === "land" ? "토지" : "건물"}</b>만 입력합니다. {partialGiftedPart === "land" ? "건물" : "토지"}은 양도인이 취득한 것이라 {isCarryoverPresumed
                      ? <>위 양도인 {BG_PRESUMED_LABEL[asset.bgAcquisitionMethod as "salesCase" | "appraisal"]} 칸으로 계산하고, 당초 증여자 값은 아래 이월과세 박스에서 증여받은 파트만 받습니다.</>
                      : "양도인 취득 당시 기준시가로 환산합니다."}</>
                  : isCarryoverConverted
                  ? <>환산취득가액은 <b>당초 증여자</b> 기준(아래 이월과세 박스의 당초 증여자 기준시가)으로만 계산합니다.</>
                  : <>매매사례가액·감정가액은 <b>당초 증여자</b> 값만 아래 이월과세 박스에 입력합니다.</>}
              </div>
            ) : (
              <div className="rounded border border-violet-200 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 p-2 text-caption text-violet-800 dark:text-violet-200" data-testid="bg-k4-expense-pointer">
                개산공제(§163⑥ 3%) 미적용 — 실지거래가액 경로이므로 자본적지출·양도비를 필요경비로 공제합니다 (양도분 채무비율 안분).
                금액은 아래 「④ 자본적 지출, 필요경비」에 입력하세요.
              </div>
            )}
            {isSuccessorRight && (
              <div className="rounded border border-fuchsia-200 dark:border-fuchsia-800 bg-fuchsia-50 dark:bg-fuchsia-950/30 p-2 text-caption text-fuchsia-800 dark:text-fuchsia-200" data-testid="bg-successor-right-acq-pointer">
                승계조합원의 취득가액은 <b>③ 「조합원입주권 승계취득 정보」의 승계취득가액 + 취득 후 납입 추가분담금</b>입니다
                (소득세법 §97①1호가목 · 시행령 §159①1호). 인수 채무 비율만큼 안분됩니다. 부담부증여에서는 실지거래가액으로만 계산합니다.
              </div>
            )}
            {isRightToMoveIn && !isSuccessorRight && (
              <div className="rounded border border-fuchsia-200 dark:border-fuchsia-800 bg-fuchsia-50 dark:bg-fuchsia-950/30 p-2 text-caption text-fuchsia-800 dark:text-fuchsia-200">
                조합원입주권의 취득가액은 <b>종전 부동산의 실지취득가액</b>입니다 (소득세법 시행령
                §166①1호 「기존건물과 그 부수토지의 취득가액」 · §97①1호가목). 인수 채무 비율만큼
                안분됩니다. 종전 부동산의 매매사례가액·감정가액은 취득가액으로 쓰지 않습니다 — 시행령 §166③은 취득가액을 확인할 수 없는 경우를
                기준시가 환산식으로 직접 정하고, §166④2호의 매매사례가액·감정가액은 취득가액이 아니라 「기존건물과 그 부수토지의 평가액」 산정에 쓰입니다.
              </div>
            )}
            {asset.assetKind === "general_building" || houseSplit ? (
              <>
                {gbHidePart !== "land" && partialGiftedPart !== "building" && (
                <FieldCard label="토지 실지취득가액">
                  <CurrencyInput label="" hideUnit
                    value={asset.bgActualAcquisitionLand} data-field="bgActualAcquisitionLand"
                    onChange={(v) => onChange({ bgActualAcquisitionLand: v })} />
                </FieldCard>
                )}
                {gbHidePart !== "building" && partialGiftedPart !== "land" && (
                <FieldCard label="건물 실지취득가액">
                  <CurrencyInput label="" hideUnit
                    value={asset.bgActualAcquisitionBuilding} data-field="bgActualAcquisitionBuilding"
                    onChange={(v) => onChange({ bgActualAcquisitionBuilding: v })} />
                </FieldCard>
                )}
              </>
            ) : asset.assetKind === "land" ? (
              <FieldCard label="토지 실지취득가액" hint={bgProvisoKind ? sec163_9Hint(asset.acquisitionCause === "gift" ? "gift" : "inheritance") : undefined}>
                <CurrencyInput label="" hideUnit
                  value={asset.bgActualAcquisitionLand} data-field="bgActualAcquisitionLand"
                  onChange={(v) => onChange({ bgActualAcquisitionLand: v })} />
              </FieldCard>
            ) : isSuccessorRight && !originalShareAcqOnSuccessor ? null : (
              <FieldCard
                hint={
                  originalShareAcqOnSuccessor
                    ? "둘째 이후 원조합원 지분의 계산에 쓰입니다 — 물건 전체 기준으로 입력하면 지분율로 안분됩니다. 이 카드(승계)의 취득가액은 ③ 승계취득 정보의 값입니다."
                    : sec163_9Hint(bgProvisoKind ? (asset.acquisitionCause === "gift" ? "gift" : "inheritance") : bgActualFieldSec163_9Cause(asset))
                }
                label={originalShareAcqOnSuccessor ? "원조합원 지분의 종전 부동산 실지취득가액" : isRightToMoveIn ? "종전 부동산 실지취득가액" : isMixed ? "실지취득가액 — 주택·상가 전체 (토지 포함)" : ownerSplit ? `증여한 ${ownedName}분 실지취득가액` : "실지취득가액 (주택·건물 전체)"}
              >
                <CurrencyInput label="" hideUnit
                  value={asset.bgActualAcquisitionTotal} data-field="bgActualAcquisitionTotal"
                  onChange={(v) => onChange({ bgActualAcquisitionTotal: v })} />
              </FieldCard>
            )}
            {/* 증여자 상속·증여 취득의 취득세 등 부대비용(영 §89①3호) — 실지 A에 더한 뒤 × 채무비율(계획서 inheritance-incidental-closed-paths.plan.md C-3) */}
            {!readsTransferorGiftValuation && !isRightToMoveIn && <InheritanceIncidentalCostField asset={asset} onChange={onChange} burdenedGift />}
            {/* §163⑨ 단서 구간 — ② §164 가액 칸(①은 위 실지 칸 · 계획서 bg-163-9-proviso-post-deemed.plan.md) */}
            {bgProvisoKind && <BgSec163_9ProvisoSection asset={asset} onChange={onChange} transferDate={transferDate} kind={bgProvisoKind} />}
            {/* 자본적지출·양도비는 ④ 한 곳에서만 받는다. 같은 상태를 이 박스도 받으면 ④의 「총 양도비」 비활성·지분·일부 양도 처리를
                건너뛰고, 여기 넣은 값이 총 양도비보다 우선해 ④ 안내와 계산이 갈렸다(`burdened-gift-residuals-o3-o5-o8.plan.md` O-3). */}
          </div>
      )}

      {/* ③-b 이월과세 §97의2 — 「당초 증여자」 취득 당시 값 한 벌 (D-7b) */}
      {isCarryover && (
        <BurdenedGiftCarryoverBlock asset={asset} onChange={onChange} coDonorNeedsStdPrice={coDonorNeedsStdPrice} bundled={isFractionalSplit || isCompanionBundle} transferDate={transferDate} />
      )}

      {/* ④ 증여재산 평가액 — 증여일 현재 기준시가(상증법 §61). 담는 범위는 자산마다 다르다
          (`GIFT_STD_PRICE_FIELD` 참조 — 건물분만 vs 토지 포함).
          시가 모드에서는 평가액이 시가로 통째 대체되어 이 값이 쓰이지 않고(상증법 §60②~④ ·
          `burdened-gift-valuation.ts:134-137`), 토지 자산은 건물이 없다 — 둘 다 숨긴다. */}
      {/* ④′ 증여재산 평가 — 조합원입주권 (상증법 §61③). ④의 단일 칸을 대체한다.
          기준시가 모드에서만: 시가 모드는 §60② 시가가 평가액을 통째로 대체한다. */}
      {!isMarketMode && isRightToMoveIn && (
        <BurdenedGiftRightValuationSection asset={asset} onChange={onChange} />
      )}

      {isMixed && <BurdenedGiftMixedUsePanel asset={asset} transferDate={transferDate} fractionalSplit={isFractionalSplit} />}

      {!isMixed && !isMarketMode && asset.assetKind !== "land" && !isRightToMoveIn && (!ownerSplit || ownerSplitGiftBuilding) && (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 space-y-2 dark:bg-emerald-950/40">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-200 text-micro font-bold text-emerald-800 select-none">
            §61
          </span>
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            증여재산 평가 — 증여일 현재 기준시가
          </p>
          <LawArticleModal legalBasis="상속세및증여세법 §61" label="상증법 §61" />
          {stdPriceLauncher && (
            <div className="ml-auto">
              <BuildingStdPriceModalButton
                buttonLabel="건물 기준시가 계산 (상속·증여)"
                lockedTaxType="inheritance_gift"
                inheritanceGiftKind="gift"
                initialAddress={stdPriceAddress}
                snapshotKey={`bsp-${asset.assetId}-bggift`}
                prefill={{
                  floorArea: stdPriceLauncher.floorArea,
                  landAreaM2: stdPriceLauncher.landAreaM2,
                  // 상증 1시점 공시지가 — 자산 폼 값이 있으면 즉시 채우고, 없으면 모달의
                  // 조회 필드(LandPriceLookupField)로 사용자가 조회한다(dead-end 아님).
                  valuationLandPricePerSqm: stdPriceLauncher.landPricePerSqm,
                  // 증여일 = 양도일. 모달이 eventDate로 받아 상증 평가연도를 도출한다
                  // (`BuildingStdPriceForm.tsx:124-127`).
                  transferDate,
                }}
                // 주입 규칙은 자산마다 반대다 — `compose`가 단일 출처다(합산 여부를 여기서 판단 금지).
                onApply={(v, land) =>
                  onChange({
                    bgGiftBuildingStdPriceAtTransfer: String(stdPriceLauncher.compose(v, land)),
                  })
                }
              />
            </div>
          )}
        </div>
        {stdPriceLauncher?.needsAppurtenantLand && (
          <p className="text-caption text-emerald-700 dark:text-emerald-300">
            이 자산의 증여재산 평가액은 <b>건물 + 부수토지</b> 합계입니다. 계산기에서 부수토지
            면적·개별공시지가를 함께 입력하세요(「상속세 및 증여세법」 제61조 제1항 제1호·제2호).
          </p>
        )}
        <FieldCard
          label={ownerSplitGiftBuilding ? OWNER_SPLIT_GIFT_STD_FIELD.label : (GIFT_STD_PRICE_FIELD[asset.assetKind]?.label ?? "증여일 현재 기준시가")}
          hint={ownerSplitGiftBuilding ? OWNER_SPLIT_GIFT_STD_FIELD.hint : GIFT_STD_PRICE_FIELD[asset.assetKind]?.hint}
          required={bgGiftBuildingStdRequired({ kind: asset.assetKind, transferType: asset.transferType, valuationMode: asset.bgValuationMode, selfOwns: effectiveSelfOwns(asset) })}
        >
          <CurrencyInput
            label=""
            hideUnit
            data-testid="bg-gift-building-std"
            data-field="bgGiftBuildingStdPriceAtTransfer"
            value={asset.bgGiftBuildingStdPriceAtTransfer}
            onChange={(v) => onChange({ bgGiftBuildingStdPriceAtTransfer: v })}
          />
        </FieldCard>
      </div>
      )}

      {/* ⑤ Phase 3 — 증여세 통합 입력 (수증자 정보) */}
      <BurdenedGiftDonorTaxBlock asset={asset} onChange={onChange} transferDate={transferDate} />

      {/* ⑤ Phase 3 후속 — 10년 이내 사전증여 (상증법 §47② 합산) */}
      <BurdenedGiftPriorGiftsBlock asset={asset} onChange={onChange} transferDate={transferDate} />

      {/* ⑥ 양도가액 = 채무액 미리보기 (소령 §159, disabled) */}
      <div className="rounded-lg border border-fuchsia-300 bg-fuchsia-100/70 p-3 space-y-1 dark:bg-fuchsia-900/40">
        <p className="text-xs font-semibold text-fuchsia-900 dark:text-fuchsia-200">자동 계산 미리보기</p>
        <div className="text-xs text-fuchsia-800 space-y-0.5 dark:text-fuchsia-200">
          {/*
            🔴 **축마다 채무의 계산 단위가 다르다** (2026-09-07 대장 재대조).

            · 축 B(지분 분할) — ④ `buildBurdenedGiftInfo`가 채무·보증금·임대료·저당설정액을
              **× 지분율**로 안분한다(§159의 B/C 비율 보존). 총액을 「= 양도가액」이라 적으면
              지분 60%인 사용자에게 실제의 1.67배를 양도가액이라 말하는 것이 된다.
            · 컴패니언 함께 부담부증여 — 지분율이 아니라 **자산가액 비율로 재배분**한다.
              여기서 지분율로 스케일하면 그것대로 틀리므로 금액을 단정하지 않는다.
          */}
          <p>
            인수 채무액{isFractionalSplit ? " (내 지분분 = 양도가액)" : isCompanionBundle ? " (신고 단위 합계)" : isMixed ? " (물건 전체)" : " (= 양도가액)"}:{" "}
            <span className="font-mono tabular-nums font-semibold">
              {fmt(isFractionalSplit ? applyRatio(assumedDebtAmount, ownRatio) : assumedDebtAmount)}원
            </span>
            {isFractionalSplit && ownRatio < 1 && (
              <span className="ml-1 text-fuchsia-700 dark:text-fuchsia-400">
                (입력 총액 {fmt(assumedDebtAmount)} × 지분 {(ownRatio * 100).toFixed(2)}%)
              </span>
            )}
          </p>
          {isCompanionBundle && (
            <p className="text-fuchsia-700 dark:text-fuchsia-400">
              * 함께 부담부증여는 신고 단위 채무를 **자산가액 비율**로 재배분합니다 — 이 자산의
              양도가액은 그 배분 결과이며 위 합계와 다릅니다.
            </p>
          )}
          <p>
            담보평가:{" "}
            <span className="font-mono tabular-nums">{fmt(valuationPreview.mortgage)}원</span>
          </p>
          {/* 시가 모드는 «시가와 담보평가(§66) 중 큰 값» — 임대평가(§61⑤)는 보충적 평가액과만 비교하므로 줄을 내지 않는다(엔진 `rentalEligible`·⑧과 같은 규칙). */}
          {!isMarketMode && (
            <p>
              임대평가:{" "}
              <span className="font-mono tabular-nums">{fmt(valuationPreview.rental)}원</span>
            </p>
          )}
          <p className="text-fuchsia-700 mt-1 dark:text-fuchsia-400">
            {isMarketMode
              ? "* 시가·담보 평가액 중 큰 금액이 증여가액(분모) — 시가로 평가하면 임대평가(상증법 §61⑤)는 비교하지 않습니다. 이 분모로 양도가·취득가를 자동 산정."
              : "* 보충적·담보·임대 평가액 중 가장 큰 금액이 증여가액(분모) — 이 분모로 양도가·취득가를 자동 산정."}
          </p>
        </div>
      </div>
    </div>
  );
}
