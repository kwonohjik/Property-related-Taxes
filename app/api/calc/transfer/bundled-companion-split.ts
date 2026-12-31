/**
 * 컴패니언 주택부수토지 **배율 초과 분리** (영 §167의5) — 판정 + 두 자산 조립.
 *
 * `bundled-split-helpers.ts`에서 분리 (800줄 정책, 2026-08-23).
 * 함수 로직은 그대로 옮겼고, 이 파일이 다루는 관심사는 **한 필지를 면적 한도로 쪼개는 것** 하나다.
 *
 * ## 법령 (배분 키)
 *
 * 영 §167의5는 「정착면적 × 배율로 산정한 면적 **이내**의 토지」라는 **면적 범위 정의**일 뿐
 * 안분 명문이 없다. 법 §100② 후문의 「공통되는 취득가액과 양도비용」 안분은 **토지·건물 축 +
 * 가액 구분 불분명**이 요건이라 이 축(한 필지를 면적으로 나눔)에 직접 미치지 않는다.
 * ⇒ 배분 키는 **면적 비율**이고, 형제 경로(겸용주택 `calcExcessLandRatio`)가 이미 같은 규칙이다.
 * 조심 2024서2826도 647㎡ 중 222.83㎡에 초과분 세율을 적용해 면적 기준 분리를 전제한다.
 */

import type { TransferTaxItemInput } from "@/lib/tax-engine/transfer-tax-aggregate";
import { resolveCompanionLandRate } from "@/lib/tax-engine/appurtenant-land-rate";
import { appurtenantCardLimitShare } from "@/lib/tax-engine/appurtenant-land-rate";

// ─── 타입 ───────────────────────────────────────────────────────

/** split 판정에 필요한 companion 정보 요약 */
export interface CompanionSplitContext {
  assetId: string;
  assetLabel: string;
  assetKind: "housing" | "land" | "building";
  areaM2?: number;
  /** 토지 성질 명시 입력 — "appurtenant_to_housing"일 때만 split 진입 */
  landNature?: "appurtenant_to_housing" | "non_appurtenant";
}

/** split 판정에 필요한 primary 컨텍스트 */
export interface PrimarySplitContext {
  acquisitionCause?: string;
  buildingFootprintArea?: number;
  isUrbanArea?: boolean;
  appurtenantLandZone?:
    | "metropolitan_residential"
    | "non_metropolitan_or_green"
    | "non_urban";
  holdingMonths: number;
  propertyType: TransferTaxItemInput["propertyType"];
  bundledSaleMode?: "actual" | "apportioned";
  /**
   * #17 후속(K1) — 배율 한도(정착면적 × 배율)를 **주택 카드와 부수토지 카드가 함께 쓴다.** `appurtenantLimitShareOf` 참조.
   * 주 자산 주택 카드가 스스로 들고 있는 토지 면적(㎡). 없으면 0으로 본다(종전 — 카드 단독 판정).
   */
  houseLandAreaM2?: number;
  /** 같은 묶음의 부수토지 카드(분리 진입 조건 충족분) 면적 합계(㎡). 없으면 이 카드 면적만으로 본다. */
  appurtenantCardsAreaM2?: number;
}

/**
 * #17 후속(K1) — 한도 공유 입력. 주택 카드 토지는 주 자산이 토지를 본인 소유로 든 주택(`building_only`가 아님 — 토지만 본인 포함)일 때 센다
 * (엔진이 그 카드의 배율 초과 면적을 같은 `acquisitionArea`로 재는 범위 — `housingExcessAreaOfInput` · #2645 D-2 이후 토지만 본인도 초과분을 분리한다). 엔진이 그 초과분을 **분리하는지**(`housingExcessSplitAppliesToInput`)는
 * 보지 않는다 — `resolveCompanionSplit` 주석 «분리 범위 밖» 참조. 화면 배지는 같은 사실을 폼에서 읽는다(`appurtenantLimitShareOfAssets`).
 */
export function appurtenantLimitShareOf(
  primary: Pick<TransferTaxItemInput, "propertyType" | "selfOwns" | "acquisitionArea">,
  companions: ReadonlyArray<Pick<CompanionSplitContext, "areaM2" | "landNature"> & { assetKind: string }>,
): Pick<PrimarySplitContext, "houseLandAreaM2" | "appurtenantCardsAreaM2"> {
  return {
    houseLandAreaM2:
      // SR1225-28 — 재개발 완공 아파트도 주택 카드 토지로 센다(⑧ `appurtenantLimitShareOfAssets`와 같은 범위)
      (primary.propertyType === "housing" || primary.propertyType === "redevelopment_apt") && primary.selfOwns !== "building_only"
        ? primary.acquisitionArea
        : undefined,
    appurtenantCardsAreaM2: companions.reduce(
      (sum, c) =>
        c.assetKind === "land" &&
        c.landNature === "appurtenant_to_housing" &&
        (c.areaM2 ?? 0) > 0
          ? sum + c.areaM2!
          : sum,
      0,
    ),
  };
}

/**
 * split 불필요.
 * `withinLimit: true` — 배율 판정이 **가능했고** 초과분이 없다(카드 전체가 주택부수토지).
 * 판정 자체가 불가능했으면(면적·정착면적 없음 등) undefined — F-13 단위에 넣지 않는다.
 */
export type CompanionSplitNotApplied = { applied: false; withinLimit?: true };

/** split 필요 — 비율 포함 */
export type CompanionSplitApplied = {
  applied: true;
  limitArea: number;
  excessArea: number;
  /** 한도 내(부수토지) 비율 (0~1) */
  appurtenantRatio: number;
  /** 한도 초과 비율 (0~1) */
  excessRatio: number;
};

/** split 결과 — applied=false면 split 불필요 */
export type CompanionSplitResult = CompanionSplitNotApplied | CompanionSplitApplied;

// ─── 함수 ───────────────────────────────────────────────────────

/**
 * companion을 한도 내/초과로 분리할지 판정하고 비율을 반환.
 */
export function resolveCompanionSplit(
  companion: CompanionSplitContext,
  primary: PrimarySplitContext,
  /** 양도일 — 영 §167의5 배율 경과조치(2022.1.1., 부칙 §39) 판정용. */
  transferDate?: Date,
): CompanionSplitResult {
  // split 진입 조건:
  //   1. companion이 토지이고 landNature === "appurtenant_to_housing" (명시적 부수토지 선언)
  //   2. 면적 확인 가능 (areaM2 > 0)
  // ※ 토지 세율 수동 지정(manualHoldingPeriodOverride)은 진입 조건이 아니다 — 지정은 §104① 세율 축만 정하고(분리된 한도 내 몫에만
  //   실린다), 배율 분리·한도 공유·1세대1주택 비과세 단위(영 §154⑦, §89①3호)는 지정과 무관하다.
  // 이전 조건 "acquisitionCause === newConstruction"은 landNature 명시 입력으로 대체됨.
  if (
    companion.assetKind !== "land" ||
    companion.landNature !== "appurtenant_to_housing" ||
    !companion.areaM2 ||
    companion.areaM2 <= 0
  ) {
    return { applied: false };
  }

  const resolution = resolveCompanionLandRate(
    /**
     * 🔴 `landNature`를 **반드시 넘긴다.** 수신부(`appurtenant-land-rate.ts`)는 이 필드가
     *    `"appurtenant_to_housing"`이 아니면 즉시 `applied:false`를 반환한다. 위 진입 가드가
     *    같은 값을 이미 확인해 놓고도 여기서 빠뜨려, `resolveCompanionSplit`이 **항상**
     *    `{applied:false}`가 되고 `splitCompanionIntoTwo`가 한 번도 실행되지 않았다
     *    (배율 초과분에 주택 세율이 그대로 붙었다 — 실측 48,200,001원 과대).
     *    엔진 쪽 호출부(`transfer-tax-rate-calc.ts`)는 처음부터 넘기고 있었다.
     */
    { assetKind: "land", area: companion.areaM2, landNature: companion.landNature },
    {
      propertyType: primary.propertyType,
      holdingMonths: primary.holdingMonths,
      buildingFootprintArea: primary.buildingFootprintArea,
      isUrbanArea: primary.isUrbanArea,
      appurtenantLandZone: primary.appurtenantLandZone,
      bundledSaleMode: primary.bundledSaleMode,
    },
    transferDate,
  );

  if (!resolution.applied) return { applied: false };
  // 정착면적 미입력 fallback(한도 없음 — `resolveCompanionLandRate`가 전량 부수토지로 본다)은 종전과 같다.
  if (resolution.limitArea === undefined) return { applied: false, withinLimit: true };

  /**
   * #17 후속(K1) — 한도를 **주택 카드 토지가 먼저 쓰고**, 남은 한도를 부수토지 카드들이 **면적 비율**로 나눈다.
   *
   * 영 §154⑦·§167의5·§168의12는 «정착면적 × 배율 이내»라는 면적 범위만 정할 뿐 여러 필지 사이의 소진 순서·안분 명문이 없다.
   * 종전에는 카드마다 한도 전체를 따로 재어 한도가 이중으로 쓰였다(주택 카드 500㎡ · 부수토지 카드 100㎡ · 한도 300㎡ → 주택 카드 초과
   * 200㎡ 분리 + 부수토지 카드 100㎡ «배율 이내» — 합계 초과 300㎡ 중 200㎡만 과세). 주택 카드의 초과 면적은 엔진이 그 카드의 토지 면적만으로
   * 잰다(#17 `housingExcessAreaOfInput`) — 그 판정을 바꾸지 않고 남은 한도만 부수토지 카드에 준다. 부수토지 카드끼리는 단건 분리
   * 경로와 같은 면적 비율 규칙이다(파일 헤더 «배분 키»). 산식은 화면 배지와 같은 leaf다(`appurtenantCardLimitShare`).
   * 주택 카드가 분리 범위 안이고 땅값·취득일이 필지마다 같으면 결과는 전체를 한 필지로 본 단건 분리와 같다(parity).
   *
   * ⚠️ **분리 범위 밖**(`housingExcessSplitAppliesToInput` false — 2005-04-30 전 취득·상속·증여·지분·부담부증여·신축·§164⑨ 환산 등)이면
   * 엔진은 주택 카드의 초과분을 **분리하지 못하고** 고지만 낸다(«초과분 미분리(과소 가능)» — 초과분은 비사업용 토지라고 함께 말한다).
   * 그래도 여기서는 한도를 주택 카드 토지에서 먼저 뺀다 — 부수토지 카드는 제 금액을 따로 들고 있어 초과분을 가를 수 있고, 초과분은 법상
   * 비사업용 토지다(소득세법 §104의3①5호, F-13 Q-2). 그래서 이 모집단에서는 단건(한 필지 — 전액 미분리 · 비과세)과 일괄(카드만 초과분
   * 과세)이 **일부러 다르다** — 단건이 입력 경로 부재로 과소인 것이지 일괄이 과대인 것이 아니다(anchor `dec17-companion-shared-limit` «분리 범위 밖»).
   */
  const companionArea = companion.areaM2;
  const { limitArea, excessArea } = appurtenantCardLimitShare(resolution.limitArea, companionArea, primary);
  if (excessArea <= 0) return { applied: false, withinLimit: true };
  const totalArea = companionArea;

  // 비율은 정밀 부동소수로 유지, 금액 안분 시에만 floor 적용
  const excessRatio = excessArea / totalArea;
  const appurtenantRatio = limitArea / totalArea;

  return { applied: true, limitArea, excessArea, appurtenantRatio, excessRatio };
}

type CarryoverIn = TransferTaxItemInput["carryoverTaxation"];

/**
 * 배우자등 이월과세(§97의2) 서브객체 안분 — **금액 4필드만** 나누고 나머지는 복제한다.
 *
 * ## 🔑 지분(공유) 축과 규칙이 반대다 — 헷갈리면 조용히 틀린다
 *
 * 지분 축(`lib/calc/transfer-tax-api-carryover.ts` · `-gb-carryover.ts`)에서
 * `giftTaxAmount`는 **미스케일**이다. 사용자가 「실제 증여받은 지분 기준」 금액을 넣기 때문에
 * 「100% 기준 증여세 상당액」이라는 관측 가능한 금액이 존재하지 않는다.
 *
 * 여기는 **하나의 자산을 둘로 쪼개는** 축이다. 증여받은 것은 토지 1필지 하나이고 그 위의
 * 증여세 상당액도 하나다 — 양쪽에 전액을 실으면 **입력의 2배**가 된다.
 * ⇒ 이 축에서는 `giftTaxAmount`를 **포함해** 모든 금액이 나뉜다.
 *
 * 🔴 **`donorStandardPriceAtAcquisition`(기준시가)은 나누지 않는다.** 환산 산식
 *    `양도가액 × 취득시 기준시가 ÷ 양도시 기준시가`에서 분모(양도시 기준시가)가 물건 전체
 *    기준이라 분자만 줄이면 **× ratio가 두 번** 걸린다(`transferPrice`가 이미 나뉘었다).
 *    같은 규율이 지분 축 분류표에도 명문화돼 있다.
 *
 * 실측(수정 전): 취득가액 100,000,000·증여세 20,000,000이 양쪽에 전액 복제되어
 * 양도차익 합이 380,000,000 → 260,000,000으로 소실, 결정세액 **37,800,000원 과소**.
 */
function splitCarryover(
  ct: CarryoverIn,
  excessRatio: number,
): { appurtenant: CarryoverIn; excess: CarryoverIn } {
  if (!ct) return { appurtenant: undefined, excess: undefined };
  const cut = (total: number | undefined) => {
    if (total === undefined) return { appurtenant: undefined, excess: undefined };
    const excess = Math.floor(total * excessRatio);
    return { appurtenant: total - excess, excess };
  };
  const acq = cut(ct.donorAcquisitionPrice);
  const capex = cut(ct.donorCapitalExpenditure);
  const giftTax = cut(ct.giftTaxAmount);
  const giftVal = cut(ct.giftDateValuation);
  return {
    appurtenant: {
      ...ct,
      donorAcquisitionPrice: acq.appurtenant,
      donorCapitalExpenditure: capex.appurtenant,
      giftTaxAmount: giftTax.appurtenant ?? 0,
      giftDateValuation: giftVal.appurtenant ?? 0,
    },
    excess: {
      ...ct,
      donorAcquisitionPrice: acq.excess,
      donorCapitalExpenditure: capex.excess,
      giftTaxAmount: giftTax.excess ?? 0,
      giftDateValuation: giftVal.excess ?? 0,
    },
  };
}

/**
 * companion 엔진 입력 기반(base)과 split 결과를 받아
 * [appurtenant, excess] 두 TransferTaxItemInput을 반환.
 *
 * 금액 안분 (Math.floor — 정수 보존, Math.round 금지):
 *   excess 몫 = Math.floor(전체 × excessRatio)
 *   appurtenant 몫 = 전체 - excess 몫 (나머지 귀속)
 *
 * ⚠️ **`{...base}`가 여기서 명시적으로 나누지 않은 모든 필드를 양쪽에 복제한다.**
 *    금액·면적 필드를 새로 추가할 때는 **반드시 안분 여부를 판정**할 것 — 복제하면 2배가 된다.
 *    나누는 것: 양도가액·취득가액·감정가액·매매사례가액·필요경비·자본적지출·양도비·양도면적·공매가액·이월과세 4필드 ·
 *    의제취득일 전 매수 ② 실가(`preDeemedPurchase.actualPrice` — ①(카드 환산)과 같은 축으로 비교된다, 영 §176조의2④).
 *    복제가 정답인 것: 기준시가(환산 산식에서 약분) · ㎡당 단가 · 물건-수준 총액
 *    (`totalPropertyTransferPrice`) · 일자·플래그·감면 요건.
 *    ⚠️ 기준시가 복제는 환산 비율에만 맞다 — 개산공제(소령 §163⑥ 「취득당시 … 개별공시지가 × 3/100」)는 약분되지 않으므로
 *       엔진이 한 필지 공제액을 카드 몫으로 나눈다. 상속·증여 취득가액(§163⑨ `inheritedAcquisition`·`pre1990Land`)도 자산 전체
 *       값으로 두고 엔진이 ①②③을 자산 전체로 고른 뒤 나눈다 — 그 몫이 `areaSplitShare`다(계획서
 *       split-pre-deemed-inherited-land-double-deduction.plan.md Q-2 (a)). route에서 ①·③만 나누면 ②(§164④ — 필지 면적으로 산정)와
 *       축이 어긋나 채택이 뒤집힌다(§2.3 실측).
 */
export function splitCompanionIntoTwo(
  base: TransferTaxItemInput,
  split: CompanionSplitApplied,
  primaryCtx: NonNullable<TransferTaxItemInput["primaryContextForCompanionRate"]>,
): [TransferTaxItemInput, TransferTaxItemInput] | [TransferTaxItemInput] {
  const { excessRatio, limitArea } = split;

  // 금액 안분 헬퍼 — floor 적용, 나머지는 appurtenant에 귀속
  function splitAmount(total: number): { appurtenant: number; excess: number } {
    const excess = Math.floor(total * excessRatio);
    return { appurtenant: total - excess, excess };
  }

  const xferSplit = splitAmount(base.transferPrice);
  const acqSplit = splitAmount(base.acquisitionPrice);
  const expSplit = splitAmount(base.expenses ?? 0);
  const capexSplit = splitAmount(base.capitalExpenditure ?? 0);
  const texpSplit = splitAmount(base.transferExpense ?? 0);
  // §97③ 감가상각비도 취득가액과 같은 비율로 쪼갠다 — 복제하면 부수토지·초과분 양쪽에서 이중 공제된다.
  const depSplit = splitAmount(base.depreciationAmount ?? 0);
  const areaSplit = splitAmount(base.transferArea ?? 0);
  const auctionSplit = splitAmount(base.auctionPrice ?? 0);
  const appraisalSplit = splitAmount(base.appraisalValue ?? 0);
  const salesCaseSplit = splitAmount(base.similarSalesValue ?? 0);
  const pdActualSplit = splitAmount(base.preDeemedPurchase?.actualPrice ?? 0);
  const ctSplit = splitCarryover(base.carryoverTaxation, excessRatio);
  const totalAreaM2 = limitArea + split.excessArea;
  // 상속·증여 취득가액 ①②③·개산공제는 엔진이 자산 전체로 정한 뒤 이 몫으로 나눈다(`areaSplitShareOf`). 한도 내 카드가 없으면(전부 초과) 싣지 않는다.
  const shareOf = (part: "appurtenant" | "excess", cardAreaM2: number) =>
    limitArea > 0 ? { areaSplitShare: { excessRatio, part, cardAreaM2, totalAreaM2 } } : {};
  const pdOf = (actualPrice: number) =>
    base.preDeemedPurchase && base.preDeemedPurchase.actualPrice !== undefined ? { ...base.preDeemedPurchase, actualPrice } : base.preDeemedPurchase;

  // 자산 A: 부수토지 한도 내 — primaryContextForCompanionRate 유지 (70% 적용)
  const appurtenant: TransferTaxItemInput = {
    ...base,
    propertyId: `${base.propertyId}__appurtenant`,
    propertyLabel: `${base.propertyLabel}(부수토지 한도 내)`,
    transferPrice: xferSplit.appurtenant,
    acquisitionPrice: acqSplit.appurtenant,
    expenses: expSplit.appurtenant,
    capitalExpenditure: capexSplit.appurtenant > 0 ? capexSplit.appurtenant : undefined,
    transferExpense: texpSplit.appurtenant > 0 ? texpSplit.appurtenant : undefined,
    depreciationAmount: depSplit.appurtenant > 0 ? depSplit.appurtenant : undefined,
    // §164⑨ 수용 환산의 승수·공매가액 — 금액·면적이라 나눈다(복제하면 2배).
    transferArea: base.transferArea === undefined ? undefined : areaSplit.appurtenant,
    auctionPrice: base.auctionPrice === undefined ? undefined : auctionSplit.appurtenant,
    appraisalValue: base.appraisalValue === undefined ? undefined : appraisalSplit.appurtenant,
    similarSalesValue: base.similarSalesValue === undefined ? undefined : salesCaseSplit.appurtenant,
    preDeemedPurchase: pdOf(pdActualSplit.appurtenant),
    carryoverTaxation: ctSplit.appurtenant,
    ...shareOf("appurtenant", limitArea),
    acquisitionArea: limitArea,
    // F-13 — 배율 이내 카드는 짝 주택과 「1세대1주택 단위」를 이룬다(§89①3호 주택부수토지).
    oneHouseUnitRole: "appurtenant_land",
    // 부수토지 → 주택 세율(70%) 자동 적용을 위해 primaryCtx 그대로 유지
    primaryContextForCompanionRate: primaryCtx,
  };

  // 자산 B: 한도 초과 — primaryContextForCompanionRate 제거 (토지 본래 보유기간 적용)
  //   영 §167의5 한도 초과분은 주택부수토지가 아니다 → 토지 본래 보유기간 기준 §104① 적용.
  //   초과분은 「소득세법」 §104의3①5호(위임 영 §168의12 — 「주택부속토지 중 … 배율을 곱하여 산정한
  //   면적을 초과하는 토지」)로 **비사업용 토지**다. 초과 상태는 보유기간 내내 같으므로 기간요건(영 §168의6)도
  //   충족된다고 본다(F-13 Q-2, 2026-09-19 사용자 결정 — 종전에는 사용자 입력값을 그대로 상속했다).
  //   비과세 대상 밖이다(§89①3호) — `appurtenant_excess`로 표시해 1세대1주택 단위의 **비과세·표2에서는 빼되 12억 판정·안분
  //   분모의 합계액에는 넣는다**(#18 — 법문 괄호 「주택 및 이에 딸린 토지의 양도 당시 실지거래가액의 합계액」).
  const excess: TransferTaxItemInput = {
    ...base,
    propertyId: `${base.propertyId}__excess`,
    propertyLabel: `${base.propertyLabel}(한도 초과)`,
    transferPrice: xferSplit.excess,
    acquisitionPrice: acqSplit.excess,
    expenses: expSplit.excess,
    capitalExpenditure: capexSplit.excess > 0 ? capexSplit.excess : undefined,
    transferExpense: texpSplit.excess > 0 ? texpSplit.excess : undefined,
    depreciationAmount: depSplit.excess > 0 ? depSplit.excess : undefined,
    transferArea: base.transferArea === undefined ? undefined : areaSplit.excess,
    auctionPrice: base.auctionPrice === undefined ? undefined : auctionSplit.excess,
    appraisalValue: base.appraisalValue === undefined ? undefined : appraisalSplit.excess,
    similarSalesValue: base.similarSalesValue === undefined ? undefined : salesCaseSplit.excess,
    preDeemedPurchase: pdOf(pdActualSplit.excess),
    carryoverTaxation: ctSplit.excess,
    ...shareOf("excess", split.excessArea),
    acquisitionArea: split.excessArea,
    // 한도 초과분은 주택 일체과세 배제 → primaryContext 없음
    primaryContextForCompanionRate: undefined,
    isNonBusinessLand: true,
    oneHouseUnitRole: "appurtenant_excess",
    // 수동 오버라이드도 없음 (본래 보유기간 기준 세율 자동 적용)
    manualHoldingPeriodOverride: undefined,
  };

  // #17 후속(K1) — 한도를 주택 카드가 다 쓴 카드는 전부 초과분이다(값 0의 «한도 내» 카드를 만들지 않는다).
  return limitArea > 0 ? [appurtenant, excess] : [excess];
}
