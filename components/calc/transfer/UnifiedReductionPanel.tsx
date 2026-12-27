"use client";
/**
 * 양도세 감면 통합 패널 (Round 8, 2026-05-06)
 *
 * 5개 카테고리(자경/장기임대/신축/미분양/공익) + 세부 조문 25개 통합 UI.
 * - standalone(자경·공익): 단일 체크박스 (펼침 X) — 본격 입력은 Step5 서브패널에 위임
 * - 그룹(장기임대·신축·미분양): 펼침 헤더 + 활성/전체 카운터 + 라디오 그룹
 * - 라디오 같은 항목 재클릭 시 해제 (사용자 결정사항 #5 (b))
 * - 시한 외 / 미구현 항목 disabled + tooltip (#2 (a), #3 (a))
 *
 * 기존 ReductionExpansion.tsx 폐지 + Step5의 평면 5개 체크박스 제거.
 *
 * 정책 준수:
 *   - useEffect → store 미러링 금지 (직접 onChange 호출)
 *   - 자동 안분 fallback 금지 (§99의3 본 요건 필드는 사용자 직접 입력)
 *   - native checkbox/radio 신규 작성 금지 (RadioCardGroup 정책)
 */

import { rental973SplitLandDate } from "@/lib/calc/rental-97-3-split-land-date";
import { isMixedUseHouseAsset } from "@/lib/calc/rental-97-3-split-land-date";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { AssetForm, AssetReductionForm } from "@/lib/stores/calc-wizard-store";
import type { RentalReductionFormVariant } from "@/lib/stores/calc-wizard-asset-reduction";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import { isWithin5YearsCheck } from "@/lib/tax-engine/transfer-reductions/new-99-3";
import { landOnlyOwnerMessage } from "@/lib/tax-engine/transfer-reductions/new-99-land-only-owner";
import { MIXED_INCOME_DEDUCTION_COMPUTED_IDS } from "@/lib/tax-engine/transfer-reductions/mixed-use-computed-ids";
import { effectiveSelfOwns } from "@/lib/calc/self-owns-scope";
import { redevMemberNewHouseScope } from "@/lib/calc/redev-field-scope";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { primaryAcquisitionDateOf } from "@/lib/calc/transfer-tax-api-carryover";
import {
  findTrack127_7Conflict,
  track127_7EffectLabel,
} from "@/lib/tax-engine/transfer-reductions/income-deduction-router";
import { rentalHousingPathApplies } from "@/lib/tax-engine/transfer-reductions/track-127-7-message";
import { rentalHousingPathNotice } from "@/lib/tax-engine/transfer-reductions/track-127-7-message";
import { toRentalHousingExceptionApi } from "@/lib/calc/transfer-tax-api-rental-housing";
import {
} from "@/components/calc/results/shared/ExpandToggleButton";
import type { ReductionPhdValue } from "@/components/calc/transfer/ReductionPhdInput";
import {
  REDUCTION_METADATA,
  evaluateAllPeriods,
  isReductionCategoryAllowedForAssetKind,
  getReductionsByCategory,
  isReductionAllowedForAssetKind,
  PUBLIC_RENTAL_LAND_KIND_REASON,
  hasArticleExceptionInCategory,
  type TransferReductionId,
  type ReductionCategory,
  type PeriodCheckContext,
} from "@/lib/tax-engine/transfer-reductions";
import {
  STANDALONE_LABELS,
  getStandaloneDefault,
  toggleGroupRadio,
  type StandaloneReductionType,
} from "./UnifiedReductionPanel-defaults";

// ============================================================================
// Props
// ============================================================================

import { GroupCategorySection } from "./UnifiedReductionGroupSection";
import { assetContractDateForCause } from "@/lib/tax-engine/transfer-reductions/asset-contract-date";

/** 감면 미선택일 때의 빈 목록 — 렌더마다 새 배열이 생겨 useMemo가 매번 다시 도는 것을 막는다. */
const NO_REDUCTIONS: NonNullable<AssetForm["reductions"]> = [];

interface UnifiedReductionPanelProps {
  asset: AssetForm;
  /** 자산 위치(0 = 첫 자산, 생략 시 0) — 거주주택 특례(§155⑳) 선언이 엔진에 실리는지(첫 자산만) 판정한다. 프로덕션 호출처(Step5)는 항상 넘긴다 */
  assetIndex?: number;
  /** 양도일 (form-level) */
  transferDate: string;
  onChange: (patch: Partial<AssetForm>) => void;
}

// 순수 기본값·토글 헬퍼는 UnifiedReductionPanel-defaults.ts로 분리 (800줄 정책, 2026-06-11)

// 카테고리별 검증 통과 조문 배지 (펼침 children 상단 — 헤더 button 내부는 링크 불가)
// `CATEGORY_LAW_BADGES`는 그룹 섹션 전용이라 그쪽으로 옮겼다(800줄 분리).

// 자산 종류 한글 라벨 — 주택 게이트 비활성 사유 표시용
const ASSET_KIND_LABEL: Record<AssetForm["assetKind"], string> = {
  housing: "주택",
  land: "토지",
  building: "건물",
  right_to_move_in: "조합원입주권",
  presale_right: "분양권",
  commercial_building: "상가건물",
  general_building: "일반건물",
  redevelopment_apt: "재개발·재건축",
};

// ============================================================================
// 시한 검증 컨텍스트
// ============================================================================

/** 조문 칸 「최초 매매계약일」(Q-19 정본) 값 — 선택된 조문만 담긴다. */
function articleContractDatesOf(asset: AssetForm): Record<string, Date | undefined> {
  const out: Record<string, Date | undefined> = {};
  for (const r of asset.reductions ?? []) {
    const raw = (
      { unsold_98: "contractDate98", unsold_98_2: "contractDate982", unsold_98_3: "contractDate983", unsold_98_4: "contractDate984", unsold_98_5: "contractDate985", unsold_98_7: "contractDate987", unsold_99_2: "contractDate992" } as Record<string, string>
    )[r.type];
    const v = raw ? (r as unknown as Record<string, string | undefined>)[raw] : undefined;
    if (raw) out[r.type] = toOptionalDate(v || undefined);
  }
  return out;
}

/**
 * 시한 검증 ctx 조립. **export는 anchor가 키 누락을 값으로 고정하기 위한 것**이다 —
 * `rental972Type` 같은 optional 키는 빠져도 tsc가 잡지 못하고(⑫⑬⑭와 같은 층위),
 * 실제로 그 키가 빠져 §97의2 1호 나목이 영구 비활성이었다.
 */
export function buildPeriodContext(asset: AssetForm, transferDate: string): PeriodCheckContext {
  // 이월과세는 증여 등기접수일(④·⑧과 같은 leaf) — 카드에 취득일 칸이 없어 남은 잔재를 읽지 않는다 (L23).
  const acquisitionDateStr = primaryAcquisitionDateOf(asset);
  const acqDate = acquisitionDateStr ? new Date(acquisitionDateStr) : undefined;
  // NH-36 — 재개발 완공 아파트 조합원은 §99·§99의3 시한을 준공일로 판정한다(종전주택 취득일·매매계약일이 아니다).
  const member = redevMemberNewHouseScope(asset);
  const transDate = transferDate ? new Date(transferDate) : new Date();
  // Round 9 (2026-05-06): 자산-수준 매매계약일 주입.
  // 신축·미분양·임대 감면 13개 조문은 매매계약일 + 계약금 납부 기준으로 시한 판정.
  // 미입력 시 acquisitionDate fallback (조문 단서 "매매계약 + 계약금 = 취득" 정책 준수).
  // V-11 — 상속 자산은 매매계약일을 읽지 않는다(④·엔진과 같은 leaf).
  const assetContractStr = assetContractDateForCause(asset.acquisitionCause, asset.assetContractDate);
  const assetContract = assetContractStr ? new Date(assetContractStr) : undefined;
  // Phase 2 (2026-06-11): 장기임대 §97 시리즈 — 선택된 rental 항목의 등록일·임대개시일 주입.
  // 미입력 시 acquisitionDate 낙관 fallback (period-check의 before(undefined)=false 가 라디오를
  // 영구 disabled로 만드는 것을 방지 — 표시용 낙관. 본 요건 검증은 엔진 evaluator·validate 담당).
  const rentalRed = (asset.reductions ?? []).find(
    (r): r is Extract<AssetReductionForm, { registrationDate: string }> =>
      typeof r.type === "string" && r.type.startsWith("rental_97"),
  );
  const rentalReg = rentalRed?.registrationDate ? new Date(rentalRed.registrationDate) : undefined;
  const rentalStart = rentalRed?.rentalStartDate ? new Date(rentalRed.rentalStartDate) : undefined;
  return {
    transferDate: transDate,
    acquisitionDate: acqDate,
    contractDate: assetContract,
    // Q-19 — §98·§98의2·§98의3·§98의4·§98의5·§98의7·§99의2는 조문 칸 「최초 매매계약일」이 정본이다(자산 칸 미사용·칸이 비면 낙관 통과).
    articleContractDates: articleContractDatesOf(asset),
    // 등록일 미입력 = "모름" → 양도일까지 낙관 fallback (§97의3 등록 ~2027.12.31 — 빈 폼에서
    // disabled로 단정하지 않음). 임대개시일은 acqDate까지만 — 구법(§97 ~2000.12.31)은 취득일
    // 입력 전 비활성이 합리적 (양도일 fallback 시 항상 시한 외 오탐).
    registrationDate: rentalReg ?? acqDate ?? transDate,
    rentalStartDate: rentalStart ?? acqDate,
    usageApprovalDate: toOptionalDate(member?.completionDate),
    ...(member ? { redevMember: true } : {}),
    /**
     * 🔴 §97의2 판정 축 (2026-09-06 UI 리뷰).
     *
     * `period-check.ts`의 §97의2는 **호마다 축이 다르다** — 1호(건설임대)는 신축일,
     * 2호(매입임대)는 매매계약일. 그 갈림은 `rental972Type` 하나가 정하는데 이 ctx에
     * 키가 아예 없어 **항상 2호 분기**로 판정됐다. 그래서 1호 **나목**(1999.8.19 이전
     * 신축 공동주택)은 어떤 입력으로도 시한을 통과하지 못했고, `GroupCategorySection`이
     * 항목을 disabled로 만들어 **100% 면제를 선택할 방법 자체가 없었다** — 유형 라디오는
     * 그 항목을 켜야 열리는 폼 안에 있어(`Rental972InputForm:51`) 우회 경로도 없었다.
     *
     * 미선택("")은 `undefined`로 보낸다 — period-check가 그때 두 축을 모두 열어 항목을
     * 켤 수 있게 한다(등록일 낙관 fallback과 같은 방침). 정확한 요건 판정은 엔진
     * `evaluateRental972`가 한다.
     */
    rental972Type:
      rentalRed && rentalRed.type === "rental_97_2" && rentalRed.rental972Type
        ? rentalRed.rental972Type
        : undefined,
  };
}

// ============================================================================
// 컴포넌트
// ============================================================================

/**
 * §99의3 감면 PHD 위젯 ↔ 자산-수준 PHD(§164⑦) dual-truth 완화 스냅샷.
 * 자산 PHD 활성(usePreHousingDisclosure) 시 동일 자산의 같은 최초공시·토지단가·건물기준시가를
 * New993InputForm "자산 카드 PHD 가져오기" 버튼 소스로 노출 → §99의3 감면 PHD 7필드 재입력 footgun 제거.
 * OFF이거나 값이 하나도 없으면 undefined(버튼 비활성).
 */
export function buildAssetPhdSnapshot(asset: AssetForm): ReductionPhdValue | undefined {
  if (!asset.usePreHousingDisclosure) return undefined;
  const snap: ReductionPhdValue = {
    firstDisclosureDate: asset.phdFirstDisclosureDate || undefined,
    firstDisclosurePrice: asset.phdFirstDisclosureHousingPrice || undefined,
    landAreaSqm: asset.phdResidentialLandArea || asset.acquisitionArea || undefined,
    landPricePerSqmAtAcq: asset.phdLandPricePerSqmAtAcq || undefined,
    landPricePerSqmAtFirst: asset.phdLandPricePerSqmAtFirst || undefined,
    buildingStdAtAcq: asset.phdBuildingStdPriceAtAcq || undefined,
    buildingStdAtFirst: asset.phdBuildingStdPriceAtFirst || undefined,
  };
  return Object.values(snap).some((v) => v) ? snap : undefined;
}

export function UnifiedReductionPanel({ asset, assetIndex = 0, transferDate, onChange }: UnifiedReductionPanelProps) {
  const reductions = asset.reductions ?? NO_REDUCTIONS;
  /**
   * 🔴 갱신 함수는 **렌더 시점의 `reductions`가 아니라 이 ref**를 읽는다 (NH-28).
   *
   * 한 이벤트에서 갱신 함수를 두 번 부르는 곳(기준시가 조회가 `가격` → `전용면적`을 연달아 부른다)에서 둘째 호출이 옛 배열 위에 자기 키만
   * 얹어 첫째 변경을 덮어썼다 — 조회한 기준시가가 버려지고 전용면적만 반영됐다. `commitReductions`가 보내는 즉시 ref를 갱신하므로
   * 같은 틱의 다음 갱신이 직전 결과 위에 쌓인다. 커밋마다 props로 다시 맞춘다 — 스토어 미러링이 아니라 이벤트 핸들러가 읽는 «최신값 보관»이다
   * (렌더 중 ref 접근은 `react-hooks/refs`가 막아 레이아웃 효과로 맞춘다. 이벤트는 커밋 뒤에만 오므로 어긋나는 창이 없다).
   */
  const reductionsRef = useRef(reductions);
  useLayoutEffect(() => {
    reductionsRef.current = asset.reductions ?? [];
  }, [asset.reductions]);
  function commitReductions(next: AssetReductionForm[]) {
    reductionsRef.current = next;
    onChange({ reductions: next });
  }
  // 서브폼·§127⑦ 트랙 안내가 읽는 기준일 — 이월과세는 증여 등기접수일(④·⑧과 같은 leaf · L23).
  const acquisitionDate = primaryAcquisitionDateOf(asset) ?? "";
  /**
   * 🔴 **이미 고른 조문이 든 카테고리는 열린 채로 시작한다** (2026-09-07 UI 리뷰).
   *
   * 종전에는 단계에 들어올 때마다 전부 접혀 있었다. 「세금 계산하기」를 눌러
   * «§99의3 적용: 전용면적(㎡)을 입력하세요» 같은 오류를 받고 감면·공제 단계로 돌아오면,
   * **그 조문이 든 카테고리가 접혀 있어 오류가 지목한 입력칸이 화면에 없었다** —
   * 사용자는 세 카테고리를 하나씩 열어 어느 조문인지 찾아야 했고 단서는 「활성 N / 전체 M」
   * 배지뿐이었다.
   *
   * ⚠️ `useState` **초기화 함수**로만 쓴다 — `useEffect → setState` 미러링이 아니다.
   *    이후 사용자가 접는 것은 그대로 존중된다.
   */
  const [openCategories, setOpenCategories] = useState<Record<ReductionCategory, boolean>>(() => {
    const byCategory = getReductionsByCategory();
    const selected = new Set((asset.reductions ?? []).map((r) => r.type));
    const hasSelected = (cat: ReductionCategory) =>
      byCategory[cat].some((m) => selected.has(m.id as never));
    return {
      rental: hasSelected("rental"),
      new_housing: hasSelected("new_housing"),
      unsold_housing: hasSelected("unsold_housing"),
      standalone: false,
    };
  });

  const periodCtx = useMemo(() => buildPeriodContext(asset, transferDate), [asset, transferDate]);
  const periodResults = useMemo(() => evaluateAllPeriods(periodCtx), [periodCtx]);

  // §99의3 감면 PHD 위젯 ↔ 자산-수준 PHD dual-truth 완화 (아래 buildAssetPhdSnapshot).
  const assetPhdSnapshot = useMemo(() => buildAssetPhdSnapshot(asset), [asset]);

  // ── standalone 토글(자경·공익) ──
  function toggleStandalone(type: StandaloneReductionType) {
    const has = reductionsRef.current.some((r) => r.type === type);
    if (has) {
      commitReductions(reductionsRef.current.filter((r) => r.type !== type));
    } else {
      commitReductions([...reductionsRef.current, getStandaloneDefault(type)]);
    }
  }

  // ── 그룹 라디오 토글 ──
  function toggleGroup(category: ReductionCategory, id: TransferReductionId) {
    const alreadySelected = reductionsRef.current.some((r) => r.type === id);
    commitReductions(toggleGroupRadio(reductionsRef.current, category, id, alreadySelected));
  }

  // ── §99의3 본 요건 필드 업데이트 ──
  function update993<K extends keyof Extract<AssetReductionForm, { type: "new_99_3" }>>(
    key: K,
    value: Extract<AssetReductionForm, { type: "new_99_3" }>[K],
  ) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "new_99_3" ? ({ ...r, [key]: value } as AssetReductionForm) : r,
      ),
    );
  }

  // 여러 필드 동시 갱신(단일 onChange) — 건물 기준시가 "취득·최초고시 모두 적용"처럼 한 이벤트에서
  // 2개 이상 필드를 바꿀 때 개별 update993 연속 호출은 stale reductions spread로 서로를 덮어씀. 배치 필수.
  function update993Many(patch: Partial<Extract<AssetReductionForm, { type: "new_99_3" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "new_99_3" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }

  // ── §97 시리즈 폼 필드 업데이트 ──
  function updateRentalVariant(
    id: RentalReductionFormVariant["type"],
    patch: Partial<RentalReductionFormVariant>,
  ) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === id ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }

  // ── P1 (2026-06-11): §99 신축주택 IMF 1차 / §98의8 준공후미분양 50% ──
  function update99(patch: Partial<Extract<AssetReductionForm, { type: "new_99" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "new_99" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  function update988(patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_8" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_98_8" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  // ── P2 (2026-06-11): §98의7 9억↓ 미분양 / §99의2 신축·미분양·1세대1주택 ──
  function update987(patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_7" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_98_7" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  function update992(patch: Partial<Extract<AssetReductionForm, { type: "unsold_99_2" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_99_2" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  // ── P3 (2026-06-12): §98의3 / §98의5 / §98의6 ──
  function update983(patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_3" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_98_3" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  function update985(patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_5" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_98_5" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  function update986(patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_6" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_98_6" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  // ── P5 (2026-06-12): §98 ──
  function update98(patch: Partial<Extract<AssetReductionForm, { type: "unsold_98" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_98" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  // ── P4 (2026-06-12): §98의2 / §98의4 ──
  function update982(patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_2" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_98_2" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }
  function update984(patch: Partial<Extract<AssetReductionForm, { type: "unsold_98_4" }>>) {
    commitReductions(
      reductionsRef.current.map((r) =>
        r.type === "unsold_98_4" ? ({ ...r, ...patch } as AssetReductionForm) : r,
      ),
    );
  }

  const new993 = reductions.find((r) => r.type === "new_99_3");

  /**
   * §127⑦ 트랙 교차 안내 — ⑧ validate가 차단하는 것과 **같은 판정**을 미리 보여준다.
   *
   * 소득차감형(§90② 양도소득금액 차감)과 세액감면형(산출세액 감면)은 §127⑦상 택일인데,
   * 엔진의 §127⑦ max는 세액감면형 후보 안에서만 돌아 두 트랙을 동시에 켜면 이중 혜택이
   * 된다(코드리뷰 D10-01). 조문이 「그 거주자가 **선택하는** 하나」라고 정하므로 자동으로
   * 고르지 않고 사용자가 택하게 한다 — 여기서 사유와 비교 방법을 안내한다.
   *
   * 판정은 엔진 단일 소스(`findTrack127_7Conflict`)를 재사용한다. §98·§98의2(세율·장특 특례)는 보유연수와 무관하게 다른 감면과 택일이다(US-45 Q-8 (a)).
   */
  const trackConflict = useMemo(() => {
    if (!acquisitionDate || !transferDate) return null;
    const within5 = isWithin5YearsCheck(new Date(acquisitionDate), new Date(transferDate));
    const types = reductions.map((r) => r.type);
    const conflict = findTrack127_7Conflict(types, within5);
    if (!conflict) return null;
    const label = (t: string) =>
      REDUCTION_METADATA[t as keyof typeof REDUCTION_METADATA]?.uiLabel ?? t;
    const { first, second } = conflict;
    // V-7 — ⑧·⑫ 400 문구와 같은 안내(같은 술어·같은 문구). 차단 기준은 그대로다.
    const rentalHousingPath = rentalHousingPathApplies({ assetIndex, assetKind: asset.assetKind, declared: toRentalHousingExceptionApi(asset) !== undefined });
    return {
      first: label(first.type),
      firstEffect: track127_7EffectLabel(first.type, first.kind),
      second: label(second.type),
      secondEffect: track127_7EffectLabel(second.type, second.kind),
      rentalHousingNotice: rentalHousingPathNotice(conflict, rentalHousingPath),
    };
  }, [acquisitionDate, transferDate, reductions, assetIndex, asset]);

  /**
   * 토지만 본인 소유(소유자 분리) 카드에서 §99·§99의3을 골랐으면 계산 전에 알린다 — 엔진이 신축주택 취득자가 아니라 적용 배제한다(NH-08 · Q-28).
   * 선택은 막지 않는다(막다른 길 방지 · 결과 카드도 같은 사유를 보인다). 문구는 엔진 평가기와 같은 단일 소스다.
   */
  const landOnlyNewHousing = useMemo(
    () => (effectiveSelfOwns(asset) === "land_only" ? (["new_99_3", "new_99"] as const).filter((t) => (asset.reductions ?? []).some((r) => r.type === t)) : []),
    [asset],
  );

  // 겸용주택 — 주택분 차감 조문(§99·§99의3·§98의3~§98의8)은 감면 카드 기준시가를 「주택부분 + 부수토지」 가격으로 받는다(A1 · NH-33 · US-13).
  const mixedHousingOnly = asset.isMixedUseHouse && (asset.reductions ?? []).some((r) => MIXED_INCOME_DEDUCTION_COMPUTED_IDS.has(r.type));

  return (
    <div className="space-y-3">
      {mixedHousingOnly && (
        <ToneCard tone="sky" title="겸용주택 — 감면은 주택부분(부수토지 포함)에만 적용합니다" bodyClassName="space-y-1">
          <p className="text-xs" data-testid="mixed-use-reduction-housing-only-notice">
            선택한 감면 카드의 기준시가(취득시·5년 시점·양도시)는 건물 전체가 아니라 <b>주택부분과 그 부수토지</b>의
            기준시가로 입력하세요. 계산은 주택부분 양도소득금액에서만 차감하고, 상가부분에서는 차감하지 않습니다
            (재산세과-1174 · 법령해석과-103). 배율을 넘는 주택 부수토지는 §98의3·§98의5·§98의6·§98의7·§98의8이면 차감 대상에
            넣고(재산세과-861 — 확인 필요), §99·§99의3이면 넣지 않습니다.
          </p>
        </ToneCard>
      )}
      {isMixedUseHouseAsset(asset) && reductions.some((r) => r.type === "rental_97_3" || r.type === "rental_97_4") && (
        <ToneCard tone="sky" title="겸용주택 — 임대 특례는 주택부분(부수토지 포함)에만 적용합니다" bodyClassName="space-y-1">
          <p className="text-xs" data-testid="mixed-use-rental-lthd-housing-only-notice">
            감면 카드의 기준시가(임대개시일·취득시·양도시 등)는 건물 전체가 아니라 <b>주택부분과 그 부수토지</b>의 기준시가로 입력하세요. 특례는
            주택부분의 장기보유특별공제에만 반영하고 상가부분과 배율 초과 토지에는 적용하지 않습니다(재산세과-1174 · 법령해석과-103과 같은 방식 —
            이 조문을 겸용주택에 적용한 해석례는 찾지 못해 확인이 필요합니다).
          </p>
        </ToneCard>
      )}
      {isMixedUseHouseAsset(asset) && reductions.some((r) => r.type === "unsold_98_2") && (
        <ToneCard tone="sky" title="겸용주택 — §98의2 특례는 주택부분(부수토지 포함)에만 적용합니다" bodyClassName="space-y-1">
          <p className="text-xs" data-testid="mixed-use-unsold982-housing-only-notice">
            장기보유특별공제 표2 보유기간별 공제율과 기본세율을 주택부분에만 반영하고 상가부분과 배율 초과 토지에는 적용하지 않습니다(재산세과-1174와 같은
            방식 — 이 조문을 겸용주택에 적용한 해석례는 찾지 못해 확인이 필요합니다). 배율 초과 토지는 §98의3에 「부수토지 면적 제한은 없다」는
            회신(재산세과-861)이 있어 확인이 필요합니다.
          </p>
        </ToneCard>
      )}
      {landOnlyNewHousing.length > 0 && (
        <ToneCard tone="amber" title="토지만 본인 소유 — 신축주택 감면은 적용되지 않습니다" bodyClassName="space-y-1">
          {landOnlyNewHousing.map((t) => (
            <p key={t} className="text-xs" data-testid={`land-only-owner-notice-${t}`}>
              {landOnlyOwnerMessage(t)}
            </p>
          ))}
        </ToneCard>
      )}
      {reductions.some((r) => r.type === "unsold_housing_unresolved") && (
        <ToneCard tone="rose" title="미분양주택 감면 — 적용 조문을 다시 선택하세요" bodyClassName="space-y-2">
          <div data-field="reduction.unsold_housing_unresolved" data-testid="unsold-housing-unresolved-notice" className="space-y-2">
            <p className="text-xs">
              이전에 저장된 「미분양주택」 감면 기록의 취득일이 §98의3 적용 기간(2009.2.12~2010.2.11) 밖이라, §98의3으로 옮기지 않고
              조문을 정하지 않은 채 두었습니다. 이 항목을 해제한 뒤 아래 「미분양」 목록에서 해당 조문(§98의5·§98의7·§98의8 등)을 직접 선택하세요.
              해제하기 전에는 계산할 수 없습니다.
            </p>
            <Button
              type="button"
              variant="outline"
              size="xs"
              data-testid="unsold-housing-unresolved-remove"
              onClick={() => commitReductions(reductionsRef.current.filter((r) => r.type !== "unsold_housing_unresolved"))}
            >
              조문 미정 항목 해제
            </Button>
          </div>
        </ToneCard>
      )}
      {trackConflict && (
        <ToneCard tone="rose" title="조특법 §127⑦ — 두 감면은 택일입니다">
          <p className="text-xs">
            「{trackConflict.first}」은(는) <b>{trackConflict.firstEffect}</b>,{" "}
            「{trackConflict.second}」은(는) <b>{trackConflict.secondEffect}</b> 방식입니다. 조특법 §127⑦은 둘 이상의
            감면규정을 동시에 적용받는 경우 <b>거주자가 선택하는 하나만</b> 적용하도록 정하므로,
            둘 중 하나를 해제해야 계산을 진행할 수 있습니다.
          </p>
          <p className="text-caption text-muted-foreground mt-1">
            어느 쪽이 유리한지는 각각 선택해 계산한 뒤 <b>총 납부세액</b>을 비교하면 됩니다.
          </p>
          {trackConflict.rentalHousingNotice && (
            <p className="text-caption text-muted-foreground mt-1" data-testid="track-127-7-rental-housing-notice">
              {trackConflict.rentalHousingNotice}
            </p>
          )}
        </ToneCard>
      )}
      {/* ── 자경농지 (standalone) ── */}
      <StandaloneCheckbox
        type="self_farming"
        checked={reductions.some((r) => r.type === "self_farming")}
        onToggle={() => toggleStandalone("self_farming")}
        allowed={isReductionAllowedForAssetKind("self_farming", asset.assetKind)}
        disabledReason={`🌾 토지 양도에만 적용되는 감면입니다 (현재 자산: ${ASSET_KIND_LABEL[asset.assetKind]})`}
      />

      {/* ── 그룹 카테고리 3개 ── */}
      {(["rental", "new_housing", "unsold_housing"] as ReductionCategory[]).map((cat) => (
        <GroupCategorySection
          key={cat}
          category={cat}
          isOpen={openCategories[cat]}
          onToggleOpen={() => setOpenCategories((prev) => ({ ...prev, [cat]: !prev[cat] }))}
          // G-7 — 범주는 막혀도 조문 단위로 열린 조문(§97의3 × 조합원입주권)이 있으면 그룹을 연다. 나머지 조문은 조문 게이트가 막는다.
          housingAllowed={isReductionCategoryAllowedForAssetKind(cat, asset.assetKind) || hasArticleExceptionInCategory(cat, asset.assetKind)}
          assetKind={asset.assetKind}
          assetKindLabel={ASSET_KIND_LABEL[asset.assetKind]}
          periodResults={periodResults}
          reductions={reductions}
          onSelectId={(id) => toggleGroup(cat, id)}
          new993={new993 && new993.type === "new_99_3" ? new993 : undefined}
          onUpdate993={update993}
          onUpdate993Many={update993Many}
          onUpdateRentalVariant={updateRentalVariant}
          onUpdate99={update99}
          onUpdate988={update988}
          onUpdate987={update987}
          onUpdate992={update992}
          onUpdate983={update983}
          onUpdate985={update985}
          onUpdate986={update986}
          onUpdate982={update982}
          onUpdate984Hybrid={update984}
          onUpdate98={update98}
          assetContractDate={assetContractDateForCause(asset.acquisitionCause, asset.assetContractDate) ?? ""}
          onAssetContractDateChange={(v) => onChange({ assetContractDate: v })}
          assetId={asset.assetId}
          acquisitionDate={acquisitionDate}
          transferDate={transferDate}
          assetJibun={asset.addressJibun || undefined}
          assetAcquisitionCause={asset.acquisitionCause}
          assetInheritedPresale={asset.inheritedPresaleCompletedByHeir ?? ""}
          onAssetInheritedPresaleChange={(v) => onChange({ inheritedPresaleCompletedByHeir: v })}
          assetDong={asset.addressDong || undefined}
          assetHo={asset.addressHo || undefined}
          assetPhdSnapshot={assetPhdSnapshot}
          redevMember={redevMemberNewHouseScope(asset)}
          splitLandDate973={rental973SplitLandDate(asset)}
          onRedevCompletionDateChange={(v) => onChange({ redevCompletionDate: v })}
        />
      ))}

      {/* ── 공익사업 수용 (standalone) ── */}
      <StandaloneCheckbox
        type="public_expropriation"
        checked={reductions.some((r) => r.type === "public_expropriation")}
        onToggle={() => toggleStandalone("public_expropriation")}
      />

      {/* ── 개발제한구역 매수 토지 §77의3 (standalone) ── */}
      <StandaloneCheckbox
        type="gb_designated_land"
        checked={reductions.some((r) => r.type === "gb_designated_land")}
        onToggle={() => toggleStandalone("gb_designated_land")}
      />

      {/* ── 대토보상 과세특례 §77의2 (standalone) ── */}
      <StandaloneCheckbox
        type="replacement_land_comp"
        checked={reductions.some((r) => r.type === "replacement_land_comp")}
        onToggle={() => toggleStandalone("replacement_land_comp")}
      />

      {/* ── 공공매입임대주택 건설용 토지 §97의10 (standalone) ── */}
      <StandaloneCheckbox
        type="public_rental_land"
        checked={reductions.some((r) => r.type === "public_rental_land")}
        onToggle={() => toggleStandalone("public_rental_land")}
        allowed={isReductionAllowedForAssetKind("public_rental_land", asset.assetKind)}
        disabledReason={PUBLIC_RENTAL_LAND_KIND_REASON}
      />
    </div>
  );
}

// ============================================================================
// 서브 컴포넌트: standalone 체크박스 (자경·공익)
// ============================================================================

function StandaloneCheckbox({
  type,
  checked,
  onToggle,
  allowed = true,
  disabledReason,
}: {
  type: StandaloneReductionType;
  checked: boolean;
  onToggle: () => void;
  /** 자산 종류 게이트 — false면 신규 선택을 막는다 */
  allowed?: boolean;
  disabledReason?: string;
}) {
  const { label, desc } = STANDALONE_LABELS[type];
  // ⚠ **이미 선택된 것은 항상 해제할 수 있어야 한다.** 자산 종류를 바꿔 stale 선택이 남은 경우
  //   disabled로 잠그면 ⑧이 "감면 선택을 해제하세요"라고 안내하면서 해제 수단이 없는 dead-end가 된다.
  const disabled = !allowed && !checked;
  return (
    <ToggleCard
      checked={checked}
      onCheckedChange={onToggle}
      title={label}
      description={!allowed && disabledReason ? disabledReason : desc}
      tone="emerald"
      size="sm"
      disabled={disabled}
    />
  );
}
