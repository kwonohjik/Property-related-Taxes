"use client";

/**
 * EstateItemEditor — 자산 1건 편집 폼 (테이블 행 클릭 시 Dialog 모달 내용물)
 *
 * estate-asset-table-view.plan.md §5 · ui.design.md §5.
 * 기존 PropertyValuationForm.ItemEditor body에서 카드 외곽(EstateItemCardShell)·collapse를
 * 벗긴 것. 헤더 칩(인터랙티브)·VariantBody·ChipInlineExpand·AdvancedPanel·CategoryChangeDialog
 * 그대로 재사용. 모달이 곧 펼침 상태이므로 forceExpandKey(collapse 자동해제 신호)는 제거.
 *
 * 헤더 타이틀부(카테고리+번호)는 hideTitle=true로 숨김 — DialogTitle과 중복 제거(ui.design §5.3).
 */

import type { BurdenedTransferContext } from "@/components/calc/inheritance/estate-card/variants/types";
import { ArtworkFields } from "@/components/calc/inheritance/ArtworkFields";
import { useMemo, useState } from "react";
import { EstateItemHeader } from "@/components/calc/inheritance/estate-card/EstateItemHeader";
import { EstateChipInlineExpand } from "@/components/calc/inheritance/estate-card/EstateChipInlineExpand";
import { EstateItemAdvancedPanel } from "@/components/calc/inheritance/estate-card/EstateItemAdvancedPanel";
import { createChipClickHandler } from "@/components/calc/inheritance/estate-card/handleChipClick";
import { CategoryChangeDialog } from "@/components/calc/inheritance/estate-card/CategoryChangeDialog";
import {
  EstateBodySimple,
  EstateBodyRealEstate,
  EstateBodyDeposit,
  EstateBodySuperficies,
  EstateBodyIntangibleIp,
  EstateBodyFinancial,
  EstateBodyReceivable,
  EstateBodyConvertibleBond,
  EstateBodyTrustBenefit,
  EstateBodyPeriodicPayment,
  EstateBodyCryptoAsset,
} from "@/components/calc/inheritance/estate-card/variants";
import type {
  SupportedCategory as VariantSupportedCategory,
  VariantBodyProps,
} from "@/components/calc/inheritance/estate-card/variants/types";
import {
  countNonDefaultOptions,
  resolveChips,
  type ChipKey,
  type ChipState,
} from "@/components/calc/inheritance/estate-card/chip-config";
import { CorporateNonBusinessAssetsSection } from "@/components/calc/inheritance/CorporateNonBusinessAssetsSection";
import { GiftDisasterLossSection } from "@/components/calc/gift/GiftDisasterLossSection";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { isCohabitDeductionEligibleHeir } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import {
  CATEGORY_ICONS,
  CATEGORY_LABELS,
  type SupportedCategory,
} from "@/components/calc/inheritance/estate-card/estate-category-meta";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

/** variant body 호출 래퍼 — switch 분기로 컴포넌트 직접 렌더 (static-components lint 준수) */
function VariantBody(props: VariantBodyProps) {
  const cat = props.item.category as VariantSupportedCategory;
  switch (cat) {
    case "real_estate_land":
    case "real_estate_building":
    case "real_estate_apartment":
      return <EstateBodyRealEstate {...props} />;
    case "deposit":
      return <EstateBodyDeposit {...props} />;
    case "superficies":
      return <EstateBodySuperficies {...props} />;
    case "intangible_ip":
      return <EstateBodyIntangibleIp {...props} />;
    case "receivable":
      return <EstateBodyReceivable {...props} />;
    case "convertible_bond":
      return <EstateBodyConvertibleBond {...props} />;
    case "trust_benefit":
      return <EstateBodyTrustBenefit {...props} />;
    case "periodic_payment":
      return <EstateBodyPeriodicPayment {...props} />;
    case "crypto_asset":
      return <EstateBodyCryptoAsset {...props} />;
    case "financial":
      return <EstateBodyFinancial {...props} />;
    case "cash":
    case "other":
      return <EstateBodySimple {...props} />;
  }
}

export interface EstateItemEditorProps {
  item: EstateItem;
  index: number;
  onUpdate: (updated: EstateItem) => void;
  onRemove: () => void;
  /** 상속세 모드에서 협의분할 토글·고급옵션 노출 — gift 모드는 미렌더 */
  mode: "inheritance" | "gift";
  /** 협의분할 분배 후보 — inheritance 모드에서만 의미 */
  heirs?: Heir[];
  /** 평가기준일 (상속개시일·증여일) — 기준시가 공시연도 기본값 계산용 */
  valuationDate?: string;
  /** 같은 마법사 내 다른 자산 중 burdenedGiftTransferTax가 이미 ON인 자산 존재 여부 */
  hasOtherBurdenedGiftTransfer?: boolean;
  /** 부담부증여 양도소득세 카드가 놓인 증여 건(gift 모드) */
  burdenedTransferContext?: BurdenedTransferContext;
  /** 같은 필지의 상대 카드(토지 ↔ 건물) 카테고리 라벨 — 월 임대료 §50⑧1호 안분 안내용 */
  rentalSplitPeerLabels?: string[];
}

export function EstateItemEditor({
  item,
  index,
  onUpdate,
  onRemove,
  mode,
  heirs,
  valuationDate,
  hasOtherBurdenedGiftTransfer,
  burdenedTransferContext,
  rentalSplitPeerLabels,
}: EstateItemEditorProps) {
  const cat = item.category as SupportedCategory;

  // 인라인 펼침 칩 키 + ⚙️ 패널 펼침 (accordion 단일). collapse 제거로 forceExpandKey 불필요.
  const [inlineExpandedKey, setInlineExpandedKey] = useState<ChipKey | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [categoryDialogOpen, setCategoryDialogOpen] = useState(false);

  // 헤더 칩 도출 (mode·heirs 의존)
  const chips: ChipState[] = useMemo(
    () => resolveChips({ item, mode, heirsCount: heirs?.length ?? 0, valuationDate }),
    [item, mode, heirs, valuationDate],
  );
  const advancedBadgeCount = useMemo(
    () => countNonDefaultOptions(item, mode),
    [item, mode],
  );

  /**
   * 담보채무 §14 자동공제 토글 노출 조건:
   *   real_estate_land·apartment·building 카테고리 (임대인이 반환할 임대보증금·저당 = 피상속인 채무)
   *   AND (mortgageAmount > 0 OR leaseDeposit > 0)
   *
   * deposit(전세보증금 반환채권)은 제외 — 피상속인=임차인이 반환받을 채권(자산)이므로
   * §14 담보채무 대상 아님(§14①3호). 노출 시 동일 보증금이 자산+채무 이중계상됨.
   */
  const securedClaimTotal = (item.mortgageAmount ?? 0) + (item.leaseDeposit ?? 0);
  const showCollateralDeductToggle =
    mode === "inheritance" &&
    (cat === "real_estate_land" ||
      cat === "real_estate_apartment" ||
      cat === "real_estate_building") &&
    securedClaimTotal > 0;

  // §23의2 동거주택 체크 활성 조건 — 공제 대상 상속인(§23의2①1호 괄호: 직계비속·대습상속인이 된 그 배우자)이면서
  //   동거를 선언한 상속인 존재 여부. 엔진 judgeCohabitHeir와 같은 술어(HeirEditor 동거 토글 노출과도 같음).
  const hasCohabitantChild =
    mode === "inheritance" &&
    (heirs?.some(
      (h) => h.isCohabitant === true && isCohabitDeductionEligibleHeir(h, heirs, valuationDate),
    ) ?? false);

  // 칩 클릭 핸들러 — createChipClickHandler 공통 helper
  const handleChipClick = useMemo(
    () =>
      createChipClickHandler({
        item,
        onUpdate,
        setInlineExpandedKey,
        heirs,
        currentExpandedKey: inlineExpandedKey,
        valuationDate,
      }),
    [item, onUpdate, heirs, inlineExpandedKey, valuationDate],
  );

  return (
    <>
      <div className="space-y-3">
        <EstateItemHeader
          itemId={item.id}
          icon={CATEGORY_ICONS[cat]}
          categoryLabel={CATEGORY_LABELS[cat]}
          index={index}
          chips={chips}
          expandedKey={inlineExpandedKey}
          onChipClick={handleChipClick}
          advancedOpen={advancedOpen}
          onToggleAdvanced={() => setAdvancedOpen((v) => !v)}
          advancedBadgeCount={advancedBadgeCount}
          onRemove={onRemove}
          onChangeCategory={() => setCategoryDialogOpen(true)}
          hideTitle
        />

        <VariantBody
          item={item}
          onUpdate={onUpdate}
          valuationDate={valuationDate}
          showCollateralDeductToggle={showCollateralDeductToggle}
          hasCohabitantChild={hasCohabitantChild}
          hasOtherBurdenedGiftTransfer={hasOtherBurdenedGiftTransfer}
          burdenedTransferContext={burdenedTransferContext}
          rentalSplitPeerLabels={rentalSplitPeerLabels}
          mode={mode}
        />

        {/* 서화·골동품 등 — 부표 8 (재산종류코드 14) */}
        {mode === "inheritance" && cat === "other" && <ArtworkFields item={item} onUpdate={onUpdate} />}

        {/* 법인 사업무관자산 차감 (§15⑤2호 + §16⑤2호) */}
        {mode === "inheritance" && (
          <CorporateNonBusinessAssetsSection item={item} onUpdate={onUpdate} deathDate={valuationDate} />
        )}

        {/* 물납 충당순위 — 상속인 거주주택 (§74②6호, 갭4). 부동산 자산 한정 */}
        {mode === "inheritance" &&
          (cat === "real_estate_land" ||
            cat === "real_estate_building" ||
            cat === "real_estate_apartment") && (
            <ToggleCard
              tone="sky"
              title="상속인 거주 주택·부수토지 (물납 §74②6호)"
              description="물납 신청 시 충당 최후순위로 분류되고 비상장주식 물납한도(§73④) 기준에서 차감됩니다. 결정세액에는 영향 없습니다."
              checked={item.isHeirResidenceProperty === true}
              onCheckedChange={(on) =>
                onUpdate({ ...item, isHeirResidenceProperty: on })
              }
            />
          )}

        {/* 물납 충당순위 — 국채·공채 (상증령 §74②1호 1순위). 금융재산 자산 한정.
            §73⑤ 금융재산 열거(예금·적금·…·어음)에 채권이 없어 물납 요건3·한도2 계산에서 제외된다.
            §22 금융재산상속공제(금융실명법 기준·채권 포함)는 정의가 달라 영향 없다. */}
        {mode === "inheritance" && cat === "financial" && (
          <ToggleCard
            tone="sky"
            title="국채·공채 (물납 §74①2호)"
            description="국고채·지방채 등. 물납 요건·한도의 「금융재산」(§73⑤ 열거 — 채권 제외)에서 빠집니다. 금융재산상속공제(§22)와 결정세액에는 영향 없습니다."
            checked={item.isGovernmentBond === true}
            onCheckedChange={(on) =>
              // 다중 키는 **단일 배치**로 — 나눠 부르면 stale spread로 한쪽이 덮인다.
              // OFF 시 상장 플래그도 함께 내려 죽은 값이 남지 않게 한다.
              onUpdate({
                ...item,
                isGovernmentBond: on,
                ...(on ? {} : { isGovernmentBondListed: false }),
              })
            }
          />
        )}

        {/* 상장 여부 — §74①2호가목 본문이 "거래소에 상장된 것"을 제2호 전체에서 제외한다.
            국고채는 통상 KRX 상장이라 묻지 않으면 납세자 유리 방향으로 과대해진다
            (충당 분자 과대 + §73①2호 한도2 미차감) → 자동 fallback 금지 원칙에 따라 명시 입력. */}
        {mode === "inheritance" &&
          cat === "financial" &&
          item.isGovernmentBond === true && (
            <ToggleCard
              tone="amber"
              title="거래소 상장 (물납 §74①2호가목)"
              description="상장된 국채·공채는 물납 충당 대상에서 제외되고(가목 본문), 물납 한도에서 차감됩니다(§73①2호). 국고채는 통상 한국거래소에 상장되어 있습니다. 끄면 비상장으로 보아 충당 1순위(§74②1호)로 분류합니다."
              checked={item.isGovernmentBondListed === true}
              onCheckedChange={(on) =>
                onUpdate({ ...item, isGovernmentBondListed: on })
              }
            />
          )}

        {/* 조특법 §71 영농자녀 농지 증여세 감면 — gift 모드 + 농지(real_estate_land) 한정 */}
        {mode === "gift" && cat === "real_estate_land" && (
          <ToggleCard
            tone="emerald"
            title="영농자녀 농지 증여세 감면 (조특법 §71)"
            description="영농자녀(만18세 이상 직계비속·농지소재지 또는 직선 20km 거주·증여 전 3년 자경)·자경농민 요건 충족 시 신청. 감면세액은 5년 합계 1억원 한도(조특법 §133), 초과분은 일반 증여세 과세."
            checked={item.isFarmlandGiftReduction === true}
            onCheckedChange={(on) =>
              onUpdate({ ...item, isFarmlandGiftReduction: on })
            }
          />
        )}

        {/* 상증법 §54 재해손실공제 — 증여 모드 전용·재산별 (합산배제·이관 법정산식 자산은 칸 숨김) */}
        <GiftDisasterLossSection item={item} onUpdate={onUpdate} mode={mode} giftDate={valuationDate} />

        {/* 헤더 칩 인라인 펼침 (분류·분할·영농·가업) */}
        <EstateChipInlineExpand
          expandedKey={inlineExpandedKey}
          itemId={item.id}
          item={item}
          onUpdate={onUpdate}
          heirs={heirs}
          onClose={() => setInlineExpandedKey(null)}
          deathDate={valuationDate}
        />

        {/* ⚙️ 고급 옵션 패널 */}
        {advancedOpen && mode === "inheritance" && (
          <EstateItemAdvancedPanel
            itemId={item.id}
            item={item}
            onUpdate={onUpdate}
            showSecuredClaimSubFields={showCollateralDeductToggle}
            deathDate={valuationDate}
          />
        )}
      </div>

      {/* 카테고리 변경 Dialog (편집 모달 내 중첩 Dialog — ui.design §5.4)
          조건부 렌더로 «열 때마다 마운트»시킨다. 항상 마운트해 두면 다이얼로그의
          `useState(currentCategory)`가 최초 1회만 초기화되어, 다른 카테고리를 고른 뒤
          취소하고 다시 열면 그 선택이 남는다 — 「현재 카테고리」 표시와 라디오가 어긋난 채
          삭제 경고·확인 버튼이 이미 활성화된 상태로 뜬다. (IG-115) */}
      {categoryDialogOpen && (
      <CategoryChangeDialog
        open={categoryDialogOpen}
        item={item}
        mode={mode}
        onConfirm={(preserved) => {
          onUpdate({ ...item, ...preserved } as EstateItem);
          setCategoryDialogOpen(false);
        }}
        onCancel={() => setCategoryDialogOpen(false)}
      />
      )}
    </>
  );
}
