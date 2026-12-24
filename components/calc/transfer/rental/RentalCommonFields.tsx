"use client";

/**
 * §97 시리즈 공통 입력 필드 묶음
 * - 등록일(DateInput)·세무서 등록(ToggleCard)·임대개시일(DateInput)
 * - 임대료 5% 증액 위반(RadioCardGroup, 3-state: "" 미선택)
 *   → "있음" 시 계약 이력 표 (최소 2행 안내)
 * - 유예 초과 공실(RadioCardGroup, 3-state: null 미선택)
 *   → "있음" 시 구간 [시작~종료] [+ 추가]
 *   ⚠️ 임계는 조문마다 다르다 — `vacancyGraceMonths` prop으로 받는다(D1-03).
 */

import { useId } from "react";
import type { ReactNode } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { hasRentIncreaseRule } from "@/lib/calc/rental-rent-increase-label";
import { RENT_INCREASE_VIOLATION_LABEL } from "@/lib/calc/rental-rent-increase-label";
import { rentIncreaseSectionTitle } from "@/lib/calc/rental-rent-increase-label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type {
  RentalCommonFormFields,
  RentHistoryFormItem,
  VacancyPeriodFormItem,
} from "@/lib/stores/calc-wizard-asset-reduction";

interface Props {
  value: RentalCommonFormFields;
  onChange: (patch: Partial<RentalCommonFormFields>) => void;
  /** 섹션 번호 오프셋 — RentalCommonFields가 렌더하는 ③④ 섹션의 시작 번호 */
  sectionOffset?: number;
  /**
   * 공실 유예 개월 — 질문 문구와 안내를 가른다 (D1-03).
   * §97·§97의2·§97의3·§97의4 = 3 (조특칙 §44 「3월이내」)
   * §97의5 = 6 (조특령 §97의5①1호 「6개월 이내」)
   * 기본값을 두지 않는다 — 호출부가 조문을 명시하지 않으면 컴파일이 실패해야 한다.
   */
  vacancyGraceMonths: 3 | 6;
  /**
   * 임대기간 분 안분이 있는 조문인가 — §97의3⑤·§97의5②만 true (D2-06).
   * §97·§97의2·§97의4는 기준시가 안분이 없어 「임대 종료 시점」을 묻지 않는다.
   */
  hasGainProration?: boolean;
  /**
   * 검증 오류 → 입력칸 이동 앵커의 조문 타입 — `reduction.${fieldType}.…`
   * (`transfer-tax-validate-reductions.ts`). §97 시리즈 6조문이 이 폼을 공유한다.
   */
  fieldType?: string;
  /**
   * 공실 카드 하단 슬롯 — §97의5의 수용·정비사업 간주기간(조특령 §97의5①2호·3호).
   * 공실 판정과 같은 축(계속 임대 판정)이라 같은 카드에 둔다(UI 순서 = 엔진 순서).
   */
  vacancyExtra?: ReactNode;
  /** 종료 칸 바로 아래 — 「양도 전에 임대 종료 또는 등록 말소」일 때만 그린다(§97의3 자동말소 토글) */
  endExtra?: ReactNode;
  /** 안분 D 칸 라벨·안내 — 조합원입주권 §97의3은 관리처분계획 인가일 기준시가(G-7 Q-6 a) */
  stdPriceAtTransferLabel?: string;
  stdPriceAtTransferHint?: string;
  /** 안분 E 칸 안내 — 토지·건물 취득일이 다른 주택의 §97의3 */
  stdPriceAtAcquisitionHint?: string;
}

const CONTRACT_TYPE_LABELS: Record<RentHistoryFormItem["contractType"], string> = {
  jeonse: "전세",
  monthly: "월세",
  semi_jeonse: "반전세",
};

/** 섹션 배지 원문자 — 임대 감면 입력 폼 전체가 공유하는 표기(`Rental97MainInputForm`의 `CIRCLED`와 같은 것). */
export const CIRCLED_SECTION_NUM = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧"] as const;

export function RentalCommonFields({ value, onChange, sectionOffset = 3, vacancyGraceMonths, hasGainProration = false, fieldType = "unspecified", vacancyExtra, endExtra, stdPriceAtTransferLabel, stdPriceAtTransferHint, stdPriceAtAcquisitionHint }: Props) {
  /**
   * 🔴 라디오 `name`이 전역 상수라 **자산 간에 한 그룹으로 묶였다**
   *    (2026-09-07 대장 재대조 · #25). 감면은 자산-수준(`asset.reductions`)이므로 다자산에서
   *    같은 폼이 여러 번 마운트되는데, native radio는 같은 `name`이면 하나만 선택된다 —
   *    자산 2의 선택이 자산 1을 **해제**했다. 인스턴스마다 다른 접두사를 붙인다
   *    (`CompanionAcquisitionCauseSection`이 같은 결함을 이미 고쳤다).
   */
  const uid = useId();
  /** §97의5 — 안분 분모 생략 분기 (조특령 §97의5② — 계속 임대면 비율 1) */
  const is975 = fieldType === "rental_97_5";
  /**
   * 임대 종료일(종점)·1년 재증액 안내를 쓰는 조문 — §97의5①2호·§97의3①1호 「10년 이상 계속하여 임대한 후 양도」,
   * 조특령 §97의3③1호 후단(§97의5는 ①3호로 준용). 두 평가기만 이 값을 읽는다.
   */
  const usesEndDateAndInterval = fieldType === "rental_97_5" || fieldType === "rental_97_3";
  const graceLabel = vacancyGraceMonths === 3 ? "3개월" : "6개월";
  const graceBasis =
    vacancyGraceMonths === 3
      ? "조특칙 §44 — 기존 임차인 퇴거일부터 다음 임차인 입주일까지 3월 이내는 임대기간에 산입"
      : "기존 임차인 퇴거일부터 다음 임차인 주민등록 이전일까지의 공실을 기간과 관계없이 모두 넣으세요. " +
        "6개월 이내 공실은 계속 임대가 끊긴 것으로 보지 않지만 10년을 셀 때는 빼고 셉니다(그만큼 더 임대해야 함). " +
        "임대개시 후 10년을 채우기 전에 6개월을 넘는 공실이 있으면 계속 임대가 끊겨 감면을 받을 수 없습니다(끊긴 뒤 다시 임대한 기간은 세지 않음). " +
        "10년을 채운 뒤의 공실은 상관없습니다.";
  /**
   * 공실 질문 — §97의5는 6개월 이내 공실도 기간에서 빼므로(G5-2 · `evaluateContinuousRental975`) 길이와 관계없이 모두 묻는다.
   * 나머지 조문은 유예(3월)를 넘는 공실만 차감하므로 그것만 묻는다. ⑧ 메시지(`transfer-tax-validate-rental-97.ts`)와 같은 문구.
   */
  const vacancyQuestion = vacancyGraceMonths === 3 ? `${graceLabel}을 초과하는 공실 구간` : "공실 구간(6개월 이내 포함)";
  // ── 임대료 계약 이력 ──
  function addRentHistory() {
    const next: RentHistoryFormItem = {
      contractDate: "",
      contractType: "monthly",
      monthlyRent: "",
      deposit: "",
    };
    onChange({ rentHistory: [...(value.rentHistory ?? []), next] });
  }

  function removeRentHistory(idx: number) {
    onChange({ rentHistory: (value.rentHistory ?? []).filter((_, i) => i !== idx) });
  }

  function updateRentHistory(idx: number, patch: Partial<RentHistoryFormItem>) {
    onChange({
      rentHistory: (value.rentHistory ?? []).map((item, i) =>
        i === idx ? { ...item, ...patch } : item,
      ),
    });
  }

  // ── 공실 구간 ──
  function addVacancy() {
    const next: VacancyPeriodFormItem = { startDate: "", endDate: "" };
    onChange({ vacancyPeriods: [...(value.vacancyPeriods ?? []), next] });
  }

  function removeVacancy(idx: number) {
    onChange({ vacancyPeriods: (value.vacancyPeriods ?? []).filter((_, i) => i !== idx) });
  }

  function updateVacancy(idx: number, patch: Partial<VacancyPeriodFormItem>) {
    onChange({
      vacancyPeriods: (value.vacancyPeriods ?? []).map((item, i) =>
        i === idx ? { ...item, ...patch } : item,
      ),
    });
  }

  /**
   * 🔴 섹션 배지가 한 화면에서 원문자(①②)와 아라비아 숫자(3·4)로 갈렸다
   *    (2026-09-07 대장 재대조 · #28). 호출부(`Rental97MainInputForm` 등)는 `ToneCard sectionNum`에
   *    원문자를 넘기는데 이 컴포넌트만 raw 숫자를 넘겼다. 표기를 호출부와 통일한다.
   */
  const circled = (n: number) => CIRCLED_SECTION_NUM[n - 1] ?? String(n);
  /** §97(본문·단서)·§97의2는 임대료 증액 요건이 없어 그 섹션을 그리지 않고, 뒤 섹션 번호를 당긴다 (`hasRentIncreaseRule`) */
  const showRentSection = hasRentIncreaseRule(fieldType);
  const rentSlots = showRentSection ? 1 : 0;
  const sec3 = circled(sectionOffset);
  const sec4 = circled(sectionOffset + rentSlots);
  // 🔴 종전 `sec4 + 1`은 이미 원문자 **문자열**이라 덧셈이 연결이 되어 「④1」로 떴다(S16-9). 번호 계산은 숫자로 한다.
  const sec5 = circled(sectionOffset + rentSlots + 1);

  return (
    <>
      {/* ③ 임대료 증액 제한 — §97의3·§97의4·§97의5만 */}
      {showRentSection && (
      <ToneCard tone="violet" sectionNum={sec3} title={rentIncreaseSectionTitle(fieldType)} bodyClassName="space-y-2">
        <div>
          <p className="text-xs text-muted-foreground mb-1.5">{RENT_INCREASE_VIOLATION_LABEL}</p>
          {/* §97의3·§97의5 — 조특령 §97의3③1호 후단, §97의4 — 소령 §167의3①2호 가·다목 괄호.
              1년 이내 재증액 금지도 엔진이 계약 이력으로 판정한다 */}
            <p className="mb-1.5 text-micro text-muted-foreground">
              {fieldType === "rental_97_4"
                ? "소득세법 시행령 §167의3①2호 — 5% 한도는 2019.2.12 이후 체결·갱신한 계약을 기준으로 다음 계약의 증가율을 판정하고, 1년 이내 재증액 금지는 2020.2.11 이후 체결·갱신한 계약을 기준으로 그 다음 증액부터 판정합니다. 5% 이내라도 마지막 증액일(증액 전이면 첫 계약일)로부터 1년 이내(다음 해 같은 날까지)에 올렸다면 위반입니다 — 동결·감액 갱신은 1년을 새로 세지 않습니다."
                : "조특령 §97의3③1호 — 임대사업자 등록일·세무서 사업자등록일·실제 임대개시일 중 가장 늦은 날 이후 체결·갱신한 계약부터 판정합니다. 1년 이내 재증액 금지는 직전 계약이 2020.2.11 이후인 경우부터 적용합니다. 5% 이내라도 마지막 증액일(증액 전이면 첫 계약일)로부터 1년 이내(다음 해 같은 날까지)에 올렸다면 위반입니다 — 동결·감액 갱신은 1년을 새로 세지 않습니다."}
              {" "}이 경우 「있음」을 고르고 계약 이력을 입력하세요.
            </p>
          <RadioCardGroup
            data-field={`reduction.${fieldType}.rentIncreaseViolationMode`}
            name={`rentIncreaseViolationMode-${uid}`}
            layout="inline"
            tone="violet"
            value={value.rentIncreaseViolationMode}
            onChange={(v) => onChange({ rentIncreaseViolationMode: v as RentalCommonFormFields["rentIncreaseViolationMode"] })}
            options={[
              { value: "none", label: "없음" },
              { value: "has_violation", label: "있음" },
            ]}
          />
          {value.rentIncreaseViolationMode === "" && (
            <p className="mt-1 text-micro text-rose-700 dark:text-rose-400">※ 반드시 선택하세요 (미선택 시 계산 불가)</p>
          )}
        </div>

        {value.rentIncreaseViolationMode === "has_violation" && (
          <div className="mt-2 space-y-2" data-field={`reduction.${fieldType}.rentHistory`}>
            <p className="text-xs font-medium text-violet-800 dark:text-violet-200">
              계약 이력 입력 (최소 2건 이상 — 위반 시점 확인용)
            </p>
            {(value.rentHistory ?? []).map((item, idx) => (
              <div key={idx} className="rounded-md border border-violet-200 bg-white/70 dark:bg-white/5 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-violet-700 dark:text-violet-300">계약 {idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeRentHistory(idx)}
                    className="text-micro text-rose-700 hover:underline dark:text-rose-400"
                  >
                    삭제
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-caption font-medium">계약일</label>
                    <DateInput
                      value={item.contractDate}
                      onChange={(v) => updateRentHistory(idx, { contractDate: v })}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-caption font-medium">계약 유형</label>
                    <Select
                      value={item.contractType}
                      onValueChange={(v) => v && updateRentHistory(idx, { contractType: v as RentHistoryFormItem["contractType"] })}
                    >
                      <SelectTrigger>
                        <SelectValue>{CONTRACT_TYPE_LABELS[item.contractType]}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="monthly">월세</SelectItem>
                        <SelectItem value="jeonse">전세</SelectItem>
                        <SelectItem value="semi_jeonse">반전세</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {(item.contractType === "monthly" || item.contractType === "semi_jeonse") && (
                    <div>
                      <label className="mb-1 block text-caption font-medium">월세 (원)</label>
                      <CurrencyInput
                        label=""
                        value={item.monthlyRent}
                        onChange={(v) => updateRentHistory(idx, { monthlyRent: v })}
                      />
                    </div>
                  )}
                  <div>
                    <label className="mb-1 block text-caption font-medium">보증금 (원)</label>
                    <CurrencyInput
                      label=""
                      value={item.deposit}
                      onChange={(v) => updateRentHistory(idx, { deposit: v })}
                    />
                  </div>
                </div>
              </div>
            ))}
            {(value.rentHistory ?? []).length < 2 && (
              <p className="text-micro text-amber-700 dark:text-amber-300">
                ※ 최소 2건 입력 필요 (현재 {(value.rentHistory ?? []).length}건)
              </p>
            )}
            <button
              type="button"
              onClick={addRentHistory}
              className="text-xs text-violet-700 hover:underline font-medium dark:text-violet-300"
            >
              + 계약 추가
            </button>
          </div>
        )}
      </ToneCard>
      )}

      {/* ④ 공실 기간 */}
      <ToneCard tone="sky" sectionNum={sec4} title="공실 기간" bodyClassName="space-y-2">
        <div>
          <p className="text-xs text-muted-foreground mb-1.5">
            {vacancyQuestion}
          </p>
          <p className="mb-1.5 text-micro text-muted-foreground">{graceBasis}</p>
          <RadioCardGroup
            data-field={`reduction.${fieldType}.hasVacancyOverGrace`}
            name={`hasVacancyOverGrace-${uid}`}
            layout="inline"
            tone="sky"
            value={value.hasVacancyOverGrace === null ? "" : value.hasVacancyOverGrace ? "yes" : "no"}
            onChange={(v) => onChange({ hasVacancyOverGrace: v === "yes" ? true : false })}
            options={[
              { value: "no", label: "없음" },
              { value: "yes", label: "있음" },
            ]}
          />
          {value.hasVacancyOverGrace === null && (
            <p className="mt-1 text-micro text-rose-700 dark:text-rose-400">※ 반드시 선택하세요 (미선택 시 계산 불가)</p>
          )}
        </div>

        {value.hasVacancyOverGrace === true && (
          <div className="mt-2 space-y-2" data-field={`reduction.${fieldType}.vacancyPeriods`}>
            <p className="text-xs font-medium text-sky-800 dark:text-sky-200">공실 구간 입력</p>
            {(value.vacancyPeriods ?? []).map((period, idx) => (
              <div key={idx} className="flex items-center gap-2 flex-wrap">
                <DateInput
                  value={period.startDate}
                  onChange={(v) => updateVacancy(idx, { startDate: v })}
                />
                <span className="text-xs text-muted-foreground">~</span>
                <DateInput
                  value={period.endDate}
                  onChange={(v) => updateVacancy(idx, { endDate: v })}
                />
                <button
                  type="button"
                  onClick={() => removeVacancy(idx)}
                  className="text-micro text-rose-700 hover:underline dark:text-rose-400"
                >
                  삭제
                </button>
              </div>
            ))}
            {(value.vacancyPeriods ?? []).length === 0 && (
              <p className="text-micro text-amber-700 dark:text-amber-300">※ 공실 구간을 1개 이상 추가하세요</p>
            )}
            <button
              type="button"
              onClick={addVacancy}
              className="text-xs text-sky-700 hover:underline font-medium dark:text-sky-300"
            >
              + 구간 추가
            </button>
          </div>
        )}
        {vacancyExtra}
      </ToneCard>

      {/* 임대 종료 시점 — 조특령 §97의3⑤ B · §97의5② (D2-06) */}
      {hasGainProration && (
        <ToneCard
          tone="violet"
          sectionNum={sec5}
          title="임대 종료 시점"
          bodyClassName="space-y-2"
        >
          <div>
            <p className="mb-1.5 text-xs text-muted-foreground">
              장기일반민간임대주택 등록을 유지한 채 양도일까지 임대했습니까?
            </p>
            {/* 말소 뒤 임대는 임대기간이 아니다 — 령 「그 등록(한) 기간 동안」 (rental-97-5-deregistration-end.plan.md D-1 · Q-1 a) */}
            <p data-testid="rental-dereg-hint" className="mb-1.5 text-micro text-muted-foreground">
              등록이 말소(자진말소·자동말소)됐으면 그 뒤에 계속 임대해도 임대기간에 들어가지 않습니다 —{" "}
              {is975 ? "조특령 §97의5① 「그 등록한 기간 동안」" : "조특령 §97의3② 「그 등록 기간 동안」"}. 이 경우 「양도 전에 임대
              종료 또는 등록 말소」를 고르세요.
            </p>
            <p className="mb-1.5 text-micro text-muted-foreground">
              조특령 §97의3⑤·§97의5② — 안분 산식의 분자는 「실제 임대기간의 <strong>마지막 날</strong>의
              기준시가」입니다. 양도일 기준시가와 별개 변수여서, 임대를 끝내고 시간이 지난 뒤 양도했다면
              그 시점 기준시가가 따로 필요합니다.
            </p>
            <RadioCardGroup
              data-field={`reduction.${fieldType}.rentalContinuesToTransfer`}
              name={`rentalContinuesToTransfer-${uid}`}
              layout="inline"
              tone="violet"
              value={
                value.rentalContinuesToTransfer === null
                  ? ""
                  : value.rentalContinuesToTransfer
                    ? "yes"
                    : "no"
              }
              onChange={(v) => onChange({ rentalContinuesToTransfer: v === "yes" })}
              options={[
                { value: "yes", label: "양도일까지 등록·임대 유지" },
                { value: "no", label: "양도 전에 임대 종료 또는 등록 말소" },
              ]}
            />
            {value.rentalContinuesToTransfer === null && (
              <p className="mt-1 text-micro text-rose-700 dark:text-rose-400">
                ※ 반드시 선택하세요 (미선택 시 계산 불가)
              </p>
            )}
          </div>

          {value.rentalContinuesToTransfer === false && (
            <div className="mt-2 border-t border-violet-200 pt-2">
              {/* §97의5①2호·§97의3①1호 — 임대기간 판정의 종점. 두 평가기만 읽으므로 그 조문에서만 묻는다. */}
              {usesEndDateAndInterval && (
                <div className="mb-2">
                  <label className="mb-1 block text-xs font-medium">임대 종료일 또는 등록 말소일 (먼저 온 날)</label>
                  <DateInput
                    data-field={`reduction.${fieldType}.rentalEndDate`}
                    value={value.rentalEndDate}
                    onChange={(v) => onChange({ rentalEndDate: v })}
                  />
                  <p className="mt-1 text-micro text-muted-foreground">
                    실제 임대기간의 마지막 날 — 임대기간 요건은 이 날까지로 판정합니다 ({is975 ? "§97의5①2호" : "§97의3①1호"} 「10년 이상 계속하여 임대한 후 양도」).
                    이 날 뒤에 맺은 계약의 임대료 증액은 따지지 않습니다
                    {is975
                      ? " (서면-2017-법령해석재산-1253)."
                      : " (§97의5 해석 서면-2017-법령해석재산-1253을 같은 「등록 기간」 문언에 적용 — §97의3 정면 해석례는 없어 확인이 필요합니다)."}
                  </p>
                </div>
              )}
              {endExtra && <div className="mb-2">{endExtra}</div>}
              <CurrencyInput
                label="임대 종료일 당시 기준시가 (주택+부속토지 합계)"
                data-field={`reduction.${fieldType}.stdPriceAtRentalEnd`}
                value={value.stdPriceAtRentalEnd}
                onChange={(v) => onChange({ stdPriceAtRentalEnd: v })}
              />
              <p className="mt-1 text-micro text-muted-foreground">
                산식의 B — 실제 임대기간 마지막 날의 기준시가
              </p>
            </div>
          )}

          {/* Q10 — 안분 분모의 두 시점(E·D). 자산 카드의 취득시·양도시 기준시가는
              추계·분리 모드에서만 엔진에 전송되므로, 실지거래가액 모드에서는 채울 칸이
              없어 안분이 성립하지 않았다(§97의3 전액 불적용). 비우면 자산 카드 값으로
              폴백하므로 추계 모드 사용자는 종전과 같다. */}
          {/* §97의5② — 계속 임대면 (D − E) ÷ (D − E) = 1이라 분모 기준시가가 결과를 바꾸지 않는다(묻지 않는다). */}
          {!(is975 && value.rentalContinuesToTransfer !== false) && (
          <div className="mt-2 space-y-2 border-t border-violet-200 pt-2">
            <p className="text-micro text-muted-foreground">
              안분 산식의 분모 — <strong>양도 당시 기준시가 D − 취득 당시 기준시가 E</strong>.
              자산 카드의 환산 입력이 있으면 비워 두어도 그 값을 씁니다{stdPriceAtAcquisitionHint ? "(취득 당시는 제외 — 아래 안내)" : ""} — <strong>두 곳에 서로
              다른 값을 넣지 마세요</strong>(이 칸이 우선합니다). 재개발·재건축 원조합원 자산은 자산 카드에
              기준시가 칸이 없으므로 여기에 입력하세요.
            </p>
            <CurrencyInput
              label="취득 당시 기준시가 (주택+부속토지 합계)"
              data-field={`reduction.${fieldType}.stdPriceAtAcquisition`}
              value={value.stdPriceAtAcquisition}
              onChange={(v) => onChange({ stdPriceAtAcquisition: v })}
            />
            {stdPriceAtAcquisitionHint && (
              <p className="mt-1 text-micro text-muted-foreground" data-testid={`reduction-${fieldType}-std-price-e-hint`}>
                {stdPriceAtAcquisitionHint}
              </p>
            )}
            <CurrencyInput
              label={stdPriceAtTransferLabel ?? "양도 당시 기준시가 (주택+부속토지 합계)"}
              data-field={`reduction.${fieldType}.stdPriceAtTransfer`}
              value={value.stdPriceAtTransfer}
              onChange={(v) => onChange({ stdPriceAtTransfer: v })}
            />
            {stdPriceAtTransferHint && (
              <p className="mt-1 text-micro text-muted-foreground" data-testid={`reduction-${fieldType}-std-price-d-hint`}>
                {stdPriceAtTransferHint}
              </p>
            )}
          </div>
          )}
        </ToneCard>
      )}
    </>
  );
}

// ── 등록일·세무서 등록·임대개시일 공통 상단 필드 (섹션 ① 내부에서 사용) ──

/**
 * 세무서 사업자 등록 토글 — `RegistrationFields`(§97의2·§97의3·§97의4·§97 본류)와
 * `Rental975InputForm`(§97의5)이 **같은 토글**을 쓴다.
 *
 * §97의5는 등록일 아래에 3개월 검증 배지가 들어가 `RegistrationFields`를 통째로 쓸 수 없어
 * 종전에는 토글을 복제해 뒀다 — 제목·설명이 갈리면 같은 요건이 화면마다 다르게 설명된다.
 * 레이아웃은 각자 두되 토글만 여기로 올린다.
 */
export function TaxRegistrationToggle({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
}) {
  return (
    <ToggleCard
      variant="chip"
      checked={checked}
      onCheckedChange={onCheckedChange}
      title="세무서 사업자 등록"
      description="소득세법 §168 — 임대개시 인정 요건"
      tone="violet"
    />
  );
}

interface RegistrationFieldsProps {
  registrationDate: string;
  isTaxRegistered: boolean;
  rentalStartDate: string;
  onRegistrationDateChange: (v: string) => void;
  onIsTaxRegisteredChange: (v: boolean) => void;
  onRentalStartDateChange: (v: string) => void;
  /** 검증 오류 → 입력칸 이동 앵커의 조문 타입 — `reduction.${fieldType}.registrationDate`·`.rentalStartDate` */
  fieldType?: string;
  /** 등록일 칸 아래 조문별 안내 — 등록일을 어느 날로 볼지가 조문마다 다르다(§97의4: 단기→장기 전환 시 처음 등록한 날). */
  registrationDateHint?: ReactNode;
}

export function RegistrationFields({
  registrationDate,
  isTaxRegistered,
  rentalStartDate,
  onRegistrationDateChange,
  onIsTaxRegisteredChange,
  onRentalStartDateChange,
  fieldType = "unspecified",
  registrationDateHint,
}: RegistrationFieldsProps) {
  return (
    <div className="space-y-2">
      <div>
        <label className="mb-1 block text-xs font-medium">지자체 임대사업자 등록일</label>
        <DateInput data-field={`reduction.${fieldType}.registrationDate`} value={registrationDate} onChange={onRegistrationDateChange} />
        {registrationDateHint && <p className="mt-1 text-micro text-muted-foreground">{registrationDateHint}</p>}
      </div>
      <TaxRegistrationToggle checked={isTaxRegistered} onCheckedChange={onIsTaxRegisteredChange} />
      <div>
        <label className="mb-1 block text-xs font-medium">임대개시일</label>
        <DateInput data-field={`reduction.${fieldType}.rentalStartDate`} value={rentalStartDate} onChange={onRentalStartDateChange} />
      </div>
    </div>
  );
}
