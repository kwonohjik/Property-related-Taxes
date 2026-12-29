"use client";

/**
 * §30 단기재상속세액공제 산식 — `TaxCreditBreakdownCard`에서 분리(800줄 정책).
 * 1차 상속이 둘 이상이면 건별 구간·재산표를 차례로 보이고, 합계와 한도는 한 번 적는다(세액공제 리뷰 N-25).
 */

import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { shortTermReinheritBandLabel } from "@/lib/tax-engine/credits/short-term-reinheritance";
import { isWholeReinheritBlock } from "@/lib/tax-engine/credits/short-term-reinheritance";
import { shortTermReinheritBlocks } from "@/lib/tax-engine/credits/short-term-reinheritance";
import { shortTermReinheritOrdinal } from "@/lib/tax-engine/credits/short-term-reinheritance";
import type {
  CalculationStep,
  ShortTermReinheritPriorDetail,
  TaxCreditResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";

function Amt({ val }: { val: number }) {
  return <span className="font-mono tabular-nums">{val.toLocaleString("ko-KR")}</span>;
}

/** 1차 상속 한 건 — 구간·분모·재산표 */
function PriorBlock({ block, title }: { block: ShortTermReinheritPriorDetail; title?: string }) {
  const { band, creditRate, priorComputedTax, priorEstateValue, perAsset, pre2020Deduction } = block;
  const subtotal = block.creditAmount;
  const priorSum = perAsset.reduce((s, p) => s + p.priorValue, 0);
  // 전의 상속재산가액을 비운 전부 재상속 — 옛 이력은 재산가액 자리에 산출세액이 들어 있어 금액을 적지 않는다
  const whole = isWholeReinheritBlock(block);
  const WHOLE = "미입력(전부 재상속)";
  // 과세가액을 넣었으면 법 산식 그대로 두 단계 — 공제액은 약분한 값(엔진)이라 여기서 다시 계산하지 않는다
  const taxable = whole ? undefined : block.priorTaxableValue;
  const equivalent = (value: number) => safeMultiplyThenDivide(value, taxable ?? 0, priorEstateValue);
  return (
    <>
      {title && <div className="mt-2 font-semibold">{title}</div>}
      {creditRate === 0 ? (
        <div className="text-gray-600 dark:text-gray-400 mt-1">
          전의 산출세액 <Amt val={priorComputedTax} /> — 10년이 지나 공제하지 않습니다(§30②2호).
        </div>
      ) : (
        <>
          <div className="text-gray-600 dark:text-gray-400 mt-1">
            경과 구간 {shortTermReinheritBandLabel(band)} → 공제율 {(creditRate * 100).toFixed(0)}% · 전의 산출세액{" "}
            <Amt val={priorComputedTax} />, 전의 상속재산가액 {whole ? WHOLE : <Amt val={priorEstateValue} />}
            {taxable !== undefined && (
              <>
                , 전의 상속세 과세가액 <Amt val={taxable} />
              </>
            )}
          </div>
        {taxable !== undefined && (
          <div data-testid="reinherit-two-step" className="text-gray-600 dark:text-gray-400 mt-1 space-y-1">
            <div className="font-semibold">① 재상속분에 대한 전의 상속세 과세가액 상당액</div>
            {perAsset.map((p, i) => (
              <div key={i}>
                {p.name}: <Amt val={p.priorValue} /> × <Frac top={<Amt val={taxable} />} bottom={<Amt val={priorEstateValue} />} /> ={" "}
                <Amt val={equivalent(p.priorValue)} />
              </div>
            ))}
            <div className="font-semibold">② 공제세액</div>
            {perAsset.map((p, i) => (
              <div key={i}>
                {p.name}: <Amt val={priorComputedTax} /> × <Frac top={<Amt val={equivalent(p.priorValue)} />} bottom={<Amt val={taxable} />} /> ×{" "}
                {(creditRate * 100).toFixed(0)}% = <Amt val={p.credit} />
              </div>
            ))}
            <div className="text-micro">
              ※ ①의 상당액은 원 미만을 버려 적었습니다. ②의 공제세액은 두 식의 과세가액을 약분해 계산한 값입니다.
            </div>
          </div>
        )}
        {whole && (
          <div className="text-gray-600 dark:text-gray-400 mt-1">
            재상속분 재산가액과 전의 상속재산가액을 입력하지 않아 1차에서 상속받은 재산이 전부 다시 상속된 것으로 계산했습니다(비율 1).
          </div>
        )}
        {pre2020Deduction && (
          <div className="text-gray-600 dark:text-gray-400 mt-1">
            재상속분 재산가액 = 재상속분 재산 합계 <Amt val={pre2020Deduction.grossValue} /> − 전의 상속세 상당액{" "}
            <Amt val={pre2020Deduction.priorTaxEquivalent} /> = <Amt val={pre2020Deduction.netValue} />{" "}
            (구 §30③ · 2019.12.31. 이전 상속개시분)
            <div className="text-micro">
              ※ 전의 상속세 상당액 = 1차 상속 때 실제 부담한 상속세(신고세액공제 등 차감 후) 중 재상속 재산 몫(조심2015중3571). 합계에서 한 번 빼며, 재산별로 나눠 빼도 공제액은 몇 원의 절사 차이만 납니다.
            </div>
          </div>
        )}
        <table className="mt-1 w-full text-caption">
          <thead>
            <tr className="text-gray-600 dark:text-gray-400">
              <th className="text-left font-normal">재산</th>
              <th className="text-right font-normal">{pre2020Deduction ? "상당액을 뺀 재상속분" : "재상속분(1차가)"}</th>
              <th className="text-right font-normal">기준액</th>
              <th className="text-right font-normal">공제세액</th>
            </tr>
          </thead>
          <tbody>
            {perAsset.map((p, i) => (
              <tr key={i}>
                <td className="text-left">{p.name}</td>
                <td className="text-right font-mono tabular-nums">{whole ? WHOLE : p.priorValue.toLocaleString("ko-KR")}</td>
                <td className="text-right font-mono tabular-nums">{p.base.toLocaleString("ko-KR")}</td>
                <td className="text-right font-mono tabular-nums">{p.credit.toLocaleString("ko-KR")}</td>
              </tr>
            ))}
            <tr className="border-t border-gray-200 dark:border-gray-700 font-semibold">
              <td className="text-left">합계</td>
              <td className="text-right font-mono tabular-nums">{whole ? "" : priorSum.toLocaleString("ko-KR")}</td>
              <td></td>
              <td className="text-right font-mono tabular-nums">{subtotal.toLocaleString("ko-KR")}</td>
            </tr>
          </tbody>
        </table>
        </>
      )}
    </>
  );
}

export function buildSection30Formula(
  detail: TaxCreditResult["shortTermReinheritDetail"],
  breakdown: CalculationStep[],
  credit: TaxCreditResult,
): React.ReactNode | undefined {
  // 구조화 echo 우선 — 재산별 표 (집행 30-22-1②)
  const blocks = detail ? shortTermReinheritBlocks(detail) : [];
  if (detail && blocks.some((b) => b.perAsset.length > 0)) {
    const { creditAmount, limit } = detail;
    const multiple = blocks.length > 1;
    const pre2020 = blocks.some((b) => b.pre2020Deduction);
    // 상한에서 뺀 §28 공제 — 영리법인 사전증여분은 결정세액에서 따로 빼는 값이라 echo로 받는다(옛 이력은 없음)
    const corporateGiftCredit = detail.corporatePriorGiftCredit ?? 0;
    const priorGiftCredits = credit.giftTaxCredit + credit.specialTreatmentCredit + corporateGiftCredit;
    // 영리법인 면제분(Q-8) — §30③ 문언에 없는 차감이라, 있으면 조문 번호 없이 「공제 한도」로 적는다
    const corporateExempted = detail.corporateExemptedTax ?? 0;
    const limitLabel = pre2020 || corporateExempted > 0 ? "공제 한도" : `${TAX_CREDIT.SHORT_TERM_REINH_LIMIT} 한도`;
    return (
      <>
        <div>
          {blocks.some((b) => b.priorTaxableValue) ? (
            <>
              단기재상속공제 = 전의 산출세액 ×{" "}
              <Frac top="재상속분에 대한 전의 상속세 과세가액 상당액" bottom="전의 상속세 과세가액" /> × 공제율
            </>
          ) : (
            <>
              단기재상속공제 = 전의 산출세액 × <Frac top="재상속분 재산가액" bottom="전의 상속재산가액" /> × 공제율
            </>
          )}
          {multiple && " (1차 상속마다 계산해 더함 — 상증령 §22)"}
        </div>
        {blocks.map((b, i) => (
          <PriorBlock
            key={i}
            block={b}
            title={
              multiple
                ? `1차 상속 ${shortTermReinheritOrdinal(i)}${b.priorDeathDate ? ` (${b.priorDeathDate} 상속개시)` : ""}`
                : undefined
            }
          />
        ))}
        {multiple && (
          <div className="mt-2 font-semibold">
            1차 상속 {blocks.length}건 합계 <Amt val={creditAmount} />
          </div>
        )}
        {detail.computedTax !== undefined ? (
          // 상한 = §26 산출세액(할증 제외) − 증여세액공제(§28·조특 특례) − 외국납부세액공제(§29), 0 하한 — 0원이어도 사유를 보인다
          <div className="text-micro text-gray-600 dark:text-gray-400 mt-1">
            {/* 2019.12.31. 이전 상속개시분의 구 §30③은 차감 규정이라 한도 조문 번호를 붙이지 않는다 */}
            {limitLabel} = 산출세액(세대생략 할증 제외) − 증여세액공제
            − 외국납부세액공제{corporateExempted > 0 && " − 영리법인 면제"} = <Amt val={detail.computedTax} /> −{" "}
            <Amt val={priorGiftCredits} /> − <Amt val={credit.foreignTaxCredit} />
            {corporateExempted > 0 && <> − <Amt val={corporateExempted} /></>} ={" "}
            <Amt val={limit} />
            {detail.computedTax - priorGiftCredits - credit.foreignTaxCredit - corporateExempted < 0 &&
              "(0원보다 작으면 0원)"}{" "}
            {creditAmount <= limit
              ? "≥ 공제액 → 전액 공제"
              : limit === 0
                ? "→ 공제할 한도가 없어 공제하지 않음"
                : "→ 한도까지 공제"}
            {corporateGiftCredit > 0 && (
              <div>
                ※ 증여세액공제에는 영리법인 사전증여의 공제 <Amt val={corporateGiftCredit} />이 들어 있습니다.
              </div>
            )}
            {corporateExempted > 0 && (
              <div data-testid="short-term-corporate-exemption-note">
                ※ 영리법인 면제를 이 한도에서 빼는 것을 직접 정한 규정·해석례는 찾지 못했습니다(확인 필요).
              </div>
            )}
          </div>
        ) : (
          <div className="text-micro text-gray-600 dark:text-gray-400 mt-1">
            {/* 2019.12.31. 이전 상속개시분의 구 §30③은 차감 규정이라 한도 조문 번호를 붙이지 않는다 */}
            {pre2020 ? "공제 한도" : "§30③ 한도"}(산출세액 − §28 − §29) <Amt val={limit} />{" "}
            {creditAmount <= limit ? "≥ 공제액 → 전액 공제" : "→ 한도까지 공제"}
          </div>
        )}
        <div className="text-micro text-gray-600 dark:text-gray-400">
          {pre2020
            ? `※ ${TAX_CREDIT.SHORT_TERM_REINH_PRE2020} — 재상속분 재산 합계에서 전의 상속세 상당액을 한 번 빼고 한 줄로 계산 (원 미만 절사)`
            : "※ 상증법 §30②1호·집행 30-22-1② — 재산별 구분 계산 (원 미만 절사)"}
        </div>
      </>
    );
  }

  // legacy fallback — breakdown label-parse (구 저장 결과 호환)
  const steps = breakdown.filter((s) => s.lawRef === "상증법 §30");
  if (steps.length === 0) return undefined;
  const priorTaxStep = steps.find(
    (s) => s.label.includes("산출세액") || s.label.includes("납부세액"),
  );
  const rateStep = steps.find((s) => s.label.includes("단기재상속 공제율"));
  const limitStep = steps.find((s) => s.label?.includes("당해 산출세액 한도"));
  return (
    <>
      <div>단기재상속공제 = 전의 상속세 산출세액 × 공제율</div>
      {priorTaxStep && (
        <div className="flex flex-wrap items-baseline gap-x-1 text-gray-600 dark:text-gray-400 mt-1">
          전의 산출세액 = <Amt val={priorTaxStep.amount} />
        </div>
      )}
      {rateStep && (
        <div className="flex flex-wrap items-baseline gap-x-1">
          공제율 적용 후 = <Amt val={rateStep.amount} />
        </div>
      )}
      {limitStep && (
        <div className="flex flex-wrap items-baseline gap-x-1 text-rose-700 dark:text-rose-400 mt-1">
          당해 산출세액 한도 적용: <Amt val={limitStep.amount} />
        </div>
      )}
    </>
  );
}
