/**
 * 주택→상가 용도변경으로 장기보유특별공제 기산일이 용도변경일로 옮겨진 카드의 표시 문구.
 *
 * 엔진 echo `lthdConversionStart`가 있을 때만 값이 있다 — 기산일이 옮겨지지 않은 카드와 echo가 없는 옛 이력은 종전 문구 그대로다.
 */
import type { PerPropertyBreakdown } from "@/lib/tax-engine/types/transfer-aggregate.types";

const RULING = "사전-2022-법규재산-0684";

type WithEcho = Pick<PerPropertyBreakdown, "lthdConversionStart">;

/** 상세명세서 자산별 장특 산식 꼬리 — 「 (용도변경일 2021-08-07부터 보유 4년)」 */
export function lthdConversionFormulaTail(p: WithEcho): string {
  const s = p.lthdConversionStart;
  return s ? ` (용도변경일 ${s.date}부터 보유 ${s.years}년)` : "";
}

/** 상세명세서 장특 행 설명 한 줄 */
export function lthdConversionRowNote(properties: readonly WithEcho[]): string | undefined {
  return properties.some((p) => p.lthdConversionStart)
    ? `용도변경 당시 장기보유특별공제에서 제외되는 중과 주택 — 용도변경일부터 보유기간 계산 (${RULING})`
    : undefined;
}

/** 신고서 항목 주석 — 보유기간 칸(취득일부터)과 공제율이 왜 다른지 */
export function lthdConversionHoldingNote(p: WithEcho): string | undefined {
  const s = p.lthdConversionStart;
  return s ? `장기보유특별공제는 용도변경일 ${s.date}부터 보유 ${s.years}년으로 계산 (${RULING})` : undefined;
}
