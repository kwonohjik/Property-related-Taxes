/**
 * «기사용 기본공제»(자산 폼) — 단건 ⑧ 상한과 다건의 미반영 안내.
 *
 * 다건은 공통 설정의 『연간 기사용 기본공제』만 쓴다. 자산 폼의 값은 요청에 실리지 않는다(`buildPropertyPayload`).
 */
import { maxAnnualBasicDeductionUsed } from "@/lib/tax-engine/long-residence-basic-deduction";
import { parseAmount } from "./number-parse";
import { receiveOnlyTransferDateOf } from "./redev-field-scope";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { PropertyItem } from "@/lib/stores/multi-transfer-tax-store";

/** 다건에 끼워 넣은 감면·공제 단계 — 입력칸 대신 내는 안내 */
export const EMBEDDED_PRIOR_BASIC_DEDUCTION_NOTICE = "이미 쓴 기본공제는 공통 설정의 『연간 기사용 기본공제』에 입력하세요.";

/** 단건 상한 — ⑫ `addPropertyRefines`와 같은 함수·같은 연도(④가 싣는 양도일) */
export function priorBasicDeductionCap(form: TransferFormData): number {
  const date = receiveOnlyTransferDateOf(form.assets ?? []) || form.transferDate || "";
  return maxAnnualBasicDeductionUsed(Number(date.slice(0, 4)));
}

/** 단건 ⑧ — 상한 초과 문구. 양도일이 비었으면 0단계가 먼저 막는다. */
export function priorBasicDeductionIssue(form: TransferFormData): string | null {
  if (!form.transferDate) return null;
  const cap = priorBasicDeductionCap(form);
  if (parseAmount(form.annualBasicDeductionUsed) <= cap) return null;
  return `기사용 기본공제는 연간 기본공제 한도(${cap.toLocaleString("ko-KR")}원)를 넘을 수 없습니다.`;
}

/**
 * 자산 폼에 남은 값(단건·이력에서 넘어온 것) — 공통 설정 칸 옆 안내.
 * 자동 합산하지 않는다: 그 금액을 쓴 양도가 이 다건에 이미 들어 있을 수 있다.
 */
export function ignoredAssetPriorBasicDeductionNotices(properties: PropertyItem[]): string[] {
  return properties.flatMap((p) => {
    const used = parseAmount(p.form.annualBasicDeductionUsed);
    return used > 0
      ? [`${p.propertyLabel}에 적힌 기사용 ${used.toLocaleString("ko-KR")}원은 반영되지 않습니다. 이 다건에 포함되지 않은 양도에서 쓴 금액이면 여기에 입력하세요.`]
      : [];
  });
}
