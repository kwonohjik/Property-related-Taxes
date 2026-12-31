"use client";

/**
 * EstateCommonAttributesSection — 자산 카드 공통속성 4블록
 *
 * 상장주식·비상장주식(간편/정식 모드 무관) 모두 평가 방식과 무관하게
 * 상속세 모드에서 카드 하단에 단일 노출.
 *
 * 포함 블록:
 *   1. 영농상속 자산 분류 (FarmingCategorySection)
 *   2. 가업상속 자산 분류 (FamilyBusinessCategorySection)
 *   3. 법인 사업무관자산 차감 (CorporateNonBusinessAssetsSection)
 *   4. §22 금융재산공제 (FinancialDeductionChip)
 *   5. hidden_expandable 펼침 영역
 *   6. 협의분할 (HeirAllocationToggleSection) — heirs 있을 때만
 *
 * 사용처:
 *   - StockValuationForm.tsx: ListedStockEditor, UnlistedStockCard
 *
 * 공용화 제약:
 *   - mode === "gift" 또는 heirs 없으면 협의분할 비노출 (C-6/C-7)
 *   - visibility는 resolveAssetToggleVisibility(item)으로 내부에서 도출
 *   - hidden_expandable 패턴은 기존 ListedStockEditor 로직 그대로 보존
 *
 * 정책:
 *   [[feedback_tailwind_static_tone_mapping]] — dynamic class 금지
 *   [[feedback_three_state_optional_mode_toggle]] — 공통속성은 모드와 무관하게 단일 노출
 */

import { useMemo, useState } from "react";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import { EstateStockChipsHeader } from "@/components/calc/inheritance/EstateStockChipsHeader";
import { FarmingCategorySection } from "@/components/calc/inheritance/FarmingCategorySection";
import { FamilyBusinessCategorySection } from "@/components/calc/inheritance/FamilyBusinessCategorySection";
import { CorporateBusinessAssetsList } from "./CorporateBusinessAssetsList";
import { CorporateNonBusinessAssetsSection } from "@/components/calc/inheritance/CorporateNonBusinessAssetsSection";
import { FinancialDeductionChip } from "@/components/calc/inheritance/FinancialDeductionChip";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { HeirAllocationToggleSection } from "@/components/calc/inheritance/HeirAllocationToggleSection";
import { MajorShareholderStockToggle } from "@/components/calc/inheritance/unlisted-stock-v2/MajorShareholderStockToggle";
import {
  HintBadge,
  getFamilyBusinessHint,
  getFinancialDeductionHint,
} from "@/components/calc/inheritance/AssetToggleHints";
import {
  countHiddenExpandable,
  resolveAssetToggleVisibility,
} from "@/lib/calc/asset-toggle-visibility";
import { shouldShowMajorShareholderChip } from "@/lib/calc/stock-valuation";
import { resolveSection22MajorShareholder } from "@/lib/calc/financial-deduction-resolver";
import {
  STOCK_CATEGORY_ICONS,
  STOCK_CATEGORY_LABELS,
  type StockCategory,
} from "@/components/calc/inheritance/stock/stock-category-meta";
import { Section22MajorShareholderQuestion } from "@/components/calc/inheritance/Section22MajorShareholderQuestion";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

// 카테고리 라벨·아이콘은 stock-category-meta 단일 출처 import (PR-E 로컬 매핑 추출).

// ============================================================
// Props
// ============================================================

export interface EstateCommonAttributesSectionProps {
  item: EstateItem;
  onUpdate: (updated: EstateItem) => void;
  /** "inheritance" 시 4블록 전체 노출. "gift" 시 전체 비노출 (C-6/C-7) */
  mode: "inheritance" | "gift";
  /** 협의분할 후보 상속인 목록 — 없으면 협의분할 섹션 비노출 */
  heirs?: Heir[];
  /**
   * 협의분할 effectiveValuation — 선택 모드에 따른 현재 평가액
   * (상장: 평균가×주식수, 비상장 간편: perShareFinalValue×ownedShares,
   *  비상장 정식: evaluateUnlistedStockV2().totalValuation)
   */
  effectiveValuation: number;
  /**
   * 상속개시일 — 다용도:
   *   (1) 법인 과다현금 비율·제외 단서 시기 판정 (CorporateNonBusinessAssetsSection, PR-3-b)
   *   (2) FarmingCategorySection §16⑤1호 2년 요건 자동판정 배지 (D-4, 미전달 시 수동 fallback)
   */
  deathDate?: string;
}

// ============================================================
// 컴포넌트
// ============================================================

export function EstateCommonAttributesSection({
  item,
  onUpdate,
  mode,
  heirs,
  effectiveValuation,
  deathDate,
}: EstateCommonAttributesSectionProps) {
  // gift 모드이면 전체 비노출 (C-6/C-7)
  if (mode !== "inheritance") return null;

  return (
    <EstateCommonAttributesSectionInner
      item={item}
      onUpdate={onUpdate}
      heirs={heirs}
      effectiveValuation={effectiveValuation}
      deathDate={deathDate}
    />
  );
}

// 내부 컴포넌트 (hooks 사용을 위해 조건부 early return 분리)
interface InnerProps {
  item: EstateItem;
  onUpdate: (updated: EstateItem) => void;
  heirs?: Heir[];
  effectiveValuation: number;
  deathDate?: string;
}

function EstateCommonAttributesSectionInner({
  item,
  onUpdate,
  heirs,
  effectiveValuation,
  deathDate,
}: InnerProps) {
  const visibility = useMemo(() => resolveAssetToggleVisibility(item), [item]);
  const hiddenExpandableCount = countHiddenExpandable(visibility);
  const [showExpanded, setShowExpanded] = useState(false);

  // §22② 최대주주 토글·칩 표시 조건 — shouldShowMajorShareholderChip 단일 출처 (D-3, F-1).
  //   상장: 항상 / 비상장 simple(V1): 표시 / 비상장 formal(V2): skip(V2Card 내부 토글 담당 S-4).
  const showSection22Toggle = shouldShowMajorShareholderChip(item);
  const showMajorShareholderChip = showSection22Toggle;

  return (
    <>
      {/* PR-E: 상단 헤더 칩 (chip-major-shareholder + ⚙️ 옵션) — 빠른 토글 진입점 */}
      <EstateStockChipsHeader
        item={item}
        onUpdate={onUpdate}
        heirs={heirs}
        effectiveValuation={effectiveValuation}
        showMajorShareholderChip={showMajorShareholderChip}
        icon={STOCK_CATEGORY_ICONS[item.category as StockCategory] ?? "📊"}
        categoryLabel={STOCK_CATEGORY_LABELS[item.category as StockCategory] ?? "주식"}
        index={0}
        valuationDate={deathDate}
      />

      {/* 영농상속 자산 분류 — 카테고리별 자동 노출 */}
      {visibility.farming === "default" && (
        <FarmingCategorySection item={item} onUpdate={onUpdate} deathDate={deathDate} />
      )}

      {/* 가업상속 자산 분류 — 카테고리별 자동 노출 */}
      {visibility.familyBusiness === "default" && (
        <FamilyBusinessCategorySection item={item} onUpdate={onUpdate} deathDate={deathDate} />
      )}

      {/* 법인 사업무관자산 차감 (§15⑤2호 + §16⑤2호) */}
      <CorporateNonBusinessAssetsSection item={item} onUpdate={onUpdate} deathDate={deathDate} />
      {item.familyBusinessCategory === "corporate_stock" && <CorporateBusinessAssetsList item={item} onUpdate={onUpdate} />}

      {/* §22 금융재산공제 — 카테고리별 자동 노출 */}
      {visibility.financialDeduction === "default" && (
        <FinancialDeductionChip item={item} onUpdate={onUpdate} />
      )}

      {/* 물납 충당순위 — 최초상장 + 처분제한 (상증령 §74①2호가목 **단서** · §74②2호).
          상장주식 한정. 상장주식은 가목 **본문**으로 충당에서 빠지지만, IPO 보호예수처럼
          자본시장법상 처분이 제한된 것은 **단서**로 되살아나 충당 2순위가 된다.
          묻지 않으면 납세자 **불리** 방향으로 굳는다(요건1 분자 누락 + §73①2호 한도2 과다차감)
          → 자동 fallback 금지 원칙에 따라 명시 입력받는다. */}
      {/* mode 게이트는 상위 `EstateCommonAttributesSection`이 이미 건다(inheritance 전용). */}
      {item.category === "listed_stock" && (
        <ToggleCard
          tone="amber"
          title="최초상장 + 처분제한 (물납 §74①2호가목 단서)"
          description="최초로 거래소에 상장되어 물납허가통지서 발송일 전일 현재 자본시장법에 따라 처분이 제한된 경우(보호예수 등)에 켜세요."
          checked={item.isNewlyListedDisposalRestricted === true}
          onCheckedChange={(on) =>
            onUpdate({ ...item, isNewlyListedDisposalRestricted: on })
          }
        />
      )}
      {/* 「켜면 무슨 일이 일어나는가」는 접힘으로 강등한다 — 토글 설명은 «언제 켜는가»만 남긴다.
          ToggleCard children은 ON일 때만 렌더되므로 형제로 둔다(꺼져 있을 때도 읽을 수 있어야 한다). */}
      {item.category === "listed_stock" && (
        <CollapsibleHintCard tone="amber" summary="켜면 달라지는 것 (물납 충당순위·한도)">
          <ul className="list-disc space-y-1 pl-4">
            <li>물납 충당 대상에 포함되어 <strong>2순위</strong>가 됩니다(상증령 §74②2호).</li>
            <li>물납 한도에서 차감하지 않습니다(§73①2호 「처분이 제한된 것은 제외한다」).</li>
            <li>결정세액에는 영향이 없습니다.</li>
          </ul>
        </CollapsibleHintCard>
      )}

      {/* hidden_expandable 펼침 영역 */}
      {hiddenExpandableCount > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowExpanded((v) => !v)}
            aria-expanded={showExpanded}
            aria-controls={`expandable-common-${item.id}`}
            className={expandToggleClass("sky")}
          >
            {expandToggleLabel(showExpanded)} · 적용 옵션 ({hiddenExpandableCount}개)
          </button>
          {showExpanded && (
            <div id={`expandable-common-${item.id}`} className="space-y-2">
              {visibility.familyBusiness === "hidden_expandable" && (
                <div>
                  <HintBadge tone="amber">{getFamilyBusinessHint(item.category)}</HintBadge>
                  <FamilyBusinessCategorySection item={item} onUpdate={onUpdate} deathDate={deathDate} />
                </div>
              )}
              {visibility.financialDeduction === "hidden_expandable" && (
                <div>
                  <HintBadge tone="emerald">{getFinancialDeductionHint(item.category)}</HintBadge>
                  <FinancialDeductionChip item={item} onUpdate={onUpdate} />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* §22② 최대주주 보유주식 금융재산공제 배제 토글 (D-3, F-1) */}
      {/* 상장·비상장V1(simple)에서만 렌더. 비상장V2(formal)는 UnlistedStockV2Card 내부 담당(S-4). */}
      {/* 간편 판정 비상장주식은 직속 칸 미입력 시 숨은 V2 체크를 표시 fallback으로 읽는다(Q-U24-1 b · 저장값 불변) */}
      {showSection22Toggle && (
        <MajorShareholderStockToggle
          checked={resolveSection22MajorShareholder(item)}
          onCheckedChange={(v) => onUpdate({ ...item, isSection22MajorShareholder: v })}
        />
      )}

      {/* 할증·가업·영농에서 최대주주로 답했는데 §22②가 꺼진 주식 — 답이 없으면 계산이 막힌다. 정식평가도 여기서 묻는다 */}
      <Section22MajorShareholderQuestion item={item} onUpdate={onUpdate} />

      {/* 협의분할 (heirs 있을 때만) */}
      {heirs && (
        <HeirAllocationToggleSection
          item={item}
          heirs={heirs}
          effectiveValuation={effectiveValuation}
          onChange={(patch) => onUpdate({ ...item, ...patch })}
        />
      )}
    </>
  );
}
