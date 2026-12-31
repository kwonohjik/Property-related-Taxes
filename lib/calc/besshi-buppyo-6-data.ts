/**
 * besshi-buppyo-6-data — 별지 제9호서식 부표 6 가업(영농)상속공제 사후관리추징사유 신고 및 자진납부 계산서
 *
 * 서식 원문: 상증칙 별지 제9호서식 부표 6 <개정 2024. 3. 22.>
 * 사후관리 화면의 계산 결과를 옮긴다(다시 계산하지 않는다). 추징 사유 1건이 1장이다.
 * 인적사항(①~⑥)과 재산명세(⑨~⑱)는 사후관리 화면에 입력이 없어 비운다.
 */

import { NO_RECAPTURE_INTEREST_NOTE } from "@/lib/tax-engine/data/recapture-interest-era";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import type { FamilyBusinessPostMgmtResult } from "@/lib/tax-engine/types/inheritance-family-business-postmgmt.types";
import type { FarmingPostMgmtInput, FarmingPostMgmtResult } from "@/lib/tax-engine/types/inheritance-farming.types";

export interface Besshi6Data {
  kind: "familyBusiness" | "farming";
  /** ⑧ */
  deathDate: string;
  /** 사유 발생일 — 서식 칸은 없고 장 구분·파일명에 쓴다 */
  violationDate: string;
  /** ⑲ 사후관리 위반유형코드 (뒤쪽 작성방법 2) */
  code: string;
  /** ⑳·㉓ 공제금액 */
  deduction: number;
  /** ㉒·㉖ 금액 (과세가액 산입액) */
  addback: number;
  /** ㉔·㉕ — 영농 일부 처분만 */
  disposedValue: number | null;
  totalValue: number | null;
  /** ㉗·㉘ */
  tax: number;
  /** ㉙·㉜ */
  days: number;
  /** ㉚·㉝ 연 이자율(소수) */
  rate: number;
  /** ㉛·㉞ */
  interest: number;
  /** 이자상당액 규정이 없는 사유 — ㉙·㉚(㉜·㉝)을 비운다 */
  noInterest?: true;
  /** ㉟·㊱ */
  payable: number;
  notes: string[];
}

const FB_CODE = {
  asset_disposal: "01",
  business_cessation: "02",
  share_decrease: "03",
  employment_drop: "04, 05",
  fraud_conviction: "06",
} as const;

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const BLANK_NOTE = "신고인·피상속인 인적사항과 재산명세(⑨~⑱)는 이 화면에 입력이 없어 비웠습니다. 인쇄 후 작성합니다.";

export function buildBesshi6FromFamilyBusiness(
  result: FamilyBusinessPostMgmtResult,
  p: { deathDate: string; appliedDeduction: number; annualInterestRate: number; businesses?: Array<{ key: number; deduction: number }> },
): Besshi6Data[] {
  return result.perViolationDetail
    .filter((d) => !d.exempted && d.recapture > 0)
    .map((d) => {
      const deduction = p.businesses?.find((b) => b.key === d.event.businessKey)?.deduction ?? p.appliedDeduction;
      const addback = d.addback ?? 0;
      const notes = [BLANK_NOTE];
      if (addback !== deduction) {
        notes.push(`㉒는 과세가액에 실제로 산입한 금액입니다. 공제금액 ${won(deduction)} 가운데 처분 비율 등을 반영했습니다.`);
      }
      if (result.cgtCreditApplied > 0) {
        notes.push(`양도소득세 상당액 ${won(result.cgtCreditApplied)}(${inheritanceDeductionArticles(p.deathDate).familyCgtCredit.replace("상증법", "법")})은 서식에 칸이 없어 ㉟에서 빼지 않았습니다.`);
      }
      if (d.interestNotApplicable) notes.push(NO_RECAPTURE_INTEREST_NOTE);
      return {
        kind: "familyBusiness" as const,
        ...(d.interestNotApplicable ? { noInterest: true as const } : {}),
        deathDate: p.deathDate,
        violationDate: d.event.date,
        code: FB_CODE[d.event.type],
        deduction,
        addback,
        disposedValue: null,
        totalValue: null,
        tax: d.recapture,
        days: d.interestDays ?? 0,
        rate: p.annualInterestRate,
        interest: d.interest,
        payable: d.recapture + d.interest,
        notes,
      };
    });
}

export function buildBesshi6FromFarming(result: FarmingPostMgmtResult, input: FarmingPostMgmtInput, deduction: number): Besshi6Data[] {
  if (!result.recaptureRequired || result.recaptureAmount <= 0) return [];
  const partial = input.violation === "asset_disposed";
  return [
    {
      kind: "farming",
      deathDate: input.inheritanceStartDate,
      violationDate: input.violationDate,
      code: partial ? "07" : input.violation === "farming_ceased" ? "08" : "09",
      deduction,
      addback: result.taxableAmountAddback,
      disposedValue: partial ? (input.disposedFarmingAssetValue ?? null) : null,
      totalValue: partial ? (input.totalFarmingAssetValue ?? null) : null,
      tax: result.recaptureAmount,
      days: result.interestDays,
      rate: input.interestRate,
      interest: result.interestAmount,
      ...(result.interestNotApplicable ? { noInterest: true as const } : {}),
      payable: result.totalRecapture,
      notes: [BLANK_NOTE, ...(result.interestNotApplicable ? [NO_RECAPTURE_INTEREST_NOTE] : [])],
    },
  ];
}
