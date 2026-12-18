"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { seominFieldFlags } from "@/lib/calc/acquisition-seomin-fields";
import { formKnownEngineTaxBase } from "@/lib/calc/acquisition-form-price";
import { ACQUISITION_AGRI } from "@/lib/tax-engine/legal-codes";
import type { SeominHousehold } from "@/lib/tax-engine/types/acquisition-seomin.types";
import { infoBannerCls, warnBannerCls, type FormState } from "./shared";

interface Step5SeominProps {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const hintCls = "text-xs text-muted-foreground mt-1";
const labelCls = "text-xs font-medium mb-1";

/**
 * Step 5 보조: 서민주택 취득세 면제 — 지방세특례제한법 §33② · 같은 법 시행령 §15②③
 * (계획: docs/00-pm/acquisition-agri-seomin-6-33.plan.md §7 · Q-5·Q-6). 칸 노출 술어는 `lib/calc/acquisition-seomin-fields.ts`(④·⑧과 같은 소스),
 * 시점 구간은 엔진 `acquisition-seomin-era.ts`. 카드는 `seominFieldFlags().visible`일 때만 — 부담부증여는 카드 없이 고지만(Q-6).
 * 입력 순서 = 엔진 판정 순서(1가구 1주택 → 매각일 → 상시거주 목적 → 면적·가액 대조).
 */
export function Step5Seomin({ form, set }: Step5SeominProps) {
  const f = useMemo(() => seominFieldFlags(form), [form]);
  const knownBase = formKnownEngineTaxBase(form);
  const area = parseFloat(form.areaSqm);
  if (f.burdenedGiftNotice) {
    return (
      <div data-testid="seomin-burdened-gift-notice" className={infoBannerCls}>
        부담부증여는 서민주택 면제(지방세특례제한법 §33②) 카드를 열지 않습니다 — 채무 인수분(유상취득)에 대한 감면 여부는 해석례를 찾지 못했습니다(확인 필요).
      </div>
    );
  }
  if (!f.visible) return null;

  return (
    <ToggleCard
      tone="violet"
      data-testid="seomin-house-card"
      title="서민주택 취득세 면제 신청"
      description="지방세특례제한법 §33② — 상시거주 목적 · 40㎡ 이하 · 취득가액 1억원 미만 · 1가구 1주택 · 면제(최소납부 85% 적용 제외) · 2027.12.31.까지 취득분"
      checked={form.isSeominHouseReduction}
      onCheckedChange={(v) => set("isSeominHouseReduction", v)}
      trailing={
        <TaxHelp
          title="서민주택 취득세 면제 (지특법 §33②)"
          summary="연면적 또는 전용면적 40㎡ 이하 · 취득가액 1억원 미만 주택을 1가구 1주택으로 취득하면 취득세를 면제합니다."
          details={`## 요건 (§33② · 시행령 §15②③)
- 「주택법」 제2조제1호의 주택으로서 연면적 또는 전용면적 **40㎡ 이하** · 취득가액 **1억원 미만** (오피스텔은 주택이 아닙니다)
- 취득일 현재 **1가구 1주택**(취득일부터 60일 이내에 종전 주택을 증여 외의 사유로 매각하여 1가구 1주택이 되는 경우 포함 · 부속토지만 소유해도 주택을 소유한 것으로 봅니다)
- 2019.1.1. 이후 취득: **상시 거주할 목적**(취득일 이후 전입신고를 하고 계속 거주 · 취득일 전 전입신고를 하고 취득일부터 계속 거주)

## 제외 원인
- 상속 · 원시취득(신축·증축 등) · 간주취득 · 부담부증여(이 계산기는 카드를 열지 않습니다)
- 증여는 2019.1.1. 이후 취득부터 제외 — 그 전 증여 취득은 감면 대상입니다

## 최소납부 · 부가세
- §177의2 최소납부 100분의 85는 적용하지 않습니다(같은 조 ①2호) — 전액 면제
- 감면분 농어촌특별세·지방교육세도 면제 범위에 따라 0

## 추징 (§33③ · 2019.1.1. 이후 감면분)
정당한 사유 없이 취득일부터 3개월이 지날 때까지 상시 거주를 시작하지 않거나, 거주 2년 미만 상태에서 매각·증여·다른 용도(임대 포함)로 사용하는 경우 — 계산 입력은 없고 결과 화면에 고지합니다.`}
          legalBasis={[ACQUISITION_AGRI.SECTION_33_2, ACQUISITION_AGRI.DECREE_15_2, ACQUISITION_AGRI.DECREE_15_3]}
        />
      }
    >
      <div className="space-y-3">
        {f.outOfRange && f.regime.outOfRange && (
          <div className={warnBannerCls}>
            {f.regime.outOfRange === "before_2011"
              ? "취득일이 2011.1.1. 전입니다 — 이 계산기는 2011.1.1. 이후 취득분만 판정하므로 감면하지 않습니다(확인 필요)."
              : "취득일이 감면 기한(2027.12.31.) 뒤입니다 — 감면하지 않습니다."}
          </div>
        )}
        {f.household && (
          <>
            <div>
              <p className={labelCls}>1가구 1주택 (시행령 §15③)</p>
              <RadioCardGroup<SeominHousehold | "">
                name="seominHousehold"
                tone="violet"
                layout="stack"
                columns={3}
                value={form.seominHousehold}
                onChange={(v) => set("seominHousehold", v)}
                options={[
                  { value: "one_house", label: "취득일 현재 1주택", description: "세대 전체가 이 주택 1채(부속토지만 소유해도 주택으로 봅니다)", testId: "seomin-household-one_house" },
                  { value: "sell_prior_within_60d", label: "60일 이내 종전 주택 매각", description: "취득일부터 60일 이내 증여 외의 사유로 매각", testId: "seomin-household-sell_prior_within_60d" },
                  { value: "other", label: "그 밖", description: "1가구 1주택이 아님", testId: "seomin-household-other" },
                ]}
              />
            </div>
            {f.priorSaleDate && (
              <div>
                <p className={labelCls}>종전 주택 매각일</p>
                <DateInput value={form.seominPriorSaleDate} onChange={(v) => set("seominPriorSaleDate", v)} data-testid="seomin-prior-sale-date" />
                <p className={hintCls}>취득일부터 60일 이내여야 합니다 — 아직 매각 전이면 예정일을 넣을 수 있고 결과에 확인 필요로 고지됩니다</p>
              </div>
            )}
            {form.seominHousehold === "one_house" && parseInt(form.houseCountAfter, 10) >= 2 && (
              <div data-testid="seomin-house-count-warning" className={warnBannerCls}>
                3단계 「취득 후 주택 수」가 {parseInt(form.houseCountAfter, 10)}채로 입력되어 있습니다 — 「취득일 현재 1주택」 선택과 어긋납니다. 시행령 §15③의 세대 범위(미혼 30세 미만 직계비속·부양 직계존속 별도 가구·부속토지만 소유도 주택)로 다시 확인하세요.
              </div>
            )}
          </>
        )}
        {f.resideIntent && (
          <ToggleCard
            tone="violet"
            size="sm"
            title="상시 거주할 목적으로 취득"
            description="지방세특례제한법 §33② — 2019.1.1. 이후 취득. 선택하지 않으면 감면하지 않습니다"
            checked={form.seominResideIntent}
            onCheckedChange={(v) => set("seominResideIntent", v)}
          />
        )}
        {f.on && (
          <p data-testid="seomin-area-price-line" className={hintCls}>
            1단계 면적 {Number.isFinite(area) && area > 0 ? `${area}㎡` : "미입력"} · 취득가액 {knownBase !== undefined ? `${knownBase.toLocaleString("ko-KR")}원` : "계산할 때 정해지는 과세표준"} — 40㎡ 이하 · 1억원 미만을 대조합니다 (지방세특례제한법 시행령 §15②)
          </p>
        )}
        <div className={warnBannerCls}>
          <strong>추징 주의사항</strong><br />
          {f.regime.resideIntentRequired
            ? "정당한 사유 없이 취득일부터 3개월이 지날 때까지 상시 거주를 시작하지 않거나, 거주 2년 미만 상태에서 매각·증여·다른 용도(임대 포함)로 사용하면 면제된 취득세가 추징됩니다 (§33③)."
            : "2019.1.1. 전 취득 — 추징 규정(§33③)은 2019.1.1. 이후 감면분부터 적용됩니다."}
        </div>
      </div>
    </ToggleCard>
  );
}
