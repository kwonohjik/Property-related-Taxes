/**
 * 영리법인 유증 — 주주의 지분상당액 납부의무자와 근거 조문의 시기 구분 (상속개시일 기준, 경계일 포함).
 *
 * | 상속개시일 | 납부의무자 | 근거 |
 * |---|---|---|
 * | ~2013.12.31. | 없음 — 영리법인의 상속세를 면제할 뿐이다 | 구 상증법 §3① 단서 |
 * | 2014.1.1.~2025.12.31. | 상속인과 그 직계비속 | 구 §3① 단서(~2015.12.31.) → §3의2②(2016.1.1.~) |
 * | 2026.1.1.~ | 위 + 상속인의 배우자 · 직계비속의 배우자 | §3의2② |
 *
 * 엔진(⑪ 계산)·⑧·단계 진행·⑫·주주 선택지·결과 표기가 모두 이 표를 쓴다.
 */

import { isForProfitCorporate } from "./inheritance-gift-common";
import { statutoryHeirIds } from "./inheritance-legal-share";
import { EXEMPTION, INH } from "./legal-codes";
import type { Heir, ShareholderInfo } from "./types/inheritance-gift.types";

type ShareholderRelation = ShareholderInfo["relation"];

/** 별지 제9호서식 부표 5 ⑦ 구분 */
export const SHAREHOLDER_RELATION_LABEL: Record<ShareholderRelation, string> = {
  heir: "상속인",
  heir_spouse: "상속인의 배우자",
  lineal_descendant_of_heir: "상속인의 직계비속",
  spouse_of_lineal_descendant: "직계비속의 배우자",
};

export interface CorporateShareholderEra {
  /** 적용 시작 상속개시일 (빈 문자열 = 그 전 전부) */
  from: string;
  /** 지분상당액 납부의무자 */
  payers: readonly ShareholderRelation[];
  /** 면제·납부의무 근거 */
  law: string;
  /** 상속인별 납부비율(⑤ 면제세액 산정) 조문 */
  ratioDecree?: string;
  /** 지분상당액 계산식 조문 */
  formulaDecree?: string;
  /** 계산식의 적용 시작일이 `from`보다 늦을 때 그 날짜 */
  formulaFrom?: string;
  lawAddenda?: string;
  formulaAddenda?: string;
}

const HEIR_AND_DESCENDANT: readonly ShareholderRelation[] = ["heir", "lineal_descendant_of_heir"];

/** 최근 순 */
export const CORPORATE_SHAREHOLDER_ERAS: readonly CorporateShareholderEra[] = [
  {
    from: "2026-01-01",
    payers: ["heir", "heir_spouse", "lineal_descendant_of_heir", "spouse_of_lineal_descendant"],
    law: INH.TAXPAYER_CORPORATE_SHAREHOLDER,
    ratioDecree: INH.TAXPAYER_SHARE_RATIO,
    formulaDecree: EXEMPTION.CORPORATE_SHARE_FORMULA,
    formulaFrom: "2026-02-27",
    lawAddenda: EXEMPTION.CORPORATE_SHAREHOLDER_ADDENDA_2026,
    formulaAddenda: EXEMPTION.CORPORATE_SHARE_FORMULA_ADDENDA_2026,
  },
  {
    from: "2016-02-05",
    payers: HEIR_AND_DESCENDANT,
    law: INH.TAXPAYER_CORPORATE_SHAREHOLDER,
    ratioDecree: INH.TAXPAYER_SHARE_RATIO,
    formulaDecree: EXEMPTION.CORPORATE_SHARE_FORMULA,
  },
  {
    from: "2016-01-01",
    payers: HEIR_AND_DESCENDANT,
    law: INH.TAXPAYER_CORPORATE_SHAREHOLDER,
    ratioDecree: EXEMPTION.CORPORATE_RATIO_LEGACY,
    formulaDecree: EXEMPTION.CORPORATE_SHARE_FORMULA_LEGACY,
  },
  {
    from: "2014-01-01",
    payers: HEIR_AND_DESCENDANT,
    law: EXEMPTION.CORPORATE_BEQUEST_LEGACY,
    ratioDecree: EXEMPTION.CORPORATE_RATIO_LEGACY,
    formulaDecree: EXEMPTION.CORPORATE_SHARE_FORMULA_LEGACY,
    formulaFrom: "2014-02-21",
    lawAddenda: EXEMPTION.CORPORATE_SHAREHOLDER_ADDENDA_2014,
    formulaAddenda: EXEMPTION.CORPORATE_SHARE_FORMULA_ADDENDA_2014,
  },
  { from: "", payers: [], law: EXEMPTION.CORPORATE_BEQUEST_LEGACY },
];

/** 상속개시일의 시기 행 — 날짜가 없으면 현행 */
export function corporateShareholderEra(deathDate?: string): CorporateShareholderEra {
  const current = CORPORATE_SHAREHOLDER_ERAS[0];
  if (!deathDate) return current;
  return CORPORATE_SHAREHOLDER_ERAS.find((e) => deathDate >= e.from) ?? current;
}

/**
 * 화면·PDF의 영리법인 **면제** 근거 표기 — 「§3의2①」 또는 「구 §3① 단서」.
 *   2016.1.1. 이후 영리법인을 납부의무자에서 빼는 문언은 §3의2①(「영리법인은 제외한다」)이고,
 *   표의 `law`(§3의2②)는 주주 지분상당액 납부의무 조문이라 면제 표기에 쓰지 않는다.
 */
export function corporateExemptionArticleLabel(deathDate?: string): string {
  const { law } = corporateShareholderEra(deathDate);
  const clause = law === EXEMPTION.CORPORATE_BEQUEST_LEGACY ? law : INH.TAXPAYER_SHARE;
  return clause.replace("상증법 ", "");
}

/** 계산 단계 lawRef·적용 법령 — 2016.1.1. 이후 개시분은 납부의무 조문 전체(§3의2) */
export function corporateExemptionLawRef(deathDate?: string): string {
  const { law } = corporateShareholderEra(deathDate);
  return law === EXEMPTION.CORPORATE_BEQUEST_LEGACY ? law : INH.TAXPAYER;
}

/** 화면·PDF에서 지분상당액 납부의무자를 부르는 말 — 배우자 2종이 들어오는 시기만 덧붙인다 */
export function corporateShareholderPayersPhrase(deathDate?: string): string {
  return corporateShareholderEra(deathDate).payers.includes("heir_spouse")
    ? "상속인·직계비속과 그 배우자"
    : "상속인·직계비속";
}

/** "2014-01-01" → "2014.1.1." */
function dotDate(iso: string): string {
  return `${iso.split("-").map(Number).join(".")}.`;
}

export interface CorporateShareholderEraIssue {
  heirIndex: number;
  shareholderIndex: number;
  message: string;
}

/**
 * 영리법인 주주 중 그 상속개시일에 납부의무가 없는 첫 주주 — ⑧·단계 진행·⑫가 같은 술어를 쓴다.
 *   비영리로 바꾼 법인은 보지 않는다(주주 칸이 화면에 없어 지울 수 없다).
 *   유증이 있는지도 보지 않는다(1단계에서는 재산을 아직 모른다) — 사전증여만 받은 영리법인도 막는다.
 */
export function corporateShareholderEraIssue(
  heirs: readonly Pick<Heir, "relation" | "isForProfit" | "name" | "shareholders">[],
  deathDate: string | undefined,
): CorporateShareholderEraIssue | null {
  const era = corporateShareholderEra(deathDate);
  for (const [heirIndex, heir] of heirs.entries()) {
    if (!isForProfitCorporate(heir)) continue;
    const shareholders = heir.shareholders ?? [];
    const shareholderIndex = shareholders.findIndex((s) => !era.payers.includes(s.relation));
    if (shareholderIndex < 0) continue;
    const corporateName = heir.name?.trim() || "영리법인";
    if (era.payers.length === 0) {
      return {
        heirIndex,
        shareholderIndex,
        message:
          `2013.12.31. 이전에 개시된 상속은 영리법인이 유증받은 재산의 상속세를 면제할 뿐 주주인 상속인 등의 납부의무가 없습니다` +
          `(${era.law} — 지분상당액은 2014.1.1. 이후 상속개시분부터). 「${corporateName}」의 주주 명세를 지우세요.`,
      };
    }
    const sh = shareholders[shareholderIndex];
    return {
      heirIndex,
      shareholderIndex,
      message:
        `「${corporateName}」의 주주 「${sh.name?.trim() || `${shareholderIndex + 1}번째 주주`}」(${SHAREHOLDER_RELATION_LABEL[sh.relation]}): ` +
        `상속인의 배우자·직계비속의 배우자는 2026.1.1. 이후 상속개시분부터 지분상당액을 납부합니다. ` +
        `상속개시일 ${dotDate(deathDate!)}에는 상속인과 그 직계비속만 납부의무자이니(${era.law}) 이 주주를 지우세요.`,
    };
  }
  return null;
}

/**
 * 주주 ⑦ 「입력된 상속인」으로 연결할 수 있는 사람 — 상증법 §2 4호의 상속인(`statutoryHeirIds`: 상속포기자·대습상속인·
 *   자녀 전원의 포기로 상속인이 된 손자녀 포함, 뒤 순위 친족 제외). 화면 선택지와 ⑧·단계 진행·⑫가 같은 술어를 쓴다.
 */
export function corporateShareholderHeirCandidates<T extends Heir>(heirs: readonly T[]): T[] {
  const ids = statutoryHeirIds(heirs);
  return heirs.filter((h) => h.relation !== "corporate" && ids.has(h.id));
}

/**
 * 「상속인」으로 연결(heirRef)했는데 상속인이 아니거나 목록에 없는 첫 주주. 다른 구분(직계비속 등)의 수기 입력은 보지 않는다.
 *   비영리로 바꾼 법인은 보지 않는다(주주 칸이 화면에 없어 고칠 수 없다 — 시기 술어와 같다).
 */
export function corporateShareholderHeirLinkIssue(heirs: readonly Heir[]): CorporateShareholderEraIssue | null {
  const candidates = new Set(corporateShareholderHeirCandidates(heirs).map((h) => h.id));
  for (const [heirIndex, heir] of heirs.entries()) {
    if (!isForProfitCorporate(heir)) continue;
    const shareholders = heir.shareholders ?? [];
    const shareholderIndex = shareholders.findIndex((s) => s.relation === "heir" && s.heirRef && !candidates.has(s.heirRef));
    if (shareholderIndex < 0) continue;
    const sh = shareholders[shareholderIndex];
    const where = `「${heir.name?.trim() || "영리법인"}」의 ${shareholderIndex + 1}번째 주주`;
    const what = heirs.some((h) => h.id === sh.heirRef)
      ? `${where} 「${sh.name?.trim() || "성명 없음"}」은(는) 이 상속의 상속인이 아닙니다(상증법 §2 4호·민법 §1000).`
      : `${where}에 연결한 상속인이 상속인 목록에 없습니다.`;
    return { heirIndex, shareholderIndex, message: `${what} ⑦ 구분을 다시 고르거나 이 주주를 삭제하세요.` };
  }
  return null;
}

/** 주주 명세 입력란 안내 — 현행 시기는 없음 */
export function corporateShareholderEraNotice(deathDate?: string): string | null {
  const { payers } = corporateShareholderEra(deathDate);
  if (payers.length === 0) {
    return "2013.12.31. 이전 상속개시분은 면제만 있고 주주 납부의무가 없어 주주 명세를 적지 않습니다.";
  }
  return payers.includes("heir_spouse")
    ? null
    : "상속인의 배우자·직계비속의 배우자는 2026.1.1. 이후 상속개시분부터 납부의무자입니다.";
}

/**
 * 납부의무(법률)는 시작됐지만 그 몫의 계산식(시행령)은 아직 적용되지 않는 기간의 「확인 필요」 고지 —
 *   2014.1.1.~2.20.(전원) · 2026.1.1.~2.26.(배우자 2종). 해당 금액이 없으면 null.
 */
export function shareholderFormulaGapWarning(
  deathDate: string,
  rows: readonly { relation: ShareholderRelation; paymentAmount: number }[],
): string | null {
  const era = corporateShareholderEra(deathDate);
  if (!era.formulaFrom || deathDate >= era.formulaFrom) return null;
  const before = CORPORATE_SHAREHOLDER_ERAS[CORPORATE_SHAREHOLDER_ERAS.indexOf(era) + 1].payers;
  const amount = rows.reduce((s, r) => (before.includes(r.relation) ? s : s + r.paymentAmount), 0);
  if (amount <= 0) return null;
  return (
    `면제분 납부세액 중 ${amount.toLocaleString("ko-KR")}원은 확인 필요입니다 — 납부의무는 ${era.lawAddenda}에 따라 ${dotDate(era.from)}부터 생겼지만 ` +
    `그 몫의 계산식을 정한 ${era.formulaDecree}의 개정규정은 ${dotDate(era.formulaFrom)} 이후 상속개시분부터 적용됩니다(${era.formulaAddenda}). ` +
    `이 기간의 계산식을 따로 정한 규정이나 직접 다룬 해석례를 찾지 못해 같은 계산식으로 계산했습니다.`
  );
}
