"use client";

/**
 * 감정평가수수료 공제 입력 (상속 §25①2호·§20의3 / 증여 §55①·§46의2 준용) — 상속·증여 공용.
 * ExemptionChecklist(`components/calc/exemption/`)와 동일하게 양 폼이 import.
 *
 * 3종(§20의3①): 1호 부동산(500만) / 2호 비상장(법인·기관 조합마다 1천만) / 3호 유형재산(500만).
 * 1호는 감정가액으로 신고한 경우에만 공제(§20의3②) — hasAppraisalAsset 으로 hint 안내.
 */

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DateInput } from "@/components/ui/date-input";
import { giftAppraisalFeeDateNeeds } from "@/lib/calc/gift-required-inputs";
import { Button } from "@/components/ui/button";
import { unlistedFeeRows } from "@/lib/calc/appraisal-fee-form";
import { parseAmount } from "@/lib/calc/number-parse";
import type { AppraisalFeeFormFields } from "@/lib/calc/appraisal-fee-form";

interface AppraisalFeeSectionProps {
  taxType: "inheritance" | "gift";
  value: AppraisalFeeFormFields;
  onChange: (patch: Partial<AppraisalFeeFormFields>) => void;
  /** 감정가액("appraisal") 평가 자산 존재 여부 — 1호 §20의3② eligibility hint */
  hasAppraisalAsset: boolean;
  /** 증여일 — 옛 한도 구간에서만 신청일·감정일 칸을 연다. 상속은 넘기지 않는다 */
  giftDate?: string;
}

const subCardClass =
  "space-y-2 rounded-md border border-sky-200 bg-sky-50/40 p-2 dark:border-sky-900 dark:bg-sky-950/20";
const subTitleClass = "text-caption font-semibold text-sky-700 dark:text-sky-300";

export function AppraisalFeeSection({
  taxType,
  value,
  onChange,
  hasAppraisalAsset,
  giftDate,
}: AppraisalFeeSectionProps) {
  const dateNeeds = giftAppraisalFeeDateNeeds(giftDate ?? "", {
    unlisted: unlistedFeeRows(value).reduce((a, b) => a + b, 0),
    tangible: parseAmount(value.appraisalTangibleFee),
  });
  /** 증여는 상증령 §46의2가 §20의3의 「상속세」를 「증여세」로 읽는다 */
  const taxName = taxType === "inheritance" ? "상속세" : "증여세";
  const lawLabel =
    taxType === "inheritance" ? "§25①2호·시행령 §20의3" : "§55①·시행령 §46의2";

  const moreFees = value.appraisalUnlistedMoreFees ?? [];
  /** 옛 저장분 — 합계 1칸에 법인 수·기관 수로 한도를 늘려 둔 입력 */
  const legacyCounts =
    moreFees.length === 0 &&
    Math.max(1, parseAmount(value.appraisalUnlistedTargetCount ?? "")) *
      Math.max(1, parseAmount(value.appraisalUnlistedAgencyCount ?? "")) >
      1;

  return (
    <div className="space-y-3 rounded-lg border border-violet-200 bg-violet-50/40 p-3 dark:border-violet-900 dark:bg-violet-950/20">
      <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
        감정평가수수료 공제 ({lawLabel})
      </p>
      <p className="text-caption text-violet-700 dark:text-violet-300/80">
        재산 평가에 든 감정평가 수수료를 과세표준에서 공제합니다. 해당 항목만 입력하세요(미입력 시 0).
      </p>

      {/* 1호 부동산 등 */}
      <div className={subCardClass}>
        <p className={subTitleClass}>1호 · 부동산 등 감정평가</p>
        <CurrencyInput
          label="감정평가법인 수수료"
          value={value.appraisalRealEstateFee}
          onChange={(v) => onChange({ appraisalRealEstateFee: v })}
          hint={
            hasAppraisalAsset
              ? `「감정평가법」 감정평가법인등의 ${taxName} 납부목적용 평가 수수료만 (500만원 한도, 시행령 §20의3①1호).`
              : `${taxName} 납부목적용 평가의 감정가액으로 신고한 경우에만 공제됩니다(시행령 §20의3①1호·②). 현재 감정가액 평가 자산이 없어 공제되지 않습니다.`
          }
        />
      </div>

      {/* 2호 비상장주식 신용평가 */}
      <div className={subCardClass}>
        <p className={subTitleClass}>2호 · 비상장주식 신용평가</p>
        <CurrencyInput
          label="신용평가전문기관 수수료"
          value={value.appraisalUnlistedFee}
          onChange={(v) => onChange({ appraisalUnlistedFee: v })}
          hint="평가심의위원회가 평가를 의뢰해 납세자가 부담한 수수료만(시행령 §49의2⑨). 납세자가 직접 맡긴 평가는 대상이 아닙니다. 평가대상 법인·평가기관 조합마다 한 칸씩 입력하세요 — 칸마다 1천만원 한도입니다(§20의3③)."
        />
        {moreFees.map((fee, i) => (
          <div key={i} className="flex items-end gap-2">
            <div className="flex-1">
              <CurrencyInput
                label={`신용평가전문기관 수수료 ${i + 2}`}
                value={fee}
                onChange={(v) =>
                  onChange({ appraisalUnlistedMoreFees: moreFees.map((f, j) => (j === i ? v : f)) })
                }
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`수수료 ${i + 2} 삭제`}
              onClick={() => onChange({ appraisalUnlistedMoreFees: moreFees.filter((_, j) => j !== i) })}
            >
              삭제
            </Button>
          </div>
        ))}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onChange({ appraisalUnlistedMoreFees: [...moreFees, ""] })}
        >
          법인·평가기관 추가
        </Button>
        {legacyCounts && (
          <p className="text-caption text-amber-700 dark:text-amber-300">
            저장된 입력은 합계 한 칸과 법인 수·기관 수 방식입니다. 법인·평가기관 조합마다 나눠 다시 입력하세요 —
            지금은 첫 칸 금액에 1천만원 한도만 적용됩니다.
          </p>
        )}
        {dateNeeds.applicationDate && (
          <FieldCard
            label="평가심의위원회 평가 신청일"
            required
            hint="2006.2.9. 전 신청분은 1호·2호 수수료를 합해 1천만원까지이며, 위원회가 제시한 평가가액으로 신고·납부한 경우에만 공제합니다(대통령령 제19333호 부칙 제2항)."
          >
            <DateInput
              data-testid="appraisal-unlisted-apply-date"
              value={value.appraisalUnlistedApplyDate ?? ""}
              onChange={(v) => onChange({ appraisalUnlistedApplyDate: v })}
            />
          </FieldCard>
        )}
      </div>

      {/* 3호 유형재산 */}
      <div className={subCardClass}>
        <p className={subTitleClass}>3호 · 서화·골동품 등 유형재산</p>
        <CurrencyInput
          label="유형재산 감정수수료"
          value={value.appraisalTangibleFee}
          onChange={(v) => onChange({ appraisalTangibleFee: v })}
          hint="서화·골동품 등 유형재산 평가 감정수수료 (500만원 한도)."
        />
        {dateNeeds.appraisalDate && (
          <FieldCard
            label="감정평가를 한 날"
            required
            hint="2014.2.21. 전에 감정한 분은 3호 규정이 없어 공제하지 않습니다(대통령령 제25195호 부칙 §6)."
          >
            <DateInput
              data-testid="appraisal-tangible-date"
              value={value.appraisalTangibleDate ?? ""}
              onChange={(v) => onChange({ appraisalTangibleDate: v })}
            />
          </FieldCard>
        )}
      </div>
    </div>
  );
}
