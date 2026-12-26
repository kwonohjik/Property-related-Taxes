/**
 * 겸용주택 **중과 배제 ① 요소**(영 §167의10①15호 · §167의3①13호) 판정 — `transfer-tax-mixed-use-exemption.ts`에서 800줄 정책으로 분리.
 *
 * 비과세 판정(`judgeMixedUseOneHouseExemption`)이 만든 주택 수·의제 판정 입력을 받아, 단건 `resolveSurchargeDeemedOneHouseDetail`과
 * 같은 순서·같은 술어(E-7)로 의제를 고른다: §89② 게이트(15호 주택 수로 다시 판정 — 단건과 같은 값) → §155①④⑤ → §155②③ →
 * 조특법 감면주택 → §155⑳ → §155⑥·⑧(#16) → §156의2·§156의3.
 */
import type { OneHouseSpecialRulesData } from "./schemas/rate-table.schema";
import type { DeemedOneHouseBasis } from "./types/multi-house-surcharge.types";
import type { MixedUseAssetInput } from "./types/transfer-mixed-use.types";
import { qualifiesUnavoidableOutsideCapital } from "./transfer-tax-exemption";
import {
  inheritedGeneralHouseSurchargeBasis,
  specialActHouseExclusionBasis,
  culturalOrUnavoidableDeemingBasis,
  type verifiedSpecialAct15Exclusions,
} from "./transfer-tax-house-exclusion-step";
import type { Article89Clause2Result } from "./transfer-tax-89-2-exclusion";
import { clause2BlocksSurchargeDeeming, clause2SurchargeDeemed } from "./transfer-tax-89-2-consequences";
import { resolveDeemedOneHouseBy155, temporaryTwoHouseRightClause } from "./one-house/merge-deeming";
import type { DeemedOneHouseReqInput } from "./one-house/merge-deeming";

export interface MixedUseSurchargeDeemed {
  /** 영 §167의10①15호 ① 요소 — §155①④⑤ 의제 또는 §155②③ 상속주택 경로. */
  surchargeDeemedOneHouseBy155: DeemedOneHouseBasis | undefined;
  /** `surchargeDeemedOneHouseBy155`의 표시용 근거 조문 — 조특법 감면주택 · §156의2·§156의3 경로(E-14a · E-7) */
  surchargeDeemedOneHouseSource: string | undefined;
  /** `surchargeDeemedOneHouseBy155`가 상속 제외에 기댄 ⑥·⑧ 2중첩인가 — 중과 상세 고지(#16) */
  surchargeDeemedRestsOnInheritedExclusion: boolean;
  /** SR1225-61 — 혼인 의제가 상속주택 제외 위에 섰는가(단건 `resolveSurchargeDeemedOneHouseDetail`과 같은 값) */
  surchargeMergeRestsOnInheritedExclusion: boolean;
  /** SR1225-45 — 의제가 재고주택을 뺀 주택 수로 섰는가(단건 `restsOnInventoryExclusion`과 같은 뜻) */
  surchargeDeemedRestsOnInventoryExclusion: boolean;
  /** 4호 슬롯 재판정 값 — `article155SpecialHouses` 미전달이면 undefined(route 값 유지) */
  surchargeUnavoidableOutsideCapitalSlot: boolean | undefined;
  /** 구 영 §167의11①1호 인용 범위 — §156의2③④·§156의3②③ 직접 경로(E-14f · 단건 `resolveSurchargeDeemedOneHouseDetail`과 같은 값) */
  rightDeemingCitedByOldClause1: boolean | undefined;
}

export function resolveMixedUseSurchargeDeemed(ctx: {
  isOneHousehold: boolean;
  /** 15호 ① 요소 주택 수(`surcharge15HouseCount`) */
  surcharge15Count: number;
  /** 제외 전 세대 주택 수(`householdHousingCountForExclusion`) */
  rawHouseCount: number;
  inheritedExcludedCount: number;
  /** 조특법(§99의4·§98의9·보유 감면주택·인구감소지역)으로 뺀 수 */
  specialActExcludedCount: number;
  verifiedSpecial: ReturnType<typeof verifiedSpecialAct15Exclusions>;
  transferDate: Date;
  /** §155①④⑤ 의제 — 비과세 축과 공유하는 판정(`resolveDeemedOneHouseBy155(deemedInput)`) */
  deemedOneHouseBy155: DeemedOneHouseBasis | undefined;
  deemedInput: DeemedOneHouseReqInput;
  rentalResidenceDeemed: boolean;
  special155Facts: MixedUseAssetInput["article155SpecialHouses"];
  /** §89② 판정을 15호 주택 수로 다시 한 값 — `article89Clause2Facts` 미전달이면 undefined */
  clause2ForSurcharge: Article89Clause2Result | undefined;
  oneHouseSpecialRules: OneHouseSpecialRulesData;
  /** SR1225-45 — 비과세 축이 뺀 재고주택 수(`resolveInventoryHouseExclusion`) */
  inventoryExcludedCount: number;
  /** SR1225-45 — 재고주택을 뺀 입력으로 비과세 축이 세운 §155①④⑤ 의제(`withInventoryExcluded` → `resolveDeemedOneHouseBy155`) */
  inventoryDeemedOneHouseBy155: DeemedOneHouseBasis | undefined;
  /** SR1225-45 — §89② 판정을 재고주택을 뺀 15호 주택 수 · 재고 행을 더한 제외 목록으로 다시 한 값(단건 두 번째 판정과 같은 입력). 재고가 없거나 세대 사실 미전달이면 undefined */
  inventoryClause2ForSurcharge: Article89Clause2Result | undefined;
}): MixedUseSurchargeDeemed {
  const { isOneHousehold, surcharge15Count, inheritedExcludedCount, transferDate, deemedInput } = ctx;
  const { special155Facts, clause2ForSurcharge } = ctx;
  /**
   * D2-S1 · D2-U1 — §155⑦ 농어촌주택 · §155⑥1호 문화유산 주택도 15호 「제155조 … 에 따라 … 1개의 주택을 소유하고 있는 것으로 보거나」의
   * 의제다(영 §167의3①13호도 같은 문언). 비과세 축 입력(`deemedInput`)은 ⑥·⑦을 싣지 않으므로(그 비과세는 `special155Basis`가 따로 판정)
   * 중과 ① 요소만 같은 선언을 실어 다시 판정한다 — 단건 `resolveSurchargeDeemedOneHouseDetail`의 `resolveDeemedOneHouseBy155`
   * (⑦을 ①보다 먼저 · ⑥·⑦+① 3주택 겹침 D3)와 같은 술어. D3는 비과세 축도 같은 선언으로 다시 판정한다
   * (D2-T1 · `judgeMixedUseOneHouseExemption`) — 두 축의 결론이 같다. ⑥ 단독(2주택)은 아래 `cultural155Deemed`가 맡는다.
   */
  const deemedOneHouseBy155 =
    special155Facts?.ruralHouse || special155Facts?.culturalHeritageHouse
      ? resolveDeemedOneHouseBy155(
          {
            ...deemedInput,
            ruralHouse: special155Facts.ruralHouse,
            culturalHeritageHouse: special155Facts.culturalHeritageHouse,
            culturalHeritageHouseId: special155Facts.culturalHeritageHouseId,
          },
          ctx.oneHouseSpecialRules,
        )
      : ctx.deemedOneHouseBy155;
  // E-14a — 확인된 조특법 감면주택 제외만으로 1주택(단건과 같은 술어). 상속 경로가 서면 쓰지 않는다.
  const specialDeemed = specialActHouseExclusionBasis({
    isOneHousehold,
    houseCount: surcharge15Count,
    inheritedExcludedCount,
    ...ctx.verifiedSpecial,
  });
  const surchargeBlocked = clause2ForSurcharge !== undefined && clause2BlocksSurchargeDeeming(clause2ForSurcharge);
  const inheritedDeemed = inheritedGeneralHouseSurchargeBasis({
    isOneHousehold,
    houseCount: surcharge15Count,
    inheritedExcludedCount,
    specialActExcludedCount: ctx.specialActExcludedCount,
    specialActVerified15Count: ctx.verifiedSpecial.specialActVerified15Count,
    transferDate,
  });
  // #16(G8-3) — 상속·조특법 제외로 2주택이 된 세대의 §155⑥·⑧ 의제. 단건과 같은 술어 · 비과세 축(`special155Basis`)과 같은 선언이다.
  const cultural155Deemed =
    deemedOneHouseBy155 === undefined && inheritedDeemed === undefined && specialDeemed === undefined && !ctx.rentalResidenceDeemed
      ? culturalOrUnavoidableDeemingBasis({
          isOneHousehold,
          houseCount: surcharge15Count,
          rawHouseCount: ctx.rawHouseCount,
          inheritedExcludedCount,
          specialActExcludedCount: ctx.specialActExcludedCount,
          transferDate,
          culturalHeritageHouse: special155Facts?.culturalHeritageHouse,
          culturalHeritageHouseId: special155Facts?.culturalHeritageHouseId,
          unavoidableOutsideCapitalHouse: special155Facts?.unavoidableOutsideCapitalHouse,
          knownHouseExclusionHouseIds: deemedInput.knownHouseExclusionHouseIds,
        })
      : undefined;
  const rightDeemed =
    deemedOneHouseBy155 === undefined && inheritedDeemed === undefined && specialDeemed === undefined && !ctx.rentalResidenceDeemed && cultural155Deemed === undefined && clause2ForSurcharge
      ? clause2SurchargeDeemed(clause2ForSurcharge)
      : undefined;

  const firstDeemed = surchargeBlocked
    ? undefined
    : (deemedOneHouseBy155 ?? inheritedDeemed ?? specialDeemed?.basis ?? (ctx.rentalResidenceDeemed ? "long_term_rental_residence" : undefined) ?? cultural155Deemed ?? rightDeemed?.basis);
  /**
   * SR1225-45 — 지금 입력으로 서지 않으면(§89② 게이트에 막힌 경우 포함) 재고주택을 뺀 주택 수(비과세 축과 같은 제외 목록)로 §89② 게이트 → §155①④⑤ ·
   * §155②③ · 조특법 · §156의2·§156의3 경로를 다시 본다(단건 `resolveSurchargeDeemedOneHouseDetail` 두 번째 판정과 같은 규칙 · 사용자 결정 Q-25 (가)).
   * 겸용 ⑳은 재고를 비과세에도 반영하지 않아(`transfer-tax-mixed-use-rental-residence.ts`) 열지 않는다. 중과 주택 수는 그대로다.
   */
  const inventoryDeemed =
    firstDeemed === undefined && ctx.inventoryExcludedCount > 0 ? inventorySecondDeemed(ctx, Math.max(surcharge15Count - ctx.inventoryExcludedCount, 0)) : undefined;

  return {
    // E-14d — §155②③(상속주택 + 일반주택)은 주택 수가 1로 줄어 §155①④⑤ 의제 분기에 걸리지 않는다
    //   ⇒ 단건(`resolveSurchargeDeemedOneHouse`)과 같은 술어로 경로를 연다.
    surchargeDeemedOneHouseBy155: firstDeemed ?? inventoryDeemed?.basis,
    surchargeDeemedRestsOnInventoryExclusion: inventoryDeemed !== undefined, // SR1225-45
    // ⑦도 상속 제외 위에 서면 같은 2중첩 고지(단건 `restsOnInherited && deemed === "rural_house"`)
    surchargeDeemedRestsOnInheritedExclusion:
      !surchargeBlocked && (cultural155Deemed !== undefined || deemedOneHouseBy155 === "rural_house") && inheritedExcludedCount > 0,
    surchargeMergeRestsOnInheritedExclusion: !surchargeBlocked && deemedOneHouseBy155 === "marriage_merge" && inheritedExcludedCount > 0,
    // #16 — 영 §167의10①4호 슬롯의 주택 수는 ① 요소와 같은 제외 후 값이다(route가 원시 수로 만든 boolean을 대체한다).
    surchargeUnavoidableOutsideCapitalSlot:
      special155Facts?.unavoidableOutsideCapitalHouse && isOneHousehold
        ? qualifiesUnavoidableOutsideCapital({
            householdHousingCount: surcharge15Count,
            inheritedHouseExclusionCount: inheritedExcludedCount,
            transferDate,
            unavoidableOutsideCapitalHouse: special155Facts.unavoidableOutsideCapitalHouse,
            knownHouseExclusionHouseIds: deemedInput.knownHouseExclusionHouseIds,
          })
        : undefined,
    // E-14a · E-7 — 조특법 · §156의2·§156의3 경로의 근거 조문(표시용). 다른 경로는 없다.
    //   SR1225-04 — §155①이 권리 취득 타이밍(§156의2③·④)으로 섰으면 그 조문.
    surchargeDeemedOneHouseSource:
      firstDeemed === undefined
        ? inventoryDeemed?.source
        : deemedOneHouseBy155 !== undefined || inheritedDeemed !== undefined
          ? temporaryTwoHouseRightClause(deemedOneHouseBy155, deemedInput, ctx.oneHouseSpecialRules)
          : (specialDeemed?.source ?? rightDeemed?.source),
    rightDeemingCitedByOldClause1: firstDeemed === undefined ? inventoryDeemed?.citedByOldClause1 : rightDeemed?.citedByOldClause1,
  };
}

/** SR1225-45 두 번째 판정 — 재고주택을 뺀 주택 수(`inventoryCount`)와 그 §89② 판정(`inventoryClause2ForSurcharge`)으로 고른 의제. */
function inventorySecondDeemed(
  ctx: Parameters<typeof resolveMixedUseSurchargeDeemed>[0],
  inventoryCount: number,
): { basis: DeemedOneHouseBasis; source?: string; citedByOldClause1?: boolean } | undefined {
  const { isOneHousehold, inheritedExcludedCount, transferDate, inventoryClause2ForSurcharge: clause2 } = ctx;
  if (clause2 !== undefined && clause2BlocksSurchargeDeeming(clause2)) return undefined;
  const merge155 =
    ctx.inventoryDeemedOneHouseBy155 ??
    inheritedGeneralHouseSurchargeBasis({
      isOneHousehold,
      houseCount: inventoryCount,
      inheritedExcludedCount,
      specialActExcludedCount: ctx.specialActExcludedCount,
      specialActVerified15Count: ctx.verifiedSpecial.specialActVerified15Count,
      transferDate,
    });
  if (merge155) {
    return { basis: merge155, source: temporaryTwoHouseRightClause(ctx.inventoryDeemedOneHouseBy155, ctx.deemedInput, ctx.oneHouseSpecialRules) };
  }
  const special = specialActHouseExclusionBasis({ isOneHousehold, houseCount: inventoryCount, inheritedExcludedCount, ...ctx.verifiedSpecial });
  if (special) return special;
  // A2-V2 — 단건 두 번째 판정처럼 §156의2·§156의3 예외 충족(`house_with_*_right`)도 잇는다.
  return clause2 ? clause2SurchargeDeemed(clause2) : undefined;
}
