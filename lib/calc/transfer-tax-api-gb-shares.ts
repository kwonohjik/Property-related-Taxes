/**
 * ④ 일반건물 × 지분(%) 분할 취득 — API 변환 (`generalBuildingShares[]` 빌더).
 *
 * 계획서: `docs/00-pm/transfer-general-building-fractional-share.plan.md` (개정 3)
 * 설계:   `docs/02-design/features/transfer-general-building-fractional-share.engine.design.md` D2·D3
 *
 * `transfer-tax-api-gb.ts`(547줄)가 800줄 정책에 가까워 sibling으로 분리했다.
 */
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { buildGeneralBuildingValuation } from "./transfer-tax-api-gb";
import { applyGbCarryoverShareScale } from "./transfer-tax-api-gb-carryover";
import { getOwnershipRatio, mergePrimaryBasic, isFullFractionalBundle } from "./transfer-tax-api-helpers";
import { fixedAcquisitionPriceRaw } from "./transfer-tax-api-companion-payload";
import { parseAmount } from "@/lib/calc/number-parse";
import { toEngineReductions } from "./transfer-tax-api-reductions";
import { axisBShareNoticeDate } from "./axis-b-reduction-notice-date";
import { withAxisBCompensation } from "./axis-b-compensation";
import { buildBurdenedGiftInfo, type BurdenedGiftInfoPayload } from "./transfer-tax-api-burdened-gift";
import { buildCarryoverPayload } from "./transfer-tax-api-carryover";
import { carryoverEventForm } from "./transfer-tax-api-carryover";
import { partCarryover } from "./transfer-land-part-cause";

/**
 * 물건-수준 GB 폼 필드 — primary에서 복사한다.
 *
 * 🔑 **Zod의 `GB_SHARE_PROPERTY_LEVEL_PATHS`(payload 키)와 같은 축이다.**
 *    payload 키와 폼 필드명이 **다르므로**(예: 폼 `gbAcqLandPricePerSqm` → payload
 *    `acquisitionLandPricePerSqm`) 아래 표로 대응을 명시한다. 한쪽만 늘리면
 *    superRefine이 상시 차단하거나 반대로 검증이 조용히 약해진다.
 *
 * | 폼 필드 (여기)                          | payload 키 (Zod)                                  |
 * |---|---|
 * | `gbLandArea`                            | `landArea`                                        |
 * | `gbBuildingArea`                        | `buildingArea`                                    |
 * | `gbBuildingFootprintArea`               | `buildingFootprintArea`                           |
 * | `gbTransferLandPricePerSqm`             | `transferLandPricePerSqm`                         |
 * | `gbTransferBuildingValue`               | `transferBuildingStdPrice`                        |
 * | `gbZoneType`·`gbIsMetropolitan`·`gbUnapprovedBuilding` | `zoneType`·`isMetropolitan`·`unapprovedBuilding` |
 * | `isDesignatedArea` (자산 공통 필드 — 이름이 같다) | `isDesignatedArea` |
 * | `saleSplitMode`·`landTransferPrice`·`buildingTransferPrice`·`saleSplitExemption` | 양도 계약 단위 |
 * | `landAppraisalAtTransfer`·`buildingAppraisalAtTransfer`·`appraisalDateAtTransfer` | 감정 서열 |
 * | `gbHasExtension` + 증축 6필드(실가 2필드 제외) | `extensionInfo.*`                            |
 * | `gbHouseToCommercialConversion`·`gbConversionDate`·`gbWasMultiHouseAtConversion` | 용도변경 |
 * | `gbHasFirstDisclosure` + 최초공시 3필드  | `hasFirstDisclosure` 외                           |
 *
 * ⚠️ **증축 실가 2필드(`gbExtensionActualAcquisitionPrice`·`gbExtensionActualExpenses`)는 제외**한다 —
 *    그 지분이 부담한 몫이라 지분-수준이고 × 지분율 대상이다(D3).
 */
const GB_PROPERTY_LEVEL_FORM_FIELDS = [
  // 면적
  "gbLandArea",
  "gbBuildingArea",
  /* 원건물 연면적 — 물건 사건이라 첫 카드가 전담한다(증축과 같은 축). payload 키는 없다:
     엔진에 가지 않고 건물1 기준시가 계산기 prefill로만 쓰인다. */
  "gbOriginalBuildingArea",
  "gbBuildingFootprintArea",
  // 양도시 기준시가
  "gbTransferLandPricePerSqm",
  "gbTransferBuildingValue",
  // 물건 속성 (NBL)
  "gbZoneType",
  "gbIsMetropolitan",
  "gbUnapprovedBuilding",
  // 물건 속성 (§104의2② 지정지역 선언 — 배율초과 토지 카드의 8호 중과 유예 판정)
  "isDesignatedArea",
  // 물건 속성 (§104③ 미등기양도자산 — 위 `gbUnapprovedBuilding`(§101① 단서)과 별개 축)
  "gbLandUnregistered",
  "gbBuildingUnregistered",
  // 양도 계약 단위
  "saleSplitMode",
  "landTransferPrice",
  "buildingTransferPrice",
  "saleSplitExemption",
  "landAppraisalAtTransfer",
  "buildingAppraisalAtTransfer",
  "appraisalDateAtTransfer",
  // 물건 사건 ① 증축 (실가 2필드 제외 — 위 주석)
  "gbHasExtension",
  "gbExtensionDate",
  "gbExtensionArea",
  "gbExtensionAcquisitionMode",
  "gbExtensionAcquisitionCause",
  "gbExtensionFloorArea85",
  "gbTransferExtensionBuildingStdPrice",
  "gbAcquisitionExtensionBuildingStdPrice",
  // 물건 사건 ② 용도변경
  "gbHouseToCommercialConversion",
  "gbConversionDate",
  "gbWasMultiHouseAtConversion",
  // 물건 사건 ③ 최초공시
  "gbHasFirstDisclosure",
  "gbFirstDisclosureDate",
  "gbFirstDisclosurePrice",
  "gbFirstDisclosureLandPricePerSqm",
  "gbFirstDisclosureLandStdPrice",
  "gbFirstDisclosureBuildingStdPrice",
] as const satisfies readonly (keyof AssetForm)[];

/** 계약 개수 가드 — 목록이 조용히 줄면 동일성 검증이 약해진다. */
export const GB_PROPERTY_LEVEL_FORM_FIELD_COUNT = GB_PROPERTY_LEVEL_FORM_FIELDS.length;

/**
 * 지분 자산에 primary의 **물건-수준** 값을 병합한다 — `mergePrimaryBasic`의 GB 확장판.
 *
 * 기존 7키(자산종류·면적·토지성격·양도형태)는 그대로 위임하고 GB 필드를 얹는다.
 * 취득측(취득일·취득원인·취득시 기준시가·파트 취득가액·필요경비)은 **병합하지 않는다** — 지분 고유값이다.
 */
export function mergeGbPropertyLevel(asset: AssetForm, primary: AssetForm): AssetForm {
  const merged = { ...mergePrimaryBasic(asset, primary) } as Record<string, unknown>;
  for (const f of GB_PROPERTY_LEVEL_FORM_FIELDS) {
    merged[f] = (primary as unknown as Record<string, unknown>)[f];
  }
  return merged as unknown as AssetForm;
}

/**
 * ④ 주 자산 일반건물 서브객체 — 공유 지분(축 A)은 100% 기준 입력 금액을 지분 몫으로({@link applyShareScale}).
 * 축 B(전 자산 지분 묶음 — `fractionalBundleMerge`)는 최상위 값을 종전 그대로 둔다.
 * 단건 ④(`transfer-tax-api-primary-context.ts`)와 다건 ④(`multi-transfer-tax-api.ts`)가 **같은 leaf**를 쓴다.
 */
export function buildPrimaryGeneralBuildingValuation(
  primary: AssetForm,
  transferDate: string,
  fractionalBundleMerge: boolean,
): object | undefined {
  if (primary.assetKind !== "general_building") return undefined;
  const raw = buildGeneralBuildingValuation(primary, transferDate);
  return raw && fractionalBundleMerge === false
    ? applyShareScale(raw as Record<string, unknown>, getOwnershipRatio(primary))
    : raw;
}

/**
 * D3 — 지분율 스케일. **100% 기준으로 입력받은 금액만** × r 한다.
 *
 * 🔴 **기준시가·면적은 절대 스케일하지 않는다.** 환산 산식에서 분자·분모로 함께 나타나 약분되고,
 *    `ownershipRatio`가 이미 개산공제(영 §163⑥) base를 줄인다 — 기준시가까지 줄이면 **이중 축소**다
 *    (`lib/tax-engine/types/general-building.types.ts` `ownershipRatio` 주석).
 *
 * UI 안내문(「모든 금액을 100% 기준으로 입력하세요」)과 **같은 계층**에서 변환해야 3중 mirror가 성립한다.
 *
 * 축 B 지분 배열·축 A 공유 주 자산·함께 양도 공유 컴패니언이 **모두 이 함수를 거친다**(종전에는 축 B만 — 축 A·컴패니언은
 * 평가 객체를 100% 그대로 보내 파트 취득가액·상속 평가액·경비가 지분 몫으로 줄지 않았다).
 * ⚠️ 계약서 구분 기재 양도가액(`landTransferPrice`·`buildingTransferPrice`)은 여기서 줄이지 않는다 — 물건 단위 값이라
 *    지분마다 같아야 하고(⑫ `GB_SHARE_PROPERTY_LEVEL_PATHS`), 지분 양도가액을 정하는 route가 함께 줄인다
 *    (`scaleDeclaredSaleSplitToShare`).
 */
export function applyShareScale(
  valuation: Record<string, unknown>,
  ratio: number,
): Record<string, unknown> {
  if (ratio >= 1) return valuation;
  const scale = (v: unknown) =>
    typeof v === "number" && v > 0 ? applyRatio(v, ratio) : v;

  const out: Record<string, unknown> = { ...valuation };
  // 파트별 실지거래가액(§97①1호) · 파트별 직접 귀속 필요경비
  for (const k of [
    "landAcquisitionPrice",
    "buildingAcquisitionPrice",
    // 둘 다 상속(C1) 실가 분기가 파트 슬롯보다 먼저 읽는 상속개시일 평가액(영 §163⑨) — 100% 기준 입력. 빠지면 지분 100%로 새어 과소과세.
    "inheritedLandValue",
    "inheritedBuildingValue",
    // 위 평가액·파트 슬롯에 이미 들어간 상속·증여 부대비용의 각주 echo(3차 C-1) — 같은 100% 기준이라 같이 줄인다(각주 ≠ 칸 값 방지).
    "landInheritanceIncidentalCost",
    "buildingInheritanceIncidentalCost",
    // 파트별 매매사례가액(영 §176의2③1호) — 100% 기준 입력. 빠지면 지분 100%로 새어 **과소과세**(F-7).
    "landSalesCaseValue",
    "buildingSalesCaseValue",
    "landDirectExpenses",
    "buildingDirectExpenses",
    // 자본적지출 중 증축 전 지출액 — 위 두 칸과 같은 100% 기준 입력(빠지면 지분 100%로 새어 증축 전 몫이 총액을 넘는다).
    "buildingDirectExpensesBeforeExtension",
    "capitalExpenditureBeforeExtension",
    // 자산 단위 나목(§97②2호) — swap 비교 대상
    "capitalExpenditure",
    "transferExpense",
    // §97③ 감가상각비(건물분) — 100% 기준 입력
    "depreciationAmount",
    // 일괄 취득가액·필요경비 (증축 경로 원건물분)
    "bundledAcquisitionPrice",
    "bundledExpenses",
  ]) {
    if (out[k] !== undefined) out[k] = scale(out[k]);
  }
  // 의제취득일 전 상속·증여 파트의 ①② — 파트 슬롯(위 `*AcquisitionPrice`)과 같은 100% 기준 금액이다(PR-4).
  for (const k of ["landPreDeemedClauseA", "buildingPreDeemedClauseA"]) {
    const c = out[k] as { reported: number; sec164: number } | undefined;
    if (c) out[k] = { reported: scale(c.reported), sec164: scale(c.sec164) };
  }
  // 증축 **실가** 2필드만 — 기준시가 2필드는 물건-수준이라 건드리지 않는다.
  const ext = out.extensionInfo as Record<string, unknown> | undefined;
  if (ext) {
    out.extensionInfo = {
      ...ext,
      ...(ext.actualAcquisitionPrice !== undefined
        ? { actualAcquisitionPrice: scale(ext.actualAcquisitionPrice) }
        : {}),
      ...(ext.actualExpenses !== undefined
        ? { actualExpenses: scale(ext.actualExpenses) }
        : {}),
    };
  }
  /**
   * 이월과세(§97의2) 서브객체 5종은 **키 이름 배열로 다룰 수 없다** — 같은 객체 안에서
   * 필드마다 스케일 여부가 갈린다(취득가액·필요경비는 × r, 기준시가·`giftTaxAmount`는 금지).
   * ⇒ 그 필드들을 **만드는 파일**이 분류표를 들고 있게 위임한다. 새 필드가 늘면 그쪽
   *   `Record<keyof …, boolean>`이 tsc로 누락을 잡는다.
   */
  return applyGbCarryoverShareScale(out, ratio);
}

export interface GeneralBuildingSharePayloadOut {
  shareId: string;
  shareLabel: string;
  ownershipRatio: number;
  acquisitionDate: string;
  /** 자산 단위 실지 취득가액·필요경비(× 지분율) — 단건 top-level `acquisitionPrice`·`expenses`의 지분판. */
  acquisitionPrice: number;
  expenses: number;
  valuation: Record<string, unknown>;
  /**
   * 그 지분의 조특법 감면 — **둘째 지분부터**. 첫 지분은 단건과 같은 최상위 `reductions`가 정본이다.
   * 지분마다 받는 이유: §77처럼 취득 시점이 요건인 감면은 지분 취득일마다 판정이 갈린다(계획서
   * `docs/00-pm/burdened-gift-bundle-residuals.plan.md` Q-2 a). 종전에는 실을 칸이 없어 감면이 엔진에 닿지 않았다.
   */
  reductions?: ReturnType<typeof toEngineReductions>;
  /**
   * 그 지분의 부담부증여(소령 §159) 정보 — **부담부증여일 때 전 지분**. 채무는 이 지분율로 안분(`buildBurdenedGiftInfo`의 `debtScaleRatio` —
   * B/C 보존), 평가액·기준시가는 물건 전체 값(엔진 `scaleBurdenedGiftInfo`가 지분율만큼 줄인다). 취득 쪽 값(취득시 기준시가·K-6/K-7 금액)은 **지분 자기 값**이다
   * (`mergePrimaryBasic`이 `bgPresumedAcquisition*`·`gbAcq*`를 병합하지 않는다). 계획서 `docs/00-pm/gb-burdened-gift-silent-drop.plan.md` PR-3.
   */
  burdenedGiftInfo?: BurdenedGiftInfoPayload;
  /**
   * 그 지분의 배우자 등 이월과세(§97의2) — **부담부증여 이월과세 지분만**(PR-2 · 계획서 `gb-bg-carryover-share-bundled.plan.md` §4.3).
   * 지분마다 자기 증여 사건이라 지분마다 싣는다(최상위 `carryoverTaxation`은 지분 모드에서 보내지 않는다 — 종전 첫 지분만 실려 둘째 지분 이월과세가 사라졌다).
   * 일반 양도 지분의 이월과세는 `valuation`의 파트 서브객체가 싣는다(`buildGbCarryoverPayload`) — 부담부증여는 그쪽이 `{}`라 겹치지 않는다.
   */
  carryoverTaxation?: object;
}

/** 부담부증여 지분의 이월과세 — 최상위(`transfer-tax-api.ts`)와 같은 조건·같은 leaf. 건물만 이월과세(파트 이월과세)는 사건 1벌이 따로 간다. */
function shareCarryover(asset: AssetForm, transferDate: string, ratio: number): { carryoverTaxation?: object } {
  if (!carryoverEventForm(asset) || partCarryover(asset).building) return {};
  const payload = buildCarryoverPayload(asset, transferDate, ratio);
  return payload ? { carryoverTaxation: payload.carryoverTaxation } : {};
}

/**
 * 지분 배열을 만든다. 조건 미충족 시 `undefined` — 그러면 기존 경로가 그대로 돈다(회귀 0).
 *
 * 진입 조건: **전 자산이 fractional** + primary가 일반건물 + 자산 2건 이상.
 */
export function buildGeneralBuildingShares(
  assets: AssetForm[],
  transferDate: string,
  /** 폼 `assetSplitMode` — 함께 양도(서로 다른 물건)면 전 자산이 지분이어도 지분 배열을 만들지 않는다. */
  declaredMode?: "companion" | "fractional",
  /**
   * 폼 상단 총 양도비(100% 기준) — **화면에 칸이 있는 경우만** 넘긴다(`withInScopeTransferExpenses`가 이미 정규화한 폼의 값).
   * 카드의 자산 칸 양도비가 비어 있으면 이 값이 그 카드 `transferExpense`가 되고 `applyShareScale`이 × 지분율 한다 —
   * `effectiveTransferExpenseFor`의 「폼 총액 × ratio」와 같은 값이다. 종전에는 일반건물 지분 카드에 닿지 않아 총 양도비가 소실됐다
   * (계획서 `gb-total-transfer-expense-loss.plan.md` 결함 A).
   */
  formTotalTransferExpense = 0,
): GeneralBuildingSharePayloadOut[] | undefined {
  const primary = assets[0];
  if (!primary || assets.length < 2) return undefined;
  if (primary.assetKind !== "general_building") return undefined;
  if (!isFullFractionalBundle(assets, declaredMode)) return undefined;

  const out: GeneralBuildingSharePayloadOut[] = [];
  // 부담부증여 표지 — ④ 주 자산 판정(`transfer-tax-api-primary-context.ts`)과 같은 조건. 지분 카드는 `mergePrimaryBasic`으로 `transferType`을 승계한다.
  const isBurdenedGift = primary.transferType === "burdened_gift" || primary.acquisitionCause === "burdened_gift";
  for (let i = 0; i < assets.length; i++) {
    const asset = assets[i];
    const ratio = getOwnershipRatio(asset);
    // 물건-수준 병합 → GB payload 생성 → 지분율 스케일 (순서 고정)
    // 사업인정고시일은 병합 목록에 없다 — 이월과세 수용 배제(§97의2②1호)가 읽도록 첫 카드 값을 싣는다(감면 행은 아래 인자로 따로 받는다).
    const mergedBase = { ...mergeGbPropertyLevel(asset, primary), expropriationNoticeDate: axisBShareNoticeDate(primary) };
    // 총 양도비를 선언 채널(`transferExpense`)로 옮기면 실가 경로가 옛 필요경비 칸(`expenses`)을 읽지 않는다(`effectiveExpenses = 선언 > 0 ? 선언 : legacy`) —
    // 그 자산의 옛 칸 직접분(저장 데이터 전용)을 같은 채널에 얹어 소실을 막는다. 옛 칸은 `expenses`로도 가지만 선언 채널이 있으면 읽히지 않아 이중계상이 없다.
    const merged =
      formTotalTransferExpense > 0 && !parseAmount(mergedBase.transferExpense)
        ? { ...mergedBase, transferExpense: String(formTotalTransferExpense + parseAmount(asset.directExpenses)) }
        : mergedBase;
    const valuation = buildGeneralBuildingValuation(merged, transferDate) as
      | Record<string, unknown>
      | undefined;
    if (!valuation) return undefined; // 필수값 미충족 — validate가 먼저 막는다
    const scaled = applyShareScale(valuation, ratio);

    out.push({
      shareId: asset.assetId,
      shareLabel: asset.assetLabel || `지분 ${i + 1}`,
      ownershipRatio: ratio,
      // 토지 취득일 (M-1a). 분리 OFF면 건물 취득일과 같다.
      acquisitionDate: asset.landAcquisitionDate || asset.acquisitionDate,
      /**
       * 🔴 자산 단위 실지 취득가액·예전 필요경비 칸 — **동반 ④와 같은 소스**(100% 기준 입력 × r).
       * 종전에는 지분 페이로드에 이 칸이 없어 실가 분기가 필요경비 NaN(500)·분리 OFF 취득가액 0이 됐다
       * (계획서 `docs/00-pm/gb-parts-actual-acq-exp.plan.md` §1).
       */
      acquisitionPrice: applyRatio(fixedAcquisitionPriceRaw(asset) ?? 0, ratio),
      expenses: applyRatio(parseAmount(asset.directExpenses), ratio),
      // 자본적지출·양도비는 `valuation` 안에 있고 `applyShareScale`이 이미 × r 했다.
      valuation: scaled,
      ...(i > 0 ? { reductions: toEngineReductions(withAxisBCompensation(asset.reductions, primary), merged, axisBShareNoticeDate(primary)) } : {}),
      // 🔴 지분마다 싣는다 — 빠지면 route 5-0이 그 지분을 일반 양도로 계산한다(채무 전액이 양도차익, 취득가액 0). ⑫가 누락을 400으로 막는다.
      ...(isBurdenedGift ? { burdenedGiftInfo: buildBurdenedGiftInfo(merged, ratio, transferDate) } : {}),
      // 증여세 상당액은 지분마다 자기 입력값 그대로(Q-2 a) · 금액 3칸은 100% 기준 입력 × 지분율(최상위와 같은 leaf).
      ...(isBurdenedGift ? shareCarryover(merged, transferDate, ratio) : {}),
    });
  }
  return out;
}
