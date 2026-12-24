"use client";

/**
 * 이월과세 «증여자가 신축·증축한 건물» 입력 — 소득세법 §114조의2 (환산취득가액 5% 가산세)
 *
 * 계획서: docs/00-pm/carryover-donor-built-114-2.plan.md §3.2·§6 (PR-2)
 *
 * · 노출은 `donorBuiltApplicable`(자산 전체) 또는 `donorBuiltPartApplicable`(`mode="part"` — split 건물 파트, PR-3) 하나(⑤) — ④ 전송·⑧ 필수와 같은 술어다. 엔진·⑫가 거부하는 조합(실가 승계·PHD·분리 계산·부담부증여·겸용·상가 등)에서는 렌더하지 않는다.
 * · 위치는 «② 증여자 취득가액»의 환산 입력 **다음**이다 — 계산 순서(환산 → 그 건물이 신축·증축인가)가 화면 순서다.
 * · 신축·증축일은 증여자 취득일로 **자동 채우지 않는다**(증축은 날짜가 다르고, 일체 주택은 취득일이 토지 선취득일일 수 있다).
 * · 일체 주택: 개별주택가격은 토지+건물 결합 공시라 **건물분만** 가산세 대상이다 — 취득 당시 토지·건물 기준시가를 받고(아래), 양도 당시 토지·건물 기준시가·
 *   양도가액 구분은 기존 `LandBuildingSaleSplitSection`(자산 수준 칸)을 재사용한다(Q-6 b).
 * · 「건물(토지 제외)」 신축: 기준시가 = 토지분 + 건물분이라 같은 (가)·(나) 칸을 받는다(계획서 donor-built-114-2-penalty-land-base PR-2). 양도 당시 부분 칸은
 *   여기 (나)가 정본이고, 판매 블록(`BuildingSaleStdParts`)은 읽기 전용 합계만 둔다(`donorBuiltBuildingTransferPartsInSection`).
 * · `useEffect → store` 미러링 없음 — 모든 쓰기는 onChange 에서 한 번에 한다.
 */
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { LandPriceLookupField } from "@/components/calc/inputs/LandPriceLookupField";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { LandBuildingSaleSplitSection } from "./LandBuildingSaleSplitSection";
import { TransferStdPriceCard } from "./TransferStdPriceCards";
import { donorBuiltApplicable, donorBuiltNeedsHousingSplit } from "@/lib/calc/donor-built-scope";
import { donorBuiltBuildingBase } from "@/lib/calc/donor-built-scope";
import { TRANSFER } from "@/lib/tax-engine/legal-codes";
import { donorBuiltPartApplicable } from "@/lib/calc/donor-built-part-scope";
import { donorBuiltBgApplicable } from "@/lib/calc/donor-built-bg-scope";
import { donorBuiltGbApplicable, gbBuildingCarryoverForm } from "@/lib/calc/donor-built-gb-scope";
import { saleStdPlacement } from "@/lib/calc/transfer-tax-split-acq-mode";
import { parseDecimal } from "@/lib/calc/number-parse";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import type { CarryoverTaxationForm } from "@/lib/stores/calc-wizard-asset-carryover";

const TYPE_OPTIONS = [
  { value: "new" as const, label: "신축" },
  { value: "extension" as const, label: "증축" },
];

interface Props {
  /**
   * `whole` = 자산 전체 이월과세(기본) · `part` = 토지·건물 분리 이월과세의 건물 파트(PR-3 — 노출 술어 `donorBuiltPartApplicable`, 일체 주택 안분 입력 없음).
   * `bg` = 부담부증여 × 이월과세의 «당초 증여자» 신축·증축(PR-4 — `donorBuiltBgApplicable`, K-5 환산·K-7 감정만).
   * `gb` = 일반건물 건물 파트 이월과세(PR-5a — `donorBuiltGbApplicable`, 일체 주택 안분 입력 없음, 입력 원천은 건물 서브폼 `buildingCarryover`).
   * 네 술어는 상호배타라 한 화면에 둘 이상이 동시에 뜨지 않는다.
   */
  mode?: "whole" | "part" | "bg" | "gb";
  /**
   * (`bg`) 지분 분할 취득·함께 부담부증여 묶음 — ⑫(컴패니언)·⑧이 받지 않는 범위라 **토글을 새로 보이지 않는다**.
   * 이미 켜져 있던 값(묶음으로 바꾸기 전 입력)만 끌 수 있게 «끄기 전용»으로 남긴다 — 숨기면 ⑧ 차단을 풀 유일한 입력 경로가 사라진다.
   */
  bgBundled?: boolean;
  asset: AssetForm;
  /** 양도일(YYYY-MM-DD) */
  transferDate: string;
  isNonPrimaryAsset?: boolean;
  /** 자산 수준 칸(양도 당시 기준시가·양도가액 구분)을 쓰는 패치 */
  onChange: (patch: Partial<AssetForm>) => void;
  /** 이월과세 서브폼 패치 */
  onCarryoverChange: (patch: Partial<CarryoverTaxationForm>) => void;
}

export function CarryoverDonorBuiltSection({ mode = "whole", bgBundled = false, asset, transferDate, isNonPrimaryAsset, onChange, onCarryoverChange }: Props) {
  const part = mode === "part";
  const bg = mode === "bg";
  const gb = mode === "gb";
  const shown = bg
    ? donorBuiltBgApplicable(asset)
    : gb
      ? donorBuiltGbApplicable(asset)
      : part
        ? donorBuiltPartApplicable(asset, { isNonPrimary: isNonPrimaryAsset })
        : donorBuiltApplicable(asset, { transferDate, isNonPrimary: isNonPrimaryAsset });
  if (!shown) return null;
  const c = gb ? gbBuildingCarryoverForm(asset)! : asset.carryover!;
  // 검증 오류 이동 앵커 — 일반건물 건물 블록의 편집은 `buildingCarryover` 로 간다(`transfer-tax-validate-donor-built-gb.ts`).
  // 앵커 키는 정적 게이트(`transfer-validation-field-anchor-coverage.test.ts`)가 읽도록 **리터럴 삼항**으로 쓴다(템플릿 조합은 스캐너가 못 본다).
  if (bg && bgBundled) {
    if (c.donorBuilt !== true) return null;
    return (
      <ToggleCard
        tone="amber"
        data-testid="donor-built-toggle"
        data-field="carryover.donorBuilt"
        title="증여자가 신축·증축한 건물입니까?"
        description="지분 분할 취득·함께 부담부증여 묶음에서는 당초 증여자 신축·증축 가산세(소득세법 §114조의2)를 지원하지 않습니다 — 이전에 켜 둔 값이므로 끄세요."
        checked
        onCheckedChange={(v) => onCarryoverChange({ donorBuilt: v })}
      />
    );
  }
  // 건물 파트·일반건물은 기준시가가 이미 토지·건물로 나뉘어 있다. 부담부증여 일체 주택은 §159 스텝의 건물 자리가 주택 전체(토지 포함)라
  // **신축이면** 건물분 안분 입력을 받는다(V-7 · ④ `bgDonorBuiltNeedsHousing`·⑧과 같은 조건 — 증축은 증축 부분 기준이 따로 있다).
  const isExtension = c.donorBuiltType === "extension";
  const housing = !part && !gb && donorBuiltNeedsHousingSplit(asset, { transferDate, isNonPrimary: isNonPrimaryAsset }) && (!bg || c.donorBuiltType === "new");
  // 「건물(토지 제외)」 신축 — 기준시가 = 토지분 + 건물분이라 같은 칸으로 건물분만 기준으로 한다(PR-2 · Q-4 a). 영 §164⑨1호가 엔진에 닿는 자산(④가 보상액을 싣는다)은 칸 없이 고지만(종전 기준 · 리뷰 반영 §15.7).
  const buildingBase = !part && !gb && !bg ? donorBuiltBuildingBase(asset, { transferDate, isNonPrimary: isNonPrimaryAsset }) : undefined;
  const building = buildingBase === "split";

  return (
    <ToggleCard
      tone="amber"
      data-testid="donor-built-toggle"
      data-field={gb ? "buildingCarryover.donorBuilt" : "carryover.donorBuilt"}
      title="증여자가 신축·증축한 건물입니까?"
      description={
        gb
          ? "증여자가 신축·증축한 건물을 그 신축·증축일부터 5년 이내에 양도하면서 증여자 취득가액을 환산취득가액으로 계산하면, 이 건물 파트 환산취득가액의 5%가 가산세로 더해집니다 (소득세법 §114조의2). 건물 파트에 이월과세가 적용되는 경우에만 붙고, 토지 파트는 대상이 아닙니다."
          : bg
          ? "당초 증여자(지금 부담부증여를 하는 양도인에게 이 자산을 증여한 사람)가 신축·증축한 건물을 그 신축·증축일부터 5년 이내에 양도하면서 당초 증여자 취득가액을 환산취득가액·감정가액으로 계산하면, 채무비율 안분 후 건물분의 5%가 가산세로 더해집니다 (소득세법 §114조의2). 이월과세가 적용되는 경우에만 붙습니다. 양도인 본인이 신축한 건물과는 다른 질문입니다."
          : part
          ? "증여자가 신축·증축한 건물을 그 신축·증축일부터 5년 이내에 양도하면서 증여자 취득가액을 환산취득가액으로 계산하면, 건물 파트 환산취득가액의 5%가 가산세로 더해집니다 (소득세법 §114조의2). 건물 파트에 이월과세가 적용되는 경우에만 붙고, 토지 파트는 대상이 아닙니다."
          : "증여자가 신축·증축한 건물을 그 신축·증축일부터 5년 이내에 양도하면서 증여자 취득가액을 환산취득가액으로 계산하면, 건물분 환산취득가액의 5%가 가산세로 더해집니다 (소득세법 §114조의2). 이월과세가 적용되는 경우에만 붙습니다."
      }
      checked={c.donorBuilt}
      onCheckedChange={(v) => onCarryoverChange({ donorBuilt: v })}
    >
      <div className="space-y-3" data-testid="donor-built-fields">
        <div className="flex flex-wrap items-center gap-2">
          <LawArticleModal legalBasis="소득세법 §114조의2" label="§114조의2" />
        </div>

        <div className="space-y-1.5" data-field={gb ? "buildingCarryover.donorBuiltType" : "carryover.donorBuiltType"}>
          <p className="text-sm font-medium">구분</p>
          <RadioCardGroup
            name={`donorBuiltType-${gb ? "gb-" : ""}${asset.assetId ?? "primary"}`}
            tone="amber"
            layout="inline"
            options={TYPE_OPTIONS}
            value={c.donorBuiltType}
            onChange={(v) => onCarryoverChange({ donorBuiltType: v })}
            data-testid="donor-built-type"
          />
        </div>

        <FieldCard
          label={isExtension ? "증여자의 증축 완공일" : "증여자의 신축 취득일"}
          field={gb ? "buildingCarryover.donorBuiltDate" : "carryover.donorBuiltDate"}
          hint={
            isExtension
              ? "증축이 끝난 날 — 5년 기산점입니다. 증여자 취득일과 다를 수 있어 따로 입력합니다."
              : "자기가 건설한 건축물의 취득시기는 사용승인서 교부일입니다(사실상 사용일·임시사용승인일이 빠르면 그날, 소득세법 시행령 §162①4호). 증여자 취득일로 자동 채우지 않습니다."
          }
        >
          <DateInput value={c.donorBuiltDate} onChange={(v) => onCarryoverChange({ donorBuiltDate: v })} />
        </FieldCard>

        {isExtension && (
          <>
            <FieldCard label="증축 바닥면적 합계" field={gb ? "buildingCarryover.donorBuiltExtensionArea" : "carryover.donorBuiltExtensionArea"} unit="㎡" hint="85㎡를 초과하는 증축만 가산세 대상입니다.">
              <DecimalInput value={c.donorBuiltExtensionArea} onChange={(v) => onCarryoverChange({ donorBuiltExtensionArea: v })} data-testid="donor-built-ext-area" />
            </FieldCard>
            {bg && asset.bgAcquisitionMethod === "appraisal" ? (
              <FieldCard
                label="증축한 부분의 감정가액 (당초 증여자 취득 당시)"
                field="bgPresumedExtensionAppraisal"
                unit="원"
                hint="가산세 기준은 증축한 부분에 한정한 감정가액입니다 — 위 당초 증여자 감정가액과 같은 기준(물건 전체)으로 입력하세요. 채무비율 안분은 시스템이 합니다. 건물 전체 감정가액으로 대신할 수 없습니다."
              >
                <CurrencyInput label="" hideUnit value={asset.bgPresumedExtensionAppraisal} onChange={(v) => onChange({ bgPresumedExtensionAppraisal: v })} data-testid="donor-built-ext-appraisal" />
              </FieldCard>
            ) : (
              <FieldCard
                label="증축 부분의 증여자 취득(완공) 당시 기준시가"
                field={gb ? "buildingCarryover.donorBuiltExtensionStdPrice" : "carryover.donorBuiltExtensionStdPrice"}
                unit="원"
                hint="가산세 기준은 증축한 부분에 한정한 환산취득가액입니다 — 증축 부분 기준시가 총액을 입력합니다."
              >
                <CurrencyInput label="" hideUnit value={c.donorBuiltExtensionStdPrice} onChange={(v) => onCarryoverChange({ donorBuiltExtensionStdPrice: v })} data-testid="donor-built-ext-std" />
              </FieldCard>
            )}
          </>
        )}

        {buildingBase === "expropriation_excluded" && (
          <ToneCard tone="amber" title="가산세 기준에서 토지분을 나누지 않습니다">
            <p className="text-xs text-muted-foreground" data-testid="donor-built-building-sec164-9-1-excluded">
              공익수용 특례({TRANSFER.EXPROPRIATION_VALUATION_CLAUSE_1})로 양도 당시 기준시가를 ㎡당 단가로 정하는 경우, 그 금액을 토지분·건물분으로 나누는 규칙을
              확인하지 못해 {TRANSFER.BUILDING_PENALTY} 가산세 기준은 증여자 기준 환산취득가액 전체(토지분 포함)입니다 — 확인 필요.
            </p>
          </ToneCard>
        )}

        {housing && (
          <div className="space-y-3" data-testid="donor-built-housing">
            <ToneCard tone="amber" title="건물분만 가산세 대상입니다">
              {building ? (
                <p className="text-xs text-muted-foreground" data-testid="donor-built-building-note">
                  토지와 함께 양도하는 건물의 기준시가는 토지분(개별공시지가 × 면적)과 건물분(건물 기준시가)의 합계라, 위 환산 입력의 증여자 취득 당시·양도 당시
                  기준시가를 <strong>토지 기준시가와 건물 기준시가의 비율</strong>로 나눈 건물분으로 환산취득가액을 구합니다 (소득세법 §99①1호 가목·나목, 시행령 §166⑥).
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  개별주택가격·공동주택가격은 토지와 건물을 합친 가격이라, 위 환산 입력의 취득 당시·양도 당시 주택공시가격을
                  <strong> 토지 기준시가와 건물 기준시가의 비율</strong>로 나눈 건물분으로 환산취득가액을 구합니다 (소득세법 §99①1호, 시행령 §166⑥).
                </p>
              )}
            </ToneCard>

            <ToneCard tone="amber" title="증여자 취득 당시 토지·건물 기준시가" sectionNum="가">
              <div className="space-y-3">
                <LandPriceLookupField
                  label="취득 당시 토지 공시지가"
                  data-field="carryover.donorBuiltLandPricePerSqm"
                  pricePerSqm={c.donorBuiltLandPricePerSqm}
                  onPricePerSqmChange={(v) => onCarryoverChange({ donorBuiltLandPricePerSqm: v })}
                  area={parseDecimal(c.donorBuiltLandArea) || undefined}
                  onAreaChange={(v) => onCarryoverChange({ donorBuiltLandArea: v })}
                  referenceDate={c.donorAcquisitionDate || undefined}
                  jibun={asset.addressJibun}
                  hint="증여자 취득일 직전 고시 개별공시지가 (원/㎡)"
                  pricePerSqmTestId="donor-built-land-persqm"
                />
                <FieldCard label="토지 면적" field="carryover.donorBuiltLandArea" unit="㎡" hint="취득 당시 토지 기준시가 = ㎡당 공시지가 × 이 면적">
                  <DecimalInput value={c.donorBuiltLandArea} onChange={(v) => onCarryoverChange({ donorBuiltLandArea: v })} data-testid="donor-built-land-area" />
                </FieldCard>
                <FieldCard
                  label="취득 당시 건물 기준시가"
                  field="carryover.donorBuiltBuildingStdAtAcq"
                  unit="원"
                  hint={
                    building
                      ? "국세청장이 산정·고시한 건물 기준시가 (소득세법 §99①1호 나목) — 토지분 + 이 값이 위 증여자 취득 당시 기준시가와 같아야 합니다"
                      : "국세청장이 산정·고시한 건물 기준시가 (소득세법 §99①1호 나목) — 합계에서 토지분을 빼서 대신하지 않습니다"
                  }
                >
                  <CurrencyInput label="" hideUnit value={c.donorBuiltBuildingStdAtAcq} onChange={(v) => onCarryoverChange({ donorBuiltBuildingStdAtAcq: v })} data-testid="donor-built-building-std" />
                </FieldCard>
              </div>
            </ToneCard>

            {bg ? (
              // 부담부증여 — 양도가액이 채무 안분분이라 계약서 구분이 없고 양도 당시 기준시가만 받는다(④ `buildDonorBuiltBgPayload`와 같은 칸)
              <ToneCard tone="emerald" title="양도 당시 토지·건물 기준시가" sectionNum="나">
                <TransferStdPriceCard asset={asset} onChange={onChange} transferDate={transferDate} />
              </ToneCard>
            ) : (
            <ToneCard tone="emerald" title="양도 당시 토지·건물 기준시가와 양도가액 구분" sectionNum="나">
              <LandBuildingSaleSplitSection
                isBurdenedGift={false}
                saleSplitMode={asset.saleSplitMode ?? "apportioned"}
                onSaleSplitModeChange={onChange}
                landTransferPrice={asset.landTransferPrice ?? ""}
                onLandTransferPriceChange={(v) => onChange({ landTransferPrice: v })}
                buildingTransferPrice={asset.buildingTransferPrice ?? ""}
                onBuildingTransferPriceChange={(v) => onChange({ buildingTransferPrice: v })}
                showStdCard={saleStdPlacement().saleAxis}
                asset={asset}
                onAssetChange={onChange}
                transferDate={transferDate}
              />
            </ToneCard>
            )}
          </div>
        )}
      </div>
    </ToggleCard>
  );
}
