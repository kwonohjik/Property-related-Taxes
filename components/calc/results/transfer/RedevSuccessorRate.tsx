/**
 * 승계조합원 완공 APT 카드의 적용 세율 줄 · 단기세율 설명(SR1225-39 · `RedevelopmentDetailCard` 800줄 정책으로 분리).
 *
 * 세율을 다시 정하지 않는다 — 결과의 `appliedRate` · `rateClause` · `surchargeRate`를 글로 옮길 뿐이다. 종전에는 준공일부터의 보유 개월만 보고 라벨을 정해,
 * 중과(기본세율 + 30%p)와 2021.6.1. 전 양도(1년 미만 40%)에서 실제 세율과 다르게 적었다.
 */
import { TRANSFER } from "@/lib/tax-engine/legal-codes/transfer";
import { surchargeHouseholdHasCountedRight } from "@/lib/tax-engine/transfer-tax-rate-clause";
import type { TransferTaxResult } from "@/lib/tax-engine/types/transfer-result.types";

export type SuccessorRateEcho = Pick<TransferTaxResult, "appliedRate" | "rateClause" | "surchargeRate" | "multiHouseSurchargeEvaluation">;

const pct = (rate: number): string => `${Number((rate * 100).toFixed(1))}%`;

/** 적용한 호 — 조문(근거). 전액 비과세처럼 세율이 쓰이지 않은 결과는 `rateClause`가 없어 줄을 그리지 않는다. */
function clauseText(rate: SuccessorRateEcho): string | undefined {
  // §104⑦ — 엔진은 1·2호와 3·4호를 같은 값으로 낸다. 주택 수에 권리를 셌으면 2호 · 4호다.
  const withRight = surchargeHouseholdHasCountedRight(rate);
  const addon = `기본세율 + ${pct(rate.surchargeRate ?? 0)}p`;
  switch (rate.rateClause) {
    case "104-1-1":
      return `${TRANSFER.PROGRESSIVE_RATE_TABLE} · ${TRANSFER.TAX_RATE_BASIC_CLAUSE}(기본세율)`;
    case "104-1-2":
      return `${TRANSFER.TAX_RATE_SHORT_1Y_TO_2Y}(사용승인일부터 보유 1년 이상 2년 미만)`;
    case "104-1-3":
      return `${TRANSFER.TAX_RATE_SHORT_UNDER_1Y}(사용승인일부터 보유 1년 미만)`;
    case "104-1-10":
      return `${TRANSFER.UNREGISTERED_SURCHARGE}(미등기양도자산)`;
    case "104-7-1":
      return `${TRANSFER.SURCHARGE}${withRight ? "2호" : "1호"}(${addon})`;
    case "104-7-3":
      return `${TRANSFER.SURCHARGE}${withRight ? "4호" : "3호"}(${addon})`;
    default:
      return undefined;
  }
}

export function SuccessorRateLine({ rate }: { rate?: SuccessorRateEcho }) {
  const text = rate && clauseText(rate);
  if (!text) return null;
  return (
    <div>
      · 적용 세율: <span className="font-semibold">{pct(rate.appliedRate)} — {text}</span>
    </div>
  );
}

/** 단기세율이 실제로 채택된 결과에만 — 세율 값도 결과에서 읽는다(2021.6.1. 전 양도는 40%). */
export function SuccessorShortTermNote({ rate }: { rate?: SuccessorRateEcho }) {
  if (rate?.rateClause !== "104-1-3") return null;
  return (
    <>
      <br />
      ※ 단기세율 분기: {TRANSFER.TAX_RATE_SHORT_UNDER_1Y} (주택 1년 미만 {pct(rate.appliedRate)}) — 입주권 양도가 아닌 신축APT(주택) 양도이므로 주택 단기세율 본문 적용.
    </>
  );
}
