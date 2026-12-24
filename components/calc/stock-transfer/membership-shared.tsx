"use client";

/** 회원권(시설물이용권) 입력 블록 공용 조각 — 금액 칸과 추계 방식 선택지 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";

export type FacilityMethod = "actual" | "sale_case" | "appraisal" | "estimated";

export const FACILITY_METHOD_OPTIONS: Array<{ value: FacilityMethod; label: string; description: string }> = [
  { value: "actual", label: "실지거래가액", description: "계약서 등으로 취득가액을 확인한 경우" },
  { value: "sale_case", label: "매매사례가액", description: "취득일 전후 3개월 이내 같은 종류 회원권의 매매사례" },
  { value: "appraisal", label: "감정가액", description: "취득일 전후 3개월 이내 감정평가액" },
  { value: "estimated", label: "환산취득가액", description: "양도가액에 취득 당시 시가표준액을 곱하고 양도 당시 시가표준액으로 나눈 값" },
];

/** 화면의 4개 방식 ↔ 폼 필드 2개(산정 방식 + 추계 종류) */
export function facilityMethodOf(mode: string, basis: string): FacilityMethod {
  if (mode === "sale_case") return basis === "appraisal" ? "appraisal" : "sale_case";
  return mode === "estimated" ? "estimated" : "actual";
}

export function facilityMethodFields(method: FacilityMethod): {
  mode: "actual" | "sale_case" | "estimated";
  basis?: "sale_case" | "appraisal";
} {
  if (method === "sale_case" || method === "appraisal") return { mode: "sale_case", basis: method };
  return { mode: method };
}

/** 금액 한 칸 */
export function Money({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string | undefined;
  onChange: (v: string) => void;
}) {
  return (
    <FieldCard label={label} required hint={hint} unit="원">
      <CurrencyInput label={label} hideLabel hideUnit value={value ?? ""} onChange={onChange} />
    </FieldCard>
  );
}
