"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { SigunguSelect } from "@/components/calc/transfer/nbl/shared/SigunguSelect";
import { knowledgeCenterAreaLine } from "@/lib/calc/acquisition-business-reduction-fields";
import { knowledgeCenterFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { isListedSigunguCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { competingReductionNames } from "@/lib/calc/acquisition-veteran-calamity-fields";
import { lookupSigungu } from "@/lib/korean-law/sigungu-codes";
import { ACQUISITION_BUSINESS } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION_BUSINESS_CONST } from "@/lib/tax-engine/legal-codes";
import { StackBanner, hintCls } from "./Step5LocalParts";
import { labelCls, warnBannerCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const SELF = "지식산업센터";

/**
 * Step 5 보조: 지식산업센터 취득세 경감 — 지방세특례제한법 §58의2①(설립자)·②(최초 분양 입주자)
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-business-reduction-fields.ts`
 * (④·⑧과 같은 소스), 시점 구간은 엔진 `acquisition-business-era.ts`. 카드는 `knowledgeCenterFlags().visible`일 때만 렌더한다(Step5 호출부).
 * 경로는 원인에서 파생한다(신축·증축·토지 매매 → 설립자, 건축물 매매 → 최초 분양 입주자). 소재지는 이 카드에서 따로 고른다(Q-2) — Step0 주소 코드와 무관.
 * 입력 순서 = 엔진 판정 순서(경로 → 확인 칸 → 용도 → 소재지 → 설립승인일).
 */
export function Step5KnowledgeCenter({ form, set }: Props) {
  const f = useMemo(() => knowledgeCenterFlags(form), [form]);
  const areaLine = useMemo(() => knowledgeCenterAreaLine(form, f.acquisitionDate), [form, f.acquisitionDate]);
  const others = useMemo(() => competingReductionNames(form, SELF), [form]);
  const code = form.knowledgeCenterRegionCode.trim();
  const entry = isListedSigunguCode(code) ? lookupSigungu(code) : undefined;
  // 추징 문구는 취득 시점 시행본 — 2023.1.1. 전 경감분은 종전 규정(법률 제19232호 부칙 제10조 · 엔진과 같은 경계 상수)
  const oldRecapture = f.acquisitionDate < ACQUISITION_BUSINESS_CONST.KC_RECAPTURE_NEW_FROM;

  return (
    <ToggleCard
      tone="violet"
      data-testid="knowledge-center-card"
      title="지식산업센터 감면 (지방세특례제한법 §58의2)"
      description="「산업집적활성화 및 공장설립에 관한 법률」 §28의2에 따라 지식산업센터를 설립하거나 설립자로부터 최초 분양받아 사업시설용으로 취득 — 취득세 35%(수도권 설립자는 15% · 2017년 취득 설립자와 2023.1.1. 전 취득 입주자 50%) 경감 · 2028.12.31.까지 취득분"
      checked={form.isKnowledgeCenterReduction}
      onCheckedChange={(v) => set("isKnowledgeCenterReduction", v)}
      trailing={
        <TaxHelp
          title="지식산업센터 취득세 경감 (지특법 §58의2)"
          summary="지식산업센터 설립자(①)와 설립자로부터 최초 분양받은 중소기업 입주자(②)가 사업시설용으로 취득하는 부동산의 취득세를 경감합니다."
          details={`## 요건
- **① 설립자**: 「산업집적활성화 및 공장설립에 관한 법률」 §28의2에 따라 지식산업센터를 설립하는 자가 **사업시설용으로 직접 사용**하려고 신축·증축하여 취득하는 부동산(부속토지 포함), 또는 **중소기업을 대상으로 분양·임대**하려고 신축·증축하여 취득하는 부동산 — 취득세 **35%** 경감(2026.1.1. 이후 취득하는 **수도권(인구감소지역 제외)** 소재는 **15%** — 설립승인일도 2026.1.1. 이후여야 함) · 2017.1.1.~2017.12.31. 취득은 **50%**(법률 제14477호 부칙 제10조 — 종전 감면율)
- **② 최초 분양 입주자**: 설립자로부터 **최초로** 분양받은 **중소기업** 영위자가 사업시설용으로 **직접 사용**하려고 취득 — 취득세 **35%**(2023.1.1. 전 취득은 50%)
- 이 계산기는 취득일 2017.1.1.부터 2028.12.31.까지만 판정합니다
- 설립자가 건축 전에 취득하는 토지는 「신축 또는 증축하여 취득하는 부동산(부속토지 포함)」에 포함하는 것으로 보고 계산하되 확인 필요를 알려 드립니다

## 계산
- 감면 취득세 = 산출 취득세 × 감면율. 감면분 농어촌특별세는 비과세입니다
- 다른 감면과 겹치면 감면세액이 큰 1건만 적용합니다(§180)

## 추징 (계산에 반영하지 않음)
- ① 직접 사용: 1년 내 미착공 · 1년 내 미사용 · 직접 사용 4년 미만 매각·증여·다른 용도
- ① 분양·임대: 1년 내 미착공 · 5년 이내 미분양·미임대·다른 용도
- ②: 1년 내 미사용 · 직접 사용 4년 미만 매각·증여·다른 용도
- 2023.1.1. 전 취득은 종전 규정(법률 제19232호 부칙 제10조): ① 1년 내 미착공 · 5년 이내 매각·증여·다른 용도 분양·임대 / ② 1년 내 미사용 · 5년 이내 매각·증여·다른 용도 사용`}
          legalBasis={[ACQUISITION_BUSINESS.SECTION_58_2_1, ACQUISITION_BUSINESS.SECTION_58_2_2]}
        />
      }
    >
      <div className="space-y-3">
        {f.outOfRange && (
          <div data-testid="knowledge-center-out-of-range" className={warnBannerCls}>
            {f.regime.outOfRange === "before_start"
              ? "취득일이 2017.1.1. 전입니다 — 이 계산기는 지식산업센터 감면의 현행 구조(2017.1.1. 시행)부터만 판정하므로 감면하지 않습니다."
              : "취득일이 감면 기한(2028.12.31.) 뒤입니다 — 감면하지 않습니다."}
          </div>
        )}
        {f.on && (
          <>
            <p data-testid="knowledge-center-path" className="text-xs">
              {f.path === "founder"
                ? "① 설립자 경로 — 「산업집적활성화 및 공장설립에 관한 법률」 §28의2에 따라 지식산업센터를 설립하는 자가 신축·증축하는 건축물 또는 건축할 토지 매매 (설립하는 자가 아니면 이 감면을 끄세요)"
                : "② 최초 분양 입주자 경로 — 설립자로부터 분양받은 건축물 매매"}
            </p>
            {f.path === "founder" ? (
              <>
                <div data-testid="knowledge-center-purpose">
                  <p className={labelCls}>용도</p>
                  <RadioCardGroup<"direct_use" | "lease_sale_to_sme">
                    name="knowledgeCenterPurpose"
                    tone="violet"
                    layout="inline"
                    value={form.knowledgeCenterPurpose}
                    onChange={(v) => set("knowledgeCenterPurpose", v)}
                    options={[
                      { value: "direct_use", label: "직접 사용", testId: "knowledge-center-purpose-direct" },
                      { value: "lease_sale_to_sme", label: "중소기업 대상 분양·임대", testId: "knowledge-center-purpose-lease" },
                    ]}
                  />
                </div>
                <ToggleCard
                  tone="violet"
                  size="sm"
                  data-testid="knowledge-center-facility"
                  title="사업시설용"
                  description="산업집적활성화 및 공장설립에 관한 법률 §28의5①1·2호의 사업시설 — 공용 회의실·강당은 포함하고 외부 운영 보육시설·구내식당·관리사무소는 제외합니다 (행안부 지방세특례제도과-1573, 2014.9.4.) · 선택하지 않으면 감면하지 않습니다"
                  checked={form.knowledgeCenterBusinessFacility}
                  onCheckedChange={(v) => set("knowledgeCenterBusinessFacility", v)}
                />
                {f.leaseToSme && (
                  <ToggleCard
                    tone="violet"
                    size="sm"
                    data-testid="knowledge-center-sme"
                    title="분양·임대 대상이 중소기업"
                    description="「중소기업기본법」 §2 중소기업을 대상으로 분양·임대하는 경우로 한정합니다 — 선택하지 않으면 감면하지 않습니다"
                    checked={form.knowledgeCenterSme}
                    onCheckedChange={(v) => set("knowledgeCenterSme", v)}
                  />
                )}
                {f.region && (
                  <div data-testid="knowledge-center-region">
                    <label className={labelCls}>지식산업센터 소재지 시·군·구</label>
                    <SigunguSelect
                      code={entry?.code ?? ""}
                      name={entry?.fullName ?? ""}
                      placeholder="시·군·구 이름으로 검색"
                      onChange={(c) => set("knowledgeCenterRegionCode", isListedSigunguCode(c) ? c : "")}
                    />
                    <p className={hintCls}>2026.1.1. 이후 취득하는 설립자 감면은 소재지가 수도권(인구감소지역 제외)이면 15%입니다 — 「취득 정보」 단계의 주소와 별개로 이 칸의 시·군·구로 판정합니다</p>
                    <p data-testid="knowledge-center-area-line" className="text-xs mt-1">소재지: {areaLine}</p>
                  </div>
                )}
                {f.approvalDate && (
                  <div data-testid="knowledge-center-approval-date">
                    <label className={labelCls}>지식산업센터 설립승인일</label>
                    <DateInput value={form.knowledgeCenterApprovalDate} onChange={(v) => set("knowledgeCenterApprovalDate", v)} />
                    <p className={hintCls}>산집법 §28의2 설립승인일 — 2026.1.1. 전에 승인받았으면 수도권이어도 35%입니다 (법률 제21309호 부칙 제10조②)</p>
                  </div>
                )}
              </>
            ) : (
              <>
                <ToggleCard
                  tone="violet"
                  size="sm"
                  data-testid="knowledge-center-first-sale"
                  title="설립자로부터 최초 분양"
                  description="지식산업센터를 신축·증축하여 설립한 자로부터 최초로 분양받았습니다 — 신탁 종료 뒤 위탁자에게서 받은 미분양분도 최초 분양으로 본 사례가 있고, 경매로 취득한 기존 건물은 대상이 아닙니다 · 선택하지 않으면 감면하지 않습니다"
                  checked={form.knowledgeCenterFirstSale}
                  onCheckedChange={(v) => set("knowledgeCenterFirstSale", v)}
                />
                <ToggleCard
                  tone="violet"
                  size="sm"
                  data-testid="knowledge-center-sme"
                  title="중소기업 영위"
                  description="「중소기업기본법」 §2 중소기업을 영위하는 입주자입니다 — 선택하지 않으면 감면하지 않습니다"
                  checked={form.knowledgeCenterSme}
                  onCheckedChange={(v) => set("knowledgeCenterSme", v)}
                />
                <ToggleCard
                  tone="violet"
                  size="sm"
                  data-testid="knowledge-center-facility"
                  title="사업시설용 직접 사용"
                  description="산집법 §28의5①1·2호의 사업시설로 직접 사용하기 위해 취득합니다 — 선택하지 않으면 감면하지 않습니다"
                  checked={form.knowledgeCenterBusinessFacility}
                  onCheckedChange={(v) => set("knowledgeCenterBusinessFacility", v)}
                />
              </>
            )}
          </>
        )}
        <StackBanner testId="knowledge-center-stack-banner" others={others} />
        <ToneCard tone="amber" title="추징 주의사항">
          <p className="text-sm text-amber-800 dark:text-amber-300">
            {oldRecapture
              ? f.path === "first_buyer"
                ? "2023.1.1. 전 취득은 종전 규정에 따라 취득일부터 1년 내 해당 용도로 사용하지 않거나, 취득일부터 5년 이내 매각·증여하거나 다른 용도로 사용하면 감면세액이 추징됩니다(법률 제19232호 부칙 제10조)."
                : "2023.1.1. 전 취득은 종전 규정에 따라 취득일부터 1년 내 착공하지 않거나, 취득일부터 5년 이내 매각·증여하거나 다른 용도로 분양·임대하면 감면세액이 추징됩니다(법률 제19232호 부칙 제10조)."
              : f.path === "first_buyer"
                ? "취득일부터 1년 내 사업시설용으로 사용하지 않거나, 직접 사용 4년 미만 상태에서 매각·증여하거나 다른 용도로 사용하면 감면세액이 추징됩니다."
                : "취득일부터 1년 내 착공하지 않거나 사용하지 않는 경우, 직접 사용 4년 미만 매각·증여·다른 용도 사용(분양·임대는 5년 이내 미분양·미임대·다른 용도)이면 감면세액이 추징됩니다."}
            {" "}이 계산기는 추징을 계산하지 않습니다.
          </p>
        </ToneCard>
      </div>
    </ToggleCard>
  );
}
