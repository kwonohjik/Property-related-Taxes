"use client";

/**
 * 별지 제10호의4서식 부표 1 「수증자 등 및 과세가액 계산명세서(A)」 〈개정 2018. 3. 19.〉와
 * 부표 2 「수증자 등 및 과세가액 계산명세서(A-1)(수증자 간접보유비율)」 〈신설 2017. 3. 10.〉.
 * 주주 명부로 비율을 계산한 경우(`form.roster`)만 그린다 — 직접 입력한 비율에는 주주 정보가 없다.
 * 인적사항(주민등록번호·사업자등록번호·소재지)·법인명은 입력이 없어 빈칸으로 둔다(출력 후 수기).
 */

import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boCorpKindLabel, boIdText, boIdentityOf } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boIdNo } from "@/lib/calc/gift-deemed-bo-identity";
import { BO_PROVIDER_EXCLUSION_NONE } from "@/lib/calc/gift-deemed-bo-besshi";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import { boNeedsSchedule2 } from "@/lib/calc/gift-deemed-bo-besshi";
import { FilingNotesFrame } from "@/components/calc/results/shared/FilingAnnotationList";

type Detail = NonNullable<DeemedGiftResult["businessOpportunityDetail"]>;
type Form = NonNullable<Detail["form"]>;
type Roster = NonNullable<Form["roster"]>;
type Frac = { numer: number; denom: number };

const CELL = "border border-black p-1 align-middle text-caption";
const TH = `${CELL} text-center font-medium`;
const NUM = `${CELL} text-right font-mono tabular-nums whitespace-nowrap`;
const C = `${CELL} text-center`;
const BOX = "border-2 border-black bg-white dark:bg-white p-3 text-black print:bg-white print:text-black space-y-2";
const MIN_ROWS = 5;

const pct = (r: Frac) => `${(r.denom > 0 ? (r.numer / r.denom) * 100 : 0).toLocaleString("ko-KR", { maximumFractionDigits: 4 })}%`;
const won = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("ko-KR"));
const sum = (fs: Frac[]): Frac =>
  fs.reduce((acc, f) => ({ numer: acc.numer * f.denom + f.numer * acc.denom, denom: acc.denom * f.denom }), { numer: 0, denom: 1 });
const atLeast30 = (f: Frac) => f.denom > 0 && f.numer * 100 >= f.denom * 30;
const padTo = <T,>(rows: T[], min: number): (T | undefined)[] => [...rows, ...Array.from({ length: Math.max(0, min - rows.length) }, () => undefined)];

const REL_TEXT = { self: "지배주주(본인)", relative: "친족", other: "해당 없음" } as const;

function Head({ n, title, sub }: { n: string; title: string; sub?: string }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-micro">
        <span>■ 상속세 및 증여세법 시행규칙 {n}</span>
        <span>(앞쪽)</span>
      </div>
      <h3 className="text-center text-base font-bold">{title}</h3>
      {sub && <p className="text-center text-xs">{sub}</p>}
    </div>
  );
}

export function BoBesshiSchedule1({ detail, form, roster, identity }: { detail: Detail; form: Form; roster: Roster; identity?: BusinessOpportunityIdentity }) {
  const idn = boIdentityOf(identity);
  const T = (v: string) => boIdText(v) || "\u00a0";
  const holders = padTo(roster.holders, 8);
  const persons = [...roster.persons].sort((a, b) => (a.relation === b.relation ? 0 : a.relation === "self" ? -1 : 1));
  const personRows = padTo(persons, MIN_ROWS);
  const direct1 = roster.paths.filter((p) => p.chain.length === 1);
  const st = form.years[0]?.statement;
  const division = detail.profitMode === "division";
  const donee = roster.persons.find((p) => p.id === roster.doneeId);
  return (
    <>
    <div className={BOX} data-testid="bo101">
      <Head n="[별지 제10호의4서식 부표 1] 〈개정 2018. 3. 19.〉" title="수증자 등 및 과세가액 계산명세서(A)" sub="(특수관계법인으로부터 제공받은 사업기회로 발생한 이익의 증여의제 신고용)" />
      <p className="text-xs font-semibold">Ⅰ. 수증자 및 증여자 · 가. 수혜법인</p>
      <table className="w-full border-collapse" aria-label="수혜법인">
        <thead>
          <tr>{["① 법인명", "② 사업자등록번호", "③ 소재지", "④ 사업연도", "⑤ 법인구분"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
        </thead>
        <tbody>
          <tr>
            <td className={C} data-testid="bo101-1">{T(idn.beneficiaryName)}</td>
            <td className={C} data-testid="bo101-2">{T(idn.beneficiaryBizNo)}</td>
            <td className={C} data-testid="bo101-3">{T(idn.beneficiaryAddress)}</td>
            <td className={C} data-testid="bo101-4">{`${form.fiscalYearEndDate.slice(0, 4)}년 (${detail.fiscalYearMonths}개월)`}</td>
            <td className={C} data-testid="bo101-5">{boCorpKindLabel(idn.beneficiaryKind) || "\u00a0"}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">나. 수혜법인의 최대주주등과 지배주주 선정 · ㉠ 최대주주 등</p>
      <table className="w-full border-collapse" aria-label="최대주주 등">
        <thead>
          <tr>{["⑥ 주주명", "⑦ 주민등록번호(사업자등록번호)", "⑧ 관계", "⑨ 지분율", "⑩ 최대주주 여부", "비고"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {holders.map((h, i) => (
            <tr key={i} data-testid={`bo101-holder-${i}`}>
              <td className={C} data-testid={`bo101-holder-${i}-name`}>{h?.name ?? " "}</td>
              <td className={C} data-testid={`bo101-holder-${i}-idno`}>{boIdNo(idn, h?.id)}</td>
              <td className={C} data-testid={`bo101-holder-${i}-rel`}>{h ? (h.isCorporate ? "법인주주" : REL_TEXT[h.relation]) : ""}</td>
              <td className={NUM} data-testid={`bo101-holder-${i}-ratio`}>{h ? pct(h.direct) : ""}</td>
              <td className={C} data-testid={`bo101-holder-${i}-max`}>{h?.isMax ? "○" : ""}</td>
              <td className={C} />
            </tr>
          ))}
          <tr>
            <td className={C} colSpan={3}>계</td>
            <td className={NUM} data-testid="bo101-holder-sum">{pct(sum(roster.holders.map((h) => h.direct)))}</td>
            <td className={C} colSpan={2} />
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">㉡ 간접보유비율</p>
      <table className="w-full border-collapse" aria-label="간접보유비율">
        <thead>
          <tr>{["⑪ 간접출자법인(ⓐ 법인명)", "⑫ 수혜법인 등 지분율", "⑬ 주주명", "⑭ 주민등록번호", "⑮ 지분율", "⑯ 간접보유비율(⑫×⑮)"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {padTo(direct1, 2).map((p, i) => (
            <tr key={i} data-testid={`bo101-ind-${i}`}>
              <td className={C} data-testid={`bo101-ind-${i}-corp`}>
                {p?.chain[0].name ?? " "}
                {boIdNo(idn, p?.chain[0].id) && <span className="block text-micro" data-testid={`bo101-ind-${i}-corp-idno`}>{boIdNo(idn, p?.chain[0].id)}</span>}
              </td>
              <td className={NUM}>{p ? pct(p.chain[0].stakeInNext) : ""}</td>
              <td className={C}>{p?.personName ?? ""}</td>
              <td className={C} data-testid={`bo101-ind-${i}-idno`}>{boIdNo(idn, p?.personId)}</td>
              <td className={NUM}>{p ? pct(p.personStake) : ""}</td>
              <td className={NUM} data-testid={`bo101-ind-${i}-ratio`}>{p ? pct(p.ratio) : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="w-full border-collapse" aria-label="지배주주">
        <tbody>
          <tr>
            <th className={TH}>㉢ 지배주주<br />(⑩ 최대주주등 중 직접·간접보유비율이 가장 큰 개인)</th>
            <td className={C} data-testid="bo101-controller">{roster.persons.find((p) => p.id === roster.controllerId)?.name ?? ""}</td>
            <th className={TH}>주민등록번호</th>
            <td className={C} data-testid="bo101-controller-idno">{boIdNo(idn, roster.controllerId)}</td>
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">다. 지배주주 및 그의 친족의 직·간접보유비율 합계</p>
      <table className="w-full border-collapse" aria-label="지배주주 및 친족의 직·간접보유비율">
        <thead>
          <tr>{["⑰ 주주명", "⑱ 주민등록번호", "⑲ 관계", "⑳ 직접보유비율", "㉑ 간접보유비율", "㉒ 지분율 합계", "㉓ 수증자 해당여부(≧30%)"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {personRows.map((p, i) => (
            <tr key={i} data-testid={`bo101-person-${i}`}>
              <td className={C} data-testid={`bo101-person-${i}-name`}>{p?.name ?? " "}</td>
              <td className={C} data-testid={`bo101-person-${i}-idno`}>{boIdNo(idn, p?.id)}</td>
              <td className={C} data-testid={`bo101-person-${i}-rel`}>{p ? (p.relation === "self" ? "지배주주" : "친족") : ""}</td>
              <td className={NUM} data-testid={`bo101-person-${i}-direct`}>{p ? pct(p.direct) : ""}</td>
              <td className={NUM} data-testid={`bo101-person-${i}-indirect`}>{p ? pct(p.indirect) : ""}</td>
              <td className={NUM} data-testid={`bo101-person-${i}-total`}>{p ? pct(p.total) : ""}</td>
              <td className={C} data-testid={`bo101-person-${i}-donee`}>{p && atLeast30(p.total) ? "○" : ""}</td>
            </tr>
          ))}
          <tr>
            <td className={C} colSpan={3}>계</td>
            <td className={NUM} data-testid="bo101-person-sum-direct">{pct(sum(persons.map((p) => p.direct)))}</td>
            <td className={NUM} data-testid="bo101-person-sum-indirect">{pct(sum(persons.map((p) => p.indirect)))}</td>
            <td className={NUM} data-testid="bo101-person-sum-total">{pct(roster.group)}</td>
            <td className={C} />
          </tr>
        </tbody>
      </table>

      <p className="text-xs font-semibold">라. 사업기회를 제공한 특수관계법인(증여자)</p>
      <table className="w-full border-collapse" aria-label="사업기회를 제공한 특수관계법인">
        <thead>
          <tr>{["㉔ 법인명", "㉕ 사업자등록번호", "㉖ 중소기업 또는 수혜법인이 50% 이상 출자한 법인여부", "㉗ 수혜법인의 부문별 총매출액", "㉘ 수혜법인의 부문별 총매출원가"].map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
        </thead>
        <tbody>
          <tr>
            <td className={C} data-testid="bo101-24">{T(idn.providerName)}</td>
            <td className={C} data-testid="bo101-25">{T(idn.providerBizNo)}</td>
            <td className={C} data-testid="bo101-26">{BO_PROVIDER_EXCLUSION_NONE}</td>
            <td className={NUM} data-testid="bo101-27">{won(st?.divisionSales)}</td>
            <td className={NUM} data-testid="bo101-28">{division ? won(st?.divisionCostOfSales) : ""}</td>
          </tr>
        </tbody>
      </table>
      <p className="text-micro">210mm×297mm[백상지(80g/㎡) 또는 중질지(80g/㎡)]</p>
    </div>
    <FilingNotesFrame>
      {boNeedsSchedule2(roster) && (
        <p className="text-micro" data-testid="bo101-note-s2">법인주주가 둘 이상이거나 법인주주의 주주 중 법인이 있어 부표 2에 출자관계별로 적고 각 주주의 간접보유비율 합계를 ⑳·㉑에 적었습니다(작성방법 4).</p>
      )}
      {roster.controllerNotice && (
        <p className="text-micro" data-testid="bo101-controller-notice">※ {roster.controllerNotice}</p>
      )}
      {donee && <p className="text-micro" data-testid="bo101-donee">이 신고서의 수증자: {donee.name || "(이름 없음)"} — 지분율 합계 {pct(donee.total)}</p>}
    </FilingNotesFrame>
    </>
  );
}

export function BoBesshiSchedule2({ roster, identity }: { roster: Roster; identity?: BusinessOpportunityIdentity }) {
  const idn = boIdentityOf(identity);
  const tiers = [
    { key: "a", label: "ⓐ 수혜법인에 출자한 법인", head: ["⑪ 간접출자법인(법인명)", "⑫ 수혜법인 지분율", "⑬ 주주명", "⑭ 주민등록번호(사업자등록번호)", "⑮ 지분율", "⑯ 간접보유비율(⑫×⑮)"], paths: roster.paths.filter((p) => p.chain.length === 1) },
    { key: "b", label: "ⓑ 2차법인[간접출자법인(ⓐ)에 출자한 법인]", head: ["㉠ 출자법인", "㉡ 간접출자법인 지분율", "㉢ 주주명", "㉣ 주민등록번호(사업자등록번호)", "㉤ 지분율", "㉥ 간접보유비율(⑫×㉡×㉤)"], paths: roster.paths.filter((p) => p.chain.length === 2) },
    { key: "c", label: "ⓒ 3차법인[2차법인(ⓑ)에 출자한 법인]", head: ["㉦ 출자법인", "㉧ 간접출자법인 지분율", "㉨ 주주명", "㉩ 주민등록번호(사업자등록번호)", "㉪ 지분율", "㉫ 간접보유비율(⑫×㉡×㉧×㉪)"], paths: roster.paths.filter((p) => p.chain.length >= 3) },
  ];
  return (
    <>
    <div className={BOX} data-testid="bo102">
      <Head n="[별지 제10호의4서식 부표 2] 〈신설 2017. 3. 10.〉" title="수증자 등 및 과세가액 계산명세서(A-1)(수증자 간접보유비율)" />
      {tiers.map((t) =>
        t.paths.length === 0 ? null : (
          <div key={t.key} className="space-y-1">
            <p className="text-xs font-semibold">{t.label}</p>
            <table className="w-full border-collapse" aria-label={t.label}>
              <thead>
                <tr>{t.head.map((h) => <th key={h} className={TH}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {t.paths.map((p, i) => (
                  <tr key={i} data-testid={`bo102-${t.key}-${i}`}>
                    <td className={C} data-testid={`bo102-${t.key}-${i}-corp`}>
                      {p.chain[0].name}
                      {boIdNo(idn, p.chain[0].id) && <span className="block text-micro" data-testid={`bo102-${t.key}-${i}-corp-idno`}>{boIdNo(idn, p.chain[0].id)}</span>}
                      {p.chain.length > 1 && <span className="block text-micro">{`→ ${p.chain.slice(1).map((c) => c.name).join(" → ")}`}</span>}
                    </td>
                    <td className={NUM} data-testid={`bo102-${t.key}-${i}-stake`}>{pct(p.chain[0].stakeInNext)}</td>
                    <td className={C}>{p.personName}</td>
                    <td className={C} data-testid={`bo102-${t.key}-${i}-idno`}>{boIdNo(idn, p.personId)}</td>
                    <td className={NUM}>{pct(p.personStake)}</td>
                    <td className={NUM} data-testid={`bo102-${t.key}-${i}-ratio`}>{pct(p.ratio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ),
      )}
      <p className="text-micro">210mm×297mm[백상지(80g/㎡) 또는 중질지(80g/㎡)]</p>
    </div>
    <FilingNotesFrame>
      {roster.paths.some((p) => p.chain.length > 3) && (
        <p className="text-micro" data-testid="bo102-deep-note">4단계 이상 법인을 거치는 출자관계는 서식에 칸이 없어 ⓒ와 같은 방식으로 이어 적었습니다(경유 법인을 출자법인 아래에 표시).</p>
      )}
    </FilingNotesFrame>
    </>
  );
}
