import type { ReactNode } from "react";
import { HorizontalScrollContainer } from "@/components/calc/shared/HorizontalScrollContainer";

/**
 * 흰 종이 서식 본문 — 좁은 화면에서 칸 폭을 지키고 가로로 스크롤한다(금액 nowrap이 칸을 넘어 겹치지 않게).
 * 인쇄에서는 최소 폭·스크롤을 푼다.
 */
export function FormPaperScroll({ children }: { children: ReactNode }) {
  return (
    <HorizontalScrollContainer hint={null} contentPadding="p-0" scrollbarClassName="md:hidden">
      <div className="min-w-[560px] print:min-w-0">{children}</div>
    </HorizontalScrollContainer>
  );
}
