"use client";

import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { useMemo } from "react";
import { formAcquisitionDate } from "@/lib/calc/acquisition-form-date";
import { resolveBirthChildcareRegime } from "@/lib/tax-engine/acquisition-fixed-deduction-reductions";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { labelCls, warnBannerCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

/**
 * Step 5 보조: 정액 공제형 감면 2종 — 출산·양육(지특법 §36의5) · 전세사기피해자(§36의4)
 * (계획: docs/00-pm/acquisition-birth-jeonse-reduction.plan.md · 연혁·금액 판정은 엔진 단일 소스
 *  `lib/tax-engine/acquisition-fixed-deduction-reductions.ts`) · 주택·개인 취득일 때만 렌더한다.
 */
export function Step5BirthJeonse({ form, set }: Props) {
  // 추징 사유가 2025.12.31. 개정 전후로 다르다 — 엔진 단일 소스에 화면 취득일을 넣는다(비면 엔진처럼 오늘).
  const regime = useMemo(
    () => resolveBirthChildcareRegime(formAcquisitionDate(form) ?? acquisitionTimingToday()),
    [form],
  );
  return (
    <>
      <ToggleCard
        tone="violet"
        title="출산·양육 주택 취득 감면 신청"
        description="지방세특례제한법 §36의5 — 산출세액 500만원 이하 면제 · 초과 시 500만원 공제 (12억원 이하 주택)"
        checked={form.isBirthChildcare}
        onCheckedChange={(v) => set("isBirthChildcare", v)}
        trailing={
          <TaxHelp
            title="출산·양육 주택 취득 감면 (지특법 §36의5)"
            summary="자녀 출산일 전 1년~후 5년 사이 취득한 12억원 이하 주택. 취득일에 따라 요건이 다릅니다."
            details={`## 요건 (지특법 §36의5①)
- 자녀를 출산한 부모(미혼모·미혼부 포함)가 출산일부터 **5년 이내**(출산일 전 **1년 이내** 취득 포함) 취득
- 취득 당시의 가액 **12억 원 이하** 주택 — 2025.12.31. 이전 취득은 유상거래 주택으로 계산(증여·상속·신축 제외 · 확인 필요) · 2026.1.1. 이후 취득은 현행 ①에 유상거래 문구가 없어 증여·상속·신축에도 적용(확인 필요)
- 가족관계등록부로 자녀의 출생 확인 · **1가구 1주택**(시행령 §17의4①, 취득일부터 3개월 내 1가구 1주택이 되는 경우 포함)

## 취득일별 차이
- **2024.1.1.~2025.12.31. 취득**: 2025.12.31.까지 출산한 자녀 · 해당 자녀와 **상시 거주**할 목적
- **2026.1.1. 이후 취득**: 2028.12.31.까지 출산한 자녀 · **자녀 1명당 먼저 감면을 신청하는 1개 주택** (법률 제21309호 부칙 제6조)

## 감면액
지방세법 §11① 세율(중과세율 제외)로 산출한 취득세액이 **500만 원 이하면 면제**, 초과하면 **500만 원 공제**

## 추징 (§36의5②)
- **2026.1.1. 이후 취득**: 취득일(임차인이 계속 거주하는 임대인 지위 승계는 임대차 만료일)부터 **3년 이내** 매각·증여(배우자 지분 제외)·다른 용도(임대 포함) 사용
- **그 전 취득**: 3개월 내 상시 거주 미개시 · 상시 거주 3년 미만 매각·증여·다른 용도 사용`}
            legalBasis={[ACQUISITION.BIRTH_CHILDCARE_REDUCTION, ACQUISITION.BIRTH_CHILDCARE_ONE_HOUSE]}
          />
        }
      >
        <div>
          <label className={labelCls}>자녀 출산일</label>
          <DateInput
            value={form.childBirthDate}
            onChange={(v) => set("childBirthDate", v)}
          />
          <p className="text-xs text-muted-foreground mt-1">
            2024.1.1. 이후 출산한 자녀부터 · 취득일이 출산일 전 1년~후 5년 사이여야 합니다
          </p>
        </div>
        <ToggleCard
          tone="violet"
          size="sm"
          title="1가구 1주택 (영 §17의4①)"
          description="같은 세대별 주민등록표의 가족(동거인 제외 · 배우자·미혼 30세 미만 직계비속 포함)이 국내에 주택 1개를 소유 — 부속토지만 있어도 주택으로 봅니다. 취득일부터 3개월 내 1가구 1주택이 되는 경우도 포함합니다. 선택하지 않으면 감면하지 않습니다."
          checked={form.birthOneHomeHousehold}
          onCheckedChange={(v) => set("birthOneHomeHousehold", v)}
        />
        <div className={warnBannerCls}>
          <strong>추징 주의사항</strong><br />
          {regime === "old_2024"
            ? "2025.12.31. 이전 취득: 취득일(출산일 전 취득은 출산일)부터 3개월 내 자녀와 상시 거주를 시작하지 않거나, 상시 거주 3년 미만 상태에서 매각·증여하거나 다른 용도(임대 포함)로 사용하면 감면세액이 추징됩니다 (종전 §36의5②)."
            : "취득일(2026.1.1. 이후 취득)부터 3년 이내 매각·증여하거나 다른 용도(임대 포함)로 사용하면 감면세액이 추징됩니다 (§36의5②)."}
          {" "}이 계산기는 추징을 계산하지 않습니다.
        </div>
      </ToggleCard>

      <ToggleCard
        tone="violet"
        title="전세사기피해자 주택 취득 감면 신청"
        description="지방세특례제한법 §36의4 — 산출세액 200만원 이하 면제 · 초과 시 200만원 공제 (2029.12.31.까지 취득)"
        checked={form.isJeonseFraudVictim}
        onCheckedChange={(v) => set("isJeonseFraudVictim", v)}
        trailing={
          <TaxHelp
            title="전세사기피해자 지원 취득세 감면 (지특법 §36의4)"
            summary="전세사기피해자가 전세사기피해주택을 2029.12.31.까지 취득하면 최대 200만 원 감면."
            details={`## 요건 (지특법 §36의4①)
- 「전세사기피해자 지원 및 주거안정에 관한 특별법」에 따른 **전세사기피해자**가 같은 법에 따른 **전세사기피해주택**을 취득
- **2029.12.31.까지** 취득 (그 뒤 취득은 감면 기한 연장 여부를 확인하세요)
- **2027.1.1. 이후 취득분**: 전세사기피해자 결정이 같은 법 제15조의2제1항제1호·제3호에 해당해 취소되면 감면세액을 추징합니다 (§36의4②)
- 주택 수·취득가액·취득 원인의 제한은 조문에 없습니다

## 감면액
지방세법에 따라 산출한 취득세액이 **200만 원 이하면 면제**, 초과하면 **200만 원 공제**

## 이 계산기가 다루지 않는 것
- 피해자 결정·피해주택 해당 여부(입력값을 그대로 믿고 계산)
- 같은 조 ② 재산세 3년 경감 · ③ 등록면허세 면제 · ④ 공공주택사업자 50% 경감`}
            legalBasis={ACQUISITION.JEONSE_FRAUD_REDUCTION}
          />
        }
      />
    </>
  );
}
