"use client";

/**
 * FbDecedentRequirementsSection — 피상속인 요건 ② (2요건 자동판정 + 접힌 수동보정, Phase 2)
 *
 * 섹션②: 가목(지분 40%/20%×10년) + 나목(대표이사 종사, 1호·3호 자동 / 2호 override)
 *   - 자동판정 미리보기(FbAutoCheckPreviewCard, useMemo)
 *   - 접힌 "수동 보정" 펼침 (3-state override 버튼)
 *   - corporate 전용 — isCorporate=false 시 호출 금지
 *
 * 정책:
 *   - feedback_useeffect_store_mirror_forbidden: useMemo만, useEffect→store 미러링 절대 금지
 *   - 자동값은 store에 쓰지 않음 — 엔진이 계산 시점에 resolve
 *   - 자동 안분 fallback 금지 — 미입력 시 false(보수적) + amber 안내
 *   - testid: fb-preview-decedent-share · fb-preview-decedent-ceo
 *   - testid override: fb-override-decedent-share · fb-override-decedent-ceo
 *
 * 법령: 상증령 §15③1호가(지분) · §15③1호나(대표이사 1·3호) · §15③1호나2호(승계 override)
 */

import { getShareThresholdByDate, usesStoredCeoFlag } from "@/lib/tax-engine/deductions/family-business-autoderive";
import { ratePercent } from "@/lib/tax-engine/tax-utils";
import { familyBusinessShareThresholds } from "@/lib/calc/family-business-reason-label";
import { useMemo, useState } from "react";
import { differenceInYears, parseISO } from "@/lib/tax-engine/utc-date";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { DateInput } from "@/components/ui/date-input";
import {
  expandToggleClass,
  expandToggleLabel,
} from "@/components/calc/results/shared/ExpandToggleButton";
import {
  deriveFBDecedentShareholding,
  deriveFBDecedentCEO,
} from "@/lib/tax-engine/deductions/family-business";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import { FbAutoCheckPreviewCard } from "./FbAutoCheckPreviewCard";
import { FbIncorporationShareNotice } from "./FbIncorporationNotice";
import { familyBusinessRequirementNo } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { familyBusinessRequirementCitation } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { usesPre2016FamilyBusinessNumbering } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { familyBusinessDecreeName } from "@/lib/tax-engine/deductions/family-business-article-refs";

interface Props {
  familyBusiness: FamilyBusinessInheritanceInput;
  /** 상속개시일 (요건 자동판정 기준) */
  deathDate: string;
  onChange: (patch: Partial<FamilyBusinessInheritanceInput>) => void;
}

export function FbDecedentRequirementsSection({
  familyBusiness: fb,
  deathDate,
  onChange,
}: Props) {
  // 수동보정 펼침 상태
  const [openShare, setOpenShare] = useState(false);
  const [openCEO, setOpenCEO] = useState(false);

  const isListed = fb.isListedOnExchange === true;
  // §15③1호가 지분 임계는 «상속개시일 시기별»이다 — 2011~2022 상속개시는 비상장 50%/상장 30%,
  // 2010.12.31 이전은 50%/40%. 판정값은 엔진 `deriveFBDecedentShareholding`이 같은 함수로
  // 내는데 표시용만 현행(40/20)으로 고정돼 있어, 과거 상속에서 라벨·placeholder·산식 문구가
  // 실제 판정 기준과 어긋났다. 단일 소스로 파생한다.
  // (ratePercent — 0.35 같은 임계가 추가돼도 40.00000000000001류 표기가 새지 않게 한다)
  const share = familyBusinessShareThresholds(deathDate);
  const threshold = useMemo(
    () => ratePercent(getShareThresholdByDate(deathDate, isListed)),
    [deathDate, isListed],
  );

  // ── 가목 지분 자동판정 (useMemo — store 미러링 없음)
  const autoShare = useMemo<boolean | null>(() => {
    if (fb.decedentShareRatioNum == null || !fb.decedentShareAcquiredDate) return null;
    return deriveFBDecedentShareholding(
      fb.decedentShareRatioNum,
      fb.decedentShareAcquiredDate,
      deathDate,
      isListed,
    );
  }, [fb.decedentShareRatioNum, fb.decedentShareAcquiredDate, deathDate, isListed]);

  const shareFormula = useMemo(() => {
    if (fb.decedentShareRatioNum == null && !fb.decedentShareAcquiredDate) {
      return `지분율과 보유시작일을 입력하면 ${threshold}% × 10년 자동판정`;
    }
    if (fb.decedentShareRatioNum == null) return "지분율(%)을 입력하세요";
    if (!fb.decedentShareAcquiredDate) return "지분 보유시작일을 입력하세요";
    try {
      const pct = (fb.decedentShareRatioNum * 100).toFixed(2);
      const yrs = differenceInYears(parseISO(deathDate), parseISO(fb.decedentShareAcquiredDate));
      return `지분 ${pct}% (기준 ${threshold}%), 보유 ${yrs}년 (${fb.decedentShareAcquiredDate} ~ 상속개시 ${deathDate})`;
    } catch {
      return "날짜 형식을 확인하세요";
    }
  }, [fb.decedentShareRatioNum, fb.decedentShareAcquiredDate, deathDate, threshold]);

  /**
   * 재직 구간이 «반쪽»이면(취임일만 넣고 퇴임일 미입력) 판정하지 않는다.
   *
   * 🔴 IG-125: `handlePeriodChange`가 `[{startDate:"2005-01-01", endDate:""}]`를 저장하므로
   * `periods.length`는 1이 된다. 그대로 엔진에 넘기면 `clipDays`가 빈 종료일에 대해 0을 반환해
   * 재직비율 0%·미충족이 나오고, 화면은 rose ✗ 「미충족」이라는 **확정적 법적 결론**을 낸다.
   * validate도 양쪽이 다 있을 때만 검사하므로 차단되지도 않는다. 이 파일의 정책(헤더)은
   * 「미입력 시 false(보수적) + amber 안내」이므로 반쪽 구간은 «입력 필요»로 분류한다.
   */
  // ── 나목 대표이사 자동판정 (useMemo)
  const ceoResult = useMemo(() => {
    const periods = fb.decedentCEOPeriods?.filter((p) => p.startDate || p.endDate); // 아직 비어 있는 줄은 없는 것과 같다
    if (!periods?.length || !fb.openingDate) return null;
    if (periods.some((p) => !p.startDate || !p.endDate)) return null;
    return deriveFBDecedentCEO(periods, fb.openingDate, deathDate);
  }, [fb.decedentCEOPeriods, fb.openingDate, deathDate]);

  const autoCEO = ceoResult !== null ? ceoResult.met : null;

  const ceoFormula = useMemo(() => {
    const periods = fb.decedentCEOPeriods?.filter((p) => p.startDate || p.endDate);
    if (!periods?.length) return "재직 구간(시작/종료)을 입력하면 자동판정";
    if (!fb.openingDate) return "개업연월일을 섹션① 가업 기본 정보에 입력하세요";
    if (periods.some((p) => !p.startDate || !p.endDate))
      return "재직 구간의 퇴임일(종료)까지 입력하면 자동판정 — 현재는 판정하지 않습니다";
    if (ceoResult === null) return "계산 중 오류";
    const altLabel =
      ceoResult.satisfiedAlternative === 1
        ? "1) 충족(영위기간 50% 이상)"
        : ceoResult.satisfiedAlternative === 3
          ? "3) 충족(상속개시일 전 10년 중 5년)"
          : "50%·10년 중 5년에 모두 못 미침";
    const unit = ceoResult.halfDependsOnUnit ? " · 달력(연·월) 기준이며 날수로 세면 반대입니다(확인 필요)" : ceoResult.fiveYearsDependsOnMethod ? " · 나누어 재직한 합계가 5년과 며칠 차이입니다(확인 필요)" : ceoResult.fiveYearsDependsOnFirstDay ? " · 재직 기간의 첫날을 넣어 세면 5년이 됩니다(확인 필요)" : "";
    return `재직 비율 ${ceoResult.ratioPercent.toFixed(1)}% — ${altLabel}${unit}`;
  }, [fb.decedentCEOPeriods, fb.openingDate, ceoResult]);

  // 재직 구간 — 여러 번 재직했으면 줄을 더한다. 비어 있으면 한 줄을 보인다
  const periods = fb.decedentCEOPeriods?.length ? fb.decedentCEOPeriods : [{ startDate: "", endDate: "" }];
  const setPeriods = (next: typeof periods) =>
    onChange({ decedentCEOPeriods: next.length > 1 || next[0]?.startDate || next[0]?.endDate ? next : undefined });

  return (
    <div className="rounded-md border border-amber-200 bg-amber-50/60 dark:bg-amber-950/20 p-3 space-y-3">
      {/* 섹션 헤더 */}
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">
          2
        </span>
        <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
          피상속인 요건 ({familyBusinessDecreeName(deathDate)} {usesPre2016FamilyBusinessNumbering(deathDate) ? "§15③·④1호" : "§15③1호"}) — 자동판정
        </p>
      </div>

      {/* 거래소 상장 토글 (지분 기준 변경) */}
      <ToggleCard
        lawLinks={usesPre2016FamilyBusinessNumbering(deathDate) ? undefined : "상증령"}
        tone="amber"
        size="sm"
        title="거래소 상장 법인"
        description={`체크하면 지분 요건이 ${share.unlisted}% → ${share.listed}%로 바뀝니다 (${familyBusinessRequirementNo("share", deathDate)})`}
        checked={fb.isListedOnExchange ?? false}
        onCheckedChange={(v) => onChange({ isListedOnExchange: v ? true : undefined })}
      />

      {/* ── 가. 지분 요건 ── */}
      <div className="space-y-1.5">
        <p className="text-caption font-semibold text-amber-700 dark:text-amber-300">
          가. 최대주주등 지분 {threshold}% × 10년 보유 ({familyBusinessRequirementCitation("share", deathDate)})
        </p>

        {/* 지분율 입력 (% 입력 → store에 /100 소수로 저장) */}
        <div className="space-y-1">
          <label className="block text-micro font-medium text-amber-700 dark:text-amber-300">
            지분율 (%, 특수관계인 합산)
          </label>
          <DecimalInput
            value={
              fb.decedentShareRatioNum != null
                ? String(+(fb.decedentShareRatioNum * 100).toFixed(4))
                : ""
            }
            onChange={(v) => {
              const pct = parseDecimal(v);
              onChange({ decedentShareRatioNum: pct != null ? pct / 100 : undefined });
            }}
            placeholder={`${threshold}% 이상 입력`}
          />
        </div>

        <FbIncorporationShareNotice deathDate={deathDate} />

        {/* 보유시작일 */}
        <div className="space-y-1">
          <label className="block text-micro font-medium text-amber-700 dark:text-amber-300">
            지분 취득(보유 시작)일
          </label>
          <DateInput
            value={fb.decedentShareAcquiredDate ?? ""}
            onChange={(v) => onChange({ decedentShareAcquiredDate: v || undefined })}
          />
        </div>

        {/* "계속 보유" 경고 */}
        <div className="rounded bg-amber-100/70 dark:bg-amber-900/30 border border-amber-200 px-2 py-1.5 text-micro text-amber-800 dark:text-amber-200">
          ⚠️ <strong>&quot;계속 보유&quot;</strong>(매도·재취득 없음) 여부는 자동 확인 불가 — 사실관계 직접 확인 후 수동 보정 필요 시 아래에서 보정하세요.
        </div>

        <FbAutoCheckPreviewCard
          autoMet={autoShare}
          override={fb.decedentMajorShareholdingMetOverride}
          formula={shareFormula}
          lawLabel={familyBusinessRequirementNo("share", deathDate)}
          testId="fb-preview-decedent-share"
        />

        {/* 수동 보정 */}
        <div>
          <button
            type="button"
            onClick={() => setOpenShare((v) => !v)}
            className={expandToggleClass("amber")}
          >
            {expandToggleLabel(openShare)} · 수동 보정
          </button>
          {openShare && (
            <div className="mt-1.5 space-y-1" data-testid="fb-override-decedent-share">
              <p className="text-micro text-muted-foreground">
                계속 보유 확인 후 수동 보정. 「자동 복귀」를 누르면 자동판정으로 돌아갑니다.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onChange({ decedentMajorShareholdingMetOverride: true })}
                  className={`px-2 py-1 text-micro rounded border ${fb.decedentMajorShareholdingMetOverride === true ? "bg-emerald-100 border-emerald-400 text-emerald-800" : "border-border bg-background"}`}
                >
                  충족 (수동)
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ decedentMajorShareholdingMetOverride: false })}
                  className={`px-2 py-1 text-micro rounded border ${fb.decedentMajorShareholdingMetOverride === false ? "bg-rose-100 border-rose-400 text-rose-800" : "border-border bg-background"}`}
                >
                  미충족 (수동)
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ decedentMajorShareholdingMetOverride: undefined })}
                  className={`px-2 py-1 text-micro rounded border ${fb.decedentMajorShareholdingMetOverride === undefined ? "bg-amber-100 border-amber-400 text-amber-800" : "border-border bg-background"}`}
                >
                  자동 복귀
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── 나. 대표이사 종사 요건 ── */}
      <div className="space-y-1.5">
        <p className="text-caption font-semibold text-amber-700 dark:text-amber-300">
          나. 대표이사 재직 — 50% 이상, 10년 이상(상속인 승계), 최근 10년 중 5년 이상 중 하나 ({familyBusinessRequirementCitation("ceo", deathDate)})
        </p>

        {/* 2호(승계) 안내 */}
        <div className="rounded bg-amber-100/70 dark:bg-amber-900/30 border border-amber-200 px-2 py-1.5 text-micro text-amber-800 dark:text-amber-200">
          ⚠️ <strong>2)</strong>(피상속인이 10년 이상 재직하고 상속인이 승계해 상속개시일까지 계속 재직)는 자동으로 판정하지 않습니다. 해당하면 아래 수동 보정에서 「충족」을 고르세요.
        </div>

        {/* 재직구간·수동 보정 없이 저장된 옛 값 — 엔진이 이 값으로 충족 처리하므로 보이고 끌 수 있게 한다 */}
        {fb.decedentCEORequirementMet && usesStoredCeoFlag(fb) && (
          <ToggleCard
            tone="amber"
            size="sm"
            title="대표이사 재직 요건 충족 — 이전에 저장한 값"
            description="재직 구간이나 개업연월일이 없어 이 값으로 충족 처리합니다. 끄거나, 재직 구간과 개업연월일을 모두 입력하면 이 값은 쓰지 않습니다."
            checked
            onCheckedChange={() => onChange({ decedentCEORequirementMet: false })}
          />
        )}

        {/* 재직 구간 입력 */}
        {periods.map((p, i) => (
          <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]" data-testid={`fb-ceo-period-${i}`}>
            <div className="space-y-1">
              <label className="block text-micro font-medium text-amber-700 dark:text-amber-300">
                대표이사 취임일 (재직 시작)
              </label>
              <DateInput
                value={p.startDate}
                onChange={(v) => setPeriods(periods.map((x, j) => (j === i ? { ...x, startDate: v } : x)))}
              />
            </div>
            <div className="space-y-1">
              <label className="block text-micro font-medium text-amber-700 dark:text-amber-300">
                대표이사 퇴임일 (재직 종료, 미퇴임 시 상속개시일)
              </label>
              <DateInput
                value={p.endDate}
                onChange={(v) => setPeriods(periods.map((x, j) => (j === i ? { ...x, endDate: v } : x)))}
              />
            </div>
            {periods.length > 1 && (
              <button
                type="button"
                onClick={() => setPeriods(periods.filter((_, j) => j !== i))}
                className="self-end rounded-md px-2 py-1.5 text-caption font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
              >
                삭제
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={() => setPeriods([...periods, { startDate: "", endDate: "" }])}
          className="rounded-md border border-dashed border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-700 hover:bg-amber-100/50 dark:text-amber-300 dark:hover:bg-amber-900/20"
        >
          + 재직 구간 추가
        </button>

        {/* 개업연월일 미입력 안내 */}
        {!fb.openingDate && (
          <div className="rounded bg-amber-100/60 dark:bg-amber-900/30 border border-amber-200 px-2 py-1 text-micro text-amber-800 dark:text-amber-200">
            ℹ️ 섹션① 가업 기본 정보의 <strong>개업연월일</strong>을 입력하면 영위기간 대비 재직 비율이 자동 계산됩니다.
          </div>
        )}

        <FbAutoCheckPreviewCard
          autoMet={autoCEO}
          override={fb.decedentCEORequirementMetOverride}
          formula={ceoFormula}
          lawLabel={familyBusinessRequirementNo("ceo", deathDate)}
          testId="fb-preview-decedent-ceo"
        />

        {/* 수동 보정 */}
        <div>
          <button
            type="button"
            onClick={() => setOpenCEO((v) => !v)}
            className={expandToggleClass("amber")}
          >
            {expandToggleLabel(openCEO)} · 수동 보정 (2) 승계 등)
          </button>
          {openCEO && (
            <div className="mt-1.5 space-y-1" data-testid="fb-override-decedent-ceo">
              <p className="text-micro text-muted-foreground">
                2)(피상속인 10년 이상 재직 + 상속인 승계 후 계속 재직)에 해당하거나 자동과 다른 경우. 「자동 복귀」를 누르면 자동판정으로 돌아갑니다.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => onChange({ decedentCEORequirementMetOverride: true })}
                  className={`px-2 py-1 text-micro rounded border ${fb.decedentCEORequirementMetOverride === true ? "bg-emerald-100 border-emerald-400 text-emerald-800" : "border-border bg-background"}`}
                >
                  충족 (수동)
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ decedentCEORequirementMetOverride: false })}
                  className={`px-2 py-1 text-micro rounded border ${fb.decedentCEORequirementMetOverride === false ? "bg-rose-100 border-rose-400 text-rose-800" : "border-border bg-background"}`}
                >
                  미충족 (수동)
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ decedentCEORequirementMetOverride: undefined })}
                  className={`px-2 py-1 text-micro rounded border ${fb.decedentCEORequirementMetOverride === undefined ? "bg-amber-100 border-amber-400 text-amber-800" : "border-border bg-background"}`}
                >
                  자동 복귀
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
