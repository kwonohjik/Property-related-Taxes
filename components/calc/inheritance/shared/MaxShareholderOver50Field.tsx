"use client";

/**
 * MaxShareholderOver50Field — §63③ 최대주주등 100분의 50 초과 보유 여부 (평가기준일 2000.1.1.~2019.12.31.).
 *
 * 기본 선택 없는 2택(3-state) — 미선택은 ⑧·⑫가 막는다(자동 안분·기본값 fallback 금지). 노출 여부는 호출부가
 * 엔진 단일 술어 `isOver50InputRequired`로 정한다. 상장·간편(공용 토글)·정식(V2)·증여의제 상장이익이 같은 칸을 쓴다.
 */

import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import type { RadioCardOption } from "@/components/calc/inputs/RadioCardGroup";
import type { ToggleCardTone } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";

type Choice = "over" | "within";

const OPTIONS: RadioCardOption<Choice>[] = [
  {
    value: "over",
    label: "50% 초과 보유",
    description: "가산율 100분의 30 (2003~2004 중소기업 100분의 15)",
    testId: "max-shareholder-over50-over",
  },
  {
    value: "within",
    label: "50% 이하 보유",
    description: "가산율 100분의 20 (2003~2004 중소기업 100분의 10)",
    testId: "max-shareholder-over50-within",
  },
];

interface Props {
  value: boolean | undefined;
  onChange: (v: boolean) => void;
  name: string;
  tone: ToggleCardTone;
  /** 검증 오류 → 입력칸 이동 앵커 */
  field?: string;
}

export function MaxShareholderOver50Field({ value, onChange, name, tone, field }: Props) {
  return (
    <div data-testid="max-shareholder-over50-field">
      <FieldCard
        label="최대주주등 보유비율 (§63③ 단서)"
        required
        stacked
        field={field}
        hint="최대주주등이 발행주식총수등(평가기준일 2017.1.1. 이후는 의결권 있는 발행주식총수 또는 출자총액)의 100분의 50을 초과 보유하는지 선택합니다. 평가기준일 2000.1.1.~2019.12.31.에만 가산율이 갈립니다."
      >
        <RadioCardGroup<Choice>
          lawLinks="상증법"
          layout="inline"
          name={name}
          value={value === undefined ? "" : value ? "over" : "within"}
          onChange={(v) => onChange(v === "over")}
          options={OPTIONS}
          tone={tone}
        />
      </FieldCard>
    </div>
  );
}
