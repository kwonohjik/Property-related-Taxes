/**
 * §45의3 별지 제10호의3서식 표시 전용 입력(`rcIdentity`) — **순수 변환 함수**.
 *
 * 키 규칙(`lib/tax-engine/gift-deemed/related-corp-identity.ts` 머리): `parties` = 주주 행 `id` 또는 상위 전용 법인의 `corpShareholderId`(= 그 행 `id`),
 * `partners` = 매출처 행 `id`. 입력 순서(인덱스)가 아니라 행 id라서 행을 지우거나 옮겨도 다른 사람의 번호가 섞이지 않는다.
 *
 * 고아 키 정리: 행을 지우면 그 행의 `parties`·`partners` 키가 남아 «지운 사람의 주민등록번호»가 폼 상태·이력·증여세 이관 항목에 계속 실린다.
 * 그래서 행을 바꾸는 patch를 폼에 병합하는 곳(`applyDeemedPatch`)에서 같은 갱신으로 정리한다 — `useEffect`로 사후 동기화하지 않는다
 * (cross-field 동기화는 onChange 경로에서만 — 무한 루프 정책, 기존 `onShareholdersChange`·`pruneRefs`와 같은 방식).
 */
import type { DeemedFormState } from "./shared";
import { rcIdentityOf } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RelatedCorpIdentity, RcPartnerIdentity, RcPartyIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";

type RowsForm = Pick<DeemedFormState, "rcShareholders" | "rcIntermediaryCorps" | "rcSalesPartners">;

/** 지금 폼에 있는 행이 쓰는 키 — 주주 id ∪ 간접출자법인 노드 키(`corpShareholderId`) / 매출처 id */
export function rcIdentityKeys(form: RowsForm): { parties: Set<string>; partners: Set<string> } {
  const parties = new Set(form.rcShareholders.map((s) => s.id));
  for (const r of form.rcIntermediaryCorps) if (r.corpShareholderId !== "") parties.add(r.corpShareholderId);
  return { parties, partners: new Set(form.rcSalesPartners.map((s) => s.id)) };
}

function pickKeys<T>(src: Record<string, T>, keep: Set<string>): Record<string, T> {
  return Object.fromEntries(Object.entries(src).filter(([k]) => keep.has(k)));
}

/**
 * 폼에 없는 행의 키를 걷어낸 `rcIdentity`. 바뀐 것이 없으면 **같은 참조**를 돌려준다(불필요한 리렌더 방지).
 * 옛 저장 폼(`rcIdentity` 없음)·부분 값은 `rcIdentityOf`로 보정한 뒤 처리한다(보정이 필요하면 새 객체).
 */
export function pruneRcIdentity(identity: Partial<RelatedCorpIdentity> | undefined | null, form: RowsForm): RelatedCorpIdentity {
  const id = rcIdentityOf(identity);
  const keys = rcIdentityKeys(form);
  const parties = Object.keys(id.parties).filter((k) => !keys.parties.has(k));
  const partners = Object.keys(id.partners).filter((k) => !keys.partners.has(k));
  if (parties.length === 0 && partners.length === 0) return (identity as RelatedCorpIdentity | undefined) ?? id;
  return { ...id, parties: pickKeys(id.parties, keys.parties), partners: pickKeys(id.partners, keys.partners) };
}

/**
 * 폼 patch 병합 — 계산기의 `set`이 쓴다. 주주·간접출자법인·매출처 행이 바뀐 patch이면 같은 갱신에서 `rcIdentity`의 고아 키도 정리한다.
 * 행과 무관한 patch는 `rcIdentity`를 건드리지 않는다(같은 참조).
 */
export function applyDeemedPatch(prev: DeemedFormState, patch: Partial<DeemedFormState>): DeemedFormState {
  const next = { ...prev, ...patch };
  if (!("rcShareholders" in patch || "rcIntermediaryCorps" in patch || "rcSalesPartners" in patch)) return next;
  const pruned = pruneRcIdentity(next.rcIdentity, next);
  return pruned === next.rcIdentity ? next : { ...next, rcIdentity: pruned };
}

const EMPTY_PARTY: RcPartyIdentity = { idNo: "", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" };
const EMPTY_PARTNER: RcPartnerIdentity = { bizNo: "", address: "", phone: "", specialRelation: "" };

/** 주주·법인 한 곳의 입력만 바꾼 새 `rcIdentity`(다른 키·칸은 그대로) */
export function patchRcParty(id: RelatedCorpIdentity, key: string, p: Partial<RcPartyIdentity>): RelatedCorpIdentity {
  return { ...id, parties: { ...id.parties, [key]: { ...EMPTY_PARTY, ...id.parties[key], ...p } } };
}

/** 매출처 한 곳의 입력만 바꾼 새 `rcIdentity` */
export function patchRcPartner(id: RelatedCorpIdentity, key: string, p: Partial<RcPartnerIdentity>): RelatedCorpIdentity {
  return { ...id, partners: { ...id.partners, [key]: { ...EMPTY_PARTNER, ...id.partners[key], ...p } } };
}
