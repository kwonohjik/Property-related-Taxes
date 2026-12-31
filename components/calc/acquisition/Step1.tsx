import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { StandardPriceInput } from "@/components/calc/inputs/StandardPriceInput";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION_NON_REALTY } from "@/lib/tax-engine/legal-codes";
import {
  isDeemedAcquisitionCause,
  type FormState,
} from "./shared";
import { DeemedMajorShareholderSection } from "./deemed/DeemedMajorShareholderSection";
import { DeemedLandCategorySection } from "./deemed/DeemedLandCategorySection";
import { DeemedRenovationSection } from "./deemed/DeemedRenovationSection";
import { FamilySaleSection, PriceGapShareField } from "./FamilySaleSection";
import { priceGapShareVisible, saleSellerRelationVisible } from "@/lib/calc/acquisition-family-sale-fields";
import { relatedPartyVisible } from "@/lib/calc/acquisition-tax-base-fields";
import { usesMarketValueInput } from "@/lib/calc/acquisition-tax-base-fields";
import { isVehicleOrMachinery } from "@/lib/tax-engine/acquisition-vehicle-tax-base";
import { formNeedsGiftStandardValue } from "@/lib/calc/acquisition-gift-std-fields";
import { HouseLandOnlyField } from "./TaxBaseFields";
import { VehiclePriceExceptionField } from "./TaxBaseFields";
import { InheritedVehicleExemptField } from "./InheritedVehicleExemptField";
import { InstallmentPaymentsSection } from "./InstallmentPaymentsSection";
import type { InstallmentRow } from "./InstallmentPaymentsSection";
import { houseLandOnlySelected } from "@/lib/calc/acquisition-tax-base-fields";

interface Step1Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
  /** 시가표준액 단가 (원/㎡) — 토지·농지 전용 */
  standardValuePerSqm?: string;
  onStandardValuePerSqmChange?: (v: string) => void;
  /** 취득일 (공시가격 기준연도 자동 계산용) */
  referenceDate?: string;
  isHousing: boolean;
}

/** form.propertyType → StandardPriceInput propertyKind 변환 */
function toPropertyKind(propertyType: string): "land" | "building_non_residential" | "house_individual" | "house_apart" {
  if (propertyType === "housing") return "house_apart";
  if (propertyType === "land" || propertyType === "land_farmland") return "land";
  return "building_non_residential";
}

/**
 * Step 1: 물건 상세 — 주거전용면적·시가표준액·사치성·특수관계인
 * 간주취득 시: Step 1-D 패널로 대체 (과점주주·지목변경·건물 개수)
 * tone: sky (면적·시가표준액) / amber (사치성·특수관계인)
 */
export function Step1({
  form,
  set,
  standardValuePerSqm,
  onStandardValuePerSqmChange,
  referenceDate,
  isHousing,
}: Step1Props) {
  const isVehicle = isVehicleOrMachinery(form.propertyType);
  // 간주취득 — Step 1-D 전용 패널로 대체
  const isDeemed = isDeemedAcquisitionCause(form.acquisitionCause);
  if (isDeemed) {
    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-violet-200 bg-violet-50/40 px-3 py-2 text-xs text-violet-800 dark:text-violet-200 dark:bg-violet-950/40">
          <span className="font-semibold">간주취득 (§7④⑤·§10의6)</span> — 유형별 상세 정보를 입력하세요.
          계산 완료 후 결과에서 산식과 세액을 확인할 수 있습니다.
        </div>
        {form.acquisitionCause === "deemed_major_shareholder" && (
          <DeemedMajorShareholderSection form={form} set={set} />
        )}
        {form.acquisitionCause === "deemed_land_category" && (
          <DeemedLandCategorySection form={form} set={set} />
        )}
        {form.acquisitionCause === "deemed_renovation" && (
          <DeemedRenovationSection form={form} set={set} />
        )}
      </div>
    );
  }

  // 조정대상지역 증여의 중과 판정에 필요하면 「선택」 안내를 거둔다 (⑧⑫와 같은 술어)
  const stdForSurcharge = formNeedsGiftStandardValue(form);
  const landOnly = isHousing && houseLandOnlySelected(form);
  const stdHint = landOnly ? "취득한 부속토지의 시가표준액을 입력하세요" : stdForSurcharge ? "조정대상지역 증여의 중과 판정에 필요합니다" : "없으면 신고가액으로 과세";

  return (
    <div className="space-y-4">
      {/* 비과세면 시가표준액이 필요 없어 그 앞에서 묻는다 */}
      <InheritedVehicleExemptField form={form} set={set} />

      {/* 면적·시가표준액 — sky 카드 */}
      <ToneCard tone="sky" sectionNum={1} title="물건 상세" bodyClassName="space-y-3">
        {isHousing && (
          <FieldCard
            label="주거전용면적 (㎡) — 다가구주택은 가장 큰 가구의 전용면적, 단독주택은 지하실·분리된 창고·차고 제외"
            hint={`${ACQUISITION.HOUSING_ACT_RULE_2} — 단독주택은 지하실(거실로 쓰는 면적 제외)·본 건축물과 분리된 창고·차고·화장실을 뺀 면적, 다가구주택은 공용 복도·계단·현관도 뺀 면적입니다. 서민주택 판정(농어촌특별세)은 이 면적으로 85㎡(수도권 외 읍·면 100㎡) 이하인지 먼저 대조하며, 부수토지 배율은 「감면 확인」 단계의 「농특세 서민주택 판정」 카드에서 확인합니다`}
            stacked
          >
            <DecimalInput
              value={form.areaSqm}
              onChange={(v) => set("areaSqm", v)}
              unit="㎡"
              data-testid="acq-area-sqm"
            />
          </FieldCard>
        )}

        <div className="space-y-1.5">
          <p className="text-sm font-medium leading-none">
            {landOnly ? "부속토지의 시가표준액" : isHousing ? (stdForSurcharge ? "주택공시가격 (시가표준액)" : "주택공시가격 (시가표준액, 선택)") : isVehicle ? "시가표준액" : "시가표준액 (선택)"}
          </p>
          {["housing", "land", "land_farmland"].includes(form.propertyType) ? (
            <StandardPriceInput
              propertyKind={toPropertyKind(form.propertyType)}
              totalPrice={form.standardValue}
              onTotalPriceChange={(v) => set("standardValue", v)}
              pricePerSqm={standardValuePerSqm}
              onPricePerSqmChange={onStandardValuePerSqmChange}
              jibun={form.jibun}
              dong={form.dong}
              ho={form.ho}
              referenceDate={referenceDate}
              label=""
              hint={stdHint}
              // 부속토지만이면 조회 값(주택 전체 공시가격)이 들어가면 환산이 무효가 된다
              enableLookup={!landOnly}
            />
          ) : (
            <CurrencyInput
              label=""
              value={form.standardValue}
              onChange={(v) => set("standardValue", v)}
              placeholder={isVehicle ? "지방자치단체가 결정한 시가표준액" : "없으면 신고가액으로 과세"}
              data-testid="acq-standard-value"
            />
          )}
          {isVehicle && (
            <p className="text-xs text-muted-foreground" data-testid="vehicle-standard-value-notice">
              차량·기계장비는 상속·증여로 받으면 시가표준액으로, 사면 신고가액과 시가표준액 중 큰 금액으로 과세합니다 ({ACQUISITION_NON_REALTY.VEHICLE_TAX_BASE}).
            </p>
          )}
        </div>
      </ToneCard>

      <VehiclePriceExceptionField form={form} set={set} />

      {/* 증여·기부 — 과세표준은 시가인정액 (§10의2①). 특수관계인 토글 안에 숨어 있던 칸을 바로 보인다(U2).
          부담부증여는 기본 정보 단계에서 시가를 받으므로 여기서 다시 묻지 않는다. */}
      {(form.acquisitionCause === "gift" || form.acquisitionCause === "donation") && usesMarketValueInput(form) && (
        <ToneCard tone="amber" title="시가인정액" bodyClassName="space-y-2">
          <CurrencyInput
            label="시가인정액 (매매사례가액·감정가액·공매가액 등)"
            value={form.marketValue}
            onChange={(v) => set("marketValue", v)}
            placeholder="없으면 시가표준액으로 과세"
          />
          <p className="text-xs text-muted-foreground">
            증여 취득의 과세표준은 시가인정액입니다. 시가인정액을 산정하기 어려우면 시가표준액으로 하고, 시가표준액 1억원 이하 부동산은 둘 중 납세자가 정하는 가액으로 합니다 (지방세법 §10의2②).
          </p>
        </ToneCard>
      )}

      {/* 매도인 관계 — 배우자·직계존비속 매매의 증여 간주 (§7⑪). 고르면 특수관계인 여부·시가는 이 카드가 받는다 */}
      {saleSellerRelationVisible(form) && <FamilySaleSection form={form} set={set} />}

      {/* 특수 조건 — amber 카드 (유상거래 전용 — §10의3② 부당행위계산) */}
      {relatedPartyVisible(form) && (
        <ToggleCard
          tone="amber"
          title="특수관계인 간 거래"
          description="시가보다 3억원 이상 또는 시가의 5% 이상 낮게 사면 시가 기준 과세"
          checked={form.isRelatedParty}
          onCheckedChange={(v) => set("isRelatedParty", v)}
        >
          <CurrencyInput
            label="시가인정액 (감정가·매매사례가액)"
            value={form.marketValue}
            onChange={(v) => set("marketValue", v)}
            placeholder="시가 기준 금액"
          />
        </ToggleCard>
      )}

      {priceGapShareVisible(form) && <PriceGapShareField form={form} set={set} />}
      <HouseLandOnlyField form={form} set={set} />

      {/* 연부 회차 정보 — 매매 + 연부 ON 시만 표시 */}
      {!isDeemedAcquisitionCause(form.acquisitionCause) &&
        form.acquisitionCause === "purchase" &&
        form.isInstallmentAcquisition && (
          <InstallmentPaymentsSection
            installments={(form.installments ?? []) as InstallmentRow[]}
            contractDate={form.installmentContractDate}
            onChange={(rows) => set("installments", rows)}
          />
        )}

      <ToggleCard
        tone="amber"
        title="사치성 재산"
        description="골프장·고급주택·고급오락장·고급선박 — 중과세 적용 (지방세법 §13⑤)"
        checked={form.isLuxuryProperty}
        onCheckedChange={(v) => set("isLuxuryProperty", v)}
        trailing={
          <TaxHelp
            title="사치성 재산 정의 및 판정 기준"
            summary="사치성 재산은 표준세율 + 8%p 중과. 별장(§13⑤1호)은 2023.3.14부터 삭제."
            details={`## 사치성 재산 (지방세법 §13⑤)

## 골프장 (§13⑤2호)
「체육시설법」상 회원제 골프장용 부동산 중 구분등록 대상 토지·건축물 (대중제 골프장 제외)

## 별장 (§13⑤1호 — 2023.3.14 삭제)
주거용 건물로 상시 주거 목적이 아닌 휴양·피서·놀이 용도.
**2023.3.14 이후 취득분은 중과 미적용** (지방세법 §13⑤ 1호 삭제).
2023.3.13 이전 취득분은 여전히 중과 대상.

## 고급주택 (§13⑤3호 · 시행령 §28④)
보유 주택 수와 무관하게, 1구(1세대가 독립하여 구분 사용하는 부분)가 다음 중 하나에 해당하면 고급주택:
1. 건축물 연면적(주차장 제외) **331㎡ 초과**
2. 대지면적 **662㎡ 초과**
3. 엘리베이터 설치(적재하중 200kg 이하 소형 제외) — 공동주택 제외
4. 에스컬레이터 또는 **67㎡ 이상 수영장** 설치 — 공동주택 제외
5. 공동주택(다가구는 가구별) 연면적(공용면적 제외) **245㎡ 초과** (복층형 274㎡ — 한 층이 245㎡를 넘으면 제외)

**가액 요건**: 1·2·3·5는 취득 당시 **시가표준액 9억 원 초과**일 때만 해당 (4는 가액 요건 없음).
부속토지 경계가 명확하지 않으면 건축물 바닥면적의 10배를 부속토지로 봅니다.
취득일부터 60일(상속은 상속개시일이 속하는 달의 말일부터 6개월, 외국 주소 9개월) 안에 주거용이 아닌 용도로 쓰거나 용도변경공사를 착공하면 제외됩니다.

⚠️ **2026.7.1. 이후 취득분**: 법률 §13⑤3호에서 「67㎡ 이상 수영장 등 부대시설」 요건이 삭제되고 「면적과 가액」 기준만 남았으나, 시행령 §28④는 아직 그대로입니다 — 엘리베이터·에스컬레이터·수영장 요건(3·4)의 적용 여부는 확인 필요합니다.

## 고급오락장 (§13⑤4호)
카지노·나이트클럽·요정·카바레·무도유흥주점 등 풍속영업 용도 건물

## 고급선박 (§13⑤5호)
비업무용 자가용 선박으로서 대통령령 기준 초과 (레저용)

## 중과 산식
**단독 사치성**: 표준세율 + 중과기준세율(2%) × 400% = 표준세율 + **8%p**
예: 9억 초과 주택 3% → 3% + 8% = **11%**

**사치성 + 다주택 중복** (§13의2③):
다주택 중과세율(8% 또는 12%) + 8%p
예: 조정 3주택 12% + 8% = **20%**`}
            legalBasis="지방세법 제13조 제5항"
          />
        }
      >
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">사치성 재산 유형 선택 (별장은 2023.3.14 이후 폐지)</p>
          <RadioCardGroup
            tone="amber"
            layout="stack"
            name="luxuryType"
            value={form.luxuryType}
            onChange={(v) => set("luxuryType", v)}
            options={[
              { value: "golf_course", label: "골프장" },
              { value: "villa", label: "별장 (2023.3.14 이전 취득분에만 적용)" },
              { value: "luxury_housing", label: "고급주택 (면적·시설 기준 초과 — 도움말 참고)" },
              { value: "luxury_entertainment", label: "고급오락장 (카지노·나이트클럽 등)" },
              { value: "luxury_vessel", label: "고급선박" },
            ]}
          />
        </div>
      </ToggleCard>
    </div>
  );
}
