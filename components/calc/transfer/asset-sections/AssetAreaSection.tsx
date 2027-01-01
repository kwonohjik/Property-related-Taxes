"use client";

/**
 * 자산 카드 ① 기본정보 — **면적 섹션** (축 A/B/C + 부수토지 배율)
 *
 * `AssetSectionBasic`에서 분리했다(2026-08-04, 793줄 → 트리거 800 임박).
 * 면적은 자산유형별 분기가 가장 깊은 영역이라 응집 단위로 떼어냈다.
 *
 * ## 구성
 *  - 자산유형 **전용 위젯**: 상가 3축 · 일반건물 3축 · 재개발 1축 · 겸용 안분 11칸
 *    (각자 단일 필드를 그대로 쓴다 — 축 A 시나리오 쌍으로 흡수하지 않는다)
 *  - 축 A: 토지 면적 + 시나리오(same·partial·reduction·increase)
 *  - 축 B: 건물 연면적
 *  - 축 C: 건물 바닥면적(정착면적) + 부수토지 배율 소재지 구분
 *  - 일반건물 한정: **비사업용토지 판정**(rose) + **주택→상가 용도변경**(fuchsia)
 *    — ③ 취득정보에서 이전(2026-08-11). 사유는 렌더 지점 주석 참조.
 *
 * ## ⛔ 단일 필드를 2시점 쌍으로 확장하지 말 것 (F2 폐기 §11)
 *
 * 전용 위젯 4종의 면적은 **단일 필드**다. 엔진이 시점별 단가에 같은 면적을 곱해
 * 환산 산식에서 면적이 약분된다. 2시점으로 나누면 취득/양도에 다른 면적이 들어가
 * 양도차익이 0이 되는 경로가 생긴다.
 * anchor: `__tests__/tax-engine/transfer/area-axis-single-field-invariant.anchor.test.ts`
 *
 * 계획: `docs/00-pm/transfer-area-unification-all-asset-kinds.plan.md`
 */

import { HousingExcessSplitCard } from "../HousingExcessSplitCard";
import { FootprintExtensionSection } from "./FootprintExtensionSection";
import { cn } from "@/lib/utils";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import {
  ReplotReductionFields,
  ReplotIncreaseFields,
} from "../CompanionAssetCardReplot";
import { AssetAreaCommercial, isCommercialAreaAsset } from "./AssetAreaCommercial";
import {
  AssetAreaGeneralBuilding,
  isGeneralBuildingAreaAsset,
} from "./AssetAreaGeneralBuilding";
import { GeneralBuildingNblSection } from "../GeneralBuildingNblSection";
import { GeneralBuildingConversionSection } from "../GeneralBuildingConversionSection";
import {
  AssetAreaRedevelopment,
  isRedevAreaAsset,
  shouldShowRedevValuationSection,
} from "./AssetAreaRedevelopment";
import { MixedUseAreaInputs } from "../mixed-use/MixedUseAreaInputs";
import { NblDesignatedAreaQuestion } from "../nbl/NblDesignatedAreaQuestion";
import { housingExcessAreaOfAsset } from "@/lib/calc/housing-excess-split";
import { housingExcessGraceApplies } from "@/lib/calc/appurtenant-excess-facts";
import { GracePeriodSection } from "../nbl/GracePeriodSection";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import {
  AssetFootprintField,
  isFootprintConsumed,
} from "./AssetFootprintField";
import { isMixedUseSeparated } from "./AssetFootprintField";
import { showFootprintArea } from "./AssetFootprintField";

type AreaScenario = NonNullable<AssetForm["areaScenario"]>;

/**
 * 면적 시나리오 허용 자산유형 — **키 부재 = 면적 섹션 미렌더**.
 *
 * 자산유형마다 전용 전체면적 필드가 이미 존재하므로(docs/02-design/area-taxonomy.md ·
 * transfer-asset-area-basic-info.engine.design.md §4.1), 여기 등재하는 것은
 * `acquisitionArea`/`transferArea`를 소비하면서 **전용 입력 섹션이 없는** 자산유형뿐이다.
 *
 *   land    → acquisitionArea/transferArea (본 섹션이 정본)
 *   housing → acquisitionArea (PHD·환산이 소비. 종전엔 PHD 섹션에만 입력 칸이 있어
 *             PHD를 끄면 입력 수단이 사라졌다 → 본 섹션으로 승격)
 *
 * 등재하지 않는 자산유형과 그 전용 필드:
 *   housing+겸용        → mixedUseTotalLandArea (MixedUseAreaInputs)
 *   commercial_building → cbLandArea + cbExclusiveArea + cbSharedArea (§164⑥ 3축)
 *   general_building    → gbLandArea + gbBuildingArea + gbBuildingFootprintArea
 *   redevelopment_apt · right_to_move_in → redevLandArea
 * 이들을 등재하면 같은 면적을 두 곳에서 입력받게 된다.
 *
 * 환지(reduction·increase)는 소득령 §162①9호 단서 토지 제도이므로 land 전용.
 */
const AREA_SCENARIOS_BY_ASSET_KIND: Partial<
  Record<AssetForm["assetKind"], AreaScenario[]>
> = {
  land: ["same", "partial", "reduction", "increase"],
  housing: ["same", "partial"],
  /**
   * 건물(토지 제외) — 축 A(**토지** 면적)와 축 B(연면적)를 **모두** 갖는다.
   *
   * 라벨 "건물(토지 제외)"는 「소득세법」 제99조 제1항 제1호 **나목**의 *기준시가 공시 범위*를
   * 뜻한다 — 토지가 없다는 뜻이 아니다. 나목에는 "딸린 토지" 문구가 없고 다목(오피스텔·
   * 상업용건물)에만 "이에 딸린 토지를 포함한다"가 붙으므로(같은 조 제3항 제4호에서 확인),
   * **나목 건물의 부수토지는 가목으로 별도 평가**된다. 그래서 축 A가 실재한다:
   *   `toPropertyType(building_non_residential)` → "land"(`StandardPriceInput.tsx:69~70`)
   *   → 조회 대상이 **개별공시지가**이고 `acquisitionArea`가 그 곱셈 인자다.
   *
   * ⚠️ **`same` 단일**이다. 종전 `["same","partial"]`(PR #912)은 land·housing 패턴을
   *    기계적으로 복사한 것으로, `partial`은 취득·양도에 **서로 다른 면적**을 기준시가
   *    곱셈에 넣어 환산비율을 왜곡했다(면적비가 단가비를 상쇄해 양도차익 0).
   *    anchor: `basic-info-building-area.anchor.test.ts` A-6.
   *    ※ `land`·`housing`처럼 `resolveAcqAreaForStdPrice`(B-4)를 태우면 `partial`도
   *      안전해지지만, 별건이다 — 필요해지면 그때 확장한다.
   */
  building: ["same"],
  /**
   * 일반건물 — `partial` 허용, 단 **축 A(면적 2칸)는 렌더하지 않는다**(O-4 · 2026-08-12).
   *
   * 전용 카드 `AssetAreaGeneralBuilding`이 면적 3필드와 「일부 양도」 토글을 함께 갖는다.
   * 여기 등재하는 것은 **허용 시나리오의 단일 소스**를 지키기 위함이다 —
   * `areaResetPatchForAssetKind`가 자산유형 전환 시 stale `partial`을 정리하려면
   * 이 표를 봐야 하고, 미등재로 두면 일반건물에서 켠 `partial`이 상가 등으로 넘어간다.
   *
   * ⚠️ `building`과 달리 `partial`이 안전한 이유: 일반건물은 면적이 **단일 필드**라
   *    취득·양도 기준시가 곱셈에서 **약분**된다(`AssetAreaGeneralBuilding` 주석·
   *    `area-axis-single-field-invariant.anchor.test.ts`). `building`의 A-6 회귀는
   *    `acquisitionArea`/`transferArea` **2칸**이 서로 다른 면적을 받아서 생긴 것이다.
   */
  general_building: ["same", "partial"],
};

/**
 * `same` 시나리오 단일 입력의 라벨 — taxonomy 원칙 C `[세법 역할]+[기준 시점]+"면적 (㎡)"`.
 * 대상어는 그 면적이 실제로 곱해지는 대상에서 온다:
 *   land    → 토지 기준시가 = ㎡당 개별공시지가 × 면적
 *   housing → 부수토지 면적(PHD §164⑦·환산의 곱셈 인자)
 *   building→ 부수토지 면적 — 「소득세법」 제99조 제1항 제1호 **가목**(개별공시지가 × 면적).
 *             나목 건물분은 축 B(`buildingFloorArea`)가 담당한다.
 */
const AREA_LABEL_BY_ASSET_KIND: Partial<Record<AssetForm["assetKind"], string>> = {
  land: "취득·양도 당시 면적 (㎡)",
  housing: "토지 면적 (㎡)",
  building: "토지 면적 (㎡)",
};

/**
 * 축 B(건물 연면적) 입력 대상 자산유형.
 *
 * - `housing`: 「건물 기준시가 계산서」의 곱셈 인자. 종전에는 폼 필드가 없어 시점별 모달에서
 *   각각 수동 입력했고 스냅샷 키가 시점별로 갈려 **3시점 불일치**가 무검증 통과했다
 *   (anchor A-3). 단독주택 건물분 기준시가·PHD §164⑦ 환산이 이 값에 의존한다.
 * - `building`: 자산 자체가 건물이므로 축 B가 유일한 면적이다.
 *
 * GB·상가·겸용은 전용 필드(`gbBuildingArea`·`cbExclusiveArea`+`cbSharedArea`·
 * `residentialFloorArea`)가 담당한다 — F2 범위.
 */
const FLOOR_AREA_KINDS: ReadonlySet<AssetForm["assetKind"]> = new Set(["housing", "building"]);

/**
 * 부수토지 인정 배율 — 「소득세법」 시행령 제168의12(비사업용 토지)·제167조의5(세율)·제154조 제7항
 * (비과세) 세 조문의 배율이 동일하다(3/5/5/10). 2022.1.1. 전 양도분은 도시지역 일률 5배.
 * 라벨은 `NewConstructionFootprintSection`의 ZONE_OPTIONS와 같은 문구를 쓴다.
 */
const APPURTENANT_ZONE_OPTIONS: { value: NonNullable<AssetForm["appurtenantLandZone"]>; label: string; description: string }[] = [
  {
    value: "metropolitan_residential",
    label: "수도권 도시지역 (주거·상업·공업)",
    description: "정착면적 × 3배 한도",
  },
  {
    value: "non_metropolitan_or_green",
    label: "수도권 녹지 / 수도권 외 도시지역",
    description: "정착면적 × 5배 한도",
  },
  { value: "non_urban", label: "도시지역 외", description: "정착면적 × 10배 한도" },
];

/** 축 B(연면적) 입력을 이 자산에 렌더하는가. */
function showFloorArea(asset: AssetForm): boolean {
  return FLOOR_AREA_KINDS.has(asset.assetKind) && !isMixedUseSeparated(asset);
}

const AREA_SCENARIO_LABEL: Record<AreaScenario, string> = {
  same: "취득면적 = 양도면적 (일반)",
  partial: "일부 양도 — 취득 토지 중 일부만 양도",
  reduction: "환지처분 (감환지) — 교부면적 < 권리면적",
  increase: "환지처분 (증환지) — 교부면적 > 권리면적",
};

/** 이 자산에서 선택 가능한 면적 시나리오. 빈 배열 = 면적 섹션 미렌더. */
function areaScenarioOptions(asset: AssetForm): AreaScenario[] {
  // 겸용주택은 mixedUseTotalLandArea + 겸용 전용 섹션이 전체 면적을 담당한다.
  if (asset.assetKind === "housing" && asset.isMixedUseHouse) return [];
  return AREA_SCENARIOS_BY_ASSET_KIND[asset.assetKind] ?? [];
}

/**
 * assetKind 변경 시 함께 보낼 면적 패치.
 * 새 자산유형에서 허용되지 않는 areaScenario가 stale로 남으면 숨은 분기(환지 3필드 등)가
 * 계산에 반영된다 → 허용 목록 첫 항목으로 리셋하고 환지 전용 필드를 비운다.
 * useEffect 미러링 금지 정책상 assetKind onChange와 **단일 배치**로 전달한다.
 */
export function areaResetPatchForAssetKind(
  asset: AssetForm,
  nextKind: AssetForm["assetKind"],
): Partial<AssetForm> {
  const allowed = areaScenarioOptions({ ...asset, assetKind: nextKind });
  const current = asset.areaScenario ?? "same";
  if (allowed.includes(current)) return {};
  /**
   * 🔴 **허용 목록이 비어도 `same`으로 되돌린다** (O-4 · 2026-08-12).
   *
   * 종전에는 `allowed.length === 0`이면 패치를 만들지 않아 stale 시나리오가 그대로 넘어갔다.
   * 일반건물에 `partial`을 열기 전에는 그것을 켤 경로가 land·housing뿐이라 드러나지 않았으나
   * (그 둘에서 상가로 넘기면 이미 같은 문제였다), 이제 진입점이 늘어 실제로 새는 경로가 된다
   * (메모리 `feedback_ui_gate_expansion_activates_latent_defect`).
   *
   * 새면 `CompanionAcqPurchaseBlock`의 일부양도 안분 계산기가 **그 축이 없는 자산유형에서**
   * 뜬다 — 그 게이트는 `areaScenario === "partial"`만 보기 때문이다.
   */
  return {
    areaScenario: allowed[0] ?? "same",
    replottingConfirmDate: "",
    entitlementArea: "",
    allocatedArea: "",
    priorLandArea: "",
  };
}

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 증환지(increase) 증가분 자동 추가용 — `ReplotIncreaseFields`가 소비 */
  onAddAsset?: (patch: Partial<AssetForm>) => void;
  /** 증환지 증가분 자산이 이미 목록에 있는가 — 중복 추가 차단(폼의 사실). */
  hasIncrementAsset?: boolean;
  /** 양도일 — 일반건물 「주택→상가 용도변경」 보유기간 미리보기가 소비 */
  transferDate?: string;
  /** 첫 자산이 아님(함께 양도 카드) — 배율 초과분 분리 카드가 §164⑦ PHD 경로 해당 여부를 첫 자산에만 건다(#17-5) */
  isNonPrimary?: boolean;
  /** SR1225-28 — 함께 양도 주택부수토지 카드가 있다(재개발 완공 아파트도 정착면적·소재지 구분을 받는다) */
  hasAppurtenantCard?: boolean;
}

export function AssetAreaSection({ asset, onChange, onAddAsset, hasIncrementAsset, transferDate, isNonPrimary, hasAppurtenantCard }: Props) {
  const isParcelLand = asset.parcelMode === true && asset.assetKind === "land";
  const scenario = isParcelLand ? "same" : (asset.areaScenario ?? "same");
  return (
    <>
      {/* 면적 정보 — AREA_SCENARIOS_BY_ASSET_KIND 등재 자산유형 + 전용 위젯 보유 자산유형.
          ⚠️ 전용 위젯(상가 등)은 **자산별 단일 필드**를 그대로 쓴다 — 축 A 시나리오 쌍
             (`acquisitionArea`/`transferArea`)으로 흡수하지 않는다(F2 폐기 §11 준수). */}
      {(areaScenarioOptions(asset).length > 0 ||
        showFloorArea(asset) ||
        showFootprintArea(asset, hasAppurtenantCard) ||
        isCommercialAreaAsset(asset) ||
        isGeneralBuildingAreaAsset(asset) ||
        (isRedevAreaAsset(asset) && shouldShowRedevValuationSection(asset)) ||
        isMixedUseSeparated(asset)) && (
        <div className="space-y-3">
          {/* ── 상업용건물·오피스텔 전용 면적 3축 (전용·공유·대지) ──────────
              취득원인 무관 단일 입력. 종전에는 CommercialBuildingBlock(비상속)과
              CommercialInheritanceStdPriceSection(상속)이 같은 3필드를 각각 렌더했다. */}
          {isCommercialAreaAsset(asset) && (
            <AssetAreaCommercial asset={asset} onChange={onChange} />
          )}

          {/* ── 일반건물 전용 면적 (토지·연면적·바닥면적) ──────────────────
              ⚠️ 「건축물 바닥면적」(건축법 시행령 §119①3호)은 주택 「정착면적」
                 (소득세법 §89①3호)과 **다른 법령 개념**이다 — 통합 금지. */}
          {isGeneralBuildingAreaAsset(asset) && (
            <>
              <AssetAreaGeneralBuilding asset={asset} onChange={onChange} />

              {/* ── 비사업용토지 판정 + 주택→상가 용도변경 ─────────────────
                  ③ 취득정보(`GeneralBuildingBlock`)에서 옮겨왔다(2026-08-11).

                  둘 다 **취득 사실이 아니라 보유 중의 토지 이용·용도 상태**를 묻는다.
                  ③은 기본 접힘인데(`CompanionAssetCard.tsx` open 초기값 `{1:true}`)
                  `gbZoneType`은 미선택 시 계산을 차단하는 **필수 필드**여서
                  (`transfer-tax-validate-gb.ts`) 접힌 섹션 안에 숨어 있었다.

                  비사업용 판정은 바로 위 카드의 `gbBuildingFootprintArea`·`gbLandArea`를
                  읽어 한도를 미리 계산한다 — 읽는 값과 쓰는 칸이 한 화면에 모인다.

                  🔒 지분(%) 분할 2번째 이후 카드에서는 이 두 카드가 **물건-수준**이라
                     노출하면 안 되는데(`GB_PROPERTY_LEVEL_FORM_FIELDS`가 자산 1의 값을
                     전 지분에 복사한다), ① 기본정보 자체가 그 경우 통째로 숨겨지므로
                     (`CompanionAssetCard.tsx` `hideInheritedSections =
                      splitMode==="fractional" && index>0`) 별도 게이트가 필요 없다.
                     종전 게이트 `shareAcquisitionOnly = splitMode==="fractional" && !isFirst`와
                     `isFirst={index === 0}`이라 **동일 조건**이다. */}
              <GeneralBuildingNblSection asset={asset} onChange={onChange} transferDate={transferDate} />
              <GeneralBuildingConversionSection
                asset={asset}
                onChange={onChange}
                transferDate={transferDate}
              />
            </>
          )}

          {/* ── 재개발·재건축 / 입주권 토지 면적 ──────────────────────────
              게이트는 `shouldShowRedevValuationSection` 단일 소스 — 이 값을 소비하는
              ③ 환산 섹션이 열릴 때만 노출한다(승계조합원 등은 미노출). */}
          {isRedevAreaAsset(asset) && shouldShowRedevValuationSection(asset) && (
            <AssetAreaRedevelopment asset={asset} onChange={onChange} />
          )}

          {/* ── 겸용주택 면적 안분 카드 (11칸) ────────────────────────────
              ⚠️ **카드 통째로** 옮겼다. `mixedUseTotalLandArea`는 주택/상가 부수토지
                 안분의 **분모**이고(`mixed-use-derived-areas.ts:66-73`) 결과 6칸이 같은
                 카드에 있다. 1칸만 떼면 분모와 결과가 두 화면으로 갈리고, "부수토지 합 =
                 전체 토지" validate를 맞추려 사용자가 ①↔③을 오가야 한다.
              ※ 1-A(취득시점 자산 구성)는 ③에 남는다 — 카드 안내 문구가 그 관계를 설명. */}
          {/* 🔴 게이트는 `isMixedUseSeparated`(= housing && isMixedUseHouse)다 —
                 종전에는 여기만 `isMixedUseHouse`만 봐서, 겸용을 켠 뒤 자산 종류를
                 토지·상가 등으로 바꾸면 축 A와 겸용 11칸 카드가 **동시에** 떴다.
                 ④ `buildMixedUsePayload`는 `assetKind === "housing"`을 함께 보므로
                 그 11칸에 채운 값은 **전부 버려진다** — 계산에 쓰이지 않는 카드에
                 같은 물건의 토지 면적을 두 번 넣게 되고, 카드 안의 겸용 토글은 이미
                 사라진 상태라 없앨 방법도 없었다(2026-09-07 UI 리뷰). */}
          {isMixedUseSeparated(asset) && (
            <MixedUseAreaInputs asset={asset} onChange={onChange} sectionNum={1} transferDate={transferDate} />
          )}
          {/* ── 축 A: 토지 면적 (시나리오 분기) ──────────────────────────
              ⛔ **자산유형별로 축 A를 끄는 예외를 만들지 말 것**(2026-07-30 U-12).
                 `building`("건물(토지 제외)")을 제외했다가 되돌렸다 — 그 라벨은 「소득세법」
                 제99조 제1항 제1호 나목의 *기준시가 공시 범위*이지 토지 부재가 아니고,
                 부수토지는 가목으로 별도 평가된다. 끄면 토지 면적의 입력 경로가 사라져
                 validate가 "토지 면적을 입력하세요"로 차단하는 dead-end가 된다
                 (`transfer-tax-validate-split.ts:115,155,247`).
                 축 A가 불필요한 자산유형은 `AREA_SCENARIOS_BY_ASSET_KIND` 미등재로 표현한다.
              ⚠️ **일반건물은 예외적으로 등재하되 여기서 제외**한다(O-4) — 시나리오 허용 여부는
                 위 표가 단일 소스여야 `areaResetPatchForAssetKind`가 stale을 정리할 수 있는데,
                 면적 입력은 전용 카드(`AssetAreaGeneralBuilding`)가 이미 담당하기 때문이다.
                 등재만 하고 이 게이트를 안 막으면 같은 면적을 두 곳에서 받게 된다. */}
          {areaScenarioOptions(asset).length > 0 && !isGeneralBuildingAreaAsset(asset) && (
          <>
          <div
            className={cn(
              scenario === "same" &&
                "grid grid-cols-1 sm:grid-cols-2 gap-3 items-end",
            )}
          >
            {/* 여러 필지를 켜면 면적 시나리오는 필지별이다 — 자산 전체 선택은 감춘다(`parcelModeAreaResetPatch`). */}
            {/* data-field — ⑧ D14-5(1990.8.30. 전 상속·증여 토지 + 일부 양도 차단)의 이동 칸 */}
            {!isParcelLand && (
              <div className="space-y-1.5" data-field="areaScenario">
                <label className="block text-sm font-medium">
                  면적 입력 방식
                </label>
                <Select
                  value={asset.areaScenario ?? "same"}
                  onValueChange={(v) => {
                    const next = v as AssetForm["areaScenario"];
                    if (next === "same") {
                      const val =
                        asset.transferArea || asset.acquisitionArea || "";
                      onChange({
                        areaScenario: next,
                        acquisitionArea: val,
                        transferArea: val,
                        replottingConfirmDate: "",
                        entitlementArea: "",
                        allocatedArea: "",
                        priorLandArea: "",
                      });
                    } else if (next === "reduction" || next === "increase") {
                      onChange({
                        areaScenario: next,
                        replottingConfirmDate: "",
                        entitlementArea: "",
                        allocatedArea: "",
                        priorLandArea: "",
                      });
                    } else {
                      onChange({ areaScenario: next });
                    }
                  }}
                >
                  <SelectTrigger className="h-9 w-full" data-testid="area-scenario-select">
                    <span className="text-left">
                      {AREA_SCENARIO_LABEL[asset.areaScenario ?? "same"]}
                    </span>
                  </SelectTrigger>
                  <SelectContent>
                    {areaScenarioOptions(asset).map((sc) => (
                      <SelectItem key={sc} value={sc}>
                        {AREA_SCENARIO_LABEL[sc]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* same: 단일 면적 입력 */}
            {scenario === "same" && (
              <div className="space-y-1" data-field="acquisitionArea">
                <label className="text-xs text-muted-foreground">
                  {AREA_LABEL_BY_ASSET_KIND[asset.assetKind] ??
                    "취득·양도 당시 면적 (㎡)"}
                  <span
                    title="취득·양도 기준시가 = ㎡ 단가 × 이 면적. 공시가격 자동 조회 및 환산취득가 계산에 사용됩니다."
                    className="ml-1 cursor-help"
                  >
                    ⓘ
                  </span>
                </label>
                <DecimalInput
                  value={asset.transferArea}
                  onChange={(v) =>
                    onChange({ acquisitionArea: v, transferArea: v })
                  }
                  placeholder="면적 입력"
                />
              </div>
            )}
          </div>

          {/* partial: 취득·양도 분리 입력 */}
          {scenario === "partial" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1" data-field="acquisitionArea">
                <label className="text-xs text-muted-foreground">
                  취득 당시 면적 (㎡)
                  <span
                    title="처음 취득 시 보유한 전체 면적. 취득 기준시가 = ㎡ 단가 × 이 면적."
                    className="ml-1 cursor-help"
                  >
                    ⓘ
                  </span>
                </label>
                <DecimalInput
                  value={asset.acquisitionArea}
                  onChange={(v) => onChange({ acquisitionArea: v })}
                  placeholder="전체 취득한 면적"
                />
              </div>
              <div className="space-y-1" data-field="transferArea">
                <label className="text-xs text-muted-foreground">
                  양도 당시 면적 (㎡)
                  <span
                    title="이번 양도 계약에서 매매하는 면적. 양도 기준시가 = ㎡ 단가 × 이 면적."
                    className="ml-1 cursor-help"
                  >
                    ⓘ
                  </span>
                </label>
                <DecimalInput
                  value={asset.transferArea}
                  onChange={(v) => onChange({ transferArea: v })}
                  placeholder="이번에 파는 면적"
                />
              </div>
            </div>
          )}

          {/* reduction: 환지처분 (감환지) — 의제취득면적 자동계산 */}
          {scenario === "reduction" && (
            <ReplotReductionFields asset={asset} onChange={onChange} />
          )}

          {/* increase: 환지처분 (증환지) — 경고 + 직접 입력 + 증가분 자동 추가 */}
          {scenario === "increase" && (
            <ReplotIncreaseFields
              asset={asset}
              onChange={onChange}
              onAddAsset={onAddAsset}
              hasIncrementAsset={hasIncrementAsset}
            />
          )}
          </>
          )}

          {/* ── 축 B·C: 건물 연면적 · 바닥면적(정착면적) — 둘 다 표시되면 한 행 ── */}
          <div
            className={cn(
              showFloorArea(asset) &&
                showFootprintArea(asset, hasAppurtenantCard) &&
                "grid grid-cols-1 sm:grid-cols-2 gap-3 items-start",
            )}
          >
          {/* ── 축 B: 건물 연면적 ──────────────────────────────────────── */}
          {showFloorArea(asset) && (
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">
                건물 연면적 (㎡)
                <span
                  title="각 층 바닥면적의 합(건축물대장 연면적). 건물 기준시가 = ㎡당 금액 × 이 면적. 취득·최초공시·양도 3시점 계산에 같은 값이 쓰입니다."
                  className="ml-1 cursor-help"
                >
                  ⓘ
                </span>
              </label>
              <DecimalInput
                value={asset.buildingFloorArea}
                onChange={(v) => onChange({ buildingFloorArea: v })}
                placeholder="건축물대장 연면적"
                data-testid="basic-building-floor-area"
              />
            </div>
          )}

          {/* ── 축 C: 건물 바닥면적(정착면적) ────────────────────────────
              ⚠️ 상가·오피스텔은 여기서 렌더하지 않는다 — `AssetAreaCommercial`
                 카드 안(연면적 자동계산 박스 옆)이 그 자산유형의 입력 자리다.
                 같은 `AssetFootprintField`를 쓰므로 필드·testid는 동일하다. */}
          {showFootprintArea(asset, hasAppurtenantCard) && !isCommercialAreaAsset(asset) && (
            <AssetFootprintField asset={asset} onChange={onChange} />
          )}
          </div>

          {/* ── 부수토지 배율 판정용 소재지 구분 (영 §168의12 · §167의5 · §154⑦ — 배율 동일) ──
              「소득세법 시행령」 제154조 제7항은 **주택** 부수토지 한도라 상가·건물에는
              대응 개념이 없다 → `isFootprintConsumed`로 주택 전용 유지. */}
          {showFootprintArea(asset, hasAppurtenantCard) && isFootprintConsumed(asset) && parseDecimal(asset.buildingFootprintArea) > 0 && (
            <div className="space-y-1 sm:col-span-2">
              <label className="text-xs text-muted-foreground">
                부수토지 소재지 구분
                <span
                  title="정착면적에 곱할 배율을 정합니다. 한도를 넘는 부수토지는 1세대1주택 비과세에서 제외되고 「소득세법」 제104조의3 제1항 제5호의 비사업용 토지가 됩니다."
                  className="ml-1 cursor-help"
                >
                  ⓘ
                </span>
              </label>
              <RadioCardGroup
                name={`appurtenantLandZone-${asset.assetId}`}
                data-field="appurtenantLandZone"
                tone="sky"
                layout="stack"
                columns={3}
                value={asset.appurtenantLandZone ?? ""}
                onChange={(v) =>
                  onChange({ appurtenantLandZone: v as AssetForm["appurtenantLandZone"] })
                }
                options={APPURTENANT_ZONE_OPTIONS}
              />
              <p className="text-caption text-muted-foreground">
                주택 카드 토지(본인 소유일 때)와 함께 양도하는 부수토지 카드 면적의 합이 정착면적의 3배를 넘으면 반드시 선택해야 합니다 — 선택하지 않으면 계산이 막힙니다. 3배 이하이면 선택하지 않아도 한도 초과분이 생기지 않습니다.
              </p>
              <p className="text-caption text-muted-foreground">
                공익사업 수용 양도(양도일 2025-11-28 이후)는 사업인정 고시일 전에 취득한 토지에 한해 사업인정 고시일 전날 현재의 용도지역으로
                구분합니다(「소득세법 시행령」 §154⑦ 후단).
              </p>
            </div>
          )}
        </div>
      )}
      {/* 보유 중 수평 증축(정착면적 증가) — 늘어난 부수토지의 보유요건. 증축 증가분이 있으면 아래 분리 카드도 열린다(같은 술어). */}
      <FootprintExtensionSection asset={asset} onChange={onChange} isNonPrimary={isNonPrimary} />
      {/* #17 — 같은 날 취득 주택의 배율 초과분 분리 입력(기준시가 5칸). 소재지 구분·정착면적·토지 면적이 정해진 뒤에만 열린다(③ 노출 ⇔ ⑧ 필수 ⇔ ④ 전송 ⇔ 엔진). */}
      <HousingExcessSplitCard asset={asset} onChange={onChange} transferDate={transferDate} isNonPrimary={isNonPrimary} />
      {/* 양도일 2009.3.16.~2015.12.31.이고 배율 초과분이 있는 주택 — 초과분(비사업용 토지)의 8호 중과 유예 요건(지정지역 여부). 초과 판정은 위 카드와 같은 함수다. */}
      {housingExcessAreaOfAsset(asset, transferDate) > 0 && (
        <NblDesignatedAreaQuestion
          transferDate={transferDate}
          value={asset.isDesignatedArea}
          onChange={(isDesignatedArea) => onChange({ isDesignatedArea })}
          idSuffix={`housing-${asset.assetId ?? "primary"}`}
          subject="배율 초과 부수토지(비사업용 토지)"
        />
      )}
      {/* NBL2611-C4 — 배율 초과분(주택 부수토지)을 비사업용 토지로 보지 않는 사유. 수용 의제는 「공익수용」 카드의 사업인정고시일(영 §168의14③3호),
          유예는 NBL 섹션과 같은 입력(영 §168의14①). 노출·④ 전송·⑧ 검증이 같은 술어(`housingExcessGraceApplies`)다.
          NBL2611-C5 — 겸용주택은 같은 칸을 주택분 부수토지 초과분에 쓴다(위 겸용 면적 카드 아래에 이어서 보인다). */}
      {housingExcessGraceApplies(asset, transferDate) && (
        <div className="space-y-2" data-testid="housing-excess-grace">
          {isMixedUseSeparated(asset) && (
            <p className="text-caption text-muted-foreground leading-snug" data-testid="housing-excess-grace-mixed">
              겸용주택은 주택분 부수토지의 배율 초과분에만 적용합니다. 상가분 부수토지는 이 판정을 하지 않습니다 — 확인 필요.
            </p>
          )}
          {asset.transferCause === "public_expropriation" && (
            <ToneCard tone="amber" title="공익수용 — 사업인정고시일로 초과분을 판정합니다">
              <p className="text-xs text-amber-800 dark:text-amber-200 leading-snug">
                배율 초과분은 사업인정고시일 전에 취득한 토지(고시일이 2006.12.31. 이전이거나 취득일이 고시일부터 일정 기간 이전)이면 비사업용 토지로 보지 않습니다
                (「소득세법 시행령」 §168의14③3호). 「공익수용」 카드의 사업인정고시일을 입력하세요 — 비어 있으면 의제하지 않고 초과분을 비사업용으로 계산합니다 — 확인 필요.
              </p>
            </ToneCard>
          )}
          <GracePeriodSection asset={asset} onAssetChange={onChange} transferDate={transferDate} />
        </div>
      )}
    </>
  );
}
