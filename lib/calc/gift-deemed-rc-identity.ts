/**
 * 별지 제10호의3서식 표시 전용 입력(`RelatedCorpIdentity`)을 파생 모델에 꽂는 헬퍼 — 번호·관계 라벨 조회, 본표 인적사항 모음, 부표5 ①②④⑤ 판정.
 * 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` §2 Q-9·Q-11·Q-12·Q-13. 입력 모델·키 규칙: `lib/tax-engine/gift-deemed/related-corp-identity.ts`.
 *
 * - 입력은 **채우기만** 한다. 빈 입력을 다른 값으로 되메우지 않고(자동 안분 fallback 금지), 엔진이 낸 판정(㉢ 지배주주 · 대표증여자 · 증여의제이익)을 덮어쓰지 않는다.
 * - 입력이 하나도 없으면(`rcActiveIdentity` → undefined) 호출처는 이 파일을 거치지 않아 PR-3까지의 출력과 byte 동일하다.
 */
import { parseAmount } from "@/lib/calc/number-parse";
import type { BoCorpKind } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import type { RcFormEcho } from "@/lib/tax-engine/gift-deemed/related-corp-form-types";
import type { RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";
import type { RcDonor } from "@/lib/calc/gift-deemed-rc-besshi-schedule4";
import { isRcIdentityEmpty, rcCorpKindOf, rcIdentityOf, rcIdText } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RcSpecialRelation, RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";

type SpecialRelation = Exclude<RcSpecialRelation, "">;

/** 입력이 하나라도 있으면 정규화해 돌려주고, 없으면 undefined(= PR-3까지와 같은 출력) */
export function rcActiveIdentity(raw: Partial<RelatedCorpIdentity> | null | undefined): RelatedCorpIdentity | undefined {
  return isRcIdentityEmpty(raw) ? undefined : rcIdentityOf(raw);
}

/** 부표2·3 번호·관계 라벨 조회 — 키는 주주·법인 key(`related-corp-identity.ts` 머리) */
export interface RcIdLookup {
  idNo(key: string): string | undefined;
  relationLabel(key: string): string | undefined;
}

export const rcIdLookup = (id: RelatedCorpIdentity): RcIdLookup => ({
  idNo: (key) => rcIdText(id.parties[key]?.idNo),
  relationLabel: (key) => rcIdText(id.parties[key]?.relationLabel),
});

/** 부표1 ④ 개시일 — `YYYY-MM-DD` 형식만 인정한다. 형식이 다르면 빈칸(보정·추정 없음) */
export function rcFiscalYearStart(id: RelatedCorpIdentity): string | undefined {
  const v = rcIdText(id.fiscalYearStart);
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined;
}

export const rcPartnerSpecialRelation = (id: RelatedCorpIdentity, key: string): SpecialRelation | undefined => {
  const v = id.partners[key]?.specialRelation;
  return v ? v : undefined;
};

// ── 대표증여자 매출처 ───────────────────────────────────────────────────────

/** 대표증여자(동액이면 전원) 매출처 한 곳의 입력 — `RcDonor.representativeNames`와 같은 순서 */
export interface RcDonorPartner {
  name: string;
  bizNo?: string;
  address?: string;
  phone?: string;
  specialRelation?: SpecialRelation;
}

/** `keys`는 `RcDonor.representativeNames`와 같은 순서의 매출처 key */
export function rcDonorPartners(id: RelatedCorpIdentity, donor: RcDonor, keys: string[]): RcDonorPartner[] {
  return donor.representativeNames.map((name, i): RcDonorPartner => {
    const p = id.partners[keys[i] ?? ""];
    const bizNo = rcIdText(p?.bizNo);
    const address = rcIdText(p?.address);
    const phone = rcIdText(p?.phone);
    const specialRelation = p?.specialRelation || undefined;
    return { name, ...(bizNo ? { bizNo } : {}), ...(address ? { address } : {}), ...(phone ? { phone } : {}), ...(specialRelation ? { specialRelation } : {}) };
  });
}

// ── 본표 인적사항 ───────────────────────────────────────────────────────────

export interface RcMainIdentity {
  /** 본표 ③④⑤ — 선택 수증자의 주주 항목. 수증자를 이름으로 찾을 수 없으면(같은 이름의 수증자가 둘 이상) `ambiguous`이고 칸은 비운다 */
  donee: { key?: string; ambiguous?: true; idNo?: string; email?: string; address?: string; phone?: string };
  /** 본표 ⑥⑦⑧ — 대표증여자(동액이면 전원, 신고인이 선택). ⑥ 이름은 엔진 값, ⑦⑧만 입력. 대표증여자가 없으면(옛 결과) 빈 배열 */
  provider: { name: string; bizNo?: string; address?: string; phone?: string }[];
  /** 본표 ⑨⑩ */
  beneficiary: { name?: string; bizNo?: string };
  /** 본표 ⑪ — 중소·중견은 기업규모, 일반 규모는 입력(상호/일반), 비우면 "" */
  corpKind: BoCorpKind;
  /** 본표 ⑫~⑯ */
  agent: { name?: string; bizNo?: string; mgmtNo?: string; birthDate?: string; phone?: string };
}

const only = <T extends Record<string, string | undefined>>(o: T): Partial<T> =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;

export function rcMainIdentity(
  id: RelatedCorpIdentity,
  echo: RcFormEcho,
  recipient: Pick<RcRecipientBreakdown, "recipientName">,
  partners: RcDonorPartner[],
): RcMainIdentity {
  const sh = echo.shared;
  const matched = (sh.controller?.candidates ?? []).filter((c) => c.isDonee && c.name === recipient.recipientName);
  const person = matched.length === 1 ? id.parties[matched[0].key] : undefined;
  return {
    donee:
      matched.length === 1
        ? { key: matched[0].key, ...only({ idNo: rcIdText(person?.idNo), email: rcIdText(person?.email), address: rcIdText(person?.address), phone: rcIdText(person?.phone) }) }
        : matched.length > 1
          ? { ambiguous: true }
          : {},
    provider: partners.map((p) => ({ name: p.name, ...only({ bizNo: p.bizNo, address: p.address, phone: p.phone }) })),
    beneficiary: only({ name: rcIdText(id.beneficiaryName), bizNo: rcIdText(id.beneficiaryBizNo) }),
    corpKind: rcCorpKindOf(sh.enterpriseSize, id.largeCorpKind),
    agent: only({
      name: rcIdText(id.agentName),
      bizNo: rcIdText(id.agentBizNo),
      mgmtNo: rcIdText(id.agentMgmtNo),
      birthDate: rcIdText(id.agentBirthDate),
      phone: rcIdText(id.agentPhone),
    }),
  };
}

// ── 부표5 가 ①②④⑤ (Q-13) ───────────────────────────────────────────────────

/** 입력 금액 — 빈 문자열이면 undefined(입력 안 함). 0은 입력한 0이다 */
export const rcAmountOf = (v: string | undefined): number | undefined => ((v ?? "").trim() === "" ? undefined : parseAmount(v));

/**
 * 부표5 가 ①②④⑤ — 입력한 칸만 채운다. ① 영업손익 ± ② 세무조정 = ③, ④ 산출세액 − ⑤ 공제·감면 = ⑥을 입력이 모두 있을 때만 확인하고,
 * 맞지 않으면 `incomeMismatch`·`taxMismatch`로 **안내만** 한다(차단·자동 정정 없음). ③·⑥은 엔진 입력값(`engine`) 그대로이고 입력으로 덮어쓰지 않는다.
 * ① 확인은 ①·②(+)·②(−)가 모두 입력된 때 — 한 칸이라도 비면 «없음(0)»으로 가정하지 않고 확인하지 않는다(역산·추정 금지).
 */
export interface RcS5Statement {
  operatingIncome?: number;
  adjustPlus?: number;
  adjustMinus?: number;
  taxComputed?: number;
  taxCredits?: number;
  /** ① + ②(+) − ②(−) ≠ ③ — expected = ①+(+)−(−), engine = ③ */
  incomeMismatch?: { expected: number; engine: number };
  /** ④ − ⑤ ≠ ⑥ — expected = ④−⑤, engine = ⑥ */
  taxMismatch?: { expected: number; engine: number };
}

export function rcStatement(id: RelatedCorpIdentity, engineThree: number, engineSix: number): RcS5Statement | undefined {
  const st = id.statement;
  const op = rcAmountOf(st.operatingIncome);
  const plus = rcAmountOf(st.adjustPlus);
  const minus = rcAmountOf(st.adjustMinus);
  const taxC = rcAmountOf(st.taxComputed);
  const cred = rcAmountOf(st.taxCredits);
  if ([op, plus, minus, taxC, cred].every((x) => x === undefined)) return undefined;
  const expectedIncome = op !== undefined && plus !== undefined && minus !== undefined ? op + plus - minus : undefined;
  const expectedTax = taxC !== undefined && cred !== undefined ? taxC - cred : undefined;
  return {
    ...(op !== undefined ? { operatingIncome: op } : {}),
    ...(plus !== undefined ? { adjustPlus: plus } : {}),
    ...(minus !== undefined ? { adjustMinus: minus } : {}),
    ...(taxC !== undefined ? { taxComputed: taxC } : {}),
    ...(cred !== undefined ? { taxCredits: cred } : {}),
    ...(expectedIncome !== undefined && expectedIncome !== engineThree ? { incomeMismatch: { expected: expectedIncome, engine: engineThree } } : {}),
    ...(expectedTax !== undefined && expectedTax !== engineSix ? { taxMismatch: { expected: expectedTax, engine: engineSix } } : {}),
  };
}
