import { cn } from "@/lib/utils";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import type { MergeDateFields } from "@/lib/calc/transfer-tax-api-body-blocks";
import { mergeExemptionYearsLabel } from "@/lib/calc/one-house-era-labels";
import { ParentalCareParentAgeField } from "./ParentalCareParentAgeField";

// ============================================================
// 합가 특례 (P2) — Step 4 섹션
//
// 2026-09-29 E-1 한계(e1z) G4: `app/calc/transfer-tax/steps/step4-sections/`에서 옮겼다(JSX·testid 그대로).
// 증여세 부담부증여 양도 경로(`BurdenedGiftHousingFieldSet`)도 같은 사실(「소득세법 시행령」 §155④⑤)을 받아야 해서
// 같은 위젯을 쓴다 — 평행 UI를 만들지 않는다. props는 이 위젯이 읽고 쓰는 세 필드의 `Pick`으로 좁혔다(타입만).
// ============================================================


export function MergeDateSection({
  form,
  onChange,
  variant = "calculator",
}: {
  form: MergeDateFields;
  onChange: (d: Partial<MergeDateFields>) => void;
  /**
   * `gift` — 증여세 마법사의 부담부증여 양도세 섹션(1h-G1-4 · 결정 #25). 이 화면에는 세대 보유 주택 목록이 없어
   * 일시적 2주택 중첩(3주택)·합가에 따른 중과 경감/배제를 판정하지 않는다 — 판정하지 않는 혜택은 안내하지 않는다.
   */
  variant?: "calculator" | "gift";
}) {
  const hasAnyMerge = form.marriageDate || form.parentalCareMergeDate;
  const isGift = variant === "gift";

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">
        합가 특례{" "}
        <span className="text-xs text-muted-foreground font-normal">
          {isGift ? "(선택 — 혼인·동거봉양 합가 시 1세대1주택 비과세)" : "(선택 — 혼인·동거봉양 합가 시 1세대1주택 비과세·중과 배제)"}
        </span>
      </p>
      <div
        className={cn(
          "rounded-lg border px-4 py-3 space-y-4 transition-colors",
          hasAnyMerge ? "border-primary/40 bg-primary/5" : "border-border",
        )}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">혼인합가일</label>
            <DateInput
              data-testid="merge-date-marriage"
              value={form.marriageDate}
              onChange={(v) => onChange({ marriageDate: v })}
            />
            <p className="text-xs text-muted-foreground">
              {isGift
                ? `혼인합가 후 ${mergeExemptionYearsLabel({ kind: "marriage" })} 내 먼저 양도 시 1세대1주택 비과세(§155⑤)`
                : `혼인합가 후 ${mergeExemptionYearsLabel({ kind: "marriage" })} 내 먼저 양도 시 1세대1주택 비과세(§155⑤). 일시적 2주택(§155①)과 겹쳐 3주택이 된 경우도 적용됩니다(중과 배제는 §167의3①13호 — 2021.2.17. 이후 양도분). 중과는 그 밖에 2주택 10년·3주택↑ 5년(배우자 주택수 차감) 내 경감`}
            </p>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">동거봉양 합가일</label>
            <DateInput
              data-testid="merge-date-parental-care"
              value={form.parentalCareMergeDate}
              onChange={(v) => onChange({ parentalCareMergeDate: v })}
            />
            {/* MHS2612-MS-10 — 비증여 갈래만 구 §167의10①5호 문장(증여 화면은 중과를 판정하지 않는다) */}
            <p className="text-xs text-muted-foreground">
              {isGift
                ? `동거봉양 합가 후 ${mergeExemptionYearsLabel({ kind: "parental_care" })} 내 먼저 양도 시 1세대1주택 비과세(§155④)`
                : `동거봉양 합가 후 ${mergeExemptionYearsLabel({ kind: "parental_care" })} 내 먼저 양도 시 1세대1주택 비과세(§155④)·중과 배제. 일시적 2주택(§155①)과 겹쳐 3주택이 된 경우도 적용됩니다(중과 배제는 §167의3①13호 — 2021.2.17. 이후 양도분). 요양급여 갈래(§155④3호)는 2023.2.28. 전 양도분의 2주택 중과 배제(구 §167의10①5호)에는 없습니다.`}
            </p>
          </div>
        </div>
        {/* 동거봉양 합가일이 있으면 직계존속 연령 요건을 받는다(결정 #9) — 혼인합가에는 이 요건이 없다. */}
        {form.parentalCareMergeDate && (
          <ParentalCareParentAgeField
            value={form.parentalCareParentAge}
            onChange={(v) => onChange({ parentalCareParentAge: v })}
          />
        )}
        {hasAnyMerge && (
          <ToggleCard
            variant="card"
            tone="violet"
            title="세대 내 먼저 양도하는 주택"
            description={
              isGift
                ? "§155④⑤ 비과세는 합가·혼인 후 세대 내 먼저 양도하는 주택에만 적용됩니다. 이 양도가 합가 후 첫 양도이면 체크하세요. (양도 주택은 합가일 이전 또는 당일 취득분)"
                : "§155④⑤ 비과세와 2주택 중과배제(소득세법 시행령 §167의10①15호)는 합가·혼인 후 세대 내 먼저 양도하는 주택에만 적용됩니다. 이 양도가 합가 후 첫 양도이면 체크하세요. (양도 주택은 합가일 이전 또는 당일 취득분)"
            }
            checked={form.isFirstTransferredInMerge}
            onCheckedChange={(v) => onChange({ isFirstTransferredInMerge: v })}
          />
        )}
      </div>
    </div>
  );
}
