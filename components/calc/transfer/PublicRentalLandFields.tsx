"use client";

/** 공공매입임대주택 건설 목적 토지 감면(조특법 §97의10) 입력 — Step5 서브패널. 신고 시기는 폼-전역 값(중과 완화 질문과 공용)이다. */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { FiledFrom2027Radio } from "@/components/calc/transfer/SurchargeReliefQuestion";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { toOptionalDate } from "@/lib/api/date-coerce";
import type { AssetReductionForm, TransferFormData } from "@/lib/stores/calc-wizard-store";
import { isPublicRentalLandRetroPeriod } from "@/lib/tax-engine/public-rental-land-reduction";

type Value = Extract<AssetReductionForm, { type: "public_rental_land" }>;

export function PublicRentalLandFields({
  name,
  hasOtherReduction,
  value,
  transferDate,
  filedFrom2027,
  onChange,
  onFiledChange,
}: {
  name: string;
  /** 같은 자산에 다른 감면도 골랐는가 — 하나만 적용된다(조특법 §127⑦) */
  hasOtherReduction: boolean;
  value: Value;
  transferDate: string;
  filedFrom2027: TransferFormData["filedFrom2027"];
  onChange: (patch: Partial<Value>) => void;
  onFiledChange: (v: "yes" | "no" | "unknown") => void;
}) {
  const date = toOptionalDate(transferDate);
  const retro = !!date && isPublicRentalLandRetroPeriod(date) && value.prlQualified === "yes";
  return (
    <div className="rounded-lg border border-dashed border-primary/40 bg-primary/3 p-4 space-y-4">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="text-xs font-medium text-primary">공공매입임대주택 건설용 토지 감면 (조특법 §97의10)</p>
          <LawArticleModal legalBasis="조세특례제한법 §97의10" label="§97의10" />
        </div>
        <p className="text-xs text-muted-foreground mt-1">
          2028.12.31.까지 양도한 토지의 양도소득세를 15% 감면합니다. 2027.1.1. 전에 양도했으면 10%입니다. 건물을 함께 팔았으면 토지분만 감면합니다.
        </p>
      </div>
      <div className="space-y-1.5" data-field="reduction.public_rental_land.prlQualified" data-testid={`prl-qualified-${name}`}>
        <p className="text-xs font-medium">다음을 모두 충족합니까?</p>
        <ul className="list-disc pl-4 text-xs text-muted-foreground space-y-0.5">
          <li>양수인이 공공주택사업자(LH·지방공사 등)와 공공매입임대주택을 지어 넘기기로 약정한 사업자이다</li>
          <li>그 주택을 짓기 위한 토지이다</li>
          <li>양도인이 거주자이다</li>
        </ul>
        <RadioCardGroup
          name={`prl-qualified-${name}`}
          tone="emerald"
          layout="inline"
          value={value.prlQualified}
          onChange={(v) => onChange({ prlQualified: v as Value["prlQualified"] })}
          options={[
            { value: "yes", label: "예" },
            { value: "no", label: "아니오" },
            { value: "unknown", label: "모릅니다" },
          ]}
        />
        <p className="text-xs text-muted-foreground">신고할 때 약정을 증명하는 서류를 세액감면신청서에 붙여야 합니다(조특령 §97의10③).</p>
      </div>
      {hasOtherReduction && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-300">
          같은 토지에는 감면을 하나만 적용합니다(조특법 §127⑦). 계산기는 한도 전 감면세액이 큰 쪽을 적용하며, 5년 한도로 줄어드는 금액과 농어촌특별세는 비교하지 않습니다.
          감면을 하나씩만 골라 계산한 뒤 총 납부세액을 비교하세요.
        </p>
      )}
      {retro && <FiledFrom2027Radio name={`land-${name}`} value={filedFrom2027} onChange={onFiledChange} />}
      {retro && filedFrom2027 === "yes" && (
        <div className="space-y-1.5" data-field="reduction.public_rental_land.prlRule" data-testid={`prl-rule-${name}`}>
          <p className="text-xs font-medium">어느 규정을 적용합니까? (법률 제22152호 부칙 제59조 ②)</p>
          <RadioCardGroup
            name={`prl-rule-${name}`}
            tone="emerald"
            value={value.prlRule}
            onChange={(v) => onChange({ prlRule: v as Value["prlRule"] })}
            options={[
              { value: "amended", label: "개정규정 15%", description: "공익수용 계열(§77·§77의2·§77의3) 감면과 합쳐 연 2억원 · 5년 3억원 한도(§133②)" },
              { value: "prior", label: "종전 규정 10%", description: "종합한도에 합산하지 않습니다(부칙 제35조 ③)" },
            ]}
          />
        </div>
      )}
    </div>
  );
}
