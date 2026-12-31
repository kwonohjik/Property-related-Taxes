/**
 * 상속세 연부연납 일정 — 결과 화면 일정표(`InstallmentScheduleCard`)와 별지9호 ㊷이 같은 조립을 쓰는 단일 소스.
 *
 * - 대상 = 결정세액 − §74 징수유예 − 물납 신청액(`inheritancePayableBaseTax`).
 * - 별지9호 ㊷ = 그 대상에서 신고기한에 내는 회분을 뺀 허가 총세액(`deferredTotal` — 사용자 결정 2026-12-26).
 *   ㊺ = ㊶ − ㊷ − ㊸ − ㊹이므로 ㊷에 신고기한 납부분을 넣으면 ㊺에서 그 금액이 빠진다.
 */
import {
  calcInstallmentSchedule,
  isInstallmentEligible,
  CURRENT_SURCHARGE_RATE,
  type InstallmentScheduleInput,
  type InstallmentScheduleResult,
  type SurchargeElections,
} from "@/lib/tax-engine/credits/installment-payment";
import { inheritanceFilingMonths } from "@/lib/tax-engine/inheritance-gift-filing-era";
import { isRealIsoDate, localTodayAsUtc, parseISO } from "@/lib/tax-engine/utc-date";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { filingDeadlineFrom } from "./inheritance-gift-filing-deadline";
import { inheritancePayableBaseTax } from "./inheritance-split-payment";
import {
  resolveInheritanceInstallmentFb,
  type InstallmentFbSelection,
} from "./inheritance-installment-family-business";

export interface InheritanceInstallmentBaseSlice {
  /** 상속개시일(ISO) */
  deathDate?: string;
  /** §67④ 비거주자 9개월 — 외국 주소 상속인은 result.foreignAddressHeir */
  decedentType?: "resident" | "non_resident";
  /** 가업상속재산분 선택 — 「가업상속재산 포함」을 끄면 undefined */
  familyBusiness?: InstallmentFbSelection;
  /** 물납 신청액(별지9호 ㊸) */
  paymentInKindAmount?: number;
}

/** 폼의 신청 내용 (문자열 그대로) */
export interface InstallmentRequestSlice {
  years: string;
  futureRate: string;
  permitDate?: string;
  surchargeElections?: SurchargeElections;
}

export function installmentPermitDateOf(iso: string | undefined): Date | undefined {
  return iso && isRealIsoDate(iso) ? parseISO(iso) : undefined;
}

export function parseInstallmentRequest(years: string, futureRate: string) {
  const requestedYears = parseInt(years, 10) || 5;
  // 0도 입력값이다(0%로 계산) — 빈칸·숫자 아님만 현행 가산율로 대신한다
  const parsedRate = parseFloat(futureRate);
  const futureRatePercent =
    Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : CURRENT_SURCHARGE_RATE * 100;
  return { requestedYears, futureRatePercent };
}

/** 일정표 입력 — 가업분 해석까지 */
export function inheritanceInstallmentBase(result: InheritanceTaxResult, slice: InheritanceInstallmentBaseSlice) {
  // 상속개시일 — §71② 기간 상한 시기 구분(2022.1.1.). 미입력이면 오늘(신고기한 산정과 같은 기준)
  const eventDate = slice.deathDate ? parseISO(slice.deathDate) : localTodayAsUtc();
  // 신고기한 = 상속개시일이 속하는 달의 말일부터 6개월 / 9개월(비거주자·외국 주소 상속인, §67④) — 2009.1.1. 전 개시는 상속개시일부터
  const filingMonths = inheritanceFilingMonths({
    decedentType: slice.decedentType,
    foreignAddressHeir: result.foreignAddressHeir,
  });
  const fb = resolveInheritanceInstallmentFb(slice.familyBusiness, result, eventDate);
  // 연부연납 대상 = 결정세액 − §74 징수유예(상증법 §70①1호 — 분납·물납과 같은 헬퍼). §71① 「납부세액」 정의는 확인 필요(고지)
  const payable = inheritancePayableBaseTax(result);
  const paymentInKind = slice.paymentInKindAmount ?? 0;
  const input: Omit<
    InstallmentScheduleInput,
    "requestedYears" | "futureSurchargeRate" | "surchargeElections" | "permitDate" | "today"
  > = {
    finalTax: inheritancePayableBaseTax(result, { paymentInKindRequested: paymentInKind }),
    payableTax: payable,
    eventDate,
    filingDeadline: filingDeadlineFrom(eventDate, filingMonths),
    familyBusiness: fb.kind === "applied" ? fb.input : undefined,
  };
  return { eventDate, payable, paymentInKind, fb, input };
}

export function runInstallmentSchedule(
  input: ReturnType<typeof inheritanceInstallmentBase>["input"],
  request: InstallmentRequestSlice,
): InstallmentScheduleResult {
  const { requestedYears, futureRatePercent } = parseInstallmentRequest(request.years, request.futureRate);
  return calcInstallmentSchedule({
    ...input,
    permitDate: installmentPermitDateOf(request.permitDate),
    requestedYears,
    futureSurchargeRate: futureRatePercent / 100,
    surchargeElections: request.surchargeElections,
    today: new Date(),
  });
}

/**
 * 별지9호 ㊷ 연부연납 신청세액 — 일정표를 만들 수 있을 때만. 신청하지 않았거나 대상이 아니면(2천만원 이하·
 * 가업분 차단·일정표 불가 사유) undefined(㊷ 빈칸).
 */
export function inheritanceInstallmentFilingAmount(
  result: InheritanceTaxResult,
  slice: InheritanceInstallmentBaseSlice & InstallmentRequestSlice & { enabled: boolean },
): number | undefined {
  if (!slice.enabled) return undefined;
  const base = inheritanceInstallmentBase(result, slice);
  if (!isInstallmentEligible(base.payable) || base.fb.kind === "blocked") return undefined;
  const schedule = runInstallmentSchedule(base.input, slice);
  return schedule.unsupportedReason ? undefined : schedule.deferredTotal;
}
