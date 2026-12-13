"use client";

/**
 * §45의3 별지 제10호의3서식 — 주주·법인별 / 매출처별 번호·관계·특수관계유형 입력 행(표시 전용, 계산에 쓰지 않는다).
 * 값은 `rcIdentity.parties[주주 행 id]`·`partners[매출처 행 id]`에 저장한다 — **키는 엔진 입력 행 id**이고 입력 순서(인덱스)가 아니다.
 * 화면에는 id를 그리지 않는다(이름만). testid의 숫자는 화면 행 순서(E2E 셀렉터용)일 뿐 저장 키가 아니다.
 * 파일 머리 규칙: `lib/tax-engine/gift-deemed/related-corp-identity.ts`.
 */
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { RC_SPECIAL_RELATION_OPTIONS } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RcMaxHolderFlag, RcPartnerIdentity, RcPartyIdentity, RcSpecialRelation, RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { IdTextField } from "./identity-common-fields";
import type { DeemedFormState } from "./shared";
import { patchRcParty, patchRcPartner } from "./related-corp-identity-ops";
import { isRcGraphVisible } from "./related-corp-node-ops";
import { rcSelectClass } from "./related-corp-form-styles";

type Patch = (next: RelatedCorpIdentity) => void;

const EMPTY_PARTY: RcPartyIdentity = { idNo: "", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" };
const EMPTY_PARTNER: RcPartnerIdentity = { bizNo: "", address: "", phone: "", specialRelation: "" };

const MAX_HOLDER_OPTIONS: { value: RcMaxHolderFlag; label: string; description: string; tid: string }[] = [
  { value: "", label: "미응답", description: "아직 정하지 않음", tid: "none" },
  { value: "yes", label: "예", description: "㉠ 표에 적음", tid: "yes" },
  { value: "no", label: "아니오", description: "㉠ 표에 적지 않음", tid: "no" },
];

const CARD = "space-y-2 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-gray-900";
const CARD_TITLE = "text-xs font-semibold text-slate-700 dark:text-slate-300";

/** 주주 행(개인·법인) + 상위 전용 법인 — 번호·관계·「최대주주등 포함」·(수증자 후보면) 연락처 */
export function RcIdentityPartyRows({ form, id, onChange }: { form: DeemedFormState; id: RelatedCorpIdentity; onChange: Patch }) {
  const party = (key: string): RcPartyIdentity => ({ ...EMPTY_PARTY, ...id.parties[key] });
  const upperRows = isRcGraphVisible(form) ? form.rcIntermediaryCorps.filter((r) => r.upperOnly === true && r.corpShareholderId !== "") : [];
  return (
    <>
      {form.rcShareholders.length === 0 && <p className="text-xs text-muted-foreground">위 「주주현황」에 주주를 추가하면 여기에서 번호를 입력할 수 있습니다.</p>}
      {form.rcShareholders.map((s, idx) => {
        const p = party(s.id);
        const patch = (v: Partial<RcPartyIdentity>) => onChange(patchRcParty(id, s.id, v));
        const t = (k: string) => `rc-id-sh-${idx}-${k}`;
        // 본표 ③④⑤는 수증자(지배주주와 그 친족인 개인)만 쓴다 — 법인·기타 주주에는 연락처 칸이 없다
        const donee = !s.isCorporate && (s.relation === "self" || s.relation === "relative");
        return (
          <div key={s.id} className={CARD} data-testid={`rc-id-sh-row-${idx}`}>
            <p className={CARD_TITLE}>
              주주 {idx + 1} · {s.name.trim() || "(이름 없음)"} · {s.isCorporate ? "법인" : "개인"}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <IdTextField
                label={s.isCorporate ? "사업자등록번호" : "주민등록번호"}
                hint="부표1 ⑦⑭⑱ · 부표2·3 · 본표 ③(수증자일 때)"
                value={p.idNo}
                onChange={(v) => patch({ idNo: v })}
                testId={t("idno")}
              />
              <IdTextField
                label="관계 (본인·처·자 등 서식에 적을 말)"
                hint="부표1 ⑧⑲ · 부표3 ㉔ — 자동으로 정하지 않습니다"
                value={p.relationLabel}
                onChange={(v) => patch({ relationLabel: v })}
                testId={t("relation")}
              />
            </div>
            <FieldCard label="㉠ 최대주주등 포함 여부" stacked hint="부표1 ㉠ — 일부만 답하면 「포함」 행만 적고 ⑨ 계는 적지 않습니다">
              <RadioCardGroup
                name={`rc-id-maxholder-${idx}`}
                tone="sky"
                layout="inline"
                value={p.maxHolder}
                onChange={(v) => patch({ maxHolder: v })}
                options={MAX_HOLDER_OPTIONS.map((o) => ({ value: o.value, label: o.label, description: o.description, testId: t(`maxholder-${o.tid}`) }))}
              />
            </FieldCard>
            {donee && (
              <div className="grid gap-2 sm:grid-cols-2">
                <IdTextField label="④ 전자우편주소 (수증자)" value={p.email} onChange={(v) => patch({ email: v })} testId={t("email")} />
                <IdTextField label="전화번호 (수증자 ⑤)" value={p.phone} onChange={(v) => patch({ phone: v })} testId={t("phone")} />
                <div className="sm:col-span-2">
                  <IdTextField label="⑤ 주소 (수증자)" value={p.address} onChange={(v) => patch({ address: v })} testId={t("address")} />
                </div>
              </div>
            )}
          </div>
        );
      })}
      {upperRows.map((r, n) => {
        const key = r.corpShareholderId;
        return (
          <div key={r.id} className={CARD} data-testid={`rc-id-up-row-${n}`}>
            <p className={CARD_TITLE}>
              상위 전용 법인 {n + 1} · {(r.name ?? "").trim() || "(이름 없음)"}
            </p>
            <IdTextField
              label="사업자등록번호"
              hint="부표2·3의 법인 칸"
              value={party(key).idNo}
              onChange={(v) => onChange(patchRcParty(id, key, { idNo: v }))}
              testId={`rc-id-up-${n}-idno`}
            />
          </div>
        );
      })}
    </>
  );
}

/** 특수관계 매출처(부표4 행) — 사업자등록번호·특수관계유형·(대표증여자일 때) 소재지·전화 */
export function RcIdentityPartnerRows({ form, id, onChange }: { form: DeemedFormState; id: RelatedCorpIdentity; onChange: Patch }) {
  const rows = form.rcSalesPartners.map((s, idx) => ({ s, idx })).filter(({ s }) => s.isRelated);
  if (rows.length === 0) return <p className="text-xs text-muted-foreground">위 「매출처」에서 「특수관계법인」으로 고른 매출처가 있으면 여기에서 입력할 수 있습니다.</p>;
  return (
    <>
      {rows.map(({ s, idx }) => {
        const p: RcPartnerIdentity = { ...EMPTY_PARTNER, ...id.partners[s.id] };
        const patch = (v: Partial<RcPartnerIdentity>) => onChange(patchRcPartner(id, s.id, v));
        const t = (k: string) => `rc-id-sales-${idx}-${k}`;
        return (
          <div key={s.id} className={CARD} data-testid={`rc-id-sales-row-${idx}`}>
            <p className={CARD_TITLE}>
              매출처 {idx + 1} · {s.name.trim() || "(이름 없음)"}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              <IdTextField label="사업자등록번호" hint="부표4 ② · 부표1 ㉕ · 대표증여자이면 본표 ⑦" value={p.bizNo} onChange={(v) => patch({ bizNo: v })} testId={t("bizno")} />
              <FieldCard
                label="특수관계유형"
                stacked
                hint="해당하는 호를 고르세요. 6호·7호는 겹칠 수 있어 자동으로 정하지 않으며, 비워 두면 서식 칸이 빈칸입니다"
              >
                <select
                  className={rcSelectClass}
                  value={p.specialRelation}
                  onChange={(e) => patch({ specialRelation: e.target.value as RcSpecialRelation })}
                  aria-label={`매출처 ${idx + 1} 특수관계유형`}
                  data-testid={t("relation")}
                >
                  <option value="">선택 안 함 (빈칸)</option>
                  {RC_SPECIAL_RELATION_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </FieldCard>
              <IdTextField label="소재지 (대표증여자일 때 본표 ⑧)" value={p.address} onChange={(v) => patch({ address: v })} testId={t("address")} />
              <IdTextField label="전화번호 (대표증여자일 때 본표 ⑧)" value={p.phone} onChange={(v) => patch({ phone: v })} testId={t("phone")} />
            </div>
          </div>
        );
      })}
    </>
  );
}
