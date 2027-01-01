"use client";

import { useMemo } from "react";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { TaxHelp } from "@/components/calc/inputs/TaxHelp";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { urbanRedevFieldFlags } from "@/lib/calc/acquisition-urban-redev-fields";
import { ACQUISITION_URBAN_REDEV } from "@/lib/tax-engine/legal-codes";
import { ACQUISITION_REPLACEMENT } from "@/lib/tax-engine/legal-codes";
import type { UrbanRedevClause } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import type { UrbanRedevProject } from "@/lib/tax-engine/types/acquisition-urban-redev.types";
import { labelCls, type FormState } from "./shared";

interface Props {
  form: FormState;
  set: <K extends keyof FormState>(key: K, value: FormState[K]) => void;
}

const hintCls = "text-xs text-muted-foreground mt-1";

const CLAUSES: Record<UrbanRedevProject, { value: UrbanRedevClause; label: string; description?: string }[]> = {
  housing_improvement: [
    { value: "developer_site", label: "시행자 — 대지조성 취득 (④1호)", description: "100분의 75 경감" },
    { value: "developer_reserved", label: "시행자 — 체비지·보류지 (④2호)", description: "100분의 75 경감 · 도시정비법 §74" },
    { value: "owner", label: "정비구역지정 고시일 현재 소유자 (④3호)", description: "스스로 개량 또는 사업 시행 — 면제" },
  ],
  redevelopment: [
    { value: "developer_site", label: "시행자 — 대지 조성 취득 (⑤1호)", description: "100분의 50 경감" },
    { value: "developer_plan_house", label: "시행자 — 관리처분계획 주택 (⑤2호)", description: "100분의 50 경감" },
    { value: "developer_compulsory", label: "시행자 — 협의·수용·매도청구 취득 (⑥)", description: "2027년 100% · 2028년 75% · 2029년 50% — 2026.8.13. 이후 관리처분 인가 사업" },
    { value: "developer_reserved", label: "시행자 — 체비지·보류지 (종전 §74①)", description: "사업시행계획 인가 2020.1.1. 전 사업만" },
    { value: "owner", label: "정비구역지정 고시일 현재 소유자 (⑤3호 · 종전 §74①)", description: "1가구 1주택 75%·50% 또는 종전 규정 면제" },
  ],
};

const YES_NO = (yesLabel: string, noLabel: string) => [
  { value: "no" as const, label: noLabel },
  { value: "yes" as const, label: yesLabel },
];

/**
 * Step 5 보조: 주거환경개선·재개발사업 취득세 감면 — 지방세특례제한법 §74④⑤ · 같은 법 시행령 §35 (종전 §74①·③ 포함)
 * (계획: docs/00-pm/acquisition-redevelopment-74.plan.md §7). 칸 노출 술어는 `lib/calc/acquisition-urban-redev-fields.ts`
 * (④·⑧과 같은 소스), 시점·경로 게이트는 엔진 `acquisition-urban-redev-era.ts`. 카드는 `isUrbanRedevReductionVisible`일 때만 렌더한다(Step5 호출부).
 * 입력 순서 = 엔진 판정 순서(사업·호 → 인가일 → 지위 → 개량 방법·세대 → 종전 유형·승계·청산금 → §177의2 합산분).
 */
export function Step5UrbanRedevelopment({ form, set }: Props) {
  const f = useMemo(() => urbanRedevFieldFlags(form), [form]);
  const { regime } = f;
  const project = form.urbanRedevProject || undefined;
  const route = regime.route;
  const legacyNote = route === "legacy_a"
    ? "사업시행계획 인가가 2020.1.1. 전이라 종전 지방세특례제한법 §74①·③을 적용합니다."
    : route === "legacy_bc"
      ? "재개발 소유자가 관리처분계획 인가 2023.1.1. 전(또는 취득 2022.12.31. 이전)이라 종전 §74①②와 종전 ⑤3호를 적용합니다."
      : null;

  return (
    <ToggleCard
      tone="violet"
      data-testid="urban-redev-card"
      title="주거환경개선·재개발사업 취득세 감면 신청"
      description="지방세특례제한법 §74④⑤⑥ — 정비사업 시행자 또는 정비구역지정 고시일 현재 소유자가 사업 시행으로 취득 · 2028.12.31.까지 취득분(⑥ 협의·수용·매도청구 취득은 2029.12.31.까지)"
      checked={form.isUrbanRedevReduction}
      onCheckedChange={(v) => set("isUrbanRedevReduction", v)}
      trailing={
        <TaxHelp
          title="주거환경개선·재개발 취득세 감면 (지특법 §74④⑤⑥)"
          summary="도시정비법에 따른 주거환경개선사업(④)·재개발사업(⑤) 시행으로 취득하는 부동산의 취득세 감면 — 시행자는 75%(④)·50%(⑤) 경감, 고시일 현재 소유자는 호별로 면제 또는 75%·50% 경감."
          details={`## 감면 (현행 §74④⑤)
- **④ 주거환경개선**: 시행자 대지조성·체비지·보류지 **100분의 75** · 고시일 소유자가 스스로 개량(또는 사업 시행으로 전용 85㎡ 이하 주택) **면제**
- **⑤ 재개발**: 시행자 대지 조성·관리처분계획 주택 **100분의 50** · 고시일 소유자가 1가구 1주택(일시적 2주택 포함)이 되면 전용 60㎡ 이하 **75%** · 60㎡ 초과 85㎡ 이하 **50%**
- **⑥ 재개발 시행자의 협의·수용재결·매도청구 취득**: 2027년 **100%** · 2028년 **75%** · 2029년 **50%** — 2026.8.13. 이후 관리처분계획 인가를 받은 사업(법률 제22178호 부칙 제12조). 2년 이내 미착공 시 추징. 감면분 농어촌특별세는 서민주택이 아니면 과세(농특세령 §4④에 ⑥ 없음)
- 면제 감면은 지방세특례제한법 §177의2로 산출세액(1년 내 합산)이 200만원을 넘으면 **100분의 85** 감면

## 시점 (어느 규정이 걸리나)
- 사업시행계획 인가 **2020.1.1. 전** 사업은 종전 §74①·③ (부칙 제16865호 §17)
- 재개발 소유자 **관리처분계획 인가 2023.1.1. 전**(또는 취득 2022.12.31. 이전)은 종전 §74①②와 종전 ⑤3호 (부칙 제19232호 §11)
- 그 밖은 현행 ④⑤ — 취득일 2020.1.1.~2028.12.31.만 계산합니다(⑥은 2027.1.1.~2029.12.31.)

## 종전 소유자 면제 (종전 §74①)
관리처분계획에 따라 취득하는 부동산은 면제하되 **청산금 부담분**(승계취득자는 청산금과 초과액 중 큰 쪽)은 과세합니다.

## 추징 (계산 범위 밖)
취득일부터 5년 이내 별장·골프장·고급주택·고급오락장이 되거나 관계 법령을 위반해 건축한 경우 · (⑤) 일시적 2주택으로 경감받고 3년 내 1가구 1주택이 되지 않은 경우`}
          legalBasis={[ACQUISITION_URBAN_REDEV.SECTION_74_4, ACQUISITION_URBAN_REDEV.SECTION_74_5, ACQUISITION_URBAN_REDEV.SECTION_74_6, ACQUISITION_URBAN_REDEV.DECREE_35_3]}
        />
      }
    >
      <div className="space-y-3">
        {regime.outOfRange === "before_2020" && (
          <ToneCard tone="amber" bodyClassName="text-sm">
            취득일이 2020.1.1. 전입니다 — 이 계산기는 §74④⑤ 신설(2020.1.15.)에 따른 2020.1.1. 이후 취득분만 판정하므로 감면하지 않습니다(종전 §74 연혁 — 확인 필요).
          </ToneCard>
        )}
        {regime.outOfRange === "sunset" && (
          <div data-testid="urban-redev-sunset">
            <ToneCard tone="amber" bodyClassName="text-sm">
              {f.sunsetByPlanDates
                ? `${regime.compulsory === "mgmt_before" ? "관리처분계획 인가일이 2026.8.13. 전이라" : "사업시행계획 인가일이 2020.1.1. 전이라"} ⑥ 감면율을 적용하지 않고 대지 조성 취득(⑤1호)으로 판정합니다 — ⑤의 감면 기한(2028.12.31.) 뒤 취득이라 감면하지 않습니다. 인가일이 다르면 아래 칸에서 고치세요.`
                : "취득일이 감면 기한(2028.12.31. · ⑥ 협의·수용·매도청구 취득은 2029.12.31.) 뒤입니다 — 감면하지 않습니다."}
            </ToneCard>
          </div>
        )}
        {f.replacementConflict && (
          <div data-testid="urban-redev-replacement-conflict">
            <ToneCard tone="amber" bodyClassName="text-sm">
              이 취득에는 지방세특례제한법 §180 종전 단서가 적용되어 토지수용 대체취득(§73)과 함께 켜면 감면율을 비교하는데, 비교 방식의 해석례를 찾지 못했습니다(확인 필요). 둘 중 하나만 켜세요.
            </ToneCard>
          </div>
        )}

        {f.replacementInStackConflict && (
          <div data-testid="urban-redev-replacement-instack">
            <ToneCard tone="amber" bodyClassName="text-sm">
              토지수용 대체취득(§73) 면제 뒤 남은 세액에는 종전 소유자 면제분·과세분 나눔 계산을 지원하지 않습니다(확인 필요). 둘 중 하나만 켜세요.
            </ToneCard>
          </div>
        )}

        <div>
          <p className={labelCls}>사업 구분</p>
          <RadioCardGroup
            name="urbanRedevProject"
            tone="violet"
            layout="stack"
            columns={2}
            value={form.urbanRedevProject}
            onChange={(v) => {
              set("urbanRedevProject", v);
              // 새 사업에 없는 호가 남지 않게 — 이벤트 핸들러에서 정리한다(effect 미러링 금지)
              if (form.urbanRedevClause && !CLAUSES[v].some((o) => o.value === form.urbanRedevClause)) set("urbanRedevClause", "");
            }}
            options={[
              { value: "housing_improvement", label: "주거환경개선사업 (④)", description: "도시정비법 §2 2호 가목", testId: "urban-redev-project-housing_improvement" },
              { value: "redevelopment", label: "재개발사업 (⑤)", description: "도시정비법 §2 2호 나목", testId: "urban-redev-project-redevelopment" },
            ]}
          />
        </div>

        {project && (
          <div>
            <p className={labelCls}>감면 근거 호</p>
            <RadioCardGroup
              name="urbanRedevClause"
              tone="violet"
              layout="stack"
              columns={2}
              value={form.urbanRedevClause}
              onChange={(v) => set("urbanRedevClause", v)}
              options={CLAUSES[project].map((o) => ({ ...o, testId: `urban-redev-clause-${o.value}` }))}
            />
          </div>
        )}

        {f.planDate && (
          <div data-testid="urban-redev-plan-date">
            <label className={labelCls}>사업시행계획 인가일</label>
            <DateInput value={form.urbanRedevPlanApprovalDate} onChange={(v) => set("urbanRedevPlanApprovalDate", v)} />
            <p className={hintCls}>도시정비법 §50에 따른 인가일 — 2020.1.1. 전 인가 사업은 종전 규정이 적용됩니다</p>
          </div>
        )}
        {f.mgmtDate && (
          <div data-testid="urban-redev-mgmt-date">
            <label className={labelCls}>관리처분계획 인가일</label>
            <DateInput value={form.urbanRedevMgmtPlanDate} onChange={(v) => set("urbanRedevMgmtPlanDate", v)} />
            <p className={hintCls}>
              {form.urbanRedevClause === "developer_compulsory"
                ? "2026.8.13. 이후 인가를 받은 재개발사업만 ⑥ 대상입니다 — 그 전 인가 사업은 대지 조성 취득(⑤1호)으로 계산합니다"
                : "취득일 2023.1.1. 이후 재개발 소유자만 묻습니다 — 2023.1.1. 전 인가는 종전 규정이 적용됩니다"}
            </p>
          </div>
        )}
        {form.urbanRedevClause === "developer_compulsory" && (
          <div data-testid="urban-redev-compulsory-note">
            <ToneCard tone={regime.compulsory === "overlap" ? "amber" : "sky"} bodyClassName="text-sm">
              {regime.compulsory === "overlap"
                ? "사업시행계획 인가 2020.1.1. 전 사업은 종전 규정(부칙 제16865호 §17)과 §74⑥의 적용이 겹칩니다 — 해석례를 찾지 못해 ⑥ 감면율을 적용하지 않고 대지 조성 취득과 같게 계산합니다(확인 필요)."
                : "협의·수용재결·매도청구 취득은 취득 원인을 「매매」로 선택합니다(지방세법 §6 1호 — 수용재결 취득은 원시취득에서 제외)."}
            </ToneCard>
          </div>
        )}
        {legacyNote && (
          <p data-testid="urban-redev-legacy-note" className={hintCls}>{legacyNote}</p>
        )}

        {f.ownerStatus && (
          <div>
            <p className={labelCls}>정비구역지정 고시일 현재 지위</p>
            <RadioCardGroup
              name="urbanRedevOwnerStatus"
              tone="violet"
              layout="inline"
              value={form.urbanRedevOwnerStatus}
              onChange={(v) => set("urbanRedevOwnerStatus", v)}
              options={[
                { value: "owner", label: "소유자" },
                { value: "heir", label: "상속인" },
                { value: "none", label: "해당 없음" },
              ]}
            />
            {f.successor && (
              <p className={hintCls}>재개발 종전 §74① 면제는 정비구역지정 고시일 현재 소유자로 한정하지 않습니다 — 승계조합원·고시일 뒤 매수자는 「해당 없음」을 고르면 됩니다. 고시일 현재 지위는 종전 §74③4호·종전 ⑤3호 경감에만 씁니다</p>
            )}
            {form.urbanRedevOwnerStatus === "heir" && !regime.heirAllowed && (
              <p className={hintCls}>취득일이 2023.1.1.~2025.12.31.인 상속인은 소유자로 보지 않습니다 — 「상속인을 포함한다」 문언이 2026.1.1. 시행 개정 전까지 없습니다(확인 필요)</p>
            )}
          </div>
        )}

        {f.improveMethod && (
          <div>
            <p className={labelCls}>개량 방법</p>
            <RadioCardGroup
              name="urbanRedevImproveMethod"
              tone="violet"
              layout="stack"
              columns={2}
              value={form.urbanRedevImproveMethod}
              onChange={(v) => set("urbanRedevImproveMethod", v)}
              options={[
                { value: "self_improve", label: "스스로 개량", description: "도시정비법 §23①1호 — 면적 제한 없음" },
                { value: "method_4", label: "사업 시행", description: "도시정비법 §23①4호 — 전용 85㎡ 이하 주택만" },
              ]}
            />
          </div>
        )}

        {(f.household || f.reliefHousehold) && (
          <div>
            <p className={labelCls}>취득일 현재 세대의 주택 보유</p>
            <RadioCardGroup
              name="urbanRedevHousehold"
              tone="violet"
              layout="stack"
              columns={2}
              value={form.urbanRedevHousehold}
              onChange={(v) => set("urbanRedevHousehold", v)}
              options={[
                { value: "one_house", label: "1가구 1주택", description: "이 주택 취득으로 국내 1주택" },
                { value: "temp_two", label: "일시적 2주택", description: "시행령 §35③ — 취득 당시 일시적으로 2주택" },
                { value: "other", label: "그 밖", description: "감면 대상 아님" },
              ]}
            />
            <p className={hintCls}>세대별 주민등록표 기준(취득자의 배우자·미혼 30세 미만 직계비속은 같은 가구) — 2단계 중과 주택 수와는 정의가 달라 직접 선택합니다</p>
          </div>
        )}

        {f.oldScopeType && (
          <div>
            <p className={labelCls}>종전 §74③ 대상 유형에 해당하나요?</p>
            <RadioCardGroup
              name="urbanRedevOldScopeType"
              tone="violet"
              layout="inline"
              value={form.urbanRedevOldScopeType}
              onChange={(v) => set("urbanRedevOldScopeType", v)}
              options={YES_NO("예 (해당)", "아니오")}
            />
            <p className={hintCls}>
              {f.isHI
                ? "주거환경개선사업 — 도시저소득 주민이 집단거주하는 지역으로서 정비기반시설이 극히 열악하고 노후·불량건축물이 과도하게 밀집한 지역의 주거환경을 개선하는 경우"
                : "재개발사업 — 정비기반시설이 열악하고 노후·불량건축물이 밀집한 지역에서 주거환경개선을 하는 경우(주거환경개선형)"}
            </p>
          </div>
        )}

        {f.successor && (
          <div>
            <p className={labelCls}>사업시행인가 이후 환지 이전 승계취득이었나요?</p>
            <RadioCardGroup
              name="urbanRedevIsSuccessor"
              tone="violet"
              layout="inline"
              value={form.urbanRedevIsSuccessor}
              onChange={(v) => set("urbanRedevIsSuccessor", v)}
              options={YES_NO("예 (승계취득)", "아니오 (원조합원)")}
            />
            <p className={hintCls}>승계취득일 현재 부동산 소재지가 「소득세법」 §104의2① 지정지역이었으면 사업시행인가 대신 정비구역 지정 이후 승계취득이 기준입니다 — 정비구역 지정 뒤·사업시행인가 전에 승계취득했어도 「예」 (종전 §74①2호 괄호)</p>
          </div>
        )}
        {f.liquidation && (
          <CurrencyInput
            label="청산금 부담액 (원, 없으면 0)"
            value={form.urbanRedevLiquidationAmount}
            onChange={(v) => set("urbanRedevLiquidationAmount", v)}
            hint="관리처분계획에 따라 부담하는 청산금 — 이 가액은 면제하지 않고 과세합니다(종전 §74① 단서)"
            data-testid="urban-redev-liquidation"
          />
        )}
        {f.successorPriorBase && (
          <CurrencyInput
            label="승계취득 당시 취득세 과세표준 (원)"
            value={form.urbanRedevSuccessorPriorBase}
            onChange={(v) => set("urbanRedevSuccessorPriorBase", v)}
            hint="취득 부동산 과세표준과의 차액(초과액)을 청산금과 비교해 큰 쪽을 과세합니다(종전 시행령 §35②)"
            data-testid="urban-redev-successor-prior-base"
          />
        )}

        {f.minTaxPrior && (
          <CurrencyInput
            label="1년 이내 동일 소유자·연접 부동산 산출 취득세 합계 (원, 없으면 0)"
            value={form.minTaxSameOwnerPriorTax}
            onChange={(v) => set("minTaxSameOwnerPriorTax", v)}
            hint="면제 감면은 산출세액(합산 포함)이 200만원을 넘으면 100분의 85 감면 — 지방세특례제한법 §177의2 (민간임대사업자 감면과 같은 칸)"
            data-testid="urban-redev-min-tax-prior"
          />
        )}

        {f.showArea && (
          <p className="text-sm">
            <span className="text-xs text-muted-foreground mr-2">전용면적</span>
            <span className="rounded-md border border-sky-200 bg-sky-50 px-2 py-1 font-mono tabular-nums dark:border-sky-800/40 dark:bg-sky-950/20">
              {f.area !== undefined ? `${f.area}㎡` : "미입력"}
            </span>
            <span className="ml-2 text-xs text-muted-foreground">1단계에서 변경</span>
          </p>
        )}

        <ToneCard tone="amber" title="안내">
          <ul className="list-disc space-y-1 pl-4 text-sm text-amber-800 dark:text-amber-300">
            <li>
              {regime.stackWithOthers
                ? `이 취득에는 §180 종전 단서가 적용되어 다른 감면과 함께 적용합니다 — §74 감면을 먼저 하고 남은 세액에 다른 감면 1건을 적용합니다. 순서·계산 방식은 해석례를 찾지 못했습니다(확인 필요). 토지수용 대체취득(§73)과는 함께 켤 수 없습니다.`
                : `다른 감면과는 감면세액이 큰 것 하나만 적용합니다(${ACQUISITION_REPLACEMENT.DUPLICATE_EXCLUSION_180} 본문).`}
            </li>
            <li>취득 원인은 신축(원시취득)·매매(분양·체비지 매수)만 대상입니다. 감면은 2028.12.31.까지(⑥은 2029.12.31.까지) 취득분입니다.</li>
            <li>사후 추징(5년 내 별장·고급주택 등이 된 경우 등)은 계산하지 않습니다.</li>
          </ul>
        </ToneCard>
      </div>
    </ToggleCard>
  );
}
