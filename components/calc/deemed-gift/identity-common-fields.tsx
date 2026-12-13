"use client";

/**
 * 별지 서식 인적사항 입력 — §45의4(별지 제10호의4)·§45의3(별지 제10호의3)이 같이 쓰는 입력 묶음.
 * 두 서식의 본표 수혜법인(⑨⑩ 법인명·사업자등록번호 + 부표1 ③ 소재지)·세무대리인(⑫~⑯)은 칸 번호·이름이 같아서 한 곳에 둔다.
 * testid는 `{prefix}-beneficiary-name` 처럼 접두만 다르다(§45의4 = `bo-id`, §45의3 = `rc-id`). 표시 전용 입력 — 계산에 쓰지 않는다.
 */
import { FieldCard } from "@/components/calc/inputs/FieldCard";

export const ID_INPUT = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** 라벨 + 문자 입력 한 칸 (FieldCard stacked) */
export function IdTextField({ label, hint, value, onChange, testId }: { label: string; hint?: string; value: string; onChange: (v: string) => void; testId: string }) {
  return (
    <FieldCard label={label} hint={hint} stacked>
      <input type="text" className={ID_INPUT} value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
    </FieldCard>
  );
}

export interface IdBeneficiaryValues {
  beneficiaryName: string;
  beneficiaryBizNo: string;
  beneficiaryAddress: string;
}
export interface IdAgentValues {
  agentName: string;
  agentBizNo: string;
  agentMgmtNo: string;
  agentBirthDate: string;
  agentPhone: string;
}

/** 수혜법인 ⑨ 법인명 ⑩ 사업자등록번호 + 부표1 ③ 소재지 */
export function IdBeneficiaryFields({ prefix, values, onPatch }: { prefix: string; values: IdBeneficiaryValues; onPatch: (p: Partial<IdBeneficiaryValues>) => void }) {
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <IdTextField label="⑨ 법인명" value={values.beneficiaryName} onChange={(v) => onPatch({ beneficiaryName: v })} testId={`${prefix}-beneficiary-name`} />
        <IdTextField label="⑩ 사업자등록번호" value={values.beneficiaryBizNo} onChange={(v) => onPatch({ beneficiaryBizNo: v })} testId={`${prefix}-beneficiary-bizno`} />
      </div>
      <IdTextField label="소재지 (부표1 ③)" value={values.beneficiaryAddress} onChange={(v) => onPatch({ beneficiaryAddress: v })} testId={`${prefix}-beneficiary-address`} />
    </>
  );
}

/** 세무대리인 ⑫~⑯ */
export function IdAgentFields({ prefix, values, onPatch }: { prefix: string; values: IdAgentValues; onPatch: (p: Partial<IdAgentValues>) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <IdTextField label="⑫ 성명(상호)" value={values.agentName} onChange={(v) => onPatch({ agentName: v })} testId={`${prefix}-agent-name`} />
      <IdTextField label="⑬ 사업자등록번호" value={values.agentBizNo} onChange={(v) => onPatch({ agentBizNo: v })} testId={`${prefix}-agent-bizno`} />
      <IdTextField label="⑭ 관리번호" value={values.agentMgmtNo} onChange={(v) => onPatch({ agentMgmtNo: v })} testId={`${prefix}-agent-mgmtno`} />
      <IdTextField
        label="⑮ 생년월일"
        hint="관리번호가 없는 경우에만 적습니다(작성방법 7)"
        value={values.agentBirthDate}
        onChange={(v) => onPatch({ agentBirthDate: v })}
        testId={`${prefix}-agent-birth`}
      />
      <IdTextField label="⑯ 전화번호" value={values.agentPhone} onChange={(v) => onPatch({ agentPhone: v })} testId={`${prefix}-agent-phone`} />
    </div>
  );
}
