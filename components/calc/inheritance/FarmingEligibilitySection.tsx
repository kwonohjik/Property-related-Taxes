"use client";

/**
 * 영농상속공제 자격 입력 (F-5)
 *
 * 법령: 상증법 §18의3 + 시행령 §16②③⑭ + §18의3⑥ (KoreanLaw MCP 검증 2026-05-21)
 *
 * 3-state 토글:
 *   - undefined: legacy 모드 (하단 폼 미렌더)
 *   - 객체: 활성화 (요건 입력)
 *
 * ## 🔴 2026-09-11 — 배선이 «빠져 있었다»
 *
 * 이 섹션은 `step4-5.tsx` 에 마운트돼 있었는데(`55e22d66`), 그 파일이 「orphan 삭제」되면서
 * (`a67b2871`) 화면에서 함께 사라졌다. 제거가 의도였다는 근거는 없다 — 그 커밋의 목적은
 * 자동채움 UI 였고 영농 요건 입력을 없앤다는 언급이 없다.
 *
 * 아래가 전부 살아 있었는데 **⑤(UI)만 없었다**:
 *   ① `FormState.farming?: FarmingInheritanceInput` (shared.ts)
 *   ③ normalize 의 고아 heirId 정리
 *   ④ buildInput 의 `farming: form.farming`
 *   ⑦ 결과뷰가 「Step4에서 영농상속공제 요건 입력을 활성화하면」이라고 **안내**
 *
 * 즉 `form.farming` 은 영원히 `undefined` 였고, 결과 화면은 **존재하지 않는 UI 를 가리키고**
 * 있었다 ([[feedback_ui_gate_removes_sole_input_path]]). 지금은 `Step4Deductions` 의 영농
 * 블록에 붙어 있다 — 옮기거나 지울 때 그 결과뷰 안내 문구도 함께 볼 것.
 *
 * 정책:
 *   - feedback_three_state_optional_mode_toggle (3-state)
 *   - feedback_dialog_data_discard_confirm (OFF 시 데이터 폐기 확인)
 *   - mirror-pattern (useEffect → store 미러링 금지)
 *   - single-source-engine-helper (evaluateFarmingForDeduction 엔진 헬퍼 직접 사용)
 */

import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import { useMemo, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { evaluateFarmingForDeduction } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { resolveEffectiveQualifiedHeirIds } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { isHeirIncomeTestExempt } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { farmingFraudExclusionApplies } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { farmingWholeTransferCheck } from "@/lib/calc/farming-asset-eligibility";
import { farmingRequiresWholeTransfer } from "@/lib/calc/farming-asset-eligibility";
import { FARMING_WHOLE_TRANSFER_INFO } from "@/lib/calc/farming-asset-eligibility";
import { formatFarmingLimit } from "@/lib/tax-engine/data/farming-deduction-limit";
import { isFarmingExpropriationDeemed } from "@/lib/tax-engine/data/farming-deduction-limit";
import { resolveFarmingDecedentYears } from "@/lib/tax-engine/data/farming-deduction-limit";
import { farmingYearsAnswerHolds } from "@/lib/tax-engine/data/farming-deduction-limit";
import { farmingIncomeArticle, hasFarmingGrossReceiptTest } from "@/lib/tax-engine/data/farming-income-article";
import { GROSS_RECEIPT_TEST_DESCRIPTION } from "./farming-copy";
import { SUCCESSOR_DESCRIPTION } from "./farming-copy";
import { SUCCESSOR_LAW_REFS } from "./farming-copy";
import { checkFarmingResidenceCompliance } from "@/lib/calc/farming-residence-check";
import { getAdjacentSigunguCodes } from "@/lib/geo/administrative-district-adjacency";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { ResidenceCheckPreviewCard } from "./ResidenceCheckPreviewCard";
import { FarmingHeirQualificationSection } from "./FarmingHeirQualificationSection";
import { AddressSearch, type AddressValue } from "@/components/ui/address-search";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-farming.types";
import type { EstateItem, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { extractSigunguCodeFromPnu } from "@/lib/geo/pnu-sigungu";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";

/** AddressSearch onChange → LatLng + Address 동시 영속화 */
function ResidenceAddressField({
  label,
  address,
  latLng,
  onChange,
}: {
  label: string;
  address: { road?: string; jibun?: string; building?: string; detail?: string } | undefined;
  latLng: { lat: number; lng: number } | undefined;
  onChange: (patch: {
    address: { road?: string; jibun?: string; building?: string; detail?: string } | undefined;
    latLng: { lat: number; lng: number } | undefined;
    /** v4.1.1 Phase 5 — pnu 5자리에서 자동 추출된 시·군·구 코드 (행안부 10자리) */
    sigunguCode: string | undefined;
  }) => void;
}) {
  // AddressSearch 호환 string 형식으로 변환
  const value: AddressValue = {
    road: address?.road ?? "",
    jibun: address?.jibun ?? "",
    building: address?.building ?? "",
    detail: address?.detail ?? "",
    lng: latLng ? String(latLng.lng) : "",
    lat: latLng ? String(latLng.lat) : "",
  };
  return (
    <div className="space-y-1">
      <label className="block text-caption font-medium text-emerald-800 dark:text-emerald-200">
        {label} (Vworld 주소 검색)
      </label>
      <AddressSearch
        value={value}
        onChange={(v) => {
          const hasAddress = v.road || v.jibun || v.building || v.detail;
          const nextAddress = hasAddress
            ? {
                road: v.road || undefined,
                jibun: v.jibun || undefined,
                building: v.building || undefined,
                detail: v.detail || undefined,
              }
            : undefined;
          const latNum = v.lat ? parseFloat(v.lat) : NaN;
          const lngNum = v.lng ? parseFloat(v.lng) : NaN;
          const nextLatLng =
            Number.isFinite(latNum) && Number.isFinite(lngNum)
              ? { lat: latNum, lng: lngNum }
              : undefined;
          const sigunguCode = extractSigunguCodeFromPnu(v.pnu);
          onChange({ address: nextAddress, latLng: nextLatLng, sigunguCode });
        }}
      />
    </div>
  );
}

const EMPTY_FARMING: FarmingInheritanceInput = {
  type: "personal",
  decedentEightYearFarming: false,
  decedentResidenceMet: false,
  heirIsAdult: false,
  heirTwoYearFarming: false,
  heirResidenceMet: false,
};

function isEmptyFarming(f: FarmingInheritanceInput): boolean {
  // type 변경만(personal ↔ corporate) + 모든 boolean false/undefined → 빈 객체
  return (
    f.decedentEightYearFarming === false &&
    f.decedentResidenceMet === false &&
    f.decedentCorporateMet === undefined &&
    f.heirIsAdult === false &&
    f.heirTwoYearFarming === false &&
    f.heirResidenceMet === false &&
    f.decedentEarlyDeath === undefined &&
    f.heirCorporateOfficer === undefined &&
    f.isDesignatedSuccessor === undefined &&
    f.hasDisqualifyingIncome === undefined &&
    f.hasDisqualifyingGrossReceipt === undefined &&
    f.hasTaxFraudConviction === undefined &&
    f.isSecondaryAfterFarmingInheritance === undefined &&
    f.qualifiedHeirIds === undefined &&
    f.decedentResidenceLatLng === undefined &&
    f.heirResidenceLatLng === undefined &&
    f.decedentResidenceAddress === undefined &&
    f.heirResidenceAddress === undefined &&
    f.heirAssessments === undefined &&
    // v4.1.1 Phase 5 — 신규 6 필드 (sigunguCode×2 + forestManageableArea×2)
    f.decedentResidenceSigunguCode === undefined &&
    f.heirResidenceSigunguCode === undefined &&
    f.decedentForestManageableArea === undefined &&
    f.heirForestManageableArea === undefined
  );
}

// v4.1.1 PR-4a (M1) — extractSigunguCodeFromPnu을 lib/geo/pnu-sigungu.ts로 이전·export
// 본 파일은 동 모듈을 import하여 사용 (위 import 구문)

export interface FarmingEligibilitySectionProps {
  farming: FarmingInheritanceInput | undefined;
  estateItems: EstateItem[];
  /** 상속인 목록 — F-11 자격자 분배분 토글 UI용 */
  heirs?: Heir[];
  onChange: (farming: FarmingInheritanceInput | undefined) => void;
  /** 상속개시일 — §16⑭2호(2026.2.27 신설) 미리보기 게이팅용 (엔진과 단일 진실) */
  deathDate?: string;
}

export function FarmingEligibilitySection({
  farming,
  estateItems,
  heirs,
  onChange,
  deathDate,
}: FarmingEligibilitySectionProps) {
  const isActive = farming !== undefined;
  const d = (s: string) => farmingDecreeText(s, deathDate);
  const decedentYears = resolveFarmingDecedentYears(deathDate);
  // 상속개시일을 고쳐 2년 → 8년 요건이 되면 앞서 켠 답은 꺼진 것으로 보이고 다시 묻는다
  const farmingHolds = farmingYearsAnswerHolds(farming?.decedentEightYearFarming, farming?.decedentFarmingAnsweredYears, deathDate);
  const corporateHolds = farmingYearsAnswerHolds(farming?.decedentCorporateMet, farming?.decedentCorporateAnsweredYears, deathDate);
  const staleYearsNote = `앞서 켠 답은 2년 기준입니다 — ${decedentYears}년 기준으로 다시 확인해 켜세요.`;
  /** 자격 후보는 상속인만 (상증령 §16③) — 수유자·법인·뒤 순위 친족 제외 */
  const statutoryHeirs = useMemo(() => {
    const ids = statutoryHeirIds(heirs ?? []);
    return (heirs ?? []).filter((h) => ids.has(h.id) && !h.isFetus); // 태아는 영농 종사 요건 불가
  }, [heirs]);
  /** 상속인별 평가를 켜면 상속인 요건은 상속인별 카드에서만 받는다 — 일괄 칸은 피상속인 것만 남긴다 */
  const perHeir = farming?.heirAssessments !== undefined;
  const [discardOpen, setDiscardOpen] = useState(false);

  const evalResult = useMemo(
    () => (farming ? evaluateFarmingForDeduction(farming, deathDate, { estateItems, heirs }) : null),
    [farming, deathDate, estateItems, heirs],
  );

  const qualifiedIds = farming ? resolveEffectiveQualifiedHeirIds(farming, deathDate) : undefined;
  const qualifiedCount = qualifiedIds?.length;
  const whole = farmingWholeTransferCheck(estateItems, farming, deathDate, heirs, qualifiedIds);
  const fraudApplies = farmingFraudExclusionApplies(deathDate);
  const incomeArticle = farmingIncomeArticle(deathDate);

  // F-10 거주지 자동 검증 미리보기 (옵션 A 정책 — autoMet 안내용)
  // ⚠️ 연접 매트릭스를 **엔진과 같이** 주입해야 한다(V3-d) — 옵션을 빼면 기본값이 `() => []`라
  //    adjacent_district 분기가 통째로 죽어, 같은 입력에 대해 입력 화면은 「fail」을,
  //    결과 화면은 「연접 시·군·구」 충족을 표시한다(inheritance-farming-deduction.ts와 동일 주입).
  const residenceCheck = useMemo(
    () =>
      farming?.type === "personal"
        ? checkFarmingResidenceCompliance(estateItems, farming, {
            adjacentSigunguCodes: getAdjacentSigunguCodes,
          })
        : null,
    [farming, estateItems],
  );

  // 거주지 자산 유형별 동적 안내 (personal 전용)
  const isPersonal = farming?.type === "personal";
  const hasLandAsset = useMemo(
    () =>
      isPersonal &&
      estateItems.some((i) =>
        ["farmland", "pasture", "forest_land", "agricultural_building", "salt_field"]
          .includes(i.farmingCategory ?? ""),
      ),
    [isPersonal, estateItems],
  );
  const hasFishingAsset = useMemo(
    () =>
      isPersonal &&
      estateItems.some((i) =>
        ["fishing_vessel", "fishing_right"].includes(i.farmingCategory ?? ""),
      ),
    [isPersonal, estateItems],
  );

  // §16⑭ — 상속인 쪽을 보지 않으면 일괄 칸은 피상속인 것만 남는다
  const heirIncomeExempt =
    farming !== undefined && !perHeir && isHeirIncomeTestExempt(farming, farming, deathDate);
  const decedentIncomeOnly = perHeir || heirIncomeExempt;
  const incomeOwner = perHeir
    ? "상속인 것은 상속인별 카드에서 입력(종사 요건이 있는 상속인만)"
    : heirIncomeExempt
      ? "상속인만 해당하면 끄세요(종사 요건 없음 · 해석례 없음, 확인 필요)"
      : "피상속인 또는 상속인";

  const handleToggleOn = () => onChange({ ...EMPTY_FARMING });
  const handleToggleOff = () => {
    if (!farming || isEmptyFarming(farming)) {
      onChange(undefined);
      return;
    }
    setDiscardOpen(true);
  };

  const update = (patch: Partial<FarmingInheritanceInput>) => {
    if (!farming) return;
    onChange({ ...farming, ...patch });
  };

  return (
    <div className="space-y-3">
      <ToggleCard
        lawLinks="상증법"
        tone="violet"
        title={`영농상속공제 요건 입력 (${shortArticle(inheritanceDeductionArticles(deathDate).farming)} + 시행령 §16)`}
        description={
          isActive
            ? "활성화됨 — 아래 요건을 정확히 체크해야 공제가 적용됩니다."
            : farmingRequiresWholeTransfer(deathDate)
              ? `체크하면 자격 요건을 평가합니다. 미체크 상태에서는 영농 자산으로 분류한 재산을 2명 이상이 받으면 계산하지 않습니다(한도 ${formatFarmingLimit(deathDate)}).`
              : `체크하면 자격 요건을 정확히 평가합니다. 미체크 시 사용자 입력값을 그대로 ${formatFarmingLimit(deathDate)} 한도까지 공제(요건 미입력 방식).`
        }
        checked={isActive}
        onCheckedChange={(v) => (v ? handleToggleOn() : handleToggleOff())}
      />

      {/*
        §18의3 배지는 **여기 두지 않는다** (2026-09-11). 이 섹션이 붙는 Step4 영농 블록이
        「영농상속재산가액」 칸 옆에 이미 같은 배지를 달고 있어(그룹 A 의 공통 패턴 —
        금융 §22 · 영농 §18의3 · 가업 §18의2), 두 벌이 두 줄 간격으로 나란히 떴다.
        `inheritance-law-article-badges` LAW-1 이 strict mode violation 으로 잡아냈다.

        시행령 §16(요건)은 **이 섹션에만 있는 축**이라 남긴다.
      */}
      <div className="flex flex-wrap gap-1.5 px-1">
        <LawArticleModal legalBasis="상증령 §16" label="시행령 §16 요건" />
      </div>

      {farming && (
        <div className="rounded-md border border-violet-200 bg-violet-50/30 dark:bg-violet-950/10 dark:border-violet-800 p-3 space-y-4">
          {/* 영농 유형 */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
              영농 유형
            </p>
            <RadioCardGroup<"personal" | "corporate">
              name="farming-type"
              layout="inline"
              tone="violet"
              value={farming.type}
              options={[
                {
                  value: "personal",
                  label: "개인 영농 (소득세법)",
                  description: "§16②1호·§16③1호",
                },
                {
                  value: "corporate",
                  label: "법인 영농 (법인세법)",
                  description: "§16②2호·§16③2호",
                },
              ]}
              onChange={(v) => update({ type: v })}
            />
          </div>

          {/* 피상속인 요건 */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
              피상속인 요건 (§16②)
            </p>
            {farming.type === "personal" ? (
              <>
                <ToggleCard
                  lawLinks="상증령"
                  tone="violet"
                  size="sm"
                  title={d(`상속개시일 ${decedentYears}년 전부터 계속 직접 영농 종사 (§16②1호가)`)}
                  description={
                    farming.decedentEightYearFarming && !farmingHolds
                      ? staleYearsNote
                      : isFarmingExpropriationDeemed(deathDate)
                        ? "질병 요양 기간은 모두, 수용 등으로 못 한 기간은 1년 이내만 종사 기간으로 봅니다"
                        : "질병의 요양으로 직접 영농에 종사하지 못한 기간은 종사 기간으로 봅니다"
                  }
                  checked={farmingHolds}
                  onCheckedChange={(v) =>
                    update({ decedentEightYearFarming: v, decedentFarmingAnsweredYears: v ? decedentYears : undefined })
                  }
                />
                <ToggleCard
                  lawLinks="상증령"
                  tone="violet"
                  size="sm"
                  title={d("거주지 충족 (§16②1호나)")}
                  description={
                    hasLandAsset && hasFishingAsset
                      ? "농지등 소재 시·군·구·연접·30km + 어선 선적지·연안 시·군·구·30km"
                      : hasLandAsset
                        ? "농지·초지·산림지 소재 시·군·구·연접·30km 이내 거주"
                        : hasFishingAsset
                          ? "어선 선적지·어장 연안 시·군·구·연접·30km 이내 거주"
                          : "Step1에서 영농 자산 분류 지정 권장 (자산 유형별 거주지 정의 다름)"
                  }
                  checked={farming.decedentResidenceMet}
                  onCheckedChange={(v) => update({ decedentResidenceMet: v })}
                />
              </>
            ) : (
              <ToggleCard
                lawLinks="상증령"
                tone="violet"
                size="sm"
                title={`상속개시일 ${decedentYears}년 전부터 법인 경영 + 최대주주 50%+ 유지 (§16②2호)`}
                description={
                  farming.decedentCorporateMet && !corporateHolds
                    ? staleYearsNote
                    : "피상속인+특수관계인 보유주식 합 ≥ 발행주식 50%. 질병 요양 기간은 경영 기간에 포함"
                }
                checked={corporateHolds}
                onCheckedChange={(v) =>
                  update({ decedentCorporateMet: v, decedentCorporateAnsweredYears: v ? decedentYears : undefined })
                }
              />
            )}
          </div>

          {/* 상속인 요건 */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
              상속인 요건 (§16③)
            </p>
            {perHeir ? (
              <p className="text-micro text-violet-700 dark:text-violet-300">
                후계자·18세·2년 종사·거주(법인은 임원) 요건은 아래 상속인별 카드에서 입력합니다.
              </p>
            ) : (
              <>
                <ToggleCard
                  lawRefs={SUCCESSOR_LAW_REFS}
                  tone="violet"
                  size="sm"
                  title="영농·영어·임업후계자 (재정경제부령)"
                  description={SUCCESSOR_DESCRIPTION}
                  checked={farming.isDesignatedSuccessor ?? false}
                  onCheckedChange={(v) =>
                    update({ isDesignatedSuccessor: v ? true : undefined })
                  }
                />
                <ToggleCard
                  lawLinks="상증법"
                  tone="violet"
                  size="sm"
                  title="18세 이상"
                  description="상속개시일 현재"
                  checked={farming.heirIsAdult}
                  onCheckedChange={(v) => update({ heirIsAdult: v })}
                  disabled={farming.isDesignatedSuccessor === true}
                  disabledReason="후계자 트랙 — 18세 요건 면제"
                />
                <ToggleCard
                  lawLinks="상증법"
                  tone="violet"
                  size="sm"
                  title={
                    farming.type === "personal"
                      ? "2년 이상 직접 영농 종사"
                      : "2년 이상 법인 종사"
                  }
                  description="피상속인이 65세 이전에 사망하면 면제 (아래)"
                  checked={farming.heirTwoYearFarming}
                  onCheckedChange={(v) => update({ heirTwoYearFarming: v })}
                  disabled={farming.isDesignatedSuccessor === true}
                  disabledReason="후계자 트랙 — 2년 종사 요건 면제"
                />
                {farming.type === "personal" && (
                  <ToggleCard
                    lawLinks="상증령"
                    tone="violet"
                    size="sm"
                    title={d("상속인 거주지 충족 (§16③1호나)")}
                    description="피상속인 거주 요건과 동일 (자산 유형별 분기)"
                    checked={farming.heirResidenceMet}
                    onCheckedChange={(v) => update({ heirResidenceMet: v })}
                    disabled={farming.isDesignatedSuccessor === true}
                    disabledReason="후계자 트랙 — 거주 요건 면제"
                  />
                )}
              </>
            )}
            <ToggleCard
              lawLinks="상증법"
              tone="violet"
              size="sm"
              title="피상속인이 65세 이전(65세 포함)에 사망 또는 천재지변·인재 등으로 사망"
              description="체크 시 상속인 2년 종사 요건 면제"
              checked={farming.decedentEarlyDeath ?? false}
              onCheckedChange={(v) =>
                update({ decedentEarlyDeath: v ? true : undefined })
              }
            />
            {farming.type === "corporate" && !perHeir && (
              <ToggleCard
                lawLinks="상증령"
                tone="violet"
                size="sm"
                title={d("신고기한 내 임원 + 2년 내 대표이사 취임 예정 (§16③2호나)")}
                checked={farming.heirCorporateOfficer ?? false}
                onCheckedChange={(v) =>
                  update({ heirCorporateOfficer: v ? true : undefined })
                }
              />
            )}
          </div>

          {/* §16⑭ + §18의3⑥ */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
              배제 사유 (
              {[
                farming.type === "personal" && (incomeArticle.isCurrent ? "§16⑭" : incomeArticle.label),
                fraudApplies && "§18의3⑥",
                farming.type === "corporate" && d("§16② 단서"),
              ]
                .filter(Boolean)
                .join(" + ")}
              )
            </p>
            {/* 소득 기준은 「직접 영농 종사」를 정하는 규정 — 법인 영농에는 적용하지 않는다 */}
            {farming.type === "personal" && (
              <>
                <ToggleCard
                  lawLinks={incomeArticle.isCurrent ? "상증령" : undefined}
                  tone="rose"
                  size="sm"
                  title={`${decedentIncomeOnly ? "피상속인 — " : ""}사업소득금액+총급여 3,700만원 이상 과세기간 (${incomeArticle.label})`}
                  description={`${incomeOwner}. 종사 요건 기간 안의 과세기간만 — 영농·부동산임대·농어가부업 소득 제외`}
                  checked={farming.hasDisqualifyingIncome ?? false}
                  onCheckedChange={(v) =>
                    update({ hasDisqualifyingIncome: v ? true : undefined })
                  }
                />
                {hasFarmingGrossReceiptTest(deathDate) && (
                  <ToggleCard
                    lawLinks="상증령"
                    tone="rose"
                    size="sm"
                    title={`${decedentIncomeOnly ? "피상속인 — " : ""}총수입금액 기준 이상 과세기간 (§16⑭2호)`}
                    description={GROSS_RECEIPT_TEST_DESCRIPTION}
                    checked={farming.hasDisqualifyingGrossReceipt ?? false}
                    onCheckedChange={(v) =>
                      update({ hasDisqualifyingGrossReceipt: v ? true : undefined })
                    }
                  />
                )}
              </>
            )}
            {fraudApplies && (
              <ToggleCard
                lawLinks="상증법"
                tone="rose"
                size="sm"
                title="조세포탈·회계부정 형 확정 (§18의3⑥)"
                description="상증령 §15⑲1호 조세범처벌법 §3① 벌금 / 2호 외부감사법 §39①(자산 5% 이상). 상속개시일 전 10년 이내 또는 상속개시일부터 5년 이내의 행위만. 2023.1.1. 이후 상속개시분의 2023.1.1. 이후 행위부터. 단독 배제 사유."
                checked={farming.hasTaxFraudConviction ?? false}
                onCheckedChange={(v) =>
                  update({ hasTaxFraudConviction: v ? true : undefined })
                }
              />
            )}
            {/* PR-D F-9: §16② 단서 — corporate 전용 (rare) */}
            {farming.type === "corporate" && (
              <ToggleCard
                lawLinks="상증령"
                tone="rose"
                size="sm"
                title={d("§16② 단서 — 영농상속 후 최대주주 사망 상속")}
                description="본 상속이 직전 영농상속 당시 최대주주(상속받지 않은 자) 사망으로 개시된 두 번째 상속인 경우 — 적용 배제"
                checked={farming.isSecondaryAfterFarmingInheritance ?? false}
                onCheckedChange={(v) =>
                  update({
                    isSecondaryAfterFarmingInheritance: v ? true : undefined,
                  })
                }
              />
            )}
          </div>

          <FarmingHeirQualificationSection
            farming={farming}
            heirs={statutoryHeirs}
            deathDate={deathDate}
            onUpdate={update}
          />

          {/* F-10 거주지 좌표 자동 검증 (personal 전용, 옵션 A 정책) */}
          {farming.type === "personal" && (
            <div className="space-y-2 rounded-md border border-emerald-200 bg-emerald-50/30 dark:bg-emerald-950/10 dark:border-emerald-800 p-3">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                📍 거주지 좌표 자동 검증 (선택, {d("§16②1호나")})
              </p>
              <p className="text-micro text-emerald-700 dark:text-emerald-300">
                Vworld 주소 검색 시 좌표 자동 저장 → 자산 소재지와 직선거리 30km 자동 비교
                (안내용 — 사용자 명시 토글 우선)
              </p>
              <ResidenceAddressField
                label="피상속인 거주지"
                address={farming.decedentResidenceAddress}
                latLng={farming.decedentResidenceLatLng}
                onChange={({ address, latLng, sigunguCode }) =>
                  update({
                    decedentResidenceAddress: address,
                    decedentResidenceLatLng: latLng,
                    decedentResidenceSigunguCode: sigunguCode,
                  })
                }
              />
              <ResidenceAddressField
                label="상속인 거주지"
                address={farming.heirResidenceAddress}
                latLng={farming.heirResidenceLatLng}
                onChange={({ address, latLng, sigunguCode }) =>
                  update({
                    heirResidenceAddress: address,
                    heirResidenceLatLng: latLng,
                    heirResidenceSigunguCode: sigunguCode,
                  })
                }
              />
              {/* v4.1.1 Phase 5 — 산림지 단서 ToggleCard (farmingCategory=forest_land 자산 1건+ 존재 시만 노출) */}
              {estateItems.some((i) => i.farmingCategory === "forest_land") && (
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <ToggleCard
                    lawLinks="상증령"
                    tone="emerald"
                    variant="card"
                    title={d("피상속인 — 산림지 통상 직접 경영 가능 지역 (§16②1호나 단서)")}
                    description="자산 소재 시·군·구·연접·30km에 모두 해당되지 않더라도 산림지를 통상적으로 직접 경영할 수 있는 지역에 거주 시 거주 요건 충족 (사용자 명시)"
                    checked={farming.decedentForestManageableArea === true}
                    onCheckedChange={(v) =>
                      update({ decedentForestManageableArea: v ? true : undefined })
                    }
                  />
                  <ToggleCard
                    lawLinks="상증령"
                    tone="emerald"
                    variant="card"
                    title={d("상속인 — 산림지 통상 직접 경영 가능 지역 (§16②1호나 단서)")}
                    description="동일"
                    checked={farming.heirForestManageableArea === true}
                    onCheckedChange={(v) =>
                      update({ heirForestManageableArea: v ? true : undefined })
                    }
                  />
                </div>
              )}
              {residenceCheck && (
                <ResidenceCheckPreviewCard result={residenceCheck} deathDate={deathDate} />
              )}
            </div>
          )}

          {farmingRequiresWholeTransfer(deathDate) && (
            <p className="text-micro text-violet-700 dark:text-violet-300">{FARMING_WHOLE_TRANSFER_INFO}</p>
          )}
          {whole.notice && (
            <p className="text-micro text-amber-700 dark:text-amber-300">{whole.notice}</p>
          )}

          {/* 실시간 미리보기 (single-source-engine-helper) */}
          {evalResult && (
            evalResult.eligible && whole.needsQualification ? (
              <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-2">
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                  ⚠️ 영농 상속인 선택 필요 — 영농상속재산을 2명 이상이 받습니다. 공제를 적용하려면 누가 영농에 종사하는 상속인인지
                  「상속인별 자격 분리 평가」 또는 「자격 충족 상속인 선택」에서 고르세요.
                </p>
              </div>
            ) : evalResult.eligible ? (
              <div className="rounded-md border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/30 dark:border-emerald-800 p-2">
                <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                  ✓ {perHeir ? `피상속인 요건 충족 · 자격 충족 상속인 ${qualifiedCount}명` : "모든 요건 충족"} — 영농상속공제 적용 가능 ({formatFarmingLimit(deathDate)} 한도)
                </p>
              </div>
            ) : (
              <div className="rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-2 space-y-1">
                <p className="text-xs font-semibold text-amber-800 dark:text-amber-200">
                  ⚠️ 자격 미충족
                </p>
                <ul className="space-y-0.5 text-micro text-amber-700 dark:text-amber-300 list-disc pl-4">
                  {evalResult.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )
          )}
        </div>
      )}

      {/* Dialog 데이터 폐기 확인 */}
      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>영농상속공제 요건 입력을 끄시겠습니까?</DialogTitle>
            <DialogDescription>
              입력한 자격 요건 데이터가 모두 삭제되고 「요건 미입력 방식」으로 전환됩니다.
              영농상속재산가액 수동 입력 시 자격 평가 없이 {formatFarmingLimit(deathDate)} 한도까지 공제됩니다.
              이 동작은 되돌릴 수 없습니다.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setDiscardOpen(false)}
              className="px-3 py-1.5 text-sm rounded border border-border bg-background hover:bg-muted"
            >
              취소
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(undefined);
                setDiscardOpen(false);
              }}
              className="px-3 py-1.5 text-sm rounded bg-rose-600 text-white hover:bg-rose-700"
            >
              삭제하고 끄기
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
