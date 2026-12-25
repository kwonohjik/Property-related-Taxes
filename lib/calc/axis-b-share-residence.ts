/**
 * 축 B(같은 주택 지분 분할) 거주 — 첫 지분보다 늦게 보유를 시작한 지분은 그 지분을 보유한 동안의 거주만 센다
 * (계획서 `docs/02-design/features/axis-b-share-residence-overcount.plan.md` Q-2).
 *
 * 거주 칸은 주 자산에 하나뿐이다. 구간 입력이면 지분별 겹침을 ④가 계산해 싣고, 개월 직접 입력은 시점을 알 수 없어 ⑧이 구간 입력을 요구한다.
 * 취득일이 같거나 빠른 지분은 묻지 않는다 — 서버가 주 자산 값을 승계한다(`inheritedShareResidenceMonths`).
 * ⑤(거주 칸)·④·⑧이 같은 술어를 쓴다.
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { PRE_DEEMED_RESIDENCE_DATE, deriveResidencePeriodMonths, residenceIntervalMonths, sumResidenceMonthsFrom } from "@/lib/stores/calc-wizard-asset-residence";
import type { ResidencePeriod } from "@/lib/stores/calc-wizard-asset-residence";
import { maxPriorResidenceMonthsBetween } from "@/lib/tax-engine/one-house/gift-household-basis";
import { format, parseISO, subDays } from "@/lib/tax-engine/utc-date";
import { parsePriorResidenceMonths } from "./gift-household-payload";
import { isFullFractionalBundle } from "./transfer-tax-api-asset-basics";
import { isOneHouseExemptionAsset } from "./housing-like-asset";
import { redevAptHoldingStartDate, redevSplitResidenceSupersedesStep4 } from "./redev-field-scope";
import { landContributedOriginalApt } from "./redev-field-scope";
import { resolveRedevSubject } from "./redev-field-scope";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { redevOneHouseAxisCandidate } from "./redev-one-house-axis";

/** 이 지분의 거주를 세기 시작하는 날 — 이월과세는 증여자 취득일(법규과-1660), 그 밖은 취득일(증여·상속은 증여일·상속개시일, 사전-2025-법규재산-0506 질의2). */
function shareResidenceStartDate(a: AssetForm): string {
  const donor = a.acquisitionCause === "carryover_gift" ? a.carryover?.donorAcquisitionDate : undefined;
  return donor || redevAptHoldingStartDate(a);
}

/**
 * 배우자에게 증여받았고 계속 같은 세대였던 지분인가 — 첫 카드와 같은 모양(증여 등기접수일 이후 거주 + 증여 전 거주)으로 나눠 싣는다.
 * 이월과세를 적용한 계산만 증여 전 거주를 공제율에 더하고 미적용 계산은 더하지 않으므로(`spouse-carryover-residence.ts`) 합친 값 하나로는 두 계산이 갈리지 않는다.
 */
function spouseGiftShare(a: AssetForm): { gift: string; householdStart: string } | undefined {
  const c = a.acquisitionCause === "carryover_gift" ? a.carryover : undefined;
  if (!c || c.donorDeceased || c.donorRelation !== "spouse" || c.donorSameHousehold !== "yes") return undefined;
  return c.giftRegistryDate && c.donorHouseholdHoldingStartDate ? { gift: c.giftRegistryDate, householdStart: c.donorHouseholdHoldingStartDate } : undefined;
}

/** 첫 카드의 거주기간 칸이 거주를 받기 시작하는 날 — 이월과세는 증여 등기접수일이다. */
const residenceFieldStart = (primary: AssetForm): string =>
  primary.acquisitionCause === "carryover_gift" ? (primaryAcquisitionDateOf(primary) ?? "") : redevAptHoldingStartDate(primary);

/** 이 지분의 거주를 첫 카드 구간에서 따로 세야 하는가 — 첫 카드의 칸보다 늦게 시작하는 지분. */
function countsOwnIntervals(a: AssetForm, primary: AssetForm): boolean {
  const spouse = spouseGiftShare(a);
  if (!spouse) return startsLaterThanPrimary(a, primary);
  const from = residenceFieldStart(primary);
  return !!from && spouse.gift > from;
}

/** 첫 카드(배우자에게 증여받은 지분)의 증여 전 거주 사실 — 폼(④)과 와이어(서버)가 같은 모양으로 만든다. */
interface PrimaryPriorFacts {
  donorRelation?: string;
  sameHousehold: boolean;
  householdStart?: string;
  giftDate?: string;
  /** 「증여 전 동일세대 거주기간」 — 없으면 미답 */
  months?: number;
}

const monthsBetween = (from: string, to: string): number => maxPriorResidenceMonthsBetween(parseISO(from), parseISO(to));

/**
 * 첫 카드가 배우자에게 증여받은 지분이면 그 카드의 「증여 전 동일세대 거주기간」도 본인이 이 집에 산 기간이다 — 그 증여 전부터 본인이 보유한 지분(매수 · 더 먼저
 * 받은 배우자 증여)의 거주에 더한다. 개월 수뿐이라 그 지분을 취득한 뒤의 거주인지 알 수 없는 부분이 있다.
 *  · `certain` — 세대 보유 시작일부터 지분 취득일까지 전부 거주했다고 보아도 남는 개월(미답이면 0). 계산에는 이 값만 더한다.
 *  · `possible` — 지분을 보유한 기간의 거주일 수 있는 최대 개월(첫 카드에 넣을 칸이 없는 세대 보유 시작일 전 보유분 포함). 확인 필요 고지의 게이트다.
 * ④와 서버 승계(`inheritedShareResidenceMonths`)가 같은 함수를 쓴다.
 */
export function primaryPriorResidenceForShare(p: PrimaryPriorFacts, shareStart: string): { certain: number; possible: number } {
  if (p.donorRelation !== "spouse" || !p.sameHousehold || !p.householdStart || !p.giftDate || !shareStart || shareStart >= p.giftDate) return { certain: 0, possible: 0 };
  const all = monthsBetween(p.householdStart, p.giftDate);
  const held = monthsBetween(shareStart, p.giftDate);
  if (p.months === undefined) return { certain: 0, possible: held };
  const months = Math.min(p.months || 0, all);
  if (shareStart <= p.householdStart) return { certain: months, possible: months + monthsBetween(shareStart, p.householdStart) };
  if (months === all) return { certain: held, possible: held };
  // 지분 취득 전 기간은 한 달이 안 되는 끝수도 거주했을 수 있어 올린다.
  const beforeShare = monthsBetween(p.householdStart, format(subDays(parseISO(shareStart), 1), "yyyy-MM-dd")) + 1;
  const possible = Math.min(months, held);
  return { certain: Math.min(possible, Math.max(0, months - beforeShare)), possible };
}

const primaryPriorFactsOf = (primary: AssetForm): PrimaryPriorFacts => {
  const spouse = spouseGiftShare(primary);
  return { donorRelation: spouse && "spouse", sameHousehold: !!spouse, householdStart: spouse?.householdStart, giftDate: spouse?.gift, months: parsePriorResidenceMonths(primary.carryover?.donorPriorHouseholdResidenceMonths) };
};

/** 첫 카드가 배우자에게 증여받은 지분일 때, 그 전부터 본인이 보유한 다른 지분에 더해지는 증여 전 거주 중 가장 긴 개월 — 장기거주 기본공제 질문의 거주 10년 범위가 읽는다. */
export function earlierSharePriorResidence(form: Pick<TransferFormData, "assets">): number {
  const facts = primaryPriorFactsOf(form.assets[0]);
  const startOf = (a: AssetForm) => (a.acquisitionCause === "carryover_gift" ? (spouseGiftShare(a)?.gift ?? "") : redevAptHoldingStartDate(a));
  return Math.max(0, ...form.assets.slice(1).map((a) => primaryPriorResidenceForShare(facts, startOf(a)).certain));
}

function startsLaterThanPrimary(a: AssetForm, primary: AssetForm): boolean {
  const start = shareResidenceStartDate(a);
  const primaryStart = shareResidenceStartDate(primary);
  return !!start && !!primaryStart && start > primaryStart;
}

type ShareResidenceForm = Pick<TransferFormData, "assets" | "assetSplitMode" | "isOneHousehold" | "transferDate" | "residencePeriodMonths">;

/** 거주 칸이 열리는 축 B인가 — Step4 렌더 게이트와 같은 조건이다. */
function residenceAskedOnShares(form: ShareResidenceForm): boolean {
  const primary = form.assets[0];
  return (
    !!primary &&
    form.isOneHousehold === true &&
    isOneHouseExemptionAsset(primary.assetKind) &&
    !redevSplitResidenceSupersedesStep4(primary) &&
    isFullFractionalBundle(form.assets, form.assetSplitMode)
  );
}

/** ⑧ — 개월 직접 입력인데 늦게 취득한 지분이 있어 거주 시점이 필요한가. 거주 0개월이면 물을 것이 없다. */
export function shareResidenceNeedsIntervals(form: ShareResidenceForm): boolean {
  const primary = form.assets[0];
  if (!primary || !residenceAskedOnShares(form) || primary.residenceInputMode !== "direct") return false;
  if (deriveResidencePeriodMonths(primary, form.transferDate, form.residencePeriodMonths) <= 0) return false;
  return form.assets.slice(1).some((a) => countsOwnIntervals(a, primary));
}

/**
 * ⑧ — 첫 카드가 이월과세 지분이고, 그 증여 등기접수일보다 먼저 취득한 지분이 있는가. 거주 칸은 첫 카드에만 있고 증여 등기접수일부터만 받으므로
 * (`transfer-tax-validate-step1.ts`) 먼저 취득한 지분의 거주를 넣으려면 그 지분이 첫 카드여야 한다.
 */
export function carryoverPrimaryHasEarlierShare(form: ShareResidenceForm): boolean {
  const primary = form.assets[0];
  const gift = primary?.acquisitionCause === "carryover_gift" ? primary.carryover?.giftRegistryDate : undefined;
  if (!gift || !residenceAskedOnShares(form)) return false;
  return form.assets.slice(1).some((a) => {
    const date = primaryAcquisitionDateOf(a);
    return !!date && date < gift;
  });
}

/** ④ — 구간 입력에서 늦게 취득한 지분의 거주 개월. 그 밖은 undefined(서버 승계). */
export function laterShareResidenceMonths(a: AssetForm, form: ShareResidenceForm): number | undefined {
  const primary = form.assets[0];
  if (!primary || !residenceAskedOnShares(form) || primary.residenceInputMode !== "interval") return undefined;
  if (!countsOwnIntervals(a, primary)) return undefined;
  const start = spouseGiftShare(a)?.gift ?? shareResidenceStartDate(a);
  const own = sumResidenceMonthsFrom(primary.residencePeriods ?? [], start);
  return a.acquisitionCause === "carryover_gift" ? own : own + primaryPriorResidenceForShare(primaryPriorFactsOf(primary), start).certain;
}

/**
 * 거주 구간 중 증여 등기접수일 전 개월 — 세대 보유 시작일 이후 전체에서 증여 등기접수일 이후를 뺀다. 앞뒤를 따로 세면 이어진 거주도 증여일에서 한 번 더 내림해
 * 합이 한 달 줄어든다. 의제취득일 전 거주는 세지 않는다(칸의 상한 `maxPriorResidenceMonthsBetween`과 같은 하한).
 */
const monthsBeforeGift = (periods: ResidencePeriod[], householdStart: string, gift: string): number =>
  sumResidenceMonthsFrom(periods, householdStart > PRE_DEEMED_RESIDENCE_DATE ? householdStart : PRE_DEEMED_RESIDENCE_DATE) - sumResidenceMonthsFrom(periods, gift);

/**
 * ④ — 배우자에게 증여받은 지분 카드에 실을 증여 전 거주 개월(`donorPriorHouseholdResidenceMonths`). 첫 카드의 거주 구간에서 세고, 이 카드의 칸에 더 긴
 * 개월을 적었으면 그 값이다(첫 카드의 구간이 세대 보유 시작일보다 늦게 시작하면 구간만으로는 짧다). 셀 것이 없으면 undefined — 칸 값 그대로 보낸다.
 * 칸이 비었고 구간이 세대 보유 시작일까지 닿지 않으면 센 값은 일부다(`partial`) — 답한 값으로 읽히지 않게 그 사실을 함께 싣는다.
 */
export function sharePriorResidenceMonths(a: AssetForm, form: ShareResidenceForm): { months: number; partial: boolean } | undefined {
  const primary = form.assets[0];
  const spouse = spouseGiftShare(a);
  if (!primary || !spouse || !residenceAskedOnShares(form) || primary.residenceInputMode !== "interval" || !countsOwnIntervals(a, primary)) return undefined;
  const cap = maxPriorResidenceMonthsBetween(parseISO(spouse.householdStart), parseISO(spouse.gift));
  const counted = Math.min(cap, monthsBeforeGift(primary.residencePeriods ?? [], spouse.householdStart, spouse.gift));
  const typed = parsePriorResidenceMonths(a.carryover?.donorPriorHouseholdResidenceMonths);
  const uncovered = residenceFieldStart(primary) > spouse.householdStart;
  // 구간이 세대 보유 시작일까지 덮지 못하면 0은 답이 아니다 — 비운 칸을 그대로 둔다.
  if (counted === 0 && uncovered) return undefined;
  return { months: Math.max(counted, Number.isInteger(typed) ? typed! : 0), partial: uncovered && typed === undefined };
}

/**
 * ④ — 재개발 완공주택의 배우자 증여 지분: 종전주택 거주(입주일 · 퇴거일)를 증여 등기접수일로 나눈다. 앞부분은 증여 전 거주, 뒷부분만 종전주택 거주로 싣는다.
 * 첫 카드는 증여 전 입주를 ⑧이 막고 칸을 따로 받지만, 지분 카드는 날짜를 그대로 받는다. 나눌 것이 없으면 undefined.
 */
export function shareRedevResidenceSplit(
  a: AssetForm,
): { priorHouseResidenceMonths: number; priorResidenceStartDate?: string; priorResidenceEndDate?: string; beforeGift: number } | undefined {
  const spouse = spouseGiftShare(a);
  const { redevPriorResidenceStartDate: from, redevPriorResidenceEndDate: to } = a;
  if (!spouse || !from || !to || from >= spouse.gift || a.redevIsSuccessorMember === "yes" || landContributedOriginalApt(a)) return undefined;
  const cap = maxPriorResidenceMonthsBetween(parseISO(spouse.householdStart), parseISO(spouse.gift));
  const typed = parsePriorResidenceMonths(a.carryover?.donorPriorHouseholdResidenceMonths);
  const counted = Math.min(cap, monthsBeforeGift([{ moveInDate: from, moveOutDate: to }], spouse.householdStart, spouse.gift));
  const after = to >= spouse.gift ? { priorResidenceStartDate: spouse.gift, priorResidenceEndDate: to } : { priorResidenceStartDate: undefined, priorResidenceEndDate: undefined };
  return { priorHouseResidenceMonths: residenceIntervalMonths(after.priorResidenceStartDate ?? "", after.priorResidenceEndDate ?? ""), ...after, beforeGift: Math.max(counted, Number.isInteger(typed) ? typed! : 0) };
}

/**
 * ⑧ OH-48 — 재개발 완공APT 축 B 지분 카드의 분리 거주(종전·신축주택 거주개월)가 비었는가.
 *
 * 주 자산 카드의 분리 입력은 Step4 거주를 **대신한다**(`redevSplitResidenceSupersedesStep4` — ⑤가 Step4 칸을 숨긴다).
 * 그런데 지분 카드 칸이 비면 서버는 그 지분에 숨은 Step4 값을 승계해(`bundled-route.ts` `inheritedShareResidenceMonths`)
 * 같은 주택의 거주가 지분마다 갈렸다 — 실측 50/50 · 종전 60 + 신축 24: 장특공제 181,236,362 vs 79,418,181(Step4 빈칸).
 * 완공APT 분리 거주는 지분 카드마다 편집하는 칸이라(`sole-split-right-judgment-facts.ts` — 복사하지 않음) 자동 승계하지 않고
 * 입력을 요구한다(사용자 결정 a · 2026-11-12).
 *
 * 묻는 범위:
 *  - 칸이 화면에 있을 때만 — 지분 카드의 `RedevelopmentBlock`이 분리 섹션을 그리는 조건(입주권 아님 · 승계조합원 아님)과
 *    섹션 자체 게이트(`redevOneHouseAxisCandidate`).
 *  - 첫 카드보다 **늦게 취득하지 않은** 지분만 — 같은 세대가 같은 주택에 산 기간이라 첫 카드와 같은 구간이 있다.
 *    칸이 입주일·퇴거일뿐이라 «0개월»을 넣을 길이 없어, 늦게 취득해 그 보유 중 거주가 없는 지분을 막으면 영구 차단이 된다.
 *    늦게 취득한 지분은 종전처럼 서버 승계로 남는다(남은 한계).
 * 반환은 비어 있을 때 커서를 둘 칸(화면 `data-field`), 아니면 null.
 */
export function shareSplitResidenceMissingField(
  share: AssetForm,
  primary: AssetForm,
  form: Pick<TransferFormData, "isOneHousehold" | "householdHousingCount">,
): "redevPriorResidenceStartDate" | "redevNewResidenceStartDate" | null {
  if (!redevOneHouseAxisCandidate(form) || !redevSplitResidenceSupersedesStep4(primary)) return null;
  // 지분 카드는 자산종류를 첫 카드 값으로 그린다(`CompanionAssetCard` acquisitionAsset) — 같은 값으로 판정한다.
  const s = { ...share, assetKind: primary.assetKind };
  if (s.redevIsSuccessorMember === "yes" || resolveRedevSubject(s) !== "apt") return null;
  if (redevSplitResidenceSupersedesStep4(s) || startsLaterThanPrimary(share, primary)) return null;
  return landContributedOriginalApt(s) ? "redevNewResidenceStartDate" : "redevPriorResidenceStartDate";
}

export const SHARE_SPLIT_RESIDENCE_MISSING_MESSAGE =
  "첫 지분 카드에 종전·신축주택 거주기간을 나눠 입력했습니다. 같은 주택이므로 이 지분 카드의 거주기간도 입력하세요.";
