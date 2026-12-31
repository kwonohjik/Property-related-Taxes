/**
 * 양도 주택의 §167의10①·§167의11①**9호 단서**(정비구역·사업시행구역 소재)와 §167의3①**12호 가·나목**(소형 신축주택·준공 후 미분양주택)
 * 사실 — ⑤ 칸 노출 · ④ 전송 · ⑧ 필수가 **같은 술어**를 쓰는 단일 소스 (MHS2612-MS-05 · 계획서 P-07 §3.4).
 *
 * 종전에는 양도 주택에 이 사실을 받는 칸이 없었다. 엔진은 양도 행의 `isRedevelopmentZone`·12호 4칸을 이미 읽는데(잠든 분기) ④가 싣지 않아,
 * 표 ⑤ 간이 판정(다른 행을 양도 주택으로 볼 때 명부 행 칩을 읽는다)과 정밀 판정이 반대 결론을 냈다.
 *
 * 🔑 양도 주택은 세대 기준 자산(`householdFactsFormView`)에서 고른다 — 첫 자산이 토지이고 함께 양도하는 주택이 있으면 ⑤(세대 기준 뷰)와
 *    ⑧(원본 폼)이 같은 주택을 보게 한다(검토 P-07-S01).
 * 🔑 질문 범위는 **결론에 쓰이는 곳**으로 좁힌다(검토 P-07-L02): 주택+권리 수 ≥ 2 · 양도일 현재 조정대상지역 · (계산기) 한시배제 창 밖.
 *    ④는 사실 범위만 본다 — 주택 수·조정대상지역·창은 엔진이 스스로 건다(`multi-house-surcharge.ts` Step 3·4).
 * 🔑 「모름」 = 혜택 불성립 + 확인 필요. 9호는 3상태(예·아니오·모름), 12호 가목의 아파트 여부는 미답이면 ⑧이 막는다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes/transfer";
import { MULTI_HOUSE_SURCHARGE_START_DATE } from "@/lib/tax-engine/data/multi-house-surcharge-rate-history";
import { LOW_PRICE_SMALL_HOUSE_CAP } from "@/lib/tax-engine/multi-house-surcharge-exclusion";
import { SMALL_NEW_HOUSE_TRANSFER_FROM_YMD } from "@/lib/tax-engine/multi-house-surcharge-12ho";
import { calcEffectiveIsRegulatedAtTransfer } from "./effective-regulated-at-acquisition";
import { isMixedUseSplitTransfer } from "@/lib/tax-engine/data/mixed-use-split-era";
import { householdFactsFormView } from "./household-facts-view";
import { mixedSellingStdPriceOfForm } from "./mixed-use-selling-std-form";
import { housingPlusRightsAtTransfer } from "./household-house-count";
import { cardRentalSurchargeHouseCount } from "./card-rental-house-count";
import { sellingOriginHouseRows } from "./card-rental-house-count";
import { isHouseSale, sellingHouseStdPriceAtTransfer } from "./selling-std-price-scope";
import { isSurchargeSuppressedForPrimary } from "./surcharge-holding-start";
import { effectiveSellingTaxIncentiveRental } from "./tax-incentive-rental-scope";
import type { IssueField } from "./transfer-tax-validate-field";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";

type SellingExclusion = NonNullable<TransferFormData["sellingHouseExclusion"]>;
export type SellingFactsScopeOpts = { judgmentMenu: boolean };
type SellingFactsIssue = { field: IssueField; message: string };

// ── 와이어(④) 범위 — 사실 범위만. 주택 수·조정대상지역·창은 엔진이 건다 ─────────────────────────────

/**
 * 9호 사실 범위 — 양도일 2018-04-01 이후 ∧ 0 < 양도 당시 기준시가 ≤ 1억.
 * 주택 양도는 `sellingHouseStdPriceAtTransfer`를, 겸용주택(양도일 2022-01-01 이후 분리계산)은 엔진이 9호에 쓰는 값
 * (`mixedSellingStdPriceOfForm` — 주택>상가면 건물 전체, 아니면 주택분)을 본다 — 집행기준 104-167의10-6.
 */
export function sellingRedevZoneFactInScope(asset: AssetForm | undefined, transferDate: string | undefined): boolean {
  if (!asset || !transferDate || transferDate < MULTI_HOUSE_SURCHARGE_START_DATE) return false;
  let price: number;
  if (asset.isMixedUseHouse) {
    if (asset.assetKind !== "housing" || !isMixedUseSplitTransfer(transferDate)) return false;
    price = mixedSellingStdPriceOfForm(asset)?.price ?? 0;
  } else {
    if (!isHouseSale(asset)) return false;
    price = sellingHouseStdPriceAtTransfer(asset);
  }
  return price > 0 && price <= LOW_PRICE_SMALL_HOUSE_CAP;
}

/** 12호 가·나목 사실 범위 — 주택 양도 ∧ 양도일 2024-02-29 이후(부칙 §11①) */
export function sellingSmallNewHousePayloadInScope(asset: AssetForm | undefined, transferDate: string | undefined): boolean {
  return !!asset && isHouseSale(asset) && !!transferDate && transferDate >= SMALL_NEW_HOUSE_TRANSFER_FROM_YMD;
}

/**
 * ④ 양도 행 9호 단서 — `"yes"`면 정비구역(`isRedevelopmentZone: true`), `"no"`면 아님(`false`), `"unknown"`이면 `redevelopmentZoneUnknown: true`,
 * 미답은 키를 싣지 않는다(엔진이 종전대로 「정비구역 아님」). 두 키를 함께 싣지 않는다.
 */
export function sellingRedevZonePayload(
  primary: AssetForm | undefined,
  se: SellingExclusion | undefined,
  transferDate: string | undefined,
): { isRedevelopmentZone?: boolean; redevelopmentZoneUnknown?: true } {
  if (!sellingRedevZoneFactInScope(primary, transferDate)) return {};
  switch (se?.redevelopmentZoneAnswer) {
    case "yes":
      return { isRedevelopmentZone: true };
    case "no":
      return { isRedevelopmentZone: false };
    case "unknown":
      return { redevelopmentZoneUnknown: true };
    default:
      return {};
  }
}

/**
 * 양도 주택의 아파트 여부 **유효 사실** — 2호가 켜져 있으면 2호 칸(`?? false`), 3호 유효 사실이 있으면 3호 칸(`?? false`)이다. 위젯·④가 같은
 * 폴백을 쓴다(skill mirror-pattern). 둘 다 꺼졌을 때만 12호 칸의 `isApartment`이고, 그 칸에서만 undefined가 「미답」이다.
 */
export function sellingHouseApartmentFact(se: SellingExclusion | undefined): boolean | undefined {
  if (se?.longTermRental?.isLongTermRental) return se.longTermRental.isApartment ?? false;
  const eff = se ? effectiveSellingTaxIncentiveRental(se) : undefined;
  if (eff) return eff.isApartment ?? false;
  return se?.isApartment;
}

/** 아파트 여부를 12호 칸이 직접 받는가 — 2호·3호 선언이 없을 때(읽기 전용 문장이 아니라 라디오를 보인다) */
export function sellingHouseApartmentAskedHere(se: SellingExclusion | undefined): boolean {
  return !se?.longTermRental?.isLongTermRental && !(se && effectiveSellingTaxIncentiveRental(se));
}

/**
 * ④ 양도 행 12호 4칸 — 토글 ON ∧ 사실 범위 안일 때만. 명부 행(`transfer-tax-api-houses.ts`)과 같은 변환이다.
 * 아파트 여부는 2호·3호가 꺼졌고 12호 칸이 답했을 때만 싣는다(2호·3호 값은 앞선 spread가 이미 `?? false`로 싣는다 — 이 spread는 그 뒤에 둔다).
 */
export function sellingSmallNewHousePayload(
  primary: AssetForm | undefined,
  se: SellingExclusion | undefined,
  transferDate: string | undefined,
): object {
  if (!se?.smallNewHouseDeclared || !sellingSmallNewHousePayloadInScope(primary, transferDate)) return {};
  // 가목 경로(준공 후 미분양 칩이 꺼짐)에서만 준공일·아파트 여부를 묻는다(⑤·⑧과 같은 규칙) — 칩이 켜진 뒤 숨은 값이 가목을 조용히 성립시키지 않게 싣지 않는다.
  const gamok = se.isUnsoldNewHouse !== true;
  return {
    acquisitionPrice: parseAmount(se.acquisitionPrice || "") || undefined,
    exclusiveArea: se.exclusiveArea ? parseFloat(se.exclusiveArea) : undefined,
    completionDate: gamok ? se.completionDate || undefined : undefined,
    isUnsoldNewHouse: se.isUnsoldNewHouse,
    ...(gamok && sellingHouseApartmentAskedHere(se) && se.isApartment !== undefined ? { isApartment: se.isApartment } : {}),
  };
}

// ── 화면(⑤)·검증(⑧) 범위 — 결론에 쓰이는 곳 ─────────────────────────────────────────────────────────

/**
 * 질문이 결론에 쓰이는 세대·양도 구성인가 — 주택 + 양도일 현재 권리 수 ≥ 2 · 양도일 현재 조정대상지역 · (계산기) 한시배제 창 밖.
 * 판정 메뉴는 창 안에서도 이론상 중과 유형을 보이고 그 유형을 이 칸들이 가르므로 창 조건을 두지 않는다(T11 · `Step2.tsx`).
 */
export function sellingFactsQuestionScope(form: TransferFormData, opts: SellingFactsScopeOpts): boolean {
  const v = householdFactsFormView(form);
  const primary = v.assets?.[0];
  if (!primary) return false;
  // SR1225-10 — §155⑳ 카드의 임대 호를 더한다(카드는 뷰가 아니라 원래 폼의 첫 자산 것만 실린다)
  const cardRentalHouses = cardRentalSurchargeHouseCount(form);
  if (housingPlusRightsAtTransfer(v, primary.assetKind) + cardRentalHouses < 2) return false;
  if (!calcEffectiveIsRegulatedAtTransfer(v)) return false;
  if (!opts.judgmentMenu && isSurchargeSuppressedForPrimary(v.transferDate, primary, sellingOriginHouseRows(form))) return false;
  return true;
}

/** ⑤·⑧ 9호 질문 범위 */
export function sellingRedevZoneQuestionInScope(form: TransferFormData, opts: SellingFactsScopeOpts): boolean {
  const v = householdFactsFormView(form);
  return sellingRedevZoneFactInScope(v.assets?.[0], v.transferDate) && sellingFactsQuestionScope(form, opts);
}

/** ⑧ 12호 필수 칸 검사 범위 */
export function sellingSmallNewHouseCheckInScope(form: TransferFormData, opts: SellingFactsScopeOpts): boolean {
  const v = householdFactsFormView(form);
  return sellingSmallNewHousePayloadInScope(v.assets?.[0], v.transferDate) && sellingFactsQuestionScope(form, opts);
}

/**
 * ⑤ 12호 블록 노출 — 토글이 켜져 있으면 날짜·자산 종류·주택 수와 무관하게 보인다(끌 화면을 남긴다 — 검토 P-07-S02).
 * 이때 범위 밖이면 ⑧은 막지 않고 ④는 싣지 않는다.
 */
export function sellingSmallNewHouseSectionVisible(form: TransferFormData, opts: SellingFactsScopeOpts): boolean {
  return !!form.sellingHouseExclusion?.smallNewHouseDeclared || sellingSmallNewHouseCheckInScope(form, opts);
}

/**
 * SR1225-26(결정 Q-12) — ⑤ 겸용주택 12호 안내 노출. 겸용의 전용면적·취득가액을 주택분으로 볼지 전체로 볼지 밝힌 자료를 찾지 못해 칸을 열지 않는다
 * (④·⑧은 `isHouseSale`이 겸용을 빼 이미 다루지 않는다). 범위는 일반 주택에서 12호 칸이 열리는 범위와 같다.
 */
export function sellingMixedSmallNewHouseNoticeVisible(form: TransferFormData, opts: SellingFactsScopeOpts): boolean {
  const v = householdFactsFormView(form);
  const asset = v.assets?.[0];
  if (!asset?.isMixedUseHouse) return false;
  return sellingSmallNewHousePayloadInScope({ ...asset, isMixedUseHouse: false }, v.transferDate) && sellingFactsQuestionScope(form, opts);
}

/** 9호 근거 조문 문구 — 주택 1 + 권리 1 세대는 §167의11①9호 단서, 그 밖의 2주택은 §167의10①9호 단서(검토 P-07-L06·L07) */
export function smallHouseZoneBasis(form: TransferFormData): string {
  const v = householdFactsFormView(form);
  const rights = housingPlusRightsAtTransfer(v, v.assets?.[0]?.assetKind) - (parseInt(v.householdHousingCount || "1", 10) || 0);
  return `${rights > 0 ? MULTI_HOUSE.HOUSE_RIGHT_ONE_EACH_SMALL_HOUSE : MULTI_HOUSE.TWO_HOUSE_SMALL_HOUSE} 단서`;
}

/** ⑧ — 9호 3상태 미답 · 12호 가·나목 필수 칸. 호출부가 단계에 붙인다. field 키는 앵커 게이트(`LEAF_VALIDATORS`)가 리터럴로 모은다. */
export function collectSellingSmallHouseFactsIssues(form: TransferFormData, opts: SellingFactsScopeOpts): SellingFactsIssue[] {
  const out: SellingFactsIssue[] = [];
  const se = form.sellingHouseExclusion;
  if (sellingRedevZoneQuestionInScope(form, opts) && !se?.redevelopmentZoneAnswer) {
    out.push({
      field: "sellingHouseExclusion.redevelopmentZoneAnswer",
      message: `양도 주택이 정비구역·사업시행구역에 소재하는지 답하세요 — 모르면 「모름」을 고르세요 (${smallHouseZoneBasis(form)})`,
    });
  }
  if (se?.smallNewHouseDeclared && sellingSmallNewHouseCheckInScope(form, opts)) {
    const label = `양도 주택 소형 신축·준공 후 미분양주택(${MULTI_HOUSE.SMALL_NEW_HOUSE_12_A_B})`;
    if (!(parseAmount(se.acquisitionPrice || "") > 0))
      out.push({ field: "sellingHouseExclusion.acquisitionPrice", message: `${label}: 취득가액을 입력하세요.` });
    if (!(parseFloat(se.exclusiveArea || "") > 0))
      out.push({ field: "sellingHouseExclusion.exclusiveArea", message: `${label}: 전용면적(㎡)을 입력하세요.` });
    if (!se.isUnsoldNewHouse) {
      // 가목 경로 — 준공일(3호)과 아파트 여부(4호)를 요구한다. 나목(준공 후 미분양)은 추가 요구가 없다.
      if (!se.completionDate)
        out.push({ field: "sellingHouseExclusion.completionDate", message: `${label}: 준공일을 입력하세요.` });
      if (sellingHouseApartmentFact(se) === undefined)
        out.push({
          field: "sellingHouseExclusion.isApartment",
          message: `${label}: 아파트(도시형 생활주택인 아파트 제외)인지 고르세요.`,
        });
    }
  }
  return out;
}
