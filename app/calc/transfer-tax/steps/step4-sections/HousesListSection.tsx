"use client";

/**
 * HousesListSection — 다른 보유 주택 목록 + 중과 유예 조건 (Step 4 섹션)
 *
 * ## 구조
 *  - 상단: 양도 주택 소재지 (양도 물건 주소에서 자동 판정 — 읽기 전용)
 *  - 중단: 주택 테이블 (행: 번호·지역·취득일·공시가격·특례배지·편집버튼)
 *         행 편집 버튼 → 모달(Dialog) 오픈 → HouseEntryEditor
 *  - 하단: gracePeriod 섹션 (ToggleCard, 노출 조건: 1세대 + 보유주택 2채↑)
 *
 * ## 정책 (강제)
 *  - useEffect→store 미러링 금지 (onChange 직접 set)
 *  - 자동 안분 fallback 금지
 *  - ToggleCard/RadioCardGroup 전용 (native checkbox/radio 금지)
 *  - gracePeriod OFF 시 form.gracePeriod = undefined (onChange 직접)
 *  - Tailwind 정적 색조 매핑 (동적 bg-${tone} 금지)
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { createHouseEntry } from "@/lib/stores/house-entry-factory";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import {
  sellingHouseExclusionVisible,
  sellingHouseTwoHouseExclusionVisible,
  sellingHouseLongTermRentalVisible,
} from "@/lib/calc/house-count-inputs-scope";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { MarriageNewAcquisitionQuestion } from "@/components/calc/transfer/MarriageNewAcquisitionQuestion";
import { HouseEntryEditor } from "@/components/calc/transfer/HouseEntryEditor";
import { SellingHouseOriginBlock } from "@/components/calc/transfer/SellingHouseOriginBlock";
import { redevShopQuestionVisible } from "@/lib/calc/selling-house-origin-scope";
import { sellingHouseOriginQuestionVisible } from "@/lib/calc/selling-house-origin-scope";
import { sellingOriginHouseRows } from "@/lib/calc/card-rental-house-count";
import { RedevOriginalMemberShopToggle } from "@/components/calc/transfer/RedevOriginalMemberShopToggle";
import type { MergeContext } from "@/lib/calc/merge-house-origin";
import { spouseHoldingQuestionApplies, spouseHoldingRowRole } from "@/lib/calc/spouse-holding-scope";
import { deriveOneHouseFactsFromHouses } from "@/lib/calc/one-house-row-facts";
import { PresaleRightsSection } from "@/components/calc/transfer/PresaleRightsSection";
import { SellingHouseExclusionSection } from "@/components/calc/transfer/SellingHouseExclusionSection";
import { SellingHouseCoInheritedSection } from "@/components/calc/transfer/SellingHouseCoInheritedSection";
import { sellingCoInheritedVisible } from "@/lib/calc/selling-co-inherited";
import { SellingHouseLongTermRentalSection } from "@/components/calc/transfer/SellingHouseLongTermRentalSection";
import { SellingHouseTaxIncentiveRentalSection } from "@/components/calc/transfer/SellingHouseTaxIncentiveRentalSection";
import { sellingHouseTaxIncentiveRentalVisible } from "@/lib/calc/tax-incentive-rental-scope";
import { SellingHouseTwoHouseExclusionSection } from "@/components/calc/transfer/SellingHouseTwoHouseExclusionSection";
import { SellingHouseSmallHouseFactsSection } from "@/components/calc/transfer/SellingHouseSmallHouseFactsSection";
import { sellingSmallHouseFactsSectionVisible } from "@/components/calc/transfer/SellingHouseSmallHouseFactsSection";
import { SellingHousePreDesignationContractSection } from "@/components/calc/transfer/SellingHousePreDesignationContractSection";
import { preDesignationContractInScopeOf } from "@/lib/calc/pre-designation-contract-scope";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { deriveHouseRegionFromCode } from "@/lib/calc/house-region";
import { HOUSE_REGION_LABEL } from "@/lib/calc/house-region";
import { otherUocRowNumberOf } from "@/lib/calc/house-row-required-issues";
import { computeHouseCountDivergence } from "@/lib/calc/house-count-divergence";
import { householdFactsKindOfForm } from "@/lib/calc/household-facts-asset";
import { housesPatchWithDerivedCount, presaleRightsPatchWithConfirmClear } from "@/lib/calc/household-house-count";
import { sameDayOrderApplies } from "@/lib/calc/household-house-count";
import { sameDayOrderNotice } from "@/lib/calc/same-day-transfer-notice";
import { inventoryHouseApplies } from "@/lib/calc/inventory-house-scope";
import { popDeclineQuestionAsset } from "@/lib/calc/pop-decline-71-2-scope";
import { rosterOriginQuestionOpen } from "@/lib/calc/roster-origin-question";
import { secondHomeCompareQuestionOpen } from "@/lib/calc/second-home-compare-question";
import { housesOwnedAtTransfer } from "@/lib/calc/household-house-count";
import { primaryAcquisitionDateOf } from "@/lib/calc/transfer-tax-api-carryover";
import { legacyOutsideCapitalUndated } from "@/lib/calc/legacy-outside-capital";
import { LEGACY_OUTSIDE_CAPITAL_MESSAGE } from "@/lib/calc/legacy-outside-capital";
import type { TransferFormData, HouseEntry } from "@/lib/stores/calc-wizard-store";
import { Button } from "@/components/ui/button";
import { GracePeriodSection } from "./GracePeriodSection";
import { HouseTableRow } from "./HouseTableRow";

// ============================================================
// 메인 컴포넌트
// ============================================================

export function HousesListSection({
  form,
  onChange,
  hideGracePeriod = false,
  hideSellingHouseExclusion = false,
  hideSpouseOwned = false,
  mergeContext,
  countExclusionEnabled = false,
  countExclusionApplies,
  judgmentMenu = false,
  hideSurchargeInputs = false,
  taxIncentiveRentalEnabled = true,
  householdGiftEnabled = false,
}: {
  form: TransferFormData;
  onChange: (d: Partial<TransferFormData>) => void;
  /**
   * 중과 경과조치(§167의3①12의2 나·다목) 하위 섹션을 숨긴다 — **중과 한시배제 창 전용**.
   *
   * 창 안(양도일 ≤ 2026-05-09)에서는 `checkGracePeriodExemption`의 **가목 우선 게이트**가
   * `gracePeriod` 내용과 무관하게 `suspended: true`를 반환하므로(`multi-house-surcharge-exclusion.ts:156`
   * — `GRACE_PERIOD_A_DEADLINE`은 `SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end` 단일 출처)
   * 나·다목 입력은 **증명 가능한 no-op**이다. 목록 자체는 §155②③·§89② 비과세 축 때문에 열지만,
   * 이 섹션만 계속 닫아 둔다.
   *
   * ⚠️ ⑧ `transfer-tax-validate.ts`의 gracePeriod 검증도 같은 조건으로 건너뛴다 —
   *    안 그러면 「보이지 않는 필드 차단」이 된다.
   */
  hideGracePeriod?: boolean;
  /**
   * 양도 주택 전용 **중과배제** 특례 2섹션(§167의10①3·7호 · 3주택+)을 숨긴다 —
   * **1세대1주택 비과세 판정 메뉴 전용**(계획서 §3.2-C · F-1).
   *
   * 🔑 그 두 섹션은 파일 머리 주석이 밝히듯 **중과 축**(영 §167의10)이고 비과세 판정과 무관하다.
   *    판정 메뉴는 `sellingHouseExclusion`을 API 본문에 **싣지도 않으므로**
   *    (`one-house-exemption-api.ts`), 그대로 두면 **입력해도 아무 데도 가지 않는 칸**이 된다.
   *
   * ⚠️ 계산기는 이 prop을 넘기지 않는다 — 기본값 `false`로 **동작 불변**이다.
   *    「수정 없이 재사용」 전제가 여기서 한 번 깨지며, 그 범위는 이 prop 하나로 한정된다.
   */
  hideSellingHouseExclusion?: boolean;
  /**
   * 「양도일 현재도 배우자 쪽이 보유하나요」 질문(§167의3⑨·§167의4⑤ **중과 축**, 결정 #47)을 숨긴다 — **판정 메뉴 전용**.
   * 판정 route는 중과 엔진을 부르지 않아 이 값이 결과를 바꾸지 않는다(2026-09-29 route probe —
   * 켜고 끈 응답이 동일). 판정 메뉴에서 넘어온 「배우자 쪽」 행은 응답 없이 도착하고 계산기 ⑧이 응답을 요구한다.
   * 질문의 노출 게이트는 `spouseHoldingQuestionApplies`(혼인 5년 안 양도·3주택↑·중과가 걸리는 양도)다.
   */
  hideSpouseOwned?: boolean;
  /**
   * §155④⑤ 합가 — 넘기면 행 편집 창에 합가 전 보유 쪽을 묻고 표에 배지를 단다(판정 메뉴·계산기 공통).
   * 게이트(합가 칸이 보이고 합가일이 있을 때)는 호출부가 건다 — 계산기도 합가일이 있으면 넘긴다
   * (`Step4.tsx`·`SurchargeJudgmentSection.tsx`의 `mergeContextOf(form)`). 넘기지 않은 화면은 합가일이 없는 경우뿐이다.
   */
  mergeContext?: MergeContext;
  /** 조특법 주택 수 제외(행 편집 ⑥·「특례」 배지) — 게이트는 호출부(`HouseCountExemptionInputs`)가 정한다. */
  countExclusionEnabled?: boolean;
  /** 행 선언을 판정에 쓰는가(배지 한정) — `HouseTableRow`로 넘긴다. */
  countExclusionApplies?: (house: HouseEntry) => boolean;
  /**
   * **1세대1주택 비과세 판정 메뉴**다 — 명시 prop이다. `hideSellingHouseExclusion` 등 다른 숨김 prop에서 추론하지 않는다
   * (그 prop들은 각자 한 축만 말한다 — `feedback_ui_mode_flag_not_domain_semantics`). 켜면:
   *  - 머리말·빈 상태·C-1 안내가 계산기 문맥(중과 판정용·선택·① 칸)을 말하지 않는다(S14a-12).
   *  - 「분양권·조합원입주권이 없습니다」 확인 토글을 그리지 않는다(S10-9) — 판정 메뉴는 「입력 안 함」과 「없음」을
   *    구별하는 확인을 두지 않는다(2026-10-06 사용자 결정 · route가 `householdNoPresaleRightsConfirmed: true`로 고정).
   * 계산기는 넘기지 않아 동작 불변이다. 중과 전용 입력의 개폐는 이 prop이 아니라 아래 `hideSurchargeInputs`다(P0).
   */
  judgmentMenu?: boolean;
  /** 행 편집 창의 중과 전용 입력과 「조특법 감면」 배지를 닫는다(S14a-9) — 1주택 판정 메뉴. 값은 `judgmentMenuFlags`. */
  hideSurchargeInputs?: boolean;
  /** 행 편집 창의 §167의3①3호 칸 — 계산기 기본 열림. */
  taxIncentiveRentalEnabled?: boolean;
  /** 행 편집 창의 P4 양론 C1 「동일세대원에게 증여」 질문 — 계산기 기본 닫힘. */
  householdGiftEnabled?: boolean;
}) {
  const houses = form.houses;
  const [editingId, setEditingId] = useState<string | null>(null);
  // 결정 #47 — 「양도일 현재도 배우자 쪽이 보유하나요」 질문 노출(⑧과 같은 술어). 1세대1주택 판정 메뉴는 묻지 않는다(`hideSpouseOwned`). 다주택 중과 판정 메뉴는 묻고, 계산기와 같은 술어·같은 문구 함수로 ⑧이 요구한다(MHS2612-Q1).
  const spouseHoldingOpen = !hideSpouseOwned && spouseHoldingQuestionApplies(form);

  /**
   * 명부 patch — **파생 주택 수를 같은 patch 에 싣는다**(Q-8 후속).
   * 세 쓰기 지점(추가·삭제·수정)이 전부 이걸 거친다. 한 곳이라도 빠지면 그 경로로만
   * 스칼라가 어긋나므로 `onChange({ houses })` 를 직접 부르지 말 것.
   */
  function patchHouses(next: HouseEntry[], base: TransferFormData = form) {
    return housesPatchWithDerivedCount(
      next,
      householdFactsKindOfForm(base), // NH-14 — 첫 자산이 주택이 아니어도 함께 양도 주택이 기준이다(Step4 ①·④·⑧과 같은 leaf)
      // OH-34: 레거시 표식이 켜져 있으면 스칼라를 덮지 않는다(전환 버튼만이 끈다).
      base.legacyHouseCountPrecedence ?? false,
      base.transferDate,
    );
  }

  /**
   * 🔴 **가장 최근에 그려진 폼**(S14a-6) — 비동기 응답(공시가격 「조회」·용도지역 조회)이 `updateHouse`를 **응답 시점에**
   *    부르는데, 그 함수가 닫아 둔 `houses`는 **요청 시점 렌더**의 것이다. 응답을 기다리는 동안 같은 행을 고치면(아파트 토글·
   *    농어촌 유형) 응답이 그 편집을 옛 `houses`로 덮었다. 응답은 「최신 행에 patch만 더해야」 한다.
   *    ref는 effect에서 갱신한다(렌더 중 쓰기 금지) — store로 값을 미러링하는 것이 아니라 호출 시점의 최신 prop을 읽을 뿐이다.
   */
  const latestFormRef = useRef(form);
  useEffect(() => {
    latestFormRef.current = form;
  });

  // 양도 주택 소재지 — 양도 물건(assets[0]) 주소에서 자동 판정 (사용자 수동 선택 폐지)
  const sellingRegionCode = form.assets?.[0]?.regionCode;
  const sellingRegionLabel = HOUSE_REGION_LABEL[deriveHouseRegionFromCode(sellingRegionCode)];

  // 편집 중인 주택 (모달 오픈용)
  const editingHouse = editingId ? houses.find((h) => h.id === editingId) ?? null : null;

  function addHouse() {
    const newHouse = createHouseEntry(`house_${Date.now()}`);
    onChange(patchHouses([...houses, newHouse]));
    // 추가 즉시 편집 모달 오픈
    setEditingId(newHouse.id);
  }

  function removeHouse(id: string) {
    onChange(patchHouses(houses.filter((h) => h.id !== id)));
    if (editingId === id) setEditingId(null);
  }

  function updateHouse(id: string, patch: Partial<HouseEntry>) {
    const latest = latestFormRef.current;
    onChange(patchHouses(latest.houses.map((h) => (h.id === id ? { ...h, ...patch } : h)), latest));
  }

  // gracePeriod 노출 조건: 1세대 + (주택 + 양도일 현재 분양권·입주권) 수 2 이상 + (보유 주택 OR 분양권·입주권) 1건 이상 (MHS2612-MS-04).
  // SR1225-10 — §155⑳ 카드의 임대 호도 주택 수와 「1건 이상」에 든다.
  // 보유 항목 0건이면 엔진이 gracePeriod를 소비하지 않으므로(houses[] 경로 전용 — rate-calc:307·helpers:783)
  // 위젯·API 전송(housesPayload && gracePeriod)·엔진 사용을 일치시켜 침묵 무시(silent omission) 차단.
  // 술어는 ④ 전송·⑧ validate와 **같은 함수**다 (Q03 — `gracePeriodInScope`).
  // 종전에는 세 층이 각자 조건을 적어 갈라졌다. `hideGracePeriod`는 상위(Step4)가 한시배제 창
  // 분기에서 명시로 닫는 축이라 그대로 둔다 — 술어도 같은 창을 보므로 중복이지 모순이 아니다.
  const showGracePeriod = !hideGracePeriod && gracePeriodInScope(form);
  // SR1225-10 — 취득 경위 질문의 「다른 주택」 수. ④·⑧과 같은 leaf · 1주택 판정 메뉴는 중과 축이 아니라 카드 임대 호를 세지 않는다.
  const originHouseRows = hideSurchargeInputs ? houses.length + form.presaleRights.length : sellingOriginHouseRows(form);

  // ①(세대 보유 주택 수) ↔ ④(다른 보유 주택 목록) 정합성 안내 (표시 전용 — 계획서 §2·§3).
  // 배제규칙은 엔진 전용이라 UI 재계산 금지 → 구조적 개수만 대조(useMemo 파생, store 미기록).
  /**
   * OH-30 — 세대 단위 레거시 §155 사실만 있고 **행 지정이 없는가**.
   * 도출 leaf가 내보내는 `fromLegacyOnly`를 그대로 읽는다(화면이 규칙을 재구현하지 않는다).
   */
  const legacyOneHouseFacts = useMemo(
    () =>
      deriveOneHouseFactsFromHouses(form.houses, {
        culturalHeritageHouseSpecial: form.culturalHeritageHouseSpecial,
        ...(form.ruralHouseSpecial && form.ruralHouseKind
          ? {
              ruralHouse: {
                kind: form.ruralHouseKind as "inherited" | "farm_exit" | "return_to_farm",
                isOutsideCapitalEupMyeon: form.ruralHouseOutsideCapitalEupMyeon,
              },
            }
          : {}),
        ...(form.unavoidableOutsideCapitalSpecial
          ? {
              unavoidableOutsideCapitalHouse: {
                reason: form.unavoidableOutsideCapitalReason as
                  | "study"
                  | "work"
                  | "illness"
                  | "other",
              },
            }
          : {}),
      }, form.transferDate).fromLegacyOnly,
    [
      form.houses,
      form.transferDate,
      form.culturalHeritageHouseSpecial,
      form.ruralHouseSpecial,
      form.ruralHouseKind,
      form.ruralHouseOutsideCapitalEupMyeon,
      form.unavoidableOutsideCapitalSpecial,
      form.unavoidableOutsideCapitalReason,
    ],
  );

  const householdKind = householdFactsKindOfForm(form);
  // 해소일 없는 옛 세대 단위 §155⑧ 선언 — ⑧이 막는 값(입주권 판정 본문은 싣지 않는다).
  const outsideCapitalBlocks = legacyOutsideCapitalUndated(form, householdKind) && !(judgmentMenu && householdKind === "right_to_move_in");
  const divergence = useMemo(
    () =>
      computeHouseCountDivergence({
        primaryKind: householdKind,
        householdHousingCount: form.householdHousingCount,
        houses: form.houses,
        presaleRights: form.presaleRights,
        transferDate: form.transferDate,
      }),
    [householdKind, form.householdHousingCount, form.houses, form.presaleRights, form.transferDate],
  );

  /**
   * §154⑨ 같은 날 양도 — 순서를 고르지 않았을 때의 고지(파생·표시 전용). 결론을 가를 수 있을 때(세대 주택 수 2채 이상)만 낸다.
   * 술어·문구는 `same-day-transfer-notice.ts` 한 곳이다 — 결과 화면도 같은 함수를 읽는다.
   */
  const sameDayNotice = useMemo(
    () =>
      sameDayOrderNotice({
        primaryKind: form.assets?.[0]?.assetKind,
        houses: form.houses,
        transferDate: form.transferDate,
      }),
    [form.assets, form.houses, form.transferDate],
  );

  return (
    <div data-field="houses" className="space-y-3">
      {/* ── 양도 주택 소재지 ── */}
      <div className="rounded-lg border border-border/80 bg-muted/20 px-4 py-4 space-y-3">
        <p className="text-sm font-medium">
          다른 보유 주택 목록{" "}
          {/*
            「선택」이 아니다 — 이 명부가 세대 주택 수의 정본이고 ⑧이 행을 넣거나 「없음」을 확인하라고 요구한다(결정 #41).
            주택 수는 건마다 **양도일 현재**로 센다(소득세법 시행령 §154①). 계산기·판정 메뉴 2단계가 같은 머리글을 쓴다.
          */}
          <span className="text-xs text-muted-foreground font-normal">(양도일 현재 보유 기준)</span>
        </p>

        {/* 양도 주택 소재지 — 양도 물건 주소에서 자동 판정 (읽기 전용) */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="shrink-0 text-xs font-medium text-muted-foreground">양도 주택 소재지</span>
          {sellingRegionCode ? (
            <ToneCard tone="rose" bodyClassName="" className="flex-1 px-3 py-2">
              <span className="text-sm font-medium">{sellingRegionLabel}</span>
              <span className="ml-2 text-xs text-muted-foreground">
                양도 물건 주소에서 자동 판정
              </span>
            </ToneCard>
          ) : (
            <ToneCard tone="amber" bodyClassName="" className="flex-1 px-3 py-2">
              {/*
                🔴 종전 문구는 「**1단계**에서 양도 물건 주소를 입력하세요」였다. 이 컴포넌트는
                   계산기와 판정 메뉴가 **함께 쓰는데**, 계산기는 1단계 자산 카드
                   (`AssetSectionBasic.tsx:315`)가 맞고 판정 메뉴는 ② 양도 대상 주택 화면이다.
                   판정 메뉴에는 주소 입력이 **아예 없던 시기**가 있어(2026-09-23 신설 전)
                   따라갈 경로가 없는 안내가 상시 노출됐다. ⇒ 단계 번호를 빼고 **양쪽에서 참인**
                   문구로 둔다(prop을 하나 더 꿰는 것보다 얕다).
              */}
              <p className="text-xs">
                양도 물건의 소재지 주소가 없어 <b>{HOUSE_REGION_LABEL.capital}</b> 기본값이 적용됩니다. 정확한
                판정을 위해 <b>양도 대상 주택</b>의 소재지 주소를 입력하세요.
              </p>
            </ToneCard>
          )}
        </div>

        {/* 양도 주택이 기존주택의 연장이면 §155① · §156의2 · §156의3의 종전주택 취득일을 헐기 전 주택 취득일로 본다(결정 #43 하위 2) — 명부 행 · 분양권·입주권 행이나 (중과 축이면) §155⑳ 카드의 임대 호가 있을 때 묻는다. */}
        {/* §154⑧1호 — 비과세를 판정하는 화면은 다른 주택·권리가 없어도 자가 재건축을 묻는다(중과 전용 메뉴 제외) */}
        {form.assets?.[0]?.assetKind === "housing" && !form.assets[0].isMixedUseHouse && (sellingHouseOriginQuestionVisible(form.assets[0], originHouseRows) || !(judgmentMenu && !hideSurchargeInputs)) && (
          <SellingHouseOriginBlock
            judgmentMenu={judgmentMenu}
            hideSurchargeInputs={hideSurchargeInputs}
            noHouseRows={houses.length === 0}
            rebuildOnly={!sellingHouseOriginQuestionVisible(form.assets[0], originHouseRows)}
            hasRights={form.presaleRights.length > 0}
            asset={form.assets[0]}
            onUpdate={(patch) => onChange({ assets: form.assets.map((a, i) => (i === 0 ? { ...a, ...patch } : a)) })}
          />
        )}

        {/* 집행기준 104-0-9 — 「재개발/재건축 APT」 자산 종류(토지만 출자한 원조합원 완공APT)의 상가 출자 질문. 중과 전용이라 1주택 판정 메뉴는 닫는다. */}
        {!hideSurchargeInputs && redevShopQuestionVisible(form.assets?.[0], originHouseRows) && (
          <RedevOriginalMemberShopToggle
            asset={form.assets[0]}
            onUpdate={(patch) => onChange({ assets: form.assets.map((a, i) => (i === 0 ? { ...a, ...patch } : a)) })}
          />
        )}

        {/* MHS2612-MS-15 — 혼인 배우자 차감 창의 새 취득 질문(창 판정이 행별 배우자 보유 질문보다 먼저). 1주택 메뉴는 숨긴다. */}
        <MarriageNewAcquisitionQuestion
          form={form}
          hidden={hideSpouseOwned}
          onChange={(v) => onChange({ marriageNewAcquisition: v })}
        />

        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">
            양도일 현재 양도하는 주택 외에 세대 구성원이 보유한 주택을 입력하세요. 이미 양도한 주택은 넣지 않고,
            같은 날 양도하는 다른 주택은 넣은 뒤 편집에서 양도 순서를 고릅니다.
          </p>
          <button
            type="button"
            onClick={addHouse}
            className="shrink-0 text-sm font-medium text-primary hover:underline"
          >
            + 주택 추가
          </button>
        </div>

        {houses.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {judgmentMenu
              ? "없음 — 세대의 다른 주택을 모두 입력하세요. 비워 두면 다른 주택이 없는 것으로 판정합니다."
              : "없음 — 주택 추가 시 정밀 주택 수 산정이 적용됩니다."}
          </p>
        ) : (
          /* 주택 목록 테이블 */
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-xs min-w-[480px]">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium w-8">No.</th>
                  <th className="px-3 py-2 text-left font-medium">지역</th>
                  <th className="px-3 py-2 text-left font-medium">취득일</th>
                  <th className="px-3 py-2 text-right font-medium">공시가격</th>
                  <th className="px-3 py-2 text-left font-medium">특례</th>
                  <th className="px-3 py-2 text-right font-medium w-20"></th>
                </tr>
              </thead>
              <tbody>
                {houses.map((h, idx) => (
                  <HouseTableRow
                    key={h.id}
                    house={h}
                    idx={idx}
                    onEdit={() => setEditingId(h.id)}
                    onRemove={() => removeHouse(h.id)}
                    mergeContext={mergeContext}
                    countExclusionEnabled={countExclusionEnabled}
                    countExclusionApplies={countExclusionApplies}
                    transferDate={form.transferDate}
                    sameDayApplies={sameDayOrderApplies(form.assets?.[0]?.assetKind)}
                    inventoryApplies={inventoryHouseApplies(form.assets?.[0]?.assetKind)}
                    hideSurchargeInputs={hideSurchargeInputs}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {sameDayNotice && (
          <div data-testid="same-day-order-notice">
            <ToneCard tone="amber" bodyClassName="" className="px-3 py-2">
              <p className="text-xs leading-relaxed">{sameDayNotice}</p>
            </ToneCard>
          </div>
        )}

        {/*
          ── OH-30 — 레거시 §155 사실이 「어느 주택인지」 미지정 (D-6 4) ──

          🔴 옛 record는 §155⑥⑦⑧을 **세대 단위 값**으로만 들고 있어 어느 행인지 알 수 없다.
             자동 배정하면 틀린 주택에 사실을 붙이게 되므로 **지정하지 않고 밝힌다**.
             세액은 저장 당시와 같다 — 어댑터가 레거시 값을 그대로 쓴다(OH-21). 해소일 없는 §155⑧만은 ⑧이 막는다(아래 안내).
        */}
        {legacyOneHouseFacts && (
          <ToneCard tone="violet" bodyClassName="" className="px-3 py-2">
            <p className="text-xs leading-relaxed" data-testid="one-house-legacy-unassigned">
              저장된 <b>1세대1주택 특례 사실</b>(§155⑥1호 문화유산 · §155⑦ 농어촌 · §155⑧ 수도권 밖
              부득이)이 <b>어느 주택인지 지정되지 않았습니다</b>.{" "}
              {outsideCapitalBlocks
                ? "사유 해소일이 없는 수도권 밖 부득이 선언은 아래 안내대로 정리해야 계산됩니다."
                : "계산은 저장 당시와 같은 값으로 합니다."}{" "}
              해당 주택 행의 <b>편집 → ⑤ 1세대1주택 비과세 특례 사실</b>에서 지정하면
              명부가 정본이 됩니다. 특히 <b>§155⑥1호 문화유산</b>은 행에 지정해야 다주택 중과에서도
              빠집니다(영 §167의3①6호) — 세대 단위 값만으로는 어느 주택인지 알 수 없어 중과
              판정에 쓸 수 없습니다.
            </p>
          </ToneCard>
        )}

        {/* 옛 §155⑧ 선언에 해소일이 없으면 ⑧·⑫가 막는다 — 세대 단위 값은 고칠 칸이 없어 여기서 지운다(입주권 판정 본문은 싣지 않는다). */}
        {outsideCapitalBlocks && (
          <ToneCard tone="amber" bodyClassName="" className="px-3 py-2">
            <div className="space-y-1.5" data-field="unavoidableOutsideCapitalSpecial">
              <p className="text-xs leading-relaxed">{LEGACY_OUTSIDE_CAPITAL_MESSAGE}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="legacy-outside-capital-remove"
                onClick={() => onChange({ unavoidableOutsideCapitalSpecial: false, unavoidableOutsideCapitalResolvedDate: "" })}
              >
                이 선언 삭제
              </Button>
            </div>
          </ToneCard>
        )}

        {/* ── ①↔④ 정합성 안내 (표시 전용) ── */}
        {/* ⚠️ OH-34 표식이 켜져 있으면 이 문장은 **거짓**이다(계산이 스칼라로 간다) — 숨긴다.
            그 상태의 안내는 아래 레거시 카드가 대신한다. */}
        {divergence.showPrecedence && !form.legacyHouseCountPrecedence && (
          <ToneCard tone="sky" bodyClassName="" className="px-3 py-2">
            <p className="text-xs leading-relaxed">
              <b>세대 주택 수</b>는 이 <b>다른 보유 주택 목록</b> 기준으로 산정됩니다 —{" "}
              {divergence.selfOffset === 0 ? (
                <><b>조합원입주권 비과세 판정</b>(소득세법 §89①4호)입니다.</>
              ) : judgmentMenu && !hideSurchargeInputs ? (
                // 중과 판정 메뉴(`hideSurchargeInputs:false`)는 비과세 판정이라고만 말하지 않는다 — 중립 문구(MHS2612-MS-61 · Q-P07-4)
                <>이 판정 메뉴의 판정입니다.</>
              ) : judgmentMenu ? (
                // 1세대1주택 판정 메뉴는 중과를 판정하지 않고 ① 세대 보유 주택 수 칸도 없다. (주택 수는 명부에서만 나온다 — S14a-12)
                <><b>1세대1주택 비과세 판정</b>입니다.</>
              ) : (
                <>중과 2주택·3주택 판정(배제규칙 반영)과 <b>1세대1주택 비과세 판정</b> 모두입니다.</>
              )}
              {!judgmentMenu && <> ① <b>세대 보유 주택 수</b>는 목록이 비어 있을 때만 사용됩니다.</>}
            </p>
          </ToneCard>
        )}
        {/* OH-34 — 저장 당시 스칼라가 명부와 어긋난 **이력을 복원**한 경우.
            계산은 저장 당시 값으로 하고(세액 보존), 명부로 넘어가는 것은 사용자가 고른다. */}
        {divergence.showMismatch && form.legacyHouseCountPrecedence && (
          <ToneCard tone="amber" bodyClassName="" className="px-3 py-2">
            <div className="space-y-1.5" data-testid="house-count-legacy-precedence">
              <p className="text-xs leading-relaxed">
                저장 당시 직접 입력한 주택 수(<b>{divergence.declared}채</b>)와 목록
                (<b>{divergence.structuralCount}채</b>, {divergence.selfOffset === 0 ? "양도 입주권 제외" : "양도주택 포함"})가 다릅니다 — 저장 당시 세액을
                유지하려고 계산은 <b>{divergence.declared}채</b>로 합니다. 누락된 주택을 목록에
                보완하거나, 목록 기준으로 전환하세요.{" "}
                <span className="text-muted-foreground">(분양권·입주권은 별도 집계)</span>
              </p>
              <button
                type="button"
                data-testid="house-count-adopt-roster"
                onClick={() =>
                  onChange({
                    legacyHouseCountPrecedence: false,
                    householdHousingCount: String(divergence.structuralCount),
                  })
                }
                className="rounded-md border border-amber-400 bg-amber-100/60 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 transition-colors dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200"
              >
                목록 기준({divergence.structuralCount}채)으로 전환
              </button>
            </div>
          </ToneCard>
        )}
        {divergence.showMismatch && !form.legacyHouseCountPrecedence && (
          <ToneCard tone="amber" bodyClassName="" className="px-3 py-2">
            <p className="text-xs leading-relaxed" data-testid="house-count-mismatch">
              ① 세대 보유 주택 수(<b>{divergence.declared}채</b>)와 목록의 주택 수
              (<b>{divergence.structuralCount}채</b>, {divergence.selfOffset === 0 ? "양도 입주권 제외" : "양도주택 포함"})가 다릅니다 — 계산은{" "}
              <b>목록의 {divergence.structuralCount}채</b>로 합니다. 누락된 주택을 추가하거나
              ①을 실제 세대 보유 주택 수에 맞게 조정하세요. <span className="text-muted-foreground">(분양권·입주권은 별도 집계)</span>
            </p>
          </ToneCard>
        )}
      </div>

      {/* ── 분양권·입주권 ── PR-D(2026-10-05) — 「없음」 확인 토글(목록 0행) + 행 추가 시 해제. */}
      <PresaleRightsSection
        rights={form.presaleRights}
        onChange={(presaleRights) => onChange(presaleRightsPatchWithConfirmClear(presaleRights))}
        showSpouseOwned={spouseHoldingOpen}
        primaryKind={householdKind}
        confirmed={form.householdNoPresaleRightsConfirmed}
        // 판정 메뉴는 확인 토글을 두지 않는다 → 평문 「없음」(S10-9). 계산기는 ⑧ 관문이라 그대로 둔다.
        onConfirmedChange={judgmentMenu ? undefined : (v) => onChange({ householdNoPresaleRightsConfirmed: v })}
        transferDate={form.transferDate}
        // SR1225-43 — 계산기 · 다주택 중과 판정 메뉴(1주택 판정 메뉴는 `hideSurchargeInputs`)
        askRightValue={!hideSurchargeInputs}
      />

      {/* ── 양도 주택 자체 중과배제 특례 (2주택 이상 — §167의3①·§167의10①2호) ──
          🔴 「담긴 값이 있으면」도 연다 (2026-09-07 대장 재대조). 토글을 켠 뒤 주택수를 1채로
             낮추면 섹션이 사라지는데 ⑧(`transfer-tax-validate.ts`)은 켜진 토글의 기간(년)을
             계속 요구해, 그 토글을 끌 화면이 없는 dead-end가 됐다. 술어는 leaf 단일 소스. */}
      {/* ── 양도 주택이 공동상속주택 소수지분 (MHS2612-COINH · 영 §167의3②2호) ──
          노출·④·⑧은 `sellingCoInheritedVisible`·`sellingCoInheritedFactScope` 한 leaf. 1주택 판정 메뉴는 `hideSellingHouseExclusion`으로 닫힌다.
          엔진 순서(자체 배제 1.5가 배제 3보다 앞)와 화면 순서를 맞추려고 `SellingHouseExclusionSection` 바로 앞에 한 번만 둔다. */}
      {!hideSellingHouseExclusion && sellingCoInheritedVisible(form) && (
        <SellingHouseCoInheritedSection
          value={form.sellingHouseExclusion}
          onChange={(sellingHouseExclusion) => onChange({ sellingHouseExclusion })}
        />
      )}

      {!hideSellingHouseExclusion && sellingHouseExclusionVisible(form) && (
        <SellingHouseExclusionSection
          value={form.sellingHouseExclusion}
          onChange={(sellingHouseExclusion) => onChange({ sellingHouseExclusion })}
          askEmployeeHousingUsage={judgmentMenu}
        />
      )}

      {/* ── 양도 주택 2주택 전용 배제 특례 (§167의10①3호·7호) ──
          두 호는 **양도하는 주택 자신**에도 적용된다(F-16). 종전에는 「다른 보유 주택」 행에만
          입력이 있어 양도 주택에는 경로가 없었다. dead-end 회피는 위 섹션과 같은 규칙. */}
      {!hideSellingHouseExclusion && sellingHouseTwoHouseExclusionVisible(form) && (
        <SellingHouseTwoHouseExclusionSection
          value={form.sellingHouseExclusion}
          onChange={(sellingHouseExclusion) => onChange({ sellingHouseExclusion })}
        />
      )}

      {/* ── 양도 주택의 9호 단서(정비구역·사업시행구역) · 12호 가·나목(소형 신축·준공 후 미분양) 사실 (MHS2612-MS-05) ──
          주택 1 + 조합원입주권 1 세대도 보아야 해 「2주택 전용」 섹션 밖에 둔다. 노출은 leaf 술어 하나(⑤·④·⑧ 같음 — 토글이 켜져 있으면 끌 화면을 남긴다). */}
      {!hideSellingHouseExclusion && sellingSmallHouseFactsSectionVisible(form, judgmentMenu) && (
        <SellingHouseSmallHouseFactsSection
          form={form}
          onChange={(sellingHouseExclusion) => onChange({ sellingHouseExclusion })}
          judgmentMenu={judgmentMenu}
        />
      )}

      {/* ── 양도 주택이 장기임대주택인 경우 (§167의3①2호) ──
          🔴 게이트가 **2채**다 — 위 두 섹션과 다르다. 2호는 2주택에서도 §167의10①2호가 준용하고
             엔진도 `effectiveHouseCount >= 2`에서 판정한다. 3으로 맞추면 2주택에서 선언 경로가
             사라져 종전의 「입력 경로 없음」이 절반만 해소된다. */}
      {!hideSellingHouseExclusion && sellingHouseLongTermRentalVisible(form) && (
        <SellingHouseLongTermRentalSection
          value={form.sellingHouseExclusion}
          onChange={(sellingHouseExclusion) => onChange({ sellingHouseExclusion })}
        />
      )}

      {/* ── 양도 주택이 감면대상장기임대주택인 경우 (§167의3①3호) ──
          2호와 같은 이유로 게이트가 **2채**다(§167의10①2호 준용). 술어는 leaf 단일 소스. */}
      {!hideSellingHouseExclusion && sellingHouseTaxIncentiveRentalVisible(form) && (
        <SellingHouseTaxIncentiveRentalSection
          value={form.sellingHouseExclusion}
          onChange={(sellingHouseExclusion) => onChange({ sellingHouseExclusion })}
        />
      )}

      {/* ── 조정대상지역 공고 전 매매계약 (영 §167의10①11호 등) ──
          양도 매매계약 사실이라 12의2 나·다목(아래 gracePeriod)과 나란히 둔다 — 칸은 따로다(Q-3).
          범위는 ④·⑧과 같은 술어(`pre-designation-contract-scope.ts`). 1세대1주택 판정 메뉴는 이 사실을 싣지 않는다(MHS2612-MS-61). */}
      {!hideSellingHouseExclusion && preDesignationContractInScopeOf(form) && (
        <SellingHousePreDesignationContractSection
          value={form.sellingHouseExclusion}
          onChange={(sellingHouseExclusion) => onChange({ sellingHouseExclusion })}
          regionCode={form.assets[0]?.regionCode}
          regionInDesignatedDistrict={form.assets[0]?.regionInDesignatedDistrict}
          transferDate={form.transferDate}
        />
      )}

      {/* ── gracePeriod 섹션 (조건부) ── */}
      {showGracePeriod && (
        <GracePeriodSection form={form} onChange={onChange} />
      )}

      {/* ── 편집 모달 ── */}
      <Dialog open={editingHouse !== null} onOpenChange={(open) => { if (!open) setEditingId(null); }} modal={true}>
        <DialogContent className="sm:max-w-5xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              주택 {editingHouse ? houses.findIndex((h) => h.id === editingHouse.id) + 1 : ""} 정보 입력
            </DialogTitle>
          </DialogHeader>
          {editingHouse && (
            <HouseEntryEditor
              house={editingHouse}
              onUpdate={(patch) => updateHouse(editingHouse.id, patch)}
              spouseHoldingRole={spouseHoldingOpen && editingHouse ? spouseHoldingRowRole(editingHouse, form) : undefined}
              transferDate={form.transferDate}
              mergeContext={mergeContext}
              countExclusionEnabled={countExclusionEnabled}
              // D-66 — 판정 메뉴 입주권 양도는 §155 행 사실 카드를 닫는다(⑧·④ 같은 게이트). 계산기는 그대로 연다.
              oneHouseFactsEnabled={!judgmentMenu || form.assets?.[0]?.assetKind !== "right_to_move_in"}
              taxIncentiveRentalEnabled={taxIncentiveRentalEnabled}
              householdGiftEnabled={householdGiftEnabled}
              hideSurchargeInputs={hideSurchargeInputs}
              // §154⑨ 같은 날 양도 순서는 §89①3호 주택 양도의 규정이다 — 입주권(§89①4호) 양도에는 열지 않는다.
              sameDayEnabled={sameDayOrderApplies(form.assets?.[0]?.assetKind)}
              // ⑦ 재고주택은 조합원입주권 양도에는 닫는다 — ④ 전송·거울 leaf·엔진과 같은 술어(`inventoryHouseApplies`).
              inventoryEnabled={inventoryHouseApplies(form.assets?.[0]?.assetKind)}
              // §155① 신규 주택 후보(양도 주택보다 나중에 취득한 행)에 취득 경위를 묻는다 — 판정 메뉴·계산기 같은 술어(결정 #43).
              popDeclineEnabled={judgmentMenu || popDeclineQuestionAsset(form.assets?.[0]?.assetKind)}
              sellingAcquisitionDate={primaryAcquisitionDateOf(form.assets?.[0])}
              // §155⑧ 「각각 1개씩」 — 다른 행의 ⑧ 표시를 ⑤ 카드가 알린다(⑧·⑫는 둘째 행을 막는다).
              otherUocRowNumber={otherUocRowNumberOf(houses, editingHouse.id, form.transferDate, form.assets?.[0]?.assetKind)}
              // ⑤ 노출 술어는 leaf `rosterOriginQuestionOpen` 하나다 — ④ 원조합원 echo가 같은 술어를 부른다(MHS2612-MS-16).
              newHouseOriginEnabled={rosterOriginQuestionOpen(form, editingHouse, judgmentMenu)}
              // SR1225-44 (결정 17) — 경위 질문이 닫힌 행의 세컨드홈 비교 전용 칸. ④(`buildOtherHousesPayload`)와 같은 술어 · 같은 명부(양도일 현재 보유 행).
              //   1세대1주택 판정 메뉴는 중과 전용 사실을 싣지 않으므로 열지 않는다.
              secondHomeCompareEnabled={
                !hideSurchargeInputs &&
                secondHomeCompareQuestionOpen(
                  editingHouse,
                  housesOwnedAtTransfer(houses, form.transferDate, form.assets?.[0]?.assetKind),
                  rosterOriginQuestionOpen(form, editingHouse, judgmentMenu),
                )
              }
            />
          )}
          <div className="flex justify-end pt-2 border-t border-border">
            <button
              type="button"
              className="text-sm text-primary hover:underline px-3 py-1.5"
              onClick={() => setEditingId(null)}
            >
              완료
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
