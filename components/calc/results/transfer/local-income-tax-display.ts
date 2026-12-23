/**
 * 지방소득세(양도소득분) 표시 — **단일 소스**.
 *
 * ## 조문 축 (🔴 G-29 정정)
 *
 * 「지방세법」 §103의3은 **세율** 조항이고 그 곱하는 대상은 §103②이 정한 **양도소득과세표준**
 * (=「소득세법」 §92에 따라 계산한 소득세의 과세표준)이다 — 「과세표준 = 결정세액 + 가산세」라는
 * 조문은 존재하지 않는다. 조문대로의 계보는 §103의2다:
 *
 *   1호 과세표준(§103②) × 세율(§103의3) = **산출세액**
 *   2호 산출세액 − 감면(§103의4)         = **결정세액**
 *   3호 결정세액 + §103의8 · §103의9② · 「지방세기본법」 §53~§55 가산세 = **총결정세액**
 *
 * 「소득세법」 §114조의2 환산가액적용가산세분이 지방소득세에 반영되는 근거는 §103의3이 아니라
 * **§103의9②**다 — 「감정가액 또는 환산취득가액의 **1천분의 5**에 해당하는 금액을 … 결정세액에
 * 더한다」. 결정세액과 **따로** 더하므로 끝수도 따로 자른다: `결정세액 × 10%` + 건물별 `가산세 × 10%`
 * (⌊가산세 ÷ 10⌋ = ⌊가액 × 0.5%⌋). 종전 `(결정세액 + 가산세) × 10%` 한 번 절사는 1원 많을 수 있었다.
 * 계산 정본: `lib/tax-engine/transfer-local-income-tax.ts`(`localIncomeTaxOf`).
 *
 * 국세기본법 §47의2~§47의4 신고불성실·납부지연 가산세는 §103의2 3호의 열거(§103의8 ·
 * §103의9② · 지방세기본법 §53~§55)에 **없다** — 그래서 지방소득세에 더해지지 않는다.
 * (§103의8은 더할 국세 가산세로 「소득세법」 §115만 열거하고 §114조의2는 열거하지 않는다.)
 * 엔진 3종이 모두 이 축이고 각각 주석으로 명시돼 있다:
 *   · 단건 `transfer-tax-finalize.ts` STEP 10 — localIncomeTaxOf(determinedTax, [penaltyTax])
 *   · 집계 `transfer-tax-aggregate-once.ts` STEP M-10 — localIncomeTaxOf(determinedTax, 자산별 penaltyTax)
 *   · 겸용 `transfer-tax-mixed-use-totals.ts` — resolveLocalIncomeTax (겸용엔 §114조의2가 없다)
 *
 * 🔴 US-29 — 반대로 **지방세기본법 §53~§55 가산세는 §103의2 3호가 열거**한다. 「대상이 아니다」는 국기법 가산세에
 * 한정된 말이다. 엔진(`transfer-tax-local-income-penalty.ts`)이 지방 법정기한(소득세 기한 + 2개월 → 지방세기본법 §24①)으로
 * 지방 가산세를 **본세와 별도로** 산정해 총 납부세액에 더한다(`result.localIncomePenalty`) — 이 문구의 지방소득세
 * 산출세액(본세)에는 넣지 않는다. 산정 가정은 결과 화면 고지(`@/lib/calc/local-income-penalty-notice`)에 있다.
 *
 * 🔴 **왜 이 파일이 생겼나** — 종전에는 표시부가 이 값을 **네 벌로 다시 계산**했고 그중 셋이
 * 국기법 가산세를 base에 넣었다. 「지방소득세 산출세액」이 「지방세 결정세액」보다 큰데
 * 사이의 「지방세 감면세액」은 0이라, 화면이 스스로 반증하는 등식을 출력했다.
 *
 * ⚠️ **값은 다시 계산하지 않는다.** 지방소득세가 소득세의 10%와 같은 결과는 감면세액을 0으로 적으므로
 * 「산출세액 ≡ 결정세액 ≡ 엔진 `localIncomeTax`」다. 두 번째 계산은 드리프트만 만든다.
 * 이 모듈이 제공하는 것은 **산식 문구에 쓸 §114조의2분 해석**뿐이다.
 *
 * anchor: `__tests__/components/transfer-local-tax-base.anchor.test.ts`
 */
import type { TransferTaxResult } from "@/lib/tax-engine/transfer-tax";
import type { LocalIncomeTaxDetail } from "@/lib/tax-engine/transfer-local-income-tax";

/**
 * 「지방소득세 산출세액 − 감면세액 = 결정세액」 3행.
 * 소득세의 10%와 갈리지 않는 결과는 종전처럼 감면 0(산출세액 ≡ 결정세액)이다. §103의9② 가산분은 산출세액에 넣는다(종전과 같은 자리).
 */
export function localTaxRowsOf(r: { localIncomeTax: number; localIncomeTaxDetail?: LocalIncomeTaxDetail }): {
  calculated: number;
  reduction: number;
  determined: number;
} {
  // 옛 저장 결과에는 지방소득세가 없을 수 있다 — 갈리지 않으면 값을 더하지 않고 그대로 넘긴다.
  if (!r.localIncomeTaxDetail) return { calculated: r.localIncomeTax, reduction: 0, determined: r.localIncomeTax };
  const reduction = r.localIncomeTaxDetail.reductionAmount;
  return { calculated: r.localIncomeTax + reduction, reduction, determined: r.localIncomeTax };
}

/** 「지방소득세 = …」 산식 — 감면 **뒤** 금액 옆에 쓴다. 위 `localCalculatedTaxFormula`는 감면 전(산출세액) 행의 산식이다. */
export function localNetTaxFormula(determinedTax: number, section114_2Penalty: number, detail?: LocalIncomeTaxDetail): string {
  const gross = localCalculatedTaxFormula(determinedTax, section114_2Penalty, detail);
  return detail && detail.reductionAmount > 0 ? gross.replace(" — 참고:", ` − 감면 ${detail.reductionAmount.toLocaleString("ko-KR")} — 참고:`) : gross;
}

/** 결과 카드 라벨 — 갈리는 결과에서 「10%」라고 적지 않는다 */
export const LOCAL_TAX_DIRECT_LABEL = "지방소득세 (지방세법 §103의3 세율 직접 적용)";
export const LOCAL_TAX_REFERENCE_LABEL = "참고: 소득세의 10%로 본 지방소득세 (신고 금액 아님)";

/**
 * 지방소득세 결정세액에 가산되는 가산세(§114조의2분 — 지방세법 §103의9②).
 * 어댑터 result는 `localTaxPenalty`가 정본.
 */
export function localTaxablePenaltyOf(
  result: Pick<TransferTaxResult, "penaltyTax" | "localTaxPenalty">,
): number {
  return result.localTaxPenalty ?? result.penaltyTax;
}

/**
 * 「지방소득세 산출세액」 산식 문구.
 * §114조의2 가산세가 없으면 가산세 항을 넣지 않는다 — 0을 적으면 「무슨 가산세인가」가 흐려진다.
 */
export function localCalculatedTaxFormula(
  determinedTax: number,
  section114_2Penalty: number,
  /** 지방소득세가 소득세의 10%와 다른 결과의 산출 내역 — 없으면 종전 「× 10%」 문구다 */
  detail?: LocalIncomeTaxDetail,
): string {
  // 항별로 적는다 — 엔진 `localIncomeTaxOf`가 결정세액분과 §103의9② 가산분을 **따로** 절사한다.
  //    다건에서 가산세 있는 자산이 둘 이상이면 엔진은 자산별로 자르므로, 합계 가산세로 적은 이 문구와
  //    1원 어긋날 수 있다(값은 엔진이 정본).
  const note = "국세기본법 §47의2~§47의4 가산세는 대상이 아니다(지방세기본법 §53~§55 가산세는 별도 행으로 산정)";
  if (detail) {
    const n = (v: number) => v.toLocaleString("ko-KR");
    const add = section114_2Penalty > 0 ? ` + 소득세법 §114조의2 가산세 ${n(section114_2Penalty)} × 10%(지방세법 §103의9②)` : "";
    return `과세표준에 지방세법 §103의3 세율을 직접 적용한 세액 ${n(detail.calculatedTax)}${add} — 참고: 소득세의 10%로 보면 ${n(detail.tenPercentReference)}(신고 금액 아님) — ${note}`;
  }
  if (section114_2Penalty > 0) {
    // ⚠️ 여는 괄호와 닫는 괄호를 **같은 줄**에 둔다 — 결과탭 표시 규약 anchor
    //    (`transfer-result-display-convention.anchor.test.ts` D-2)가 줄 단위로 검사한다.
    const d = determinedTax.toLocaleString("ko-KR");
    const p = section114_2Penalty.toLocaleString("ko-KR");
    const base = `결정세액 ${d} × 10% + 소득세법 §114조의2 가산세 ${p} × 10%`;
    const basis = "§114조의2분의 근거는 지방세법 §103의9②(환산·감정취득가액 × 0.5%, 결정세액분과 따로 원 미만 절사)";
    return `${base} — ${basis}이며, ${note}`;
  }
  return `결정세액 ${determinedTax.toLocaleString("ko-KR")} × 10% — ${note}`;
}
