/**
 * 이월과세(증여) carryoverTaxation API 페이로드 빌드 헬퍼
 * transfer-tax-api.ts 800줄 정책에 따라 분리 (2026-05-04).
 */

import { parseAmount } from "@/lib/calc/number-parse";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
// ⚠️ `getOwnershipRatio`(transfer-tax-api-helpers)를 여기서 import하면 **순환 참조**다 —
//    helpers가 이 파일을 import한다(`transfer-tax-api-helpers.ts:12`). 그래서 ratio는 **인자**로 받고
//    스케일 함수만 엔진 유틸에서 직접 가져온다.
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { isOneHouseExemptionAsset } from "@/lib/calc/housing-like-asset";
import { parsePriorResidenceMonths } from "@/lib/calc/gift-household-payload";
import { partCarryover } from "./transfer-land-part-cause";
import { apportionGiftTax } from "@/lib/tax-engine/carryover-gift-tax-apportion";
import { carryoverPurchasedPartDebt } from "./carryover-gift-assumed-debt";
import { gbBgGiftTaxReturn, isGbBurdenedGift } from "./gb-bg-gift-tax-return";
import { gbBgGiftTaxNumerator } from "./gb-bg-gift-tax-return";
import { bgCarryoverForm } from "./bg-carryover-parts";
import type { CarryoverTaxationForm } from "@/lib/stores/calc-wizard-asset-carryover";
import { isRedevCarryoverDonorBasis } from "./redev-carryover-acq-mode";
import { landContributedOriginalApt } from "./redev-field-scope";
import { carryoverExpropriationFact } from "./carryover-expropriation-fact";
import { isUsageConversionActive } from "@/lib/stores/calc-wizard-asset-usage-conversion";

/**
 * buildCarryoverPayload 반환 타입.
 * carryoverTaxation 서브객체 + 최상위 TransferTaxInput override 필드.
 */
export interface CarryoverPayloadResult {
  /** carryoverTaxation 서브객체 */
  carryoverTaxation: object;
  /**
   * 최상위 TransferTaxInput에 spread할 override 필드.
   * "general" 환산 모드에서 standardPriceAtAcquisition/Transfer 주입에 사용.
   */
  topLevelOverrides: {
    standardPriceAtAcquisition?: number;
    standardPriceAtTransfer?: number;
    useEstimatedAcquisition?: boolean;
  };
}

/**
 * carryoverTaxation 서브객체 + 최상위 override 빌드 — acquisitionCause === "carryover_gift" 시만.
 *
 * 환산 모드별 처리:
 * - estimationMode === "general": donorStandardPriceAtAcquisition/Transfer를 최상위 standardPrice로 주입.
 *   엔진이 직접 기준시가 환산 공식을 적용 (§97 ① 1호 나목, 시행령 §163 ⑨).
 * - estimationMode === "phd": 기존 PHD(preHousingDisclosure) 경로 사용 — 최상위 override 없음.
 * - estimationMode === "apd": APD(preHousingDisclosure) 경로 사용 — 최상위 override 없음.
 * - useEstimatedAcquisition === false: donorAcquisitionPrice 직접 사용.
 *
 * 시행시기 가드: 양도일 < 2024-01-01 이면 donorCapitalExpenditure = 0 처리.
 *
 * ## 지분(공유) 모드 — `ownershipRatio` (A-10 / V-1)
 *
 * 화면은 「지분 모드 — 모든 금액을 **100% 기준**으로 입력하세요. 시스템이 지분율을 자동으로
 * 적용합니다」라고 **선언**한다(`components/calc/transfer/OwnershipRatioInput.tsx`). 종전에는
 * 이월과세 4필드만 그 계약 **밖**에 있어 같은 body 안에 100% 스케일과 지분 스케일이 섞였다 —
 * `transferPrice`는 × ratio 되는데 `giftDateValuation`(시나리오 B 취득가액)은 100% 그대로라
 * **양도차익이 음수**가 되고, 일괄(지분분할) 경로에서는 그 허수 차손이 다른 지분의 양도차익을
 * `lossOffsetFromSameGroup`으로 **잠식**했다(실측: 지분 1/2·수용배제 픽스처에서
 * primary `transferGain −100,000,000` → 공유자 지분 차손통산 100,000,000 · 결정세액
 * 99,460,000 → 34,785,000).
 *
 * 🔴 **스케일 대상은 3필드뿐이다** — `donorAcquisitionPrice` · `giftDateValuation` ·
 *    `donorCapitalExpenditure`. 셋 다 물건 전체 기준으로 관측되는 **금액**이다.
 *
 * 🔴 **`topLevelOverrides`의 기준시가 2필드는 절대 스케일하지 않는다.** 환산 산식
 *    (`양도가액 × 취득시 기준시가 ÷ 양도시 기준시가`)에서 분자·분모로 함께 나타나 약분되고,
 *    `ownershipRatio`가 이미 개산공제(영 §163⑥) base를 줄인다 — 기준시가까지 줄이면 **이중 축소**다.
 *    같은 규율이 `lib/calc/transfer-tax-api-gb-shares.ts`(`applyShareScale`)에도 명문화돼 있다.
 *
 * ⚠️ **`giftTaxAmount`(증여세 상당액)는 의도적으로 스케일하지 않는다 — 미결 사항이다.**
 *    영 §163의2②의 「증여세 산출세액 × (양도한 해당 자산가액 ÷ 증여세 과세가액)」은 사용자가
 *    **직접 산정해 넣는** 값이고(UI hint 동일 문구), 지분을 증여받았다면 그 값은 이미 지분 몫이다 —
 *    「100% 기준 증여세 상당액」이라는 관측 가능한 금액이 존재하지 않는다. 스케일하면 실제 납부한
 *    필요경비를 반감시키는 방향이라 **근거 없이 불리하게 적용**하는 것이 된다.
 *    ⇒ 현행(미스케일)을 유지한다. 바꾸려면 UI 안내 문구와 함께 결정할 것.
 */
/**
 * 이월과세 증여 사건 서브폼 — `buildCarryoverPayload`가 읽는 것. 호출부의 전송 게이트도 이 값으로 판단한다(같은 술어).
 * 부담부증여 일반건물은 **건물만** 이월과세여도 싣는다 — 사건은 건물 블록이다(`bgCarryoverForm` · 계획서 `gb-bg-part-carryover-calc.plan.md` §4.4).
 * 증여받은 파트는 `burdenedGiftInfo.carryoverDonorBasis.parts`가 따로 말한다.
 */
export function carryoverEventForm(asset: AssetForm): CarryoverTaxationForm | undefined {
  if (isGbBurdenedGift(asset)) return bgCarryoverForm(asset);
  return asset.acquisitionCause === "carryover_gift" ? asset.carryover : undefined;
}

export function buildCarryoverPayload(
  asset: AssetForm,
  transferDate: string,
  /** 공유 지분 비율 (단독 소유는 1.0). 호출부가 `getOwnershipRatio`로 이미 산출해 둔 값. */
  ownershipRatio: number,
  /** 함께 양도 둘째 이후 자산 — 범위 술어(`carryoverPurchasedPartScope`)가 파트 이월과세 잔재를 꺼진 것으로 읽는다. */
  opts?: {
    isNonPrimary?: boolean;
    /** 축 B 지분 카드 — 첫 카드의 사업인정고시일(`axisBShareNoticeDate`) */
    shareNoticeDate?: string;
  },
): CarryoverPayloadResult | undefined {
  const c = carryoverEventForm(asset);
  if (!c) return undefined;
  if (!c.giftRegistryDate || !c.donorAcquisitionDate) return undefined;

  /** 100% 기준 입력 → 지분 몫. 단독 소유(ratio ≥ 1)는 **원값 그대로**. */
  const scale = (n: number) => (ownershipRatio < 1 ? applyRatio(n, ownershipRatio) : n);

  const isAfter2024 = transferDate >= "2024-01-01";
  const rawCapex = parseAmount(c.donorCapitalExpenditure);
  const capex = isAfter2024 && rawCapex > 0 ? scale(rawCapex) : 0;
  const donorAcqPrice = scale(parseAmount(c.donorAcquisitionPrice));

  // "general" 환산 모드 — donorStandard* 필드를 최상위 standardPrice* 로 override.
  // 엔진이 useEstimatedAcquisition=true + standardPriceAtAcquisition/Transfer로 환산.
  // 🔴 지분 스케일 금지 (위 JSDoc) — 환산 산식에서 약분되고 개산공제 base와 이중 축소가 난다.
  //   재개발 이월과세 환산은 ⑤의 §166③ 칸으로 계산한다 — 증여자 기준시가는 엔진이 쓰지 않으니 싣지 않고, 환산 플래그만 켠다(환산 방식 칸은
  //   재개발에서 숨는다 — `redev-carryover-acq-mode.ts`). 컴패니언은 이월과세 자산의 환산 플래그를 이 덮어쓰기로만 싣는다.
  const redevSec166 = isRedevCarryoverDonorBasis(asset);
  const isGeneralEstimation = c.useEstimatedAcquisition && c.estimationMode === "general" && !redevSec166;
  const donorStdAtAcq = parseAmount(c.donorStandardPriceAtAcquisition);
  const donorStdAtTransfer = parseAmount(c.donorStandardPriceAtTransfer);

  const topLevelOverrides: CarryoverPayloadResult["topLevelOverrides"] = isGeneralEstimation
    ? {
        standardPriceAtAcquisition: donorStdAtAcq > 0 ? donorStdAtAcq : undefined,
        standardPriceAtTransfer: donorStdAtTransfer > 0 ? donorStdAtTransfer : undefined,
        // useEstimatedAcquisition은 최상위에서 true로 유지 (엔진 환산 트리거)
        useEstimatedAcquisition: true,
      }
    : redevSec166 && c.useEstimatedAcquisition
      ? { useEstimatedAcquisition: true }
      : {};

  const expropriation = carryoverExpropriationFact(asset, opts?.shareNoticeDate);
  const carryoverTaxation = {
    giftRegistryDate: c.giftRegistryDate,
    donorAcquisitionDate: c.donorAcquisitionDate,
    // 부담부증여는 당초 증여자 취득가액을 「당초 증여자」 블록(`carryoverDonorBasis`)으로 받는다 — 이 칸은 ⑤가 숨기고 엔진도 쓰지 않으니 남은 값을 싣지 않는다(Q-2 a · 일반건물 밖도 같다).
    donorAcquisitionPrice:
      !c.useEstimatedAcquisition && donorAcqPrice > 0 && asset.transferType !== "burdened_gift" ? donorAcqPrice : undefined,
    useEstimatedAcquisition: c.useEstimatedAcquisition,
    // ⚠️ 지분 미스케일 — 위 JSDoc의 미결 사항.
    // 일반건물 부담부증여는 화면이 신고서 금액(산출세액·과세가액)을 받는다 — 영 §163의2②로 상당액을 만든다(엔진 leaf).
    //   분자(2호 자산가액)만 지분 몫(× r)이고 산출세액·과세가액은 신고서 금액 그대로다(`transfer-tax-api-gb-carryover.ts` `GIFT_EVENT_SCALE`와 같다).
    //   짝이 다 차지 않으면 종전 상당액 칸 값을 쓴다(저장 이력 호환). 계획서 `gb-bg-carryover-gift-tax-input.plan.md` §4.1.
    //   둘 다 이월과세면 분자는 토지분 + 건물분이다(각각 × r — ⑧ `gbBgGiftTaxNumerator`와 같은 식 · 계획서 `gb-bg-carryover-gift-tax-part-limit.plan.md` Q-2 a · Q-3 b).
    giftTaxAmount: (() => {
      const ret = gbBgGiftTaxReturn(asset);
      if (!ret) return parseAmount(c.giftTaxAmount);
      // 분자 = 「증여세가 과세된 증여세 과세가액」 = 평가액 − 당초 증여 때 인수한 채무 × r(`gbBgGiftTaxNumerator` — ⑧과 같은 leaf · `carryover-gift-tax-numerator-net.plan.md`).
      return apportionGiftTax(ret, gbBgGiftTaxNumerator(asset));
    })(),
    donorCapitalExpenditure: capex > 0 ? capex : undefined,
    giftDateValuation: scale(parseAmount(c.giftDateValuation)),
    // 당초 증여 때 인수한 채무 부분(매입분) — 시나리오 A 조각 규칙의 입력. 범위 술어가 apply ∧ 토글 ON ∧ 채무 > 0일 때만 싣는다(⑤ 노출 · ⑧ 필수와 같은 술어).
    //   평가액과 같은 기준(지분 모드는 같은 지분율로 스케일 — r 불변). 일반건물·파트 이월과세·부담부증여의 토글은 이 키를 보내지 않는다(분자에서만 빼거나 ⑧이 막는다).
    giftAssumedDebt: (() => {
      const debt = carryoverPurchasedPartDebt(asset, opts);
      return debt > 0 ? scale(debt) : undefined;
    })(),
    // §97의2① 관계요건 — 미선택("")·미사망(false)은 전송하지 않는다(엔진 기본값과 동치).
    donorRelation: c.donorRelation || undefined,
    donorDeceased: c.donorDeceased || undefined,
    // D45 배우자 예외 사실 — ⑤가 배우자일 때만 묻는다. 관계가 바뀐 stale 값은 싣지 않는다(엔진도 관계를 본다).
    spouseGiftOneHouseAtGiftDate:
      c.donorRelation === "spouse" && c.spouseGiftOneHouseAtGiftDate ? true : undefined,
    // 결정 #33·#34·#38-2 — 증여자와 계속 같은 세대 사실. 묻는 조건은 ⑤·⑧과 같은 술어(`carryoverHouseholdFactVisible`)다:
    //   증여자가 사망하지 않은 주택이면 관계(배우자·직계존비속·그 외)와 무관하게 묻는다. 아니면 stale 값을 싣지 않는다(미답 "" = 미전송 = 미확인).
    ...carryoverHouseholdPayload(asset),
    // §97의2②1호 — 엔진이 고시일과 증여 등기접수일로 자동 판정한다. 아래 선택값은 옛 이력에만 있고 고시일이 없을 때만 쓰인다.
    ...(expropriation ? { expropriation } : {}),
    exclusionDeclared: {
      expropriationWithin2Years: c.exclusionDeclared.expropriationWithin2Years || undefined,
      // D45 · Q-3 — 옛 이력의 선언만(③이 옮긴 값). 새 폼에는 세우는 UI가 없다.
      legacyOneHouseExemptionDeclared:
        c.exclusionDeclared.legacyOneHouseExemptionDeclared || undefined,
      isFamilyBusinessInheritedAsset:
        c.exclusionDeclared.isFamilyBusinessInheritedAsset || undefined,
    },
  };

  return { carryoverTaxation, topLevelOverrides };
}

/**
 * ④ 이월과세(`carryover_gift`) 자산의 `acquisitionDate` — **증여 등기접수일** (수증자 취득시기: 소득세법 시행령 §162①5호 «증여를 받은 날», 등기접수일로 본다).
 *
 * 주 자산·컴패니언이 **같은 규칙**을 쓴다(2026-09-30 CP-5). 종전에는 주 자산만 이 fallback을 두고, 컴패니언은
 * 빈 값을 보내 ⑭가 **주 자산 취득일**로 대신 채웠다(다른 물건의 날짜). ⑧은 등기접수일을 필수로 요구한다.
 *
 * 🔑 **등기접수일만 읽는다**(2026-11-08 결정 · L21). 화면에 취득일 칸이 없는 이월과세 자산에 남아 있는 옛 `acquisitionDate`
 *    (매매로 입력했다가 취득원인을 바꾼 잔재)가 등기접수일을 이기지 않는다 — 읽는 쪽 정규화이며 폼 값은 쓰지 않는다.
 *    등기접수일이 비면 "" — ⑧(`validateCarryoverEventHead`)·⑫(`refineCarryoverTaxation`)가 막는다(잔재로 대신 채우지 않는다).
 *    예외 — 일반건물(`general_building`): 분리 ON이면 「건물 취득일」 칸이 화면에 있고 파트 취득일(`partAcquisitionDates`)도
 *    원시 `acquisitionDate`를 읽는 자체 경로라 종전대로 둔다(별건 — 보고서 «열린 질문»).
 */
export function carryoverAcquisitionDateFallback(asset: AssetForm): string {
  const giftRegistryDate = asset.carryover?.giftRegistryDate || "";
  // P2 C — 두 파트의 취득일은 증여 등기접수일 한 곳이다(엔진 S5 — 어긋나면 400). 화면에 취득일 칸이 없어 남은 `acquisitionDate` 잔재가 이기면 안 된다.
  // P4 B(건물만 이월과세 + 토지 매매)도 건물 취득일은 증여 등기접수일이다 — 매매 블록의 건물 날짜 칸은 읽기 전용(`normalizeBuildingCauseInputs`와 같은 값).
  if (partCarryover(asset).building) return giftRegistryDate;
  if (asset.assetKind === "general_building") return asset.acquisitionDate || giftRegistryDate;
  return giftRegistryDate;
}

/**
 * 양도 대표 자산의 **④ 취득일** — 본문 `acquisitionDate`·명부 양도 행·§155① 종전주택 취득일이 모두 이 한 값을 읽는다 (G4-3).
 *
 * 이월과세(`carryover_gift`)는 자산 카드에 취득일 칸이 없어 `acquisitionDate`가 비어 있거나 옛 잔재일 수 있다. 본문만 위 leaf를 쓰고 명부 양도
 * 행·§155① 인자가 원시값을 쓰면 ⑧을 통과한 입력을 ⑫가 400(`houses.0.acquisitionDate` Invalid ISO date)으로 막고, 양도 행만 고치면
 * §155① 도출(`!prev`)이 조용히 빠진다.
 *
 * 🔑 **이월과세의 값은 본문과 같다**(증여 등기접수일 — 위 leaf). 이월과세 주택이 §155①의 「종전의 주택을 취득한 날」을 증여일로 볼지
 *    증여자 취득일로 볼지는 결정 대기 축이라 여기서 정하지 않는다 — 수증자 취득일(등기접수일)만 정한다.
 */
export function primaryAcquisitionDateOf(asset: AssetForm | undefined): string | undefined {
  if (!asset) return undefined;
  return asset.acquisitionCause === "carryover_gift" ? carryoverAcquisitionDateFallback(asset) : asset.acquisitionDate;
}

/**
 * 「증여자와 증여일부터 양도일까지 계속 같은 세대」 질문을 **묻는가** — ⑤(위젯 노출)·⑧(필수)·④(전송)가 같은 술어를 쓴다.
 *
 * §154① 비과세 판정을 받는 주택(`isOneHouseExemptionAsset`)이고, 증여자가 사망하지 않았을 때.
 * **관계를 고르지 않았어도, 관계 「그 외」여도 묻는다**(결정 #34 조건: 관계 미선택이 질문을 건너뛰는 구멍이 되지 않게 · 결정 #38-2: 판정 메뉴처럼
 * 관계별 필수 질문). 사망은 질문 없이 통산 없이 계산하고 엔진이 확인 필요를 고지한다. 답이 없는 값(API 직접 호출·옛 이력)은 관계와 무관하게
 * 미확인이다 — 통산하지 않고, 통산하면 결론이 달라질 때만 확인 필요를 고지한다(`carryoverGiftHouseholdBasis`). 비주택은 이 사실이
 * 결론을 가르지 않아 묻지 않는다(§154① 판정을 받지 않는 입주권·분양권·토지는 미전송이어도 세액이 같다 — 실측).
 *
 * ⚠️ 관계 「그 외」는 §97의2① 이월과세 대상이 아니라 ⑧(`validateAssetAcquisition` (b-3a))이 「취득 원인을 증여로 변경」을 먼저 막는다 —
 *    이 필수 질문의 ⑧ 오류는 그 차단이 풀린 뒤(취득 원인 변경 후 일반 증여 칸의 같은 질문) 또는 직접 호출에서 닿는다.
 */
export function carryoverHouseholdFactVisible(
  asset: Pick<AssetForm, "assetKind" | "carryover">,
): boolean {
  const c = asset.carryover;
  // P5 — 파트 이월과세 C(통째)·B(건물만)도 묻는다: 건물(주택)을 증여받아 §97의2②2호 판정(1세대1주택 보유 통산·「취득 당시」 기준일)이 이 사실을 읽는다
  //   (엔진은 건물 파트 사건 사실로 `giftHouseholdBasis`를 만든다). 사건 서브폼이 `carryover`라 앵커·값이 자산 단위와 같다.
  //   A(토지만 — 호스트가 매매·신축)는 이 술어의 호출 맥락이 아니다(건물은 본인 취득 — P5-Q3). ⑤ 위젯·⑧ 필수·④ 전송이 이 술어 하나를 읽는다.
  return !!c && isOneHouseExemptionAsset(asset.assetKind) && !c.donorDeceased;
}

/**
 * 배우자 이월과세가 적용되면 증여 전 거주를 표2 거주기간별 공제율에도 더하는 자산인가 — 칸 도움말·⑧ 문구가 읽는다(엔진 `countsFromSpouseAcquisition`과 같은 범위).
 * 주택으로 보유한 기간이 증여 뒤에 시작하는 자산(비주택을 주택으로 용도변경 · 토지만 출자한 원조합원의 완공주택 · 승계조합원)은 더하지 않는다.
 */
export function spousePriorResidenceCountsInRate(asset: AssetForm): boolean {
  return asset.carryover?.donorRelation === "spouse" && !isUsageConversionActive(asset) && !landContributedOriginalApt(asset) && asset.redevIsSuccessorMember !== "yes";
}

/**
 * 이월과세 주택의 「주택 취득 당시」 기준일(YYYY-MM-DD) — Step4 조정대상지역 자동 판별의 기준일 (결정 #33 G4-1).
 *
 * 자산 카드에는 취득일 칸이 없어(`acquisitionDate`가 비어 있다) 종전에는 기준일이 비었다. 엔진은 증여자와 계속 같은 세대로 확인되면
 * 세대 보유 시작일, 아니면 증여일(`one-house/gift-household-basis.ts`)로 판정하므로 화면 자동 판별도 같은 날을 쓴다.
 * 세대 관계가 미확인(옛 이력)일 때 엔진은 증여자 취득일도 함께 보지만(주소가 있으면 코드 판정), 이 단일 기준일은 증여일이다.
 */
export function carryoverResidenceJudgmentDate(asset: Pick<AssetForm, "assetKind" | "carryover" | "acquisitionCause">): string | undefined {
  if (asset.acquisitionCause !== "carryover_gift" || !asset.carryover) return undefined;
  const c = asset.carryover;
  if (
    carryoverHouseholdFactVisible(asset) &&
    c.donorSameHousehold === "yes" &&
    c.donorHouseholdHoldingStartDate &&
    c.donorHouseholdHoldingStartDate >= c.donorAcquisitionDate &&
    c.donorHouseholdHoldingStartDate < c.giftRegistryDate
  )
    return c.donorHouseholdHoldingStartDate;
  return c.giftRegistryDate || undefined;
}

/** ④ 전송 조각 — 질문을 묻는 경우에만, 답한 값만. 「취득 당시」 표시·⑧도 같은 조각으로 엔진 basis를 만든다(`calcGiftHouseholdBasis`). */
export function carryoverHouseholdPayload(asset: AssetForm): {
  donorSameHouseholdContinuous?: boolean;
  donorHouseholdHoldingStartDate?: string;
  donorPriorHouseholdResidenceMonths?: number;
  donorRejoinedAfterDivorce?: boolean;
} {
  const c = asset.carryover;
  if (!c || !carryoverHouseholdFactVisible(asset) || c.donorSameHousehold === "") return {};
  if (c.donorSameHousehold === "no") return { donorSameHouseholdContinuous: false };
  // 결정 #38-6 — 재결합은 배우자 증여의 사실이다. 관계가 바뀌어 남은 값은 싣지 않는다(⑧도 같은 규칙으로 막는다).
  if (c.donorSameHousehold === "rejoined")
    return c.donorRelation === "spouse" ? { donorSameHouseholdContinuous: false, donorRejoinedAfterDivorce: true } : {};
  // 결정 #38-7 — 증여 전 동일세대 거주 개월은 「예」일 때만 싣는다. 비었거나 정수가 아니면(⑧이 막는다) 싣지 않는다 — 미답.
  const priorMonths = parsePriorResidenceMonths(c.donorPriorHouseholdResidenceMonths);
  return {
    donorSameHouseholdContinuous: true,
    ...(c.donorHouseholdHoldingStartDate ? { donorHouseholdHoldingStartDate: c.donorHouseholdHoldingStartDate } : {}),
    ...(priorMonths !== undefined && Number.isInteger(priorMonths) ? { donorPriorHouseholdResidenceMonths: priorMonths } : {}),
  };
}
