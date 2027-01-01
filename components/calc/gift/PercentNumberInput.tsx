"use client";

/**
 * 지분율(%) 입력 — 저장은 숫자, 표시는 사용자가 친 문자열.
 *
 * 저장값만으로 표시하면 「1.」이 곧바로 「1」로 돌아가 「1.5」가 「15」로 입력된다.
 * 친 문자열이 저장값과 같은 수일 때는 그 문자열을, 밖에서 값이 바뀌면 저장값을 보인다.
 */
import { useState } from "react";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";

const toNumber = (text: string) => (text === "" ? undefined : Number(text));

export function PercentNumberInput({
  value,
  onChange,
  "data-testid": dataTestId,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  "data-testid"?: string;
}) {
  const [text, setText] = useState("");
  return (
    <DecimalInput
      data-testid={dataTestId}
      value={toNumber(text) === value ? text : String(value ?? "")}
      onChange={(v) => {
        setText(v);
        onChange(toNumber(v));
      }}
      unit="%"
    />
  );
}
