"use client";

/**
 * §45의4 사업기회 — 별지 제10호의4서식 인적사항(②~⑯·부표1·2 주주·법인 식별번호) 입력. 선택 입력이며 계산에 쓰지 않는다.
 * 빈 칸은 서식에서 빈칸으로 나온다(검증 차단 없음). 값은 폼 상태(이 브라우저의 이력)에만 저장되고
 * 증여세 계산 API 몸체에는 실리지 않는다(`withoutBoIdentity`). 서식 원문 칸 번호: `business-opportunity-identity.ts` 머리.
 */
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { boIdNoRows } from "@/lib/calc/gift-deemed-bo-identity";
import { isBoRosterMode } from "@/lib/calc/gift-deemed-bo-roster";
import type { BoCorpKind, BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { BO_CORP_KIND_OPTIONS, boIdentityOf } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import type { DeemedFormState } from "./shared";

type SetFn = (patch: Partial<DeemedFormState>) => void;

const INPUT = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type TextKey = Exclude<keyof BusinessOpportunityIdentity, "rosterIdNos" | "beneficiaryKind">;

export function BoIdentityFields({ form, set, sectionNum }: { form: DeemedFormState; set: SetFn; sectionNum: number }) {
  const id = boIdentityOf(form.boIdentity);
  const roster = isBoRosterMode(form);
  const patch = (p: Partial<BusinessOpportunityIdentity>) => set({ boIdentity: { ...id, ...p } });
  const text = (key: TextKey, label: string, testId: string, hint?: string) => (
    <FieldCard label={label} hint={hint} stacked>
      <input type="text" className={INPUT} value={id[key]} onChange={(e) => patch({ [key]: e.target.value })} data-testid={testId} />
    </FieldCard>
  );
  const idNoRows = roster ? boIdNoRows(form) : [];

  return (
    <ToneCard tone="slate" sectionNum={sectionNum} title="신고서 인적사항 (선택) — 별지 제10호의4서식 ②~⑯" bodyClassName="space-y-4">
      <p className="text-xs text-muted-foreground" data-testid="bo-id-notice">
        세액 계산에는 쓰지 않습니다. 비워 두면 서식에서 빈칸으로 나오며, 입력한 값은 이 브라우저의 이력에만 저장되고 증여세 계산 요청에는 실리지 않습니다.
      </p>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">수증자 (② 성명 ③ 주민등록번호 ④ 전자우편주소 ⑤ 주소)</legend>
        {roster ? (
          <p className="text-xs text-muted-foreground" data-testid="bo-id-donee-from-roster">
            성명·주민등록번호는 아래 주주 명부의 수증자 행에서 가져옵니다.
          </p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {text("doneeName", "② 성명", "bo-id-donee-name")}
            {text("doneeResidentNumber", "③ 주민등록번호", "bo-id-donee-rrn")}
          </div>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          {text("doneeEmail", "④ 전자우편주소", "bo-id-donee-email")}
          {text("doneePhone", "전화번호", "bo-id-donee-phone")}
        </div>
        {text("doneeAddress", "⑤ 주소", "bo-id-donee-address")}
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">증여자 — 사업기회를 제공한 특수관계법인 (⑥ 법인명 ⑦ 사업자등록번호 ⑧ 소재지)</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {text("providerName", "⑥ 법인명", "bo-id-provider-name", "여럿이면 대표법인을 적고 「○○ 외 ○」로 적습니다(작성방법 2)")}
          {text("providerBizNo", "⑦ 사업자등록번호", "bo-id-provider-bizno")}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {text("providerAddress", "⑧ 소재지", "bo-id-provider-address")}
          {text("providerPhone", "전화번호", "bo-id-provider-phone")}
        </div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">수혜법인 (⑨ 법인명 ⑩ 사업자등록번호 ⑪ 법인구분 · 부표1 ③ 소재지)</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {text("beneficiaryName", "⑨ 법인명", "bo-id-beneficiary-name")}
          {text("beneficiaryBizNo", "⑩ 사업자등록번호", "bo-id-beneficiary-bizno")}
        </div>
        {text("beneficiaryAddress", "소재지 (부표1 ③)", "bo-id-beneficiary-address")}
        <RadioCardGroup
          name="bo-id-beneficiary-kind"
          tone="sky"
          value={id.beneficiaryKind}
          onChange={(v) => patch({ beneficiaryKind: v as BoCorpKind })}
          options={[
            { value: "", label: "비움", description: "서식의 법인구분을 표시하지 않음", testId: "bo-id-kind-none" },
            ...BO_CORP_KIND_OPTIONS.map((o) => ({
              value: o.value,
              label: o.label,
              description:
                o.value === "mutual"
                  ? "상호출자제한기업집단"
                  : o.value === "midsize"
                    ? "조특령 §9③ 중견기업"
                    : o.value === "sme"
                      ? "조특법 §6① 중소기업"
                      : "위에 모두 해당하지 않음",
              testId: `bo-id-kind-${o.value}`,
            })),
          ]}
        />
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">세무대리인 (⑫~⑯)</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {text("agentName", "⑫ 성명(상호)", "bo-id-agent-name")}
          {text("agentBizNo", "⑬ 사업자등록번호", "bo-id-agent-bizno")}
          {text("agentMgmtNo", "⑭ 관리번호", "bo-id-agent-mgmtno")}
          {text("agentBirthDate", "⑮ 생년월일", "bo-id-agent-birth", "관리번호가 없는 경우에만 적습니다(작성방법 7)")}
          {text("agentPhone", "⑯ 전화번호", "bo-id-agent-phone")}
        </div>
      </fieldset>

      {roster && (
        <fieldset className="space-y-2" data-testid="bo-id-roster">
          <legend className="text-sm font-semibold">주주 명부의 주민등록번호(사업자등록번호) — 부표1 ⑦⑭·⑱ · 부표2</legend>
          {idNoRows.length === 0 ? (
            <p className="text-xs text-muted-foreground">위 주주 명부에 주주를 추가하면 여기에서 번호를 입력할 수 있습니다.</p>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {idNoRows.map((r) => (
                <FieldCard key={r.id} label={`${r.label} — ${r.corporate ? "사업자등록번호" : "주민등록번호"}`} stacked>
                  <input
                    type="text"
                    className={INPUT}
                    value={id.rosterIdNos[r.id] ?? ""}
                    onChange={(e) => patch({ rosterIdNos: { ...id.rosterIdNos, [r.id]: e.target.value } })}
                    data-testid={`bo-id-rosterno-${r.id}`}
                  />
                </FieldCard>
              ))}
            </div>
          )}
        </fieldset>
      )}
    </ToneCard>
  );
}
