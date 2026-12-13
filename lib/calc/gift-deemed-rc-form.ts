/**
 * 별지 제10호의3서식(§45의3 일감몰아주기) 화면 배선 헬퍼 — 이관 슬림 사본·요청 본문 제거·세액 칸 게이트·칸 표기.
 * 계획: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md §2 Q-2·Q-6 · ui-plan §7. 파생값 자체는 `gift-deemed-rc-besshi.ts`.
 *
 * - 이관: 증여의제 화면의 «선택 수증자 1명»만 증여세 마법사로 간다(`gift-deemed-prefill.ts`). 서식도 그 1명분이라
 *   `EstateItem.relatedCorpForm`에 `{ relatedCorpForm, recipientBreakdown:[그 수증자] }` 슬림 사본을 싣는다.
 * - 계산에 쓰지 않는 표시 전용 값이라 Zod에 두지 않고(strip — 의도), API 몸체에서도 `withoutRcForm`이 뗀다.
 * - 세액 칸 ㉓~㉝는 증여세 결과(`aggregationExcludedDetail`)에서 채운다 — §45의4 본표와 같은 경로(`boInitialTaxCellsFromGift`).
 */
import { boCorpKindText } from "@/lib/calc/gift-deemed-bo-identity";
import { boInitialTaxCellsFromGift, type BoBesshiTaxCells } from "@/lib/calc/gift-deemed-bo-besshi";
import { deriveRcBesshi, type RcPctCell, type RcSheet } from "@/lib/calc/gift-deemed-rc-besshi";
import type { RcFormSlim } from "@/lib/tax-engine/gift-deemed/related-corp-form-types";
import type { RcLargeCorpKind, RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { isRcIdentityEmpty, rcCorpKindOf, rcIdentityOf } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { DeemedGiftResult, RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";

/**
 * 증여세 마법사로 이관하는 수증자 — 과세 수증자(소계 > 0) 중 `selectedIndex`번째, 범위 밖이면 첫 번째.
 * 이관(`buildGiftWizardPrefill`)과 서식 카드가 같은 함수를 써서 «서식의 수증자 = 이관되는 수증자»가 어긋나지 않는다.
 */
export function pickRcRecipient(breakdown: RcRecipientBreakdown[] | undefined, selectedIndex: number): RcRecipientBreakdown | undefined {
  const taxable = (breakdown ?? []).filter((r) => r.subtotal > 0);
  return taxable[selectedIndex] ?? taxable[0];
}

/** 선택 수증자 1명의 슬림 사본 — 입력 echo가 없으면(옛 결과) undefined */
export function rcFormSlim(result: Pick<DeemedGiftResult, "relatedCorpForm" | "sec18Classification">, recipient: RcRecipientBreakdown): RcFormSlim | undefined {
  return result.relatedCorpForm
    ? {
        relatedCorpForm: result.relatedCorpForm,
        recipientBreakdown: [recipient],
        ...(result.sec18Classification ? { sec18Classification: result.sec18Classification } : {}),
      }
    : undefined;
}

/** 이관 항목에 실을 값 — echo가 없으면 아무것도 싣지 않는다(옛 항목과 같은 모양) */
export function rcFormCarry(
  result: Pick<DeemedGiftResult, "relatedCorpForm" | "sec18Classification">,
  recipient: RcRecipientBreakdown,
): { relatedCorpForm: RcFormSlim } | Record<string, never> {
  const slim = rcFormSlim(result, recipient);
  return slim ? { relatedCorpForm: slim } : {};
}

/** API 몸체로 가는 항목에서 서식 echo를 뗀다 — 다른 항목은 같은 참조를 돌려준다 */
export function withoutRcForm<T extends { relatedCorpForm?: unknown }>(item: T): T {
  if (item.relatedCorpForm === undefined) return item;
  const { relatedCorpForm: _form, ...rest } = item;
  return rest as T;
}

/**
 * 이관 항목에 실을 표시 전용 입력(인적사항 등) — 모든 칸이 비었으면 싣지 않는다(옛 항목과 같은 모양).
 * 수증자 한 명분이 아니라 수혜법인 단위 입력 전체를 싣는다(부표1·2·3의 주주·법인 번호가 같은 값이고, 수증자별 값은 `parties[주주 key]`에 갈라져 있다).
 */
export function rcIdentityCarry(form: { rcIdentity?: Partial<RelatedCorpIdentity> }): { relatedCorpIdentity: RelatedCorpIdentity } | Record<string, never> {
  return isRcIdentityEmpty(form.rcIdentity) ? {} : { relatedCorpIdentity: rcIdentityOf(form.rcIdentity) };
}

/** API 몸체로 가는 항목에서 인적사항 등 표시 전용 입력을 뗀다(주민등록번호가 서버로 가지 않게) — 다른 항목은 같은 참조를 돌려준다 */
export function withoutRcIdentity<T extends { relatedCorpIdentity?: unknown }>(item: T): T {
  if (item.relatedCorpIdentity === undefined) return item;
  const { relatedCorpIdentity: _identity, ...rest } = item;
  return rest as T;
}

/** 서식을 그릴 수 있는 이관 항목인가 — 증여세 결과 화면의 렌더 가드와 인쇄 가용 id가 같은 술어를 쓴다 */
export function hasRcBesshiForm(item: Pick<EstateItem, "relatedCorpForm">): boolean {
  return item.relatedCorpForm !== undefined && deriveRcBesshi(item.relatedCorpForm, 0).available;
}

/**
 * 증여세 결과 화면 본표 세액 칸(㉓~㉝) 입력.
 * 채우는 조건 — 항목이 이것 하나(다른 증여가 섞이면 이 서식은 수증자별·수혜법인별이라 몫이 갈린다)이고,
 * 마법사에서 이관 금액·증여일을 바꾸지 않아 `marketValue`가 서식 echo 소계와 같고 증여일이 ⑰(사업연도 종료일)과 같을 때(Q-6). 아니면 빈칸 + 안내.
 */
export function rcGiftSectionProps(
  item: Pick<EstateItem, "marketValue" | "relatedCorpForm">,
  result: GiftTaxResult,
  singleItem: boolean,
  /** 증여세 마법사의 증여일 — ⑰ 사업연도 종료일(echo)과 달라졌으면 ㉓~㉝가 다른 날짜 기준이라 채우지 않는다 */
  giftDate?: string,
): { tax?: BoBesshiTaxCells; notes: string[] } {
  const echoSubtotal = item.relatedCorpForm?.recipientBreakdown[0]?.subtotal;
  if (!singleItem) {
    return { notes: ["이 계산에는 일감몰아주기 증여의제이익 말고 다른 증여도 있어 ㉓~㉝ 세액 칸을 비워 두었습니다 — 이 서식은 수증자별·수혜법인별로 따로 작성합니다."] };
  }
  if (echoSubtotal === undefined || item.marketValue !== echoSubtotal) {
    return {
      notes: [
        `증여세 마법사에서 이관 금액을 바꿔(${item.marketValue === undefined ? "미입력" : `${item.marketValue.toLocaleString("ko-KR")}원`}) 서식의 ㉒ 증여재산가액(${(echoSubtotal ?? 0).toLocaleString("ko-KR")}원)과 달라져 ㉓~㉝ 세액 칸을 비워 두었습니다 — 증여의제 결과 화면에서 다시 계산해 이관하세요.`,
      ],
    };
  }
  const fiscalYearEnd = item.relatedCorpForm?.relatedCorpForm.shared.fiscalYearEndDate;
  if (giftDate && fiscalYearEnd && giftDate.slice(0, 10) !== fiscalYearEnd.slice(0, 10)) {
    return {
      notes: [
        `증여세 마법사에서 증여일을 바꿔(${rcDateText(giftDate)}) 서식 ⑰ 증여일(수혜법인 사업연도 종료일 ${rcDateText(fiscalYearEnd)})과 달라져 ㉓~㉝ 세액 칸을 비워 두었습니다 — 증여의제 결과 화면에서 다시 계산해 이관하세요.`,
      ],
    };
  }
  const tax = boInitialTaxCellsFromGift(result);
  return tax ? { tax, notes: [] } : { notes: ["합산배제 증여의제이익 하나만 과세되는 계산이 아니어서 ㉓~㉝ 세액 칸을 비워 두었습니다."] };
}

// ── 칸 표기 ─────────────────────────────────────────────────────────────────

/** 부표5 비율 칸 — 책자는 전부 소수 둘째 자리(60.00% · 35.00% · 12.00%). 비었으면 "" */
export const rcPctText = (cell: RcPctCell | undefined): string => (cell && cell.pct2 !== "" ? `${cell.pct2}%` : "");

/**
 * 정수면 정수·아니면 둘째 자리 — 책자 본표 ⑳(27% · 35% · 18%)와 부표4 ⑮(사례 1 「60%」 · 사례 2 「79.33%」).
 * (본표 ⑲ 거래비율·부표4 ⑬⑯은 항상 둘째 자리 — 8.33% · 66.67% · 58.33% — `rcPctText`)
 */
export function rcPctTrimText(cell: RcPctCell | undefined): string {
  if (!cell || cell.pct2 === "") return "";
  return `${cell.pct2.endsWith(".00") ? cell.pct2.slice(0, -3) : cell.pct2}%`;
}

/** 본표 ⑳ 주식보유비율 — 책자는 정수면 정수. 정수가 아니면 둘째 자리(책자에 비정수 사례 없음 → 둘째 자리 유지) */
export const rcMainOwnershipText = rcPctTrimText;

/**
 * 부표4·5 시트 제목 — 「[2] ㈜군산을(를) 통한 간접출자 관계」. 시트가 하나뿐이면 제목 없음(책자 사례 1 모양).
 * 한 시트에 직접·간접 관계가 병합돼 있으면(Q-4) 「 · 」로 잇는다.
 */
export function rcSheetTitle(sheet: RcSheet, no: number, total: number): string {
  if (total <= 1) return "";
  const parts: string[] = [];
  if (sheet.schedule5.direct) parts.push("직접출자 관계");
  for (const x of sheet.schedule5.indirects) parts.push(`${x.viaCorpNames.join("·")}을(를) 통한 간접출자 관계`);
  return `[${no}] ${parts.join(" · ")}`;
}

/** 칸에 못 담은 정확 분수 — `title`로 보존(화면에서 사라지는 값이 없게) */
export const rcFracTitle = (cell: RcPctCell | undefined): string | undefined =>
  cell?.frac ? `${cell.frac.numer.toLocaleString("ko-KR")}/${cell.frac.denom.toLocaleString("ko-KR")}` : undefined;

/** 본표 ⑪ 법인구분 — 중소·중견은 기업규모 입력에서, 일반 규모는 «일반/상호» 입력(`largeKind`, Q-12)으로 고른다. 안 고르면 빈 표시 */
export function rcCorpKindText(size: "small" | "medium" | "large" | undefined, largeKind?: RcLargeCorpKind): string {
  return boCorpKindText(rcCorpKindOf(size, largeKind));
}

/** 사업연도 종료일(YYYY-MM-DD) → 서식 표기(2025.12.31.). 비었거나 형식이 다르면 "" */
export function rcDateText(iso: string | undefined): string {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}.${m[2]}.${m[3]}.` : "";
}
