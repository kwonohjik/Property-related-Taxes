"use client";

/**
 * §97 시리즈 — 장기임대주택 양도세 감면/특례 결과 상세 카드
 *
 * 대상:
 *   - rental97LthdDetail: §97의3 (장기보유특별공제 특례율 70%)
 *   - rental97TaxDetail:  §97·§97의2·§97의5 (산출세액 감면)
 *
 * ⑦ 결과 카드 산식 — 한국어 풀어쓰기, 변수 약어·floor()·"원" 끝 금지.
 */

import type { Rental97Result } from "@/lib/tax-engine/types/transfer.types";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

interface Props {
  detail: Rental97Result;
  /** 표시 레이블 구분 ("장기보유특별공제 특례" | "세액감면") */
  effectLabel?: string;
  /**
   * 산출세액 — 세액감면형(§97·§97의2·§97의5) 산식 「산출세액 × 임대기간 분 비율 × 감면율」의 기준값.
   *
   * ⚠️ `detail`에서 읽지 않고 **명시 prop**으로 받는다 — 일괄·다건에서는 자산별 값이 달라
   * 이름이 같으면 의미가 뭉개진다(`ReductionDetailCards`의 §77 계열과 동일 규약).
   */
  calculatedTax: number;
  /**
   * 다건·일괄 — `calculatedTax`가 자산별 **참고 산출세액**(`refCalculatedTax`)이라
   * 「산출세액 × 감면율 = 감면세액」 등식이 신고 단위에서 성립하지 않는다.
   * §77 계열 카드(`ReplacementLand77_2DetailCard` 등)가 이미 쓰는 것과 **같은 축**이다 —
   * 그 카드들만 고치고 여기를 빠뜨렸다(2026-09-07 대장 재대조 · 종전 #044와 동형).
   */
  aggregatedContext?: boolean;
  /**
   * 조특법 §127⑦로 **배제된 후보**인가(세액감면형만) — 승자가 아니면 감면세액 단정을 감춘다(R-c08-08).
   * §77 계열 카드(`ReplacementLand77_2DetailCard` 등)와 같은 규약이다. 배제 사실은 `ReductionOverlapExclusionBanner`가 카드 위에 적는다.
   */
  excludedByOverlap?: boolean;
}

function formatN(n: number): string {
  return n.toLocaleString("ko-KR");
}

function formatRate(rate: number): string {
  return `${(rate * 100).toFixed(0)}%`;
}

/** 소수 이하가 있으면 살려서 표기 (일반 공제율 24% · 안분비율 85.3% 등) */
function formatRateFine(rate: number): string {
  const pct = rate * 100;
  return `${Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(1)}%`;
}

/** 안분비율 표시 — 소수 2자리까지. 무한소수(1/3 등)는 이 값으로 검산되지 않으므로 산식에는 분수(`RatioFrac`)를 쓴다. */
function formatRatio(ratio: number): string {
  return `${Number((ratio * 100).toFixed(2))}%`;
}

/** 산식에 쓰는 안분비율 — 엔진이 실제로 곱한 기준시가 분수. 분수 echo가 없는 구 이력은 %로 적는다. */
function RatioFrac({ effect }: { effect: { rentalGainRatio: number; rentalGainFraction?: { num: number; den: number } } }) {
  const f = effect.rentalGainFraction;
  return f ? <Frac top={formatN(f.num)} bottom={formatN(f.den)} /> : <>{formatRatio(effect.rentalGainRatio)}</>;
}

const ARTICLE_LABELS: Record<string, string> = {
  rental_97_main: "§97 본문 — 장기임대 50% 감면",
  rental_97_proviso: "§97 단서 — 장기임대 100% 감면",
  rental_97_2: "§97의2 — 국민주택 임대 100% 감면",
  rental_97_3: "§97의3 — 장기보유특별공제 특례 (70%/50%)",
  rental_97_4: "§97의4 — 장기보유특별공제 추가 공제",
  rental_97_5: "§97의5 — 장기일반민간임대 100% 감면",
};

export function Rental97DetailCard({ detail, effectLabel, calculatedTax, aggregatedContext = false, excludedByOverlap = false }: Props) {
  if (!detail.isEligible) {
    return (
      <div className="rounded-lg border border-rose-300 bg-rose-50/80 dark:border-rose-700/50 dark:bg-rose-950/30 p-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold text-rose-900 dark:text-rose-200">
            {ARTICLE_LABELS[detail.id] ?? detail.id} — 적용 불가
          </p>
        </div>
        {detail.ineligibleReasons.length > 0 && (
          <div className="rounded border border-rose-200 bg-white/70 dark:border-rose-800/40 dark:bg-rose-950/40 p-2.5 space-y-1">
            <p className="text-xs font-semibold text-rose-800 dark:text-rose-300">적용 불가 사유</p>
            <ul className="text-xs text-rose-900 dark:text-rose-200 space-y-0.5 pl-4 list-disc">
              {detail.ineligibleReasons.map((r, i) => (
                <li key={i}>{r.message}</li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-micro text-rose-700 dark:text-rose-400">
          근거 조문: {detail.legalBasis}
        </p>
      </div>
    );
  }

  // ── isEligible: true ──
  const effect = detail as typeof detail & { isEligible: true };

  // LTHD 특례 (§97의3·§97의4)
  if (effect.effectCategory === "long_term_holding_special" || effect.effectCategory === "long_term_holding_additional") {
    const lthdEffect = effect;
    // 산식은 echo가 모두 있을 때만 — 구 저장 이력에는 없다(graceful fallback)
    const hasLthdEcho =
      lthdEffect.gainApplied !== undefined &&
      lthdEffect.deductionApplied !== undefined &&
      lthdEffect.baseLthdRate !== undefined;
    // 요건은 충족했으나 일반 공제액이 더 커 특례를 적용하지 않은 경우 — 비교 echo가 모두 있을 때만
    const replacedBy982 = lthdEffect.replacedBy982Deduction !== undefined;
    const specialNotApplied =
      lthdEffect.specialApplied === false &&
      !replacedBy982 &&
      lthdEffect.deductionWithSpecial !== undefined &&
      lthdEffect.deductionWithoutSpecial !== undefined;
    // 특례 산식의 우변 — 미적용이면 「특례를 적용했다면」의 값이다(실제 적용값은 일반 공제액)
    const specialHypothetical = specialNotApplied || (replacedBy982 && lthdEffect.deductionWithSpecial !== undefined);
    const specialDeduction = specialHypothetical ? lthdEffect.deductionWithSpecial! : lthdEffect.deductionApplied!;
    const isPartialRental =
      lthdEffect.rentalGainRatio < 1 &&
      lthdEffect.rentalGainApplied !== undefined &&
      lthdEffect.nonRentalGainApplied !== undefined;
    return (
      <div className="rounded-lg border border-violet-200 bg-violet-50/50 dark:border-violet-800/40 dark:bg-violet-950/20 p-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold text-violet-900 dark:text-violet-200">
            {effectLabel ?? "장기보유특별공제 특례"}
          </p>
          <span className="text-xs rounded-full bg-violet-100 text-violet-800 dark:bg-violet-950/40 dark:text-violet-300 px-2 py-0.5 font-medium">
            {ARTICLE_LABELS[detail.id] ?? detail.id}
          </span>
        </div>

        {replacedBy982 && (
          <p className="text-xs text-violet-900 dark:text-violet-200" data-testid="rental973-replaced-by-982">
            조특법 §98의2 표2 보유기간별 공제율 장기보유특별공제액({formatN(lthdEffect.replacedBy982Deduction!)})을 적용했습니다.
            {lthdEffect.deductionWithSpecial !== undefined && (
              <> 이 조문의 특례를 적용했다면 장기보유특별공제액은 {formatN(lthdEffect.deductionWithSpecial)}입니다.</>
            )}{" "}
            두 조문의 적용 순서를 정한 규정은 확인되지 않아 확인 필요합니다.
          </p>
        )}
        {specialNotApplied && (
          <p className="text-xs text-violet-900 dark:text-violet-200" data-testid="rental973-special-not-applied">
            {lthdEffect.houseComparison && "주택부분의 토지·건물을 합한 "}일반 장기보유특별공제액(
            {formatN((lthdEffect.houseComparison ?? lthdEffect).deductionWithoutSpecial!)})이 특례 적용 공제액(
            {formatN((lthdEffect.houseComparison ?? lthdEffect).deductionWithSpecial!)})보다 커서 특례를 적용하지 않은 것으로 계산했습니다 (조특법 §97의3③ 과세특례 적용 신청).
          </p>
        )}

        <div className="rounded bg-white/70 dark:bg-white/5 border border-violet-100 dark:border-violet-800/30 p-2.5 text-xs space-y-1.5">
          {lthdEffect.overrideRate !== undefined && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">특례 장기보유특별공제율</span>
              <span className="font-mono font-semibold text-violet-900 dark:text-violet-200">
                {formatRate(lthdEffect.overrideRate)}
              </span>
            </div>
          )}
          {lthdEffect.additionalRate !== undefined && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">추가 공제율</span>
              <span className="font-mono font-semibold text-violet-900 dark:text-violet-200">
                {formatRate(lthdEffect.additionalRate)}
              </span>
            </div>
          )}
          <div className="flex justify-between">
            <span className="text-muted-foreground">유효 임대기간</span>
            <span className="font-mono">{lthdEffect.eligibleRentalYears}년</span>
          </div>
          {lthdEffect.rentalPeriod974 && (
            <div data-testid="rental974-period-detail" className="space-y-0.5">
              {lthdEffect.rentalPeriod974.decedent && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">피상속인 임대기간 (조특령 §97⑤3호 합산)</span>
                  <span className="font-mono">
                    {lthdEffect.rentalPeriod974.decedent.start} ~ {lthdEffect.rentalPeriod974.decedent.end}
                  </span>
                </div>
              )}
              {lthdEffect.rentalPeriod974.heir && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    {lthdEffect.rentalPeriod974.decedent ? "상속인 임대기간" : "임대기간"}
                  </span>
                  <span className="font-mono">
                    {lthdEffect.rentalPeriod974.heir.start} ~ {lthdEffect.rentalPeriod974.heir.end}
                  </span>
                </div>
              )}
              <p className="text-micro text-muted-foreground">
                임대개시일은 사업자등록·임대사업자 등록 후 임대한 날입니다 (조특령 §97의4②)
                {lthdEffect.rentalPeriod974.endReason === "auto_cancel"
                  ? " · 등록이 자동말소된 날까지만 셉니다 (국세청 서면-2021-법규재산-1422)"
                  : lthdEffect.rentalPeriod974.endReason === "voluntary_cancel"
                    ? " · 등록이 자진말소된 날까지만 셉니다 — 자동말소 해석(국세청 서면-2021-법규재산-1422)을 유추했고 자진말소에 대한 정면 해석례가 없어 확인이 필요합니다"
                    : ""}
                {lthdEffect.rentalPeriod974.decedent
                  ? " · 상속 주택의 「2018.3.31까지 사업자등록등」 요건과 기준시가 한도는 피상속인 기준으로 판정했습니다 — 정면 해석례가 없어 확인이 필요합니다"
                  : ""}
                .
              </p>
            </div>
          )}
          {lthdEffect.rentalPeriod973 && (
            <div data-testid="rental973-period-detail" className="space-y-0.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">피상속인 임대기간 (조특령 §97⑤3호 합산)</span>
                <span className="font-mono">
                  {lthdEffect.rentalPeriod973.decedent.start} ~ {lthdEffect.rentalPeriod973.decedent.end}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">상속인 임대기간</span>
                <span className="font-mono">
                  {lthdEffect.rentalPeriod973.heir.start} ~ {lthdEffect.rentalPeriod973.heir.end}
                </span>
              </div>
              <p className="text-micro text-muted-foreground">
                두 기간을 통산했습니다(공실 3개월 초과 구간과 상속개시일부터 상속인 임대개시 전까지는 제외 · 조특령 §97의3④ → §97⑤3호).
                기준시가 한도와 임대기간 분 양도차익 안분은 피상속인 임대개시일 기준으로, 등록 시한·8년 50% 경과규정은 상속인 등록일로
                판정했습니다 — §97의3에 피상속인 기간 합산을 적용한 해석례가 없어 확인이 필요합니다.
              </p>
            </div>
          )}
          {lthdEffect.autoCancelDeemed973 && (
            <div data-testid="rental973-auto-cancel-detail" className="space-y-0.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">자동말소일 (민특법 §6⑤)</span>
                <span className="font-mono tabular-nums">{lthdEffect.autoCancelDeemed973.cancelledDate}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">임대기간 (8년 등록·임대 간주)</span>
                <span className="font-mono">8년 (실제 통산 {lthdEffect.autoCancelDeemed973.actualYears}년)</span>
              </div>
              <p className="text-micro text-muted-foreground">
                종전 장기일반 아파트 매입임대가 자동말소돼 8년 동안 등록·임대한 것으로 보고 50%를 적용했습니다 — 10년 이상이어도 70%는
                적용하지 않습니다(구 조특령 §97의3②2호 · 기준-2024-법규재산-0079 · 서면-2020-법령해석재산-3286).
              </p>
            </div>
          )}
          {lthdEffect.shortTermConversionDetail && (
            <div data-testid="rental973-conversion-detail">
              <div className="flex justify-between">
                <span className="text-muted-foreground">임대개시일 (단기→장기 변경신고 의제)</span>
                <span className="font-mono">{lthdEffect.shortTermConversionDetail.deemedStartDate}</span>
              </div>
              <p className="text-micro text-muted-foreground">
                {lthdEffect.shortTermConversionDetail.era === "old" || lthdEffect.shortTermConversionDetail.era === "old_grandfathered"
                  ? `단기로 임대한 기간 중 5년까지의 50%(최대 2년 6개월)인 ${lthdEffect.shortTermConversionDetail.creditedDays ?? 0}일을 장기 임대기간에 산입 (조특령 §97의3④ 후단 종전 규정${lthdEffect.shortTermConversionDetail.era === "old_grandfathered" ? " — 2019.2.12 현재 단기 8년 초과 임대, 대통령령 제29527호 부칙 §29②" : ""})`
                  : `단기로 임대한 기간을 산입 — 단기 임대의무기간 ${lthdEffect.shortTermConversionDetail.obligationYears ?? ""}년${lthdEffect.shortTermConversionDetail.era === "new_after_end" ? " 종료 후 변경신고라 수리일부터 의무기간을 역산" : " 종료 전 변경신고라 단기 등록 시점부터"} (조특령 §97의3④ 후단 · 민특령 §34①)`}
              </p>
            </div>
          )}
          {lthdEffect.rentalGainRatio < 1 && (
            <div className="flex justify-between border-t border-violet-100 dark:border-violet-800/30 pt-1.5 mt-0.5">
              <span className="text-muted-foreground">임대기간 분 양도차익 안분 비율</span>
              <span className="font-mono tabular-nums text-violet-900 dark:text-violet-200">
                {formatRatio(lthdEffect.rentalGainRatio)}
              </span>
            </div>
          )}
        </div>

        {/* 토지·건물 분리 자산 — 파트마다 일반 공제율이 달라 파트별로 푼다 */}
        {lthdEffect.splitParts && (
          <div className="rounded bg-white/70 dark:bg-white/5 border border-violet-100 dark:border-violet-800/30 p-2.5 text-xs space-y-1.5" data-testid="rental97-split-parts">
            <p className="text-xs font-semibold text-violet-800 dark:text-violet-300">
              {specialHypothetical ? "특례 적용 시 " : ""}장기보유특별공제 산출근거 (토지·건물별)
            </p>
            <p className="text-muted-foreground">
              {lthdEffect.overrideRate !== undefined
                ? "임대기간 분 양도차익 × 특례 공제율 + 그 밖의 양도차익 × 토지·건물 각각의 일반 공제율"
                : "양도차익 × (토지·건물 각각의 일반 공제율 + 추가 공제율)"}
            </p>
            {lthdEffect.splitParts.map((p) => (
              <p key={p.part} className="font-mono font-semibold text-violet-900 dark:text-violet-200">
                {p.part === "land" ? "토지 " : "건물 "}
                {lthdEffect.overrideRate !== undefined
                  ? `${formatN(p.rentalGain ?? 0)} × ${formatRate(lthdEffect.overrideRate)}` +
                    ((p.nonRentalGain ?? 0) > 0 ? ` + ${formatN(p.nonRentalGain!)} × ${formatRate(p.baseRate)}` : "")
                  : `${formatN(p.gain)} × (${formatRate(p.baseRate)} + ${p.baseRate > 0 ? formatRate(lthdEffect.additionalRate ?? 0) : "0%"})`}
                {p.remainder > 0 ? ` + 절사 잔액 ${formatN(p.remainder)}` : ""}
                {` = ${formatN(p.deduction)}`}
              </p>
            ))}
            {specialNotApplied && (
              <p className="text-muted-foreground">
                적용한 장기보유특별공제(일반 공제율) = {formatN(lthdEffect.deductionWithoutSpecial!)}
              </p>
            )}
          </div>
        )}
        {lthdEffect.mixedUseHousingOnly && (
          <p className="text-micro text-violet-700 dark:text-violet-400" data-testid="rental97-mixed-housing-only">
            ※ 겸용주택은 주택부분과 그 부수토지에만 특례를 적용하고 상가부분과 배율 초과 토지에는 적용하지 않았습니다 — 다른 주택 특례의 회신(재산세과-1174 ·
            법령해석과-103)과 같은 방식입니다. 겸용주택에 이 조문을 적용한 해석례는 찾지 못해 확인이 필요합니다.
          </p>
        )}
        {lthdEffect.splitProrationAssumed && (
          <p className="text-micro text-violet-700 dark:text-violet-400" data-testid="rental97-split-proration-assumed">
            ※ 토지와 건물의 취득일이 달라, 안분의 취득일 기준시가를 각 취득일 기준시가의 합계로 보고 하나의 비율을 두 파트에 적용했습니다 — 이 방법을 정한
            규정·해석례를 찾지 못해 확인이 필요합니다.
          </p>
        )}

        {/* 산출근거 — 라벨 산식 + 값 대입 (§77의2 카드와 동일 규약) */}
        {hasLthdEcho && (
          <div className="rounded bg-white/70 dark:bg-white/5 border border-violet-100 dark:border-violet-800/30 p-2.5 text-xs space-y-1.5">
            <p className="text-xs font-semibold text-violet-800 dark:text-violet-300">
              장기보유특별공제 산출근거
            </p>
            {lthdEffect.overrideRate !== undefined ? (
              isPartialRental ? (
                <>
                  <p className="text-muted-foreground">
                    {specialHypothetical ? "특례 적용 시 " : ""}장기보유특별공제 = 임대기간 분 양도차익 × 특례 공제율 + 비임대 분 양도차익 × 일반 공제율
                  </p>
                  <p className="text-muted-foreground">
                    임대기간 분 양도차익 = 양도차익{" "}
                    <span className="font-mono text-foreground">{formatN(lthdEffect.gainApplied!)}</span> × 안분비율{" "}
                    <span className="font-mono text-foreground"><RatioFrac effect={lthdEffect} /></span> ={" "}
                    <span className="font-mono text-foreground">{formatN(lthdEffect.rentalGainApplied!)}</span>
                  </p>
                  {lthdEffect.rentalGainFraction && (
                    <p className="text-micro text-muted-foreground">
                      안분비율 = <Frac top="임대 마지막 날 기준시가 − 임대개시일 기준시가" bottom="양도일 기준시가 − 취득일 기준시가" />
                    </p>
                  )}
                  <p className="font-mono font-semibold text-violet-900 dark:text-violet-200">
                    {formatN(lthdEffect.rentalGainApplied!)} × {formatRate(lthdEffect.overrideRate)} +{" "}
                    {formatN(lthdEffect.nonRentalGainApplied!)} × {formatRateFine(lthdEffect.baseLthdRate!)} ={" "}
                    {formatN(specialDeduction)}
                  </p>
                </>
              ) : (
                <>
                  <p className="text-muted-foreground">
                    {specialHypothetical ? "특례 적용 시 " : ""}장기보유특별공제 = 양도차익 × 특례 공제율
                  </p>
                  <p className="font-mono font-semibold text-violet-900 dark:text-violet-200">
                    {formatN(lthdEffect.gainApplied!)} × {formatRate(lthdEffect.overrideRate)} ={" "}
                    {formatN(specialDeduction)}
                  </p>
                </>
              )
            ) : (
              <>
                <p className="text-muted-foreground">
                  장기보유특별공제 = 양도차익 × (일반 공제율 + 추가 공제율)
                </p>
                <p className="font-mono font-semibold text-violet-900 dark:text-violet-200">
                  {formatN(lthdEffect.gainApplied!)} × ({formatRateFine(lthdEffect.baseLthdRate!)} +{" "}
                  {formatRateFine(lthdEffect.additionalRate ?? 0)}) = {formatN(lthdEffect.deductionApplied!)}
                </p>
              </>
            )}
            {specialNotApplied && (
              <div className="border-t border-violet-100 dark:border-violet-800/30 pt-1.5 space-y-1" data-testid="rental973-general-formula">
                <p className="text-muted-foreground">적용한 장기보유특별공제 = 양도차익 × 일반 공제율</p>
                <p className="font-mono font-semibold text-violet-900 dark:text-violet-200">
                  {formatN(lthdEffect.gainApplied!)} × {formatRateFine(lthdEffect.baseLthdRate!)} ={" "}
                  {formatN(lthdEffect.deductionWithoutSpecial!)}
                </p>
              </div>
            )}
          </div>
        )}

        {lthdEffect.rentalGainRatio < 1 && (
          <p className="text-micro text-violet-700 dark:text-violet-400">
            ※ 임대기간 분 양도차익 한정 적용 — 조특령 §97의3⑤ 기준시가 안분
          </p>
        )}
        {/* 양도일 구간 고지 (`data/rental-97-3-proration-era.ts`) — echo 없는 구 이력은 미표시 */}
        {lthdEffect.prorationEra === "whole_gain" && (
          <p className="text-micro text-violet-700 dark:text-violet-400" data-testid="rental973-era-whole-gain">
            ※ 2020.12.31 이전 양도분은 양도소득 전체에 특례 공제율을 적용합니다 — 법률 제17759호 개정 전 조특법 §97의3① 「그 주택을 양도함으로써 발생하는 소득」
          </p>
        )}
        {(lthdEffect.prorationEra === "pre_decree" || lthdEffect.prorationEra === "no_formula") &&
          lthdEffect.rentalGainRatio < 1 && (
            <p className="text-micro text-violet-700 dark:text-violet-400" data-testid="rental973-era-formula-applied">
              ※ 안분 산식은 2026.2.27 조특령 §97의3⑤ 개정으로 명문화되었습니다. 그 전 양도분은 시행령에 산식이 없어(
              {lthdEffect.prorationEra === "pre_decree" ? "2021.2.17 전에는 위임 시행령 자체가 없었습니다" : "「기준시가를 기준으로 산정한다」만 규정"}
              ) 같은 산식을 준용해 계산했습니다.
            </p>
          )}

        <p className="text-micro text-muted-foreground">근거 조문: {detail.legalBasis}</p>
      </div>
    );
  }

  // 산출세액 감면 (§97·§97의2·§97의5)
  if (effect.effectCategory === "tax_amount") {
    const taxEffect = effect;
    const s90 = taxEffect.section90;
    const p975 = taxEffect.rentalPeriod975;
    return (
      <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/40 dark:bg-emerald-950/20 p-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
            {effectLabel ?? "장기임대주택 세액감면"}
          </p>
          <span className="text-xs rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 px-2 py-0.5 font-medium">
            {ARTICLE_LABELS[detail.id] ?? detail.id}
          </span>
          {taxEffect.isFullExemption && (
            <span className="text-micro rounded-full bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300 px-2 py-0.5">
              전액 감면
            </span>
          )}
        </div>

        {/* 산식 표시 — 한국어 풀어쓰기 */}
        <div className="rounded bg-white/70 dark:bg-white/5 border border-emerald-100 dark:border-emerald-800/30 p-2.5 text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-muted-foreground">적용 감면율</span>
            <span className="font-mono font-semibold text-emerald-900 dark:text-emerald-200">
              {formatRate(taxEffect.reductionRate)}
            </span>
          </div>
          {/* 합산 문맥의 자산 단독 감면세액은 기본공제 전 값이라 적지 않는다 — 아래 산출근거가 합산 재계산을 안내한다. */}
          {(excludedByOverlap || !aggregatedContext) && (
            <div className="flex justify-between border-t border-emerald-100 dark:border-emerald-800/30 pt-1.5 mt-0.5">
              <span className="text-muted-foreground">감면세액</span>
              {excludedByOverlap ? (
                <span data-testid="rental97-overlap-excluded" className="text-muted-foreground">
                  조특법 §127⑦ 중복배제로 <b>적용되지 않았습니다</b>
                </span>
              ) : (
                <span className="font-mono tabular-nums whitespace-nowrap text-right font-semibold text-emerald-900 dark:text-emerald-200">
                  {formatN(taxEffect.reductionAmount)}
                </span>
              )}
            </div>
          )}
          {taxEffect.rentalGainRatio < 1 && (
            <div className="flex justify-between">
              <span className="text-muted-foreground">임대기간 분 비율</span>
              <span className="font-mono tabular-nums">{formatRatio(taxEffect.rentalGainRatio)}</span>
            </div>
          )}
          {/* V-13 — 상속 합산 구간(조특령 §97의5③ → §97⑤3호) */}
          {p975 && (
            <div data-testid="rental975-period-detail" className="space-y-0.5 border-t border-emerald-100 dark:border-emerald-800/30 pt-1.5 mt-0.5">
              <div className="flex justify-between">
                <span className="text-muted-foreground">피상속인 임대기간 (조특령 §97의5③ → §97⑤3호 합산)</span>
                <span className="font-mono">{p975.decedent.start} ~ {p975.decedent.end}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">상속인 임대기간</span>
                <span className="font-mono">{p975.heir.start} ~ {p975.heir.end}</span>
              </div>
              <p className="text-micro text-muted-foreground">
                피상속인 기간을 10년 계속 등록·임대에 합산했고, 상속개시일부터 상속인 임대개시까지 6개월 이내는 계속 임대로 봤습니다
                · 기준시가 한도는 입력한 임대개시 당시 가격(피상속인 임대개시 기준)으로 판정했습니다 — §97의5에 정면 해석례가 없어 확인이 필요합니다.
              </p>
            </div>
          )}
        </div>

        {/* 산출근거 — 라벨 산식 + 값 대입 (§77의2 카드와 동일 규약) */}
        <div className="rounded bg-white/70 dark:bg-white/5 border border-emerald-100 dark:border-emerald-800/30 p-2.5 text-xs space-y-1.5">
          <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">감면세액 산출근거</p>
          {excludedByOverlap ? (
            <p className="text-muted-foreground">
              감면세액 — 조특법 §127⑦ 중복배제로 <b>적용되지 않았습니다</b>
            </p>
          ) : aggregatedContext ? (
            <p className="text-muted-foreground">
              감면세액은 여러 건 합산 재계산(§133 한도) 후 확정 — 합산 결과의 감면세액 참조
            </p>
          ) : s90 ? (
            <>
              {/* 「소득세법」 §90① — 감면대상 소득에서 그 소득에 배정된 기본공제(§103②)를 빼고 과세표준으로 나눈다 */}
              <p className="text-muted-foreground">
                감면세액 = 산출세액 ×{" "}
                <Frac top="감면대상 양도소득금액 − 감면소득에 배정된 기본공제" bottom="과세표준" /> × 감면율
              </p>
              <p className="font-mono font-semibold text-emerald-900 dark:text-emerald-200">
                {formatN(calculatedTax)} ×{" "}
                <Frac
                  top={`${formatN(s90.reducibleIncome)} − ${formatN(s90.basicDeductionAllocated)}`}
                  bottom={formatN(s90.taxBase)}
                />{" "}
                × {formatRate(taxEffect.reductionRate)} = {formatN(taxEffect.reductionAmount)}
              </p>
              <p className="text-micro text-muted-foreground">
                감면대상 양도소득금액 = 양도소득금액 × 임대기간 분 비율 {formatRatio(taxEffect.rentalGainRatio)} (조특령 §97의5②) ·
                기본공제는 감면소득 외의 양도소득금액에서 먼저 공제 (소득세법 §103②)
              </p>
            </>
          ) : taxEffect.rentalGainRatio < 1 ? (
            <>
              <p className="text-muted-foreground">
                감면세액 = 산출세액 × 임대기간 분 비율 × 감면율
              </p>
              <p className="font-mono font-semibold text-emerald-900 dark:text-emerald-200">
                {formatN(calculatedTax)} × <RatioFrac effect={taxEffect} /> ×{" "}
                {formatRate(taxEffect.reductionRate)} = {formatN(taxEffect.reductionAmount)}
              </p>
            </>
          ) : (
            <>
              <p className="text-muted-foreground">감면세액 = 산출세액 × 감면율</p>
              <p className="font-mono font-semibold text-emerald-900 dark:text-emerald-200">
                {formatN(calculatedTax)} × {formatRate(taxEffect.reductionRate)} ={" "}
                {formatN(taxEffect.reductionAmount)}
              </p>
            </>
          )}
        </div>

        <p className="text-micro text-muted-foreground">근거 조문: {detail.legalBasis}</p>
      </div>
    );
  }

  return null;
}
