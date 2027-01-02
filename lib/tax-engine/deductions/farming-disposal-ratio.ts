/**
 * 영농상속재산 일부 처분의 산입액 (§18의3④1호)
 *
 * 법률·시행령에는 처분 비율 문구가 없다. 근거는 상증칙 별지 제9호서식 부표 6 ㉖ = ㉓ × (㉔/㉕),
 * 기본통칙 18의3-16…1②(종전 18-0…3②2호, 상속개시일 현재 평가액 기준), 서면-2020-법규재산-4153이다.
 * 나눠 처분해 이미 추징한 분이 있는 경우의 계산은 해석례를 찾지 못했다(확인 필요).
 */
import { safeMultiplyThenDivide } from "../tax-utils";

/** 두 가액의 입력 오류 — 없으면 undefined. 화면·스키마·엔진이 함께 쓴다(전액으로 채우지 않는다) */
export function farmingDisposalValuesError(
  disposed?: number,
  total?: number,
  /** 공제받은 영농상속공제액 — 공제액은 영농상속 재산가액을 넘을 수 없다(§18의3① 「재산가액에 상당하는 금액」) */
  originalDeduction?: number,
): string | undefined {
  if (!disposed || disposed <= 0) return "처분한 영농상속재산 가액을 입력하세요.";
  if (!total || total <= 0) return "영농상속받은 재산 전체 가액을 입력하세요.";
  if (disposed > total) return "처분한 재산가액은 영농상속받은 재산 전체 가액을 넘을 수 없습니다.";
  if (originalDeduction !== undefined && total < originalDeduction) {
    return "영농상속받은 재산 전체 가액은 공제받은 영농상속공제액보다 작을 수 없습니다.";
  }
  return undefined;
}

/** 산입액 = 공제액 × 처분한 재산가액 ÷ 영농상속받은 재산가액 (원 미만 절사 — 끝수 규정은 없다) */
export function farmingDisposalAddback(originalDeduction: number, disposed?: number, total?: number): number {
  const error = farmingDisposalValuesError(disposed, total, originalDeduction);
  if (error) throw new Error(error);
  return safeMultiplyThenDivide(originalDeduction, disposed!, total!);
}
