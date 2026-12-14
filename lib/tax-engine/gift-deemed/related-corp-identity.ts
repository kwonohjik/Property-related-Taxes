/**
 * 별지 제10호의3서식(§45의3 일감몰아주기) 표시 전용 입력 — 인적사항·번호·관계 라벨·특수관계유형·부표5 ①②④⑤. **계산에 쓰지 않는다.**
 * 계획서: docs/02-design/features/gift-related-corp-45-3-besshi10-3.plan.md §2 Q-9·Q-11·Q-12·Q-13 · 부록 A §A-1~A-6 · §G 단계 4.
 * 서식 원문(상증칙 [별지 제10호의3서식] 본표 〈개정 2025.3.21.〉·부표1 〈2023.3.20.〉·부표2 〈2017.3.10.〉·부표3 〈2020.3.13.〉·부표4·5 〈2023.3.20.〉, KoreanLaw MCP 2026-12-13 열람):
 *   본표  ② 수증자 성명 ③ 주민등록번호 ④ 전자우편주소 ⑤ 주소(전화번호) · ⑥ 법인명(대표증여자 — 엔진 값) ⑦ 사업자등록번호 ⑧ 소재지(전화번호)
 *         ⑨ 법인명 ⑩ 사업자등록번호 ⑪ 법인구분(1.상호 2.일반 3.중견 4.중소) · ⑫ 성명(상호) ⑬ 사업자등록번호 ⑭ 관리번호 ⑮ 생년월일 ⑯ 전화번호
 *   부표1 ①② ③ 수혜법인 법인명·사업자등록번호·소재지 · ④ 사업연도(개시일~종료일) · ⑤ 법인구분 · ㉠ ⑦ 주민등록번호(사업자등록번호) ⑧ 관계 ·
 *         ㉡ ⑭ 주민등록번호 · 다 ⑱ 주민등록번호 ⑲ 관계 · 라 ㉔ 법인명(엔진 값) ㉕ 사업자등록번호 ㉖ 유형
 *   부표2·3 ⑭·④·⑩·⑯ 등 주민등록번호(사업자등록번호), 법인 사업자등록번호 · 부표3 ㉔ 관계
 *   부표4 ② 사업자등록번호 ③ 특수관계유형(영 §2의2①3호~8호) · ⑭ 대표증여자 사업자등록번호
 *   부표5 가 ① 영업손익 ② 세무조정(+)(−) ④ 산출세액 ⑤ 공제·감면세액 (③⑥은 엔진 입력값 — 표시 전용 입력과 맞는지만 안내한다)
 *
 * 키 규칙(엔진 echo의 join 키 — 화면·PDF에 그리지 않는다)
 *   - `parties` = **주주·법인 한 곳**의 인적사항. 키 = `RcShareholder.id`(개인·법인주주 — echo의 `controller.candidates[].key`·`ownership.nodes[].key`·`owners[].key`)
 *     또는 수혜법인의 직접 주주가 아닌 «상위 전용 법인»의 `corpShareholderId`(= `ownership.nodes[].key`). 같은 사람은 한 번만 적는다 —
 *     부표1·2·3·본표 ③이 같은 값을 쓴다.
 *   - `partners` = **매출처(특수관계법인) 한 곳**. 키 = `RcSalesPartner.id`(echo의 `salesRows[].key`). 같은 법인이 주주(parties)이면서 매출처이면
 *     두 곳에 각각 적는다(엔진 입력 행이 서로 다른 id를 쓴다).
 *   - 수증자별로 달라지는 값(본표 ③④⑤)은 수증자 주주의 `parties[key]`에 있어 수증자를 바꿔도 다른 사람의 값이 섞이지 않는다.
 *     수혜법인 단위 값(법인구분·개시일·세무대리인·부표5 가)은 단일이다 — 수증자·출자관계(시트)가 달라도 같은 값이다.
 *
 * 빈값의 뜻: 칸을 비워 둔다(서식 빈칸). **빈값을 다른 값으로 채우지 않는다** — 개시일을 종료일−12개월로 되메우지 않고, 지배주주(㉢)를 입력으로 덮어쓰지 않으며,
 * 부표5 ①을 ③에서 역산하지 않는다(자동 안분 fallback 금지). fallback이 없으므로 UI display fallback·API 변환·validate 3중 패턴 대상이 아니다.
 *
 * 흐름: 증여의제 폼 상태(`rcIdentity`) → (결과 화면에는 prop, 증여세 마법사로는 이관 항목의 `relatedCorpIdentity`) → 별지 화면·PDF.
 *   엔진·API·Zod에는 보내지 않는다 — 증여세 계산 API로 가기 전 `withoutRcIdentity`가 뗀다(주민등록번호가 서버로 가지 않게).
 */
import type { BoCorpKind } from "./business-opportunity-identity";

/**
 * 영 §2의2①의 호 — 서식 부표4 작성방법 1·부표1 ㉖ 「제2조의2제1항제3호부터 제8호까지의 관계」. 현행 본문(시행 2026.10.1., KoreanLaw MCP 2026-12-13):
 *   3호 기업집단 소속 기업(임원·퇴직임원 포함) · 4호 본인·1~3호가 설립·이사 과반수를 차지하는 비영리법인 · 5호 3호 기업 임원·퇴직임원이 이사장인 비영리법인 ·
 *   6호 본인·1~5호가 발행주식총수등의 30% 이상 출자한 법인 · 7호 본인·1~6호가 발행주식총수등의 50% 이상 출자한 법인 · 8호 본인·1~7호가 설립·이사 과반수를 차지하는 비영리법인.
 * 6호·7호는 겹칠 수 있고(60% 출자 법인은 둘 다) 엔진은 특수관계 여부를 사용자 선언으로 받으므로 호를 자동으로 정하지 않는다.
 */
export type RcSpecialRelation = "" | "3" | "4" | "5" | "6" | "7" | "8";

export const RC_SPECIAL_RELATION_OPTIONS: { value: Exclude<RcSpecialRelation, "">; label: string }[] = [
  { value: "3", label: "3호 — 기업집단 소속 기업" },
  { value: "4", label: "4호 — 비영리법인(설립·이사 과반수)" },
  { value: "5", label: "5호 — 기업 임원이 이사장인 비영리법인" },
  { value: "6", label: "6호 — 30% 이상 출자 법인" },
  { value: "7", label: "7호 — 50% 이상 출자 법인" },
  { value: "8", label: "8호 — 비영리법인(1~7호 설립·이사 과반수)" },
];

/** 서식 칸에 적는 표기 — 「6호」(책자 기재례). 선택 안 했으면 "" */
export const rcSpecialRelationText = (v: RcSpecialRelation | undefined): string => (v ? `${v}호` : "");

/**
 * 본표 ⑪·부표1 ⑤ 법인구분 중 **일반 규모(엔진 `enterpriseSize: "large"`)**의 구분 — 상호출자제한기업집단이면 「상호」, 아니면 「일반」(작성방법 5).
 * 엔진은 둘을 구분하지 않으므로 입력으로 받는다. 중소·중견은 기업규모 입력에서 자동이라 이 값을 쓰지 않는다. 빈값 = 빈칸(자동 「일반」 금지 — Q-12).
 */
export type RcLargeCorpKind = "" | "mutual" | "general";

export const RC_LARGE_CORP_KIND_OPTIONS: { value: Exclude<RcLargeCorpKind, "">; label: string }[] = [
  { value: "mutual", label: "상호" },
  { value: "general", label: "일반" },
];

/** 부표1 ㉠ 「최대주주등 포함」 — "" = 아직 정하지 않음(미응답) · yes = ㉠ 표에 적는다 · no = 적지 않는다 */
export type RcMaxHolderFlag = "" | "yes" | "no";

/** 주주·법인 한 곳 — 키는 파일 머리 규칙 */
export interface RcPartyIdentity {
  /** 주민등록번호(개인) 또는 사업자등록번호(법인) — 부표1 ⑦⑭⑱ · 부표2 ⑭㉣㉩ · 부표3 ④⑩⑯ · 법인 칸 · 본표 ③(수증자) */
  idNo: string;
  /** 부표1 ㉠ ⑧·다 ⑲ · 부표3 ㉔ 관계 라벨(본인·처·자 등) — 자유 입력, 자동 도출 불가 */
  relationLabel: string;
  /** 부표1 ㉠ 「최대주주등 포함」(Q-9) */
  maxHolder: RcMaxHolderFlag;
  /** 본표 ④ 전자우편주소 — 수증자일 때만 쓴다 */
  email: string;
  /** 본표 ⑤ 주소 — 수증자일 때만 쓴다 */
  address: string;
  /** 본표 ⑤ (전화번호) — 수증자일 때만 쓴다 */
  phone: string;
}

/** 매출처(특수관계법인) 한 곳 — 키는 파일 머리 규칙 */
export interface RcPartnerIdentity {
  /** 부표4 ② · 부표1 ㉕ · 부표4 ⑭(대표증여자일 때) · 본표 ⑦(대표증여자일 때) */
  bizNo: string;
  /** 본표 ⑧ 소재지 — 대표증여자일 때만 쓴다 */
  address: string;
  /** 본표 ⑧ (전화번호) — 대표증여자일 때만 쓴다 */
  phone: string;
  /** 부표4 ③ · 부표1 ㉖ 특수관계유형(Q-11) — 빈값 = 빈칸 */
  specialRelation: RcSpecialRelation;
}

/**
 * 부표5 가 ①②④⑤ — 금액 문자열(콤마 허용 · 영업손익은 음수 가능). **빈 문자열 = 입력 안 함**(0과 다르다).
 * ②는 (+)·(−) 두 칸 — 둘 다 양수로 적는다(서식의 «+)»·«−)» 행). 입력하면 칸을 채우고 ③·⑥과 맞지 않으면 안내만 한다(Q-13).
 */
export interface RcStatementIdentity {
  operatingIncome: string;
  adjustPlus: string;
  adjustMinus: string;
  taxComputed: string;
  taxCredits: string;
}

export interface RelatedCorpIdentity {
  /** 부표1 ① · 본표 ⑨ 수혜법인 법인명 */
  beneficiaryName: string;
  /** 부표1 ② · 본표 ⑩ */
  beneficiaryBizNo: string;
  /** 부표1 ③ 소재지 */
  beneficiaryAddress: string;
  /** 본표 ⑪·부표1 ⑤ — 일반 규모일 때만 쓴다 */
  largeCorpKind: RcLargeCorpKind;
  /** 부표1 ④ 사업연도 개시일(YYYY-MM-DD) — 빈값이면 「~ 종료일」만 */
  fiscalYearStart: string;
  /** 본표 ⑫~⑯ 세무대리인 */
  agentName: string;
  agentBizNo: string;
  agentMgmtNo: string;
  agentBirthDate: string;
  agentPhone: string;
  parties: Record<string, RcPartyIdentity>;
  partners: Record<string, RcPartnerIdentity>;
  statement: RcStatementIdentity;
}

export const EMPTY_RC_PARTY: RcPartyIdentity = { idNo: "", relationLabel: "", maxHolder: "", email: "", address: "", phone: "" };
export const EMPTY_RC_PARTNER: RcPartnerIdentity = { bizNo: "", address: "", phone: "", specialRelation: "" };
export const EMPTY_RC_STATEMENT: RcStatementIdentity = { operatingIncome: "", adjustPlus: "", adjustMinus: "", taxComputed: "", taxCredits: "" };

export const EMPTY_RC_IDENTITY: RelatedCorpIdentity = {
  beneficiaryName: "",
  beneficiaryBizNo: "",
  beneficiaryAddress: "",
  largeCorpKind: "",
  fiscalYearStart: "",
  agentName: "",
  agentBizNo: "",
  agentMgmtNo: "",
  agentBirthDate: "",
  agentPhone: "",
  parties: {},
  partners: {},
  statement: { ...EMPTY_RC_STATEMENT },
};

/**
 * 옛 저장 폼·이관 항목에는 없다 — 읽을 때 빈 값으로 채운다. 중첩 객체를 복사해 돌려준다(원본·`EMPTY_RC_IDENTITY`를 오염시키지 않는다).
 * JSON 왕복을 거친 부분 값(예: 일부 칸만 있는 party)도 칸마다 빈 값으로 보정한다.
 */
export function rcIdentityOf(raw: Partial<RelatedCorpIdentity> | undefined | null): RelatedCorpIdentity {
  const r = raw ?? {};
  const parties: Record<string, RcPartyIdentity> = {};
  for (const [k, v] of Object.entries(r.parties ?? {})) parties[k] = { ...EMPTY_RC_PARTY, ...(v ?? {}) };
  const partners: Record<string, RcPartnerIdentity> = {};
  for (const [k, v] of Object.entries(r.partners ?? {})) partners[k] = { ...EMPTY_RC_PARTNER, ...(v ?? {}) };
  return { ...EMPTY_RC_IDENTITY, ...r, parties, partners, statement: { ...EMPTY_RC_STATEMENT, ...(r.statement ?? {}) } };
}

/** 모든 칸이 비었는지 — 비었으면 이관 항목에 싣지 않고 파생 모델도 입력이 없는 것으로 본다 */
export function isRcIdentityEmpty(raw: Partial<RelatedCorpIdentity> | undefined | null): boolean {
  const { parties, partners, statement, ...rest } = rcIdentityOf(raw);
  const blank = (v: string) => v.trim() === "";
  return (
    Object.values(rest).every((v) => blank(String(v))) &&
    Object.values(statement).every(blank) &&
    Object.values(parties).every((p) => Object.values(p).every(blank)) &&
    Object.values(partners).every((p) => Object.values(p).every(blank))
  );
}

/** 서식에 적는 값 — 앞뒤 공백을 떼고, 빈 값은 undefined(서식 칸은 빈칸) */
export const rcIdText = (v: string | undefined): string | undefined => {
  const t = (v ?? "").trim();
  return t === "" ? undefined : t;
};

/**
 * 본표 ⑪·부표1 ⑤ 법인구분(작성방법 5) — 중소·중견은 기업규모 입력에서 자동(`small`→중소 · `medium`→중견), 일반 규모는 입력(상호/일반), 비우면 "".
 * 일반 규모에 「일반」을 자동으로 채우지 않는다(Q-12).
 */
export function rcCorpKindOf(size: "small" | "medium" | "large" | undefined, large: RcLargeCorpKind | undefined): BoCorpKind {
  if (size === "small") return "sme";
  if (size === "medium") return "midsize";
  if (size !== "large") return "";
  return large === "mutual" ? "mutual" : large === "general" ? "general" : "";
}
