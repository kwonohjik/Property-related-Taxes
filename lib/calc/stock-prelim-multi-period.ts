/**
 * 주식 «예정신고 + 다반기 합산» 안내 판정 (V-10)
 *
 * 계획서: docs/00-pm/stock-prelim-multihalf-v10.plan.md (Q-1 a)
 *
 * 합산 계산의 합계는 신고 유형·반기와 무관하게 **과세기간 누계**다(`stock-major-bracket-prelim-halfyear-v9.plan.md`).
 * 그런데 신고 유형이 «예정»이고 합산된 국내 종목이 서로 다른 신고기간(소득세법 §105①)에 걸치면, 그 합계는
 * 어느 한 예정신고서의 납부액이 아니다 — 예정신고를 합산하여 낼 때(§107②3호)의 납부액은 누계에서 이미 신고한
 * 예정신고 산출세액을 뺀 값인데, 예정 경로는 기납부를 싣지 못한다(`stock-preliminary-paid.ts`). 이 판정은
 * 그 상황을 알리는 **안내**만 위한 것이고 세액·전송에는 쓰이지 않는다.
 *
 * 기간은 기타자산(§94② 주식 포함)이 달(§105①1호), 국내 주식이 반기(2호 · 2017.12.31. 이전은 분기)다. 두 호가 섞이면 시기가
 * 겹쳐도 신고기한이 달라 신고서가 따로다. 국외주식은 예정신고 대상이 아니라(§105① 본문 괄호) 세지 않는다.
 */
import { preliminaryPeriodOf } from "./stock-filing-type";
import type { StockFormPreliminaryDeadline } from "./stock-form-deadline";

export interface PrelimPeriodItem {
  /** 양도일 `YYYY-MM-DD` (분할 매도는 가장 이른 매도 lot — `effectiveTransferDate`) */
  transferDate: string;
  /** `stockFormPreliminaryDeadline(form)?.clause` — 예정신고 대상이 아니거나 양도일이 없으면 `undefined` */
  clause: StockFormPreliminaryDeadline["clause"] | undefined;
}

export interface PrelimMultiPeriod {
  /** 합산된 종목이 걸친 신고기간, 양도일순 (예: `2025년 상반기` · `2025년 3월`). 호가 섞이면 자산 구분을 붙인다 */
  periods: string[];
  /** 기타자산(1호)과 주식(2호)이 섞였는가 */
  mixedClauses: boolean;
}

export function judgePrelimMultiPeriod(
  filingType: string | undefined,
  items: readonly PrelimPeriodItem[],
): PrelimMultiPeriod | undefined {
  // 미지정 = 예정신고 (3중 패턴 default — store·Step3 와 같다)
  if ((filingType || "preliminary") !== "preliminary") return undefined;

  const found = [...items]
    .sort((a, b) => a.transferDate.localeCompare(b.transferDate))
    .flatMap(({ clause, transferDate }) => {
      if (clause !== "105-1-1" && clause !== "105-1-2") return [];
      if (!/^\d{4}-\d{2}-\d{2}$/.test(transferDate)) return [];
      const period = preliminaryPeriodOf(clause, transferDate);
      return period ? [{ clause, label: period.label }] : [];
    });
  const mixedClauses = new Set(found.map((p) => p.clause)).size > 1;
  const periods = [
    ...new Set(
      found.map((p) => (mixedClauses ? `${p.label}(${p.clause === "105-1-1" ? "기타자산" : "주식"})` : p.label)),
    ),
  ];
  return periods.length < 2 ? undefined : { periods, mixedClauses };
}
