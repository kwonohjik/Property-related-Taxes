/**
 * DoneeMinorField — 수증자 미성년 판정 입력 (증여세 Step0).
 *
 * 주민등록번호 입력 → 증여일의 성년 연령(2013.7.1. 전 20세 · 이후 19세) 미만 자동판정(우선) + 수동 토글 fallback(D-1).
 * 자동판정 성공 시 읽기전용 배지 표시 + 수동 ToggleCard 숨김.
 * 파싱 실패/미입력/증여일 부재 시 수동 ToggleCard fallback.
 *
 * 주민번호는 클라이언트 derive 전용(엔진 미전송). 결과/PDF 미노출.
 * 미성년 판정 결과는 호출부 buildGiftTaxInput(④)이 resolveIsMinorDonee로 동일 derive.
 *
 * 법령: 민법 §4(성년 연령) · 상증법 §57①(미성년+증여재산가액 20억 초과 40% 할증).
 */

import { useMemo } from "react";
import { differenceInYears } from "@/lib/tax-engine/utc-date";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { computeAutoMinor } from "@/lib/calc/gift-donee-minor";
import { civilAdultAge } from "@/lib/tax-engine/civil-adult-age";
import { parseResidentNumber } from "@/lib/calc/resident-number";

interface DoneeMinorFieldProps {
  doneeResidentNumber: string;
  giftDate: string;
  isMinorDonee: boolean;
  onResidentNumberChange: (v: string) => void;
  onMinorToggle: (v: boolean) => void;
}

export function DoneeMinorField({
  doneeResidentNumber,
  giftDate,
  isMinorDonee,
  onResidentNumberChange,
  onMinorToggle,
}: DoneeMinorFieldProps) {
  // 자동판정(미성년 여부) — null이면 수동 fallback
  const autoMinor = useMemo(
    () => computeAutoMinor(doneeResidentNumber, giftDate),
    [doneeResidentNumber, giftDate],
  );
  const parsed = useMemo(
    () => parseResidentNumber(doneeResidentNumber ?? ""),
    [doneeResidentNumber],
  );
  // 배지 표시용 만 나이 (자동판정 성공 시에만)
  const age = useMemo(() => {
    if (autoMinor === null || !parsed || !giftDate) return null;
    return differenceInYears(new Date(giftDate), new Date(parsed.birthDate));
  }, [autoMinor, parsed, giftDate]);

  // 성년 연령은 증여일에 시행 중이던 민법 §4 — 증여일 입력 전에는 연령을 적지 않는다
  const adultAgeText = giftDate ? `증여일의 성년 연령 만 ${civilAdultAge(giftDate)}세` : "";

  return (
    <ToneCard tone="violet" sectionNum="§57" title="수증자 미성년자 (§57① 40% 할증 판정)">
      <FieldCard
        label="수증자 주민등록번호 (선택)"
        hint="앞 7자리(생년월일·성별)로 생년월일을 도출해 미성년 여부를 자동판정합니다. 검증 없이 생년월일만 계산에 사용합니다. 이 기기의 계산 이력에 저장되며 서버로 보내지 않습니다. 미입력 시 아래에서 직접 선택하세요."
      >
        <input
          type="text"
          inputMode="numeric"
          value={doneeResidentNumber}
          onChange={(e) => onResidentNumberChange(e.target.value)}
          placeholder="앞 6자리-뒤 7자리"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid="donee-resident-number"
        />
      </FieldCard>

      {autoMinor !== null ? (
        // 자동판정 성공 → 읽기전용 배지 (수동 토글 숨김)
        <div
          className="rounded-md border border-violet-200 bg-violet-100/60 px-3 py-2 text-xs text-violet-900 dark:text-violet-200 dark:bg-violet-900/40"
          data-testid="donee-minor-auto-badge"
        >
          생년월일 {parsed?.birthDate} · 증여일 기준 만 {age}세({adultAgeText}) →{" "}
          <span className="font-semibold">
            {autoMinor ? "미성년자" : "성년"}
          </span>{" "}
          {autoMinor
            ? "(§57① 40% 할증 대상 — 세대생략 증여재산가액 20억 초과 시)"
            : "(§57① 40% 할증 대상 아님)"}
        </div>
      ) : (
        // 파싱 실패/미입력 → 수동 토글 fallback
        <ToggleCard
          tone="violet"
          title="수증자 미성년자 (§57① 40% 할증 판정)"
          description={`수증자가 미성년자이고 세대생략 증여재산가액이 20억을 초과하면 30% 대신 40% 할증 적용${adultAgeText ? ` (${adultAgeText} 미만이 미성년)` : ""}`}
          checked={isMinorDonee}
          onCheckedChange={onMinorToggle}
        />
      )}
    </ToneCard>
  );
}
