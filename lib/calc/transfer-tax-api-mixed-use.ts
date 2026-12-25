/**
 * 겸용주택 API 페이로드 빌더 — `callTransferTaxAPI`에서 추출 (800줄 정책).
 *
 * ⚠️ **명시 필드 매핑**(spread 아님) — 신규 엔진 필드는 여기 추가하지 않으면 침묵 strip
 * (memory `feedback_explicit_prop_mapping_strip`). ⑫ Zod(`lib/api/transfer-tax-schema-mixed-use.ts`)도 함께.
 *
 * ⚠️ three-state override는 **문자열 수준 분기**(`(x ?? "").trim() !== ""`) 후 조건부 주입.
 *    `parseFloat`/`parseDecimal`은 빈값에 0을 돌려주므로 먼저 파싱하면 계약이 깨진다.
 *    `?.trim()` 금지 — undefined일 때 `undefined !== ""` → true가 되어 0을 전송한다.
 */

import { mixedUseExtensionPayload } from "./house-footprint-extension";
import { buildMixedLandHoldingResidencePayload } from "./transfer-land-holding-residence-scope";
import { cohabitationResidenceMonthsCap } from "@/lib/tax-engine/one-house/residence-months";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { parseAmount } from "@/lib/calc/number-parse";
import { isMixedUseCaseA } from "./mixed-use-case";
import {
  mixedAcqLandPricePerSqmAtBuildingAcq,
  needsMixedAcqLandPriceAtBuildingAcq,
} from "./mixed-use-acq-date-split";
import {
  buildMixedSeparateAcquisition,
  isMixedUsePerPartAcq,
  mixedAnyPartActual,
  mixedPartAcqNeedsOfForm,
  mixedUsePhdEffective,
} from "./mixed-use-part-acq-split";
import {
  mixedAcqHousingBuildingStd,
  mixedTransferHousingBuildingStd,
  needsMixedHousingBuildingStdAtAcq,
  needsMixedHousingBuildingStdAtTransfer,
} from "./mixed-use-housing-std-split";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { deriveResidencePeriodMonths } from "@/lib/stores/calc-wizard-asset-residence";
import { consolidateResidenceMonths } from "@/lib/tax-engine/transfer-tax-exemption";
import { derivePre1990PhdLandPricePerSqmAtAcq } from "./transfer-pre1990-phd-bridge";
import { getOwnershipRatio } from "./transfer-tax-api-helpers";
import { mixedBuildingUnitPayload } from "./mixed-building-unit-facts";
import { mixedCommercialSitePayload } from "./mixed-commercial-site-facts";
import { isFullFractionalBundle } from "./transfer-tax-api-asset-basics";
import { resolveHouseholdHousingCount } from "./household-house-count";
import { isMixedBurdenedGift, resolveMixedBgAcquisition } from "./burdened-gift-mixed-use-scope";
import { isMixedBgDeemedValueUsed } from "./burdened-gift-mixed-use-scope";
import { mixedSec163_9CompareOf } from "./mixed-use-sec163-9";
import { mixedAcqHousingPriceField } from "./mixed-use-phd-same-sum";
import { applyRatio } from "@/lib/tax-engine/tax-utils";
import { buildMixedSaleSplitFields } from "./transfer-tax-api-mixed-use-sale-split";
import type { MixedUseAssetInput } from "@/lib/tax-engine/types/transfer-mixed-use.types";

/**
 * 겸용 취득시 상가건물 기준시가·취득시 개별공시지가 fallback은 `mixed-use-std-fallback.ts`가 정본이다 — 부담부증여 요약·④·⑧(`burdened-gift-mixed-use-scope.ts`)도
 * 같은 함수를 불러야 하는데 이 파일은 `transfer-tax-api-helpers` → `transfer-tax-api-burdened-gift`로 이어지는 순환 안쪽이라 직접 import할 수 없다.
 * 기존 import 경로 호환을 위해 여기서 재수출한다.
 */
import { mixedAcqCommercialBuildingStd, mixedAcqLandPricePerSqm } from "./mixed-use-std-fallback";
import { mixedInheritanceIncidentalCostOf } from "./inheritance-incidental-cost";
export { mixedAcqCommercialBuildingStd, mixedAcqLandPricePerSqm };

/** 겸용주택 mixedUse 페이로드. 비-겸용이면 undefined. */
export function buildMixedUsePayload(primary: AssetForm, form: TransferFormData) {
  const isMixed = primary.assetKind === "housing" && primary.isMixedUseHouse;
  if (!isMixed) return undefined;

  // 겸용 매매 실거래가 직접 안분 게이트 (법 §100², R1) — 필드·값 파생에 공용(중복 제거).
  const isMixedActualAcquisition =
    primary.acquisitionCause === "purchase" &&
    !primary.useEstimatedAcquisition &&
    !primary.isAppraisalAcquisition &&
    !primary.isSalesCaseAcquisition;

  // 겸용 감정가액·매매사례가액 추계 안분 게이트 (§176의2②③·법 §100², R-B) — 개산공제 유지.
  // 총액 소스: 감정가액=fixedAcquisitionPrice(취득가액 입력칸), 매매사례가액=similarSalesValue.
  const isMixedAppraisalSales =
    primary.acquisitionCause === "purchase" &&
    !primary.useEstimatedAcquisition &&
    (primary.isAppraisalAcquisition === true || primary.isSalesCaseAcquisition === true);
  const mixedAppraisalSalesTotal = primary.isSalesCaseAcquisition
    ? parseAmount(primary.similarSalesValue)
    : parseAmount(primary.fixedAcquisitionPrice);

  /**
   * 🔴 **공유지분 — 절대금액 성분만 지분 스케일한다** (2026-09-04).
   *
   * 겸용 엔진의 계약(`MixedUseAssetInput.ownershipRatio` 주석)은 명시적이다:
   * **기준시가·면적은 물건 전체(100%)를 유지**하고(환산 산식에서 분자·분모로 상쇄 ·
   * §166⑥ 안분 비율이 100% 스케일 전제), `ownershipRatio`는 **개산공제 base 축소 전용**이다.
   * ⇒ 그 밖의 **절대금액**은 호출부(④)가 지분분으로 만들어 넘겨야 한다.
   *
   * 종전에는 아무것도 스케일하지 않아 지분 60%인데 취득가액·자본적지출·양도비가 **100% 값**으로
   * 들어갔다 — 차익 과소 ⇒ **세액 과소**(실측: 취득가액 411,522,633이 100%와 동일).
   *
   * | 필드 | 스케일 | 근거 |
   * |---|---|---|
   * | `acquisitionActualTotalPrice` | **한다** | 취득 실거래가·감정가액·매매사례가액 **총액** |
   * | `capitalExpenditure`·`transferExpense` | **한다** | 자산 단위 공통 필요경비(법 §100② 후문으로 엔진이 주택/상가로만 나눈다) |
   * | `housing·commercialInheritedValue` | **한다** | 상속·증여 신고 **평가액** |
   * | `housing·commercialInheritedExpense` | **한다** | 파트별 필요경비 |
   * | `totalTransferPriceForFourPart` | **한다** | PHD 4분할 분모인데 짝이 되는 `housingTransferPrice`가 **지분분**이다 |
   * | 기준시가 전부(㎡당·총액) | 안 한다 | 환산 산식에서 분자·분모 약분 |
   * | 면적 전부 | 안 한다 | **물건 단위 사실**(상가 축 B가 같은 근거로 열렸다) |
   * | 보상액 4종 | **안 한다** | 기준시가 총액과 `min`으로 겨루는 값이라 **같은 스케일**이어야 한다(§164⑨1호 환산 분모) |
   * | `totalPropertyTransferPrice` | 안 한다 | 정의가 「물건 전체」다(영 §156①) |
   *
   * 단독 소유(지분 100%)면 `ratio === 1`이라 모든 값이 그대로다 — 동작이 바뀌지 않는다.
   */
  const ratio = getOwnershipRatio(primary);
  /** 절대금액 → 지분분. `undefined`는 그대로 통과시킨다(0으로 바뀌면 「미입력」이 「0원」이 된다). */
  const share = (v: number | undefined): number | undefined =>
    v === undefined ? undefined : applyRatio(v, ratio);

  /**
   * 🔴 B1 — 별개 취득 **파트 모델**(토지·건물 파트가 각각 산정방식·금액을 가진다). 판정은 ⑤·⑧·⑥과 **같은 술어**다.
   *
   * 파트 모델이면:
   *  · `separateAcquisition` 서브객체를 싣는다(키 존재 = 파트 모델 trigger). 아니면 키 자체가 없다(구 이력 무영향).
   *  · 총액 플래그 3종(`useActualAcquisition`·`useAppraisalSalesAcquisition`·`acquisitionActualTotalPrice`)은
   *    싣지 않는다 — 동시 지정이면 엔진·⑫가 막는다(X-4, U-4). 계약액 0·미입력 = 계약액 없음.
   *  · 실비 카드(`mixedHousingActualExpense`·`mixedCommercialActualExpense`)는 **실거래가 파트가 있을 때** 엔진의
   *    `housingInheritedExpense`·`commercialInheritedExpense`로 싣는다(U-2 — 현행은 레거시 `isMixedActualAcquisition`일 때만이라 침묵 소실).
   *  · PHD는 **실효값**(환산 파트가 있을 때만 — X-7) · 취득시 H는 `mixedPartAcqNeeds`가 참일 때만(B0·나목은 아래 어댑터가 같은 술어).
   */
  /**
   * 🔴 겸용 × 부담부증여 — 취득 입력의 정본은 BG 블록이다(설계 UI R2 §4). 겸용 화면의 취득 플래그·총액·파트별 실비는 BG에서
   * **숨겨져 있어 사용자가 고칠 수 없는 stale**이다 → 읽지 않는다. 상속증여 reported 값(①)은 시가 평가의 상속·증여 취득에서만 보이고 그때만 싣는다(PR-7b-7a). 취득 플래그는 BG 산정방식에서 파생한다(`resolveMixedBgAcquisition`).
   * 별개 취득 파트 모델(`mixedAcqPerPartMode`)도 BG에서는 그 토글이 숨겨져 끌 수 없으므로 **무시**한다(보내면 MB-3이 고칠 수 없는 오류가 된다).
   * PHD·보유 중 용도변경은 토글이 보이므로(ON 전이만 비활성) 그대로 보내 엔진 MB-2·MB-4가 알린다.
   */
  const bgMixed = isMixedBurdenedGift(primary);
  // 시가 모드 담보 승은 평가액을 쓰지 않는다(괄호가 취득시 기준시가 강제 · 사용자 결정 H-1) — ⑤가 칸을 숨기므로 싣지 않는다.
  //   지분 분할 취득(축 B)은 시가·채무가 물건 전체 입력이라 담보 승을 물건 전체로 판정한다(⑤ · ⑧ 미리보기와 같은 축 — S10g).
  //   ⑤ 미리보기의 최소 폼(`burdened-gift-mixed-use-preview.ts` `minimalForm`)은 자산 목록이 없다 — 단건으로 본다.
  const axisB = isFullFractionalBundle(form.assets ?? [], form.assetSplitMode);
  const bgDeemed = isMixedBgDeemedValueUsed(primary, axisB);
  const sec163_9Compare = mixedSec163_9CompareOf(primary, axisB);
  const bgAcq = resolveMixedBgAcquisition(primary);
  const isPerPart = !bgMixed && isMixedUsePerPartAcq(primary);
  const partNeeds = isPerPart ? mixedPartAcqNeedsOfForm(primary) : undefined;
  const separateAcquisition = isPerPart ? buildMixedSeparateAcquisition(primary, share) : undefined;
  const phdOn = isPerPart ? mixedUsePhdEffective(primary) : primary.usePreHousingDisclosure;
  /** U-2 — 파트 모델은 실거래가 파트가 있을 때만 실비 카드를 싣는다(카드 노출 술어와 같다). */
  const perPartActualExpense = (v: string | undefined): number => (mixedAnyPartActual(primary) ? parseAmount(v ?? "") : 0);

  // 거주 개월 단일 소스 — 실거주(공제율)와 §154⑧3호 통산(표2 대상 판정) 둘 다 여기서 도출.
  const resMonths = deriveResidencePeriodMonths(
    primary,
    form.transferDate,
    form.residencePeriodMonths,
  );

  return {
    isMixedUseHouse: true as const,
    // 면적은 소수점 (예: 333.06㎡) — parseAmount(parseInt)는 절단 발생, parseFloat 필수
    residentialFloorArea: parseFloat(primary.residentialFloorArea) || 0,
    nonResidentialFloorArea: parseFloat(primary.nonResidentialFloorArea) || 0,
    buildingFootprintArea: parseFloat(primary.buildingFootprintArea) || 0,
    totalLandArea: parseFloat(primary.mixedUseTotalLandArea) || 0,
    // 주택 부수토지 override — three-state(빈값→undefined, 0→0 보존).
    // ⚠️ `?? ""` 선행 필수 — `x?.trim() !== ""`는 x가 undefined일 때 `undefined !== ""` → true가 되어
    //    override 미설정인데도 분기에 진입, `parseFloat(undefined) || 0` → 0을 전송한다.
    //
    // PHD 여부와 무관하게 전송한다(2026-07-15 배타 해제). 종전 PHD OFF 게이트의 명분은
    // "PHD 쪽 `preHousingDisclosure.landArea`가 담당"이었으나 그 필드는 ⑫ Zod
    // (`transfer-tax-schema-mixed-use.ts` phdForMixedUseSchema — landArea 미포함)가 strip해
    // 엔진에 도달한 적이 없다 → PHD ON이면 사용자가 부수토지를 **어디서도 지정할 수 없었다**.
    // 부수토지 면적은 §164⑦이 정하는 값이 아니라 건축물대장·등기의 사실관계이며,
    // 엔진(transfer-tax-mixed-use-helpers.ts:167-169)이 derived.residentialLandArea를 쓰므로
    // 게이트만 걷으면 PHD 계산에 그대로 관철된다.
    ...((primary.mixedResidentialLandAreaOverride ?? "").trim() !== ""
      ? { residentialLandAreaOverride: parseFloat(primary.mixedResidentialLandAreaOverride) || 0 }
      : {}),
    // 상가 부수토지 override — 주택과 동일 축(three-state·PHD 무관).
    ...((primary.mixedCommercialLandAreaOverride ?? "").trim() !== ""
      ? { commercialLandAreaOverride: parseFloat(primary.mixedCommercialLandAreaOverride) || 0 }
      : {}),
    // 주택 정착면적 override — PHD 무관(§168의12 배율초과 NBL 판정용, 부수토지 축과 별개).
    ...((primary.mixedResidentialFootprintOverride ?? "").trim() !== ""
      ? { residentialFootprintOverride: parseFloat(primary.mixedResidentialFootprintOverride) || 0 }
      : {}),
    landAcquisitionDate: primary.landAcquisitionDate || primary.acquisitionDate,
    buildingAcquisitionDate: primary.acquisitionDate,
    // 주택 부분 증축(계획서 §11) — ⑤·⑧과 같은 술어(`mixedUseExtensionActive`). 키는 술어가 참이고 칸이 다 찼을 때만.
    ...mixedUseExtensionPayload(primary),
    transferStandardPrice: {
      housingPrice: parseAmount(primary.mixedTransferHousingPrice) || 0,
      commercialBuildingPrice: parseAmount(primary.mixedTransferCommercialBuildingPrice) || 0,
      // PHD ③ 양도시 공시지가 fallback — 주택·상가 부수토지는 동일 필지(단가 공유).
      // 취득측(아래 acquisitionStandardPrice)과 대칭. UI 표시·사이드바도 동일 우선순위.
      landPricePerSqm:
        parseAmount(primary.mixedTransferLandPricePerSqm) ||
        parseAmount(primary.phdLandPricePerSqmAtTransfer) ||
        0,
      // S3-2 — 양도시 주택건물 기준시가(나목). 개별주택가격(H_T)을 가목:나목 비례로 토지분·건물분에 나누는 분모.
      // 필수 술어가 참일 때만 키를 싣는다(거짓이면 키 자체 없음 — stale 값 차단 · B0 Q20 규약).
      // 지분 스케일 안 함(기준시가 전부 100% — 분모·분자가 같은 스케일이어야 비례가 성립). 폴백 없음(미입력은 ⑧ 차단).
      ...(needsMixedHousingBuildingStdAtTransfer(primary)
        ? { housingBuildingPrice: mixedTransferHousingBuildingStd(primary) }
        : {}),
    },
    acquisitionStandardPrice: {
      // 파트 모델은 `mixedPartAcqNeeds.housingPriceAtAcq`가 참일 때만 싣는다(양쪽 실가 + 경비 없음이면 쓰이지 않는다 — 노출 ⇔ 전송).
      housingPrice:
        isPerPart && !partNeeds?.housingPriceAtAcq
          ? undefined
          : parseAmount(primary[mixedAcqHousingPriceField(primary, form.transferDate, axisB)]) || undefined,
      commercialBuildingPrice: mixedAcqCommercialBuildingStd(primary),
      landPricePerSqm: mixedAcqLandPricePerSqm(primary, form.transferDate),
      // B0 — 건물 취득일 기준 공시지가. 필수 술어가 참일 때만 키를 싣는다(거짓이면 키 자체 없음 — Q20 규약).
      // 폴백 없음: 토지 취득일 값·PHD·1990 환산으로 메우지 않는다(자동 대체 금지).
      ...(needsMixedAcqLandPriceAtBuildingAcq(primary)
        ? { landPricePerSqmAtBuildingAcq: mixedAcqLandPricePerSqmAtBuildingAcq(primary) }
        : {}),
      // S3-2 — 취득시 주택건물 기준시가(나목). 토지·건물 취득일이 다르면 건물 취득일 기준 값이다.
      // 술어 거짓(PHD·용도변경 상가→주택)이면 키를 싣지 않는다 — 양도측과 같은 규약.
      ...(needsMixedHousingBuildingStdAtAcq(primary)
        ? { housingBuildingPrice: mixedAcqHousingBuildingStd(primary) }
        : {}),
    },
    usePreHousingDisclosure: phdOn,
    // PHD 페이로드는 모든 필수 필드(.positive() 제약)가 채워졌을 때만 전송.
    // 누락 시 schema의 z.number().int().positive() 검증에서 0으로 실패하기 때문.
    preHousingDisclosure: (() => {
      // 겸용주택 PHD: phdLandPricePerSqm* 미설정 시 섹션 2의 mixed 값으로 fallback
      const landSqmAtAcq =
        parseAmount(primary.phdLandPricePerSqmAtAcq) ||
        parseAmount(primary.mixedAcqLandPricePerSqm) ||
        (derivePre1990PhdLandPricePerSqmAtAcq(primary, form.transferDate) ?? 0);
      const landSqmAtTransfer =
        parseAmount(primary.phdLandPricePerSqmAtTransfer) ||
        parseAmount(primary.mixedTransferLandPricePerSqm);
      return phdOn &&
        primary.phdFirstDisclosureDate &&
        parseAmount(primary.phdFirstDisclosureHousingPrice) > 0 &&
        landSqmAtAcq > 0 &&
        parseAmount(primary.phdLandPricePerSqmAtFirst) > 0 &&
        landSqmAtTransfer > 0 &&
        (parseAmount(primary.phdTransferHousingPrice) > 0 ||
          parseAmount(primary.mixedTransferHousingPrice) > 0)
        ? {
            firstDisclosureDate: primary.phdFirstDisclosureDate,
            firstDisclosureHousingPrice: parseAmount(primary.phdFirstDisclosureHousingPrice),
            landPricePerSqmAtAcquisition: landSqmAtAcq,
            buildingStdPriceAtAcquisition:
              parseAmount(primary.phdBuildingStdPriceAtAcq) || 0,
            landPricePerSqmAtFirstDisclosure: parseAmount(primary.phdLandPricePerSqmAtFirst),
            buildingStdPriceAtFirstDisclosure:
              parseAmount(primary.phdBuildingStdPriceAtFirst) || 0,
            transferHousingPrice:
              parseAmount(primary.phdTransferHousingPrice) ||
              parseAmount(primary.mixedTransferHousingPrice),
            landPricePerSqmAtTransfer: landSqmAtTransfer,
            buildingStdPriceAtTransfer:
              parseAmount(primary.phdBuildingStdPriceAtTransfer) || 0,
            // 주택부수토지 면적은 여기서 보내지 않는다 — ①카드 override(residentialLandAreaOverride)가
            // 단일 소스이며, 엔진은 derived.residentialLandArea로 그 값을 쓴다.
            // (종전 `landArea` 전송은 phdForMixedUseSchema에 필드가 없어 Zod가 strip하는 죽은 경로였다.
            //  그 소스이던 phdResidentialLandArea는 migrate가 ①카드로 이관 후 비운다.)
            // Case A 4부분 안분 — 취득시·최초공시 상가건물 기준시가 + 총양도가액 함께 충족 시 활성화.
            // 취득시 상가건물은 메인 mixedAcqCommercialBuildingPrice fallback 인식 (UI 통합 후 단일 필드).
            // 최초공시 상가건물은 PHD-only 필드 (일반 겸용주택 흐름에 없음).
            //
            // 🔴 **방향 게이트를 함께 건다** (2026-09-05 · 코드리뷰 Q04). 종전에는 이 활성 조건이
            //    「그 칸이 채워졌는가」뿐이라, 사용자가 값을 남겨 두기만 하면 **세액 산식이 갈렸다**.
            //    ⑤가 방향을 보지 않고 칸을 열어 주던 탓에 「상가 → 주택」에서도 채울 수 있었고,
            //    ⑧은 그 방향에서 그 값을 요구하지도 않는다. ⑤를 정본 술어로 고치면 칸은 사라지지만
            //    **값은 남으므로** 여기서도 같은 술어로 막아야 한다(Q20과 같은 규약 —
            //    「범위 밖이면 보내지 않는다」).
            ...(isMixedUseCaseA(primary) &&
                (parseAmount(primary.phdCommercialBuildingStdPriceAtAcq) ||
                 parseAmount(primary.mixedAcqCommercialBuildingPrice)) > 0 &&
                parseAmount(primary.phdCommercialBuildingStdPriceAtFirst) > 0
              ? {
                  commercialBuildingStdPriceAtAcq:
                    parseAmount(primary.phdCommercialBuildingStdPriceAtAcq) ||
                    parseAmount(primary.mixedAcqCommercialBuildingPrice),
                  commercialBuildingStdPriceAtFirstDisclosure: parseAmount(primary.phdCommercialBuildingStdPriceAtFirst),
                  totalTransferPriceForFourPart: applyRatio(parseAmount(form.contractTotalPrice), ratio),
                }
              : {}),
          }
        : undefined;
    })(),
    // 거주기간 단일 소스 — 보유상황(입주일·퇴거일/개월) 거주에서 도출.
    // 메인 엔진과 동일 whole-year 산식(Math.floor(months/12), transfer-tax-helpers.ts:466·505)로 정합.
    residencePeriodYears: Math.floor(resMonths / 12),  // 실거주 (표2 거주분 공제율)
    // 토지를 건물보다 나중에 취득한 겸용주택의 구간 입력 — 토지 보유기간과 겹친 거주 연수(주택분 토지 거주분 전용 · 표2 대상 판정·건물분은 위 값 그대로). 직접 입력은 엔진이 상한.
    ...buildMixedLandHoldingResidencePayload(primary),
    // §154⑧3호 표2 '대상 판정'용 통산 거주 연수 — 동일세대 상속이면 실거주 + 상속개시 전 통산 거주.
    // 규칙은 엔진 `consolidateResidenceMonths` 재사용(단일 소스). 비상속·별도세대면 실거주로 identity.
    table2ResidencePeriodYears: Math.floor(
      consolidateResidenceMonths(resMonths, {
        acquisitionCause: primary.acquisitionCause,
        decedentSameHouseholdBeforeInheritance: primary.decedentSameHouseholdBeforeInheritance,
        decedentCohabitationResidenceMonths:
          parseInt(primary.decedentCohabitationResidenceMonths) || 0,
        // D-12 — 엔진과 같은 상한(동일세대 개시일 ~ 상속개시일)
        cohabitationCap: cohabitationResidenceMonthsCap(
          toOptionalDate(primary.decedentCohabitationHoldingStartDate),
          toOptionalDate(primary.acquisitionDate),
        ),
      }) / 12,
    ),
    isMetropolitanArea: primary.mixedIsMetropolitanArea,
    // 건물의 구분(§106②) — 칸이 보일 때만 싣는다(`mixedBuildingUnitPayload`). 미선택은 키를 싣지 않는다(필수면 ⑧·⑫가 먼저 막는다).
    ...mixedBuildingUnitPayload(primary, form.transferDate),
    // 상가 부수토지 비사업용 판정(시행령 §101①2호) — 칸이 보일 때만 싣는다(`mixedCommercialSitePayload`). 미입력은 키를 싣지 않는다(필수면 ⑧·⑫가 먼저 막는다).
    ...mixedCommercialSitePayload(primary, form.transferDate),
    /**
     * 🔴 종전에는 `zoneType: "residential" as const` **하드코딩**이었다 (2026-09-06 · UI 리뷰
     *   `desc-promises-unreachable-branch`).
     *
     * 배율은 엔진에서 `getHousingMultiplier(zoneType, isMetro, transferDate)`가 **용도지역 ×
     * 수도권 2축**으로 정하는데(`non-business-land/urban-area.ts:106`), 겸용 경로만 한 축을
     * 상수로 묶어 도달 가능한 값이 **3배·5배 둘뿐**이었다. 화면 설명이 약속한 「도시지역 外
     * 10배」는 영원히 적용되지 않아, 비도시지역 상가주택은 인정 부수토지가 절반으로 잘리고
     * 초과분이 비사업용 토지로 넘어가 +10%p 중과·장특 배제를 받았다(세액 과대).
     *
     * ⚠️ 미선택(`""`)이면 **키를 싣지 않는다** — 엔진의 `?? "residential"` 폴백이 종전 동작을
     *   유지한다(구 세션 회귀 0). 새로 입력하는 사용자는 ⑧이 배율이 실제로 갈리는 경우에만
     *   선택을 요구한다.
     */
    ...(primary.mixedZoneType
      ? { zoneType: primary.mixedZoneType as MixedUseAssetInput["zoneType"] }
      : {}),
    // 🚨 Critical (이슈 8-A): 1세대 1주택 비과세 요건 충족 여부 (다주택자 분기)
    // 소득세법 §89①3 — 1세대 + 1주택. 일시적 2주택 특례 적용 시에도 비과세 요건 충족으로 본다.
    // ⚠️ form.isOneHousehold 사용 — Step4 "1세대 해당" 토글은 form-level에만 쓰고 asset-level로 동기화되지 않음.
    //    primary.isOneHousehold(기본 false·미동기화)를 읽으면 겸용주택은 토글 ON에도 항상 비과세 미적용.
    //    일반 엔진(:467)과 동일하게 form.isOneHousehold를 단일 소스로 사용.
    //
    // 🔴 OH-09 — 여기는 **주택 수 축만** 싣는다. §155①(일시적 2주택)은 엔진이 `temporaryTwoHouse`
    //    (④ `buildHouseholdSpecialPayload`가 명부에서 도출)로 **타이밍까지** 판정한다 — 일반 경로
    //    `checkExemption`과 같은 정본. 종전에는 UI가 사라진 `temporaryTwoHouseSpecial` 토글을 읽어
    //    명부 도출 §155①이 겸용에만 반영되지 않았다. 주택 수는 일반 경로와 같은 명부 정본 leaf다.
    isOneHouseExempt:
      form.isOneHousehold &&
      resolveHouseholdHousingCount({
        primaryKind: primary.assetKind,
        declared: parseInt(form.householdHousingCount) || 0,
        houses: form.houses,
        transferDate: form.transferDate,
        legacyPrecedence: form.legacyHouseCountPrecedence ?? false,
      }) === 1,
    // ④ §164⑨1호 공익수용 특례 (계획 P7/D8) — 목별 독립: 주택분(P5 필드 재사용)·상가분(신규 2필드).
    // 엔진이 수용·환산·2009.02.04·후보>0 게이트 판정 — 여기선 원값 전달(침묵 strip 방지).
    transferCause: primary.transferCause,
    housingCompensationTotal: parseAmount(primary.housingCompensationTotal) || undefined,
    housingCompensationBasisTotal: parseAmount(primary.housingCompensationBasisTotal) || undefined,
    commercialLandCompensationTotal: parseAmount(primary.mixedCommercialLandCompensationTotal) || undefined,
    commercialLandCompensationBasisTotal: parseAmount(primary.mixedCommercialLandCompensationBasisTotal) || undefined,
    // 상속 취득 겸용주택 — §163⑨ 취득가액 직접 산정 (엔진 정합, 정본 계약 plan §4.5).
    // E1 날짜 게이트 필수: 게이트 없으면 pre-1985 상속에 post-deemed 로직 오적용
    // (§176조의2④ pre-deemed 미반영). pre-1985는 게이트 false → 기존 환산 fallback(회귀-safe).
    acquisitionByInheritance:
      primary.acquisitionCause === "inheritance" &&
      (primary.acquisitionDate ?? "") >= "1985-01-01",
    // 증여 취득 겸용주택 — §163⑨ 취득가액 직접 산정 (D1=옵션B, 상속과 상호배타).
    // pre-1985 게이트: false면 기존 환산 fallback(회귀-safe, §176조의2④).
    acquisitionByGift:
      primary.acquisitionCause === "gift" &&
      (primary.acquisitionDate ?? "") >= "1985-01-01",
    // §163⑨ 단서 자산 합계 비교 구간(PR-6) — 의제취득일 전이면 위 두 플래그는 꺼진 채(③ 경로) 엔진이 ①②③을 합계로 비교한다.
    ...(sec163_9Compare ? { sec163_9Compare } : {}),
    // 부담부증여는 상속·증여 취득(시가 평가)일 때만 싣는다 — 그때 평가액이 취득가액이고 엔진이 두 칸을 요구한다(`isMixedBgDeemedPath` · PR-7b-7a).
    // reported 값(B1) — 엔진은 동일 필드 소비. ⚠️ blind || 금지: 취득원인 전환 시 반대편 override 폼필드가
    // 클리어되지 않으므로(stale), **현재 acquisitionCause에 종속**해 선택(상속→상속필드·증여→증여필드).
    housingInheritedValue: bgMixed && !bgDeemed ? undefined : share(
      (primary.acquisitionCause === "gift"
        ? parseAmount(primary.mixedHousingGiftValueOverride)
        : parseAmount(primary.mixedHousingInheritedValueOverride)) || undefined,
    ),
    commercialInheritedValue: bgMixed && !bgDeemed ? undefined : share(
      (primary.acquisitionCause === "gift"
        ? parseAmount(primary.mixedCommercialGiftValueOverride)
        : parseAmount(primary.mixedCommercialInheritedValueOverride)) || undefined,
    ),
    // 상속·증여 취득세 등 부대비용(영 §89①3호 · 3차 C-2) — 주택분·상가분 평가액(max 뒤)에 엔진이 더한다. 평가액과 같은 지분분(`share`).
    //   부담부증여는 술어가 닫는다(평가액을 싣는 BG 시가 경로도 포함 — 증여자 부대비용은 범위 밖).
    housingInheritanceIncidentalCost: share(mixedInheritanceIncidentalCostOf(primary, "housing") || undefined),
    commercialInheritanceIncidentalCost: share(mixedInheritanceIncidentalCostOf(primary, "commercial") || undefined),
    // 실비(자본적지출·양도비) — 상속/증여/매매실가 공용 엔진 슬롯(usesDeemedAcq 경로 건물분 차감).
    // ⚠️ 취득원인 종속 선택(stale 방지): 매매→Actual·증여→Gift·그 외(상속)→Inherited.
    housingInheritedExpense: bgMixed ? undefined : share(
      (isPerPart
        ? perPartActualExpense(primary.mixedHousingActualExpense)
        : isMixedActualAcquisition
        ? parseAmount(primary.mixedHousingActualExpense)
        : primary.acquisitionCause === "gift"
          ? parseAmount(primary.mixedHousingGiftExpense)
          : parseAmount(primary.mixedHousingInheritedExpense)) || undefined,
    ),
    commercialInheritedExpense: bgMixed ? undefined : share(
      (isPerPart
        ? perPartActualExpense(primary.mixedCommercialActualExpense)
        : isMixedActualAcquisition
        ? parseAmount(primary.mixedCommercialActualExpense)
        : primary.acquisitionCause === "gift"
          ? parseAmount(primary.mixedCommercialGiftExpense)
          : parseAmount(primary.mixedCommercialInheritedExpense)) || undefined,
    ),
    /**
     * 🔴 자산 단위 **공통** 자본적지출·양도비 (2026-08-07 W-3).
     *
     * 위 파트별 필드는 「주택분/상가분을 **사용자가 직접 나눠** 넣은 것」이라 안분 대상이 아니다.
     * 이 두 필드는 **나눌 수 없는 공통 지출**이고, 엔진이 「소득세법」 제100조 제2항 **후문**
     * (「공통되는 취득가액과 양도비용은 해당 자산의 가액에 비례하여 안분계산한다」)으로 나눈다.
     *
     * ⚠️ 안분 **비율**은 엔진만 안다(취득시·양도시 기준시가) — 클라이언트에서 미리 나누지 않는다
     *    (메모리 `feedback_ui_engine_dual_truth_avoidance`).
     */
    capitalExpenditure: share(parseAmount(primary.capitalExpenditure) || undefined),
    transferExpense: share(parseAmount(primary.transferExpense) || undefined),
    // 매매 취득 실거래가 직접 안분 (법 §100²·§97①1호가목, R1) — 겸용 매매 + 실거래가 모드.
    // 상속·증여(byInheritance/byGift)와 상호배타(취득원인 purchase라 자동 배타). 환산/감정/매매사례 모드는 제외.
    // 파트 모델은 총액 플래그를 모두 끈다(U-4 — 동시 지정이면 X-4). 레거시 3플래그의 stale 값이 파트 모델로 새지 않는다.
    useActualAcquisition: bgMixed ? bgAcq.useActualAcquisition : isPerPart ? false : isMixedActualAcquisition,
    // 감정가액·매매사례가액 추계 안분 (R-B) — 개산공제 유지(실거래가와 배타).
    useAppraisalSalesAcquisition: bgMixed ? bgAcq.useAppraisalSalesAcquisition : isPerPart ? false : isMixedAppraisalSales,
    // B1 — 파트 모델 서브객체. 키 존재 = 파트 모델(⑫·엔진 trigger), 총액 모델은 키 자체가 없다.
    ...(separateAcquisition ? { separateAcquisition } : {}),
    acquisitionActualTotalPrice: bgMixed ? bgAcq.acquisitionActualTotalPrice : share(
      isPerPart
        ? undefined
        : isMixedActualAcquisition
        ? parseAmount(primary.fixedAcquisitionPrice) || undefined
        : isMixedAppraisalSales
          ? mixedAppraisalSalesTotal || undefined
          : undefined,
    ),
    // 보유 중 일부 용도변경 (시행령 §166⑥ + 집행기준 99-164-10)
    partialUsageChange:
      primary.hasPartialUsageChange && primary.partialChangeDirection
        ? {
            direction: primary.partialChangeDirection,
            acqResidentialArea: parseFloat(primary.partialChangeAcqResidentialArea) || undefined,
            acqCommercialArea: parseFloat(primary.partialChangeAcqCommercialArea) || undefined,
            // 용도변경일 — §164⑦ 3-시점 환산 Case A/B 판정 · 상가 → 주택 비과세 보유기간(SR1225-136 · 영 §154⑤ 단서). LTHD 시간 비례 분할은 2026-08-10 폐지
            // 문자열 그대로 전송 → route handler가 date-coerce로 Date 변환 (정책: API 변환에서 new Date() 금지)
            usageChangeDate: primary.partialChangeDate || undefined,
          }
        : undefined,
    // 양도가액 안분 기준(계약서 구분·감정가액) · 상가건물 감가상각비 · 건물 귀속 양도비 — 범위 밖이면 키 없음.
    ...buildMixedSaleSplitFields(primary, form),
  };
}
