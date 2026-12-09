"use client";

import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { LandSplitInputs } from "./LandSplitInputs";
import { isRecomputeTarget, landSplitRequired } from "./request-body";
import { buildSeparateTaxationItem } from "./request-body";
import { isNonHousingUrbanCapTarget } from "@/lib/tax-engine/property-tax-urban-cap";
import { isCapMethodUnstatedObject } from "@/lib/tax-engine/property-tax-housing-cap";
import { PROPERTY } from "@/lib/tax-engine/legal-codes";
import type { FormState } from "./shared";

// 선박·항공기 입력 안내 — 직전 연도 세액 상당액 계산방법이 시행령 §118에 없다(1호 토지·2호 주택 및 건축물만)
const capMethodUnstatedHint =
  `선박·항공기는 직전 연도 세액 상당액 계산방법이 ${PROPERTY.TAX_CAP_URBAN_METHOD}에 없습니다(토지·주택 및 건축물만 정함). ` +
  "직접 입력은 직전 연도에 실제 과세된 세액, 재산정은 직전 과세표준 × 직전 연도 세율(건축물 계산방법을 따름)로 상한을 적용합니다 — 관할 시·군·구 확인 필요.";

interface Props {
  form: FormState;
  onChange: (d: Partial<FormState>) => void;
}

export function Step3({ form, onChange }: Props) {
  // 주택: 부칙 제15조 경과조치(2024~2028 종전 §122 세부담상한) — 직전본세 입력 시 적용
  if (form.objectType === "housing") {
    return (
      <div className="space-y-4">
        <h2 className="text-lg font-semibold">전년도 세액 (선택)</h2>
        <ToggleCard
          tone="sky"
          title="부칙 제15조 세부담상한 경과조치"
          description="2024.1.1 이전 과세된 주택은 2028년까지 종전 세부담상한(전년 대비 105~130%)이 적용됩니다. 2024년 이후 최초 과세 신축주택은 해당 없습니다."
          checked={form.housingTaxCapEnabled}
          onCheckedChange={(v) => onChange({ housingTaxCapEnabled: v })}
        >
          <div className="space-y-1">
            <label className="text-sm font-medium">직전연도 재산세 본세 (원)</label>
            <CurrencyInput
              label="직전연도 재산세 본세"
              value={form.housingPreviousYearTax}
              onChange={(v) => onChange({ housingPreviousYearTax: v })}
            />
            <p className="text-xs text-muted-foreground">
              전년도 7·9월 고지서의 &ldquo;재산세&rdquo; 금액을 합산해 입력하세요.
              공시가격 구간에 따라 105/110/130% 상한이 자동 적용됩니다. 토글을 켜면 직전 본세(도시지역이면 직전 도시지역분도)를 입력해야 하며, 토글을 끄면 상한 없이 산출세액을 적용합니다.
            </p>
            <LawArticleModal legalBasis="지방세법 §122" label="부칙 §15·§122" />
          </div>

          {/* v2 도시지역분 세부담상한(§118 본문 "각각 산출") — 도시지역 주택만 노출 */}
          {form.isUrbanArea && (
            <div className="space-y-1 border-t border-sky-200/60 pt-3">
              <label className="text-sm font-medium">직전연도 도시지역분 (원)</label>
              <CurrencyInput
                label="직전연도 도시지역분"
                value={form.housingPreviousUrbanTax}
                onChange={(v) => onChange({ housingPreviousUrbanTax: v })}
              />
              <p className="text-xs text-muted-foreground">
                도시지역 주택은 도시지역분(과세표준 × 0.14%)도 본세와 별개로 같은 상한율(105/110/130%)이
                적용됩니다(§118 본문). 전년도 고지서의 &ldquo;도시지역분&rdquo; 금액을 입력하세요.
              </p>
            </div>
          )}
        </ToggleCard>
      </div>
    );
  }

  // recompute 대상: 건축물·종합합산·별도합산 토지·종합합산 이관분이 있는 분리과세(시행령 §118 1·2호)와
  // 선박·항공기(§118에 계산방법 명문 없음 — 건축물 방법을 따름) (④·⑧과 같은 술어)
  const recomputeTarget = isRecomputeTarget(form);
  // 선박·항공기 — 근거 표기를 「§118 본문/단서」 대신 「§122 · 계산방법 시행령 명문 없음」으로(결과 카드와 같은 술어)
  const capMethodUnstated = isCapMethodUnstatedObject(form.objectType);
  const capBasisSuffix = (prov: string) => (capMethodUnstated ? "(§122 · 계산방법 시행령 명문 없음)" : `(§118 ${prov})`);
  // 종합합산 이관분이 있는 별도합산·분리과세 — direct 직전 세액은 본세·도시지역분 모두 상한에 쓰지 않는다(영 §118 1호 다목)
  const transferredDirect =
    form.objectType === "land" &&
    (form.landTaxType === "separate_aggregate" || form.landTaxType === "separated") &&
    landSplitRequired(form).otherComprehensive;
  // 도시지역분 §122 각각 상한 대상(건축물·토지 — 분리과세 전·답·과수원·목장용지·임야와 지목 질문 「예」 제외, ⑧·⑫·엔진과 같은 술어)
  const urbanCapTarget =
    form.isUrbanArea &&
    isNonHousingUrbanCapTarget({
      objectType: form.objectType,
      landTaxType: form.landTaxType,
      separateTaxationItem: form.landTaxType === "separated" ? buildSeparateTaxationItem(form) : undefined,
      isUrbanArea: form.isUrbanArea,
      urbanExcludedLandCategory: form.urbanExcludedLandCategory,
    });
  // direct 직전 도시지역분 칸 — 이관분이 있으면 엔진이 읽지 않는다(④ `sendsPriorNonHousingUrbanTaxFor`와 같은 조건)
  const showPriorUrban = urbanCapTarget && !transferredDirect;

  return (
    <div className="space-y-4">
      {form.objectType === "land" && <LandSplitInputs form={form} onChange={onChange} />}
      <h2 className="text-lg font-semibold">전년도 세액 (선택)</h2>

      {recomputeTarget && (
        <RadioCardGroup<"direct" | "recompute">
          name="property-taxcap-mode"
          value={form.taxCapMode}
          onChange={(v) => onChange({ taxCapMode: v })}
          tone="sky"
          layout="stack"
          options={[
            {
              value: "direct",
              label: `직전연도 부과세액 직접 입력 ${capBasisSuffix("단서")}`,
              description: "전년도에 실제 부과된 재산세액을 입력합니다.",
            },
            {
              value: "recompute",
              label: `직전연도 과세표준으로 재산정 ${capBasisSuffix("본문")}`,
              description:
                "직전연도 과세표준을 직전 세율로 재산정해 세액상당액을 산출합니다. 분할·합병·신축 등 현황 변동은 미반영.",
            },
          ]}
        />
      )}

      {transferredDirect && form.taxCapMode === "direct" && (
          <p className="text-xs text-muted-foreground" data-testid="land-split-direct-cap-note">
            {form.landTaxType === "separated"
              ? "기준면적을 넘어 종합합산으로 넘어간 부분이 있으면"
              : "종합합산으로 넘어간 부분(면적 초과·철거 기간 경과·건축물 없음)이 있으면"}{" "}
            직접 입력한 직전연도 세액은 세부담상한에 쓰지 않습니다. 상한을 적용하려면 「직전연도 과세표준으로 재산정」을 선택하세요.
          </p>
        )}

      {recomputeTarget && form.taxCapMode === "recompute" ? (
        <div className="space-y-1">
          <label className="text-sm font-medium">직전연도 과세표준 (원)</label>
          <CurrencyInput
            label="직전연도 과세표준"
            value={form.previousYearTaxBase}
            onChange={(v) => onChange({ previousYearTaxBase: v })}
            placeholder="금액"
          />
          <p className="text-xs text-muted-foreground">
            직전연도 세율로 세액상당액을 재산정해 150% 상한을 적용합니다.
            미입력 시 상한 없이 산출세액을 그대로 적용합니다.
            {urbanCapTarget &&
              " 도시지역분도 직전 과세표준에 1천분의 1.4를 적용해 따로 재산정하고 150% 상한을 적용합니다 — 조례 세율 지역·직전 연도 도시지역분 비대상 지역이거나 직전 연도에 실제 과세된 세액이 기준이 되는 경우는 결과가 다를 수 있습니다(확인 필요)."}
            {capMethodUnstated && ` ${capMethodUnstatedHint}`}
          </p>
          <LawArticleModal legalBasis="지방세법 §122" label={capMethodUnstated ? "§122" : "§122·§118"} />
        </div>
      ) : (
        <>
          <div className="space-y-1">
            <label className="text-sm font-medium">직전연도 재산세 본세 (원)</label>
            <CurrencyInput
              label="직전연도 재산세 본세"
              value={form.previousYearTax}
              onChange={(v) => onChange({ previousYearTax: v })}
              placeholder="미입력 시 세부담상한 미적용"
            />
            <p className="text-xs text-muted-foreground">
              전년도 고지서의 &ldquo;재산세&rdquo; 금액(본세)만 입력하세요 — 도시지역분·지방교육세·지역자원시설세는 넣지 않습니다.
              본세 세부담상한({capMethodUnstated ? "선박·항공기" : "토지·건축물"} 150%)에 쓰며, 미입력 시 상한 없이 산출세액을 그대로 적용합니다.
              {capMethodUnstated && ` ${capMethodUnstatedHint}`}
            </p>
            <LawArticleModal legalBasis="지방세법 §122" label="§122" />
          </div>
          {showPriorUrban && (
            <div className="space-y-1 border-t border-sky-200/60 pt-3" data-testid="property-prior-urban-tax">
              <label className="text-sm font-medium">직전연도 도시지역분 (원)</label>
              <CurrencyInput
                label="직전연도 도시지역분"
                value={form.previousYearUrbanTax}
                onChange={(v) => onChange({ previousYearUrbanTax: v })}
              />
              <p className="text-xs text-muted-foreground">
                전년도 고지서의 &ldquo;도시지역분&rdquo; 금액을 입력하세요. 도시지역분은 본세와 따로 150% 상한이 적용됩니다(§122
                「각각의 세액」·시행령 §118). 직전 본세를 입력했으면 필수이고, 직전 본세 없이 입력해도 도시지역분 상한에 씁니다.
                직전 연도에 도시지역분이 없었으면 0을 입력하세요.
                {recomputeTarget && " 모르면 「직전연도 과세표준으로 재산정」을 선택하세요."}
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
