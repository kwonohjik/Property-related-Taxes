"use client";

/**
 * Pre1990LandValuationInput — 1990.8.30. 이전 취득 토지 기준시가 환산 입력 UI
 *
 * 진입 조건: propertyType === "land" + acquisitionDate < 1990-08-30
 * (상위에서 `pre1990Enabled` 토글로 제어)
 *
 * 동작:
 *   - 면적은 상위 자산 면적과 자동 연동 (CompanionAcqPurchaseBlock에서 useEffect로 동기화)
 *   - 1990.1.1. 기준 개별공시지가(1990.8.30. 고시)는 vworld API(year=1990)로 자동 조회 가능
 *   - 모든 입력값 충족 시 클라이언트에서 환산 계산 → onCalculatedPrice 콜백으로 취득시 기준시가 자동 입력
 *   - 양도당시 개별공시지가는 별도 입력하지 않음 (양도시 기준시가는 상위에서 별도 관리)
 */

import { useEffect, useState } from "react";
import { CurrencyInput } from "./CurrencyInput";
import { ToggleCard } from "./ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { CollapsibleHintCard } from "@/components/calc/shared/CollapsibleHintCard";
import { RadioCardGroup } from "./RadioCardGroup";
import { getGradeValue } from "@/lib/tax-engine/data/land-grade-values";
import { calculatePre1990LandValuation } from "@/lib/tax-engine/pre-1990-land-valuation";
import { isDeemedAcquisitionApplied } from "@/lib/calc/transfer-163-9-base-date";
import { sec164AcqTimePointLabel } from "@/lib/calc/transfer-163-9-base-date";
import { Pre1990LandGradeLookup } from "./Pre1990LandGradeLookup";

export interface Pre1990FormSlice {
  pre1990Enabled: boolean;
  pre1990PricePerSqm_1990: string;
  pre1990PricePerSqm_atTransfer: string;
  pre1990Grade_current: string;
  pre1990Grade_prev: string;
  pre1990Grade_atAcq: string;
  pre1990GradeMode: "number" | "value";
}

interface Props {
  form: Pre1990FormSlice;
  onChange: (patch: Partial<Pre1990FormSlice>) => void;
  /** 취득 당시 면적 (㎡) — 환산 계산의 areaSqm. 상위 자산 aquisitionArea 주입. */
  acquisitionArea?: string;
  /** vworld 조회용 지번 주소 (1990.1.1. 기준 개별공시지가 자동 조회) */
  jibun?: string;
  /** 취득일 — 환산 계산 + CAP-2 트리거 판정용 */
  acquisitionDate?: string;
  /**
   * 「토지등급 조회」 기준일·셋째 등급 칸 라벨용 날짜 — 카드의 게이트가 `acquisitionDate`와 다른 날짜(상속개시일 등)로
   * 판정하는 사용처만 넘긴다. 없으면 `acquisitionDate`. 자동 환산(CAP-2 판정)은 계속 `acquisitionDate`를 쓴다 —
   * 엔진 `pre1990Land.acquisitionDate`와 같아야 화면 값과 엔진 값이 갈리지 않는다(계획서 pre1990-land-grade-lookup §11 P3).
   */
  gradeBaseDate?: string;
  /** 양도일 — 엔진 입력 형식상 필요 (계산엔 미사용) */
  transferDate?: string;
  /** 환산 결과(취득시 기준시가, 원 총액)를 부모에게 전달 — 자동 입력용 */
  onCalculatedPrice?: (standardPriceAtAcq: number) => void;
  /**
   * §163⑨1호(상속·증여 토지 — 상증법 평가액과 §164④ 가액 중 큰 금액) 맥락 — 토글 없이 칸을 항상 연다.
   * 켜는 쪽 술어는 `sec164LandFieldsAlwaysOpen`(⑧ 오류 이동 앵커와 같은 단일 소스).
   */
  alwaysOpen?: boolean;
}

/** 등급 입력을 파싱해 등급가액을 반환. 실패 시 null. */
function tryResolveGrade(mode: "number" | "value", input: string | undefined): { value: number; note: string } | null {
  if (!input) return null;
  const n = Number(input.replace(/,/g, ""));
  if (!Number.isFinite(n) || n <= 0) return null;
  if (mode === "number") {
    try {
      return { value: getGradeValue(Math.trunc(n)), note: `등급 ${Math.trunc(n)} → 등급가액 ${getGradeValue(Math.trunc(n)).toLocaleString("ko-KR")}` };
    } catch {
      return null;
    }
  }
  return { value: n, note: `등급가액 직접 입력: ${n.toLocaleString("ko-KR")}` };
}

function parseAmount(s: string | undefined): number {
  if (!s) return 0;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

export function Pre1990LandValuationInput({
  form,
  onChange,
  acquisitionArea,
  jibun,
  acquisitionDate,
  gradeBaseDate,
  transferDate,
  onCalculatedPrice,
  alwaysOpen,
}: Props) {
  const mode = form.pre1990GradeMode ?? "number";
  const gradeDate = gradeBaseDate || acquisitionDate;
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupMsg, setLookupMsg] = useState<{ text: string; kind: "ok" | "warn" | "err" } | null>(null);

  const previews = {
    current: tryResolveGrade(mode, form.pre1990Grade_current),
    prev:    tryResolveGrade(mode, form.pre1990Grade_prev),
    atAcq:   tryResolveGrade(mode, form.pre1990Grade_atAcq),
  };

  const area = parseAmount(acquisitionArea);
  const price1990 = parseAmount(form.pre1990PricePerSqm_1990);

  // 모든 입력 충족 시 자동 환산 계산 → 취득시 기준시가 자동 입력
  useEffect(() => {
    if (!form.pre1990Enabled) return;
    if (!onCalculatedPrice) return;
    if (!acquisitionDate || !transferDate) return;
    if (area <= 0 || price1990 <= 0) return;
    if (!previews.current || !previews.prev || !previews.atAcq) return;

    try {
      const result = calculatePre1990LandValuation({
        acquisitionDate: new Date(acquisitionDate),
        transferDate: new Date(transferDate),
        areaSqm: area,
        pricePerSqm_1990: price1990,
        // pricePerSqm_atTransfer 불필요 — optional. 양도시 기준시가는 상위 standardPriceAtTransfer로 공급.
        grade_1990_0830: { gradeValue: previews.current.value },
        gradePrev_1990_0830: { gradeValue: previews.prev.value },
        gradeAtAcquisition: { gradeValue: previews.atAcq.value },
      });
      onCalculatedPrice(result.standardPriceAtAcquisition);
    } catch {
      // 입력 불완전 — 무시 (사용자가 채우는 중)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    form.pre1990Enabled,
    acquisitionDate,
    acquisitionArea,
    transferDate,
    area,
    price1990,
    previews.current?.value,
    previews.prev?.value,
    previews.atAcq?.value,
  ]);

  /** 지정 연도의 개별공시지가(원/㎡) 조회. 없으면 0. 네트워크 오류는 throw. */
  async function fetchLandPrice(year: string): Promise<number> {
    const params = new URLSearchParams({ jibun: jibun!, propertyType: "land", year });
    const res = await fetch(`/api/address/standard-price?${params}`);
    if (!res.ok) return 0;
    const data = await res.json();
    return data.price ?? data.pricePerSqm ?? 0;
  }

  async function handleLookup1990Price() {
    if (!jibun) {
      setLookupMsg({ text: "먼저 소재지를 검색·선택하세요. (지번 주소 필요)", kind: "err" });
      return;
    }
    setLookupLoading(true);
    setLookupMsg(null);
    try {
      // Vworld의 1990년분(1990.8.30. 고시)은 필지마다 있기도 없기도 하다(실측 — 계획서 successor-right-carryover-contribution.plan.md §18).
      // 1990년분이 없으면 1991년분은 안내에 참고로만 보이고 칸은 채우지 않는다 — §164④가 정한 값은 1990.1.1. 기준이고,
      // 다른 연도 값을 넣으면 환산 기준시가가 달라진다(사용자 결정 2026-10-31 a).
      const price1990 = await fetchLandPrice("1990");
      if (price1990 > 0) {
        onChange({ pre1990PricePerSqm_1990: String(price1990) });
        setLookupMsg({ text: `1990년 개별공시지가: ${price1990.toLocaleString("ko-KR")}/㎡`, kind: "ok" });
        return;
      }

      const price1991 = await fetchLandPrice("1991");
      if (price1991 > 0) {
        setLookupMsg({
          text:
            `⚠ 이 필지는 1990년 개별공시지가 자동조회 자료가 없어 칸을 채우지 않았습니다(참고: 1991년 공시분 ${price1991.toLocaleString("ko-KR")}/㎡). ` +
            "1990.1.1. 기준 개별공시지가(1990.8.30. 고시)를 부동산공시가격 알리미(realtyprice.kr)에서 확인해 직접 입력하세요.",
          kind: "warn",
        });
        return;
      }

      setLookupMsg({ text: "1990~1991년 가격 정보 없음 — 직접 입력해주세요.", kind: "err" });
    } catch {
      setLookupMsg({ text: "네트워크 오류 — 직접 입력해주세요.", kind: "err" });
    } finally {
      setLookupLoading(false);
    }
  }

  const body = (
      <div className="space-y-4">
          {/* 면적 — 상위 자산 취득 당시 면적 자동 연동 (직접 수정 불필요) */}
          {acquisitionArea && (
            <p className="text-xs text-muted-foreground">
              환산 면적: <strong>{parseAmount(acquisitionArea).toLocaleString("ko-KR")}㎡</strong>
              <span className="ml-1">(취득 당시 면적 자동 적용)</span>
            </p>
          )}
          {!acquisitionArea && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              ⚠ 취득 당시 면적을 먼저 입력하면 환산 계산이 자동으로 실행됩니다.
            </p>
          )}

          {/* 1990.1.1. 기준 개별공시지가 + 조회 버튼 */}
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">
              1990.1.1. 기준 개별공시지가(1990.8.30. 고시) (원/㎡) <span className="text-destructive">*</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-40 flex-1">
                <CurrencyInput
                  label=""
                  data-field="pre1990PricePerSqm_1990"
                  value={form.pre1990PricePerSqm_1990 ?? ""}
                  onChange={(v) => onChange({ pre1990PricePerSqm_1990: v })}
                  placeholder="㎡당 가액 입력"
                />
              </div>
              <button
                type="button"
                onClick={handleLookup1990Price}
                disabled={lookupLoading || !jibun}
                className="shrink-0 px-3 py-2 rounded-md text-sm border border-border bg-background hover:bg-muted disabled:opacity-50 transition-colors"
              >
                {lookupLoading ? "조회 중…" : "공시가격 조회"}
              </button>
            </div>
            {lookupMsg && (
              <p
                className={`text-xs ${
                  lookupMsg.kind === "ok"
                    ? "text-green-700 dark:text-green-400"
                    : lookupMsg.kind === "warn"
                      ? "text-amber-700 dark:text-amber-400"
                      : "text-destructive"
                }`}
              >
                {lookupMsg.text}
              </p>
            )}
          </div>

          {/* 토지등급 조회 — 모드를 「등급번호」로 바꾸므로 모드 토글 바로 위(영향 필드 직전) */}
          <Pre1990LandGradeLookup form={form} onChange={onChange} jibun={jibun} acquisitionDate={gradeDate} />

          {/* 등급 입력 모드 토글 */}
          <div className="space-y-1.5">
            <p className="text-sm font-medium">토지등급 입력 방식</p>
            <RadioCardGroup
              name="pre1990GradeMode"
              tone="amber"
              layout="inline"
              options={[
                { value: "number", label: "등급번호 (1~365)" },
                { value: "value", label: "등급가액 직접 입력" },
              ]}
              value={mode}
              onChange={(v) => onChange({ pre1990GradeMode: v })}
            />
          </div>

          {/* 3개 등급 */}
          <div className="grid grid-cols-3 gap-2">
            <GradeField
              label="1990.8.30. 현재 등급"
              field="pre1990Grade_current"
              value={form.pre1990Grade_current ?? ""}
              onChange={(v) => onChange({ pre1990Grade_current: v })}
              preview={previews.current}
              mode={mode}
            />
            <GradeField
              label="1990.8.30. 직전 등급"
              field="pre1990Grade_prev"
              value={form.pre1990Grade_prev ?? ""}
              onChange={(v) => onChange({ pre1990Grade_prev: v })}
              preview={previews.prev}
              mode={mode}
            />
            <GradeField
              label={`${sec164AcqTimePointLabel(gradeDate, "취득시")} 유효 등급`}
              field="pre1990Grade_atAcq"
              value={form.pre1990Grade_atAcq ?? ""}
              onChange={(v) => onChange({ pre1990Grade_atAcq: v })}
              preview={previews.atAcq}
              mode={mode}
            />
          </div>

          {isDeemedAcquisitionApplied(gradeDate) && (
            <p className="text-caption text-muted-foreground">
              ※ 1984.12.31. 이전 취득 자산은 「소득세법」 부칙(법률 제4803호) §8에 따라
              <b> 1985.1.1.에 취득한 것으로 봅니다</b>. 따라서 §164④의 「취득당시」 등급도
              <b> 실제 취득일이 아니라 1985.1.1. 시점</b>에 유효했던 등급을 입력하세요.
            </p>
          )}
          <p className="text-caption text-muted-foreground">
            ※ 토지대장 및 부동산공시가격 알리미(realtyprice.kr)에서 조회 가능합니다.
            1990.1.1. 등급조정이 없었다면 직전 등급은 현재 등급과 동일하게 입력하세요.
            1990.1.1.~8.29.에 수시조정이 있었다면 직전 등급은 마지막 수시조정일 전날의 등급입니다(「소득세법 시행규칙」 §80⑦).
          </p>
          <CollapsibleHintCard tone="amber" summary="취득당시 토지등급이 없거나 신등급이 설정되지 않은 경우 (집행기준 99-164-7·8)">
            <div className="space-y-2 text-caption text-muted-foreground" data-testid="pre1990-grade-missing-guide">
              <div>
                <p className="font-semibold">취득당시 설정된 토지등급이 없는 경우 (집행기준 99-164-7)</p>
                <p>아래 순서에 따라 적용할 토지등급을 정해 위의 셋째 등급 칸(취득 시점 등급)에 입력하세요.</p>
                <ol className="list-decimal space-y-0.5 pl-5">
                  <li>재산세과세대장상에 등재된 토지등급</li>
                  <li>해당 토지와 품위·상황이 유사한 인근토지의 등급가격을 참작하여 시장(구청장)·군수가 결정한 가액</li>
                  <li>해당 토지와 바로 인접한 토지 중 품위·상황이 유사한 토지의 등급</li>
                  <li>품위·상황이 유사한 토지가 없으면 해당 토지 소재지 동(리)의 최하등급</li>
                </ol>
              </div>
              <div>
                <p className="font-semibold">1984.7.1. 토지대장상 신등급이 재설정되지 않은 경우 (집행기준 99-164-8)</p>
                <p>
                  1984.6.30. 현재 토지대장상의 등급(구등급)을 신등급으로 다시 설정해 입력하세요.
                  구등급의 평당 등급가액에 0.3025를 곱해 ㎡당 등급가액을 구하고, 신등급표의 해당 가액에 맞는 등급으로 설정합니다.
                  해당 가액에 맞는 등급이 없으면 직상위등급으로 설정합니다.
                </p>
                <p>
                  사례(집행기준): 구토지 77등급(평당 300천원 → ㎡당 90,749.5원)은 신등급표의 203등급(89,300원)과 204등급(93,700원) 사이이며,
                  직상위등급인 203등급(89,300원)을 적용합니다.
                </p>
                <p>※ 이 카드는 안내입니다. 등급 변환은 자동 계산하지 않으니 위 방법으로 구한 등급번호를 직접 입력하세요.</p>
              </div>
            </div>
          </CollapsibleHintCard>
      </div>
  );

  // §163⑨1호 비교 맥락(`alwaysOpen`) — 토글 없이 칸을 항상 연다. 이 토글은 그 맥락의 계산을 바꾸지 않는다(켜도 꺼도 결과가 같다 —
  // 5칸이 모두 차 있으면 토글과 무관하게 비교에 쓰인다). 칸을 토글 뒤에 숨기면 안 보이는 값이 취득가액을 바꾼다(별건 B3).
  if (alwaysOpen) {
    return (
      <ToneCard tone="amber" title="1990.8.30. 이전 취득 토지 기준시가 환산 (§164④)">
        {body}
      </ToneCard>
    );
  }
  return (
    <ToggleCard
      tone="amber"
      title="1990.8.30. 이전 취득 토지 기준시가 환산"
      data-field="pre1990Enabled"
      checked={form.pre1990Enabled}
      onCheckedChange={(v) => onChange({ pre1990Enabled: v })}
    >
      {body}
    </ToggleCard>
  );
}

function GradeField({
  label,
  value,
  onChange,
  preview,
  mode,
  field,
}: {
  label: string;
  /** 검증 오류 → 입력칸 이동 앵커 */
  field: string;
  value: string;
  onChange: (v: string) => void;
  preview: { value: number; note: string } | null;
  mode: "number" | "value";
}) {
  return (
    <div className="space-y-1" data-field={field}>
      <label className="block text-xs font-medium leading-snug">{label} <span className="text-destructive">*</span></label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 max-w-24 rounded-md border border-border bg-background px-3 py-2 text-sm"
          placeholder={mode === "number" ? "등급 번호" : "등급가액"}
        />
        {/* 등급번호 모드에서만 환산된 등급가액을 옆에 표시 (직접입력 모드는 입력값이 곧 등급가액) */}
        {mode === "number" && preview && (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            등급가액 {preview.value.toLocaleString("ko-KR")}
          </span>
        )}
      </div>
      {value && !preview && (
        <p className="text-caption text-destructive">등급 범위 밖이거나 올바르지 않은 값입니다.</p>
      )}
    </div>
  );
}
