"use client";

/**
 * §45의3 일감몰아주기 — 별지 제10호의3서식 기재 사항 입력(선택). 표시 전용이며 **계산에 쓰지 않는다**(14지점 ⑨~⑭ 해당 없음).
 * 접힘 섹션: 안 써도 계산·결과는 그대로 나오고 서식의 해당 칸만 빈칸으로 나온다(검증 차단 없음). 값은 폼 상태(이 브라우저의 이력)에만
 * 저장되고 증여세 계산 요청에는 실리지 않는다(`withoutRcIdentity`). 빈 값은 어떤 값으로도 되메우지 않는다 — fallback 없음.
 * 키·칸 규칙: `lib/tax-engine/gift-deemed/related-corp-identity.ts` 머리 · 계획 `gift-related-corp-45-3-besshi10-3.plan.md` Q-9·11·12·13.
 * 상태는 폼의 `rcIdentity`뿐이다(`useEffect`로 다른 필드와 맞추지 않는다 — 행 삭제 시 키 정리는 `applyDeemedPatch`).
 */
import { useState } from "react";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { expandToggleClass, expandToggleLabel } from "@/components/calc/results/shared/ExpandToggleButton";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { RC_LARGE_CORP_KIND_OPTIONS, rcIdentityOf } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RcLargeCorpKind, RcStatementIdentity, RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { IdAgentFields, IdBeneficiaryFields } from "./identity-common-fields";
import { RcIdentityPartnerRows, RcIdentityPartyRows } from "./related-corp-identity-rows";
import type { DeemedFormState } from "./shared";

type SetFn = (patch: Partial<DeemedFormState>) => void;

const LEGEND = "text-sm font-semibold";

export function RelatedCorpIdentityFields({ form, set, sectionNum }: { form: DeemedFormState; set: SetFn; sectionNum: number }) {
  const [open, setOpen] = useState(false);
  const id = rcIdentityOf(form.rcIdentity);
  const onChange = (next: RelatedCorpIdentity) => set({ rcIdentity: next });
  const patch = (p: Partial<RelatedCorpIdentity>) => onChange({ ...id, ...p });
  const patchStatement = (p: Partial<RcStatementIdentity>) => onChange({ ...id, statement: { ...id.statement, ...p } });
  const size = form.rcEnterpriseSize;

  return (
    <ToneCard tone="slate" sectionNum={sectionNum} title="별지 제10호의3서식 기재 사항 (선택)" bodyClassName="space-y-4">
      <p className="text-xs text-muted-foreground" data-testid="rc-id-notice">
        세액 계산에는 쓰지 않습니다. 모두 비워도 계산·결과는 그대로 나오고 서식의 해당 칸만 빈칸으로 나오며, 입력한 값은 이 브라우저의 이력에만 저장되고 증여세 계산 요청에는 실리지 않습니다.
      </p>
      <button type="button" className={expandToggleClass("slate")} aria-expanded={open} onClick={() => setOpen((o) => !o)} data-testid="rc-id-toggle">
        {expandToggleLabel(open)} · 인적사항·번호·관계·특수관계유형·부표5
      </button>

      {open && (
        <div className="space-y-4" data-testid="rc-id-body">
          <fieldset className="space-y-2">
            <legend className={LEGEND}>수혜법인 (본표 ⑨⑩ · 부표1 ①②③④)</legend>
            <IdBeneficiaryFields prefix="rc-id" values={id} onPatch={patch} />
            <FieldCard label="④ 사업연도 개시일" stacked hint="비우면 서식에 「~ 종료일」만 적습니다 — 종료일에서 12개월을 거꾸로 세어 채우지 않습니다">
              <DateInput value={id.fiscalYearStart} onChange={(v) => patch({ fiscalYearStart: v })} data-testid="rc-id-fiscal-start" />
            </FieldCard>
            {size === "large" ? (
              <FieldCard label="⑪ 법인구분 (일반 규모)" stacked hint="일반 규모 법인은 상호출자제한기업집단이면 「상호」, 아니면 「일반」입니다. 비우면 서식 칸이 빈칸입니다">
                <RadioCardGroup
                  name="rc-id-large-kind"
                  tone="sky"
                  layout="inline"
                  value={id.largeCorpKind}
                  onChange={(v) => patch({ largeCorpKind: v as RcLargeCorpKind })}
                  options={[
                    { value: "", label: "비움", description: "서식 칸을 비움", testId: "rc-id-large-kind-none" },
                    ...RC_LARGE_CORP_KIND_OPTIONS.map((o) => ({
                      value: o.value,
                      label: o.label,
                      description: o.value === "mutual" ? "상호출자제한기업집단" : "위에 해당하지 않음",
                      testId: `rc-id-large-kind-${o.value}`,
                    })),
                  ]}
                />
              </FieldCard>
            ) : size === "small" || size === "medium" ? (
              <p className="text-xs text-muted-foreground" data-testid="rc-id-kind-auto">
                ⑪ 법인구분은 위 기업규모 입력({size === "small" ? "중소기업" : "중견기업"})에서 자동으로 적히므로 고르는 칸이 없습니다.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground" data-testid="rc-id-kind-pending">
                ⑪ 법인구분은 위 「수혜법인 기본 정보」에서 기업규모를 고르면 정해집니다 — 일반기업을 고르면 「상호/일반」을 여기에서 고를 수 있습니다.
              </p>
            )}
          </fieldset>

          <fieldset className="space-y-2" data-testid="rc-id-parties">
            <legend className={LEGEND}>주주·법인 (부표1·2·3 번호·관계 · 본표 ③④⑤ 수증자)</legend>
            <RcIdentityPartyRows form={form} id={id} onChange={onChange} />
          </fieldset>

          <fieldset className="space-y-2" data-testid="rc-id-partners">
            <legend className={LEGEND}>특수관계법인 매출처 (부표4 ②③ · 부표1 ㉕㉖ · 본표 ⑦⑧)</legend>
            <RcIdentityPartnerRows form={form} id={id} onChange={onChange} />
          </fieldset>

          <fieldset className="space-y-2">
            <legend className={LEGEND}>세무대리인 (⑫~⑯)</legend>
            <IdAgentFields prefix="rc-id" values={id} onPatch={patch} />
          </fieldset>

          <fieldset className="space-y-2" data-testid="rc-id-statement">
            <legend className={LEGEND}>부표5 가 — ① 영업손익 · ② 세무조정 · ④ 산출세액 · ⑤ 공제·감면세액</legend>
            <p className="text-xs text-muted-foreground">
              ③ 세무조정 후 영업손익과 ⑥ 차감후세액은 위 계산 입력값을 서식에 그대로 적습니다. 여기 입력이 그 값과 맞지 않으면 서식 화면에서 안내만 하고 계산은 막지 않습니다.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <CurrencyInput
                label="① 영업손익"
                allowNegative
                hint="영업손실이면 앞에 -를 붙입니다"
                value={id.statement.operatingIncome}
                // 「-」만 입력한 도중 상태는 입력한 0이 아니다 — 빈 값으로 둔다
                onChange={(v) => patchStatement({ operatingIncome: v === "-" ? "" : v })}
                data-testid="rc-id-st-income"
              />
              <CurrencyInput label="② 세무조정 (+)" value={id.statement.adjustPlus} onChange={(v) => patchStatement({ adjustPlus: v })} data-testid="rc-id-st-plus" />
              <CurrencyInput label="② 세무조정 (−)" hint="차감액을 양수로 적습니다" value={id.statement.adjustMinus} onChange={(v) => patchStatement({ adjustMinus: v })} data-testid="rc-id-st-minus" />
              <CurrencyInput label="④ 산출세액" value={id.statement.taxComputed} onChange={(v) => patchStatement({ taxComputed: v })} data-testid="rc-id-st-tax" />
              <CurrencyInput label="⑤ 공제·감면세액" value={id.statement.taxCredits} onChange={(v) => patchStatement({ taxCredits: v })} data-testid="rc-id-st-credit" />
            </div>
          </fieldset>
        </div>
      )}
    </ToneCard>
  );
}
