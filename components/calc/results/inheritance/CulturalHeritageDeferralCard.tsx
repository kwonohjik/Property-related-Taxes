"use client";

/**
 * CulturalHeritageDeferralCard — §74 지정문화유산 등 징수유예 결과 카드.
 *
 * 산식(기본 몫 = 산출세액 × 재산가액 비율(분모 = 상속세 과세가액) + 세대생략 할증 중 문화유산 몫 = 징수유예세액) +
 * 납부세액(결정세액 − 징수유예) + 대상 재산 내역(담보 면제 여부) + §74② 사후관리 안내 + 확인 필요 고지(엔진 notices).
 * 엔진 result.culturalHeritageDeferralDetail만 소비(재계산 0). 옛 이력(denominatorTaxableValue 없음)은 종전 라벨.
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { bequestCorporateExemptedPayable } from "@/lib/calc/filing-form-9-data";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { INH } from "@/lib/tax-engine/legal-codes";
import { EXEMPTION } from "@/lib/tax-engine/legal-codes";
import { hasCulturalDeferralContent } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { culturalCorporateExclusionNote } from "@/lib/tax-engine/inheritance-cultural-heritage-deferral";
import { ToneCard } from "@/components/calc/shared/ToneCard";

const HERITAGE_LABEL: Record<string, string> = {
  heritage_data: "1호 문화유산자료등",
  museum: "2호 박물관자료등",
  designated: "3호 국가지정문화유산등",
  natural_monument: "4호 천연기념물등",
};

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <dt
        className={
          strong
            ? "font-semibold text-emerald-900 dark:text-emerald-100"
            : "text-emerald-800 dark:text-emerald-200"
        }
      >
        {label}
      </dt>
      <dd
        className={`text-right font-mono tabular-nums whitespace-nowrap ${strong ? "font-semibold" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}

export function CulturalHeritageDeferralCard({ result }: { result: InheritanceTaxResult }) {
  const detail = result.culturalHeritageDeferralDetail;
  const deferred = result.culturalHeritageDeferredTax ?? 0;
  if (!detail || !hasCulturalDeferralContent(result)) return null;
  const contributionDeducted = detail.contributionDeductedValue ?? 0;
  const corporateExcluded = detail.corporateExcludedValue ?? 0;
  // 별지9호 ㊶과 «같은 산식»을 쓴다 (IG-082) — `filing-form-9-data.ts`의 b41(2026.3.20. 개정 번호):
  //   ㊶ = ㊲(max(0, 결정세액 − 징수유예) + ㊱ 면제분 납부세액) − ㊳(0) + ㊴ 신고불성실 + ㊵ 납부지연
  // 종전에는 가산세를 빼고 계산해, 같은 결과 페이지가 납부할 세액 칸에 대해 서로 다른 두 금액을
  // 보여줬다. 카드 값을 신고서에 옮겨 적으면 가산세만큼 과소 기재된다.
  // 0 하한은 «가산세 가산 전»에 건다 — 징수유예가 결정세액을 넘어도 가산세는 납부해야 한다.
  const underreportPenalty = result.underreportPenalty ?? 0;
  const latePaymentPenalty = result.latePaymentPenalty ?? 0;
  // ㊱ 면제분 납부세액(영리법인 유증 주주 지분상당액) — 신고서 어댑터와 같은 헬퍼(단일 소스)
  const exemptedPayable = bequestCorporateExemptedPayable(result);
  const afterDeferral = Math.max(0, result.finalTax - deferred);
  const payable = afterDeferral + exemptedPayable + underreportPenalty + latePaymentPenalty;
  const deductedFromFilingBase =
    result.creditDetail?.filingCreditCulturalDeferral !== undefined && result.creditDetail?.isFiledOnTime === true;

  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
      <h3 className="mb-2 text-sm font-semibold text-emerald-900 dark:text-emerald-100">
        문화유산 등 징수유예 (상증법 §74)
      </h3>

      <dl className="space-y-1 text-sm">
        {detail.denominatorTaxableValue !== undefined && detail.baseDeferredTax !== undefined ? (
          <>
            <Row label="상속세 산출세액 (세대생략 할증 전)" value={formatKRW(detail.computedTaxBase)} />
            <Row
              label="문화유산 등 재산가액"
              value={formatKRW(detail.qualifyingAssetValue + contributionDeducted + corporateExcluded)}
            />
            {contributionDeducted > 0 && (
              <Row
                label={`− 과세가액에서 뺀 출연 재산과 겹치는 금액 (${EXEMPTION.INH_PUBLIC_CONTRIBUTION}·${EXEMPTION.PUBLIC_TRUST})`}
                value={formatKRW(contributionDeducted)}
              />
            )}
            {corporateExcluded > 0 && (
              <Row label={`− 영리법인이 받은 금액 (${INH.TAXPAYER_SHARE})`} value={formatKRW(corporateExcluded)} />
            )}
            {contributionDeducted + corporateExcluded > 0 && (
              <Row label="= 징수유예 대상 재산가액" value={formatKRW(detail.qualifyingAssetValue)} />
            )}
            <Row label="상속세 과세가액" value={formatKRW(detail.denominatorTaxableValue)} />
            <Row
              label="기본 몫 = 산출세액 × (문화유산 등 재산가액을 상속세 과세가액으로 나눈 비율)"
              value={formatKRW(detail.baseDeferredTax)}
            />
            {(detail.surchargeShares ?? []).map((s) => (
              <Row
                key={s.heirId}
                label={`+ ${s.heirName ?? "세대생략 상속인"} 세대생략 할증 중 문화유산 몫 (${INH.GENERATION_SKIP})`}
                value={formatKRW(s.share)}
              />
            ))}
          </>
        ) : (
          <>
            <Row label="상속세 산출세액" value={formatKRW(detail.computedTaxBase)} />
            <Row label="× 문화유산 등 재산가액" value={formatKRW(detail.qualifyingAssetValue)} />
            <Row
              label="÷ 상속재산가액 (§13 가산증여 포함)"
              value={formatKRW(detail.totalEstateWithPriorGifts ?? 0)}
            />
          </>
        )}
        <Row label="= 징수유예세액 (별지9호 ㉗)" value={formatKRW(deferred)} strong />
        <div className="my-1 border-t border-emerald-200 dark:border-emerald-800" />
        <Row label="결정세액" value={formatKRW(result.finalTax)} />
        <Row label="− 징수유예세액" value={formatKRW(deferred)} />
        {exemptedPayable > 0 && (
          <Row label="+ 면제분 납부세액 (㊱)" value={formatKRW(exemptedPayable)} />
        )}
        {underreportPenalty > 0 && (
          <Row label="+ 신고불성실가산세 (㊴)" value={formatKRW(underreportPenalty)} />
        )}
        {latePaymentPenalty > 0 && (
          <Row label="+ 납부지연가산세 (㊵)" value={formatKRW(latePaymentPenalty)} />
        )}
        <Row label="= 납부할 세액 (별지9호 ㊶)" value={formatKRW(payable)} strong />
      </dl>

      {detail.items.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            대상 재산
          </p>
          <table className="w-full text-xs">
            <tbody>
              {detail.items.map((it) => (
                <tr
                  key={it.estateItemId}
                  className="border-b border-emerald-100 dark:border-emerald-900"
                >
                  <td className="py-1">{it.itemName?.trim() || HERITAGE_LABEL[it.heritageType]}</td>
                  <td className="py-1 text-emerald-700 dark:text-emerald-300">
                    {HERITAGE_LABEL[it.heritageType]}
                  </td>
                  <td className="py-1 text-right font-mono tabular-nums whitespace-nowrap">
                    {formatKRW(it.valuatedAmount)}
                  </td>
                  {deferred > 0 && (
                    <td className="py-1 text-right text-emerald-700 dark:text-emerald-400">
                      {it.collateralExemptible ? "담보면제" : "담보필요"}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 엔진이 실제로 §69 기준에서 뺐을 때만(echo) — 옛 이력(echo 없음)·기한 내 신고가 아닌 경우(§69 없음)는 표시하지 않는다 */}
      {deductedFromFilingBase && (
        <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-200" data-testid="cultural-deferral-filing-base-note">
          신고세액공제는 이 징수유예세액을 뺀 금액을 기준으로 계산합니다 ({TAX_CREDIT.FILING_CREDIT_CULTURAL_DEFERRAL}). 결정세액에서는
          빼지 않고 납부할 세액에서만 뺍니다.
        </p>
      )}

      {corporateExcluded > 0 && (
        <p className="mt-2 text-xs text-emerald-800 dark:text-emerald-200" data-testid="cultural-deferral-corporate-note">
          {culturalCorporateExclusionNote(corporateExcluded)}
        </p>
      )}

      {(detail.notices ?? []).length > 0 && (
        <ToneCard tone="amber" className="mt-3" bodyClassName="space-y-1">
          <div data-testid="cultural-deferral-notices" className="space-y-1 text-xs">
            {(detail.notices ?? []).map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        </ToneCard>
      )}

      {deferred > 0 && (
        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50/70 p-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          징수유예 재산을 유상양도하거나 인출하는 경우 즉시 징수됩니다 (상증법 §74②).
        </div>
      )}
    </div>
  );
}
