/**
 * besshi-6-casualty-data — 별지 제6호서식 재해손실 공제신고서 (화면·PDF 공유 어댑터)
 *
 * 서식 원문: 상증칙 별지 제6호서식 <개정 2016.3.21.>. 상속(법 §23)·증여(법 §54) 공용 서식이며 지금은 상속 어댑터만 있다.
 * 금액은 다시 계산하지 않는다 — 엔진의 재산별 명세와 공제액을 옮긴다. 원천이 없는 칸은 빈칸(인쇄 후 손기재).
 */

import { ASSET_CATEGORY_LABELS } from "@/components/calc/results/InheritanceTaxResultView.types";
import { estateAddressText } from "@/lib/calc/besshi-buppyo-1-data";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { CASUALTY_LOSS_COMPENSATED_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import { CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import type { CasualtyLossInput, EstateItem, Heir, InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface Besshi6CasualtyData {
  taxKind: "inheritance" | "gift";
  /** 피상속인(증여자) */
  transferorName: string;
  transferorResidentNumber: string;
  /** 신고인(상속인, 수증자) */
  filerName: string;
  filerResidentNumber: string;
  disasterType?: CasualtyLossInput["disasterType"];
  disasterDate: string;
  /** 3. 명세 — loss ① · compensated ② · net ③ */
  rows: { kind: string; location: string; loss: number; compensated: number; net: number }[];
  /** ④ 합계 */
  total: number;
  /** 신고서 항목 주석 */
  notes: string[];
}

/** 상속세 — 재해손실공제액이 0이면(미입력·기한 밖·비거주자·전액 보전) 서식이 없어 null */
export function buildInheritanceBesshi6Data(p: {
  result: InheritanceTaxResult;
  estateItems?: EstateItem[];
  heirs?: Heir[];
  decedentName?: string;
  decedentResidentNumber?: string;
  deathDate?: string;
}): Besshi6CasualtyData | null {
  const d = p.result.deductionDetail;
  const detail = d?.casualtyLossDeductionDetail;
  // detail.netDeduction 으로 판정하지 않는다 — 비거주자는 detail 금액이 남고 공제액만 0이다
  if (!detail || !((d.casualtyLossDeduction ?? 0) > 0)) return null;

  const rows = detail.items.map((i) => {
    const item = p.estateItems?.find((e) => e.id === i.estateItemId);
    return {
      kind: item ? ASSET_CATEGORY_LABELS[item.category] : "",
      location: (item && estateAddressText(item)) ?? "",
      loss: i.lossValue,
      compensated: i.compensatedValue,
      net: i.netDeduction,
    };
  });

  // 신고인 — 별지 9호와 같은 사람
  const hasHeirs = !!p.heirs?.length;
  const declarant = hasHeirs ? buildFilingForm9Data(p.result, p.heirs!, p.deathDate).declarant : null;

  const notes = [CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE];
  if (detail.compensatedValue > 0) notes.push(CASUALTY_LOSS_COMPENSATED_NOTICE);
  if (hasHeirs && !declarant) {
    notes.push("신고인 성명·주민등록번호를 비웠습니다 — 상속세 납부의무가 있으면서 재산을 받은 사람이 없습니다.");
  }
  if (detail.disasterType === "other") {
    notes.push("「기타」로 입력한 재난은 「자연재해 등」 칸에 표시했습니다(서식에 「기타」 칸 없음).");
  }
  if (d.totalDeduction < (d.rawTotalDeduction ?? 0)) {
    notes.push("상속공제 종합한도(§24)가 적용됐습니다. ④는 한도 적용 전 금액입니다.");
  }
  if (rows.length > 1) {
    notes.push("재난 종류·발생일은 한 가지만 입력받습니다. 서로 다른 재난이면 확인해 고쳐 적으세요.");
  }
  notes.push("소재지는 주소를 입력한 부동산만 적었습니다. 주소·전화번호·작성일·서명·세무서명은 인쇄 후 적으세요.");

  return {
    taxKind: "inheritance",
    transferorName: p.decedentName?.trim() ?? "",
    transferorResidentNumber: p.decedentResidentNumber?.trim() ?? "",
    filerName: declarant?.name ?? "",
    filerResidentNumber: declarant?.residentNumber ?? "",
    disasterType: detail.disasterType,
    disasterDate: detail.disasterDate ?? "",
    rows,
    total: d.casualtyLossDeduction,
    notes,
  };
}
