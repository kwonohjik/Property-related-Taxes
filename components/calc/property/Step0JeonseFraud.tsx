"use client";

import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { PROPERTY, jeonseFraudPropertyArticle } from "@/lib/tax-engine/legal-codes";
import { resolvePropertyTaxBaseDate } from "@/lib/tax-engine/property-separate-requirements";
import type { FormState } from "./shared";

interface Props {
  form: FormState;
  onChange: (d: Partial<FormState>) => void;
}

/**
 * Step 0 보조: 전세사기피해주택 재산세 경감 (지방세특례제한법 §36의4③) — 주택일 때만 렌더한다
 * (노출 조건 `isJeonseFraudInputVisible`은 ④·⑧과 같은 술어 — `request-body.ts`).
 * 계획: docs/00-pm/property-jeonse-fraud-36-4-2.plan.md · 경감률·기간·불성립 사유 판정은 엔진 단일 소스
 * `lib/tax-engine/property-jeonse-fraud-reduction.ts`(이 화면은 값만 받는다).
 */
export function Step0JeonseFraud({ form, onChange }: Props) {
  // 화면은 `targetDate`를 보내지 않으므로 올해 과세기준일의 항 번호(2027년부터 ③)
  const article = jeonseFraudPropertyArticle(resolvePropertyTaxBaseDate().getUTCFullYear());
  const short = article.replace("지방세특례제한법", "지특법");
  const clause = article.replace("지방세특례제한법 ", "");
  return (
    <ToggleCard
      tone="violet"
      title="전세사기피해주택 재산세 경감 신청"
      description={`${article} — 전세사기피해자가 보유한 전세사기피해주택 · 최초 납세의무 성립일부터 3년간 전용 60㎡ 이하 50% · 초과 25% 경감`}
      checked={form.isJeonseFraudVictimHouse}
      onCheckedChange={(v) => onChange({ isJeonseFraudVictimHouse: v })}
      trailing={
        <TaxHelp
          title={`전세사기피해주택 재산세 경감 (${short})`}
          summary="전세사기피해자가 전세사기피해주택을 보유하면 재산세 납세의무가 최초로 성립한 날부터 3년간 재산세를 경감합니다."
          details={`## 경감률 (${clause})
- 전용면적 **60㎡ 이하**: 재산세의 **50%**
- 전용면적 **60㎡ 초과**: 재산세의 **25%**

## 경감기간
재산세 납세의무가 **최초로 성립하는 날**(과세기준일 6월 1일)부터 **3년간** — 최초 성립 연도부터 3개 과세연도입니다. 2023.6.1. 시행 전에 취득한 경우에도 적용합니다(법률 제19422호 부칙 제2조①).

## 계산 순서
세부담상한 뒤 재산세 본세를 경감하고, **지방교육세는 경감 후 본세의 20%**(지방세법 §151①6호)로 다시 계산합니다.

## 1세대 1주택 특례세율과 중복 불가 (지방세법 §111의2④)
특례세율 대상 주택이면 두 가지를 모두 계산해 **본세와 도시지역분을 합한 재산세가 적은 쪽 하나만** 적용합니다.

## 확인 필요
- 도시지역분도 같은 경감률로 경감했습니다 — 이를 다룬 해석례를 확인하지 못했습니다.
- 다가구주택은 전세사기피해자 결정문에 적힌 **특정 호만** 대상이고, 호별 안분은 계산하지 않습니다(과세권자 사실조사).`}
          legalBasis={[article, PROPERTY.LOCAL_EDUCATION_TAX]}
        />
      }
    >
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="pt-jeonse-fraud-area">전용면적</label>
        <DecimalInput
          id="pt-jeonse-fraud-area"
          data-testid="pt-jeonse-fraud-area"
          unit="㎡"
          value={form.jeonseFraudExclusiveArea}
          onChange={(v) => onChange({ jeonseFraudExclusiveArea: v })}
        />
        <p className="text-xs text-muted-foreground">
          60㎡ 이하 50% · 초과 25% — 면적에 따라 경감률이 달라 추정하지 않습니다(미입력 시 계산 차단).
        </p>
      </div>
      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="pt-jeonse-fraud-year">
          재산세 납세의무 최초 성립 연도
        </label>
        <DecimalInput
          id="pt-jeonse-fraud-year"
          data-testid="pt-jeonse-fraud-year"
          unit="년"
          value={form.jeonseFraudFirstLiabilityYear}
          onChange={(v) => onChange({ jeonseFraudFirstLiabilityYear: v.replace(/\D/g, "").slice(0, 4) })}
        />
        <p className="text-xs text-muted-foreground">
          과세기준일(6월 1일) 현재 보유해 재산세 납세의무가 처음 성립한 해의 4자리 연도입니다. 이 해부터 3개 과세연도가 경감기간입니다.
        </p>
      </div>
    </ToggleCard>
  );
}
