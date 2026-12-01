import type { ReactNode } from "react";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { TONE, type Tone } from "@/components/calc/shared/tones";

/**
 * 모달 안 한 줄 안내 박스 — `<ToneCard>`(톤 단일 소스) 위에 좁은 여백만 얹은 얇은 래퍼.
 *
 * 종전에는 `rounded-md bg-violet-50 … text-violet-700` 인라인 톤이 파일마다 복제돼 tones.ts 변경을
 * 따라가지 못했다(F-42). 글자색도 `TONE[tone].title` 에서 가져온다.
 * `testId`는 문장을 감싼 `<p>`에 붙는다(이전 인라인 `<p data-testid>` 와 같은 요소).
 */
export function BuildingStdToneNote({
  tone,
  size = "xs",
  testId,
  children,
}: {
  tone: Tone;
  /** `xs`=text-xs · `caption`=text-caption (종전 인라인 안내와 같은 두 크기) */
  size?: "xs" | "caption";
  testId?: string;
  children: ReactNode;
}) {
  return (
    <ToneCard tone={tone} bodyClassName="space-y-0" className="rounded-md px-2.5 py-1.5">
      <p
        data-testid={testId}
        className={`${size === "xs" ? "text-xs" : "text-caption"} ${TONE[tone].title}`}
      >
        {children}
      </p>
    </ToneCard>
  );
}
