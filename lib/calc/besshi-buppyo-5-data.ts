/**
 * 별지 제9호서식 부표 5 「영리법인 상속세 면제 및 납부 명세서」 변환 함수.
 *
 * 화면(BesshiBuppyo5Section)과 PDF(InheritanceBuppyo5PdfDocument)가 이 결과만 읽는다.
 * 작성방법 1: 영리법인별로 1장. 금액은 엔진 `perCorporateBreakdown` 값을 그대로 옮긴다(유증분만 — 사전증여 §28 공제는 장이 없다).
 * 설계: docs/02-design/features/inheritance-buppyo-1-5.ui.design.md §1.3 · §2.6
 */
import {
  SHAREHOLDER_RELATION_LABEL,
  corporateShareholderEra,
  shareholderFormulaGapWarning,
} from "@/lib/tax-engine/inheritance-corporate-shareholder-era";
import type {
  Heir,
  InheritanceTaxResult,
  ShareholderInfo,
} from "@/lib/tax-engine/types/inheritance-gift.types";

/** 나. 한 줄 (⑦~⑪) */
export interface Buppyo5Row {
  shareholderId: string;
  relation: string;
  name: string;
  residentNumber: string;
  ratioText: string;
  payment: number;
}

/** 영리법인 1곳 = 1장. 문자열 칸은 원천이 없으면 빈칸 */
export interface Buppyo5Sheet {
  corporateId: string;
  /** ①~③ */
  name: string;
  bizNo: string;
  address: string;
  /** ④~⑥ */
  value: number;
  exempted: number;
  tenPercent: number;
  rows: Buppyo5Row[];
  /** 계 — ⑩·⑪ */
  ratioTotalText: string;
  paymentTotal: number;
}

export interface Buppyo5Data {
  sheets: Buppyo5Sheet[];
  /** 신고서 항목 주석 */
  notes: string[];
}

type Result = Pick<InheritanceTaxResult, "corporateExemption" | "heirAllocationResult" | "appliedLawDate">;

/** 지분율(0~1) → 입력한 자릿수 그대로의 % 표기 (소수 6자리까지, 끝 0 제거 — ⑩ 입력 칸과 같은 반올림) */
const percentText = (ratio: number): string => `${Number((ratio * 100).toFixed(6))}%`;

/** 화면 표시 조건 = 인쇄 선택 조건 = PDF 조건. 유증받은 영리법인이 없으면 null */
export function buildBuppyo5Data(result: Result, heirs: readonly Heir[]): Buppyo5Data | null {
  const details = result.corporateExemption?.perCorporateBreakdown ?? [];
  if (details.length === 0) return null;

  const deathDate = result.appliedLawDate;
  const era = corporateShareholderEra(deathDate);
  const heirById = new Map(heirs.map((h) => [h.id, h]));
  const notes: string[] = [];
  const relationPayments: { relation: ShareholderInfo["relation"]; paymentAmount: number }[] = [];
  let hasSpouseKind = false;

  const sheets = details.map((detail): Buppyo5Sheet => {
    const corporate = heirById.get(detail.corporateId);
    const label = corporate?.name?.trim() || "영리법인";

    const rows = detail.shareholderPayments.map((payment): Buppyo5Row => {
      const sh = corporate?.shareholders?.find((s) => s.id === payment.shareholderId);
      // 상속인 목록과 연결된 주주는 그 상속인의 현재 이름·번호만 쓴다(연결 시점의 옛 값을 싣지 않는다)
      const linked = sh?.heirRef ? heirById.get(sh.heirRef) : undefined;
      const source = sh?.heirRef ? linked : sh;
      if (sh) {
        relationPayments.push({ relation: sh.relation, paymentAmount: payment.paymentAmount });
        if (sh.relation === "heir_spouse" || sh.relation === "spouse_of_lineal_descendant") hasSpouseKind = true;
      }
      return {
        shareholderId: payment.shareholderId,
        relation: sh ? SHAREHOLDER_RELATION_LABEL[sh.relation] : "",
        name: source?.name?.trim() ?? "",
        residentNumber: source?.residentNumber ?? "",
        ratioText: percentText(payment.shareRatio),
        payment: payment.paymentAmount,
      };
    });

    if (rows.length === 0) {
      notes.push(
        era.payers.length === 0
          ? `${label}: 2013.12.31. 이전에 개시된 상속은 주주인 상속인 등의 납부의무가 없어 나. 표를 비웠습니다.`
          : `${label}: 납부의무자인 주주를 입력하지 않아 나. 표를 비웠습니다.`,
      );
    }
    if ((result.heirAllocationResult?.perHeir[detail.corporateId]?.debtShare ?? 0) > 0) {
      notes.push(
        `${label}: 채무·공과금·장례비를 분담한 유증입니다. ④는 분담액을 빼지 않은 총액으로 적었습니다 — 총액과 순액 중 무엇을 적는지는 확인 필요입니다.`,
      );
    }

    return {
      corporateId: detail.corporateId,
      name: corporate?.name?.trim() ?? "",
      bizNo: corporate?.businessRegistrationNumber ?? "",
      address: corporate?.businessAddress ?? "",
      value: detail.inheritedAmount,
      exempted: detail.exemptionAmount,
      tenPercent: detail.tenPercentBaseline,
      rows,
      ratioTotalText:
        rows.length > 0 ? percentText(detail.shareholderPayments.reduce((s, p) => s + p.shareRatio, 0)) : "",
      paymentTotal: rows.reduce((s, r) => s + r.payment, 0),
    };
  });

  const formulaGap = deathDate ? shareholderFormulaGapWarning(deathDate, relationPayments) : null;
  if (formulaGap) notes.push(formulaGap);
  if (hasSpouseKind) {
    notes.push(
      `⑦의 「상속인의 배우자」·「직계비속의 배우자」는 ${era.law}(2025.12.23. 개정)의 납부의무자입니다. 2020.3.13. 개정 서식의 작성방법 4는 「상속인 또는 상속인의 직계비속」으로만 구분합니다.`,
    );
  }

  return { sheets, notes };
}
