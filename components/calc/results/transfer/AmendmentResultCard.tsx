import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import type { AmendmentDetail } from "@/lib/tax-engine/types/transfer-amendment.types";
import type { AmendmentRuralSurtaxDetail } from "@/lib/tax-engine/types/transfer-amendment.types";
import { FormulaText } from "@/components/calc/results/shared/FormulaParts";
import { LocalIncomePenaltyNotice } from "@/components/calc/results/shared/LocalIncomePenaltyNotice";
import { AmendmentRuralSurtaxNotice } from "@/components/calc/results/shared/AmendmentRuralSurtaxNotice";
import { shouldShowAmendmentRuralSurtaxNotice } from "@/lib/calc/amendment-rural-surtax-notice";
import { amendmentHeadlineOf } from "@/lib/calc/result-headline-tax";
import { amendmentLocalTaxRow } from "@/lib/calc/result-headline-tax";
import { RURAL_SURTAX_FILING_7_1 } from "@/lib/tax-engine/legal-codes";
import { CLAIM_PERIOD_ORDINARY_YEARS } from "@/lib/tax-engine/legal-codes";
import { CLAIM_PERIOD_POSTERIOR_MONTHS } from "@/lib/tax-engine/legal-codes";
import { REFUND_GAIN_RATE_ANNUAL } from "@/lib/tax-engine/legal-codes";

/** 금액 행 — 라벨 좌 / 금액 우측정렬 고정폭(amount-column-align 정책). */
function Row({
  label,
  value,
  bold,
  muted,
}: {
  label: string;
  value: string;
  bold?: boolean;
  muted?: boolean;
}) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 ${
        muted ? "text-xs text-muted-foreground" : "text-sm"
      }`}
    >
      <span className={bold ? "font-semibold" : ""}>{label}</span>
      <span className={`font-mono tabular-nums whitespace-nowrap ${bold ? "font-bold" : ""}`}>
        {value}
      </span>
    </div>
  );
}

/** 지방소득세 참고 줄 — 정정 방향이 국세와 다르거나 10%로 본 참고값이면 안내를 붙인다. */
function LocalTaxRow({ detail }: { detail: AmendmentDetail }) {
  const { label, amount } = amendmentLocalTaxRow(detail);
  return (
    <>
      <Row label={label} value={formatKRW(amount)} muted />
      {detail.localIncomeTaxNote && (
        <p data-testid="amendment-local-tax-note" className="pb-1 text-caption leading-relaxed text-muted-foreground">
          {detail.localIncomeTaxNote}
        </p>
      )}
    </>
  );
}

/**
 * NH-39 — 농어촌특별세 정정 줄(Q-22: 양도소득세와 **별도 줄** · 세목 간 상계 안 함).
 * 엔진 `AmendmentDetail.ruralSurtax`가 있을 때만 그린다(당초·정정 후 농특세가 모두 0이면 없음).
 */
function RuralSurtaxCorrectionRows({
  rural,
  amendedLabel,
  borderClass,
}: {
  rural: AmendmentRuralSurtaxDetail;
  amendedLabel: string;
  borderClass: string;
}) {
  return (
    <div data-testid="amendment-rural-surtax" className={`mt-3 space-y-1 border-t pt-2 ${borderClass}`}>
      <p className="text-xs font-medium text-muted-foreground">
        {/* §7①은 «별도 계산·표시»의 근거일 뿐이다 — 세목 간 상계를 하지 않는 것은 프로젝트 결정(Q-22·Q-26)이고 확인 필요라 아래 고지가 말한다(R-c03-01). */}
        농어촌특별세 — 양도소득세 금액과 별도로 계산·표시합니다 ({RURAL_SURTAX_FILING_7_1})
      </p>
      <Row label="당초 농어촌특별세" value={formatKRW(rural.originalRuralSurtax)} />
      <Row label={`${amendedLabel} 농어촌특별세`} value={formatKRW(rural.amendedRuralSurtax)} />
      {rural.additionalRuralSurtax > 0 && (
        <Row label="농어촌특별세 추가 납부" value={formatKRW(rural.additionalRuralSurtax)} />
      )}
      {rural.latePaymentPenalty > 0 && (
        <Row label="농어촌특별세 납부지연가산세" value={formatKRW(rural.latePaymentPenalty)} />
      )}
      {rural.totalPayable > 0 && (
        <Row label="농어촌특별세 납부세액" value={formatKRW(rural.totalPayable)} bold />
      )}
      {rural.refundRuralSurtax > 0 && (
        <Row label="농어촌특별세 환급세액" value={formatKRW(rural.refundRuralSurtax)} bold />
      )}
    </div>
  );
}

/**
 * 수정신고(경정) 결과 카드 — result.amendmentDetail 존재 시 총 납부세액 hero를 교체.
 * 당초/수정 결정세액 비교 + 추가납부 본세 + 선택적 가산세 + 수정신고 총 납부세액.
 */
export function AmendmentResultCard({
  detail,
  fullTotalTax,
  totalScopeNote,
}: {
  detail: AmendmentDetail;
  fullTotalTax: number;
  /**
   * 「전체 세액」의 **범위 한정 문구** (예: `"양도세분"`).
   *
   * 부담부증여는 같은 화면에 **증여세**가 함께 표시되는데 `fullTotalTax`는 양도세 집계
   * (`aggregated.totalTax`)뿐이라, 한정 없이 「전체 세액」이라고 하면 증여세까지 포함한
   * 금액으로 읽힌다. 비교 기준(`detail`의 당초 결정세액)은 양도세분이 정본이므로
   * **금액은 그대로 두고 라벨만 좁힌다**.
   *
   * 미지정이면 종전 문구 그대로 — 기존 3개 뷰는 바이트 불변이다.
   */
  totalScopeNote?: string;
}) {
  const totalScope = totalScopeNote ? ` (${totalScopeNote})` : "";
  const [open, setOpen] = useState(false);
  // 히어로 라벨·값 = 정본 헤드라인(결과 PDF·이력 카드·드로어와 공용 · RO2612 A1)
  const hero = amendmentHeadlineOf(detail);

  // ── 경정청구(세액 감소·환급) 분기 — hero=환급세액, emerald ──
  if (detail.correctionKind === "refund_claim") {
    const refund = detail.refundTax ?? 0;
    const noRefund = refund === 0;
    return (
      <div
        data-testid="amendment-result"
        className="rounded-xl border-2 border-emerald-400 bg-emerald-50/40 p-5 dark:border-emerald-700 dark:bg-emerald-950/20"
      >
        <p className="text-sm font-medium text-emerald-800 dark:text-emerald-300 mb-1">
          {hero.label}
        </p>
        <p className="text-3xl font-bold">{formatKRW(hero.amount)}</p>
        {noRefund && (
          <p className="mt-1 text-xs text-muted-foreground">
            환급액 없음 — 경정 결정세액이 당초 결정세액 이상입니다.
          </p>
        )}

        <div className="mt-4 space-y-1">
          <Row label="당초 결정세액" value={formatKRW(detail.originalDeterminedTax)} />
          <Row label="경정 결정세액" value={formatKRW(detail.amendedDeterminedTax)} />
          <div className="border-t border-emerald-300 pt-1 dark:border-emerald-800">
            <Row label="환급세액" value={formatKRW(refund)} bold />
          </div>
        </div>
        {detail.ruralSurtax && (
          <RuralSurtaxCorrectionRows
            rural={detail.ruralSurtax}
            amendedLabel="경정"
            borderClass="border-emerald-300 dark:border-emerald-800"
          />
        )}
        {shouldShowAmendmentRuralSurtaxNotice(detail) && <AmendmentRuralSurtaxNotice className="mt-2" />}

        {detail.claimDeadline && (
          <div className="mt-2">
            <Row
              label={`청구기한 (${detail.claimReasonType === "posterior" ? `후발적 ${CLAIM_PERIOD_POSTERIOR_MONTHS}개월` : `일반 ${CLAIM_PERIOD_ORDINARY_YEARS}년`})`}
              value={detail.isDeadlineExceeded ? `${detail.claimDeadline} · 경과 ⚠️` : detail.claimDeadline}
            />
          </div>
        )}

        <div className="mt-2 space-y-0.5">
          <LocalTaxRow detail={detail} />
          <Row label={`참고 · 경정 후 전체 세액${totalScope}`} value={formatKRW(fullTotalTax)} muted />
        </div>

        <p className="mt-2 text-caption leading-relaxed text-muted-foreground">
          ⓘ 환급금에는 국세환급가산금(납부일 다음날~지급결정일, 연 {(REFUND_GAIN_RATE_ANNUAL * 100).toFixed(1)}%)이 가산되며 세무서가 산정·지급합니다.
        </p>

        {detail.steps.length > 0 && (
          <div className="mt-3">
            <button
              type="button"
              onClick={() => setOpen((p) => !p)}
              aria-expanded={open}
              className={expandToggleClass("emerald")}
            >
              {expandToggleLabel(open)} · 산출근거
            </button>
            <div className={open ? "mt-2 space-y-1.5" : "mt-2 space-y-1.5 hidden print:block"}>
              {detail.steps.map((s, i) => (
                <div key={i}>
                  <Row label={s.label} value={formatKRW(s.amount)} />
                  {s.formula && (
                    <p className="pl-2 text-caption text-muted-foreground">{<FormulaText value={s.formula} />}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      data-testid="amendment-result"
      className="rounded-xl border-2 border-amber-400 bg-amber-50/40 p-5 dark:border-amber-700 dark:bg-amber-950/20"
    >
      <p className="text-sm font-medium text-amber-800 dark:text-amber-300 mb-1">
        {hero.label}
      </p>
      <p className="text-3xl font-bold">{formatKRW(hero.amount)}</p>

      <div className="mt-4 space-y-1">
        <Row label="당초 결정세액" value={formatKRW(detail.originalDeterminedTax)} />
        <Row label="수정 결정세액" value={formatKRW(detail.amendedDeterminedTax)} />
        <Row label="추가 납부 본세" value={formatKRW(detail.additionalTax)} bold />
        {detail.underReportingPenalty > 0 && (
          <Row
            label={`신고불성실가산세${
              detail.underReportingReductionRate > 0
                ? ` (국세기본법 §48② ${(detail.underReportingReductionRate * 100).toFixed(0)}% 감면)`
                : ""
            }`}
            value={formatKRW(detail.underReportingPenalty)}
          />
        )}
        {detail.latePaymentPenalty > 0 && (
          <Row label="납부지연가산세" value={formatKRW(detail.latePaymentPenalty)} />
        )}
        <div className="border-t border-amber-300 pt-1 dark:border-amber-800">
          <Row label="수정신고 총 납부세액" value={formatKRW(detail.totalPayable)} bold />
        </div>
      </div>
      {detail.ruralSurtax && (
        <RuralSurtaxCorrectionRows
          rural={detail.ruralSurtax}
          amendedLabel="수정"
          borderClass="border-amber-300 dark:border-amber-800"
        />
      )}
      {shouldShowAmendmentRuralSurtaxNotice(detail) && <AmendmentRuralSurtaxNotice className="mt-2" />}

      <div className="mt-2 space-y-0.5">
        <LocalTaxRow detail={detail} />
        {detail.localIncomePenalty && detail.localIncomePenalty.total > 0 && (
          <Row
            label="참고 · 추가 지방소득세 가산세 (지방세기본법 §54·§55·§57②)"
            value={formatKRW(detail.localIncomePenalty.total)}
            muted
          />
        )}
        <Row label={`참고 · 수정 후 전체 세액${totalScope}`} value={formatKRW(fullTotalTax)} muted />
      </div>
      {/* US-29 — 추가 지방소득세의 가산세는 국세 합계 밖의 참고 줄이다(가정·확인 필요 고지) */}
      {detail.localIncomePenalty && <LocalIncomePenaltyNotice variant="amendment" className="mt-2" details={[detail.localIncomePenalty]} />}

      {detail.steps.length > 0 && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => setOpen((p) => !p)}
            aria-expanded={open}
            className={expandToggleClass("amber")}
          >
            {expandToggleLabel(open)} · 산출근거
          </button>
          <div className={open ? "mt-2 space-y-1.5" : "mt-2 space-y-1.5 hidden print:block"}>
            {detail.steps.map((s, i) => (
              <div key={i}>
                <Row label={s.label} value={formatKRW(s.amount)} />
                {s.formula && (
                  <p className="pl-2 text-caption text-muted-foreground">{<FormulaText value={s.formula} />}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
