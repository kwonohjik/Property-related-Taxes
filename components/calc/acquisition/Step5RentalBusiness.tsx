"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { rentalFieldFlags } from "@/lib/calc/acquisition-rental-fields";
import { ACQUISITION_RENTAL } from "@/lib/tax-engine/legal-codes";
import { rentalTenantExceptionText } from "@/lib/tax-engine/acquisition-2027-notices";
import type { RentalRegistrationType } from "@/lib/tax-engine/types/acquisition-rental.types";
import type { RentalUnitKind } from "@/lib/tax-engine/types/acquisition-rental.types";
import { labelCls, rentalUnitKindChoices, type FormState } from "./shared";
import { stepLabel } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const hintCls = "text-xs text-muted-foreground mt-1";

const UNIT_LABEL: Record<RentalUnitKind, string> = {
  apartment: "아파트",
  other_multi_unit: "아파트 외 공동주택 (연립·다세대 등)",
  officetel: "오피스텔",
  dormitory: "임대형기숙사",
};

const TYPE_OPTIONS: { value: RentalRegistrationType; label: string; description: string }[] = [
  { value: "public_support", label: "공공지원민간임대주택", description: "공공지원민간임대주택 임대사업자" },
  { value: "long_general", label: "장기일반민간임대주택", description: "10년 이상(2021.1.1. 전 등록 신청분은 8년) 임대" },
  { value: "short_term", label: "단기민간임대주택", description: "2022.1.1. 이후 취득은 감면 제외" },
  { value: "short_converted", label: "단기에서 장기로 변경 신고", description: "2020.7.11. 이후 변경 신고 — 2022.1.1. 이후 취득은 감면 제외" },
];

/**
 * Step 5 보조: 민간임대사업자 취득세 감면 — 지방세특례제한법 §31①②(~2024.12.31.)·§31의3①②(2025.1.1.~) + §177의2 최소납부
 * (계획: docs/00-pm/acquisition-private-rental-31-3.plan.md §7). 시점 게이트는 엔진 `acquisition-private-rental-era.ts`,
 * 칸 노출 술어는 `lib/calc/acquisition-rental-fields.ts`(⑧과 같은 소스). 카드는 `isRentalReductionVisible`일 때만 렌더한다(Step5 호출부).
 * Step2의 「주택 수 산정 특례(임대사업자 등록)」와는 별개 입력이다.
 */
export function Step5RentalBusiness({ form, set }: Props) {
  const f = useMemo(() => rentalFieldFlags(form), [form]);
  const { regime, path, kind } = f;
  const isHousing = form.propertyType === "housing";
  const isLand = path === "land";
  const sec = regime.provision === "sec31_3" ? "§31의3" : "§31";
  const typeShort = regime.exclusionApplies;
  const choices = rentalUnitKindChoices(form);
  const unitDisabled = (k: RentalUnitKind) =>
    (k === "officetel" && !regime.officetelAllowed) || (k === "dormitory" && !regime.dormitoryAllowed);
  const unitReason = (k: RentalUnitKind) =>
    k === "officetel" && !regime.officetelAllowed
      ? "오피스텔은 2012.4.27. 이후 취득부터 감면 대상입니다 — 이 취득일은 해당하지 않습니다."
      : k === "dormitory" && !regime.dormitoryAllowed
        ? "임대형기숙사는 2025.1.1. 이후 취득부터 감면 대상입니다 — 이 취득일은 해당하지 않습니다."
        : undefined;

  return (
    <ToggleCard
      tone="violet"
      title="민간임대사업자 취득세 감면 신청"
      description={`지방세특례제한법 ${sec} — 임대 목적 공동주택·오피스텔${regime.dormitoryAllowed ? "·임대형기숙사" : ""} 건축 또는 건축주로부터 최초 분양 · 2027.12.31.까지 취득`}
      checked={form.isPrivateRentalReduction}
      onCheckedChange={(v) => set("isPrivateRentalReduction", v)}
      trailing={
        <TaxHelp
          title="민간임대사업자 취득세 감면 (지특법 §31·§31의3·§177의2)"
          summary="임대사업자가 임대할 목적으로 건축하거나 건축주로부터 최초 분양(유상거래)받은 공동주택·오피스텔의 취득세 감면."
          details={`## 요건
- 2024.12.31.까지 취득: 지특법 §31①② · 2025.1.1. 이후 취득: §31의3①② (일몰 2027.12.31.)
- **건축**(신축): 임대용 공동주택·임대형기숙사 — 한도 없음
- **분양**(매매): 건축주로부터 최초 분양·유상거래 — 2020.8.12. 이후 취득은 취득 당시의 가액 **3억원(수도권 6억원)** 이하만 (임대형기숙사 제외)
- **토지**(2022.1.1. 이후 취득): 건축할 토지 — 사업계획승인·건축허가일부터 60일 이내이고 토지 취득일부터 1년 6개월 이내 등록

## 감면율
- 전용면적 **60㎡ 이하**(임대형기숙사 포함): 면제 — 2018.1.1. 이후 취득은 §177의2로 **100분의 85**(산출세액 200만원 이하는 면제 유지)
- 60㎡ 초과 **85㎡ 이하**: 장기임대주택 20호 이상 취득·보유 시 **50%**(2015.12.31.까지 취득은 25%)

## 등록 기한·제외
- 취득일부터 60일(2011년 취득 30일) 이내 등록
- 2022.1.1. 이후 취득: 단기민간임대(단기에서 2020.7.11. 이후 변경 신고 포함)·2020.7.11. 이후 등록 신청한 장기일반 아파트 매입임대 제외

## 추징 (§31③·§31의3③)
임대의무기간 중 임대 외 용도 사용·매각·증여 · 임대사업자 등록 말소 · (토지) 취득일부터 2년 내 미착공 — 이 계산기는 추징을 계산하지 않습니다.`}
          legalBasis={[ACQUISITION_RENTAL.SECTION_31, ACQUISITION_RENTAL.SECTION_31_3, ACQUISITION_RENTAL.MIN_TAX]}
        />
      }
    >
      <div className="space-y-3">
        <p className={hintCls}>
          주택 수 산정 특례(2단계 「유상승계 + 임대사업자 등록」)와는 별개 입력입니다 — 이 카드는 취득세 감면 판정에만 쓰입니다.
        </p>

        <div>
          <p className={labelCls}>임대사업자 등록 유형</p>
          <RadioCardGroup
            name="rentalRegistrationType"
            tone="violet"
            layout="stack"
            columns={2}
            value={form.rentalRegistrationType}
            onChange={(v) => set("rentalRegistrationType", v)}
            options={TYPE_OPTIONS.map((o) => ({
              value: o.value,
              label: o.label,
              description: o.description,
              disabled: typeShort && (o.value === "short_term" || o.value === "short_converted"),
              hint: typeShort && (o.value === "short_term" || o.value === "short_converted")
                ? "2022.1.1. 이후 취득은 이 유형이 감면 대상에서 제외됩니다."
                : undefined,
            }))}
          />
        </div>

        <div>
          <label className={labelCls}>임대사업자 등록일</label>
          <DateInput value={form.rentalRegistrationDate} onChange={(v) => set("rentalRegistrationDate", v)} />
          <p className={hintCls}>
            {isLand
              ? "사업계획승인·건축허가일부터 60일 이내이고 토지 취득일부터 1년 6개월 이내 — 기한은 날짜로 판정합니다"
              : `취득일부터 ${regime.registrationDays}일 이내 등록 — 취득 전에 등록했다면 그 날짜. 기한은 날짜로 판정합니다`}
          </p>
        </div>

        {f.applyDate && (
          <div>
            <label className={labelCls}>임대사업자등록 신청일</label>
            <DateInput value={form.rentalRegistrationApplyDate} onChange={(v) => set("rentalRegistrationApplyDate", v)} />
            <p className={hintCls}>2020.7.11. 이후 신청한 장기일반민간임대주택 아파트(민간매입임대)는 감면 제외</p>
          </div>
        )}

        {f.permitDate && (
          <div>
            <label className={labelCls}>사업계획승인(주택법 §15) 또는 건축허가(건축법 §11)를 받은 날</label>
            <DateInput value={form.rentalPermitDate} onChange={(v) => set("rentalPermitDate", v)} />
          </div>
        )}
        {isLand && !regime.landAllowed && (
          <ToneCard tone="amber" bodyClassName="text-sm">
            토지(건축할 토지)는 2022.1.1. 이후 취득분만 판정합니다 — 이 취득일은 해당하지 않아 감면하지 않습니다(확인 필요).
          </ToneCard>
        )}

        <div>
          <p className={labelCls}>대상 구분</p>
          <RadioCardGroup
            name="rentalUnitKind"
            tone="violet"
            layout="stack"
            columns={2}
            value={kind}
            onChange={(v) => set("rentalUnitKind", v)}
            options={choices.map((k) => ({
              value: k,
              label: isLand ? `건축할 ${UNIT_LABEL[k]}` : UNIT_LABEL[k],
              disabled: unitDisabled(k),
              hint: unitReason(k),
              testId: `rental-unit-${k}`,
            }))}
          />
          {isHousing && <p className={hintCls}>단독주택·다가구주택은 감면 대상(공동주택)이 아닙니다.</p>}
        </div>

        {kind !== "dormitory" && (
          <div>
            <label className={labelCls}>{isLand ? "건축할 공동주택 전용면적 (㎡)" : "전용면적 (㎡)"}</label>
            {isHousing ? (
              <p className="mt-1 text-sm">
                <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 font-mono tabular-nums dark:border-sky-800/40 dark:bg-sky-950/20">
                  {form.areaSqm.trim() ? `${form.areaSqm}㎡` : "미입력"}
                </span>
                <span className="ml-2 text-xs text-muted-foreground">1단계(물건 상세)에서 변경</span>
              </p>
            ) : (
              <DecimalInput value={form.areaSqm} onChange={(v) => set("areaSqm", v)} unit="㎡" />
            )}
            <p className={hintCls}>
              {isLand ? "토지는 건축할 임대형기숙사·공동주택의 전용면적으로 감면율을 판정합니다 — 2025.1.1. 이후 취득은 §31의3① 문언, 그 전 취득은 확인 필요" : "60㎡ 이하 면제 · 60㎡ 초과 85㎡ 이하 장기임대 경감 · 85㎡ 초과 제외"}
            </p>
          </div>
        )}

        {path === "presale" && (
          <ToggleCard
            tone="violet"
            size="sm"
            title={regime.provision === "sec31_3"
              ? "건축주로부터 실제 입주한 사실이 없는 물건을 최초로 유상거래(부담부증여 제외)로 취득"
              : "건축주로부터 최초로 분양받음"}
            description={`선택하지 않으면 감면하지 않습니다${regime.provision === "sec31_3" && rentalTenantExceptionText(f.acquisitionDate) ? ` ${rentalTenantExceptionText(f.acquisitionDate)}` : ""}`}
            checked={form.rentalFirstFromBuilder}
            onCheckedChange={(v) => set("rentalFirstFromBuilder", v)}
          />
        )}

        {f.longTerm20 && (
          <ToggleCard
            tone="violet"
            size="sm"
            title="장기임대주택 20호 이상 취득·보유"
            description="전용면적 60㎡ 초과 85㎡ 이하 — 한 번에 20호 이상 취득하거나, 20호 이상 보유 중 추가 취득한 경우. 추가 취득으로 20호 이상이 되었으면 이 주택이 20호째 이후일 때만 선택합니다. 선택하지 않으면 감면하지 않습니다"
            checked={form.rentalLongTerm20Units}
            onCheckedChange={(v) => set("rentalLongTerm20Units", v)}
          />
        )}

        {f.tradeReportArea && (
          <div>
            <p className={labelCls}>주택거래신고지역 소재 여부</p>
            <RadioCardGroup
              name="rentalInHousingTradeReportArea"
              tone="violet"
              layout="inline"
              value={form.rentalInHousingTradeReportArea}
              onChange={(v) => set("rentalInHousingTradeReportArea", v)}
              options={[
                { value: "no", label: "아니오" },
                { value: "yes", label: "예 (감면 제외)" },
              ]}
            />
            <p className={hintCls}>2015.7.24. 전 취득은 주택거래신고지역 안의 공동주택·오피스텔 분양을 감면하지 않습니다</p>
          </div>
        )}

        {path === "presale" && regime.priceCapApplies && kind !== "dormitory" && (
          <p className={hintCls}>
            수도권 소재: <strong>{form.isMetropolitanRegion ? "예 (6억원 한도)" : "아니오 (3억원 한도)"}</strong> — 3단계({stepLabel(form, 3)})에서 변경 ·
            취득 당시의 가액이 한도를 넘으면 감면하지 않습니다 (2020.8.12. 이후 취득)
          </p>
        )}

        {f.minTaxPrior && (
          <CurrencyInput
            label="1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계 (이번 취득 제외, 없으면 0)"
            value={form.minTaxSameOwnerPriorTax}
            onChange={(v) => set("minTaxSameOwnerPriorTax", v)}
            hint="지특법 §177의2① — 면제 감면은 100분의 85로 제한하되, 이번 산출세액(합산 포함)이 200만원 이하이면 면제를 유지합니다"
          />
        )}

        <ToneCard tone="amber" title="추징 주의사항">
          <p className="text-sm text-amber-800 dark:text-amber-300">
            {isLand
              ? "토지 취득일부터 2년 내 착공하지 않거나, 임대의무기간 중 임대 외 용도로 사용·매각·증여하거나 임대사업자 등록이 말소되면 감면세액이 추징됩니다."
              : "임대의무기간 중 임대 외 용도로 사용·매각·증여하거나 임대사업자 등록이 말소되면 감면세액이 추징됩니다."}
            {" "}이 계산기는 추징을 계산하지 않습니다.
          </p>
        </ToneCard>
      </div>
    </ToggleCard>
  );
}
