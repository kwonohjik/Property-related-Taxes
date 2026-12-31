"use client";

/**
 * PropertyCardEditor — 종부세 주택 편집 폼 (Dialog 모달 본문)
 *
 * 기존 PropertyCard 본체를 ①기본정보 ②세부담상한 ③면적·지역·재산세 섹션 +
 * 고급 옵션(소유자 분리·다가구·합산배제·§8④) 접이식으로 재구성.
 * 입력 위젯·핸들러·testid는 모두 보존 — 배치만 변경 (store/validation/API 무영향).
 *
 * 섹션 색상·번호는 components/calc/CLAUDE.md "다-섹션 입력 폼" 패턴.
 * 고급 옵션 접기는 ExpandToggleButton 표준. 설정된 옵션이 있으면 기본 펼침.
 */

import { useMemo, useState } from "react";
import { parseAmount, formatKRW, CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { AddressSearch, type AddressValue } from "@/components/ui/address-search";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { section8Ref } from "@/lib/tax-engine/comprehensive-section8-number";
import { section8BadgeLabel } from "@/lib/tax-engine/comprehensive-section8-number";
import { localTodayAsUtc } from "@/lib/tax-engine/utc-date";
import { PriorResidenceField } from "@/components/calc/comprehensive/PriorResidenceFields";
import { ResidenceStatusField } from "@/components/calc/comprehensive/ResidenceStatusField";
import { residenceInputApplies } from "@/lib/calc/comprehensive-residence";
import { RateCountExclusionCard } from "@/components/calc/comprehensive/RateCountExclusionCard";
import { CLEARED_SPECIAL_ACT, SpecialActHouseFields } from "@/components/calc/comprehensive/SpecialActHouseFields";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { COMPREHENSIVE } from "@/lib/tax-engine/legal-codes/comprehensive";
import { PROPERTY_CONST } from "@/lib/tax-engine/legal-codes";
import { housingTransitionalCapInputApplies } from "@/lib/calc/comprehensive-housing-transitional-cap";
import { DateInput } from "@/components/ui/date-input";
import { DecimalInput, parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { ReferenceSiteLinks, REFERENCE_SITES } from "@/components/calc/inputs/ReferenceSiteLink";
import {
  ExpandToggleButton,
} from "@/components/calc/results/shared/ExpandToggleButton";
import {
  EXCLUSION_TYPE_OPTIONS,
  advancedOptionBadges,
  type Section8Para4Type,
} from "@/components/calc/property-list-shared";
import type { PropertyEntry } from "@/lib/stores/comprehensive-wizard-store";
import { toRegistrationType } from "@/lib/calc/comprehensive-api";
import { isRentalExclusionType } from "@/lib/calc/comprehensive-api";

// ============================================================
// 섹션 카드 (번호 + 색상 — 정적 tone 매핑)
// ============================================================

const SECTION_TONE = {
  sky: { badge: "bg-sky-200 text-sky-800", text: "text-sky-700 dark:text-sky-300", card: "border-sky-200 bg-sky-50/40 dark:bg-sky-950/40" },
  amber: { badge: "bg-amber-200 text-amber-800", text: "text-amber-700 dark:text-amber-300", card: "border-amber-200 bg-amber-50/40 dark:bg-amber-950/40" },
  emerald: { badge: "bg-emerald-200 text-emerald-800", text: "text-emerald-700 dark:text-emerald-300", card: "border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/40" },
} as const;

function SectionCard({
  num,
  tone,
  title,
  children,
}: {
  num: number;
  tone: keyof typeof SECTION_TONE;
  title: string;
  children: React.ReactNode;
}) {
  const t = SECTION_TONE[tone];
  return (
    <section className={`rounded-lg border p-3 space-y-3 ${t.card}`}>
      <div className="flex items-center gap-2">
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-full text-micro font-bold select-none ${t.badge}`}
        >
          {num}
        </span>
        <p className={`text-xs font-semibold ${t.text}`}>{title}</p>
      </div>
      {children}
    </section>
  );
}

// ============================================================
// 메인
// ============================================================

export interface PropertyCardEditorProps {
  property: PropertyEntry;
  /** 법인 여부 — 법인은 §8④ 의제 비노출 (Step1 매트릭스와 동일 정책) */
  isCorporate: boolean;
  /** 과세기준일(`${과세연도}-06-01`) — 공시가격 조회 연도 자동 매핑용 */
  referenceDate?: string;
  /** 세부담상한 모드 — "auto"일 때만 직전연도 공시가격 섹션 노출 */
  capMode: "none" | "auto";
  /** 부부 공동명의 특례(§10의2) ON — 지분율 칸에 배우자 지분 합산 안내 (시행령 §5의2⑥⑦) */
  isJointOwnership?: boolean;
  onUpdate: (data: Partial<PropertyEntry>) => void;
}

export function PropertyCardEditor({
  property,
  isCorporate,
  referenceDate,
  capMode,
  isJointOwnership = false,
  onUpdate,
}: PropertyCardEditorProps) {
  // 직전연도 공시가격 조회용 기준일 (당해 referenceDate의 연도 − 1)
  const priorReferenceDate = (() => {
    const y = parseInt(referenceDate?.slice(0, 4) ?? "", 10);
    return Number.isFinite(y) ? `${y - 1}-06-01` : undefined;
  })();

  // 주택 세부담상한 경과조치(2024~2028) — 직전 연도 재산세 칸 노출 술어 (④ API 변환·⑧ validate와 같은 leaf)
  const assessmentYearNum = parseInt(referenceDate?.slice(0, 4) ?? "", 10);
  const s84 = section8Ref(assessmentYearNum, "④"); // 1세대 1주택자 의제 항 번호 (2027 귀속부터 §8⑤)
  const showTransitionalCap =
    Number.isFinite(assessmentYearNum) &&
    housingTransitionalCapInputApplies({
      assessmentYear: assessmentYearNum,
      propertyTaxAmount: property.propertyTaxAmount,
    });
  // 직전 공시 칸 hint — 재산세 §122 상한(구법)은 2024 귀속부터 직전 공시로 계산하지 않는다(재산세 경과조치는 아래 「직전 연도 재산세」 칸)
  const priorCapHint =
    Number.isFinite(assessmentYearNum) && assessmentYearNum >= PROPERTY_CONST.HOUSING_TAX_CAP_ABOLISHED_YEAR
      ? "종부세 세부담 상한(150%)의 직전연도 상당액 계산용"
      : "종부세 세부담 상한(150%)·재산세 세부담 상한 계산용";

  const addressValue: AddressValue = {
    road: property.road,
    jibun: property.jibun,
    building: property.building,
    detail: [property.dong, property.ho].filter(Boolean).join(" "),
    lng: "",
    lat: "",
    // 동·호를 함께 넘긴다 — 빠지면 다시 열었을 때 목록이 돌아오지 않고, 상세주소 입력이 아래 파싱으로
    //   동·호를 모두 비워(칸 비움·단동 숫자만) 공시가격 조회가 다른 세대 가격을 채웠다.
    //   이제 목록을 다시 불러오고, 못 불러와도 동·호는 지워지지 않는다(고칠 때는 아래 동·호 칸).
    //   계획서 docs/00-pm/comprehensive-property-card-dongho.plan.md R1
    dong: property.dong || undefined,
    ho: property.ho || undefined,
  };

  // ⑤ 다가구주택 라이브 안분 미리보기 (useMemo — useEffect→store 미러링 금지 정책)
  const multiFamilyPreview = useMemo(() => {
    if (!property.multiFamilyEnabled || property.floorUnits.length === 0) return [];
    const totalArea = property.floorUnits.reduce((s, u) => s + parseDecimal(u.area), 0);
    const assessed = parseAmount(property.assessedValue);
    if (totalArea <= 0 || assessed <= 0) return [];
    return property.floorUnits.map((u, i) => {
      const area = parseDecimal(u.area);
      const apportioned = Math.floor((assessed * area) / totalArea);
      return { label: u.label.trim() || `구분${i + 1}`, area, apportioned };
    });
  }, [property.multiFamilyEnabled, property.floorUnits, property.assessedValue]);

  // 고급 옵션 — 설정된 게 있으면 기본 펼침
  const advancedBadges = advancedOptionBadges(property);
  const [showAdvanced, setShowAdvanced] = useState(() => advancedBadges.length > 0);

  return (
    <div className="space-y-4">
      {/* ① 기본 정보 */}
      <SectionCard num={1} tone="sky" title="기본 정보">
        {residenceInputApplies({ assessmentYear: assessmentYearNum, isCorporate, exclusionType: property.exclusionType }) && (
          <ResidenceStatusField property={property} onUpdate={onUpdate} />
        )}
        {/* 소재지 */}
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">
            소재지 <span className="text-muted-foreground font-normal text-xs">(선택)</span>
          </label>
          <AddressSearch
            value={addressValue}
            // 상세주소 칸을 그리지 않는다 — 저장 필드가 없어 칸 값이 동·호 합성이라 한 글자씩 입력이 깨졌다.
            //   동·호는 세대 드롭다운과 아래 동·호 칸으로만 입력한다(계획서 comprehensive-property-card-detail-hide.plan.md R1)
            hideDetailInput
            onChange={(v) => {
              // 동·호는 세대 드롭다운이 싣는 값만 쓴다 — 상세주소 칸이 없어 파싱할 입력이 없다.
              //   남는 경로(주소 선택·지우기·동 선택·호 선택)에서 종전 파싱과 결과가 같음을 실측했다(계획서 R2)
              //   pnu: 조정대상지역 자동 판정용 법정동코드(종부령 §3①8호 나목 — lib/calc/comprehensive-rental-8na.ts)
              onUpdate({ jibun: v.jibun, road: v.road, building: v.building, dong: v.dong ?? "", ho: v.ho ?? "", pnu: v.pnu ?? "" });
            }}
          />
        </div>

        {/* 동·호 (공동주택 공시가격 조회용) */}
        {property.jibun && (
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-xs">
                동 <span className="text-muted-foreground">(선택)</span>
              </label>
              <input
                type="text"
                value={property.dong}
                onChange={(e) => onUpdate({ dong: e.target.value })}
                placeholder="동"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-xs">
                호수 <span className="text-muted-foreground">(선택)</span>
              </label>
              <input
                type="text"
                value={property.ho}
                onChange={(e) => onUpdate({ ho: e.target.value })}
                placeholder="호"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>
        )}

        {/* 공시가격 */}
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">
            공시가격 (과세기준일 기준) <span className="text-destructive">*</span>
          </label>
          <StandardPriceInput
            propertyKind="house_apart"
            totalPrice={property.assessedValue}
            onTotalPriceChange={(v) => onUpdate({ assessedValue: v })}
            jibun={property.jibun}
            dong={property.dong}
            ho={property.ho}
            referenceDate={referenceDate}
            enableLookup={true}
            label=""
            required
          />
        </div>

        {/* 지분율(%) + 재산세 감면율(%) */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">지분율 (%)</label>
            <DecimalInput
              value={property.ownershipRatio ?? "100"}
              onChange={(v) => {
                // ⑧ validation: 0~100% 범위 제한
                const num = parseFloat(v);
                if (v !== "" && (isNaN(num) || num < 0 || num > 100)) return;
                onUpdate({ ownershipRatio: v });
              }}
            />
            <p className="text-xs text-muted-foreground" data-testid="property-ownership-ratio-hint">
              {isJointOwnership
                ? "부부 공동명의 특례: 배우자 지분을 합산합니다 — 부부 둘만 소유하면 100."
                : "단독 소유면 100. 공유지분만 변경."}
            </p>
            <ReferenceSiteLinks sites={[REFERENCE_SITES.realEstateRegister]} />
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">
              재산세 감면율 (%){" "}
              <span className="font-normal text-muted-foreground text-xs">선택</span>
            </label>
            <DecimalInput
              value={property.reductionRate ?? ""}
              onChange={(v) => {
                // ⑧ validation: 0~100% 범위 제한 (Zod .max(1) 동기)
                const num = parseFloat(v);
                if (v !== "" && (isNaN(num) || num < 0 || num > 100)) return;
                onUpdate({ reductionRate: v });
              }}
            />
            <p className="text-xs text-muted-foreground" data-testid="comprehensive-reduction-rate-hint">
              재산세 비과세·과세면제·경감(지방세특례제한법·조세특례제한법·감면조례 등)의 감면율. 비과세·과세면제는 100.
              감면 없으면 입력 불필요.{" "}
              <LawArticleModal legalBasis={COMPREHENSIVE.PROPERTY_TAX_REDUCTION_PRICE} label="§6③" />
            </p>
            <p className="text-xs text-muted-foreground" data-testid="comprehensive-reduction-house-count-hint">
              100% 경감 주택도 세율 적용 주택 수에는 포함됩니다. 비과세·과세면제 주택(과세권 없음)의 주택 수 포함 여부는
              확인이 필요합니다 — 이 계산기는 포함해 계산합니다.
            </p>
          </div>
        </div>
      </SectionCard>

      {/* ② 세부담 상한 — 직전연도 공시가격 (capMode auto일 때만) */}
      {capMode === "auto" && (
        <SectionCard num={2} tone="amber" title="직전연도 공시가격 — 세부담 상한 계산용">
          <StandardPriceInput
            propertyKind="house_apart"
            totalPrice={property.priorAssessedValue}
            onTotalPriceChange={(v) => onUpdate({ priorAssessedValue: v })}
            jibun={property.jibun}
            dong={property.dong}
            ho={property.ho}
            referenceDate={priorReferenceDate}
            enableLookup={true}
            label="직전연도 공시가격"
            hideLabel
            required
            hint={`직전연도 6월 1일 기준 — ${priorCapHint}. 합산배제로 판정된 주택은 계산에서 빠집니다. 같은 지번으로 직전연도가 조회됩니다.`}
          />
          <PriorResidenceField property={property} assessmentYear={assessmentYearNum} isCorporate={isCorporate} onUpdate={onUpdate} />
        </SectionCard>
      )}

      {/* ③ 면적·지역·재산세 */}
      <SectionCard num={capMode === "auto" ? 3 : 2} tone="emerald" title="면적·지역·재산세">
        {/* 전용면적 + 토지 과세면적 */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">건물 전용면적 (㎡)</label>
            <input
              type="text"
              inputMode="decimal"
              value={property.area}
              onChange={(e) => onUpdate({ area: e.target.value.replace(/[^0-9.]/g, "") })}
              placeholder="0.00"
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p className="text-xs text-muted-foreground">합산배제 요건 판정에 사용</p>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium">
              토지 과세면적 (㎡)
              <span className="ml-1 text-xs font-normal text-muted-foreground">선택</span>
            </label>
            <input
              type="text"
              inputMode="decimal"
              value={property.landArea ?? ""}
              onChange={(e) => onUpdate({ landArea: e.target.value.replace(/[^0-9.]/g, "") })}
              placeholder=""
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <p className="text-xs text-muted-foreground">과세표준 명세서 기재용 (계산에는 쓰이지 않음)</p>
          </div>
        </div>

        {/* 수도권 여부 */}
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">수도권 여부</label>
          <select
            value={property.location}
            onChange={(e) => onUpdate({ location: e.target.value as "metro" | "non_metro" })}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="metro">수도권</option>
            <option value="non_metro">비수도권</option>
          </select>
          <p className="text-xs text-muted-foreground">임대 가격 기준 차이</p>
        </div>

        {/* 재산세 부과세액 직접입력 (비율 안분 공제 ⓐ) */}
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">
            재산세 부과세액 (직접입력){" "}
            <span className="font-normal text-muted-foreground text-xs">선택</span>
          </label>
          <CurrencyInput
            label="재산세 부과세액"
            hideLabel
            value={property.propertyTaxAmount}
            onChange={(v) => onUpdate({ propertyTaxAmount: v })}
            hideUnit
            data-testid="comprehensive-property-tax-amount-input"
          />
          <p className="text-xs text-muted-foreground" data-testid="comprehensive-property-tax-amount-hint">
            재산세 본세만 입력하세요(도시지역분·지방교육세 제외, 탄력세율·세부담 상한·감면 적용 후).
            고지서 합계액을 넣으면 공제가 커집니다. 다가구주택은 구별 합산액. 입력값은 비율 안분
            공제(ⓐ)에 그대로 쓰이고, 비워두면 공시가격으로 자동 계산됩니다.
          </p>
        </div>

        {/* 주택 세부담상한 경과조치 — 직전 연도 고지서 재산세(본세). 직접입력이 없는 주택만(직접입력 금액엔 이미 반영됨).
            0원 입력 가능(= 직전 과세 없음) — 빈칸과 구분되므로 blank→0 변환 금지 */}
        {showTransitionalCap && (
          <div className="space-y-1.5" data-testid="comprehensive-transitional-cap-field">
            <label className="block text-sm font-medium">
              직전 연도 재산세 (본세){" "}
              <span className="font-normal text-muted-foreground text-xs">선택</span>
            </label>
            <CurrencyInput
              label="직전 연도 재산세(본세)"
              hideLabel
              value={property.previousYearHousingBaseTax}
              onChange={(v) => onUpdate({ previousYearHousingBaseTax: v })}
              hideUnit
              data-testid="comprehensive-transitional-cap-input"
            />
            <p className="text-xs text-muted-foreground" data-testid="comprehensive-transitional-cap-hint">
              2024년 1월 1일 전에 재산세가 과세된 주택만 입력합니다. 2024년 6월 1일 이후 처음 과세된 신축주택은
              0원을 입력합니다. 직전 연도 고지서의 재산세 본세(도시지역분·지방교육세 제외, 감면·지분 적용 후)를
              넣으면 재산세 부과세액에 종전 지방세법 §122 세부담상한({COMPREHENSIVE.TAX_CAP_HOUSING_TRANSITIONAL}①)을
              적용합니다{isCorporate ? ` — 법인 소유 주택은 직전 연도 재산세의 ${PROPERTY_CONST.HOUSING_TAX_CAP_PCT_CORPORATE}%` : ""}.
              비워두면 이 상한을 적용하지 않고 계산합니다.
            </p>
          </div>
        )}
      </SectionCard>

      {/* ▸ 고급 옵션 (접이식) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/20 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">고급 옵션</p>
            {!showAdvanced &&
              advancedBadges.map((b) => (
                <span
                  key={b}
                  className="inline-flex items-center text-micro px-1.5 py-0.5 rounded-full border border-violet-200 bg-violet-50 text-violet-700"
                >
                  {b}
                </span>
              ))}
          </div>
          <ExpandToggleButton
            open={showAdvanced}
            onClick={() => setShowAdvanced((v) => !v)}
            tone="slate"
          />
        </div>
        {!showAdvanced && (
          <p className="mt-1.5 text-caption text-slate-600 dark:text-slate-400">
            소유자 분리 · 다가구주택 · 합산배제 신청 · {s84} 의제 특례
          </p>
        )}

        {showAdvanced && (
          <div className="mt-3 space-y-3">
            {/* 건물·부속토지 소유자 분리 (시가표준액 비율 안분) */}
            <ToggleCard
              tone="amber"
              title="건물·부속토지 소유자 분리"
              description={`주택의 건물과 부속토지 소유자가 다른 경우(부속토지만 또는 건물만 소유), 공시가격을 건물·토지 시가표준액 비율로 안분합니다 (종부세법 ${s84}1호)`}
              checked={property.appurtenantSplitEnabled}
              onCheckedChange={(v) => onUpdate({ appurtenantSplitEnabled: v })}
            >
              <div className="space-y-3">
                {/* 소유 부분 */}
                <RadioCardGroup<"land" | "building">
                  name={`appurtenant-part-${property.id}`}
                  tone="amber"
                  layout="inline"
                  value={(property.appurtenantOwnedPart as "land" | "building") || "land"}
                  onChange={(v) => onUpdate({ appurtenantOwnedPart: v })}
                  options={[
                    { value: "land", label: "토지만 소유", testId: `appurtenant-land-${property.id}` },
                    { value: "building", label: "건물만 소유", testId: `appurtenant-building-${property.id}` },
                  ]}
                />
                {/* 당해연도 시가표준액 */}
                <ToneCard tone="amber" title="당해연도 시가표준액" bodyClassName="space-y-2">
                  <div className="grid grid-cols-2 gap-3">
                    <CurrencyInput label="토지" value={property.landStdValue} onChange={(v) => onUpdate({ landStdValue: v })} hideUnit />
                    <CurrencyInput label="건물" value={property.buildingStdValue} onChange={(v) => onUpdate({ buildingStdValue: v })} hideUnit />
                  </div>
                </ToneCard>
                {/* 직전연도 시가표준액 (세부담상한 자동계산용) */}
                <ToneCard
                  tone="amber"
                  bodyClassName="space-y-2"
                  title={<>직전연도 시가표준액{" "}<span className="font-normal text-muted-foreground">(세부담상한 자동계산 시)</span></>}
                >
                  <div className="grid grid-cols-2 gap-3">
                    <CurrencyInput label="토지" value={property.priorLandStdValue} onChange={(v) => onUpdate({ priorLandStdValue: v })} hideUnit />
                    <CurrencyInput label="건물" value={property.priorBuildingStdValue} onChange={(v) => onUpdate({ priorBuildingStdValue: v })} hideUnit />
                  </div>
                </ToneCard>
                {/* 안분비율 자동 표시 — 양 시가표준액 >0 시만 (0-division 가드) */}
                {(() => {
                  const land = parseAmount(property.landStdValue);
                  const bldg = parseAmount(property.buildingStdValue);
                  const total = land + bldg;
                  if (total <= 0) return null;
                  const ownLand = (property.appurtenantOwnedPart || "land") === "land";
                  const num = ownLand ? land : bldg;
                  const pct = ((num / total) * 100).toFixed(2);
                  return (
                    <p
                      className="text-xs text-amber-800 bg-amber-100/60 border border-amber-200 rounded-md px-3 py-2 dark:text-amber-200 dark:bg-amber-900/40"
                      data-testid={`appurtenant-ratio-${property.id}`}
                    >
                      안분비율: {pct}% ({ownLand ? "토지" : "건물"} {formatKRW(num)} / 전체 {formatKRW(total)})
                    </p>
                  );
                })()}
              </div>
            </ToggleCard>

            {/* 다가구주택 층별 면적안분 */}
            <ToggleCard
              tone="violet"
              title="다가구주택 층별(구별) 면적 입력"
              description="다가구주택의 구별(층별) 전용면적을 입력하면 통합 공시가격을 면적 비율로 안분하여 각 구의 재산세를 자동 계산합니다. 계산된 합계액이 재산세 부과세액(ⓐ)으로 사용됩니다."
              checked={property.multiFamilyEnabled ?? false}
              onCheckedChange={(v) =>
                onUpdate({
                  multiFamilyEnabled: v,
                  floorUnits: v
                    ? property.floorUnits.length > 0
                      ? property.floorUnits
                      : [{ label: "", area: "" }]
                    : [],
                })
              }
            >
              <div className="space-y-3">
                {/* 구별 면적 행 */}
                {property.floorUnits.map((unit, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={unit.label}
                      onChange={(e) => {
                        const next = property.floorUnits.map((u, i) =>
                          i === idx ? { ...u, label: e.target.value } : u,
                        );
                        onUpdate({ floorUnits: next });
                      }}
                      placeholder={`구분${idx + 1}`}
                      className="w-24 min-w-0 rounded-md border border-input bg-background px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-violet-400"
                      onFocus={(e) => e.target.select()}
                    />
                    <DecimalInput
                      value={unit.area}
                      placeholder="전용면적"
                      onChange={(v) => {
                        const next = property.floorUnits.map((u, i) =>
                          i === idx ? { ...u, area: v } : u,
                        );
                        onUpdate({ floorUnits: next });
                      }}
                    />
                    <span className="shrink-0 text-xs text-muted-foreground">㎡</span>
                    <button
                      type="button"
                      onClick={() => {
                        onUpdate({ floorUnits: property.floorUnits.filter((_, i) => i !== idx) });
                      }}
                      className="ml-auto shrink-0 rounded p-1 text-xs text-muted-foreground hover:text-destructive"
                      aria-label={`${unit.label || `구분${idx + 1}`} 삭제`}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                {/* 행 추가 버튼 */}
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({ floorUnits: [...property.floorUnits, { label: "", area: "" }] })
                  }
                  className="w-full rounded-md border border-dashed border-violet-300 bg-violet-50/40 py-1.5 text-xs text-violet-700 hover:bg-violet-100/60 dark:text-violet-300 dark:bg-violet-950/40"
                >
                  + 구별(층별) 추가
                </button>
                {/* 라이브 안분 미리보기 */}
                {multiFamilyPreview.length > 0 && (
                  <div className="rounded-md border border-violet-200 bg-violet-50/60 px-3 py-2 text-xs text-violet-800 dark:text-violet-200 dark:bg-violet-950/40">
                    <span className="font-semibold">안분 공시가격 미리보기: </span>
                    {multiFamilyPreview.map((v, i) => (
                      <span key={i}>
                        {i > 0 && " · "}
                        {v.label} {formatKRW(v.apportioned)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </ToggleCard>

            {/* 합산배제 신청 유형 */}
            <div className="space-y-1.5">
              <label className="block text-sm font-medium">합산배제 신청 유형</label>
              <select
                value={property.exclusionType}
                onChange={(e) => {
                  const v = e.target.value;
                  // 임대주택 유형을 고르면 임대등록 유형(다음 단계 둘째 드롭다운)을 늘 맞춘다(단일 출처 toRegistrationType).
                  // 종전엔 단기 2종·6호만 맞춰, 공공건설·공공매입·민간건설을 골라도 둘째가 기본값(장기일반 매입)으로 남아
                  // 엔진이 8호로 판정했다.
                  onUpdate(
                    isRentalExclusionType(v)
                      ? { exclusionType: v, rentalRegistrationType: toRegistrationType(v) }
                      : { exclusionType: v },
                  );
                }}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {EXCLUSION_TYPE_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {property.exclusionType !== "none" && (
                <p className="text-xs text-amber-700 dark:text-amber-400">
                  ⚠ 합산배제 신청 시 다음 단계에서 요건 정보를 추가 입력해주세요.
                </p>
              )}
            </div>

            {/* §8④ 1세대1주택자 의제 특례 — 개인 + 합산배제 미신청 주택만 */}
            {!isCorporate && property.exclusionType === "none" && (
              <ToggleCard
                tone="violet"
                title={`1세대 1주택 의제 (${s84})`}
                description="일시적 2주택 · 상속주택 · 지방 저가주택 · 다른 주택의 부속토지 · 인구감소지역 주택 · 준공후미분양주택"
                trailing={
                  <LawArticleModal
                    legalBasis={`종합부동산세법 ${s84}`}
                    label={section8BadgeLabel(s84, assessmentYearNum, localTodayAsUtc())}
                  />
                }
                checked={(property.section8para4Type ?? "none") !== "none"}
                onCheckedChange={(v) =>
                  onUpdate(
                    v
                      ? { section8para4Type: "temporary_two_house" }
                      : {
                          section8para4Type: "none",
                          newHouseAcquisitionDate: "",
                          inheritanceOpenDate: "",
                          inheritanceShareRatio: "",
                          regionalLowPriceMetroArea: "",
                          ...CLEARED_SPECIAL_ACT,
                        },
                  )
                }
              >
                <RadioCardGroup<Section8Para4Type>
                  name={`s84-${property.id}`}
                  tone="violet"
                  layout="stack"
                  value={(property.section8para4Type as Section8Para4Type) || "temporary_two_house"}
                  onChange={(v) => onUpdate({ section8para4Type: v, ...CLEARED_SPECIAL_ACT })}
                  options={[
                    {
                      value: "temporary_two_house",
                      label: `일시적 2주택 (${s84}2호)`,
                      description: "1주택 양도 전 신규주택 취득 — 과세기준일 현재 취득일부터 3년 이내 (2022 귀속은 2년)",
                      trailing: (
                        <LawArticleModal
                          legalBasis="종합부동산세법 시행령 §4의2 ①"
                          label="령 §4의2①"
                        />
                      ),
                      testId: `s84-temporary-${property.id}`,
                    },
                    {
                      value: "inherited_house",
                      label: `상속주택 (${s84}3호)`,
                      description: "상속개시 5년 미경과 / 지분 40% 이하 / 지분 상당 공시가격 6억(수도권 밖 3억) 이하 중 하나 — 일반주택이 2채 이상이어도 지정하면 세율 주택 수에서 빠집니다 (2021 귀속은 공동상속 지분 20%·3억 이하만, 의제 없음)",
                      trailing: (
                        <LawArticleModal
                          legalBasis="종합부동산세법 시행령 §4의2 ②"
                          label="령 §4의2②"
                        />
                      ),
                      testId: `s84-inherited-${property.id}`,
                    },
                    {
                      value: "regional_low_price",
                      label: `지방 저가주택 (${s84}4호)`,
                      description: "공시가격 4억원 이하(2024 귀속까지 3억) + 수도권 밖(광역시·세종은 군·읍·면만) 또는 수도권 중 연천·강화·옹진·가평",
                      trailing: (
                        <LawArticleModal
                          legalBasis="종합부동산세법 시행령 §4의2 ③"
                          label="령 §4의2③"
                        />
                      ),
                      testId: `s84-regional-${property.id}`,
                    },
                    {
                      value: "appurtenant_land_only",
                      label: `다른 주택의 부속토지 (${s84}1호)`,
                      description: "건물·토지 소유자가 다른 경우 — 신청 불요(당연 적용). 세율 주택 수에는 포함됩니다",
                      testId: `s84-appurtenant-${property.id}`,
                    },
                    {
                      value: "population_decline_71_2",
                      label: "인구감소지역 주택 (조특법 §71의2②)",
                      description: "2024.1.4.~2029.12.31. 취득 · 1채 · 기존 주택과 다른 시·군·구 — 2024 귀속부터",
                      trailing: <LawArticleModal legalBasis="조세특례제한법 §71의2 ②" label="조특법 §71의2②" />,
                      testId: `s84-population-decline-${property.id}`,
                    },
                    {
                      value: "unsold_98_9",
                      label: "준공후미분양주택 (조특법 §98의9②)",
                      description: "2024.1.10.~2027.12.31. 취득 · 수도권 밖 · 전용 85㎡ 이하 · 취득가액 7억원(2026.2.26. 이전 취득 6억원) 이하 — 2024 귀속부터",
                      trailing: <LawArticleModal legalBasis="조세특례제한법 §98의9 ②" label="조특법 §98의9②" />,
                      testId: `s84-unsold-${property.id}`,
                    },
                  ]}
                />

                {/* 2호 — 신규주택 취득일 */}
                {property.section8para4Type === "temporary_two_house" && (
                  <div className="space-y-1.5" data-testid={`s84-new-house-date-${property.id}`}>
                    <label className="block text-sm font-medium">신규주택 취득일</label>
                    <DateInput
                      value={property.newHouseAcquisitionDate}
                      onChange={(v) => onUpdate({ newHouseAcquisitionDate: v })}
                    />
                    <p className="text-xs text-muted-foreground">
                      과세기준일 현재 취득일부터 3년(2022 귀속은 2년)이 지나지 않아야 합니다 (령 §4의2①).
                      조정대상지역 종전주택을 가진 채 2026.8.4. 이후 조정대상지역 신규주택을 취득했다면 2년입니다 — 계산기는 3년으로 봅니다, 확인 필요.
                    </p>
                  </div>
                )}

                {/* 3호 — 상속개시일 + 지분율 */}
                {property.section8para4Type === "inherited_house" && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="block text-sm font-medium">상속개시일</label>
                      <DateInput
                        value={property.inheritanceOpenDate}
                        onChange={(v) => onUpdate({ inheritanceOpenDate: v })}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-sm font-medium">상속 지분율 (%)</label>
                      <DecimalInput
                        value={property.inheritanceShareRatio}
                        onChange={(v) => onUpdate({ inheritanceShareRatio: v })}
                      />
                    </div>
                  </div>
                )}
                {property.section8para4Type === "inherited_house" && (
                  <p className="text-xs text-muted-foreground">
                    두 칸 모두 입력하세요 — 상속개시 5년 미경과 · 지분 40% 이하 · 지분 상당 공시가격 6억(수도권 밖 3억) 이하 중 하나만 맞으면 됩니다 (령 §4의2②).
                  </p>
                )}

                <SpecialActHouseFields property={property} onUpdate={onUpdate} />

                {/* 4호 라목 — 서울 외 수도권 인구감소·접경 지역 (령 §4의2③2호 라목·칙 §4의6) */}
                {property.section8para4Type === "regional_low_price" && property.location === "metro" && (
                  <div className="space-y-1.5">
                    <label className="block text-sm font-medium">수도권 소재 군</label>
                    <RadioCardGroup<"yeoncheon_ganghwa_ongjin" | "gapyeong">
                      name={`regional-metro-area-${property.id}`}
                      tone="violet"
                      layout="stack"
                      value={(property.regionalLowPriceMetroArea ?? "") as "yeoncheon_ganghwa_ongjin" | "gapyeong" | ""}
                      onChange={(v) => onUpdate({ regionalLowPriceMetroArea: v })}
                      options={[
                        {
                          value: "yeoncheon_ganghwa_ongjin",
                          label: "경기 연천군 · 인천 강화군 · 옹진군",
                          description: "2023 귀속부터",
                          testId: `s84-metro-area-yeoncheon-${property.id}`,
                        },
                        {
                          value: "gapyeong",
                          label: "경기 가평군",
                          description: "2025 귀속부터 (시행규칙 2025.3.21. 개정)",
                          testId: `s84-metro-area-gapyeong-${property.id}`,
                        },
                      ]}
                    />
                    <p className="text-xs text-muted-foreground">
                      수도권 주택은 이 4개 군에 있을 때만 지방 저가주택입니다 (령 §4의2③2호 라목, 시행규칙 §4의6).
                    </p>
                  </div>
                )}
              </ToggleCard>
            )}

            {/* 세율 적용 주택 수 제외 (령 §4의3③3호 다목·바목) — 개인·법인 공통, 합산배제 미신청 주택만 */}
            {property.exclusionType === "none" && (
              <RateCountExclusionCard property={property} onUpdate={onUpdate} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
