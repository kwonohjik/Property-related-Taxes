"use client";

/**
 * 양도기한 질문 — 수도권 소재 아파트인가 (조특법 §97①·§97의2①·§98①③ 괄호). 네 조문 입력 폼이 함께 쓴다.
 * 2030~2031년 양도에서만 결과를 가르므로 그때만 보인다(`capitalApartmentAnswerRequired` — ⑧·엔진과 같은 술어).
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { capitalApartmentAnswerRequired } from "@/lib/tax-engine/transfer-reductions/capital-apartment-sale-deadline";

interface Props {
  /** 감면 행 유형 — `data-field`·라디오 name */
  type: string;
  /** 조·항 표기 (예: 「§97①」) */
  article: string;
  transferDate?: string;
  value: boolean | null | undefined;
  onChange: (v: boolean) => void;
  sectionNum?: string;
}

export function asksCapitalApartment(transferDate: string | undefined): boolean {
  return capitalApartmentAnswerRequired(toOptionalDate(transferDate || undefined));
}

export function CapitalApartmentDeadlineCard({ type, article, transferDate, value, onChange, sectionNum }: Props) {
  if (!asksCapitalApartment(transferDate)) return null;
  const answered = typeof value === "boolean";
  return (
    <ToneCard tone="rose" sectionNum={sectionNum} title="양도기한 — 수도권 소재 아파트">
      <p className="mb-1.5 text-micro text-rose-800 dark:text-rose-200">
        조특법 {article} — 2031.12.31.까지 양도해야 적용됩니다. 수도권(서울·인천·경기)에 소재하는 아파트는
        2029.12.31.까지입니다.
      </p>
      <RadioCardGroup
        data-field={`reduction.${type}.isCapitalAreaApartment`}
        name={`isCapitalAreaApartment_${type}`}
        layout="inline"
        tone="rose"
        value={!answered ? "" : value ? "yes" : "no"}
        onChange={(v) => onChange(v === "yes")}
        options={[
          { value: "yes", label: "수도권 소재 아파트" },
          { value: "no", label: "아님 (수도권 밖 또는 아파트가 아닌 주택)" },
        ]}
      />
      {!answered && (
        <p className="mt-1 text-micro text-rose-700 dark:text-rose-400">※ 반드시 선택하세요 (미선택 시 계산 불가)</p>
      )}
      {value === true && (
        <p className="mt-1 text-micro text-rose-700 dark:text-rose-400">양도일이 2029.12.31. 후라 이 특례를 적용하지 않습니다.</p>
      )}
    </ToneCard>
  );
}
