"use client";

/**
 * CategoryChangeDialog — 자산 카테고리 변경 Dialog
 *
 * Plan estate-card-followup-phase2 §FU-6·§6.5 · Design §7·Visual §4
 *
 * 정책:
 *   - 그룹 내 변경: 전 필드 보존 (confirm indigo + emerald hint)
 *   - 그룹 간 변경: marketValue ↔ leaseDeposit 매핑 + 비호환 필드 자동 손실 (confirm rose + amber 경고)
 *   - deemedCategory: isDeemedCategoryCompatible 호환 시만 보존
 *   - mode=gift: deposit 카테고리 제외 (상속세 전용)
 *   - 동일 카테고리 선택 시 confirm 버튼 disabled (UV2-O4)
 */

import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import {
  getCategoryGroup,
  pickPreservedFields,
  computeLossFields,
  LOSS_FIELD_LABELS,
} from "@/lib/calc/category-change-policy";
import { INHERITANCE_CATEGORIES } from "@/lib/calc/deemed-category-policy";
import type { SupportedCategory } from "@/lib/calc/deemed-category-policy";
import {
  CATEGORY_LABELS,
  GIFT_CATEGORIES,
} from "@/components/calc/inheritance/estate-card/estate-category-meta";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 다이얼로그 전용 라벨 override (IG-040).
 *
 * 목록·라벨 사본을 들고 있던 것이 결함이었다 — 단일 출처 두 곳
 * (`deemed-category-policy.INHERITANCE_CATEGORIES` · `estate-category-meta.GIFT_CATEGORIES`)에
 * `crypto_asset`이 추가됐을 때 **사본만 빠져**, 가상자산은 «추가»는 되는데 «변경»으로는
 * 도달할 수 없었고, crypto_asset 항목에서 다이얼로그를 열면 대응 라디오가 없어
 * 「(현재)」 표시 없이 아무것도 선택되지 않은 채 떴다.
 *
 * 이 화면에서만 다른 문구가 필요한 것은 deposit 하나다 — 그것만 override로 남긴다.
 */
const DIALOG_LABEL_OVERRIDES: Partial<Record<SupportedCategory, string>> = {
  deposit: "전세보증금 반환채권 (상속세 전용)",
};

const categoryLabel = (cat: SupportedCategory): string =>
  DIALOG_LABEL_OVERRIDES[cat] ?? CATEGORY_LABELS[cat];

export interface CategoryChangeDialogProps {
  open: boolean;
  item: EstateItem;
  mode: "inheritance" | "gift";
  onConfirm: (preservedFields: Partial<EstateItem>) => void;
  onCancel: () => void;
}

export function CategoryChangeDialog({
  open,
  item,
  mode,
  onConfirm,
  onCancel,
}: CategoryChangeDialogProps) {
  const currentCategory = item.category as SupportedCategory;
  const [newCategory, setNewCategory] = useState<SupportedCategory>(currentCategory);

  const availableCategories =
    mode === "gift" ? GIFT_CATEGORIES : INHERITANCE_CATEGORIES;

  const oldGroup = getCategoryGroup(item.category);
  const newGroup = getCategoryGroup(newCategory);
  const isCrossGroup = oldGroup !== newGroup;
  const isSameCategory = newCategory === currentCategory;

  const preserved = useMemo(
    () => pickPreservedFields({ item, newCategory }),
    [item, newCategory],
  );

  const lossFields = useMemo(
    () => (isCrossGroup ? computeLossFields(item, preserved) : []),
    [isCrossGroup, item, preserved],
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) onCancel();
      }}
    >
      <DialogContent
        className="max-w-md print:hidden"
        data-testid={`category-change-dialog-${item.id}`}
      >
        <DialogHeader>
          <DialogTitle>카테고리 변경</DialogTitle>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <p className="text-xs text-gray-600 dark:text-gray-400">
            현재 카테고리:{" "}
            <span className="font-medium text-gray-900 dark:text-gray-100">
              {categoryLabel(currentCategory)}
            </span>
          </p>

          <div className="space-y-1">
            <p className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-1">
              변경할 카테고리
            </p>
            <RadioCardGroup
              lawLinks="상증법"
              name="newCategory"
              tone="sky"
              layout="stack"
              value={newCategory}
              onChange={(v) => setNewCategory(v as SupportedCategory)}
              options={availableCategories.map((cat) => ({
                value: cat,
                label:
                  cat === currentCategory
                    ? `${categoryLabel(cat)} (현재)`
                    : categoryLabel(cat),
                testId: `category-change-radio-${cat}-${item.id}`,
              }))}
            />
          </div>

          {/* 그룹 내 변경 — emerald hint */}
          {!isCrossGroup && !isSameCategory && (
            <div className="rounded-md border border-emerald-200 bg-emerald-50/40 dark:bg-emerald-900/20 dark:border-emerald-800 p-3 text-xs text-emerald-800 dark:text-emerald-200">
              ✓ 그룹 내 변경 — 자산명·평가액·소재지·기준시가·임대보증금·저당권·§14
              토글 등 모든 필드가 보존됩니다.
              {item.isFarmlandGiftReduction && newCategory !== "real_estate_land" && (
                <span data-testid={`category-change-farmland-cleared-${item.id}`}>
                  {" "}단, 영농자녀 농지 증여세 감면 신청은 토지에서만 할 수 있어 해제됩니다.
                </span>
              )}
              {item.isCohabitantHouse && newCategory !== "real_estate_apartment" && (
                <span data-testid={`category-change-cohabit-cleared-${item.id}`}>
                  {" "}단, 동거주택 공제 대상 지정은 주택에서만 할 수 있어 해제됩니다.
                </span>
              )}
            </div>
          )}

          {/* 그룹 간 변경 — amber 경고 + 손실 필드 */}
          {isCrossGroup && (
            <div className="rounded-md border border-amber-200 bg-amber-50/40 dark:bg-amber-900/20 dark:border-amber-800 p-3 space-y-1">
              <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
                ⚠️ 그룹 간 변경 — 다음 필드가 삭제됩니다
              </p>
              <ul className="space-y-0.5">
                {lossFields.map((key) => (
                  <li
                    key={key}
                    className="text-xs text-amber-800 dark:text-amber-200 flex items-center gap-2"
                  >
                    <span aria-hidden className="text-rose-700 dark:text-rose-300">
                      ✗
                    </span>
                    {LOSS_FIELD_LABELS[key]}
                  </li>
                ))}
              </ul>
              <p className="text-caption text-amber-700 dark:text-amber-300 pt-1">
                ※ 자산명·평가액·협의분할은 보존
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="text-xs px-3 py-1.5 rounded border border-input bg-background hover:bg-accent"
          >
            취소
          </button>
          <button
            type="button"
            onClick={() => onConfirm(preserved)}
            disabled={isSameCategory}
            data-testid={`category-change-confirm-${item.id}`}
            className={`text-xs px-3 py-1.5 rounded text-white ${
              isSameCategory
                ? "bg-gray-300 cursor-not-allowed dark:bg-gray-600"
                : isCrossGroup
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-indigo-600 hover:bg-indigo-700"
            }`}
          >
            {isCrossGroup ? "변경 확인 (필드 손실)" : "변경 확인"}
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
