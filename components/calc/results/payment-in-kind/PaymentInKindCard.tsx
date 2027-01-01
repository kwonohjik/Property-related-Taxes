"use client";

/**
 * 물납 안내 결과 카드 (상속세, 상증법 §73)
 *
 * 요건 충족(법 §73① 1~3호) → 허용한도 min 산식(상증령 §73①) → 충당순서 6단계(상증령 §74②).
 * 결정세액 미영향 투영.
 *
 * ⚠️ 층위 표기는 반드시 「상증법/상증령」을 붙인다 — 법 §73은 ①②까지뿐이라 §73④는 령에만 있고,
 *    법 §74②는 «문화유산 징수유예분 즉시징수»로 뜻이 전혀 다르다(KoreanLaw 재검증 2026-09-11).
 * 판정은 lib/calc `inheritancePaymentInKindAssessment`(별지9호 ㊸과 같은 조립 — derivePaymentInKindAssets + calcPaymentInKindAssessment, 단일 진실).
 * 설계: docs/02-design/features/inheritance-payment-in-kind.ui.design.md §3
 */

import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type {
  EstateItem,
  InheritanceTaxResult,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { inheritancePayableBaseTax } from "@/lib/calc/inheritance-split-payment";
import { inheritanceDeferralPayableNotice } from "@/lib/calc/inheritance-split-payment";
import { inheritancePaymentInKindAssessment } from "@/lib/calc/inheritance-split-payment";
import { classifyForPaymentInKind } from "@/lib/tax-engine/credits/payment-in-kind";
import { TAX_CREDIT } from "@/lib/tax-engine/legal-codes";
import { VALUATION } from "@/lib/tax-engine/legal-codes/inheritance-gift-valuation";
import { isInhGift2028 } from "@/lib/tax-engine/inheritance-gift-2028";
import type { UnlistedStockLimit } from "@/lib/tax-engine/types/inheritance-payment-in-kind.types";
import { inheritanceFilingMonths } from "@/lib/tax-engine/inheritance-gift-filing-era";
import {
  PaymentInKindAcceptanceBlock,
  type PaymentInKindAcceptanceInputs,
} from "./PaymentInKindAcceptanceBlock";

export interface PaymentInKindCardProps {
  result: InheritanceTaxResult;
  estateItems: EstateItem[];
  decedentType?: "resident" | "non_resident";
  enabled: boolean;
  /** 처음부터 부적당한 재산(§71, 원) */
  ineligibleAmount: number;
  laterIneligibleAmount: number;
  /** 희망 물납액 (원, 미입력 시 undefined) */
  requestedAmount?: number;
  /** 유가증권 수납가액 입력 (상증령 §75①3호) — enabled=false면 블록 없음 */
  acceptance?: PaymentInKindAcceptanceInputs;
  /** 물납 신청일(없으면 기한 후 신고일·신고기한) — 요건·한도의 적용 시기. `inheritancePaymentInKindApplicationDate` */
  applicationDate: string | undefined;
  /** 상속개시일 — 비상장주식 물납 제한의 적용 시기 */
  deathDate: string | undefined;
}

const cardWrap =
  "border border-sky-200 dark:border-sky-700 rounded-xl overflow-hidden";
const amountCell = "text-right font-mono tabular-nums whitespace-nowrap";
const divider = "border-t border-gray-100 dark:border-gray-700 pt-3";

function ReqRow({
  ok,
  label,
  detail,
}: {
  ok: boolean;
  label: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-2 text-xs">
      <span className={ok ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>
        {ok ? "✓" : "✗"}
      </span>
      <span className="flex-1">
        <span className={ok ? "" : "text-rose-700 dark:text-rose-300"}>
          {label}
        </span>
        <span className="block text-caption text-gray-600 dark:text-gray-400">{detail}</span>
      </span>
    </div>
  );
}

/** §73④ 산식 풀어쓰기 — 0인 항은 적지 않는다 */
function unlistedCapFormula(p: UnlistedStockLimit["capParts"]): string {
  const minus = (label: string, n: number) => (n > 0 ? ` − ${label} ${formatKRW(n)}` : "");
  const base =
    `과세가액 ${formatKRW(p.taxableEstateValue)}${minus("비상장주식", p.unlistedStock)}` +
    `${minus("사전증여 비상장주식", p.giftUnlistedStock)}${minus("상속인 거주주택", p.heirResidence)}`;
  return `납부세액 ${formatKRW(p.finalTax)} − (${base})${minus("부적당 재산", p.excludedUnlisted)}, 0보다 작으면 0`;
}

export function PaymentInKindCard({
  result,
  estateItems,
  decedentType = "resident",
  enabled,
  ineligibleAmount,
  laterIneligibleAmount,
  requestedAmount,
  acceptance,
  applicationDate,
  deathDate,
}: PaymentInKindCardProps) {
  if (!enabled) return null;

  // 요건2·3·한도·§73④ 비상장 캡의 「납부세액」 = 결정세액 − §74 징수유예(상증법 §70①1호) — 별지9호 ㊸과 같은 판정 헬퍼
  const payable = inheritancePayableBaseTax(result);
  const hasDeferral = (result.culturalHeritageDeferredTax ?? 0) > 0;
  const data = inheritancePaymentInKindAssessment(result, estateItems, { fromStart: ineligibleAmount, later: laterIneligibleAmount }, requestedAmount, { applicationDate, deathDate });
  const r = data.requirement;
  const filingMonths = inheritanceFilingMonths({ decedentType, foreignAddressHeir: result.foreignAddressHeir });
  const unlistedLimit = data.unlistedLimit;
  // 수납가액 블록 — 고른 종목이 비상장주식이면 §73④ 한도까지만, 물납 재산에 들지 않았으면 0원(미달 판정은 물납신청세액 전체)
  const filingAmount = data.acceptedRequest ?? data.allowedLimit;
  const acceptanceItem = acceptance?.enabled ? estateItems.find((i) => i.id === acceptance.itemId) : undefined;
  const acceptanceUnlisted = acceptanceItem !== undefined && classifyForPaymentInKind(acceptanceItem) === "unlistedStock";
  const acceptanceCap = !acceptanceUnlisted ? undefined : data.unlistedIncluded ? unlistedLimit?.unlistedCap : 0;
  const payableNone = data.eligible && data.allowedLimit === 0;
  const limitMarks = ["①", ...(data.limit2 !== null ? ["②"] : []), ...(unlistedLimit ? ["③"] : []), ...(data.cappedByPropertyValue ? ["④"] : []), ...(data.cappedByTax ? ["납부세액"] : [])];
  const limitLabel = limitMarks.length === 1 ? "①" : `${limitMarks.length === 2 ? limitMarks.join("과 ") : limitMarks.join("·")} 중 작은 금액`;

  return (
    <div className={cardWrap}>
      <div className="bg-sky-50 dark:bg-sky-900/20 px-4 py-3">
        <h4 className="text-sm font-medium text-sky-800 dark:text-sky-200">
          물납 안내 (상증법 §73)
        </h4>
        <p className="mt-0.5 text-xs text-sky-700 dark:text-sky-400">
          부동산·유가증권 물납 — 요건·허용한도·충당순서
        </p>
      </div>
      <div className="space-y-4 p-4">
        {/* 요건 */}
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">
            요건 충족 (§73①)
          </p>
          <ReqRow
            ok={r.meetsOverHalf}
            label="부동산·유가증권 > 상속재산 1/2"
            detail={`${formatKRW(r.realEstateSecuritiesValue)} vs ${formatKRW(r.halfThreshold)} (요건1 ${r.financialApplies ? "§73①1호" : "당시 §73①"}) — 상속재산가액 ${formatKRW(data.estateBase)}${data.giftTotal > 0 ? `(사전증여 ${formatKRW(data.giftTotal)} 포함)` : ""}의 1/2`}
          />
          <ReqRow
            ok={r.meetsMinTax}
            label={`납부세액 > ${r.taxThreshold === 20_000_000 ? "2천만원" : "1천만원"}`}
            detail={`${formatKRW(payable)} (요건2 ${r.financialApplies ? "§73①2호" : "당시 §73①"})`}
          />
          {r.financialApplies && (
            <ReqRow
              ok={r.meetsTaxOverFinancial}
              label="납부세액 > 금융재산"
              detail={`${formatKRW(payable)} vs ${formatKRW(r.financialValue)} (요건3 §73①3호)`}
            />
          )}
          {hasDeferral && (
            <p className="text-caption text-gray-600 dark:text-gray-400" data-testid="payment-in-kind-deferral-notice">
              ※ {inheritanceDeferralPayableNotice("payment_in_kind")}
            </p>
          )}
          <p
            className={`text-xs font-medium ${data.eligible && !payableNone ? "text-sky-700 dark:text-sky-300" : "text-rose-700 dark:text-rose-300"}`}
          >
            → {!data.eligible ? "물납 요건 미충족" : payableNone ? "요건은 갖췄지만 물납할 수 있는 금액이 없음" : "물납 신청 가능"}
          </p>
        </div>

        {data.eligible && (
          <>
            {/* 허용한도 */}
            <div className={`space-y-1 ${divider}`}>
              <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                물납 허용한도 (상증령 §73①, 적은 금액)
              </p>
              <div className="flex justify-between text-xs">
                <span>① 부동산·유가증권 안분세액</span>
                <span className={amountCell}>{formatKRW(data.limit1)}</span>
              </div>
              {data.limit2 !== null && (
                <div className="flex justify-between text-xs">
                  <span>② 납부세액 − 순금융 − 상장</span>
                  <span className={amountCell}>{formatKRW(data.limit2)}</span>
                </div>
              )}
              {unlistedLimit && (
                <div className="flex justify-between text-xs" data-testid="payment-in-kind-unlisted-limit">
                  <span>
                    ③ 비상장주식이 아닌 물납 재산 {formatKRW(unlistedLimit.otherValue)} + 비상장주식 한도{" "}
                    {formatKRW(unlistedLimit.unlistedCap)} (상증령 §73④)
                  </span>
                  <span className={amountCell}>{formatKRW(unlistedLimit.total)}</span>
                </div>
              )}
              {unlistedLimit && (
                <p className="text-caption text-gray-600 dark:text-gray-400">
                  · 비상장주식 한도 = {unlistedCapFormula(unlistedLimit.capParts)}
                </p>
              )}
              {data.cappedByTax && (
                <div className="flex justify-between text-xs">
                  <span>납부세액 — 물납은 납부세액 안에서만 합니다</span>
                  <span className={amountCell}>{formatKRW(payable)}</span>
                </div>
              )}
              {data.cappedByPropertyValue && (
                <div className="flex justify-between text-xs" data-testid="payment-in-kind-property-cap">
                  <span>④ 물납할 수 있는 재산의 가액 (상증령 §75①)</span>
                  <span className={amountCell}>{formatKRW(data.allowedLimit)}</span>
                </div>
              )}
              <div className="flex justify-between text-xs font-semibold text-sky-700 dark:text-sky-300">
                <span>▶ 허용한도 = {limitLabel}</span>
                <span className={amountCell} data-testid="payment-in-kind-allowed-limit">{formatKRW(data.allowedLimit)}</span>
              </div>
              {data.acceptedRequest != null && (
                <div className="flex justify-between text-xs">
                  <span>희망 물납액 반영(별지9호 물납란)</span>
                  <span className={amountCell}>
                    {formatKRW(data.acceptedRequest)}
                  </span>
                </div>
              )}
            </div>

            {acceptance?.enabled && (
              <div className={divider}>
                <PaymentInKindAcceptanceBlock
                  result={result}
                  estateItems={estateItems}
                  requestedTax={filingAmount}
                  payableByStock={acceptanceCap}
                  payableByStockLaw={data.unlistedIncluded ? TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_CAP : TAX_CREDIT.PAYMENT_IN_KIND_UNLISTED_SHORTAGE}
                  requestedFromLimit={data.acceptedRequest == null}
                  inputs={acceptance}
                />
              </div>
            )}

            {/* 충당순서 */}
            <div className={`space-y-1 ${divider}`}>
              <p className="text-xs font-semibold text-gray-700 dark:text-gray-200">
                충당순서 (상증령 §74②, 정당사유 없는 한)
              </p>
              {data.fillOrder.map((s) => (
                <div key={s.order} className="flex justify-between text-xs">
                  <span>
                    {s.order} {s.label}
                    {s.note ? (
                      <span className="text-micro text-amber-700 dark:text-amber-400"> ※{s.note}</span>
                    ) : null}
                  </span>
                  <span className={amountCell}>
                    {s.availableValue > 0 ? formatKRW(s.availableValue) : "—"}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}

        {/* 경고·안내 */}
        <div className={`space-y-1 text-caption text-gray-600 dark:text-gray-400 ${divider}`}>
          <p>
            ※ 물납은 상속세 신고기한(상속개시월 말일 + {filingMonths}개월)까지 하는 신고와 함께 신청합니다. 수정신고·기한 후 신고를 하면 그 신고와 함께,
            세액 결정통지를 받으면 납부고지서의 납부기한까지 신청할 수 있습니다({TAX_CREDIT.PAYMENT_IN_KIND_APPLICATION_TIMING}).
          </p>
          {data.warnings.map((w, i) => (
            <p key={i} className="text-amber-700 dark:text-amber-400">
              ※ {w}
            </p>
          ))}
          {isInhGift2028(deathDate) && estateItems.some((i) => i.category === "listed_stock") && (
            <p className="text-amber-700 dark:text-amber-400" data-testid="pik-listed-2028">
              ※ 확인 필요: 상속개시일 2028.1.1. 이후 — {VALUATION.LISTED_STOCK_NAV_FLOOR} 본문의 평가방법이 적용되는 상장주식이 있으면 대통령령으로 정하는 경우
              물납을 신청할 수 있습니다({TAX_CREDIT.PAYMENT_IN_KIND_LISTED_2028}). 요건·방법이 시행령에 위임돼 위 한도 계산에는 반영하지 않았습니다.
            </p>
          )}
          <p>실제 허가·수납가액은 관할 세무서 평가·세무사 확인을 권장합니다.</p>
        </div>
      </div>
    </div>
  );
}
