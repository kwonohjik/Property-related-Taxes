/**
 * ⑦ 농특세 서민주택 판정 결과 문장 — 화면 카드(`NatHousingDetailCard`)와 PDF(`acquisition-reduction-details-section`)가 같은 문장을 읽는다
 * (계획: docs/00-pm/acquisition-seomin-land-ratio.plan.md §7.4). 산식은 엔진이 정하고 echo(`natHousingScope`)·세액만 읽는다 — 여기서 세액을 다시 계산하지 않는다.
 * 일부만 서민주택(partial)일 때만 줄을 만든다. 변수 약어·`floor()` 없이 한국어로 풀어 쓴다.
 */
import type { AcquisitionTaxResult } from "@/lib/tax-engine/types/acquisition.types";
import type { StackedReduction } from "@/lib/tax-engine/types/acquisition-replacement.types";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

const KIND_LABEL: Record<string, string> = {
  collective: "공동주택",
  single_family: "단독주택",
  multi_household: "다가구주택",
};

const REASON_LABEL: Record<string, string> = {
  land_over_ratio: "부수토지 배율 초과",
  over_limit_units: "국민주택 규모 초과 가구",
};

export type NatHousingLinesInput = Pick<
  AcquisitionTaxResult,
  "natHousingScope" | "ruralSpecialTax" | "reductionAmount" | "ruralSpecialTaxOnReduction" | "ruralSpecialTaxReduction"
> & {
  /** §73 면제와 함께 적용된 다른 감면(순차 적용) — 감면분 농특세(9호)는 이 감면분에만 걸린다(§73 면제분은 비과세) */
  stackedReduction?: Pick<StackedReduction, "amount">;
};

export interface NatHousingLines {
  /** 판정 요약 한 줄 */
  verdict: string;
  /** 산식·세액 줄 */
  formulas: string[];
  /** 「확인 필요」 고지 */
  notices: string[];
  /** 근거 조문 */
  legalBasis: string;
}

export function natHousingResultLines(r: NatHousingLinesInput): NatHousingLines | null {
  const n = r.natHousingScope;
  if (!n || n.mode !== "partial" || n.nonScaleTaxBase === undefined || n.taxBase === undefined) return null;
  const kind = n.housingKind ? KIND_LABEL[n.housingKind] ?? n.housingKind : "주택";
  const part = `서민주택이 아닌 부분 과세표준 ${won(n.nonScaleTaxBase)}`;
  // 화면은 `FormulaText`가 `(분자) ÷ (분모)`를 분수로 그린다 — 피연산자는 각각 괄호로 묶는다
  const ratio = `(${part}) ÷ (전체 과세표준 ${won(n.taxBase)})`;
  const formulas: string[] = [];
  if (n.onerousNonScaleTaxBase !== undefined) {
    formulas.push(`부담부증여 — 서민주택이 아닌 부분 과세표준 중 유상분 ${won(n.onerousNonScaleTaxBase)} · 무상분 ${won(n.nonScaleTaxBase - n.onerousNonScaleTaxBase)}`);
  }
  formulas.push(
    `농어촌특별세 = ${part}에 표준세율 100분의 2(중과면 중과분을 더한 세율)를 적용한 취득세액 × 100분의 10 = ${won(r.ruralSpecialTax)}`,
  );
  const notices = [
    "배율을 넘는 토지분·국민주택 규모를 넘는 가구분만 과세한다는 해석은 법문과 조세심판원 2008지0037·2013지0928 유추이며 정면 해석례가 없습니다 — 확인 필요",
  ];
  if (n.reductionShareApplied === true) {
    if ((r.ruralSpecialTaxOnReduction ?? 0) > 0) {
      // 순차 적용이면 9호가 걸리는 감면세액은 함께 적용된 감면분이다(엔진 `acquisition-reduction-stack.ts` — §73 면제분은 비과세)
      const stacked = r.stackedReduction;
      const reductionText = stacked ? `함께 적용된 감면의 감면세액 ${won(stacked.amount)}` : `감면세액 ${won(r.reductionAmount)}`;
      formulas.push(`감면분 농어촌특별세 = ${reductionText} × ${ratio} × 100분의 20 = ${won(r.ruralSpecialTaxOnReduction ?? 0)}`);
    }
    if ((r.ruralSpecialTaxReduction ?? 0) > 0) {
      formulas.push(`농어촌특별세 부과분 감면 = 전체 과세표준 기준으로 줄어드는 농어촌특별세 × ${ratio} = ${won(r.ruralSpecialTaxReduction ?? 0)}`);
    }
    notices.unshift("감면액을 과세표준 비율로 나누는 방법은 법령에 없습니다 — 나누는 방법은 확인 필요");
  }
  const reasons = (n.partialReasons ?? []).map((c) => REASON_LABEL[c] ?? c);
  return {
    verdict: `서민주택 판정: 일부만 서민주택 — 주택 유형 ${kind}${reasons.length > 0 ? `, ${reasons.join("·")}` : ""}`,
    formulas,
    notices,
    legalBasis: n.legalBasis,
  };
}
