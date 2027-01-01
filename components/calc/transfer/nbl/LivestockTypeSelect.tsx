"use client";

/** 「소득세법 시행령」 별표 1의3 축종 선택 — 첫 축종·추가 축종 행이 함께 쓴다. */
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// 소득세법 시행령 별표 1의3 9개 구분 (사업종류 포함). 비고: 말·노새·당나귀=한우 사육 / 친칠라=토끼 / 개=돼지 / 여우=밍크.
const LIVESTOCK_OPTIONS = [
  { value: "hanwoo_breeding", label: "한우·육우 사육 (말·노새·당나귀 포함)" },
  { value: "hanwoo_fattening", label: "한우·육우 비육" },
  { value: "dairy", label: "유우(젖소)" },
  { value: "sheep", label: "양" },
  { value: "deer", label: "사슴" },
  { value: "rabbit", label: "토끼 (친칠라 포함)" },
  { value: "pig", label: "돼지 (개 포함)" },
  { value: "poultry", label: "가금" },
  { value: "mink", label: "밍크 (여우 포함)" },
] as const;

export function LivestockTypeSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v)}>
      <SelectTrigger>
        <SelectValue>{LIVESTOCK_OPTIONS.find((o) => o.value === value)?.label ?? "선택 안 함"}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {LIVESTOCK_OPTIONS.map((o) => (
          <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
