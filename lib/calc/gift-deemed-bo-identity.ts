/**
 * 별지 제10호의4서식 인적사항(`BusinessOpportunityIdentity`) — 폼 상태 ↔ 증여세 마법사 이관 항목 ↔ API 경계 헬퍼.
 * 계산에 쓰지 않는 표시 전용 값이라 엔진·Zod에는 두지 않는다(⑨~⑭ 해당 없음 — 의도). 다만 **API로 가는 몸체에는 실리지 않게**
 * `withoutBoIdentity`가 이관 항목에서 뗀다(주민등록번호·주소를 서버로 보내지 않는다).
 */

import type { DeemedFormState } from "@/components/calc/deemed-gift/shared";
import type { BoCorpKind, BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boIdText, boIdentityOf, isBoIdentityEmpty } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";

/** 이관 항목에 실을 인적사항 — 모든 칸이 비었으면 싣지 않는다(옛 항목과 같은 모양) */
export function boIdentityCarry(
  form: { boIdentity?: Partial<BusinessOpportunityIdentity> },
): { businessOpportunityIdentity: BusinessOpportunityIdentity } | Record<string, never> {
  return isBoIdentityEmpty(form.boIdentity) ? {} : { businessOpportunityIdentity: boIdentityOf(form.boIdentity) };
}

/** API 몸체로 가는 항목에서 인적사항을 뗀다 — 다른 항목은 같은 참조를 돌려준다 */
export function withoutBoIdentity<T extends { businessOpportunityIdentity?: unknown }>(item: T): T {
  if (item.businessOpportunityIdentity === undefined) return item;
  const { businessOpportunityIdentity: _identity, ...rest } = item;
  return rest as T;
}

/** 주민등록번호(사업자등록번호)를 받을 명부 행 — 직접 주주 전원 + 수혜법인 직접 주주가 아닌 상위 전용 법인 */
export interface BoIdNoRow {
  id: string;
  label: string;
  corporate: boolean;
}

export function boIdNoRows(form: Pick<DeemedFormState, "boRosterHolders" | "boRosterCorps">): BoIdNoRow[] {
  const holders = form.boRosterHolders.map((h) => ({ id: h.id, label: h.name.trim() || "(이름 없음)", corporate: h.isCorporate }));
  const upper = form.boRosterCorps
    .filter((c) => c.upperOnly)
    .map((c) => ({ id: c.id, label: (c.name ?? "").trim() || "(이름 없음)", corporate: true }));
  return [...holders, ...upper];
}

/** 본표 ②③ 수증자 — 주주 명부로 계산했으면(echo.roster 있음) 명부의 수증자 행에서, 아니면 입력한 값 */
export function resolveBoDonee(
  identity: Partial<BusinessOpportunityIdentity> | undefined,
  roster: { holders: { id: string; name: string }[]; doneeId: string } | undefined,
): { name: string; residentNumber: string } {
  const id = boIdentityOf(identity);
  if (!roster) return { name: id.doneeName.trim(), residentNumber: id.doneeResidentNumber.trim() };
  return {
    name: roster.holders.find((h) => h.id === roster.doneeId)?.name.trim() ?? "",
    residentNumber: (id.rosterIdNos[roster.doneeId] ?? "").trim(),
  };
}

/** 주주 명부 행의 주민등록번호(사업자등록번호) — 없으면 "" */
export function boIdNo(identity: Partial<BusinessOpportunityIdentity> | undefined, rowId: string | undefined): string {
  return rowId === undefined ? "" : (identity?.rosterIdNos?.[rowId] ?? "").trim();
}

/** ⑪ 법인구분 칸 — 서식 원문 「1.상호[ ], 2.일반[ ], 3.중견[ ], 4.중소[ ]」에 고른 것만 ○ */
export function boCorpKindText(kind: BoCorpKind | undefined): string {
  return [
    { v: "mutual", n: 1, l: "상호" },
    { v: "general", n: 2, l: "일반" },
    { v: "midsize", n: 3, l: "중견" },
    { v: "sme", n: 4, l: "중소" },
  ]
    .map((o) => `${o.n}.${o.l}[${kind === o.v ? "○" : " "}]`)
    .join(", ");
}

export interface BoIdCell {
  /** 칸 번호 ②~⑯ (전화번호처럼 번호가 없는 칸은 "") */
  no: string;
  label: string;
  value: string;
  /** testid 꼬리 — 번호 없는 칸은 이름 */
  key: string;
}
export interface BoIdGroup {
  role: string;
  cells: BoIdCell[];
}

/** 본표 ②~⑯ 인적사항 4군 — 화면(`BoBesshiMainForm`)과 PDF가 같은 값을 그린다 */
export function boMainIdentityGroups(
  identity: Partial<BusinessOpportunityIdentity> | undefined,
  roster: Parameters<typeof resolveBoDonee>[1],
): BoIdGroup[] {
  const id = boIdentityOf(identity);
  const donee = resolveBoDonee(identity, roster);
  const c = (no: string, label: string, value: string, key = no): BoIdCell => ({ no, label, value: boIdText(value), key });
  return [
    {
      role: "수증자",
      cells: [c("②", "성명", donee.name), c("③", "주민등록번호", donee.residentNumber), c("④", "전자우편주소", id.doneeEmail), c("⑤", "주소", id.doneeAddress), c("", "전화번호", id.doneePhone, "donee-phone")],
    },
    {
      role: "증여자",
      cells: [c("⑥", "법인명", id.providerName), c("⑦", "사업자등록번호", id.providerBizNo), c("⑧", "소재지", id.providerAddress), c("", "전화번호", id.providerPhone, "provider-phone")],
    },
    {
      role: "수혜법인",
      cells: [c("⑨", "법인명", id.beneficiaryName), c("⑩", "사업자등록번호", id.beneficiaryBizNo), c("⑪", "법인구분", boCorpKindText(id.beneficiaryKind))],
    },
    {
      role: "세무대리인",
      cells: [c("⑫", "성명(상호)", id.agentName), c("⑬", "사업자등록번호", id.agentBizNo), c("⑭", "관리번호", id.agentMgmtNo), c("⑮", "생년월일", id.agentBirthDate), c("⑯", "전화번호", id.agentPhone)],
    },
  ];
}
