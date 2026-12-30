/**
 * 겸용주택(§160① 단서) **엔진 입력 조립 — 단일 소스**.
 *
 * 「Zod 겸용 서브객체 + 폼-전역/자산-수준 값 → `MixedUseAssetInput`」이라는 규칙을 두 호출부가
 * 공유한다:
 *
 * | 호출부 | `mixedUse` 출처 |
 * |---|---|
 * | route 5-a-2 (단건 겸용) | `data.mixedUse` |
 * | 컴패니언 함께양도 (`bundled-split-helpers.ts`) | 그 컴패니언 자산의 `c.mixedUse` |
 *
 * 🔑 **승격한 이유가 안전장치다.** 이 조립은 **25필드이고 대부분 optional**이라 한 줄만 빠져도
 *    타입이 통과하고 세액이 조용히 틀린다(설계문서 `transfer-bundled-subengine-hosting.design.md`
 *    §9.3). 컴패니언 축을 열면서 **복제했다면 그 25필드를 손으로 옮기는 일**이 됐을 것이다 —
 *    F13·F15가 터진 것과 같은 실패 모드다. GB가 `buildGbPartCards`를 leaf로 승격한 것과 같은 층위.
 *
 * ⚠️ **Date 변환본을 받는다.** Zod 출력은 날짜가 string이라 raw를 넘기면 `addYears`·`>=` 비교가
 *    침묵 오작동한다. 어느 값이 변환본이어야 하는지는 각 필드 주석에 남겼다.
 */
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";
import type { TransferTaxInput } from "@/lib/tax-engine/types/transfer.types";
import type { mixedUseAssetSchema } from "@/lib/api/transfer-tax-schema-mixed-use";
import type { z } from "zod";
import { toDate } from "@/lib/api/date-coerce";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { qualifiesUnavoidableOutsideCapital } from "@/lib/tax-engine/transfer-tax-exemption-requirements";

/** Zod 겸용 서브객체 출력 — `transferTaxSchema.mixedUse` / `companionAssetSchema.mixedUse` 공통. */
export type MixedUseZodPayload = z.infer<typeof mixedUseAssetSchema>;

/**
 * 조립에 필요한 값 전부. **명시 필드로 열거해** 호출부가 하나라도 빠뜨리면 컴파일 실패가 되게 한다
 * (optional 필드를 `?`로 두지 않는 이유 — `undefined`를 넘기는 것과 «안 넘기는 것»을 구분해야
 * 「조용한 누락」이 성립하지 않는다).
 */
export interface MixedUseAssetInputSources {
  /** ⑫ 겸용 서브객체 (Zod 출력 그대로). */
  mixedUse: MixedUseZodPayload;

  // ── 자산-수준 ──────────────────────────────────────────────
  /** 개산공제(영 §163⑥) base 축소. 컴패니언(단독 소유)은 1 또는 undefined. */
  ownershipRatio: number | undefined;
  /** §104③ 미등기양도자산. */
  isUnregistered: boolean | undefined;
  /**
   * **물건 전체(100%) 양도가액** — §89①3호 고가주택(12억) 판정·안분 분모(영 §156①·②).
   * 지분 양도에서만 값이 있다. 단독 소유면 `undefined`(= 양도가액이 곧 분모).
   */
  totalPropertyTransferPrice: number | undefined;
  /** ⚠️ `mapReductionsToEngine` 변환본 — raw 금지(§77① 「소급 2년」 비교가 침묵 오작동). */
  reductions: TransferTaxInput["reductions"];
  filingPenaltyDetails: TransferTaxInput["filingPenaltyDetails"];
  delayedPaymentDetails: TransferTaxInput["delayedPaymentDetails"];
  /** CB-05 §97 시리즈 시한 기준일 (Date 변환본). */
  assetContractDate: TransferTaxInput["assetContractDate"];
  /** 상속이면 피상속인 취득일(Date 변환본), 아니면 undefined — 「소득세법」 §104②1호 · 「조세특례제한법」 §77⑨. */
  decedentAcquisitionDate: TransferTaxInput["decedentAcquisitionDate"];
  /** 상속인이 아닌 수유자 — 겸용 엔진 §104②1호 통산 미적용 */
  nonHeirBequest?: TransferTaxInput["nonHeirBequest"];

  // ── 폼-전역 ────────────────────────────────────────────────
  /** 영 §154① 요건 판정. */
  wasRegulatedAtAcquisition: boolean | undefined;
  regionCode: TransferTaxInput["regionCode"];
  regionInDesignatedDistrict: TransferTaxInput["regionInDesignatedDistrict"];
  /** 토지 취득일 기준 조정대상지역 여부 — 나중 취득 부수토지 거주요건. */
  landWasRegulatedAtAcquisition: boolean | undefined;
  /** ⚠️ Date 변환본 — §154① 단서의 `addYears` 비교. */
  oneHouseExemptionProviso: TransferTaxInput["oneHouseExemptionProviso"];
  /** §155① 일시적 2주택 (Date 변환본). */
  temporaryTwoHouse: TransferTaxInput["temporaryTwoHouse"];
  /** SR1225-04 — 권리 취득 3년 경과 예외(영 §156의2④). ⚠️ `engineInput` 변환본(완성일이 Date). */
  rightThreeYearException: TransferTaxInput["rightThreeYearException"];
  /** §89①3호 주택수 제외 축 (D4-02). */
  householdHousingCount: number;
  /**
   * §155② 괄호 사실(증여 2년·증여일·상속개시 당시 권리) — §155②③ 상속주택 제외(E-14d).
   * ⚠️ `engineInput` 변환본(증여일이 Date). **`undefined`를 넘기면 제외를 판정하지 않는다** — 컴패니언 겸용
   *    (aggregate 주택 카드가 명부를 싣지 않아 서브엔진만 제외하면 판정이 갈린다 · 엔진 타입 주석).
   */
  inheritedHouseExclusion: MixedUseAssetInput["inheritedHouseExclusion"];
  specialHouseExclusions: TransferTaxInput["specialHouseExclusions"];
  /**
   * §155⑥1호·⑦·⑧ 특례 주택 세대 선언(S08-3) — 비과세 주택 수 축 전용. ⚠️ `engineInput`(⑦ 귀농주택 취득일·⑧ 해소일이 Date 변환본).
   * **`undefined`를 넘기면 판정하지 않는다** — 컴패니언 겸용은 카드 item이 이 선언을 싣지 않아 서브엔진만 의제하면 카드 판정과 갈린다.
   * `unavoidableOutsideCapitalHouse`(아래 §104⑦ 중과 입력)와 같은 사실이나 층위가 다르다 — 그쪽은 중과 4호 boolean 파생의 재료다.
   */
  article155SpecialHouses: MixedUseAssetInput["article155SpecialHouses"];
  rentalResidenceInput: MixedUseAssetInput["rentalResidenceInput"];
  /**
   * 「소득세법」 §89② 세대 사실(E-7) — `pickArticle89Clause2Facts`로 고른다.
   * ⚠️ `engineInput`(날짜 Date 변환본) 또는 파트 카드의 컴패니언 item에서 고를 것 — 카드마다 도는 단건 엔진과
   *    **같은 입력**이어야 서브엔진 판정(§154③ 본문 등)과 카드 판정이 갈리지 않는다.
   */
  article89Clause2Facts: MixedUseAssetInput["article89Clause2Facts"];
  isOneHousehold: boolean;
  /**
   * §155의3 상생임대주택 — 거주기간 제한 면제 (P5-c).
   *
   * ⚠️ **`engineInput.winWinRentalHouse`를 넘긴다** — raw `data.*`는 `winWinContractDate`가
   *    아직 string이라 `qualifiesWinWinRental`의 날짜 비교가 **침묵 오작동**한다
   *    (`Date < string`은 항상 false — 이 파일 헤더 경고와 같은 축).
   */
  winWinRentalHouse: TransferTaxInput["winWinRentalHouse"];
  /**
   * 증여받은 겸용주택의 「증여자와 계속 같은 세대」 사실(결정 #38 후속) — §154① 보유 통산·「취득 당시」 기준일.
   * ⚠️ `engineInput.giftHouseholdBasis`(Date 변환본)를 넘긴다. 파트 카드 경로는 그 item의 값(주 자산 겸용 묶음은 primary item)을 넘긴다.
   */
  giftHouseholdBasis: TransferTaxInput["giftHouseholdBasis"];
  /**
   * 증여를 받은 **당시** 증여자와 같은 세대였는가(위기 취득 특례의 취득 경위 배제 — 집행기준 104-0-10). `giftHouseholdBasis`(1주택 판정 축)와 별개 사실이다.
   * ⚠️ `engineInput.giftDonorHouseholdAtGift`를 넘긴다. 파트 카드 경로는 그 item의 값을 넘긴다. 명부 없는 겸용 fallback만 읽는다(`mixedSurchargeFallbackFacts`).
   */
  giftDonorHouseholdAtGift: TransferTaxInput["giftDonorHouseholdAtGift"];
  /** 동일세대 상속 보유 통산(§154⑧3호) — `sameHouseholdInheritanceOf(engineInput)`. 파트 카드 경로는 그 item에서 고른다. */
  sameHouseholdInheritance: MixedUseAssetInput["sameHouseholdInheritance"];
  isRegulatedArea: boolean;
  isSelfCultivatedExpropriatedLand: boolean | undefined;
  priorReductionUsage: MixedUseAssetInput["priorReductionUsage"];
  /** 연간 기사용 기본공제(§103①) — 단건만 싣는다. 파트 카드 경로는 `undefined`(집계 엔진이 묶음에서 한 번 뺀다). */
  annualBasicDeductionUsed: MixedUseAssetInput["annualBasicDeductionUsed"];

  // ── §104⑦ 중과 판정 입력 ──────────────────────────────────
  /** **원시(Zod) houses** — 존재 판정과 `sellingHouseId` fallback에만 쓴다. */
  rawHouses: { id: string }[] | undefined;
  /** ⚠️ `mapHousesToEngine` 변환본 (`acquisitionDate`가 Date). */
  houses: TransferTaxInput["houses"];
  sellingHouseId: string | undefined;
  presaleRights: TransferTaxInput["presaleRights"];
  marriageMerge: TransferTaxInput["marriageMerge"];
  parentalCareMerge: TransferTaxInput["parentalCareMerge"];
  /** MHS2612-MS-09 — 구 §167의11①6·7호 합가 전 보유 구성. 겸용만 「모름」으로 갈라지지 않게 같은 값을 싣는다. */
  mergedHouseholdFirstHouse: TransferTaxInput["mergedHouseholdFirstHouse"];
  /** §155④⑤ 「먼저 양도」 선언 — 합가 의제(영 §167의10①15호 ① 요소) 판정용. */
  isFirstTransferredInMerge: TransferTaxInput["isFirstTransferredInMerge"];
  /** ⚠️ `mapGracePeriodToEngine` 변환본. */
  gracePeriod: TransferTaxInput["gracePeriod"];
  /**
   * §167의10①4호 부득이한 사유 수도권 밖 주택 — **top-level `{reason, resolvedDate}` 객체**.
   *
   * 🔴 **중첩 `multiHouse`의 동명 필드는 `boolean`이다** — 같은 이름의 다른 축이라 그대로 이어
   *    붙일 수 없다. 아래에서 비과세와 **같은 정본 함수**(`qualifiesUnavoidableOutsideCapital`)로
   *    파생한다. 그 파생이 단건 경로에만 있어 겸용에서 중과 배제가 미발동하던 것을 PR #1465가
   *    고쳤다(실측 75,080,960원 과대).
   */
  unavoidableOutsideCapitalHouse: TransferTaxInput["unavoidableOutsideCapitalHouse"];

  /** §167의10①4호 3년 기한 판정 기준일. */
  transferDate: Date;

  // ── 겸용 × 부담부증여 (소령 §159) ───────────────────────────
  /**
   * 부담부증여 입력(`data.burdenedGiftInfo`) — `transferType === "burdened_gift"`일 때만 싣는다. 있으면 엔진이 겸용 BG seam을 탄다.
   * 묶음 안 겸용(주 자산·컴패니언)도 싣는다(PR-B) — 채무는 `assumedDebtOverride`, 취득원인은 증여자의 것(아래 `acquisitionCause`).
   */
  burdenedGift: MixedUseAssetInput["burdenedGift"];
  /** 함께 양도 묶음 안의 겸용 BG인가(⑭ 묶음 어댑터만 `true`) — 엔진이 채무 재배분값·구분 불분명·보충적평가 승만 규칙을 적용한다(MB-19~21). */
  burdenedGiftInBundle: MixedUseAssetInput["burdenedGiftInBundle"];
  /** 그 묶음이 지분 분할 취득(축 B)인가(⑭ 묶음 어댑터만) — 엔진이 재배분 모델 대신 단건 규칙으로 계산한다(PR-C). */
  burdenedGiftAxisB: MixedUseAssetInput["burdenedGiftAxisB"];
  /**
   * 취득원인 echo — 주 자산은 증여자(양도인)의 `data.acquisitionCause`, 컴패니언은 그 자산의 취득 원인(`mixed-use-part-cards.ts` — NH-14 레인에서 연결).
   * BG 가드(MB-8·9·15 · 컴패니언은 부담부증여를 열지 않아 닿지 않는다)와 STEP 0.45 감면주택 중과 배제의 취득 원인 게이트가 읽는다.
   */
  acquisitionCause: MixedUseAssetInput["acquisitionCause"];
  /** US-07 — 상속 자산의 분양권 상속 답(`data.inheritedPresaleCompletedByHeir`). 컴패니언은 그 자산의 답(`mixed-use-part-cards.ts`). */
  inheritedPresaleCompletedByHeir: MixedUseAssetInput["inheritedPresaleCompletedByHeir"];
  /** §104⑧ 완화 대상 답 — 컴패니언은 그 자산의 답 */
  surchargeReliefHouse: MixedUseAssetInput["surchargeReliefHouse"];
  filedFrom2027: MixedUseAssetInput["filedFrom2027"];
  /** ⑭ §103① 단서 판정 사실 — `mixedLongResidenceOf(engineInput)` */
  longResidence: MixedUseAssetInput["longResidence"];
  /**
   * NBL2611-C5 — 주택 부수토지 배율 초과분의 수용 의제(고시일)·유예 구간. ⚠️ `toEngineAppurtenantExcessFacts`가 만든 Date 변환본(`engineInput.appurtenantExcessFacts`) —
   * raw `data.appurtenantExcessFacts`는 날짜가 string이라 `Date <= string`이 침묵 false가 된다. 컴패니언·함께 양도 주 자산은 그 item(`companionEngine`)의 값이다.
   */
  appurtenantExcessFacts: MixedUseAssetInput["appurtenantExcessFacts"];
}

/** 겸용 엔진 입력 1건을 조립한다. 키 커버리지는 함수 안의 가드가 강제한다. */
/**
 * 겸용 엔진에 넘길 동일세대 상속 사실(§154⑧3호) — ⚠️ `engineInput`(Date 변환본)에서 고른다. 상속이 아니거나 동일세대가 아니거나
 * 개시일이 없으면 `undefined`(종전 동작). 개시일이 상속개시일보다 앞서는지는 엔진 정본(`sameHouseholdInheritanceHoldingStart`)이 본다.
 */
export function sameHouseholdInheritanceOf(
  ei: Pick<TransferTaxInput, "acquisitionCause" | "decedentSameHouseholdBeforeInheritance" | "decedentCohabitationHoldingStartDate">,
): MixedUseAssetInput["sameHouseholdInheritance"] {
  return ei.acquisitionCause === "inheritance" &&
    ei.decedentSameHouseholdBeforeInheritance === true &&
    ei.decedentCohabitationHoldingStartDate
    ? { holdingStartDate: ei.decedentCohabitationHoldingStartDate }
    : undefined;
}

export function buildMixedUseAssetInput(s: MixedUseAssetInputSources): MixedUseAssetInput {
  const phdInput = s.mixedUse.preHousingDisclosure
    ? {
        ...s.mixedUse.preHousingDisclosure,
        firstDisclosureDate: new Date(s.mixedUse.preHousingDisclosure.firstDisclosureDate),
      }
    : undefined;

  /**
   * ⑭ 법 §104⑦ 다주택 중과 입력 — **가드가 보도록 이름을 붙여 끌어올렸다**.
   *
   * 🔴 종전에는 `mixedAsset` 안의 **중첩 객체 리터럴**이라, 상위 조립부의 키 커버리지 가드가
   *    이 안의 누락을 **보지 못했다**(실측: `marriageMerge`·`parentalCareMerge`·`gracePeriod`를
   *    지워도 tsc·테스트 **둘 다 통과**). 중첩은 별도 가드가 필요하다.
   */
  const mixedMultiHouse =
    s.rawHouses && s.rawHouses.length > 0
      ? ({
          houses: s.houses ?? [],
          sellingHouseId: s.sellingHouseId ?? s.rawHouses[0].id,
          presaleRights: s.presaleRights ?? [],
          isOneHousehold: s.isOneHousehold,
          isRegulatedArea: s.isRegulatedArea,
          marriageMerge: s.marriageMerge,
          parentalCareMerge: s.parentalCareMerge,
          mergedHouseholdFirstHouse: s.mergedHouseholdFirstHouse, // MHS2612-MS-09
          // MHS2612-MS-12 — ④는 undefined를 싣는다 — ⑳ 카드 호(R2·R3)는 엔진 `withRentalResidenceSurchargeHouses`가 집합과 id를 덮어쓴다(P-05-e). 가드 키 커버리지용 명시.
          cardRentalHouseIds: undefined,
          gracePeriod: s.gracePeriod,
          /**
           * §167의10①4호 — **비과세와 같은 정본 함수**를 태운다(2주택·해소 3년 기한 규칙을
           * 재구현하지 않는다). `multi-house-surcharge-exclusion.ts:393`이 이 boolean을 읽는다.
           */
          unavoidableOutsideCapitalHouse: qualifiesUnavoidableOutsideCapital({
            householdHousingCount: s.householdHousingCount,
            transferDate: s.transferDate,
            unavoidableOutsideCapitalHouse: s.unavoidableOutsideCapitalHouse,
          }),
        } satisfies NonNullable<MixedUseAssetInput["multiHouse"]>)
      : undefined;

  /**
   * ⑭ **중첩 키 커버리지 가드** — 상위 가드는 중첩 객체 안을 못 본다. 제외 목록은 **없다**.
   * ⚠️ 제외를 늘리기 전에 근거를 적을 것 — 근거 없이 추가하면 가드가 그만큼 눈을 감는다.
   */
  const _mixedMultiHouseGuards: [
    Exclude<
      keyof NonNullable<MixedUseAssetInput["multiHouse"]>,
      keyof NonNullable<typeof mixedMultiHouse>
    > extends never
      ? true
      : never,
  ] = [true];
  void _mixedMultiHouseGuards;

  const mixedAsset = {
    ...s.mixedUse,
    isMixedUseHouse: true as const,
    // ⑭ 개산공제(§163⑥) 지분 축소 — `mixedUse` 서브객체에는 없는 자산-수준 값.
    ownershipRatio: s.ownershipRatio,
    isUnregistered: s.isUnregistered,
    // ⑭ §89①3호 12억 분모 — 지분 양도에서 이 값이 없으면 문턱이 1/지분율만큼 올라간다.
    totalPropertyTransferPrice: s.totalPropertyTransferPrice,
    // ⑭ 영 §154① 요건 판정 — 폼-전역이라 서브객체에 없다. 누락 시 거주요건·단서 면제가 미판정.
    wasRegulatedAtAcquisition: s.wasRegulatedAtAcquisition,
    regionCode: s.regionCode,
    regionInDesignatedDistrict: s.regionInDesignatedDistrict,
    landWasRegulatedAtAcquisition: s.landWasRegulatedAtAcquisition,
    oneHouseExemptionProviso: s.oneHouseExemptionProviso,
    // ⑭ §155① 일시적 2주택 — 겸용 서브엔진이 §155① 의제 성립을 선판정해 중과 배제(§167의10①15호)로 넘긴다.
    temporaryTwoHouse: s.temporaryTwoHouse,
    rightThreeYearException: s.rightThreeYearException, // SR1225-04
    // ⑭ OH-09 — §155 의제를 비과세 주택 수 축에도 반영(일반 경로 `checkExemption`과 같은 정본).
    isOneHousehold: s.isOneHousehold,
    // ⑭ §89①3호 주택수 제외 축 (D4-02).
    householdHousingCountForExclusion: s.householdHousingCount,
    // ⑭ §155②③ 상속주택 제외 (E-14d) — 상속주택 행은 `multiHouse.houses`로 간다.
    inheritedHouseExclusion: s.inheritedHouseExclusion,
    // ⑭ §89② 세대 사실 (E-7) — 명부 유무와 무관하게 권리 보유 세대를 판정한다.
    article89Clause2Facts: s.article89Clause2Facts,
    // ⑭ §155④⑤ 합가 「먼저 양도」 — 중과 15호 ① 요소(D9).
    isFirstTransferredInMerge: s.isFirstTransferredInMerge,
    // ⑭ §97 시리즈 시한 기준일 (CB-05).
    assetContractDate: s.assetContractDate,
    specialHouseExclusions: s.specialHouseExclusions,
    // ⑭ §155⑥1호·⑦·⑧ 특례 주택 선언 (S08-3) — 비과세 주택 수 축.
    article155SpecialHouses: s.article155SpecialHouses,
    rentalResidenceInput: s.rentalResidenceInput,
    // ⑭ 법 §104⑦ — `rawHouses` 미전송(단독 주택)이면 undefined → 엔진이 중과 판정을 건너뛴다.
    multiHouse: mixedMultiHouse,
    /**
     * ⑭ 법 §104⑦ 중과 **원시 플래그 fallback** — `multiHouse`가 `houses` 없이는 조립되지 않아
     * 겸용주택에 중과가 통째로 미적용되던 것을 메운다(실측 505,484,136원 과소).
     *
     * ⚠️ **`multiHouse`와 나란히, 조건 없이 항상 보낸다.** 「houses가 없을 때만」으로 좁히면
     *    엔진이 정밀 판정을 갖고도 원시 플래그를 못 받아 표시 문구를 만들지 못한다.
     *    우선순위(정밀 > fallback)는 `resolveSurchargeApplication`이 판단한다.
     */
    surchargeFallback: {
      isRegulatedArea: s.isRegulatedArea,
      // 🔑 양도하는 겸용주택 **자신을 포함한** 세대 보유 주택 수 — §104⑦ 각 호의 「1세대 2주택」이
      //    세대 소유분 전체를 세므로 +1 보정을 하지 않는다(일반 주택 경로와 같은 규약).
      householdHousingCount: s.householdHousingCount,
    },
    landAcquisitionDate: new Date(s.mixedUse.landAcquisitionDate),
    buildingAcquisitionDate: new Date(s.mixedUse.buildingAcquisitionDate),
    // ⑭ 주택 부분 증축(계획서 §11) — 날짜는 Date로. 누락 시 침묵 strip(늘어난 주택부수토지 비과세 — 과소).
    houseExtension: s.mixedUse.houseExtension
      ? {
          ...s.mixedUse.houseExtension,
          extensionDate: toDate(s.mixedUse.houseExtension.extensionDate, "mixedUse.houseExtension.extensionDate"),
        }
      : undefined,
    // ⑭ 상속 겸용 — 피상속인 취득일(단기세율 §104②1호 · 감면 §77⑨). 종전에는 최상위 본문에만 있고 겸용 엔진에 닿지 않았다.
    decedentAcquisitionDate: s.decedentAcquisitionDate,
    nonHeirBequest: s.nonHeirBequest,
    /**
     * ⑭ 조특법 감면·가산세 (F17-B) — 종전에는 이 축이 통째로 없어 폼에서 §77을 골라도 세액이
     * 1원도 안 움직였다(실측 `totalPayable` 60,853,408 → 60,853,408).
     */
    reductions: s.reductions,
    /**
     * §155의3 상생임대주택 (P5-c) — **한 필드가 겸용 경로의 두 지점을 연다**:
     * §154① 비과세 거주요건(`exemptionReqInput`)과 §159의4 표2 게이트(`buildHousingPart`).
     * 법문이 두 조문을 함께 열거하므로 한쪽만 배선하면 축이 어긋난다.
     */
    winWinRentalHouse: s.winWinRentalHouse,
    // ⑭ 결정 #38 후속 — 증여 세대 통산. §154① 판정(`exemptionReqInput`)과 D4-05 일반주택 취득일만 읽는다(장특·세율은 증여일).
    giftHouseholdBasis: s.giftHouseholdBasis,
    giftDonorHouseholdAtGift: s.giftDonorHouseholdAtGift,
    sameHouseholdInheritance: s.sameHouseholdInheritance,
    filingPenaltyDetails: s.filingPenaltyDetails,
    delayedPaymentDetails: s.delayedPaymentDetails,
    priorReductionUsage: s.priorReductionUsage ?? [],
    annualBasicDeductionUsed: s.annualBasicDeductionUsed,
    isSelfCultivatedExpropriatedLand: s.isSelfCultivatedExpropriatedLand,
    preHousingDisclosure: phdInput,
    burdenedGift: s.burdenedGift,
    burdenedGiftInBundle: s.burdenedGiftInBundle,
    burdenedGiftAxisB: s.burdenedGiftAxisB,
    acquisitionCause: s.acquisitionCause,
    inheritedPresaleCompletedByHeir: s.inheritedPresaleCompletedByHeir,
    surchargeReliefHouse: s.surchargeReliefHouse,
    filedFrom2027: s.filedFrom2027,
    longResidence: s.longResidence,
    // ⑭ NBL2611-C5 — 배율 초과분 수용 의제·유예 사실(⑫ 최상위 `appurtenantExcessFacts`의 Date 변환본). 누락 시 침묵 strip(의제 미적용).
    appurtenantExcessFacts: s.appurtenantExcessFacts,
    // 엔진 내부 전용(§163⑨ 자산 합계 비교가 후보로 다시 계산할 때만 켠다 — `mixed-use-sec163-9-compare.ts`). 요청으로는 받지 않는다.
    inheritedValuesAsIs: undefined,
    bgPreDeemedConverted: undefined,
    doneeHousehold: undefined, // 엔진 진입부가 `burdenedGift`(수증자 관계·같은 세대 답)에서 싣는다 — `one-house/donee-household.ts`
    assumeLocalCrisisSurcharge: undefined, // SR1225-58 — 엔진 진입부가 지방소득세 병기 계산에서만 켠다
    partialUsageChange: s.mixedUse.partialUsageChange
      ? {
          ...s.mixedUse.partialUsageChange,
          // date-coerce: 빈문자열·invalid → undefined 가드.
          usageChangeDate: toOptionalDate(s.mixedUse.partialUsageChange.usageChangeDate),
        }
      : undefined,
  } satisfies MixedUseAssetInput;

  /**
   * ⑭ **겸용 조립 키 커버리지 가드** — 런타임 영향 없음(`void`로 소비).
   *
   * `MixedUseAssetInput`은 **59필드 중 45개가 optional(76%)** 이라 한 줄이 빠져도 타입이 통과한다.
   * 착수 전 뮤테이션 실측: `marriageMerge`·`parentalCareMerge`·`gracePeriod`를 지우면
   * **tsc 0건 · 테스트 전건 통과**였다(필수 필드는 컴파일러가 이미 잡는다 — 위험은 optional).
   *
   * ⚠️ `const mixedAsset: MixedUseAssetInput = {…}`로 바꾸면 추론 타입이 넓어져 `keyof`가 항상
   *    전체 키가 되고 **가드가 상수 참**이 된다(PR #1462 실측) — 반드시 `satisfies`.
   * ⚠️ 이 가드는 **키의 존재만** 본다 — 값이 옳은지·Date 변환을 했는지는 못 본다.
   */
  const _mixedUseKeyCoverageGuards: [
    typeof mixedAsset extends MixedUseAssetInput ? true : never,
    Exclude<keyof MixedUseAssetInput, keyof typeof mixedAsset> extends never ? true : never,
  ] = [true, true];
  void _mixedUseKeyCoverageGuards;

  return mixedAsset;
}
