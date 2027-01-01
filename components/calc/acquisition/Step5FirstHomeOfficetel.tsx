"use client";

/**
 * 생애최초 오피스텔 감면(지특법 §36의3 · 2027.1.1. 이후 취득) — 물건 유형 「건물」·개인 취득자.
 * 건물 경로는 전용면적·수도권·지분을 다른 단계에서 묻지 않으므로 이 카드가 묻는다.
 */
import { useMemo } from "react";
import { DecimalInput } from "@/components/calc/inputs/DecimalInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { formAcquisitionDateAnyProperty } from "@/lib/calc/acquisition-form-date";
import { resolveFirstHomeRegime } from "@/lib/tax-engine/acquisition-first-home-era";
import { acquisitionTimingToday } from "@/lib/tax-engine/acquisition-timing";
import { ACQUISITION } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION_FIRST_HOME } from "@/lib/tax-engine/legal-codes/acquisition-first-home";
import { warnBannerCls } from "./shared";
import type { FormState } from "./shared";
import { FIRST_HOME_DEEMED_NONOWNER_HELP } from "./firstHomeHelp";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

export function Step5FirstHomeOfficetel({ form, set }: Props) {
  const regime = useMemo(
    () => resolveFirstHomeRegime(formAcquisitionDateAnyProperty(form) ?? acquisitionTimingToday()),
    [form],
  );
  const inForce = regime === "small_300_under40";
  const checked = form.isFirstHome && form.isOfficetelFirstHome;
  // 구간 밖이면 숨긴다 — 다른 취득일에서 켜 둔 값은 끌 수 있게 남긴다(엔진은 감면하지 않고 고지)
  if (!inForce && !checked) return null;
  return (
    <ToggleCard
      tone="violet"
      title="생애최초 오피스텔 취득 감면 신청"
      description={`「주택법」 §2 4호 준주택 중 오피스텔 — 본인·배우자가 주택·오피스텔을 소유한 사실이 없음(간주 사유 있음) · 12억원 이하 · 최대 200만원(300만원 요건 있음) · 본인이 거주할 목적 (${ACQUISITION.FIRST_HOME_REDUCTION}①)`}
      checked={checked}
      onCheckedChange={(v) => {
        set("isFirstHome", v);
        set("isOfficetelFirstHome", v);
      }}
      trailing={
        <TaxHelp
          title="생애최초 오피스텔 감면 (지특법 §36의3)"
          summary="본인·배우자가 주택·오피스텔을 소유한 사실이 없어야 합니다."
          details={FIRST_HOME_DEEMED_NONOWNER_HELP}
          legalBasis={ACQUISITION.FIRST_HOME_REDUCTION}
        />
      }
    >
      {!inForce && (
        <div className={warnBannerCls}>
          오피스텔 감면은 2027.1.1. 이후 취득분부터입니다 ({ACQUISITION_FIRST_HOME.APPLICATION_22178}) — 끄면 이 안내가 사라집니다.
        </div>
      )}
      <FieldCard
        label="오피스텔 전용면적 (㎡)"
        hint={`전용 60㎡ 이하·취득당시가액 3억원(수도권 6억원) 이하이면 한도 300만원 (${ACQUISITION_FIRST_HOME.OFFICETEL})`}
        stacked
      >
        <DecimalInput value={form.areaSqm} onChange={(v) => set("areaSqm", v)} unit="㎡" data-testid="acq-officetel-area-sqm" />
      </FieldCard>
      <ToggleCard
        tone="violet"
        size="sm"
        title="수도권 소재"
        description="300만원 한도의 가액 요건 — 수도권 6억원 · 수도권 외 3억원"
        checked={form.isMetropolitanRegion}
        onCheckedChange={(v) => set("isMetropolitanRegion", v)}
      />
      <ToggleCard
        tone="violet"
        size="sm"
        title="인구감소지역 (감면 한도 300만원)"
        description={`인구감소지역에 있는 오피스텔 — 면적·가액 요건 없음 (${ACQUISITION_FIRST_HOME.DEPOP_HOUSE_2027})`}
        checked={form.isDepopulationAreaFirstHome}
        onCheckedChange={(v) => set("isDepopulationAreaFirstHome", v)}
      />
      <ToggleCard
        tone="violet"
        size="sm"
        title="40세 미만 (감면 한도 300만원)"
        description={`취득일 현재 40세 미만 — 면적·지역 요건 없음 (${ACQUISITION_FIRST_HOME.UNDER40})`}
        checked={form.isUnder40FirstHome}
        onCheckedChange={(v) => set("isUnder40FirstHome", v)}
      />
      <ToggleCard
        tone="violet"
        size="sm"
        title="지분 취득 (공유지분)"
        description="지분만 취득할 때 — 가액 요건은 전체 가액으로, 감면 한도는 지분 비율로 판정"
        checked={parseFloat(form.acquisitionOwnershipShare) < 1}
        onCheckedChange={(v) => set("acquisitionOwnershipShare", v ? "0.5" : "1")}
      >
        <FieldCard label="취득 지분율 (0~1)" stacked>
          <DecimalInput value={form.acquisitionOwnershipShare} onChange={(v) => set("acquisitionOwnershipShare", v)} unit="" />
        </FieldCard>
      </ToggleCard>
      <div className={warnBannerCls}>
        <strong>추징 주의사항</strong><br />
        취득일부터 3년 이내 매각·증여하거나 다른 용도(업무용·임대 포함)로 사용하면 감면세액이 추징됩니다 (§36의3④).
        감면세액의 20%는 감면분 농어촌특별세로 과세됩니다 — 오피스텔은 「주택법」의 주택이 아닙니다(조심 2021지2081).
      </div>
    </ToggleCard>
  );
}
