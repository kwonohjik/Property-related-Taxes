/**
 * 유증 등으로 상속재산을 받은 사람 — 상증법 §2 5호 수유자 판정 (세액공제 리뷰 Q-3 · N-13·N-15, 사용자 결정 2026-12-28).
 *
 * 상증법 §2 5호의 수유자는 유증·사인증여·유언대용신탁 등으로 재산을 받은 자다. 사전증여만 받은 비영리법인·「수유자」 카드는
 * 수유자가 아니어서 §3의2① 납부의무자가 아니고, 유증을 받은 영리법인은 수유자라 상증령 §3①2호 「수유자가 아닌 자에게 증여한
 * 재산」에 들지 않는다. 1단계 카드의 관계만으로는 알 수 없어 재산 배분(협의분할)으로 판정한다.
 *
 * Pure Engine.
 */
import { isForProfitCorporate } from "./inheritance-gift-common";
import { INH } from "./legal-codes";
import { corporateExemptionArticleLabel } from "./inheritance-corporate-shareholder-era";
import type { Heir, HeirAllocation, HeirTaxBreakdown, PriorGift } from "./types/inheritance-gift.types";

type Allocated = { heirAllocations?: HeirAllocation[] };

export interface BequestSource {
  estateItems?: readonly Allocated[];
  /** 비과세·불산입 재산 — 과세되지 않아도 유증받은 재산이다 */
  exemptions?: readonly Allocated[];
  presumedItems?: readonly Allocated[];
  /**
   * 채무·공과금·장례비 — 재산은 아니지만, 이것만 맡긴 사람을 납부의무자에서 빼면 그 금액이 배부표에서 사라진다.
   * 자연인·비영리법인 판정(`assignedHeirIds`)에만 쓴다.
   */
  debtItems?: readonly Allocated[];
}

function collect(groups: readonly (readonly Allocated[] | undefined)[]): Set<string> {
  const ids = new Set<string>();
  for (const items of groups) {
    for (const it of items ?? []) for (const a of it.heirAllocations ?? []) if (a.amount > 0) ids.add(a.heirId);
  }
  return ids;
}

/** 재산이나 채무를 배분받은 사람 — `isInheritanceTaxPayer`의 세 번째 인자 */
export function assignedHeirIds(s: BequestSource): Set<string> {
  return collect([s.estateItems, s.exemptions, s.presumedItems, s.debtItems]);
}

/** 유증받은 영리법인(수유자) */
export function corporateLegateeIds(heirs: readonly Heir[], s: BequestSource): Set<string> {
  const received = collect([s.estateItems, s.exemptions, s.presumedItems]);
  return new Set(heirs.filter((h) => isForProfitCorporate(h) && received.has(h.id)).map((h) => h.id));
}

/** 유증받은 영리법인의 사전증여를 뺀 목록 — 수유자가 아닌 영리법인의 §28② 전단 공제(STEP 10) 대상 */
export function withoutCorporateLegateeGifts(gifts: readonly PriorGift[], legateeIds: ReadonlySet<string>): PriorGift[] {
  return gifts.filter((g) => !(g.beneficiaryType === "corporate" && g.doneeId !== undefined && legateeIds.has(g.doneeId)));
}

/**
 * 재산을 배분하지 않은 영리법인이 있는데 상속인 외 유증 금액을 직접 넣은 경우의 안내 — 면제세액은 배분한 재산으로만 계산한다.
 * 넣은 금액이 다른 사람에게 배분한 재산(배분에서 구한 금액) 이내면 법인 몫이 아니므로 안내하지 않는다.
 */
export function unallocatedCorporateBequestNotice(
  heirs: readonly Heir[],
  s: BequestSource,
  typed: number | undefined,
  allocated: number,
  deathDate: string | undefined,
): string | undefined {
  if (!typed || typed <= allocated) return undefined;
  const legatees = corporateLegateeIds(heirs, s);
  const names = heirs
    .filter((h) => isForProfitCorporate(h) && !legatees.has(h.id))
    .map((h) => h.name?.trim() || "이름 없는 영리법인");
  if (names.length === 0) return undefined;
  return `「상속외자 유증 금액」에 ${names.join("·")}이(가) 유증받은 재산이 들어 있으면 재산 배분(협의분할)에서 그 법인의 몫을 입력해야 영리법인 면제세액(${corporateExemptionArticleLabel(deathDate)})이 계산됩니다. 배분한 재산이 없어 그 법인의 유증분 면제세액은 계산하지 않습니다.`;
}

/** 유증 없이 사전증여만 받아 납부의무자에서 뺀 「수유자」·비영리법인 카드 안내. 없으면 undefined */
export function giftOnlyLegateeNotice(
  heirs: readonly Heir[],
  perHeir: Record<string, HeirTaxBreakdown | undefined>,
): string | undefined {
  const names = heirs
    .filter((h) => h.relation === "legatee" || (h.relation === "corporate" && !isForProfitCorporate(h)))
    .filter((h) => perHeir[h.id]?.isTaxPayer === false && (perHeir[h.id]?.priorGiftAmount ?? 0) > 0)
    .map((h) => h.name?.trim() || (h.relation === "legatee" ? "이름 없는 수유자" : "이름 없는 비영리법인"));
  if (names.length === 0) return undefined;
  return `${names.join("·")}은(는) 배분받은 상속재산이 없고 사전증여만 받아 수유자로 보지 않았습니다(${INH.LEGATEE_DEFINITION}). 상속세 납부의무자가 아니므로(${INH.TAXPAYER_SHARE}) 산출세액을 배부하지 않았고, 그 증여재산은 상속인별 배부와 세대생략 할증의 분모에서 뺐습니다. 유증·사인증여로 받은 재산이 있으면 재산 배분에서 그 사람의 몫을 입력하세요.`;
}
