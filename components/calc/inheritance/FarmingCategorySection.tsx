"use client";

/**
 * 영농상속 자산 분류 (F-4)
 *
 * 법령: 상증법 §18의3 + 시행령 §16⑤ 1호 가~사 + 2호 (KoreanLaw MCP 검증 2026-05-21)
 *
 * 위치: PropertyValuationForm·StockValuationForm 카드 내부 (상속세 모드 전용).
 * 카테고리 호환 가드:
 *   - financial/cash/deposit: 컴포넌트 자체 미렌더
 *   - real_estate_* / other: corporate_stock만 disabled
 *   - listed_stock / unlisted_stock: corporate_stock만 활성 (나머지 disabled)
 *
 * D-4 (2026-06-04):
 *   - farmingUseStartDate DateInput 추가 (§16⑤1호 2년 요건 자동판정)
 *   - twoYearsBefore() 사용, deathDate prop으로 자동판정 배지 노출
 *   - farmingUseStartDate 입력 시 farmingUsedTwoYears ToggleCard 대체 (하위호환 유지)
 *   - 취득일(farmingAcquisitionDate)이 2년 이내면 사용 개시일과 관계없이 제외. 법인 주식에는 2년 요건 없음
 */

import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { twoYearsBefore } from "@/lib/calc/farming-asset-eligibility";
import { farmingAssetExclusion } from "@/lib/calc/farming-asset-eligibility";
import { isSaltFieldBeforeEra } from "@/lib/calc/farming-asset-eligibility";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { FARMING_AGRICULTURAL_BUILDING_NOTICE } from "@/lib/tax-engine/deductions/farming-notices";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { dualExclusionNote } from "@/lib/tax-engine/data/inheritance-deduction-article";

type FarmingCategory = NonNullable<EstateItem["farmingCategory"]>;

const FARMING_CATEGORY_OPTIONS: Array<{
  value: FarmingCategory;
  label: string;
  description: string;
}> = [
  { value: "farmland", label: "농지", description: "농지법 §2 1호가목 농지" },
  { value: "pasture", label: "초지", description: "초지법 §5 초지조성허가 초지" },
  { value: "forest_land", label: "산림지", description: "보전산지 + 산림경영계획 인가 + 5년 이상 조림" },
  { value: "fishing_vessel", label: "어선", description: "어선법 §2 1호 어선" },
  { value: "fishing_right", label: "어업권·양식업권", description: "마을어업·협동양식업 면허 제외" },
  { value: "agricultural_building", label: "농업용 건축물", description: "농·임·축·어업용 — 건폐율 환산 면적 한정" },
  { value: "salt_field", label: "염전", description: "소금산업진흥법 §2 3호" },
  { value: "corporate_stock", label: "법인 영농 주식", description: "§16⑤2호 — 평가액은 빼기 전 금액으로 넣고 총자산·사업무관자산을 입력하면 차감합니다" },
];

/** 토글 OFF 시 farmingCategory를 undefined로 reset. 자산 유형별 default 카테고리 도출. */
function getDefaultFarmingCategory(
  category: EstateItem["category"],
): FarmingCategory {
  if (category === "listed_stock" || category === "unlisted_stock") return "corporate_stock";
  return "farmland";
}

export interface FarmingCategorySectionProps {
  item: EstateItem;
  onUpdate: (updated: EstateItem) => void;
  /**
   * 상속개시일 (YYYY-MM-DD) — farmingUseStartDate 입력 시 §16⑤1호 2년 요건 자동판정 배지에 사용.
   * 미전달 시 자동판정 배지 표시 불가 → 수동 토글(farmingUsedTwoYears)만 노출.
   */
  deathDate?: string;
}

export function FarmingCategorySection({
  item,
  onUpdate,
  deathDate,
}: FarmingCategorySectionProps) {
  // FC-11: 금융·현금은 영농 자산 불가 — 컴포넌트 자체 미렌더
  if (
    item.category === "financial" ||
    item.category === "cash" ||
    item.category === "deposit"
  ) {
    return null;
  }

  const isActive = item.farmingCategory !== undefined;
  const d = (s: string) => farmingDecreeText(s, deathDate);
  const { farming: farmingArticle } = inheritanceDeductionArticles(deathDate);

  // 카테고리별 호환 가드
  const isStock =
    item.category === "listed_stock" || item.category === "unlisted_stock";
  const stockOnly: FarmingCategory[] = ["farmland", "pasture", "forest_land",
    "fishing_vessel", "fishing_right", "agricultural_building", "salt_field"];

  const options = FARMING_CATEGORY_OPTIONS.map((opt) => {
    let disabled = false;
    let hint: string = opt.description;
    if (isStock) {
      if (stockOnly.includes(opt.value)) {
        disabled = true;
        hint = "주식 자산은 「법인 영농 주식」 분류만 선택할 수 있습니다";
      }
    } else {
      if (opt.value === "corporate_stock") {
        disabled = true;
        hint = "법인 주식 자산만 선택 가능";
      }
      if (opt.value === "salt_field" && isSaltFieldBeforeEra(deathDate)) {
        disabled = true;
        hint = "2020.2.11. 이후 상속개시분부터 영농상속재산입니다 (§16⑤1호사목)";
      }
    }
    return { ...opt, disabled, hint, description: farmingDecreeText(opt.description, deathDate) };
  });

  return (
    <div className="space-y-2">
      <ToggleCard
        lawLinks="상증법"
        tone="emerald"
        size="sm"
        title={d(`영농상속 재산 (${shortArticle(farmingArticle)} + 시행령 §16⑤)`)}
        description={
          isActive
            ? "활성화됨 — 영농 자산 분류를 선택하세요."
            : "농지·초지·산림지·어선·법인 영농주식 등 영농상속재산인 경우 체크"
        }
        checked={isActive}
        // 🔴 IG-107: 주식 자산은 영농·가업 두 섹션이 나란히 렌더되는데(asset-toggle-visibility가
        // 둘 다 "default"), 두 컴포넌트가 서로를 몰라 동시에 켤 수 있었다. 그런데 ⑧validate는
        // 그 조합을 `asset_dual_category_conflict`로 차단한다 ⇒ 사전 신호 없이 계산 시점에야
        // 막히는 상태였다. 상대 분류가 켜져 있으면 사유와 함께 비활성화한다.
        disabled={!isActive && item.familyBusinessCategory != null}
        disabledReason={`가업상속 재산으로 분류돼 있습니다 — 영농·가업 분류는 동시 선택할 수 없습니다 (${dualExclusionNote(deathDate)}).`}
        onCheckedChange={(v) => {
          if (v) {
            onUpdate({ ...item, farmingCategory: getDefaultFarmingCategory(item.category) });
          } else {
            onUpdate({ ...item, farmingCategory: undefined });
          }
        }}
      />
      {isActive && (
        <div className="rounded-md border border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/20 dark:border-emerald-800 p-3 space-y-2">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            영농 자산 분류
          </p>
          <div className="flex flex-wrap gap-1.5">
            <LawArticleModal legalBasis={farmingArticle} label={`${shortArticle(farmingArticle)} 영농상속공제`} />
            <LawArticleModal legalBasis="상증령 §16" label="상증령 §16 영농상속재산" />
          </div>
          <RadioCardGroup<FarmingCategory>
            name={`farming-${item.id}`}
            layout="stack"
            tone="emerald"
            value={item.farmingCategory as FarmingCategory}
            options={options}
            onChange={(v) => onUpdate({ ...item, farmingCategory: v })}
          />
          <p className="text-micro text-emerald-700 dark:text-emerald-300 bg-emerald-100/60 dark:bg-emerald-900/30 rounded p-2">
            ⓘ {FARMING_CATEGORY_OPTIONS.find((o) => o.value === item.farmingCategory)?.description}
          </p>
          {item.farmingCategory === "corporate_stock" ? (
            <p className="text-micro text-emerald-700 dark:text-emerald-300">
              법인 영농 주식에는 「2년 전부터 영농에 사용」 요건이 없습니다 ({d("§16⑤2호")}).
            </p>
          ) : (
            <FarmingTwoYearFields item={item} onUpdate={onUpdate} deathDate={deathDate} />
          )}
          {item.farmingCategory === "fishing_right" && (
            <ToggleCard
              lawRefs={FISHERY_LAW_REFS.map((r) => ({ label: farmingDecreeText(r.label, deathDate), legalBasis: farmingDecreeText(r.legalBasis, deathDate) }))}
              tone="rose"
              size="sm"
              title="마을어업·협동양식업 면허 (영농상속 제외)"
              description={d("시행령 §16⑤1호마목 — 「수산업법」 §7①2호 마을어업 면허, 「양식산업발전법」 §10①5호 협동양식업 면허는 영농상속재산가액에서 제외")}
              checked={item.fishingLicenseExcluded === true}
              onCheckedChange={(v) =>
                onUpdate({ ...item, fishingLicenseExcluded: v ? true : undefined })
              }
            />
          )}
          {item.farmingCategory === "agricultural_building" && (
            <ToneCard tone="amber">
              <p className="text-micro" data-testid="farming-agricultural-building-notice">
                {FARMING_AGRICULTURAL_BUILDING_NOTICE}
              </p>
            </ToneCard>
          )}
          {(item.farmingCategory === "agricultural_building" ||
            (item.farmingCategory === "salt_field" && !isSaltFieldBeforeEra(deathDate))) && (
            <div
              data-testid="farming-residence-or-non-target-notice"
              className="rounded-md border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 dark:border-amber-800 p-2.5 space-y-1.5"
            >
              <p className="text-caption font-semibold text-amber-800 dark:text-amber-200">
                ⓘ 거주지 OR 자동 검증 비대상 ({d("§16②1호나")})
              </p>
              <p className="text-micro text-amber-700 dark:text-amber-300 leading-relaxed">
                {d("시행령 §16②1호나")} 거주지 30km 자동 검증은 <strong>농지·초지·산림지 3종</strong>
                {item.farmingCategory === "agricultural_building"
                  ? d(" 한정입니다. 농업용 건축물은 §16⑤바목 영농상속재산이지만 거주지 요건의 \"농지등\"에 포함되지 않으므로 자산 좌표를 입력해도 자동 검증에 반영되지 않습니다.")
                  : d(" 한정입니다. 염전은 §16⑤사목 영농상속재산이지만 거주지 요건의 \"농지등\"에 포함되지 않으므로 자산 좌표를 입력해도 자동 검증에 반영되지 않습니다.")}
              </p>
              <p className="text-micro text-amber-700 dark:text-amber-300">
                좌표 입력은 <strong>선택 사항</strong>입니다 (소재지 식별·표시 용도). 거주지 30km
                요건 충족 여부는 같이 보유한 농지·초지·산림지 자산 기준으로 평가됩니다.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** 「수산업법」 등은 설명에서 자동 추출하면 상증법 조문으로 잘못 이어진다 */
const FISHERY_LAW_REFS = [
  { label: "상증령 §16⑤", legalBasis: "상속세및증여세법 시행령 §16⑤" },
  { label: "수산업법 §7①", legalBasis: "수산업법 §7①" },
  { label: "양식산업발전법 §10①", legalBasis: "양식산업발전법 §10①" },
];

/** §16⑤1호 2년 요건 — 취득일 · 영농 사용 개시일 · 자동판정 배지 (개인 영농 자산에만) */
function FarmingTwoYearFields({
  item,
  onUpdate,
  deathDate,
}: {
  item: EstateItem;
  onUpdate: (next: EstateItem) => void;
  deathDate?: string;
}) {
  // 유형 일치는 여기서 보지 않는다 — 카드는 요건 입력의 영농 유형을 모른다.
  // 마을어업 면허 제외는 아래 토글이 알린다 — 이 배지는 2년 요건만 본다
  const d = (s: string) => farmingDecreeText(s, deathDate);
  const exclusion = farmingAssetExclusion({ ...item, fishingLicenseExcluded: undefined }, undefined, deathDate);
  return (
    <>
      <FieldCard
        label={d("취득일 (§16⑤1호)")}
        hint="피상속인이 이 자산을 취득한 날. 취득한 지 2년이 안 되면 영농상속재산이 아닙니다. 비우면 사용 개시일만으로 판정합니다"
      >
        <DateInput
          value={item.farmingAcquisitionDate ?? ""}
          onChange={(v) => onUpdate({ ...item, farmingAcquisitionDate: v || undefined })}
        />
      </FieldCard>
      <FieldCard
        label={d("영농 사용 개시일 (§16⑤1호)")}
        hint="영농에 쓰기 시작한 날. 취득일과 이 날 중 늦은 날이 상속개시일 2년 전 이전이어야 합니다"
      >
        <DateInput
          value={item.farmingUseStartDate ?? ""}
          onChange={(v) => onUpdate({ ...item, farmingUseStartDate: v || undefined })}
        />
      </FieldCard>
      {exclusion === "category_not_yet" ? (
        <TwoYearBadge
          tone="rose"
          title="2020.2.11. 전 상속 — 염전은 영농상속재산가액에서 제외"
          detail="상증령 §16⑤1호사목은 2020.2.11. 이후 상속개시분부터 적용합니다"
        />
      ) : exclusion === "recent_acquisition" ? (
        <TwoYearBadge
          tone="rose"
          title={d("✗ 2년 미충족 — 본 자산은 영농상속재산가액에서 제외됩니다 (§16⑤1호)")}
          detail={`상속개시일 2년 전(${twoYearsBefore(deathDate!)}) 이후 취득. 그 전부터 경작했어도 넣지 않습니다(조심2014중4319)`}
        />
      ) : item.farmingUseStartDate ? (
        !deathDate ? (
          <TwoYearBadge tone="amber" title="ⓘ 상속개시일(Step0)을 입력하면 2년 요건 자동 판정됩니다" />
        ) : exclusion === "recent_use" ? (
          <TwoYearBadge
            tone="rose"
            title={d("✗ 2년 미충족 — 본 자산은 영농상속재산가액에서 제외됩니다 (§16⑤1호)")}
            detail={`상속개시일 2년 전(${twoYearsBefore(deathDate)}) 이후 영농 사용 시작`}
          />
        ) : (
          <TwoYearBadge tone="emerald" title={d("✓ 2년 요건 충족 (§16⑤1호)")} />
        )
      ) : (
        /* farmingUseStartDate 미입력 시 수동 ToggleCard fallback (하위호환) */
        <ToggleCard
          lawLinks="상증령"
          tone={item.farmingUsedTwoYears === false ? "rose" : "emerald"}
          size="sm"
          title={d("상속개시일 2년 전부터 영농 사용 (§16⑤1호) — 수동 설정")}
          description={
            item.farmingUsedTwoYears === false
              ? "미충족 — 본 자산은 영농상속재산가액에서 제외됩니다. 영농 사용 개시일 입력 시 자동 판정으로 전환됩니다."
              : "피상속인이 상속개시일 2년 전부터 영농에 사용한 자산만 영농상속재산. 끄면 제외. 영농 사용 개시일 입력 시 자동 판정으로 전환됩니다."
          }
          checked={item.farmingUsedTwoYears !== false}
          onCheckedChange={(v) => onUpdate({ ...item, farmingUsedTwoYears: v ? undefined : false })}
        />
      )}
    </>
  );
}

const TWO_YEAR_BADGE: Record<"emerald" | "rose" | "amber", { box: string; title: string }> = {
  emerald: {
    box: "border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800",
    title: "text-emerald-800 dark:text-emerald-200",
  },
  rose: {
    box: "border-rose-300 bg-rose-50 dark:bg-rose-950/30 dark:border-rose-800",
    title: "text-rose-800 dark:text-rose-200",
  },
  amber: {
    box: "border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800",
    title: "text-amber-800 dark:text-amber-200",
  },
};

function TwoYearBadge({ tone, title, detail }: { tone: keyof typeof TWO_YEAR_BADGE; title: string; detail?: string }) {
  return (
    <div className={`rounded-md border p-2 ${TWO_YEAR_BADGE[tone].box}`}>
      <p className={`text-caption font-semibold ${TWO_YEAR_BADGE[tone].title}`}>{title}</p>
      {detail && <p className={`text-micro mt-0.5 ${TWO_YEAR_BADGE[tone].title}`}>{detail}</p>}
    </div>
  );
}

/**
 * 자산 카테고리 변경 시 farmingCategory 자동 reset.
 * PropertyValuationForm·StockValuationForm의 category onChange 핸들러에서 호출.
 *
 * @returns 새로운 farmingCategory 값 (undefined이면 reset)
 */
export function reconcileFarmingCategoryOnCategoryChange(
  prevFarmingCategory: FarmingCategory | undefined,
  newAssetCategory: EstateItem["category"],
): FarmingCategory | undefined {
  if (prevFarmingCategory === undefined) return undefined;
  if (
    newAssetCategory === "financial" ||
    newAssetCategory === "cash" ||
    newAssetCategory === "deposit"
  ) {
    return undefined;
  }
  const isStockNew =
    newAssetCategory === "listed_stock" || newAssetCategory === "unlisted_stock";
  if (isStockNew) {
    return prevFarmingCategory === "corporate_stock" ? "corporate_stock" : undefined;
  }
  // real_estate_* / other
  return prevFarmingCategory === "corporate_stock" ? undefined : prevFarmingCategory;
}
