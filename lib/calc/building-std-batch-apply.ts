/**
 * 건물 기준시가 **일괄 계산 결과 → 자산 폼 patch** (순수 함수, 자산유형별)
 *
 * 계획서: docs/02-design/features/building-std-price-modal-multipoint.plan.md §4.3·§4.4
 *
 * ## 왜 순수 함수인가
 *
 * 1. **단일 배치 patch 강제** — 최대 4키(건물 기준시가 3시점 + §164⑤ 준용 확인)를 한 객체로
 *    만들어 호출부가 `onChange(patch)` **1회**로 반영하게 한다. 단일키 setter를 연속 호출하면
 *    먼저 쓴 값이 stale spread에 덮여 되돌아간다(memory `feedback_multikey_patch_stale_spread_overwrite`).
 * 2. **트랙 오염 규칙을 테스트 가능하게** — 취득 ≤2000의 모달 공시지가는 2001.1.1 기준
 *    (위치지수 전용)이라 취득당시 토지값에 넣으면 환산이 조용히 틀린다. UI를 열지 않고
 *    anchor로 고정한다.
 *
 * 자산유형별로 대상 필드가 다르다:
 *   상업용건물·오피스텔(§164⑥) — `cbBuildingStdPriceAt*` 3시점 + §164⑤ 준용 확인
 *   일반건물(§166⑥ 안분)        — `gbAcqBuildingValue`·`gbTransferBuildingValue` 2시점
 */

import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { LandPriceFillField } from "@/lib/stores/calc-wizard-asset";
import type { LandPriceFillKey } from "@/lib/stores/calc-wizard-asset";
import type { LandPriceFill } from "@/lib/utils/land-price-year";
import type {
  MultiPointStdPriceApply,
  StdPricePointSpec,
} from "@/components/calc/building-std-price/MultiPointBuildingStdPriceModal";
import { recommendLandPriceYear } from "@/lib/utils/land-price-year";
import { isAcq2001LocationIndexTrack } from "./phd-acq-land-price-track";
import { isSec164_5ProvisoApplicable } from "./commercial-164-6-proviso";
import { resolveCbEra } from "./commercial-cb-era";

/** 취득연도(YYYY-MM-DD → number). 미완성 값은 undefined. */
export function commercialAcqYear(acquisitionDate: string | undefined): number | undefined {
  return acquisitionDate && acquisitionDate.length >= 4
    ? Number.parseInt(acquisitionDate.slice(0, 4), 10)
    : undefined;
}

/**
 * 개별공시지가 **기준연도**(매년 5/31 공시 — 그 이전 날짜면 전년도).
 *
 * 상위 화면 `LandPriceLookupField`가 조회 **전에** 추천하는 연도와 같은 규칙이다(고정 경계). 조회 뒤에는 다를 수
 * 있다 — `LandPriceLookupField`·`StandardPriceInput`(토지 자동 모드)은 당해분의 실제 공시일 ≤ 기준일이면 당해분으로
 * 바꿔 채운다(리뷰 G-1 (나)). 이 함수는 실제 공시일을 모르므로 그 경우 칸에 채워진 값보다 한 해 앞을 가리킨다 —
 * 칸 값의 연도가 필요하면 조회 기록을 읽는 `filledLandPriceYearOf`·`applicableLandPriceYear`를 쓴다(결정 5).
 * 건물기준시가 고시 체계 연도(`commercialAcqYear`)와는 **다른 축**이라 섞어 쓰면 라벨·값의 연도가 어긋난다.
 * 미완성 날짜는 undefined.
 */
export function landPriceYearOf(date: string | undefined): number | undefined {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
  const y = recommendLandPriceYear(date);
  return Number.isFinite(y) ? y : undefined;
}

/**
 * 칸 값이 조회로 채운 값 그대로일 때만 그 조회 기록(`AssetForm[`${칸}LookupFill`]` · `landPriceFillOf`) — 아니면 undefined.
 * 칸을 직접 고쳤거나 다른 칸이 덮었으면 기록의 연도는 칸 값의 연도가 아니다.
 */
export function validLandPriceFill(fill: LandPriceFill | undefined, price: string | undefined): LandPriceFill | undefined {
  return fill && price && fill.price === price && /^\d{4}$/.test(fill.year) ? fill : undefined;
}

/**
 * 칸 값(`price`)의 공시지가 기준연도 — 조회로 채운 값 그대로면 **채운 연도**, 모르면 종전 고정 경계(`landPriceYearOf(date)`).
 * 일괄 계산기 시점 spec의 `landPriceYear`(prefill 값의 라벨)를 칸이 실제로 채운 연도와 맞춘다(결정 5).
 * prefill이 빈 시점은 채운 값이 없으니 고정 경계 그대로다.
 */
export function filledLandPriceYearOf(
  date: string | undefined,
  price: string | undefined,
  fill: LandPriceFill | undefined,
): number | undefined {
  const f = validLandPriceFill(fill, price);
  return f ? Number(f.year) : landPriceYearOf(date);
}

/**
 * `date` 시점에 적용되는 공시지가 기준연도 — 고정 경계에서 시작해, 칸 조회 기록이 `date` 연도분의 **실제** 공시일을
 * 알고 그 날 ≤ `date`이면 `date` 연도로 올린다(리뷰 G-1 (나) `LandPriceLookupField`·`useStandardPriceLookup`과 같은 상향).
 * 공시일을 모르면 고정 경계 그대로. 미완성 날짜는 undefined.
 */
export function applicableLandPriceYear(date: string | undefined, fill?: LandPriceFill): number | undefined {
  const y = landPriceYearOf(date);
  if (y == null || !fill) return y;
  const dy = date!.slice(0, 4);
  if (y >= Number(dy)) return y;
  const notice = fill.year === dy ? fill.notice : fill.probe?.year === dy ? fill.probe.notice : "";
  return /^\d{8}$/.test(notice) && notice <= date!.replace(/-/g, "") ? Number(dy) : y;
}

/** 칸(`field`)의 조회 기록 — 칸 값과 맞는지는 읽는 쪽(`validLandPriceFill`·`filledLandPriceYearOf`)이 본다. */
export function landPriceFillOf(
  asset: Partial<Pick<AssetForm, LandPriceFillKey>>,
  field: LandPriceFillField,
): LandPriceFill | undefined {
  return asset[`${field}LookupFill` as LandPriceFillKey];
}

/**
 * 토지 공시지가 칸 조회 → 값과 그 칸의 조회 기록을 **한 patch**로(연속 setter의 stale spread 방지 — 단일 배치 patch 규율).
 * 기록은 칸마다 평면 키라 다른 칸의 기록을 싣지 않는다 — 같은 자산의 두 칸 조회가 겹쳐도 늦게 끝난 patch가 먼저 끝난
 * 칸의 기록을 지우지 않는다(자산 patch는 얕은 병합).
 */
export function landPriceFillPatch(field: LandPriceFillField, value: string, fill: LandPriceFill): Partial<AssetForm> {
  return { [field]: value, [`${field}LookupFill` as LandPriceFillKey]: fill } as Partial<AssetForm>;
}

/** 취득시 토지 칸(`standardPricePerSqmAtAcq`)의 유효한 조회 기록 — `sharesAcqLandPriceYear` 두 번째 인자. */
export function acqLandPriceFillOf(
  asset: Pick<AssetForm, "standardPricePerSqmAtAcq" | "standardPricePerSqmAtAcqLookupFill">,
): LandPriceFill | undefined {
  return validLandPriceFill(asset.standardPricePerSqmAtAcqLookupFill, asset.standardPricePerSqmAtAcq);
}

/** 일반건물 취득시 토지 칸(`gbAcqLandPricePerSqm`)의 유효한 조회 기록 — 일괄 계산기 취득 시점의 `sharesAcqLandPriceYear` 두 번째 인자. */
export function gbAcqLandPriceFillOf(
  asset: Partial<Pick<AssetForm, "gbAcqLandPricePerSqm" | "gbAcqLandPricePerSqmLookupFill">>,
): LandPriceFill | undefined {
  return validLandPriceFill(asset.gbAcqLandPricePerSqmLookupFill, asset.gbAcqLandPricePerSqm);
}

/**
 * 취득시 토지 공시지가를 **건물 시점과 공유할 수 있는가**(일반건물 전용).
 *
 * 일반건물은 토지·건물 취득일이 다를 수 있다(`hasSeperateLandAcquisitionDate`). ① 토지 공시지가
 * 칸은 **토지 취득일** 기준연도로 조회된 값인데, 건물 기준시가 위치지수에 필요한 것은 **건물
 * 취득일** 기준연도 공시지가다 — 두 기준연도가 다르면 서로 다른 해의 값이라 prefill도
 * 되돌려쓰기도 오염이다.
 *
 * 판정 축이 "취득일이 같은가"가 **아니라** "기준연도가 같은가"인 이유: 5/31 공시 규칙상
 * 2022-01-10과 2022-03-05는 둘 다 2021년 기준으로 같은 공시지가를 쓴다.
 * 판정 불가(날짜 미완성)면 `true` — 종전 동작을 유지한다.
 *
 * `landFill`(토지 칸의 유효한 조회 기록 — `acqLandPriceFillOf`)이 있으면 고정 경계로 다시 계산하지 않는다(결정 5):
 * 토지 쪽 = 칸이 **실제로 채운 연도**, 건물 쪽 = 건물 취득일에 적용되는 연도(`applicableLandPriceYear` — 기록이
 * 아는 실제 공시일로 당해분 상향). 기록이 없으면(직접 입력·옛 이력) 종전 두 날짜의 고정 경계 비교 그대로.
 */
export function sharesAcqLandPriceYear(
  asset: Pick<AssetForm, "acquisitionDate" | "landAcquisitionDate">,
  landFill?: LandPriceFill,
): boolean {
  if (!landFill) return sameLandPriceYear(asset.acquisitionDate, asset.landAcquisitionDate);
  const building = applicableLandPriceYear(asset.acquisitionDate, landFill);
  return building == null || building === Number(landFill.year);
}

/**
 * 두 날짜가 **같은 공시지가 기준연도**를 쓰는가. 판정 불가(미완성 날짜)면 `true`(종전 동작).
 * 자산 폼이 아닌 곳(3시점 섹션 props 등)에서 같은 규칙을 재사용하기 위한 원형.
 */
export function sameLandPriceYear(a: string | undefined, b: string | undefined): boolean {
  const ya = landPriceYearOf(a);
  const yb = landPriceYearOf(b);
  if (ya == null || yb == null) return true;
  return ya === yb;
}

/** 토지·건물 취득일의 공시지가 기준연도가 달라 취득 공시지가를 비워 둘 때의 사유 안내(공용). */
export const SEPARATE_LAND_ACQ_LANDPRICE_HINT =
  "토지 취득일과 건물 취득일의 공시지가 기준연도가 달라 취득시 토지 공시지가를 자동으로 채우지 " +
  "않았습니다 — 건물 취득일 기준연도로 조회하거나 직접 입력하세요.";

/**
 * 배치 적용 patch 조립.
 *
 * - 건물 기준시가: 산출된 시점만 반영(미산출 시점의 기존 값은 보존).
 * - `cbAcqBuildingStdBy164_5`(Q-1): 취득시 금액이 새로 들어오고 §164⑥ 단서 구간이면 자동 체크.
 *   배치의 취득 ≤2000 경로가 곧 §164⑤ 준용 산정(`acqBaseStdPrice`)이라 전제가 코드로 보장된다.
 * - 공시지가 되돌려쓰기: 최초고시·양도만 무조건 반영. **취득분은 ≤2000이면 드롭**(트랙 상이).
 */
export function buildCommercialBatchPatch(
  v: MultiPointStdPriceApply,
  asset: Pick<AssetForm, "acquisitionDate" | "cbEra">,
): Partial<AssetForm> {
  const patch: Partial<AssetForm> = {};
  const acqYear = commercialAcqYear(asset.acquisitionDate);

  if (v.acquisition?.housing != null) patch.cbBuildingStdPriceAtAcq = String(v.acquisition.housing);
  if (v.firstDisclosure?.housing != null)
    patch.cbBuildingStdPriceAtFirst = String(v.firstDisclosure.housing);
  if (v.transfer?.housing != null) patch.cbBuildingStdPriceAtTransfer = String(v.transfer.housing);

  if (
    patch.cbBuildingStdPriceAtAcq &&
    isSec164_5ProvisoApplicable(resolveCbEra(asset), asset.acquisitionDate)
  ) {
    patch.cbAcqBuildingStdBy164_5 = true;
  }

  if (v.landPrices?.firstDisclosure) patch.cbLandPricePerSqmAtFirst = v.landPrices.firstDisclosure;
  if (v.landPrices?.transfer) patch.cbLandPricePerSqmAtTransfer = v.landPrices.transfer;
  if (v.landPrices?.acquisition && !isAcq2001LocationIndexTrack(acqYear))
    patch.cbLandPricePerSqmAtAcq = v.landPrices.acquisition;

  return patch;
}

/**
 * 취득시 건물 기준시가를 **사용자가 직접 수정**할 때의 patch (Q-1).
 * 계산기가 산정한 값이 아니게 되므로 §164⑤ 준용 확인을 해제한다 — 해제도 같은 patch에 싣는다.
 */
export function buildAcqBuildingStdEditPatch(
  value: string,
  asset: Pick<AssetForm, "cbAcqBuildingStdBy164_5">,
): Partial<AssetForm> {
  return asset.cbAcqBuildingStdBy164_5
    ? { cbBuildingStdPriceAtAcq: value, cbAcqBuildingStdBy164_5: false }
    : { cbBuildingStdPriceAtAcq: value };
}


// ── 일반건물(토지+건물 일괄) — 취득·양도 2시점 ─────────────────────────────

/**
 * 일반건물 배치 모달 시점 구성(취득·양도 2시점).
 *
 * 두 연도 축을 분리해 싣는다:
 *   `year`          건물기준시가 고시 체계 연도(구조·용도 코드표) = 이벤트 연도
 *   `landPriceYear` 위치지수용 개별공시지가 기준연도 = 5/31 공시 규칙(`landPriceYearOf`)
 *
 * 취득 공시지가 prefill은 두 사유로 비운다:
 *   ≤2000       모달 칸이 2001.1.1 기준(§164⑤ 위치지수 전용) — 취득당시 토지값 트랙과 다르다
 *   기준연도 상이 토지 취득일 기준으로 조회된 값이라 건물 시점에 쓸 수 없다(`sharesAcqLandPriceYear`)
 * 후자는 빈 칸만 남기면 값을 구할 경로가 없어 조회 필드로 열어 준다.
 */
export function buildGeneralBuildingBatchPoints(
  asset: Pick<
    AssetForm,
    "acquisitionDate" | "landAcquisitionDate" | "gbAcqLandPricePerSqm" | "gbTransferLandPricePerSqm"
  > &
    /**
     * 최초공시 3필드는 **optional**이다 — 없으면 종전 2시점 그대로다(회귀 0).
     * 프로덕션 호출부는 `asset` 전체를 넘기므로 항상 채워지고, 2시점만 검증하는 기존
     * anchor fixture는 리터럴 4필드로 계속 통과한다.
     */
    Partial<
      Pick<
        AssetForm,
        "gbHasFirstDisclosure" | "gbFirstDisclosureDate" | "gbFirstDisclosureLandPricePerSqm"
      >
    > &
    /** gb 3칸의 조회 기록(결정 5) — 없으면 종전 고정 경계 그대로다. */
    Partial<
      Pick<
        AssetForm,
        | "gbAcqLandPricePerSqmLookupFill"
        | "gbFirstDisclosureLandPricePerSqmLookupFill"
        | "gbTransferLandPricePerSqmLookupFill"
      >
    >,
  transferDate: string | undefined,
): StdPricePointSpec[] {
  const acqYear = commercialAcqYear(asset.acquisitionDate);
  const acqPre2001 = isAcq2001LocationIndexTrack(acqYear);
  // 취득시 토지 칸이 조회로 채운 연도를 알면 그 연도로 공유를 판정한다(결정 5 — 모르면 종전 두 날짜의 고정 경계).
  const acqLandFill = gbAcqLandPriceFillOf(asset);
  const shared = sharesAcqLandPriceYear(asset, acqLandFill);
  /**
   * 최초공시 시점(§99-164-10) — **조건부**로 낀다. 2026-08-13 3시점 통합.
   *
   * ⚠️ 종전 주석은 「일반건물에는 최초고시 시점이 없다(§164⑥ 환산 경로가 아니다)」였다.
   *    §164⑥(상가 호별고시)이 없는 것은 맞지만, **§99-164-10(주택가격 최초공시)**라는
   *    다른 축의 최초공시가 있다 — 취득 당시 주택이었다가 상가로 용도변경한 경우다.
   *
   * 연도가 확정돼야 낀다: 배치는 시점별 고시 체계 연도로 구조·용도 코드표를 고르므로
   * `year`가 undefined면 그 시점을 계산에서 제외한다. 날짜 미입력 상태에서 빈 시점을
   * 띄우면 사용자가 「칸은 있는데 산출되지 않는」 자리를 보게 된다.
   *
   * ⚠️ 상가와 달리 **연도를 상수로 고정할 수 없다**(상가의 자산별 최초고시일(`commercialFirstYear`)).
   *    개별주택가격은 물건별로 최초 공시 시점이 다르다 — 사용자 입력 날짜가 유일한 소스다.
   */
  const firstYear = asset.gbHasFirstDisclosure
    ? commercialAcqYear(asset.gbFirstDisclosureDate)
    : undefined;
  return [
    {
      key: "acquisition",
      label: "취득시",
      year: acqYear,
      // 건물 취득일에 적용되는 공시지가 기준연도 — 공유면 칸이 채운 연도와 같고(공유 판정의 정의), 아니면 그 연도로 조회를
      // 연다. 칸 기록이 없으면 종전 고정 경계(`applicableLandPriceYear(date, undefined)` = `landPriceYearOf(date)`).
      landPriceYear: applicableLandPriceYear(asset.acquisitionDate, acqLandFill),
      landPricePerM2: acqPre2001 || !shared ? "" : asset.gbAcqLandPricePerSqm,
      ...(!acqPre2001 && !shared
        ? { lookupLandPrice: true, landPriceHint: SEPARATE_LAND_ACQ_LANDPRICE_HINT }
        : {}),
    },
    ...(firstYear != null
      ? ([
          {
            key: "firstDisclosure",
            label: "최초공시시",
            year: firstYear,
            // 최초공시 공시지가 칸이 실제로 채운 연도(조회 기록 — 결정 5). 모르면 종전 고정 경계.
            landPriceYear: filledLandPriceYearOf(
              asset.gbFirstDisclosureDate,
              asset.gbFirstDisclosureLandPricePerSqm,
              asset.gbFirstDisclosureLandPricePerSqmLookupFill,
            ),
            landPricePerM2: asset.gbFirstDisclosureLandPricePerSqm ?? "",
          },
        ] as StdPricePointSpec[])
      : []),
    {
      key: "transfer",
      label: "양도시",
      year: commercialAcqYear(transferDate),
      // 양도시 공시지가 칸이 실제로 채운 연도(조회 기록 — 결정 5). 모르면 종전 고정 경계.
      landPriceYear: filledLandPriceYearOf(transferDate, asset.gbTransferLandPricePerSqm, asset.gbTransferLandPricePerSqmLookupFill),
      landPricePerM2: asset.gbTransferLandPricePerSqm,
    },
  ];
}

/**
 * 건물1(원건물) 기준시가 계산기에 넘길 **연면적**.
 *
 * 🔑 **세액에 닿는 유일한 경로다.** `gbBuildingArea`는 엔진이 소비하지 않지만(payload
 * `buildingArea`로 실릴 뿐 미사용), 이 값은 계산기 → `gbAcqBuildingValue`/
 * `gbTransferBuildingValue` → §166⑥ 3-way 안분 분모로 흘러간다. 증축이 있는데 전체
 * 연면적을 쓰면 건물1 기준시가가 과대해지고 안분이 통째로 어긋난다(2026-08-12 사용자 지적).
 *
 * 3곳(2시점 일괄·취득시 단일·양도시 단일)이 같은 값을 써야 하므로 **함수 하나로 고정**한다 —
 * 인라인 `||`를 복제하면 한 곳만 고쳐질 때 조용히 갈린다(dual-truth).
 *
 * 미입력이면 `gbBuildingArea`로 fallback한다: legacy 자산에는 신설 필드가 없고, 여기서
 * 빈 값을 내보내면 모달이 연면적 0으로 계산하거나 입력 경로가 사라진다(dead-end 금지).
 */
export function gbBuildingStdPriceFloorArea(
  asset: Pick<AssetForm, "gbOriginalBuildingArea" | "gbBuildingArea">,
): string {
  return asset.gbOriginalBuildingArea || asset.gbBuildingArea;
}

/**
 * 일반건물 **증축분(건물2)** 배치 모달 시점 구성 — 증축시·양도시 2시점.
 *
 * 원건물(`buildGeneralBuildingBatchPoints`)과 축이 하나 다르다: 취득 시점이 **증축일**이다
 * (「소득세법 시행령」 제162조 제1항 제4호 — 건축물대장 사용승인일). 증축분은 그 시점에
 * 비로소 존재하므로 원건물 취득일로 계산하면 없는 건물의 기준시가를 산정하게 된다.
 *
 * 공시지가는 **위치지수 산정에만** 쓰이고 필지가 같으므로 원건물과 같은 값을 싣는다 —
 * 다만 취득 트랙 게이트(≤2000의 2001.1.1 기준 문제)는 증축일 연도로 다시 판정한다.
 */
export function buildGeneralBuildingExtensionBatchPoints(
  asset: Pick<AssetForm, "gbExtensionDate" | "gbTransferLandPricePerSqm"> &
    Partial<Pick<AssetForm, "gbTransferLandPricePerSqmLookupFill">>,
  transferDate: string | undefined,
): StdPricePointSpec[] {
  const extYear = commercialAcqYear(asset.gbExtensionDate);
  return [
    {
      key: "acquisition",
      label: "증축시",
      year: extYear,
      landPriceYear: landPriceYearOf(asset.gbExtensionDate),
      /* 증축일 당시 공시지가는 폼에 없다(원건물 취득일 기준 값뿐) — 조회로 연다.
         빈 칸만 남기면 위치지수를 구할 경로가 사라진다(dead-end 금지). */
      landPricePerM2: "",
      lookupLandPrice: true,
      landPriceHint: "증축 완료 시점의 개별공시지가 — 위치지수 산정용입니다.",
    },
    {
      key: "transfer",
      label: "양도시",
      year: commercialAcqYear(transferDate),
      // 원건물과 같은 양도시 칸 — 그 칸이 실제로 채운 연도(결정 5). 증축시는 폼에 칸이 없어 고정 경계 그대로.
      landPriceYear: filledLandPriceYearOf(transferDate, asset.gbTransferLandPricePerSqm, asset.gbTransferLandPricePerSqmLookupFill),
      landPricePerM2: asset.gbTransferLandPricePerSqm,
    },
  ];
}

/**
 * 증축분 배치 적용 patch — 건물2 기준시가 2필드로 간다.
 *
 * ⚠️ 원건물 필드(`gbAcqBuildingValue`·`gbTransferBuildingValue`)를 건드리지 않는다.
 *    같은 모달 결과 형태를 쓰지만 **목적지가 다른 파트**다 — 섞이면 §166⑥ 안분 분모가
 *    통째로 어긋난다.
 * ⚠️ 공시지가도 되돌려쓰지 않는다. 증축시 공시지가는 원건물 취득시 축(`gbAcqLandPricePerSqm`)과
 *    시점이 다르고, 양도시 값은 원건물 쪽에서 이미 관리한다.
 */
export function buildGeneralBuildingExtensionBatchPatch(
  v: MultiPointStdPriceApply,
): Partial<AssetForm> {
  const patch: Partial<AssetForm> = {};
  if (v.acquisition?.housing != null)
    patch.gbAcquisitionExtensionBuildingStdPrice = String(v.acquisition.housing);
  if (v.transfer?.housing != null)
    patch.gbTransferExtensionBuildingStdPrice = String(v.transfer.housing);
  return patch;
}

/**
 * 일반건물 배치 적용 patch.
 *
 * 상가의 §164⑥ 호별고시 최초고시(자산별 입력 `cbFirstDisclosureDate`)는 이 일반건물 배치와 별개지만, **§99-164-10 주택가격 최초공시**
 * 시점은 있다(2026-08-13 통합 — `gbHasFirstDisclosure` 시에만 실린다). §164⑤ 준용 확인
 * 토글은 여전히 없다.
 *
 * 공시지가 되돌려쓰기의 취득 트랙 규칙은 동일하다 — 취득 ≤2000의 모달 값은 2001.1.1 기준이라
 * 취득당시 토지값(`gbAcqLandPricePerSqm`)에 넣지 않는다. 토지·건물 취득일의 **기준연도가
 * 다를 때도** 마찬가지다(모달 값은 건물 취득일 연도 — 토지축 필드에 덮으면 오염).
 */
export function buildGeneralBuildingBatchPatch(
  v: MultiPointStdPriceApply,
  asset: Pick<AssetForm, "acquisitionDate" | "landAcquisitionDate"> &
    Partial<Pick<AssetForm, "gbAcqLandPricePerSqm" | "gbAcqLandPricePerSqmLookupFill">>,
): Partial<AssetForm> {
  const patch: Partial<AssetForm> = {};
  // 건물 취득일이 따로 있으면 그것이 건물분 기준시가의 시점이다(§166⑥ 별개취득).
  // M-1a(2026-08-05): `acquisitionDate`가 **건물** 취득일이다 — 건물 기준시가 연도는 이 값 하나.
  const acqYear = commercialAcqYear(asset.acquisitionDate);

  if (v.acquisition?.housing != null) patch.gbAcqBuildingValue = String(v.acquisition.housing);
  if (v.transfer?.housing != null) patch.gbTransferBuildingValue = String(v.transfer.housing);
  /**
   * 최초공시 시점(§99-164-10) — 3시점 통합(2026-08-13).
   *
   * ⚠️ **목적지가 원건물 필드와 다르다.** 같은 모달 결과 형태를 쓰지만 `gbAcqBuildingValue`에
   *    섞이면 §99-164-10 분자(취득당시)와 분모(최초공시당시)가 같은 값이 되어 환산주택가격이
   *    항상 「최초공시주택가격 그대로」가 된다 — 조용히 틀린다.
   * ⚠️ 시점이 실리지 않았으면(2시점 구성) 기존 값을 보존한다 — 다른 시점의 산출이
   *    최초공시 입력을 지우면 안 된다.
   */
  if (v.firstDisclosure?.housing != null)
    patch.gbFirstDisclosureBuildingStdPrice = String(v.firstDisclosure.housing);

  if (v.landPrices?.transfer) patch.gbTransferLandPricePerSqm = v.landPrices.transfer;
  /* 최초공시 공시지가 되돌려쓰기 — 취득분과 달리 트랙 게이트가 없다(2001.1.1 위치지수 문제는
     취득 ≤2000 전용이고, 최초공시 시점은 주택가격이 고시된 해라 그 이전일 수 없다). */
  if (v.landPrices?.firstDisclosure)
    patch.gbFirstDisclosureLandPricePerSqm = v.landPrices.firstDisclosure;
  if (
    v.landPrices?.acquisition &&
    !isAcq2001LocationIndexTrack(acqYear) &&
    // 시점 spec(`buildGeneralBuildingBatchPoints`)과 같은 공유 판정 — 토지 칸 조회 기록을 읽는다(결정 5)
    sharesAcqLandPriceYear(asset, gbAcqLandPriceFillOf(asset))
  )
    patch.gbAcqLandPricePerSqm = v.landPrices.acquisition;

  return patch;
}
