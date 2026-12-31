"use client";

/**
 * 복수가업 순차공제 입력 (FB-MULTI) — 상증령 §15④ + 상증칙 §5 (PR-4)
 *
 * 피상속인이 둘 이상의 독립된 가업을 영위한 경우, 주 가업에 더해 추가 가업의
 * 영위연수·가업상속재산가액을 입력. 총한도 = 가장 긴 기업 한도, 영위연수 내림차순 순차 공제.
 *
 * 정책:
 *   - feedback_three_state_optional_mode_toggle: additionalFamilyBusinesses는 Array|undefined 3-state
 *       (undefined=OFF / []=ON·빈 / [...]=ON·데이터). length로 ON 여부 derive 금지.
 *   - single-source-engine-helper: 미리보기는 calcMultipleFamilyBusinessDeduction 엔진 호출 (UI 재구현 금지)
 *   - feedback_dialog_data_discard_confirm: OFF 시 데이터 있으면 폐기 확인
 *   - feedback_toggle_card_visibility / feedback_tailwind_static_tone_mapping
 */

import { useMemo, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CurrencyInput, formatKRW, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { familyBusinessReasonLabel } from "@/lib/calc/family-business-reason-label";
import { calcMultipleFamilyBusinessDeduction } from "@/lib/tax-engine/deductions/family-business";
import type { JudgedBusiness } from "@/lib/tax-engine/deductions/family-business-per-business";
import type {
  FamilyBusinessInheritanceInput,
  FamilyBusinessUnit,
} from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { FbAdditionalBusinessScaleFields } from "./FbAdditionalBusinessScaleFields";
import { FbAdditionalBusinessRequirementFields } from "./FbAdditionalBusinessRequirementFields";
import { FbIncorporationAdditionalNotice } from "./FbIncorporationNotice";
import { usesPre2016FamilyBusinessNumbering } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";

export type AdditionalFamilyBusiness = NonNullable<FamilyBusinessInheritanceInput["additionalFamilyBusinesses"]>[number];

interface Props {
  /** 추가 가업 목록 (undefined=OFF / []=ON·빈 / [...]=ON·데이터) */
  value: AdditionalFamilyBusiness[] | undefined;
  onChange: (v: AdditionalFamilyBusiness[] | undefined) => void;
  /** 주 가업 영위연수 — 미리보기 순차공제 1순위 후보 */
  mainOperatingYears: number;
  /** 주 가업 가업상속재산가액 (원) — 미리보기용 */
  mainValue: number;
  /** 추가 가업별 가액 — 연결한 자산에서 가업상속인이 받은 몫(엔진과 같은 함수). 없으면 입력한 금액 */
  linkedValues?: number[];
  /** 「가업상속 재산」으로 분류한 자산 카드 */
  assets?: Pick<EstateItem, "id" | "name">[];
  /** 주 가업 가액을 직접 입력한 경우 — 추가 가업도 금액으로 넣을 수 있다 */
  allowTyped?: boolean;
  /** 상속개시일 — 시기별 한도 (familyBusinessCap) */
  deathDate?: string;
  /**
   * 주 가업 자격 충족 여부 (IG-123).
   *
   * 엔진은 `hasMultiple = finalEligible && additional.length > 0` 게이트를 두어 자격
   * 미충족이면 순차공제를 «아예 계산하지 않고» 공제액을 0으로 만든다. 그런데 이 미리보기는
   * 자격을 prop으로 받지 않아, 「✗ 자격 미충족」 카드 **바로 아래**에서 「복수가업 공제 합계
   * nn원」을 보여줬다 — 실제 결과 화면의 0과 어긋난다.
   * undefined(판정 전)는 종전 동작을 보존한다.
   */
  eligible?: boolean;
  /** 기업별 판정 — 행마다 빠지는 사유를 보인다 */
  judged?: JudgedBusiness[];
  /** 공제에서 빠지는 가업(0 = 주 가업) — 순차공제 미리보기에서 제외 */
  excludedKeys?: ReadonlySet<number>;
  /** 규모·매출이 비어 있는 행이 있다 — 계산이 막히므로 미리보기를 내지 않는다 */
  sizeMissing?: boolean;
  /** 공제액 직접 입력 — 요건·순차공제를 계산하지 않는다 */
  hidePreview?: boolean;
  /** 주 가업에서 입력한 상속인 사정 — 추가 가업의 요건 칸에도 같이 적용한다 */
  spouseFulfills?: boolean;
  decedentEarlyDeath?: boolean;
}

export function FbAdditionalBusinessesSection({
  value,
  onChange,
  mainOperatingYears,
  mainValue,
  linkedValues,
  assets = [],
  allowTyped = false,
  deathDate,
  eligible,
  judged = [],
  excludedKeys,
  sizeMissing = false,
  hidePreview = false,
  spouseFulfills = false,
  decedentEarlyDeath = false,
}: Props) {
  const isActive = value !== undefined;
  const [discardOpen, setDiscardOpen] = useState(false);

  const list = value ?? [];
  // 미리보기 — 엔진 단일 소스 (주 가업 + 추가 가업)
  const preview = useMemo(() => {
    if (!value || value.length === 0) return null;
    // 자격 미충족이면 엔진이 순차공제를 계산하지 않는다 — 미리보기도 숨긴다 (IG-123).
    if (eligible === false || sizeMissing) return null;
    const units: FamilyBusinessUnit[] = [
      ...(excludedKeys?.has(0) ? [] : [{ operatingYears: mainOperatingYears, value: mainValue, label: "주 가업" }]),
      ...value.flatMap((b, i) =>
        excludedKeys?.has(i + 1)
          ? []
          : [{
              operatingYears: b.operatingYears,
              value: linkedValues?.[i] ?? b.businessValue,
              label: b.label?.trim() || `추가 가업 ${i + 1}`,
            }],
      ),
    ];
    return calcMultipleFamilyBusinessDeduction(units, deathDate);
  }, [value, linkedValues, mainOperatingYears, mainValue, deathDate, eligible, excludedKeys, sizeMissing]);

  /** 지금 있는 가업 자산만 — 지운 카드의 id는 세지 않는다 */
  const linkedOf = (b: AdditionalFamilyBusiness) =>
    (b.estateItemIds ?? []).filter((id) => assets.some((a) => a.id === id));
  const linkedTo = (assetId: string) => list.findIndex((b) => b.estateItemIds?.includes(assetId));

  const hasData = list.some(
    (b) =>
      b.operatingYears > 0 || b.businessValue > 0 || b.estateItemIds?.length || (b.label ?? "").trim() || b.enterpriseSize ||
      b.isInOpportunityDevelopmentZone || b.ofzWorkforceRatio50PlusMet || b.businessType || b.isEligibleIndustry ||
      b.decedentMajorShareholdingMet || b.decedentCEORequirementMet || b.heirTwoYearEngagement ||
      b.heirOfficerByFilingDeadline || b.heirCEOWithinTwoYears,
  );

  const handleToggleOn = () => onChange([{ operatingYears: 0, businessValue: 0 }]);
  const handleToggleOff = () => {
    if (!hasData) {
      onChange(undefined);
      return;
    }
    setDiscardOpen(true);
  };

  const updateItem = (idx: number, patch: Partial<AdditionalFamilyBusiness>) => {
    onChange(list.map((b, i) => (i === idx ? { ...b, ...patch } : b)));
  };
  const addItem = () => onChange([...list, { operatingYears: 0, businessValue: 0 }]);
  const removeItem = (idx: number) => {
    const next = list.filter((_, i) => i !== idx);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      <ToggleCard
        lawLinks={usesPre2016FamilyBusinessNumbering(deathDate) ? undefined : "상증칙"}
        tone="sky"
        title={usesPre2016FamilyBusinessNumbering(deathDate) ? "복수가업 순차공제" : "복수가업 순차공제 (상증령 §15④ · 상증칙 §5)"}
        description={
          isActive
            ? "피상속인이 둘 이상의 독립된 가업을 영위 — 영위연수 긴 가업부터 순차 공제. 총한도는 가장 긴 기업의 한도."
            : "둘 이상의 독립된 가업을 상속하는 경우 체크. 추가 가업의 영위연수와 재산을 고릅니다."
        }
        checked={isActive}
        onCheckedChange={(v) => (v ? handleToggleOn() : handleToggleOff())}
      />

      {isActive && (
        <div className="rounded-md border border-sky-200 bg-sky-50/40 dark:bg-sky-950/10 dark:border-sky-800 p-3 space-y-3">
          {usesPre2016FamilyBusinessNumbering(deathDate) && (
            <p className="text-caption text-amber-700 dark:text-amber-300">
              2016.2.4. 이전 상속에는 복수가업 순차공제를 정한 조문(상증령 §15④·상증칙 §5)이 없었습니다. 아래 계산을
              적용할 수 있는지는 확인 필요합니다.
            </p>
          )}
          <p className="text-caption text-sky-700 dark:text-sky-300">
            주 가업(위에서 입력한 가업)에 더해 추가 가업을 입력하세요. 업종·지분·재직·상속인 요건·규모는 기업마다
            판정하며, 요건을 갖추지 못한 가업은 그 가업만 공제에서 빠집니다. 여기서 고른 자산은 주 가업에서 빠집니다.
          </p>

          {list.map((b, idx) => (
            <div
              key={idx}
              className="rounded-lg border border-sky-200 bg-white/60 dark:bg-sky-950/20 p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-sky-200 text-micro font-bold text-sky-800 select-none">
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={b.label ?? ""}
                  onChange={(e) => updateItem(idx, { label: e.target.value || undefined })}
                  placeholder="가업 이름 (선택)"
                  className="flex-1 rounded-md border border-input bg-background px-2 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <button
                  type="button"
                  onClick={() => removeItem(idx)}
                  className="rounded-md px-2 py-1 text-caption font-medium text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 dark:text-rose-400"
                >
                  삭제
                </button>
              </div>
              {/* 영위 연수보다 앞 — 업종 구분을 고르기 전·직접 입력(한도가 영위 연수로 정해진다)에도 보인다 */}
              {b.businessType !== "individual" && <FbIncorporationAdditionalNotice idx={idx} deathDate={deathDate} />}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <label className="space-y-1">
                  <span className="block text-caption font-medium text-sky-700 dark:text-sky-300">
                    영위 연수
                  </span>
                  <DecimalInput
                    value={b.operatingYears > 0 ? String(b.operatingYears) : ""}
                    onChange={(v) => {
                      if (!v.includes(".")) updateItem(idx, { operatingYears: parseDecimal(v) || 0 }); // 만 연수만
                    }}
                    unit="년"
                  />
                </label>
                {linkedOf(b).length > 0 ? (
                  <div className="space-y-1" data-testid={`fb-additional-linked-value-${idx}`}>
                    <span className="block text-caption font-medium text-sky-700 dark:text-sky-300">
                      가업상속인이 받은 몫 (원)
                    </span>
                    <p className="py-1.5 text-right font-mono text-sm tabular-nums">{formatKRW(linkedValues?.[idx] ?? 0)}</p>
                  </div>
                ) : (
                  (allowTyped || b.businessValue > 0) && (
                    <label className="space-y-1">
                      <span className="block text-caption font-medium text-sky-700 dark:text-sky-300">
                        가업상속재산가액
                      </span>
                      <CurrencyInput
                        label="가업상속재산가액"
                        hideLabel
                        value={b.businessValue > 0 ? String(b.businessValue) : ""}
                        onChange={(v) => updateItem(idx, { businessValue: parseAmount(v) })}
                      />
                    </label>
                  )
                )}
              </div>
              <div className="space-y-1.5" data-testid={`fb-additional-assets-${idx}`}>
                <p className="text-caption font-medium text-sky-700 dark:text-sky-300">이 가업의 재산</p>
                {assets.length === 0 ? (
                  <p className="text-caption text-muted-foreground">
                    재산·주식 카드에서 「가업상속 재산」으로 분류하면 여기서 고를 수 있습니다.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {assets.map((a) => {
                      const owner = linkedTo(a.id);
                      return (
                        <ToggleCard
                          key={a.id}
                          variant="chip"
                          tone="sky"
                          title={a.name?.trim() || "이름 없는 자산"}
                          checked={owner === idx}
                          disabled={owner >= 0 && owner !== idx}
                          disabledReason="다른 추가 가업에서 골랐습니다"
                          onCheckedChange={(on) =>
                            updateItem(idx, {
                              estateItemIds: on
                                ? [...linkedOf(b), a.id]
                                : linkedOf(b).filter((id) => id !== a.id),
                            })
                          }
                        />
                      );
                    })}
                  </div>
                )}
              </div>
              {/* 직접 입력한 공제액에는 요건을 판정하지 않는다 */}
              {!hidePreview && (
                <FbAdditionalBusinessRequirementFields
                  idx={idx}
                  business={b}
                  deathDate={deathDate}
                  spouseFulfills={spouseFulfills}
                  decedentEarlyDeath={decedentEarlyDeath}
                  onChange={(patch) => updateItem(idx, patch)}
                />
              )}
              {!hidePreview && (
                <FbAdditionalBusinessScaleFields
                  idx={idx}
                  business={b}
                  deathDate={deathDate}
                  onChange={(patch) => updateItem(idx, patch)}
                />
              )}
              {!hidePreview && excludedKeys?.has(idx + 1) && (
                <div className="text-micro text-amber-800 dark:text-amber-300" data-testid={`fb-additional-excluded-${idx}`}>
                  <p className="font-semibold">이 가업은 공제에서 빠집니다</p>
                  {judged.find((j) => j.key === idx + 1)?.reasons.map((r) => (
                    <p key={r}>{familyBusinessReasonLabel(r, { deathDate, isMedium: b.enterpriseSize === "medium" })}</p>
                  ))}
                </div>
              )}
              {(b.businessValue > 0 || linkedOf(b).length > 0) && b.operatingYears > 0 && b.operatingYears < 10 && (
                <p className="text-micro text-rose-700 dark:text-rose-400">
                  ⚠️ 영위 10년 미만은 가업이 아닙니다 ({inheritanceDeductionArticles(deathDate).familyDefinition} 가업 정의).
                </p>
              )}
            </div>
          ))}

          <button
            type="button"
            onClick={addItem}
            className="w-full rounded-md border border-dashed border-sky-300 py-2 text-xs font-medium text-sky-700 hover:bg-sky-100/50 dark:text-sky-300 dark:hover:bg-sky-900/20"
          >
            + 추가 가업
          </button>

          {/* 미리보기 — 엔진 단일 소스 순차공제 */}
          {/* 자격 미충족이면 «왜 0인지»를 말한다 — 조용히 숨기면 사용자가 이유를 알 수 없다. (IG-123) */}
          {!hidePreview && eligible === false && list.length > 0 && (
            <div
              className="rounded-md border border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/20 p-2 text-caption text-amber-800 dark:text-amber-200"
              data-testid="fb-multi-preview-ineligible"
            >
              주 가업이 자격 미충족이라 순차공제가 적용되지 않습니다 — 실제 공제액은 0원입니다. 주 가업의 사유가 기업마다
              판정하는 것뿐이면, 요건을 갖춘 추가 가업이 대신 공제받습니다.
            </div>
          )}
          {!hidePreview && preview && (
            <div className="rounded-md border border-sky-300 bg-sky-100/60 dark:bg-sky-900/30 dark:border-sky-700 p-2 space-y-1.5">
              <p className="text-caption font-semibold text-sky-800 dark:text-sky-200">
                순차공제 미리보기 (총한도 {formatKRW(preview.totalCap)})
              </p>
              <div className="space-y-0.5 text-micro text-sky-800 dark:text-sky-300">
                {preview.lineItems.map((li) => (
                  <div key={li.order} className="flex justify-between gap-2">
                    <span>
                      {li.order}순위 {li.label} (영위 {li.operatingYears}년)
                    </span>
                    <span className="font-mono tabular-nums">{formatKRW(li.deduction)}</span>
                  </div>
                ))}
                <div className="flex justify-between gap-2 border-t border-sky-300 pt-1 font-semibold">
                  <span>복수가업 공제 합계</span>
                  <span className="font-mono tabular-nums">{formatKRW(preview.totalDeduction)}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>복수가업 입력을 삭제할까요?</DialogTitle>
            <DialogDescription>
              입력한 추가 가업 정보가 모두 삭제됩니다. 단일 가업 공제로 돌아갑니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setDiscardOpen(false)}
              className="rounded-md border border-input px-3 py-1.5 text-sm hover:bg-accent"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(undefined);
                setDiscardOpen(false);
              }}
              className="rounded-md bg-rose-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-rose-700"
            >
              삭제
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
