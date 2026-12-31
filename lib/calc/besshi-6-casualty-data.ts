/**
 * besshi-6-casualty-data — 별지 제6호서식 재해손실 공제신고서 (화면·PDF 공유 어댑터)
 *
 * 서식 원문: 상증칙 별지 제6호서식 <개정 2016.3.21.>. 상속(법 §23)·증여(법 §54) 공용 서식이다.
 * 금액은 다시 계산하지 않는다 — 엔진의 재산별 명세와 공제액을 옮긴다. 원천이 없는 칸은 빈칸(인쇄 후 손기재).
 */

import { ASSET_CATEGORY_LABELS } from "@/components/calc/results/InheritanceTaxResultView.types";
import { estateAddressText } from "@/lib/calc/besshi-buppyo-1-data";
import { buildFilingForm9Data } from "@/lib/calc/filing-form-9-data";
import { CASUALTY_LOSS_COMPENSATED_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import { CASUALTY_LOSS_PARTIAL_DAMAGE_NOTICE } from "@/lib/tax-engine/deductions/casualty-loss-notices";
import { GIFT_DISASTER_LOSS_COMPENSATED_NOTICE } from "@/lib/tax-engine/deductions/gift-disaster-loss-deduction";
import type { CasualtyLossInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { InheritanceTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

export interface Besshi6CasualtyData {
  taxKind: "inheritance" | "gift";
  /** 피상속인(증여자) */
  transferorName: string;
  transferorResidentNumber: string;
  /** 신고인(상속인, 수증자) */
  filerName: string;
  filerResidentNumber: string;
  /** 서식에서 √ 표시할 재난 — 증여는 재산마다 입력해 둘 이상일 수 있다 */
  disasterTypes: NonNullable<CasualtyLossInput["disasterType"]>[];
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
    disasterTypes: detail.disasterType ? [detail.disasterType] : [],
    disasterDate: detail.disasterDate ?? "",
    rows,
    total: d.casualtyLossDeduction,
    notes,
  };
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

/** 증여 결과에서 과세표준에 뺀 재해손실공제가 있는가 (일반분 ㉛ + 특례분 ㉓) — 서식 유무의 단일 술어 */
export function hasGiftBesshi6(result: GiftTaxResult): boolean {
  return (result.disasterLossDeduction ?? 0) + (result.specialStreamDisasterLoss ?? 0) > 0;
}

/**
 * 증여세(§54) — 증여 1건의 서식. 뺀 공제액이 없으면 null.
 * ①은 재산 평가액 한도 안의 손실가액, ④는 ③ 열의 합계(과세표준 잔액 한도 적용 전 — 상속의 §24 한도와 같은 처리).
 * 증여 입력에는 증여자·수증자 성명 칸이 없어 비운다. 수증자 주민등록번호 입력(`doneeResidentNumber`)은
 * 「생년월일만 사용」한다고 안내하고 받는 값이라 서식에 옮기지 않는다.
 */
export function buildGiftBesshi6Data(p: {
  result: GiftTaxResult;
  estateItems?: EstateItem[];
}): Besshi6CasualtyData | null {
  if (!hasGiftBesshi6(p.result)) return null;
  const ordinary = p.result.disasterLossDeduction ?? 0;
  const special = p.result.specialStreamDisasterLoss ?? 0;
  // 기한 밖·재난 발생일 없음·손실 인정액 0인 재산은 신고할 것이 없다
  const details = (p.result.disasterLossDetail ?? []).filter((d) => d.isWithinFilingDeadline && d.cappedLossValue > 0);

  const rows = details.map((d) => {
    const item = p.estateItems?.find((e) => e.id === d.id);
    return {
      kind: item ? ASSET_CATEGORY_LABELS[item.category] : "",
      location: (item && estateAddressText(item)) ?? "",
      loss: d.cappedLossValue,
      compensated: d.compensatedValue,
      net: d.netDeduction,
    };
  });
  const total = rows.reduce((s, r) => s + r.net, 0);
  const disasterTypes = [...new Set(details.flatMap((d) => (d.disasterType ? [d.disasterType] : [])))];
  const dates = [...new Set(details.flatMap((d) => (d.disasterDate ? [d.disasterDate] : [])))].sort();

  const notes = [GIFT_BESSHI6_PARTIAL_DAMAGE_NOTE];
  if (details.some((d) => d.compensatedValue > 0)) notes.push(GIFT_DISASTER_LOSS_COMPENSATED_NOTICE);
  if (details.some((d) => d.cappedLossValue < d.lossValue)) {
    notes.push("①은 재산 평가액에서 인수 채무를 뺀 금액까지만 적었습니다. 입력한 손실가액이 더 큰 재산이 있습니다.");
  }
  // 잔액 한도는 신고서(일반분·특례분)마다 따로다 — 두 몫을 합쳐 「남은 금액」이라 적지 않는다
  const streams = [
    { inSpecial: false, applied: ordinary, name: "일반분(별지 제10호서식 ㉛)" },
    { inSpecial: true, applied: special, name: "특례분(별지 제10호의2서식 ㉓)" },
  ].flatMap((st) => {
    const own = details.filter((d) => (d.stream === "special") === st.inSpecial);
    return own.length > 0 ? [{ ...st, sum: own.reduce((s, d) => s + d.netDeduction, 0) }] : [];
  });
  if (streams.length > 1 || streams.some((st) => st.applied < st.sum)) {
    notes.push(
      `과세표준에서 실제로 뺀 금액: ${streams.map((st) => `${st.name} ${won(st.applied)}`).join(", ")}. 신고서마다 남은 금액까지만 빼며, ④는 그 한도를 적용하기 전 금액입니다.`,
    );
  }
  if (streams.length > 1) {
    notes.push("이 서식에는 일반분과 특례분의 재산을 함께 적었습니다. 신고서별로 나눠 낼지는 확인하세요.");
  }
  if (disasterTypes.includes("other")) {
    notes.push("「기타」로 입력한 재난은 「자연재해 등」 칸에 표시했습니다(서식에 「기타」 칸 없음).");
  }
  if (disasterTypes.length > 1 || dates.length > 1) {
    notes.push("재난 종류·발생일이 둘 이상이라 해당하는 칸에 모두 표시하고 발생일을 모두 적었습니다. 재난별로 신고서를 나눌지는 확인하세요.");
  }
  if (details.some((d) => !d.disasterType)) {
    notes.push("재난 종류를 고르지 않은 재산이 있습니다. 「재난의 종류」 칸을 확인해 표시하세요.");
  }
  notes.push("소재지는 주소를 입력한 부동산만 적었습니다. 증여자·수증자 성명과 주민등록번호, 주소·전화번호·작성일·서명·세무서명은 인쇄 후 적으세요.");

  return {
    taxKind: "gift",
    transferorName: "",
    transferorResidentNumber: "",
    filerName: "",
    filerResidentNumber: "",
    disasterTypes,
    disasterDate: dates.join(", "),
    rows,
    total,
    notes,
  };
}

/** 일부 훼손 — 손실가액은 손실된 부분의 가액이다(상증령 §47 → §20②) */
export const GIFT_BESSHI6_PARTIAL_DAMAGE_NOTE =
  "재해손실재산가액은 재난으로 손실된 증여재산의 가액입니다(상증령 §47 → §20②). 일부만 훼손된 재산은 그 재산의 평가액 전부가 아니라 손실된 부분의 가액을 넣었는지 확인하세요. 일부 훼손의 손실가액을 재는 방법을 정한 규정·해석례는 확인하지 못했습니다(확인 필요).";

export interface GiftBesshi6Sheet {
  key: string;
  /** 동시증여일 때만 — 어느 건의 서식인지 */
  caseLabel?: string;
  data: Besshi6CasualtyData;
}

/** 동시증여는 증여 건마다 신고서가 따로라 건별로 한 장씩 (화면·PDF 공유) */
export function buildGiftBesshi6Sheets(p: {
  result: GiftTaxResult;
  estateItems?: EstateItem[];
  simultaneousResults?: GiftTaxResult[];
  /** 추가 건별 재산 — `simultaneousResults`와 같은 순서 */
  simultaneousItems?: EstateItem[][];
  simultaneousLabels?: string[];
}): GiftBesshi6Sheet[] {
  const extra = p.simultaneousResults ?? [];
  const cases = [
    { result: p.result, items: p.estateItems, caseLabel: extra.length > 0 ? "동시증여 건 0" : undefined },
    ...extra.map((result, i) => ({
      result,
      items: p.simultaneousItems?.[i],
      caseLabel: `동시증여 건 ${i + 1}${p.simultaneousLabels?.[i] ? ` — ${p.simultaneousLabels[i]}` : ""}`,
    })),
  ];
  return cases.flatMap((c, i) => {
    const data = buildGiftBesshi6Data({ result: c.result, estateItems: c.items });
    return data ? [{ key: `case-${i}`, caseLabel: c.caseLabel, data }] : [];
  });
}
