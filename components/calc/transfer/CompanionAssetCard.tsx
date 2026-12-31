"use client";

/**
 * CompanionAssetCard — 자산 1건 입력 카드 (오케스트레이터).
 *
 * 점진적 노출(progressive disclosure): 진입 시 전부 접힘 + 5개 접기 섹션
 * (① 기본 / ② 양도 / ③ 취득 / ④ 필요경비 / ⑤ 기타특례). 섹션 본문은 asset-sections/*.
 * 계획: docs/00-pm/transfer-asset-input-progressive-disclosure.plan.md
 *
 * 보존 contract:
 *  - 루트 div `data-asset-card-index`(C1 — TransferTaxCalculator.scrollToAssetCard 타깃)·`scroll-mt-24`·조건부 tone.
 *  - errorMessage·dateOrderWarning 배너는 아코디언 위 항상 노출.
 *  - 검증 오류 시 5개 전부 forceOpen(H2 — ValidationIssue에 section 키 없음).
 *  - assetKind 특수종류·겸용 토글 ON 시 ③ 자동 펼침(G7 — onChange 핸들러 로컬 setState, useEffect 아님).
 */
import type { RentalResidenceRequirementFacts } from "@/lib/calc/rental-residence-requirement-status";
import type { MergeRentalState } from "@/lib/calc/merge-rental-carveout-form";
import { bgPreDeemedShareJudgmentFields } from "@/lib/calc/bg-pre-deemed-shares";
import { bgShareCardJudgmentFields } from "@/lib/calc/bg-pre-deemed-shares";
import { bgRtmiShareJudgmentFields } from "@/lib/calc/bg-rtmi-std-acq";
import { useMemo, useRef, useState } from "react";

import type { AssetForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUnifiedRateBadge } from "./CompanionAssetCardNewConstruction";
import { getAssetDateOrderError } from "@/lib/calc/transfer-tax-validate-asset";
import { soleSplitRightJudgmentFacts } from "@/lib/calc/sole-split-right-judgment-facts";
import { BurdenedGiftTrancheBasisBlock } from "./BurdenedGiftTrancheBasisBlock";
import { commercialShareObjectFieldsOf } from "@/lib/calc/commercial-share-object-fields";
import { mixedUseShareObjectFieldsOf } from "@/lib/calc/mixed-use-share-object-fields";
import type { BundledSaleMode } from "./CompanionSaleModeBlock";
import { ASSET_KIND_LABELS } from "./asset-labels";
import { summarizeAssetSections } from "./asset-section-summary";
import { AssetSection } from "./AssetSection";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { AssetSectionBasic } from "./asset-sections/AssetSectionBasic";
import { AssetSectionTransfer } from "./asset-sections/AssetSectionTransfer";
import { AssetSectionAcquisition } from "./asset-sections/AssetSectionAcquisition";
import type { AssetSplitMode } from "./OwnershipRatioInput";
import { AssetSectionExpense } from "./asset-sections/AssetSectionExpense";
import { AssetSectionExtras } from "./asset-sections/AssetSectionExtras";
import { shareRedevRightsValueMismatch } from "@/lib/calc/axis-b-redev-rights-value";

/** ③ 취득정보를 자동으로 펼치게 하는 assetKind (전용 블록이 ③에 나타나는 종류) */
const ACQUISITION_AUTO_OPEN_KINDS = new Set<AssetForm["assetKind"]>([
  "commercial_building",
  "general_building",
  "redevelopment_apt",
]);

interface Props {
  index: number;
  asset: AssetForm;
  bundledSaleMode: BundledSaleMode;
  onChange: (patch: Partial<AssetForm>) => void;
  /** undefined이면 삭제 버튼을 숨김 (1건일 때) */
  onRemove?: () => void;
  /** 단일 자산 모드: 양도가액 레이블·힌트를 §166⑥ 없이 단순화 */
  singleMode?: boolean;
  /** 양도일 (공시가격 기준연도 자동 계산용 + ① 기본정보 양도일 위젯) */
  transferDate?: string;
  /** 폼-전역 신고일 (① 기본정보 신고일 위젯 — 첫 자산만) */
  filingDate?: string;
  /** 신고기한 초과 여부 (Step1 산출 — 양도일 warning) */
  filingOverdue?: boolean;
  /** 기한 경과 안내 뒷부분 — 가산세 상태대로 (Step1 산출) */
  filingOverdueNote?: string;
  /** 신고기한 문자열 (Step1 산출 — warning·hint 표시) */
  filingDeadline?: string;
  /** 첫 자산(index 0)일 때 양도일·신고일 입력란 노출 + ① 자동 펼침 */
  showFormDates?: boolean;
  /** 폼-전역 패치 (양도일·신고일 write — handleFormChange 경유) */
  onFormChange?: (patch: Partial<TransferFormData>) => void;
  /** 증환지 증가분 등 자산 자동 추가 콜백 */
  onAddAsset?: (patch: Partial<AssetForm>) => void;
  hasIncrementAsset?: boolean;
  /** 폼-수준 총 양도가액 — 지분 모드 시 ratio×total 자동 계산용 */
  contractTotalPrice?: string;
  /** 폼-수준 총 양도비 — 자산별 자동 안분 표시용 */
  totalTransferExpense?: string;
  /** 사례 28 — 주된 자산 정보 (부수토지 일체과세 자동 분기 배지 표시용). */
  primaryAsset?: AssetForm;
  /** #17 후속(K1) — 배율 한도 공유 면적(`appurtenantLimitShareOfAssets`) — 일체과세 배지용. */
  appurtenantLimitShare?: { houseLandAreaM2?: number; appurtenantCardsAreaM2?: number };
  /** 1세대1주택 + householdHousingCount === 1 충족 여부 (form-전역, 사례 45). */
  isOneHouseSingle?: boolean;
  /**
   * 판정 메뉴에서 사실을 넘겨받은 적이 있는가 (`hasJudgmentProvenance`) — P6-c-5.
   * 자산 카드 안의 두 안내 문구가 「가라」/「선언이 없다」를 가른다.
   */
  judgmentLoaded?: boolean;
  /** §155⑳ 카드 거주요건 표시용 — 폼-전역 저장값·법정동코드 폴백(G1-13). 주소가 있으면 카드가 주소 판정을 쓴다. */
  wasRegulatedAtAcquisition?: boolean;
  formRegionCode?: string;
  /** §155④⑤ × ⑳ 상대 쪽 임대 — `AssetSectionExtras`로 넘긴다 */
  mergeRental?: MergeRentalState;
  /** §155⑳ 카드 거주·보유 표시용 폼 사실 — `AssetSectionExtras`로 넘긴다 */
  rentalResidenceFacts?: Pick<RentalResidenceRequirementFacts, "winWinResidenceExempt" | "provisoReason" | "provisoScope">;
  /** 폼-전역 조정대상지역 취득 여부 — 입주권 §⑥ 거주요건 경고 게이트 (U1-03) */
  /** 검증 실패 메시지 — 이 자산 카드에 해당하는 오류. 상단 인라인 배너 + 테두리 강조 + 전체 펼침. */
  errorMessage?: string;
  /** 자산 분할 모드 (Step1 단일 소스) — ③ 토글 B로 전달 */
  splitMode: AssetSplitMode;
  /** SR1225-28 — 첫 자산이고 함께 양도 주택부수토지 카드가 있다(재개발 완공 아파트의 정착면적·소재지 구분 칸을 연다) */
  hasAppurtenantCard?: boolean;
  /** 토글 B(지분분할) on/off 핸들러 — Step1 정의 */
  onFractionalToggle: (yes: boolean) => void;
  /** 형제 자산 존재(assets.length>1) — 토글 B OFF Dialog 조건 */
  hasSiblings: boolean;
  /** 지분 분할(축 B) 주 자산 카드에만 — 전 지분. 일반건물 최초공시 토글의 노출 축(`GeneralBuildingBlock.fractionalShares`). */
  gbFractionalShares?: readonly AssetForm[];
  /** 함께 양도 묶음 안 겸용 부담부증여 — 재배분 채무(`debt`)를 귀속 카드로 넘긴다. 묶음 밖·겸용 아님은 undefined. */
  mixedBgBundle?: { debt: number | undefined };
  /** 주 자산 양도시 기준시가 총액이 일괄양도 안분 키인가(`bundleTransferStdIsApportionKey`) — ③ 소유자 분리 매매 환산 건물의 총액 칸을 가른다(V-6). 기본 false. */
  transferStdIsApportionKey?: boolean;
}

const SECTION_CHIPS = [
  { num: 1 as const, name: "기본" },
  { num: 2 as const, name: "양도" },
  { num: 3 as const, name: "취득" },
  { num: 4 as const, name: "경비" },
  { num: 5 as const, name: "특례" },
];

export function CompanionAssetCard({
  index,
  asset,
  bundledSaleMode,
  onChange,
  onRemove,
  singleMode,
  transferDate,
  filingDate,
  filingOverdue,
  filingOverdueNote,
  filingDeadline,
  showFormDates,
  onFormChange,
  onAddAsset,
  hasIncrementAsset,
  contractTotalPrice,
  totalTransferExpense,
  primaryAsset,
  appurtenantLimitShare,
  isOneHouseSingle,
  judgmentLoaded,
  wasRegulatedAtAcquisition,
  formRegionCode,
  mergeRental,
  rentalResidenceFacts,
  errorMessage,
  splitMode,
  hasAppurtenantCard,
  onFractionalToggle,
  hasSiblings,
  gbFractionalShares,
  mixedBgBundle,
  transferStdIsApportionKey,
}: Props) {
  const isMultiBundled = !singleMode && bundledSaleMode !== undefined;
  // 위치로 판정한다 — 저장 필드 `isPrimaryForHouseholdFlags`는 첫 자산 삭제·옛 저장분에서 어긋날 수 있다(같은 카드의 `isFirst`와 같은 축).
  const isPrimary = index === 0;
  // 지분 모드 companion(자산2+): ① 기본정보·② 양도정보는 같은 물건·같은 양도 사건이라 자산1과
  // 동일 → 숨김(자산1에서 1회 입력·엔진 mergePrimaryBasic 병합). 자산1(index 0)은 항상 노출.
  // ⚠️ 입주권의 「조합원 유형」은 ①에 있지만 지분마다 다를 수 있어 ③ 취득정보에 같은 컴포넌트가 뜬다(`AssetSectionAcquisition` — `SuccessorRightTypeToggle`).
  const hideInheritedSections = splitMode === "fractional" && index > 0;

  /**
   * ③ 취득정보가 읽는 자산 — 지분 companion은 **`assetKind`만** primary값으로 덮는다.
   * ④ 필요경비도 같은 값을 읽는다 — ⑧은 병합 자산(첫 카드 자산 종류)으로 막는데 ④가 저장값 «주택»을 읽으면
   * 재개발 지분 옛 칸이 숨은 채 막히고 안내도 빠졌다(계획서 `axis-b-share-expense-section-kind.plan.md` Q-1 a).
   *
   * 🔴 지분 sibling은 `makeDefaultAsset`로 생성돼 `assetKind`가 **"housing"**이다
   *    (`Step1.tsx` `handleFractionalToggle` → `calc-wizard-asset-factory.ts`).
   *    ①을 숨기니 사용자가 고칠 수도 없고, ③의 자산종류 게이트
   *    (`AssetSectionAcquisition.tsx` — `GeneralBuildingBlock` 등)가 **통째로 렌더되지 않는다**
   *    ⇒ 취득시 기준시가 입력 경로가 사라져 배관을 다 고쳐도 세액이 안 변한다
   *    (메모리 `feedback_ui_gate_removes_sole_input_path`).
   *
   * ⚠️ **`assetKind` 하나만** 덮는다. 병합 자산 전체를 넘기면 ③의 `onChange`가 물건-수준 값을
   *    지분 카드에서 편집하는 경로를 열어 primary와 갈라진다(설계 D4-2 ㉯).
   *    API·validate 쪽 동일 규칙은 `mergePrimaryBasic`이 담당한다 — **같은 축**이다.
   *
   * 예외 — 조합원입주권 §89①4호 판정 선언 6필드도 덮는다(`soleSplitRightJudgmentFacts`). 판정 메뉴만 받는 값이라
   *    계산기에는 편집 위젯이 없고(읽기 전용 요약만), ④가 같은 함수로 첫 카드 값을 보낸다 — 덮지 않으면 이 카드의
   *    요약이 엔진이 쓰지 않는 빈 값을 보여 준다.
   */
  /** 축 B 둘째 이후 원조합원 지분 — 권리가액(§166④1호 · 물건 전체)이 첫 카드 권리가액과 다르면 그 값(⑤ 경고 전용). */
  const firstCardRedevRightsValue =
    hideInheritedSections && primaryAsset ? shareRedevRightsValueMismatch(asset, primaryAsset) : undefined;
  const acquisitionAsset = useMemo(
    () =>
      hideInheritedSections && primaryAsset
        ? {
            ...asset,
            assetKind: primaryAsset.assetKind,
            ...soleSplitRightJudgmentFacts(asset, primaryAsset),
            // 의제취득일 전 상속·증여 지분 — ③ 술어가 병합 자산과 같게 판정하도록 양도 형태·부담부증여 평가 값(②에서만 편집)을 준다(PR-7b-5 D-3)
            ...bgPreDeemedShareJudgmentFields(asset, primaryAsset),
            // 부담부증여 지분(주택 · 토지 · 상가 · 건물) — ③이 ④ · ⑧과 같은 양도 형태로 판정한다. 저장값 「일반 양도」면 계산에 쓰이지 않는 일반 취득가액 칸이 떴다(D-3c)
            ...bgShareCardJudgmentFields(asset, primaryAsset),
            // 승계 입주권 지분 — 담보·임대 승(괄호 열거 시기)이면 이 카드도 취득시 기준시가 2칸을 입력한다(X-3). 승자·시기는 첫 카드 병합값으로 판정한다.
            ...bgRtmiShareJudgmentFields(asset, primaryAsset),
            // 상가 지분 — 물건 단위 칸(면적 · 용도지역 · 양도시 가격)은 자산 1 값이다(④ · ⑧ 병합과 같은 목록). 지분 카드는 그 칸을 입력받지 않고,
            // 미리보기 · 연면적 표시만 이 값으로 계산한다. 취득 쪽 칸은 이 카드 값 그대로다(`commercial-share-object-fields.ts`).
            // 소재지도 같은 물건이다 — 지분 카드에는 ① 기본정보(소재지 칸)가 없어, 자산 1 소재지로 호별 고시가 · 공시지가를 조회한다(④도 소재지를 병합한다).
            ...(primaryAsset.assetKind === "commercial_building"
              ? { ...commercialShareObjectFieldsOf(primaryAsset), addressPnu: primaryAsset.addressPnu, addressJibun: primaryAsset.addressJibun, addressRoad: primaryAsset.addressRoad }
              : {}),
            // 겸용주택 지분 — 겸용 여부 · 면적 · 용도지역 · 양도시 기준시가는 자산 1 값이다(④ · ⑧ 병합과 같은 목록 — `mixed-use-share-object-fields.ts`).
            // 이 값이 없으면 ③의 겸용 패널이 뜨지 않아 취득시 기준시가 칸이 없고, ④는 이 지분을 일반 주택으로 보냈다(V-0). 소재지는 공시지가 조회용(상가와 같다).
            ...(primaryAsset.assetKind === "housing" && primaryAsset.isMixedUseHouse
              ? { ...mixedUseShareObjectFieldsOf(primaryAsset), addressPnu: primaryAsset.addressPnu, addressJibun: primaryAsset.addressJibun, addressRoad: primaryAsset.addressRoad }
              : {}),
          }
        : asset,
    [hideInheritedSections, primaryAsset, asset],
  );
  /**
   * 카드 제목의 자산종류 — 지분 companion은 **primary값**으로 표시한다.
   *
   * 지분 sibling은 `makeDefaultAsset`로 생성돼 저장값이 "housing"이다. ③은 주입값으로
   * 올바르게 렌더되는데(아래 `acquisitionAsset`) 제목만 「자산 2 — 주택」으로 남아
   * **같은 카드가 두 자산종류를 말하는** 상태가 됐다(2026-08-10 스크린샷 실측).
   */
  const kindLabelSource =
    splitMode === "fractional" && index > 0 && primaryAsset
      ? primaryAsset.assetKind
      : asset.assetKind;
  const kindLabel = ASSET_KIND_LABELS[kindLabelSource] ?? kindLabelSource;
  const isNewConstruction = asset.acquisitionCause === "newConstruction";

  // 부수토지 일체과세 자동 분기 배지 (useEffect 금지 — useMemo 훅) / 날짜 순서 실시간 경고
  const showUnifiedBadge = useUnifiedRateBadge(asset, primaryAsset, transferDate, appurtenantLimitShare);
  const dateOrderWarning = getAssetDateOrderError(asset, transferDate);

  // 섹션 요약(라벨 전용·금액 없음) — store 미러링 없음, useMemo
  const summary = useMemo(
    () =>
      // 축 B 지분 카드는 ③ 섹션이 렌더하는 값(`acquisitionAsset` — 첫 카드 자산 종류)으로 요약한다 — 저장값 «주택»으로 요약하면
      // ③ 칩 라벨이 갈리고 토지·분양권 지분 카드에 내용 없는 ⑤ 「장기임대 거주주택 특례」 섹션이 떴다.
      summarizeAssetSections(acquisitionAsset, {
        totalTransferExpense,
        bundledSaleMode,
        isFractionalSplit: splitMode === "fractional",
        transferDate,
        assetIndex: index,
      }),
    [acquisitionAsset, totalTransferExpense, bundledSaleMode, splitMode, transferDate, index],
  );

  // 접기 상태 — 첫 자산(양도일·신고일 호스트)은 ① 자동 펼침, 그 외 전부 접힘.
  // 진입 즉시 활성(클릭·useEffect 지연 없음) — 양도일은 필수·최우선 입력값이고
  // E2E는 양도일 fill을 섹션 expand보다 먼저 실행한다.
  const [open, setOpen] = useState<Record<number, boolean>>(showFormDates ? { 1: true } : {});
  const forceOpenAll = !!errorMessage; // 검증 오류 시 5개 전부 펼침 (H2)
  // 오류가 풀려도 펼친 채 둔다 — 입력하던 칸이 답하자마자 접히거나 위 섹션이 접혀 밀린다. 렌더 중 상태 조정(useEffect 아님).
  const [wasForceOpen, setWasForceOpen] = useState(forceOpenAll);
  if (wasForceOpen !== forceOpenAll) {
    setWasForceOpen(forceOpenAll);
    if (!forceOpenAll) setOpen({ 1: true, 2: true, 3: true, 4: true, 5: true });
  }
  const cardRef = useRef<HTMLDivElement>(null);

  function toggleSection(num: number) {
    setOpen((o) => ({ ...o, [num]: !o[num] }));
  }

  // 칩 클릭 — 아코디언: 해당 섹션만 펼치고 나머지는 접기 + 스크롤 + 헤더 포커스(a11y).
  // (섹션 헤더 클릭 toggleSection은 독립 토글 유지 — 칩만 배타적 이동)
  function jumpToSection(num: number) {
    setOpen({ [num]: true });
    requestAnimationFrame(() => {
      const header = cardRef.current?.querySelector<HTMLElement>(
        `[data-asset-section="${num}"] > button`,
      );
      header?.scrollIntoView({ behavior: "smooth", block: "start" });
      header?.focus();
    });
  }

  // 자동 노출(G7) — assetKind 특수종류·겸용 토글 ON 시 ③ 자동 펼침. onChange 래퍼(useEffect 아님).
  function handleBasicChange(patch: Partial<AssetForm>) {
    if (
      (patch.assetKind && ACQUISITION_AUTO_OPEN_KINDS.has(patch.assetKind)) ||
      patch.isMixedUseHouse === true
    ) {
      setOpen((o) => ({ ...o, 3: true }));
    }
    onChange(patch);
  }

  const status = (filled: boolean): "filled" | "empty" => (filled ? "filled" : "empty");

  // 칩 status lookup (섹션 번호 → 요약). ⑤는 미적용 시 null → 칩 미표시.
  const summaryByNum: Record<number, { filled: boolean } | null> = {
    1: summary.basic,
    2: summary.transfer,
    3: summary.acquisition,
    4: summary.expense,
    5: summary.extras,
  };

  return (
    <div
      ref={cardRef}
      data-asset-card-index={index}
      className={cn(
        "border rounded-lg py-4 px-2 sm:px-4 space-y-3 scroll-mt-24",
        errorMessage
          ? "border-destructive ring-1 ring-destructive/30 bg-destructive/[0.03]"
          : isPrimary ? "bg-background border-primary/30" : "bg-muted/30",
      )}
    >
      {errorMessage && (
        <p className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
          {errorMessage}
        </p>
      )}
      {/* 실시간 날짜 순서 경고 — 차단 배너(errorMessage)와 중복 시 차단 배너 우선 */}
      {dateOrderWarning && !errorMessage && (
        <p className="rounded-md border border-amber-300 bg-amber-50/80 px-3 py-2 text-xs font-medium text-amber-800 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
          {dateOrderWarning} 날짜를 확인해 주세요.
        </p>
      )}

      {/* 헤더 — 자산 번호·종류·배지·삭제 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm">
            자산 {index + 1} — {kindLabel}
          </span>
          {isPrimary && (
            <span className="inline-flex rounded bg-primary/10 px-2 py-0.5 text-micro text-primary font-medium">
              주 자산
            </span>
          )}
          {bundledSaleMode === "actual" && (
            <span className="inline-flex rounded bg-amber-100 px-2 py-0.5 text-micro text-amber-700">
              계약서 가액
            </span>
          )}
          {showUnifiedBadge && (
            <span className="inline-flex rounded bg-amber-100 border border-amber-300 px-2 py-0.5 text-micro text-amber-800">
              주택·부수토지 일체과세 자동 적용 중 (§104①2호·영 §167의5, 재산세제과-1354)
            </span>
          )}
        </div>
        {onRemove && (
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive hover:text-destructive"
            onClick={onRemove}
          >
            삭제
          </Button>
        )}
      </div>

      {/* 점프 인덱스 칩바 (비-sticky, flex-wrap — 모바일 줄바꿈) */}
      <div className="flex flex-wrap gap-1.5">
        {SECTION_CHIPS.map((chip) => {
          const sec = summaryByNum[chip.num];
          if (chip.num === 5 && !sec) return null;
          // 지분 모드 companion: ① 기본정보·② 양도정보 섹션 미렌더 → 칩도 제외(죽은 칩·no-op jump 방지).
          if ((chip.num === 1 || chip.num === 2) && hideInheritedSections) return null;
          const filled = !!sec?.filled;
          return (
            <button
              key={chip.num}
              type="button"
              onClick={() => jumpToSection(chip.num)}
              className="inline-flex min-w-[8rem] items-center justify-center gap-1 rounded-md border border-border bg-background px-3 py-1.5 text-xs font-bold text-muted-foreground hover:bg-muted"
            >
              <span className="font-bold text-foreground">{chip.num}</span>
              {chip.name}
              <span className={filled ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"} aria-hidden>
                {filled ? "✓" : "○"}
              </span>
            </button>
          );
        })}
      </div>

      {/* ①·② — 지분 모드 companion(자산2+)은 자산1과 동일하므로 숨기고 안내배너로 대체.
          자산1(index 0)은 showFormDates=false가 아니어서 자동펼침·양도일 위젯 정상. */}
      {hideInheritedSections ? (
        <ToneCard tone="sky">
          <p
            data-testid="fractional-basic-inherited-notice"
            className="text-xs text-sky-800 dark:text-sky-200"
          >
            자산종류·소재지·면적·양도정보는 자산 1과 동일하게 적용됩니다. 양도가액은 총양도가 × 지분율로 자동 계산됩니다.
          </p>
        </ToneCard>
      ) : null}
      {hideInheritedSections ? (
        <BurdenedGiftTrancheBasisBlock asset={asset} primaryAsset={primaryAsset} onChange={onChange} transferDate={transferDate} />
      ) : (
        <AssetSection
          num={1}
          title="기본정보"
          tone="sky"
          summary={summary.basic.label}
          status={status(summary.basic.filled)}
          open={!!open[1]}
          onToggle={() => toggleSection(1)}
          forceOpen={forceOpenAll}
        >
          <AssetSectionBasic
            asset={asset}
            onChange={handleBasicChange}
            isMultiBundled={isMultiBundled}
            onAddAsset={onAddAsset}
            hasIncrementAsset={hasIncrementAsset}
            showFormDates={showFormDates}
            transferDate={transferDate}
            filingDate={filingDate}
            filingOverdue={filingOverdue}
            filingOverdueNote={filingOverdueNote}
            filingDeadline={filingDeadline}
            onFormChange={onFormChange}
            isFirst={index === 0}
            splitMode={splitMode}
            hasAppurtenantCard={hasAppurtenantCard}
          />
        </AssetSection>
      )}

      {/* ② 양도정보 — 지분 모드 companion은 자산1과 동일(같은 양도 사건)하므로 숨김.
          양도 형태·양도가액은 자산1에서 입력, 엔진은 mergePrimaryBasic로 transferType·transferCause 병합. */}
      {!hideInheritedSections && (
        <AssetSection
          num={2}
          title="양도정보"
          tone="emerald"
          summary={summary.transfer.label}
          status={status(summary.transfer.filled)}
          open={!!open[2]}
          onToggle={() => toggleSection(2)}
          forceOpen={forceOpenAll}
        >
          <AssetSectionTransfer
            asset={asset}
            onChange={onChange}
            singleMode={singleMode}
            bundledSaleMode={bundledSaleMode}
            transferDate={transferDate}
            contractTotalPrice={contractTotalPrice}
            primaryAsset={primaryAsset}
            isFractionalSplit={splitMode === "fractional"}
            isCompanionBundle={splitMode === "companion"}
            mixedBgBundle={mixedBgBundle}
            isSingleAsset={!hasSiblings}
            isPrimary={index === 0}
            fractionalShares={gbFractionalShares}
          />
        </AssetSection>
      )}

      {/* ③ 취득정보 */}
      <AssetSection
        num={3}
        title="취득정보"
        tone="amber"
        summary={summary.acquisition.label}
        status={status(summary.acquisition.filled)}
        open={!!open[3]}
        onToggle={() => toggleSection(3)}
        forceOpen={forceOpenAll}
      >
        <AssetSectionAcquisition
          asset={acquisitionAsset}
          onChange={onChange}
          transferDate={transferDate}
          isNewConstruction={isNewConstruction}
          isPrimary={isPrimary}
          isOneHouseSingle={isOneHouseSingle}
          judgmentLoaded={judgmentLoaded}
          splitMode={splitMode}
          onFractionalToggle={onFractionalToggle}
          isFirst={index === 0}
          hasSiblings={hasSiblings}
          gbFractionalShares={gbFractionalShares}
          firstCardRedevRightsValue={firstCardRedevRightsValue}
          transferStdIsApportionKey={transferStdIsApportionKey}
        />
      </AssetSection>

      {/**
       * ④ 필요경비.
       *
       * 🔴 **겸용주택 숨김 게이트 해제**(2026-08-07 W-3). 종전 주석은 「겸용 엔진이
       *    capex/transferExpense를 소비하지 않음」이었고 그때는 사실이었다. 이제 소비한다 —
       *    엔진이 「소득세법」 제100조 제2항 **후문**으로 주택분↔상가분에 안분한다
       *    (`resolvePartNecessaryExpense`).
       *
       * 🔑 **파트별 칸과 공존한다.** 취득정보 ③의 「주택분/상가분 실제 필요경비」는
       *    **사용자가 직접 나눠** 넣는 값이라 안분하지 않고 그 파트에서 우선한다.
       *    여기 두 칸은 **나눌 수 없는 공통 지출**용이다 — 후문이 안분하라는 것은
       *    「**공통되는**」 것뿐이다.
       */}
      <AssetSection
          num={4}
          title="자본적 지출, 필요경비"
          tone="slate"
          summary={summary.expense.label}
          status={status(summary.expense.filled)}
          open={!!open[4]}
          onToggle={() => toggleSection(4)}
          forceOpen={forceOpenAll}
        >
          <AssetSectionExpense
            asset={acquisitionAsset}
            onChange={onChange}
            isSingleAsset={!hasSiblings}
            isNonPrimaryAsset={!isPrimary}
            isFractionalSplit={splitMode === "fractional"}
            transferDate={transferDate}
            totalTransferExpense={totalTransferExpense}
          />
        </AssetSection>

      {/* ⑤ 기타 특례 — 적용 자산일 때만 노출 */}
      {summary.extras && (
        <AssetSection
          num={5}
          title="기타 특례"
          tone="violet"
          summary={summary.extras.label}
          status={status(summary.extras.filled)}
          open={!!open[5]}
          onToggle={() => toggleSection(5)}
          forceOpen={forceOpenAll}
        >
          <AssetSectionExtras asset={asset} mergeRental={mergeRental} rentalResidenceFacts={rentalResidenceFacts} assetIndex={index} judgmentLoaded={judgmentLoaded} onChange={onChange} transferDate={transferDate} wasRegulatedAtAcquisition={wasRegulatedAtAcquisition} formRegionCode={formRegionCode} />
        </AssetSection>
      )}

      {/* 감면은 Step 5(감면·공제)에서 자산별로 선택합니다 */}
    </div>
  );
}
