/**
 * 별지 제10호의4서식 인적사항 — 표시 전용 입력(계산에 쓰지 않는다).
 * 서식 원문(상증칙 [별지 제10호의4서식] 〈개정 2025. 3. 21.〉·부표1~3, KoreanLaw MCP 2026-12-12 조회):
 *   본표 ② 성명 ③ 주민등록번호 ④ 전자우편주소 ⑤ 주소(전화번호) · ⑥ 법인명 ⑦ 사업자등록번호 ⑧ 소재지(전화번호) [증여자]
 *   ⑨ 법인명 ⑩ 사업자등록번호 ⑪ 법인구분(상호·일반·중견·중소) [수혜법인] · ⑫ 성명(상호) ⑬ 사업자등록번호 ⑭ 관리번호 ⑮ 생년월일 ⑯ 전화번호 [세무대리인]
 *   부표1 ①~③⑤ = 수혜법인 · ⑥⑦⑭ 주주 주민등록번호(사업자등록번호) · ⑰⑱ 지배주주등 · ㉔㉕ 대표 증여법인 · 부표3 ①②③ = 수혜법인
 *
 * 흐름: 사업기회 입력 폼 상태(`boIdentity`) → (결과 화면에는 prop으로 그대로, 증여세 마법사로는 이관 항목의 `businessOpportunityIdentity`로)
 *   → 별지 화면·PDF. 엔진·API·Zod에는 보내지 않는다 — 증여세 계산 API로 가기 전 `withoutBoIdentity`가 뗀다(주민등록번호가 서버로 가지 않게).
 */

/** 본표 ⑪ 법인구분 — 상호출자제한기업집단 · 일반 · 중견 · 중소 (작성방법 5) */
export type BoCorpKind = "" | "mutual" | "general" | "midsize" | "sme";

export const BO_CORP_KIND_OPTIONS: { value: Exclude<BoCorpKind, "">; label: string }[] = [
  { value: "mutual", label: "상호" },
  { value: "general", label: "일반" },
  { value: "midsize", label: "중견" },
  { value: "sme", label: "중소" },
];

export interface BusinessOpportunityIdentity {
  /** 수증자 ②③④⑤(+전화번호) */
  doneeName: string;
  doneeResidentNumber: string;
  doneeEmail: string;
  doneeAddress: string;
  doneePhone: string;
  /** 증여자(사업기회를 제공한 특수관계법인) ⑥⑦⑧(+전화번호) — 여럿이면 작성방법 2에 따라 「○○ 외 ○」로 적는다 */
  providerName: string;
  providerBizNo: string;
  providerAddress: string;
  providerPhone: string;
  /** 수혜법인 ⑨⑩⑪ · 부표1 ①②③⑤ · 부표3 ①②③ */
  beneficiaryName: string;
  beneficiaryBizNo: string;
  beneficiaryAddress: string;
  beneficiaryKind: BoCorpKind;
  /** 세무대리인 ⑫~⑯ */
  agentName: string;
  agentBizNo: string;
  agentMgmtNo: string;
  agentBirthDate: string;
  agentPhone: string;
  /** 주주 명부 행 id(`boRosterHolders[].id`·`boRosterCorps[].id`) → 주민등록번호(사업자등록번호) — 부표1 ⑦⑭·부표2 */
  rosterIdNos: Record<string, string>;
}

export const EMPTY_BO_IDENTITY: BusinessOpportunityIdentity = {
  doneeName: "",
  doneeResidentNumber: "",
  doneeEmail: "",
  doneeAddress: "",
  doneePhone: "",
  providerName: "",
  providerBizNo: "",
  providerAddress: "",
  providerPhone: "",
  beneficiaryName: "",
  beneficiaryBizNo: "",
  beneficiaryAddress: "",
  beneficiaryKind: "",
  agentName: "",
  agentBizNo: "",
  agentMgmtNo: "",
  agentBirthDate: "",
  agentPhone: "",
  rosterIdNos: {},
};

/** 옛 저장 폼·이관 항목에는 없다 — 읽을 때 빈 값으로 채운다 */
export function boIdentityOf(raw: Partial<BusinessOpportunityIdentity> | undefined | null): BusinessOpportunityIdentity {
  return { ...EMPTY_BO_IDENTITY, ...(raw ?? {}), rosterIdNos: { ...(raw?.rosterIdNos ?? {}) } };
}

/** 모든 칸이 비었는지 — 비었으면 이관 항목에 싣지 않는다 */
export function isBoIdentityEmpty(raw: Partial<BusinessOpportunityIdentity> | undefined | null): boolean {
  const id = boIdentityOf(raw);
  const { rosterIdNos, ...rest } = id;
  return Object.values(rest).every((v) => String(v).trim() === "") && Object.values(rosterIdNos).every((v) => v.trim() === "");
}

/** ⑪ 법인구분 라벨 — 선택 안 했으면 빈 문자열 */
export function boCorpKindLabel(kind: BoCorpKind | undefined): string {
  return BO_CORP_KIND_OPTIONS.find((o) => o.value === kind)?.label ?? "";
}

/** 서식에 적는 값 — 앞뒤 공백을 떼고, 빈 값은 ""로 둔다(서식 칸은 빈칸) */
export const boIdText = (v: string | undefined): string => (v ?? "").trim();
