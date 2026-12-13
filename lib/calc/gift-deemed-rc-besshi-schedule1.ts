/**
 * 별지 제10호의3서식 **부표1**(수증자 등 및 과세가액 계산명세서(Ⅰ)) 파생 — 표시 전용 · 화면·PDF 공용 단일 출처.
 * 계획서 `gift-related-corp-45-3-besshi10-3.plan.md` 부록 A §A-2 · §B-4 · §2 Q-9 · §5 V-10·V-12.
 *
 * - 엔진 echo(`RcFormShared.controller`)와 수증자 1명의 출자관계(`relations`)를 읽기만 한다. 판정·세액은 다시 계산하지 않는다.
 * - **입력이 없는 칸은 값을 만들지 않고 `undefined`(빈칸)로 둔다** — 최대주주등 포함 여부·관계 라벨·법인명·사업자등록번호·소재지·사업연도 개시일·특수관계유형은
 *   표시 전용 선택 입력(`RelatedCorpIdentity`, PR-4)이다. 입력하면 칸을 채우고(`identity` 인자), 개시일을 종료일−12개월로 되메우거나 ㉢을 다른 값으로 대체하지 않는다
 *   (자동 안분·대체 fallback 금지). 어느 칸이 «입력 없음»으로 비었는지는 `missingInputs`가 낸다 — 해당 종류의 칸이 전부 채워지면 사라진다.
 * - ㉠ 「최대주주등 포함」(Q-9): 응답이 하나도 없으면 `maxHolders`가 없고(후보 전체 — PR-3와 같다), 일부만 응답하면 `partial` — «포함»으로 답한 행만 보이고 ⑨ 계는 만들지 않는다
 *   (미응답 행이 계에 들어갈지 모르므로 부분 합계는 거짓). 전원 응답이면 `complete` — «포함» 행의 ⑨ 합이 계다.
 * - ㉢ 지배주주 = 엔진 판정(`RcControllerEcho.statutoryName`). 동률이면 `name`이 없고 `text`가 판정 불가 문구다(상증칙 §10의7 위임 순서를 이 엔진은 적용하지 않는다).
 *   영 §34의3①2호 단서(가목·나목)는 엔진이 적용하지 않으므로(입력에 «최대주주등»이 없다) 2호 경로면 `provisoNote`를 낸다 — 표시값이고 세액에는 쓰이지 않는다.
 */
import { cellOf, cellOfFrac, sumFracs } from "@/lib/calc/gift-deemed-rc-pct";
import type { RcDonorPartner } from "@/lib/calc/gift-deemed-rc-identity";
import { rcFiscalYearStart } from "@/lib/calc/gift-deemed-rc-identity";
import { rcCorpKindOf, rcIdText } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { RcSpecialRelation, RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import type { BoCorpKind } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import type { RcPctCell } from "@/lib/calc/gift-deemed-rc-pct";
import type { RcDonor } from "@/lib/calc/gift-deemed-rc-besshi-schedule4";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import type { RcControllerEcho, RcControllerRoute, RcFormEcho } from "@/lib/tax-engine/gift-deemed/related-corp-form-types";
import type { RcRecipientBreakdown } from "@/lib/tax-engine/gift-deemed/types";

/** 입력이 없어 비워 둔 칸의 종류 — PR-4(표시 전용 입력)가 채우면 사라진다 */
export type RcMissingInput =
  /** ㉠ 최대주주등 포함 여부(표 구성·계 ⑨) */
  | "max_holder_flag"
  /** ⑧·⑲ 관계(본인·처·자 등) */
  | "relation_label"
  /** ①·⑪·㉔ 법인명 중 입력으로만 아는 것(수혜법인·대표증여자) · ③ 소재지 */
  | "corp_identity"
  /** ②·⑦·⑭·㉕ 주민등록번호·사업자등록번호 */
  | "business_number"
  /** ④ 사업연도 개시일 */
  | "fiscal_year_start"
  /** ㉖ 특수관계유형(영 §2의2①3~8호) */
  | "donor_type";

/** ㉠ 최대주주등 행 후보 — 수혜법인 직접 주주 전원(입력 순서). «최대주주등 포함» 구분이 없어 전원을 후보로 낸다 */
export interface RcS1Holder {
  name: string;
  isCorporate: boolean;
  groupRole: "self" | "relative" | "other";
  /** ⑨ 지분율 */
  ratio: RcPctCell;
  /** ⑩ 최대주주 ○ — 직접지분율이 가장 큰 주주(동률이면 전부) */
  isMax: boolean;
  /** ⑦ 주민등록번호(사업자등록번호) — 표시 전용 입력이 있을 때만 */
  idNo?: string;
  /** ⑧ 관계 라벨 — 표시 전용 입력이 있을 때만 */
  relationLabel?: string;
  /** ㉠ 「최대주주등 포함」 응답 — 응답이 있을 때만(true=포함 · false=포함 안 함 · 없음=미응답) */
  included?: boolean;
}

/** ㉠ 최대주주등 표 — 「최대주주등 포함」 응답이 하나라도 있을 때만 */
export interface RcS1MaxHolders {
  /** complete=전원 응답 · partial=일부만 응답(⑨ 계 없음) */
  status: "complete" | "partial";
  /** 「포함」으로 답한 행(입력 순서) — `holders`의 같은 객체 */
  rows: RcS1Holder[];
  /** ⑨ 계 — complete일 때만 */
  total?: RcPctCell;
  /** 아직 응답하지 않은 후보 수 */
  undecided: number;
}

export interface RcS1IndirectRow {
  personName: string;
  /** ⑭ 주민등록번호 — 표시 전용 입력이 있을 때만 */
  idNo?: string;
  /** ⑮ 지분율 — 부표2 없이 적는 경우(법인주주가 하나이고 그 주주가 개인뿐)에만. 부표2를 쓰면 비운다(책자 사례 1) */
  stake?: RcPctCell;
  /** ⑯ 간접보유비율 — 각 주주의 모든 간접출자관계 합(영 §34의3②). 안전정수를 넘으면 없음 */
  indirect?: RcPctCell;
}

/** ㉡ 간접보유비율(⑩이 법인인 경우) */
export interface RcS1Indirect {
  /** ⑩ 최대주주가 법인이다 — 아니면 ㉡은 비운다(책자 사례 2) */
  applicable: boolean;
  /** 부표2를 작성한다 — ⑮는 비우고 ⑯만 합계로 적는다 */
  needsSchedule2: boolean;
  /** ⑪ 간접출자법인 — 최대주주 법인(동률이면 첫째) */
  corpName?: string;
  /** ⑪ 사업자등록번호 — 표시 전용 입력이 있을 때만 */
  corpBizNo?: string;
  /** ⑫ 수혜법인 등 지분율 */
  corpStake?: RcPctCell;
  rows: RcS1IndirectRow[];
}

/** ㉢ 지배주주 */
export interface RcS1Controller {
  /** 엔진이 판정한 지배주주 — 동률·판정 대상 없음이면 없음(빈칸) */
  name?: string;
  /** 동률이라 판정 불가 */
  tied: boolean;
  /** 엔진 판정 문구 그대로(동률이면 판정 불가 안내) */
  text: string;
  route: RcControllerRoute;
  /** 영 §34의3①2호 단서(가목·나목) 미적용 안내 — 2호 경로일 때만. 표시값이며 세액에는 쓰이지 않는다 */
  provisoNote?: string;
}

/** 다. 지배주주와 그 친족 1명 */
export interface RcS1Donee {
  name: string;
  /** 엔진이 정한 지배주주(㉢) — 서식 첫 줄 «지배주주» */
  isController: boolean;
  groupRole: "self" | "relative";
  /** ⑱ 주민등록번호 — 표시 전용 입력이 있을 때만 */
  idNo?: string;
  /** ⑲ 관계 라벨 — 표시 전용 입력이 있을 때만(첫 줄 «지배주주»는 서식 고정이라 UI가 쓰지 않는다) */
  relationLabel?: string;
  /** ⑳ 직접지분율 — 0이면 빈칸(undefined) */
  direct?: RcPctCell;
  /** ㉑ 간접지분율(⑱ 간접출자법인 경유분) — 0이면 빈칸(undefined) */
  indirect?: RcPctCell;
  /** ㉒ 지분율 합계 — 안전정수를 넘으면 없음 */
  total?: RcPctCell;
  /** ㉓ 수증자 해당 여부(㉒ > 3%(중소·중견 10%)) — 엔진 수증자 술어 그대로 */
  isDonee: boolean;
}

/** 라. 지배주주 등과 특수관계법인 및 증여자 해당 여부 */
export interface RcS1Donor {
  /** ㉔ 대표증여자 법인명 — 없으면(옛 결과 등) 빈 배열. 「○○ 외 n」 표기 후보는 `labels` */
  names: string[];
  labels: string[];
  /** 동액이라 하나로 정해지지 않는다 — 신고인이 선택 */
  tied: boolean;
  /** ㉗ 수혜법인의 매출액(라-1의 ④ 소계) */
  relatedSales: number;
  /** ㉘ 제외매출액(라-1의 ⑤ 소계) — 계산 가능한 구간에서는 항상 0이라 서식은 빈칸 */
  excludedSales: 0;
  /** ㉙ 과세제외매출액(라-1의 ⑥ 소계) */
  taxableExcludedSales: number;
  /** ㉚ 특수관계법인거래비율(라-1의 ⑬) — 분모가 0 이하이면 빈칸 */
  tradeRatio: RcPctCell;
  /** ㉛ 과세요건 해당 — 이 서식이 만들어지는 건 과세요건을 충족한 경우뿐이다(엔진 echo 조건) */
  requirementMet: true;
  /** ㉕ 사업자등록번호·㉖ 유형 — `names`와 같은 순서(동액이면 신고인이 선택). 표시 전용 입력이 있을 때만 */
  partners?: { name: string; bizNo?: string; specialRelation?: Exclude<RcSpecialRelation, "">; }[];
}

export interface RcSchedule1Model {
  /** 가. ④ 사업연도 종료일 */
  fiscalYearEnd?: string;
  /** 가. ④ 사업연도 개시일 — 표시 전용 입력이 있을 때만. 비우면 「~ 종료일」만 적는다(종료일−12개월로 되메우지 않는다) */
  fiscalYearStart?: string;
  /** 가. ①②③ 수혜법인 — 표시 전용 입력이 있을 때만 */
  beneficiary?: { name?: string; bizNo?: string; address?: string };
  /** ⑤ 법인구분 — 중소·중견은 기업규모에서 자동, 일반 규모는 입력(상호/일반). 표시 전용 입력이 있고 고른 값이 있을 때만 */
  corpKind?: BoCorpKind;
  enterpriseSize: RcFormEcho["shared"]["enterpriseSize"];
  /** 나 ㉠ 후보(⑥⑨⑩) — 수혜법인 직접 주주 전원 */
  holders: RcS1Holder[];
  /** ㉠ 「최대주주등 포함」 응답이 있을 때만 — 없으면 `holders` 전체가 후보 표다(PR-3와 같다) */
  maxHolders?: RcS1MaxHolders;
  indirect: RcS1Indirect;
  controller: RcS1Controller;
  /** 다 한계보유비율 % — 3(일반) · 10(중소·중견) */
  thresholdPct: 3 | 10;
  donees: RcS1Donee[];
  donor: RcS1Donor;
  /** 입력이 없어 빈칸인 칸 종류 */
  missingInputs: RcMissingInput[];
}

/** 영 §34의3①2호 단서 미적용 안내 — 가목·나목 verbatim 요지(현행 시행 2026.10.1.) */
const PROVISO_NOTE =
  `${GIFT.RELATED_CORP_SEC1}2호 단서(가목·나목)는 「해당 법인의 주주등이면서 그 법인의 최대주주등에 해당하지 아니한 자」를 지배주주 후보에서 제외하는데, ` +
  "입력에 «최대주주등» 구분이 없어 이 판정(㉢)에는 적용하지 않았습니다 — 해당하는 사람이 있으면 ㉢이 달라질 수 있습니다(표시값이며 세액 계산에는 쓰이지 않습니다).";

const MISSING: RcMissingInput[] = ["max_holder_flag", "relation_label", "corp_identity", "business_number", "fiscal_year_start", "donor_type"];

const nonZero = (r: { numer: number; denom: number } | undefined): RcPctCell | undefined =>
  r && r.numer > 0 ? cellOfFrac(r) : undefined;

function controllerModel(ctrl: RcControllerEcho): RcS1Controller {
  const keyed = ctrl.statutoryKey ? ctrl.candidates.find((c) => c.key === ctrl.statutoryKey) : undefined;
  return {
    ...(keyed ? { name: keyed.name } : {}),
    tied: ctrl.statutoryRoute === "tie",
    text: ctrl.statutoryName,
    route: ctrl.statutoryRoute,
    ...(ctrl.statutoryRoute === "clause2" ? { provisoNote: PROVISO_NOTE } : {}),
  };
}

/** 부표1 — 수증자 1명 기준(라 ㉙는 수혜법인 공통). `controller` echo가 없으면(옛 결과) undefined. `identity`는 표시 전용 입력(없으면 PR-3까지와 같은 출력) */
export function rcBesshiSchedule1(
  echo: RcFormEcho,
  recipient: RcRecipientBreakdown,
  donor: RcDonor | undefined,
  needsSchedule2: boolean,
  identity?: RelatedCorpIdentity,
  /** 대표증여자 매출처 입력(`RcDonor.representativeNames`와 같은 순서) — identity가 있을 때만 */
  donorPartners?: RcDonorPartner[],
): RcSchedule1Model | undefined {
  const sh = echo.shared;
  const ctrl = sh.controller;
  const rel0 = recipient.relations?.[0];
  if (!ctrl || !rel0) return undefined;
  const party = (key: string) => identity?.parties[key];

  const holders = ctrl.candidates.map((c): RcS1Holder => {
    const idNo = rcIdText(party(c.key)?.idNo);
    const relationLabel = rcIdText(party(c.key)?.relationLabel);
    const flag = party(c.key)?.maxHolder;
    return {
      name: c.name,
      isCorporate: c.isCorporate,
      groupRole: c.relationRaw,
      ratio: cellOfFrac(c.direct),
      isMax: c.isMax,
      ...(idNo ? { idNo } : {}),
      ...(relationLabel ? { relationLabel } : {}),
      ...(flag ? { included: flag === "yes" } : {}),
    };
  });
  // ㉠ 「최대주주등 포함」 응답 — 하나라도 있을 때만 표를 가른다. 전원 응답이어야 ⑨ 계를 낸다(부분 합계 금지)
  const answered = holders.filter((h) => h.included !== undefined);
  const maxHolders: RcS1MaxHolders | undefined =
    answered.length === 0
      ? undefined
      : (() => {
          const rows = holders.filter((h) => h.included === true);
          const complete = answered.length === holders.length;
          const sum = sumFracs(
            ctrl.candidates.filter((_, i) => holders[i].included === true).map((c) => c.direct),
          );
          return { status: complete ? "complete" : "partial", rows, undecided: holders.length - answered.length, ...(complete ? { total: cellOf(sum.numer, sum.denom) } : {}) };
        })();
  /** 서식 ㉠에 실제로 적히는 행 — 응답이 없으면 후보 전체(PR-3 표시), 있으면 「포함」 행 */
  const shownHolders = maxHolders ? maxHolders.rows : holders;

  const topCorp = ctrl.candidates.find((c) => c.isMax && c.isCorporate);
  const topNode = topCorp ? sh.ownership?.nodes.find((n) => n.key === topCorp.key && n.stake !== undefined) : undefined;
  const corpBizNo = topCorp ? rcIdText(party(topCorp.key)?.idNo) : undefined;
  const indirect: RcS1Indirect = {
    applicable: topCorp !== undefined,
    needsSchedule2,
    ...(topCorp ? { corpName: topCorp.name, corpStake: cellOfFrac(topCorp.direct) } : {}),
    ...(corpBizNo ? { corpBizNo } : {}),
    rows: topCorp
      ? ctrl.candidates
          .filter((c) => !c.isCorporate && (c.rulingIndirect === undefined || c.rulingIndirect.numer > 0))
          .map((c): RcS1IndirectRow => {
            const stake = !needsSchedule2 ? topNode?.owners.find((o) => o.key === c.key)?.ratio : undefined;
            const idNo = rcIdText(party(c.key)?.idNo);
            return {
              personName: c.name,
              ...(idNo ? { idNo } : {}),
              ...(stake ? { stake: cellOfFrac(stake) } : {}),
              ...(c.rulingIndirect ? { indirect: cellOfFrac(c.rulingIndirect) } : {}),
            };
          })
      : [],
  };

  const donees = ctrl.candidates
    .filter((c) => !c.isCorporate && (c.relationRaw === "self" || c.relationRaw === "relative"))
    .map((c): RcS1Donee => {
      const direct = nonZero(c.direct);
      const indirectCell = nonZero(c.recipientIndirect);
      const idNo = rcIdText(party(c.key)?.idNo);
      const relationLabel = rcIdText(party(c.key)?.relationLabel);
      return {
        name: c.name,
        isController: ctrl.statutoryKey === c.key,
        groupRole: c.relationRaw as "self" | "relative",
        ...(idNo ? { idNo } : {}),
        ...(relationLabel ? { relationLabel } : {}),
        ...(direct ? { direct } : {}),
        ...(indirectCell ? { indirect: indirectCell } : {}),
        ...(c.total ? { total: cellOfFrac(c.total) } : {}),
        isDonee: c.isDonee,
      };
    })
    // 첫 줄은 «지배주주»(서식 고정) — 엔진이 정한 지배주주를 앞세우고 나머지는 입력 순서
    .sort((a, b) => Number(b.isController) - Number(a.isController));

  // ㉚ 특수관계법인거래비율(라-1 ⑬) = (④ 소계 − ⑥ 소계) ÷ (⑫ − ⑥ 소계)
  const excludedTaxable = rel0.commonExclusion;
  const denom = sh.totalSales - excludedTaxable;

  const start = identity ? rcFiscalYearStart(identity) : undefined;
  const beneficiary = identity
    ? {
        ...(rcIdText(identity.beneficiaryName) ? { name: rcIdText(identity.beneficiaryName) } : {}),
        ...(rcIdText(identity.beneficiaryBizNo) ? { bizNo: rcIdText(identity.beneficiaryBizNo) } : {}),
        ...(rcIdText(identity.beneficiaryAddress) ? { address: rcIdText(identity.beneficiaryAddress) } : {}),
      }
    : {};
  const corpKind = identity ? rcCorpKindOf(sh.enterpriseSize, identity.largeCorpKind) : "";
  const partners = donorPartners?.map((p) => ({ name: p.name, ...(p.bizNo ? { bizNo: p.bizNo } : {}), ...(p.specialRelation ? { specialRelation: p.specialRelation } : {}) }));

  // 입력이 채운 종류는 빠진다 — 해당 종류의 칸(서식에 실제로 적히는 행 기준)이 전부 채워졌을 때만
  const filled = (v: unknown) => v !== undefined && v !== "";
  const done: Record<RcMissingInput, boolean> = {
    max_holder_flag: maxHolders?.status === "complete",
    relation_label: shownHolders.every((h) => filled(h.relationLabel)) && donees.filter((d) => !d.isController).every((d) => filled(d.relationLabel)),
    corp_identity: filled(beneficiary.name) && filled(beneficiary.address),
    business_number:
      filled(beneficiary.bizNo) &&
      shownHolders.every((h) => filled(h.idNo)) &&
      (!indirect.applicable || filled(indirect.corpBizNo)) &&
      (needsSchedule2 || indirect.rows.every((r) => filled(r.idNo))) &&
      donees.every((d) => filled(d.idNo)) &&
      (partners?.some((p) => filled(p.bizNo)) ?? false),
    fiscal_year_start: filled(start),
    donor_type: partners?.some((p) => filled(p.specialRelation)) ?? false,
  };
  const missingInputs = identity ? MISSING.filter((k) => !done[k]) : [...MISSING];

  return {
    ...(sh.fiscalYearEndDate ? { fiscalYearEnd: sh.fiscalYearEndDate } : {}),
    ...(start ? { fiscalYearStart: start } : {}),
    ...(Object.keys(beneficiary).length > 0 ? { beneficiary } : {}),
    ...(corpKind ? { corpKind } : {}),
    enterpriseSize: sh.enterpriseSize,
    holders,
    ...(maxHolders ? { maxHolders } : {}),
    indirect,
    controller: controllerModel(ctrl),
    thresholdPct: sh.enterpriseSize === "large" ? 3 : 10,
    donees,
    donor: {
      names: donor?.representativeNames ?? [],
      labels: donor?.labels ?? [],
      tied: donor?.tied ?? false,
      relatedSales: sh.relatedSales,
      excludedSales: 0,
      taxableExcludedSales: excludedTaxable,
      tradeRatio: denom > 0 ? cellOf(BigInt(sh.relatedSales - excludedTaxable), BigInt(denom)) : { pct2: "" },
      requirementMet: true,
      ...(partners ? { partners } : {}),
    },
    missingInputs,
  };
}
