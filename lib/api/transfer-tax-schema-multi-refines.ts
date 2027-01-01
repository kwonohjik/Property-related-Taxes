/**
 * ⑫ 다건 합산(`/api/calc/transfer/multi`) 전용 거부 규칙 — F-5 · F-12.
 *
 * 다건 route(⑭)는 단건 route가 소비하는 키를 전부 옮기지 않는다. 옮기지 않는 키가 본문에 실리면
 * **200으로 조용히 다른 세액**이 나온다(F-5 이월과세: 취득가액 0 · F-12 부담부증여·PHD 등). 그래서
 * 다건 스키마의 모든 키는 셋 중 하나여야 한다 — 가드 테스트가 이 분류를 고정한다
 * (`__tests__/api/transfer.route.multi-key-coverage-f12.test.ts`):
 *
 * 1. ⑭가 매핑한다 (`multi/route.ts`의 `p.<key>`)
 * 2. 아래 {@link MULTI_REJECT_RULES}가 값이 있으면 거부한다 — 합산이 처리하지 못하는 서브객체 모드.
 *    화면은 ⑧(`validateMultiSupportedMode`)이 같은 모드를 같은 문구로 막는다.
 * 3. 아래 {@link MULTI_IGNORED_KEYS} — **단건 route도 이 입력에서 결과를 바꾸지 않는다**(근거 병기).
 *
 * 문구는 ⑧과 같은 상수를 쓴다. 이 파일은 서버 스키마가 import하므로 클라이언트 모듈을 끌어오지 않는다.
 */
import { z } from "zod";
import { MULTI_BURDENED_GIFT_WHOLE_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_REDEVELOPMENT_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_RIGHT_TO_MOVE_IN_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_MIXED_USE_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_PARCELS_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_COMPANION_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE } from "@/lib/calc/related-party-price-scope";
import { RELATED_PARTY_PRICE_BODY_KEYS } from "@/lib/calc/related-party-price-scope";
import { MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE } from "@/lib/calc/buyer-paid-tax-scope";
import { MULTI_NON_HOUSING_USE_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_NON_RESIDENT_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_DEMOLISHED_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_USAGE_CHANGED_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_NEW_HOUSING_PRE_2016_UNSUPPORTED_MESSAGE } from "@/lib/calc/multi-transfer-support-messages";
import { isMultiBlockedNewHousingReduction } from "@/lib/calc/multi-transfer-support-messages";
import { MULTI_FLAT20_WITH_TAX_REDUCTION_MESSAGE } from "@/lib/calc/multi-flat20-reduction-scope";
import { flat20WithTaxReductionIndexes } from "@/lib/calc/multi-flat20-reduction-scope";

/**
 * 키 → 거부 사유(없으면 null). 사유가 나오는 경우는 **단건 route가 그 값으로 다른 경로를 타는 경우**다.
 * 값이 있는 것만으로 충분한 서브객체는 `whenPresent`, 기본값이 따로 있는 스칼라는 그 값만 거부한다.
 */
const whenPresent = (message: string) => (v: unknown) => (v !== undefined && v !== null ? message : null);

export const MULTI_REJECT_RULES: Record<string, (v: unknown, data?: Record<string, unknown>) => string | null> = {
  // 배우자등 이월과세(§97의2) — 자산 단위 사건(`carryoverTaxation`)은 ⑭가 단건과 같이 옮긴다(계획서 multi-carryover-bg-gb-shares 트랙 CO).
  //   원인만 있고 서브객체가 없는 입력은 공용 refine(`refinePrimaryAcquisitionInputs` — 「증여 정보가 필요합니다」)이 막는다.
  //   당초 증여 때 인수한 채무 부분(매입분)도 연다(트랙 CO-DEBT) — 집계가 조각으로 나누고, 자산 단독 계산은 카드 1장짜리 집계로 한다(`multi-carryover-debt-units.ts`).
  // 주택 split 파트 이월과세 3키(`carryoverGiftEvent`·`landCarryoverPart`·`buildingCarryoverPart`)는 ⑭가 단건과 같은 합성기로 옮긴다(트랙 CO-PART · Q-4 b).
  // 부담부증여(소령 §159) 자산 단위 `burdenedGiftInfo`·`transferType`은 ⑭가 단건과 같이 옮긴다(트랙 BG). 물건·증여계약 전체 명세(`burdenedGiftWholeInfo`)는
  //   일반건물 지분 × 부담부증여만 받는다 — ⑭ 펼침이 그 물건 하나의 결과 명세로만 쓴다(단건 축 B와 같다). 그 밖(함께 양도 등)은
  //   합산 결과 명세가 다른 자산 증여와 섞이므로 거부한다.
  burdenedGiftWholeInfo: (v, data) =>
    v != null &&
    !(data?.transferType === "burdened_gift" && Array.isArray(data?.generalBuildingShares) && data.generalBuildingShares.length > 1)
      ? MULTI_BURDENED_GIFT_WHOLE_UNSUPPORTED_MESSAGE
      : null,
  // 일반건물 부담부증여 × 이월과세 × 당초 증여자 신축·증축(§114조의2)은 거부하지 않는다(트랙 GB-BG-CO-DNB) — ⑭ 펼침 카드 함수가 단건 F27과 같은
  //   방어선·같은 A 호출 신호로 계산한다. 지분·함께 양도 묶음은 단건·다건 공용 ⑫(`refineGbBgDonorBuilt`)가 계속 거부한다.
  redevelopment: whenPresent(MULTI_REDEVELOPMENT_UNSUPPORTED_MESSAGE),
  // 다건 ④는 §166 서브객체(`redevelopment`)를 만들지 않고 propertyType만 싣는다 — 서브객체 거부만으로는
  // 완공APT·입주권이 일반 양도로 계산돼 새어 나온다(G2-2). ⑧(`validateMultiSupportedMode`)의 assetKind 차단과 같은 모드·같은 문구.
  propertyType: (v) =>
    v === "redevelopment_apt"
      ? MULTI_REDEVELOPMENT_UNSUPPORTED_MESSAGE
      : v === "right_to_move_in"
        ? MULTI_RIGHT_TO_MOVE_IN_UNSUPPORTED_MESSAGE
        : null,
  mixedUse: whenPresent(MULTI_MIXED_USE_UNSUPPORTED_MESSAGE),
  // 다필지(§114⑦) — 화면은 ⑧이 막는데(`validateMultiSupportedMode` `parcelMode`) 서버가 받아 200으로 계산했다. 집계 표시 echo(`resolveDisplayAcquisitionAndExpense`)가
  //   `parcelDetails`를 읽지 않고 역산해 자산 행이 취득가액 0 · 필요경비 406,000,000(진짜 400,000,000 / 6,000,000)으로 틀렸고, 합산 세액 정합은 검증된 적이 없다
  //   (계획서 `early-return-mixed-use-aggregate-audit.plan.md` F-2 · Q-1 a). 빈 배열은 단건 엔진도 다필지로 보지 않으므로(`handleMultiParcelBranch`) 통과시킨다.
  parcels: (v) => (Array.isArray(v) && v.length > 0 ? MULTI_PARCELS_UNSUPPORTED_MESSAGE : null),
  // 의제취득일 전 매수 §176조의2④ — ⑭가 단건과 같은 leaf로 옮긴다(2026-12-21 · 계획서 multi-pre-deemed-purchase-no-compare-allow §9 · 종전 Q-11 b 거부 해제).
  // 일반건물(`generalBuildingValuation`)은 ⑭가 단건과 같은 카드로 펼친다(`multi-gb-expansion.ts` · 트랙 G).
  // 지분 분할 취득(`generalBuildingShares`)도 단건 지분 경로와 같은 지분 조각으로 펼친다(트랙 GS · 부담부증여 · 부담부증여 × 이월과세 지분 포함).
  // 상업용건물·오피스텔 3키(`commercialBuildingValuation`·`commercialAppurtenantLand`·`commercialInheritanceValuation`)는
  // ⑭가 단건과 같이 옮긴다 — 단건 엔진이 직접 읽는 서브객체라 합산도 같은 세액이다(계획서 multi-building-valuation-support 트랙 C).
  // 비거주자(판정 메뉴 전용) — 단건 route는 판정 메뉴 경로(`buildTransferEngineInput` 공용)로 엔진에 넘긴다.
  transferorNonResidentAtTransfer: whenPresent(MULTI_NON_RESIDENT_UNSUPPORTED_MESSAGE),
  nonResidentHoldingPeriod: whenPresent(MULTI_NON_RESIDENT_UNSUPPORTED_MESSAGE),
  // 주택 외 용도 사용 기간(판정 메뉴 전용, 집행기준 89-154-24) — 다건 ⑭는 옮기지 않는다.
  nonHousingUsePeriod: whenPresent(MULTI_NON_HOUSING_USE_UNSUPPORTED_MESSAGE),
  // 잔금 전 멸실 특약(판정 메뉴 전용, 결정 #46) — 다건 ⑭는 옮기지 않는다.
  demolishedBeforeBalance: whenPresent(MULTI_DEMOLISHED_UNSUPPORTED_MESSAGE),
  usageChangedBeforeBalance: whenPresent(MULTI_USAGE_CHANGED_UNSUPPORTED_MESSAGE),
  familyBusinessInheritance: whenPresent(MULTI_FAMILY_BUSINESS_UNSUPPORTED_MESSAGE),
  // 미분양주택 감면(§98 계열·§99의2)은 막지 않는다 — 집계가 세율 특칙까지 단건과 같이 계산한다(US-39 · anchor `multi-unsold-98-series`).
  //   §98 20% 주택 + 다른 건의 세액감면 조합만 신고 단위로 막는다({@link refineMultiFlat20WithTaxReduction}).
  // §99·§99의3은 2016.1.1. 이후 양도분만 연다(NH-72 · Q-16) — ⑧ `validateMultiSupportedMode`와 같은 술어.
  reductions: (v, data) =>
    Array.isArray(v) && v.some((r) => isMultiBlockedNewHousingReduction((r as { type?: string })?.type ?? "", data?.transferDate))
      ? MULTI_NEW_HOUSING_PRE_2016_UNSUPPORTED_MESSAGE
      : null,
  // 단건 route의 일괄양도 분기는 컴패니언이 1건 이상일 때만 선다(`route.ts` `companions.length > 0`).
  companionAssets: (v) => (Array.isArray(v) && v.length > 0 ? MULTI_COMPANION_UNSUPPORTED_MESSAGE : null),
  // 특수관계인 등 고가양도·저가양수 가격 조정(소득세법 §96③·시행령 §163⑩) — 단건 route만 치환한다(v1 · 계획서 Q-9). 상대방을 고른 값만 거부 — 해당 없음(none)은 통과.
  //   나머지 8키는 상대방 없이는 효과가 없다(아래 무효과 목록).
  rpSaleCounterparty: (v) => (v !== undefined && v !== null && v !== "none" ? MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE : null),
  rpAcqCounterparty: (v) => (v !== undefined && v !== null && v !== "none" ? MULTI_RELATED_PARTY_PRICE_UNSUPPORTED_MESSAGE : null),
  // 매수자 부담 양도소득세 합산 — 단건 route만 양도가액에 더한다. 받아서 무시하면 매매대금만으로 계산된다.
  buyerPaysTransferTax: (v) => (v === true ? MULTI_BUYER_PAID_TAX_UNSUPPORTED_MESSAGE : null),
};

/**
 * 다건 ⑭가 옮기지 않지만 **단건 route도 결과를 바꾸지 않는** 키 — 옮기지 않아도 세액이 같다.
 * 근거를 적지 못하는 키는 여기에 넣지 말고 ⑭에 매핑하거나 거부 규칙에 넣는다.
 */
export const MULTI_IGNORED_KEYS: Record<string, string> = {
  buyerPaidTaxScope: "`buyerPaysTransferTax`가 거부되므로 단독으로 효과 없음",
  // 특수관계인 가격 조정의 나머지 입력 — 상대방 키(`rpSaleCounterparty`·`rpAcqCounterparty`)가 거부되므로 단독으로는 아무 효과가 없다(leaf가 상대방 none이면 조정 안 함).
  ...Object.fromEntries(
    RELATED_PARTY_PRICE_BODY_KEYS.filter((k) => k !== "rpSaleCounterparty" && k !== "rpAcqCounterparty").map((k) => [
      k,
      "상대방 키가 거부되므로 단독으로 효과 없음(특수관계인 가격 조정 · 다건 미지원)",
    ]),
  ),
  // 부동산 전용 일부 양도 사실(RP-1) — ④가 취득 상대방을 고른 경우에만 싣고, 그 상대방 키가 다건에서 거부된다.
  rpAcqPartialArea: "상대방 키가 거부되므로 단독으로 효과 없음(특수관계인 가격 조정 일부 양도 차단 · 다건 미지원)",
  // 2026-11 리뷰 D-79 안 A — 판정 메뉴 양론 반대 입장 §155① 짝. 엔진은 양론 재판정 입력에만 쓰고 세액 경로는 보지 않는다.
  contestedTemporaryTwoHouse: "판정 메뉴 전용(양론 반대 입장 §155① 짝 · D-79)",
  contestedGiftedInheritedTemporaryTwoHouse: "판정 메뉴 전용(양론 C1 반대 입장 §155① 짝 · D-79)",
  // 일괄양도 안분 입력 — 단건 route는 `companions.length > 0`일 때만 읽는다. 컴패니언은 위에서 거부한다.
  totalSalePrice: "일괄양도 분기 전용(route.ts bundledOk)",
  bundledSaleMode: "일괄양도 분기 전용",
  standardPriceAtTransferForApportion: "일괄양도 분기 전용(prepareBundledApportionment)",
  primaryActualSalePrice: "일괄양도 분기 전용",
  primaryInheritanceValuation: "일괄양도 분기 전용",
  commonTransferExpense: "일괄양도 분기 전용(§100② 후단 공통 양도비)",
  fractionalSplitBundle: "일괄양도 분기 전용(route.ts 축 B 판정 — 컴패니언이 있을 때만 읽는다)",
  householdFactsCompanionAssetId: "일괄양도 분기 전용(bundled-route.ts — NH-14 후속 세대 기준 함께 양도 주택 카드)",
  apportionmentMethod: "단건 route·엔진 어디에서도 읽지 않는다",
  landSplitMode: "단건 ⑭는 매핑하지만 엔진이 읽지 않는다(types 선언뿐)",
  // 신축 4-시점 — 화면이 가장 이른 날을 `acquisitionDate`로 이미 반영한다. 단건 ⑭도 매핑하지 않는다.
  occupancyApprovalDate: "단건 ⑭도 매핑하지 않는다(acquisitionDate로 반영)",
  approvalCertificateDate: "단건 ⑭도 매핑하지 않는다(acquisitionDate로 반영)",
  temporaryApprovalDate: "단건 ⑭도 매핑하지 않는다(acquisitionDate로 반영)",
  actualUseDate: "단건 ⑭도 매핑하지 않는다(acquisitionDate로 반영)",
  // 부수토지 일체과세 세율(T-1.5)은 주 자산 컨텍스트(컴패니언)가 있어야 발동한다 —
  // 단독 자산이면 `resolveCompanionLandRate`가 applied=false(transfer-tax-rate-calc.ts:185-224).
  landNature: "컴패니언 없는 단독 자산에서는 T-1.5가 발동하지 않는다",
  // 토지 세율 수동 지정 — 단건 ⑭는 함께 양도 자산이 있는 토지에만 싣는다(engine-input.ts). 다건 자산은 컴패니언이 없다(위에서 거부).
  manualHoldingPeriodOverride: "컴패니언 없는 단독 자산에서는 단건 ⑭가 싣지 않는다(landNature와 같은 범위)",
};

/** `propertyItemSchema` superRefine — 거부 규칙에 걸린 키마다 issue 1건. */
export function refineMultiUnsupported(data: Record<string, unknown>, ctx: z.RefinementCtx): void {
  for (const [key, reasonOf] of Object.entries(MULTI_REJECT_RULES)) {
    const message = reasonOf(data[key], data);
    if (message) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message });
  }
}

/** 신고 단위 거부 — §98 20% 주택과 다른 건의 세액감면이 함께 있는 조합. ⑧ `multiPropertyBlockMessages`와 같은 술어·문구. */
export function refineMultiFlat20WithTaxReduction(
  properties: readonly { reductions?: readonly { type: string }[]; generalBuildingShares?: readonly { reductions?: readonly { type: string }[] }[]; acquisitionDate?: string; transferDate?: string }[],
  ctx: z.RefinementCtx,
): void {
  const facts = properties.map((p) => ({
    reductionTypes: [...(p.reductions ?? []), ...(p.generalBuildingShares ?? []).flatMap((s) => s.reductions ?? [])].map((r) => r.type),
    acquisitionDate: p.acquisitionDate,
    transferDate: p.transferDate,
  }));
  for (const i of flat20WithTaxReductionIndexes(facts)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["properties", i, "reductions"], message: MULTI_FLAT20_WITH_TAX_REDUCTION_MESSAGE });
  }
}
