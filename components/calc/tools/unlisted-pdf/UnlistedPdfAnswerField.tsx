"use client";

/**
 * 질문 1건의 답 입력 — 미선택이 초기값이다(자동 선택 없음 · 「모름」 없음 — D-11). 설계 §4.6.
 * 답이 덜 찼으면 그대로 두고, 완전한지는 `isValidAnswer`(build-fragment)가 판정한다.
 */
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import { Button } from "@/components/ui/button";
import type { PendingItem } from "@/lib/unlisted-stock-ai/pending";
import type { CapitalChangeOverride, ExtraDeltaRow, UnlistedAiAnswer } from "@/lib/unlisted-stock-ai/answers";
import { CAPITAL_CHANGE_LABEL, J4_CAR_TARGETS, J4_TARGETS, ZERO_IF_NONE_CODES } from "@/lib/calc/unlisted-stock-ai-questions";

export type AnswerContext = { years: string[]; realEstate: { rowId: string; label: string }[] };
type Any = Record<string, unknown> & { code: string };

function Amount({ label, value, onChange, testId }: { label: string; value: unknown; onChange: (n: number | undefined) => void; testId: string }) {
  return (
    <CurrencyInput
      label={label}
      hideUnit
      value={typeof value === "number" ? String(value) : ""}
      onChange={(v) => onChange(v.trim() === "" ? undefined : parseAmount(v))}
      data-testid={testId}
    />
  );
}

function YesNo({ name, value, onChange }: { name: string; value: boolean | undefined; onChange: (v: boolean) => void }) {
  return (
    <RadioCardGroup
      name={name}
      layout="inline"
      value={value === undefined ? "" : value ? "yes" : "no"}
      onChange={(v) => onChange(v === "yes")}
      options={[
        { value: "yes", label: "있음", testId: `${name}-yes` },
        { value: "no", label: "없음", testId: `${name}-no` },
      ]}
    />
  );
}

function RowsEditor({ rows, onChange, testId }: { rows: ExtraDeltaRow[]; onChange: (r: ExtraDeltaRow[]) => void; testId: string }) {
  const set = (i: number, patch: Partial<ExtraDeltaRow>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2" data-testid={testId}>
      {rows.map((r, i) => (
        <div key={i} className="grid gap-2 rounded-md border border-border p-2 sm:grid-cols-2">
          <RadioCardGroup name={`${testId}-cat-${i}`} layout="inline" value={r.category} onChange={(v) => set(i, { category: v })}
            options={[{ value: "asset", label: "자산" }, { value: "liability", label: "부채" }]} />
          <label className="text-sm">
            계정명
            <input className="mt-1 w-full rounded-md border border-border bg-background px-2 py-1 text-sm" value={r.accountName} onChange={(e) => set(i, { accountName: e.target.value })} data-testid={`${testId}-name-${i}`} />
          </label>
          <Amount label="평가액" value={r.evaluationAmount} onChange={(n) => set(i, { evaluationAmount: n ?? 0 })} testId={`${testId}-eval-${i}`} />
          <Amount label="장부가액" value={r.bookAmount} onChange={(n) => set(i, { bookAmount: n ?? 0 })} testId={`${testId}-book-${i}`} />
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...rows, { category: "asset", accountName: "", evaluationAmount: 0, bookAmount: 0 }])}>
        행 추가
      </Button>
    </div>
  );
}

/** J-22 — 문서에서 읽은 자본금 변동 표 + 맞음 / 값을 고침 / 변동 없음(계획 §1 · Q-1 (b)) */
function CapitalChangesField({ p, a, put, tid }: { p: PendingItem; a: Any; put: (patch: Record<string, unknown>) => void; tid: string }) {
  const rows = p.capitalRows ?? [];
  const ov = (a.overrides as Record<number, CapitalChangeOverride> | undefined) ?? {};
  const fix = (i: number, patch: CapitalChangeOverride) => put({ overrides: { ...ov, [i]: { ...ov[i], ...patch } } });
  const num = "px-2 py-1 text-right font-mono tabular-nums whitespace-nowrap";
  return (
    <div className="space-y-2">
      <table className="w-full text-caption">
        <thead className="text-muted-foreground">
          <tr><th className="px-2 py-1 text-left font-normal">일자</th><th className="px-2 py-1 text-left font-normal">종류</th><th className="px-2 py-1 text-right font-normal">주식수</th><th className="px-2 py-1 text-right font-normal">1주당 금액</th><th className="px-2 py-1 text-right font-normal">쪽</th></tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const label = CAPITAL_CHANGE_LABEL[r.changeType];
            return (
              <tr key={i} className="border-t border-border" data-testid={`${tid}-row-${i}`}>
                <td className="px-2 py-1">{r.changeDate.replace(/-/g, ".")}</td>
                <td className="px-2 py-1">{label.kind}</td>
                <td className={num}>{r.sharesIssued.toLocaleString("ko-KR")}주</td>
                <td className={num}>{r.pricePerShare == null ? "—" : `${r.pricePerShare.toLocaleString("ko-KR")}원${label.price ? `(${label.price})` : ""}`}</td>
                <td className={num}>{r.page || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <RadioCardGroup name={tid} layout="inline" value={typeof a.mode === "string" ? a.mode : ""} onChange={(v) => put({ mode: v, overrides: {} })}
        options={[{ value: "doc", label: "문서 내용이 맞음", testId: `${tid}-doc` }, { value: "fix", label: "값을 고침", testId: `${tid}-fix` }, { value: "none", label: "변동 없음(기록을 잘못 읽음)", testId: `${tid}-none` }]} />
      {a.mode === "fix" && rows.map((r, i) => (
        <div key={i} className="grid gap-2 rounded-md border border-border p-2 sm:grid-cols-3" data-testid={`${tid}-fix-${i}`}>
          <p className="text-xs font-semibold sm:col-span-3">{CAPITAL_CHANGE_LABEL[r.changeType].kind} {i + 1}</p>
          <DateInput value={ov[i]?.changeDate ?? r.changeDate} onChange={(v) => fix(i, { changeDate: v })} data-testid={`${tid}-fix-${i}-date`} />
          <Amount label="주식수" value={ov[i]?.sharesIssued ?? r.sharesIssued} onChange={(n) => fix(i, { sharesIssued: n })} testId={`${tid}-fix-${i}-shares`} />
          {r.pricePerShare != null && <Amount label="1주당 금액" value={ov[i]?.pricePerShare ?? r.pricePerShare} onChange={(n) => fix(i, { pricePerShare: n })} testId={`${tid}-fix-${i}-price`} />}
        </div>
      ))}
    </div>
  );
}

export function UnlistedPdfAnswerField({ p, value, onChange, ctx }: { p: PendingItem; value: UnlistedAiAnswer | undefined; onChange: (a: UnlistedAiAnswer) => void; ctx: AnswerContext }) {
  const a = (value ?? { code: p.code }) as Any;
  const put = (patch: Record<string, unknown>) => onChange({ ...a, ...patch, code: p.code } as unknown as UnlistedAiAnswer);
  const tid = `unlisted-pdf-answer-${p.id.replace(/[^\w-]/g, "_")}`;
  const radio = (opts: { value: string; label: string }[], key: string, layout: "inline" | "stack" = "inline", map?: (v: string) => unknown) => (
    <RadioCardGroup name={tid} layout={layout} value={a[key] === undefined ? "" : String(a[key])} onChange={(v) => put({ [key]: map ? map(v) : v })}
      options={opts.map((o) => ({ ...o, testId: `${tid}-${o.value}` }))} />
  );
  const yearly = (fields: { key: string; label: string }[]) => {
    const years = (a.years as Record<string, unknown>[] | undefined) ?? [];
    const has = typeof a.has === "boolean" ? a.has : undefined;
    return (
      <div className="space-y-2">
        <YesNo name={tid} value={has} onChange={(v) => put({ has: v, years: v ? ctx.years.map((e) => ({ fiscalYearEnd: e, ...Object.fromEntries(fields.map((f) => [f.key, 0])) })) : [] })} />
        {has && years.map((y, i) => (
          <div key={String(y.fiscalYearEnd)} className="grid gap-2 sm:grid-cols-2">
            <p className="text-xs font-semibold sm:col-span-2">{String(y.fiscalYearEnd).slice(0, 4)} 사업연도</p>
            {fields.map((f) => (
              <Amount key={f.key} label={f.label} value={y[f.key]} onChange={(n) => put({ years: years.map((z, j) => (j === i ? { ...z, [f.key]: n ?? 0 } : z)) })} testId={`${tid}-${i}-${f.key}`} />
            ))}
          </div>
        ))}
      </div>
    );
  };

  switch (p.code) {
    case "J-1":
      // ㉠(보험업 준비금)은 고를 일이 없다 — 보험업은 분석 단계에서 차단(D-14)
      return radio([{ value: "excluded_allowance", label: "㉡ 제충당금·제준비금 부인" }, { value: "excluded_valued_asset", label: "㉢ 상증법으로 평가한 자산에 포함" }, { value: "included", label: "포함(그 밖의 유보)" }], "treatment", "stack");
    case "J-2":
      return (
        <div className="space-y-2">
          <div className="flex items-end gap-2">
            <Amount label="§55① 장부가액" value={a.statutoryBookAmount} onChange={(n) => put({ statutoryBookAmount: n })} testId={`${tid}-amount`} />
            {p.amount != null && <Button type="button" variant="outline" size="sm" onClick={() => put({ statutoryBookAmount: p.amount })}>문서 장부가액과 같음</Button>}
          </div>
          {radio([{ value: "not_justified", label: "정당한 사유 없음(장부가액 하한)" }, { value: "justified", label: "정당한 사유 있음" }], "justification")}
        </div>
      );
    case "J-3":
      return (<div className="space-y-2">{radio([{ value: "market", label: "시가" }, { value: "acquisition", label: "이동평균법 취득가액" }, { value: "supplementary", label: "보충적 평가" }], "method")}<Amount label="평가액(종목 전체)" value={a.amount} onChange={(n) => put({ amount: n })} testId={`${tid}-amount`} /></div>);
    case "J-3b":
      return (<div className="space-y-2">{radio([{ value: "true", label: "상호보유" }, { value: "false", label: "아님" }], "crossHolding", "inline", (v) => v === "true")}{a.crossHolding === false && <Amount label="1주당 상증법 평가액" value={a.perShare} onChange={(n) => put({ perShare: n })} testId={`${tid}-amount`} />}</div>);
    case "J-4":
      return (<div className="space-y-2">{radio(p.field === "addCarriedCarPayment" ? J4_CAR_TARGETS : J4_TARGETS, "target", "stack")}{p.amount == null && a.target !== undefined && a.target !== "none" && <Amount label="원본 금액" value={a.amount} onChange={(n) => put({ amount: n })} testId={`${tid}-amount`} />}</div>);
    case "J-5": {
      const rows = p.rows ?? [];
      const confirmed = (a.confirmed as Record<string, boolean> | undefined) ?? {};
      return (
        <div className="space-y-2">
          <YesNo name={tid} value={typeof a.has === "boolean" ? a.has : undefined}
            onChange={(v) => put({ has: v, confirmed: v ? {} : Object.fromEntries(rows.map((r) => [r.key, false])) })} />
          {a.has === true && rows.map((r) => (
            <div key={r.key} className="space-y-1">
              <p className="text-sm">
                {r.parent ? `${r.parent.label} 차감 ` : ""}「{r.account}」 <span className="font-mono tabular-nums">{r.amount == null ? "인쇄 오기 — 원문 확인" : r.amount.toLocaleString("ko-KR")}</span>
              </p>
              <RadioCardGroup name={`${tid}-${r.key}`} layout="inline" value={confirmed[r.key] === undefined ? "" : String(confirmed[r.key])}
                onChange={(v) => put({ confirmed: { ...confirmed, [r.key]: v === "true" } })}
                options={[{ value: "true", label: "비용 확정분", testId: `${tid}-${r.key.replace(/[^\w-]/g, "_")}-true` }, { value: "false", label: "아님", testId: `${tid}-${r.key.replace(/[^\w-]/g, "_")}-false` }]} />
            </div>
          ))}
        </div>
      );
    }
    case "J-13":
      return radio([{ value: "true", label: "§25 손금불산입" }, { value: "false", label: "§25 밖의 조정" }], "section25", "inline", (v) => v === "true");
    case "J-7": {
      const rows = (a.rows as { rowId: string; marketValue: number }[] | undefined) ?? [];
      return (
        <div className="space-y-2">
          <YesNo name={tid} value={typeof a.has === "boolean" ? a.has : undefined} onChange={(v) => put({ has: v, rows: [] })} />
          {a.has === true && ctx.realEstate.map((r) => {
            const cur = rows.find((x) => x.rowId === r.rowId);
            return <Amount key={r.rowId} label={`${r.label} 시가(없으면 비움)`} value={cur?.marketValue} testId={`${tid}-${r.rowId}`}
              onChange={(n) => put({ rows: [...rows.filter((x) => x.rowId !== r.rowId), ...(n === undefined ? [] : [{ rowId: r.rowId, marketValue: n }])] })} />;
          })}
        </div>
      );
    }
    case "J-8":
      return <Amount label={`담보 채권액${p.amount != null ? `(문서 ${p.amount.toLocaleString("ko-KR")}원)` : ""}`} value={a.securedAmount} onChange={(n) => put({ securedAmount: n })} testId={`${tid}-amount`} />;
    case "J-9":
      return yearly([{ key: "shortage", label: "시인부족액" }, { key: "reversal", label: "그 해 손금 추인한 전기 상각부인액" }, { key: "forexGain", label: "외화환산이익 미반영분" }, { key: "forexLoss", label: "외화환산손실 미반영분" }]);
    case "J-10":
      return yearly([{ key: "corporateTax", label: "경정 후 법인세(⑧)" }, { key: "additionalTaxes", label: "경정 후 지방소득세·농특세(⑨)" }]);
    case "J-15":
      return yearly([{ key: "amount", label: "외국법인세액" }]);
    case "J-11":
      return (<div className="space-y-2"><Amount label="선급비용 중 비용 확정분" value={a.prepaidConfirmed} onChange={(n) => put({ prepaidConfirmed: n, rows: a.rows ?? [] })} testId={`${tid}-prepaid`} /><p className="text-xs">예금 미수이자·원천징수 조정 행(없으면 두지 않음)</p><RowsEditor rows={(a.rows as ExtraDeltaRow[]) ?? []} onChange={(r) => put({ rows: r })} testId={`${tid}-rows`} /></div>);
    case "J-16":
      return (<div className="space-y-2"><YesNo name={tid} value={typeof a.has === "boolean" ? a.has : undefined} onChange={(v) => put({ has: v, rows: v ? [{ category: "asset", accountName: "", evaluationAmount: 0, bookAmount: 0 }] : [] })} />{a.has === true && <RowsEditor rows={(a.rows as ExtraDeltaRow[]) ?? []} onChange={(r) => put({ rows: r })} testId={`${tid}-rows`} />}</div>);
    case "J-12":
      if (p.id.includes("delta_book_vs_bs")) return radio([{ value: "true", label: "재무상태표 금액이 맞음(차이를 장부 조정 행으로)" }, { value: "false", label: "평가차이 자료가 맞음" }], "useBalanceSheet", "stack", (v) => v === "true");
      if (p.path) return <Amount label="원본에 적힌 값" value={a.value} onChange={(n) => put({ value: n })} testId={`${tid}-amount`} />;
      return (
        <div className="space-y-2">
          <RadioCardGroup name={tid} layout="inline" value={typeof a.mode === "string" ? a.mode : ""} onChange={(v) => put({ mode: v, overrides: {} })}
            options={[{ value: "keep", label: "칸에 쓰는 값이 맞음", testId: `${tid}-keep` }, { value: "fix", label: "값을 고침", testId: `${tid}-fix` }]} />
          {a.mode === "fix" && (p.related ?? []).flatMap((r) => {
            if (!r.path) return [];
            const path = r.path;
            const ov = (a.overrides as Record<string, number> | undefined) ?? {};
            return <Amount key={path} label={r.label} value={ov[path] ?? r.amount} onChange={(n) => put({ overrides: { ...ov, [path]: n ?? 0 } })} testId={`${tid}-${path.replace(/\W/g, "_")}`} />;
          })}
        </div>
      );
    case "J-18":
      return (<div className="grid gap-2 sm:grid-cols-3">{(["corporateTax", "farmSurtax", "localIncomeTax"] as const).map((k, i) => <Amount key={k} label={["법인세(⑩)", "농어촌특별세(⑪)", "지방소득세(⑫)"][i]} value={a[k]} onChange={(n) => put({ [k]: n })} testId={`${tid}-${k}`} />)}</div>);
    case "J-22":
      return <CapitalChangesField p={p} a={a} put={put} tid={tid} />;
    case "J-24":
      return (<div className="space-y-2">{radio([{ value: "true", label: "해당" }, { value: "false", label: "해당 안 함" }], "applies", "inline", (v) => v === "true")}{a.applies === true && ctx.years.map((e, i) => <Amount key={e} label={`${e.slice(0, 4)} 개인사업 기간 순손익액(없으면 비움)`} value={(a.personalAmounts as (number | null)[] | undefined)?.[i] ?? undefined} onChange={(n) => { const arr = [...((a.personalAmounts as (number | null)[]) ?? [null, null, null])]; arr[i] = n ?? null; put({ personalAmounts: arr }); }} testId={`${tid}-${i}`} />)}</div>);
    case "F-4":
      return radio([{ value: "true", label: "해당" }, { value: "false", label: "해당 안 함" }], "isRealEstateHeavy", "inline", (v) => v === "true");
    case "F-6":
      return radio([{ value: "none", label: "해당 없음" }, { value: "liquidation", label: "가 청산·사업계속 곤란" }, { value: "lt3y", label: "나 휴업·폐업 등" }, { value: "real_estate_80", label: "라 부동산등 80% 이상" }, { value: "stock_holding_80", label: "마 주식등 80% 이상" }, { value: "remaining_3y", label: "바 잔여 존속기한 3년 이내" }], "reason", "stack");
    case "F-7":
      return <DateInput value={typeof a.date === "string" ? a.date : ""} onChange={(v) => put({ date: v })} data-testid={`${tid}-date`} />;
    default: {
      const amount = <Amount label="금액" value={a.amount} onChange={(n) => put({ amount: n })} testId={`${tid}-amount`} />;
      if (!ZERO_IF_NONE_CODES.includes(p.code)) return amount;
      // 「없음」 = 0으로 답함(사용자가 고른 답 — 기본값 채움 아님, D-11). 자동 판정 답(금액만)을 바꿀 때는 금액으로 있음/없음을 보인다
      const has = typeof a.has === "boolean" ? a.has : typeof a.amount === "number" ? a.amount !== 0 : undefined;
      return (
        <div className="space-y-2">
          <YesNo name={tid} value={has} onChange={(v) => put({ has: v, amount: v ? undefined : 0 })} />
          {has === true && amount}
        </div>
      );
    }
  }
}
