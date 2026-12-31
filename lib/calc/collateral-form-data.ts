/**
 * collateral-form-data — 국세징수법 시행규칙 별지 제20호서식 납세담보제공서 (화면·PDF 공유 어댑터)
 *
 * 상속세 연부연납에는 담보를 제공한다(상증법 §71① 후단). 국세·가산금은 별지 제11호서식과 같은 값이다.
 * 필요 담보가액: 담보할 국세의 120%(금전·납세보증보험증권·은행 납세보증서는 110%) 이상 — 국세징수법 §18②.
 */

import type { Besshi11Data } from "./besshi-11-installment-data";

/** 국세징수법 §18① 각 호 */
export const COLLATERAL_KINDS = ["금전", "유가증권", "납세보증보험증권", "납세보증서", "토지", "건물 등(보험 가입)"] as const;
export type CollateralKind = (typeof COLLATERAL_KINDS)[number];

/** 폼 입력 — 서식 표시 전용. 세액 계산에 쓰지 않는다 */
export interface InstallmentCollateralForm {
  kind?: CollateralKind;
  quantity?: string;
  amount?: string;
  method?: string;
  location?: string;
}

export interface CollateralFormData {
  taxpayerName: string;
  taxpayerResidentNumber: string;
  taxYear: string;
  nationalTax: number;
  surcharge: number;
  total: number;
  kind: string;
  quantity: string;
  amount: number | null;
  method: string;
  location: string;
  notes: string[];
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export function buildCollateralFormData(
  installment: Besshi11Data,
  input: InstallmentCollateralForm | undefined,
  deathDate: string | undefined,
): CollateralFormData {
  /** 납부예정 세액 합 = 연부연납 대상금액 + 가산금 */
  const total = installment.rounds.reduce((t, r) => t + r.total, 0);
  const kind = input?.kind ?? "";
  const pct = kind === "금전" || kind === "납세보증보험증권" || kind === "납세보증서" ? 110 : 120;
  const required = Math.ceil((total * pct) / 100);
  const amount = input?.amount ? Number(input.amount.replace(/,/g, "")) : null;

  const notes = [
    `필요한 담보 가액은 ${won(required)}입니다(국세·가산금 계 ${won(total)}의 ${pct}%, 국세징수법 §18②). 가산금까지 담보할 국세에 넣을지는 세무서에 확인이 필요합니다.`,
    "제공인은 담보 재산의 소유자를 적습니다. 비워 두었습니다.",
  ];
  if (amount !== null && amount < required) notes.push(`입력한 제공 금액이 위 금액보다 ${won(required - amount)} 적습니다.`);

  return {
    taxpayerName: installment.applicantName,
    taxpayerResidentNumber: installment.applicantResidentNumber,
    taxYear: deathDate ? `${deathDate.slice(0, 4)}년` : "",
    nationalTax: installment.deferred,
    surcharge: total - installment.deferred,
    total,
    kind,
    quantity: input?.quantity ?? "",
    amount,
    method: input?.method ?? "",
    location: input?.location ?? "",
    notes,
  };
}
