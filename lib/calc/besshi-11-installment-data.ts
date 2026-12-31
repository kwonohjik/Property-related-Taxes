/**
 * besshi-11-installment-data — 별지 제11호서식 연부연납 허가신청서 + 부표 연부연납세액 계산명세 (화면·PDF 공유 어댑터)
 *
 * 서식 원문: 상증칙 별지 제11호서식 <개정 2024. 3. 22.> · 부표 <개정 2025. 3. 21.>
 * 금액은 연부연납 일정표(`InstallmentScheduleCard`)와 같은 조립·같은 엔진 결과를 옮긴다.
 * 신청할 수 없는 경우(2천만원 이하·가업분 차단·일정표 불가 사유)에는 서식이 없다.
 */

import {
  inheritanceInstallmentBase,
  runInstallmentSchedule,
  type InheritanceInstallmentBaseSlice,
  type InstallmentRequestSlice,
} from "./inheritance-installment-schedule";
import { buildFilingForm9Data } from "./filing-form-9-data";
import { buildBesshi1Buppyo1Data, type Besshi1Buppyo1Data } from "./besshi-1-buppyo-1-data";
import { extendedFilingDeadline } from "./filing-deadline";
import { sortHeirs } from "./heir-allocation-summary";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { isInstallmentEligible } from "@/lib/tax-engine/credits/installment-payment";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";
import { format } from "@/lib/tax-engine/utc-date";
import type { EstateItem, Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";

export interface Besshi11Round {
  no: number;
  dueDate: string;
  /** 원금 + 연부연납 가산금 (작성방법 5) */
  total: number;
}

export interface Besshi11Data {
  applicantName: string;
  applicantResidentNumber: string;
  decedentName: string;
  decedentResidentNumber: string;
  /** ⑤ 재산별 구분 */
  hasFamilyBusinessPortion: boolean;
  hasGeneralPortion: boolean;
  filingDeadline: string; // ⑧
  totalPayable: number; // ⑨
  firstPayment: number; // ⑩
  deferred: number; // ⑪
  rounds: Besshi11Round[];
  /** 신청인 서명 줄에 적는 상속인 */
  signers: string[];
  /** 부표 — 가업상속재산분을 나눈 경우만 */
  attachment: {
    details: Besshi1Buppyo1Data | null;
    payableTax: number; // ⑧
    grossEstate: number; // ⑨
    deduction: number; // ⑩
    installmentTax: number; // ⑪
  } | null;
  notes: string[];
}

export interface BuildBesshi11Params extends InheritanceInstallmentBaseSlice, InstallmentRequestSlice {
  enabled: boolean;
  result: InheritanceTaxResult;
  heirs: Heir[];
  decedentName?: string;
  decedentResidentNumber?: string;
  estateItems?: EstateItem[];
  familyBusinessInput?: FamilyBusinessInheritanceInput;
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export function buildBesshi11Data(p: BuildBesshi11Params): Besshi11Data | null {
  if (!p.enabled) return null;
  const base = inheritanceInstallmentBase(p.result, p);
  if (!isInstallmentEligible(base.payable) || base.fb.kind === "blocked") return null;
  const schedule = runInstallmentSchedule(base.input, p);
  if (schedule.unsupportedReason || schedule.deferredTotal <= 0) return null;

  const filingIso = format(base.input.filingDeadline, "yyyy-MM-dd");
  const first = schedule.rows.find((r) => r.installmentNo === 0)?.total ?? 0;
  const rounds = schedule.rows
    .filter((r) => r.installmentNo > 0)
    .map((r) => ({ no: r.installmentNo, dueDate: format(r.dueDate, "yyyy-MM-dd"), total: r.total }));

  const declarant = buildFilingForm9Data(p.result, p.heirs, p.deathDate, p.decedentName, p.decedentResidentNumber).declarant;
  // 작성방법 6 「상속인 전부가 연부연납을 신청」 — 상속인이 아닌 수유자는 서명 줄에 넣지 않는다
  const heirIds = statutoryHeirIds(p.heirs);
  const signers = sortHeirs(p.heirs)
    .filter((h) => heirIds.has(h.id) && p.result.heirAllocationResult?.perHeir[h.id]?.isTaxPayer !== false)
    .map((h) => h.name?.trim() ?? "")
    .filter(Boolean);

  const notes: string[] = [];
  if (base.input.finalTax !== base.payable) {
    notes.push(`⑨는 납부세액 ${won(base.payable)}에서 물납 신청액을 뺀 금액입니다.`);
  }
  if (!p.permitDate) notes.push("납부예정일은 신고기한을 연부연납 허가일로 보고 적었습니다. 실제 허가일에 따라 달라집니다.");
  notes.push("납부예정 세액의 가산금은 앞으로의 이자율을 가정한 값입니다. 이자율이 바뀌면 달라집니다(작성방법 5).");

  let attachment: Besshi11Data["attachment"] = null;
  const fb = base.fb.kind === "applied" ? base.fb.input : undefined;
  if (fb) {
    const details = buildBesshi1Buppyo1Data(p.result, p.estateItems, p.familyBusinessInput, p.deathDate);
    const denom = fb.grossEstateValue - fb.familyBusinessDeduction;
    const numer = fb.familyBusinessValue - fb.familyBusinessDeduction;
    const installmentTax = denom > 0 && numer > 0 ? Math.min(safeMultiplyThenDivide(base.payable, numer, denom), base.payable) : 0;
    attachment = {
      details,
      payableTax: base.payable,
      grossEstate: fb.grossEstateValue,
      deduction: fb.familyBusinessDeduction,
      installmentTax,
    };
    const formValue = details?.corporate?.target ?? details?.individual?.total;
    if (formValue !== undefined && formValue !== null && formValue !== fb.familyBusinessValue) {
      notes.push(
        `부표 ⑪은 연부연납 계산에 쓴 기업상속재산가액 ${won(fb.familyBusinessValue)}으로 계산했습니다. 가·나 표의 금액(${won(formValue)})과 다릅니다.`,
      );
    }
  }

  return {
    applicantName: declarant?.name ?? "",
    applicantResidentNumber: declarant?.residentNumber ?? "",
    decedentName: p.decedentName?.trim() ?? "",
    decedentResidentNumber: p.decedentResidentNumber?.trim() ?? "",
    hasFamilyBusinessPortion: !!attachment && attachment.installmentTax > 0,
    hasGeneralPortion: !attachment || attachment.installmentTax < base.payable,
    filingDeadline: extendedFilingDeadline(filingIso),
    totalPayable: base.input.finalTax,
    firstPayment: first,
    deferred: schedule.deferredTotal,
    rounds,
    signers,
    attachment,
    notes,
  };
}
