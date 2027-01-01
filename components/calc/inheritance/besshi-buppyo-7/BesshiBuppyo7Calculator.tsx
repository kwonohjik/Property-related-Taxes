"use client";

/**
 * 가업상속 납부유예 추징 계산 + 별지 제9호서식 부표 7 — 입력은 이 카드 안에서만 쓴다(저장하지 않음).
 * 계획: docs/00-pm/inheritance-buppyo-3-2-and-attached-forms.plan.md §9
 */

import { useState } from "react";
import dynamic from "next/dynamic";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DateInput } from "@/components/ui/date-input";
import { CurrencyInput, parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { FilingAnnotationList } from "@/components/calc/results/shared/FilingAnnotationList";
import { calcInheritanceFilingDeadline } from "@/lib/tax-engine/deductions/family-business";
import { foreignAddressHeirCondition } from "@/lib/calc/inheritance-gift-filing-deadline";
import { calcDeferralRecapture, deferralFullRecaptureYears, deferralRecaptureBlockReason, isAmendedDeferralInheritance, type DeferralViolationCode } from "@/lib/tax-engine/deductions/family-business-deferral-recapture";
import { Blocks } from "../besshi-11/Besshi11Sheets";
import { BP7, bp7Blocks, bp7Notes, reapplyBlocks, type Besshi7Data } from "./besshi-buppyo-7-table";

const Buppyo7PdfDownloadButton = dynamic(
  () => import("./Buppyo7PdfDownloadButton").then((m) => m.Buppyo7PdfDownloadButton),
  { ssr: false },
);

const CODES: [DeferralViolationCode, string][] = [
  ["01", "가업용 자산 40% 이상 처분"],
  ["02", "상속인이 가업에 종사하지 않음"],
  ["03", "상속인의 지분 감소"],
  ["04", "고용·총급여액 기준 미달"],
  ["05", "상속인의 사망"],
];
const FIELD = "w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm";

export function BesshiBuppyo7Calculator() {
  const [on, setOn] = useState(false);
  const [deathDate, setDeathDate] = useState("");
  const [deadline, setDeadline] = useState("");
  const [violationDate, setViolationDate] = useState("");
  const [tax, setTax] = useState("");
  const [code, setCode] = useState<DeferralViolationCode>("01");
  const [disposal, setDisposal] = useState("");
  const [decreased, setDecreased] = useState("");
  const [initial, setInitial] = useState("");
  const [renewed, setRenewed] = useState(false);
  const [reapply, setReapply] = useState(false);
  const [managementYears, setManagementYears] = useState("");

  // 이자 기산의 신고기한 — 사후관리 계산기와 같이 국세기본법 §5① 연장 후
  const filingDeadline = deadline || calcInheritanceFilingDeadline(deathDate);
  const deferredTax = parseAmount(tax);
  // 2027.7.1. 이후 상속의 지분 감소(재차 유예 제외)만 경영 연수가 필요하다 (법 §72의2③3호)
  const needsYears = code === "03" && !renewed && !!deathDate && isAmendedDeferralInheritance(new Date(deathDate));
  const decedentManagementYears = managementYears.trim() === "" ? undefined : Math.floor(Number(managementYears));
  const yearsBlocked = needsYears && deferralFullRecaptureYears(new Date(deathDate), decedentManagementYears) === null;
  const ready = deathDate && violationDate && filingDeadline && deferredTax > 0 && violationDate > deathDate && !yearsBlocked;
  const input = ready
    ? {
        inheritanceStartDate: new Date(deathDate),
        filingDeadline: new Date(filingDeadline),
        violationDate: new Date(violationDate),
        deferredTax,
        code,
        disposalPercent: Number(disposal) || 0,
        decreasedSharePercent: Number(decreased) || 0,
        initialSharePercent: Number(initial) || 0,
        isRenewedDeferral: renewed,
        decedentManagementYears,
      }
    : null;
  const blockReason = input && deferralRecaptureBlockReason(input);
  const data: Besshi7Data | null =
    input && !blockReason
      ? { deathDate, code, deferredTax, reapply: reapply && (code === "03" || code === "05"), result: calcDeferralRecapture(input) }
      : null;

  const percentField = (label: string, value: string, set: (v: string) => void) => (
    <FieldCard label={label}>
      <input aria-label={label} inputMode="decimal" className={FIELD} value={value} onFocus={(e) => e.target.select()} onChange={(e) => set(e.target.value)} />
    </FieldCard>
  );

  return (
    <div data-testid="bp7-root">
      <ToggleCard
        tone="violet"
        title="가업상속 납부유예 추징 (별지 제9호서식 부표 7)"
        description="가업상속공제 대신 납부유예(상증법 §72의2)를 받은 경우의 추징세액·이자상당액을 계산합니다."
        checked={on}
        onCheckedChange={setOn}
      >
        <div className="space-y-2">
          <FieldCard label="상속개시일">
            <DateInput value={deathDate} onChange={setDeathDate} />
          </FieldCard>
          <FieldCard label="당초 상속세 신고기한 (선택)" hint={`비우면 상속개시일이 속하는 달의 말일부터 6개월(토·일·공휴일·근로자의 날이면 다음 날, 국세기본법 §5①). ${foreignAddressHeirCondition(deathDate)} 9개월이니 직접 입력하세요`}>
            <DateInput value={deadline} onChange={setDeadline} />
          </FieldCard>
          <FieldCard label="사유 발생일">
            <DateInput value={violationDate} onChange={setViolationDate} />
          </FieldCard>
          <CurrencyInput label="납부유예 받은 상속세" value={tax} onChange={setTax} />
          <FieldCard label="추징사유">
            <select aria-label="추징사유" className={FIELD} value={code} onChange={(e) => setCode(e.target.value as DeferralViolationCode)}>
              {CODES.map(([c, label]) => (
                <option key={c} value={c}>{`${c} ${label}`}</option>
              ))}
            </select>
          </FieldCard>
          {code === "01" && percentField("가업용 자산 처분 비율(%)", disposal, setDisposal)}
          {needsYears && (
            <FieldCard label="피상속인 경영 연수" hint="1년 미만은 버립니다. 10년 이내(20년 이상 30년 미만이면 30년 − 경영 연수를 더함) 감소는 전부 징수합니다">
              <input aria-label="피상속인 경영 연수" inputMode="numeric" className={FIELD} value={managementYears} onFocus={(e) => e.target.select()} onChange={(e) => setManagementYears(e.target.value)} />
            </FieldCard>
          )}
          {code === "03" && (
            <>
              {percentField("감소한 지분율(%)", decreased, setDecreased)}
              {percentField("상속개시일 현재 지분율(%)", initial, setInitial)}
            </>
          )}
          <ToggleCard tone="sky" size="sm" title="재차 납부유예(§72의2⑥)로 허가받은 유예" description="이자율에 100분의 50을 곱합니다(상증령 §69의3⑦). 지분 감소는 기간과 관계없이 감소 비율만 징수합니다(상증법 §72의2⑦)." checked={renewed} onCheckedChange={setRenewed} />
          {(code === "03" || code === "05") && (
            <ToggleCard tone="sky" size="sm" title="다시 납부유예를 신청 (§72의2⑥)" description="과세특례·납부유예 또는 가업상속공제 요건을 갖춘 경우 — 서식 6번 칸에 적습니다." checked={reapply} onCheckedChange={setReapply} />
          )}
        </div>

        {yearsBlocked && (
          <p role="alert" className="mt-3 text-caption text-destructive" data-testid="bp7-years-block">
            {decedentManagementYears === undefined || Number.isNaN(decedentManagementYears)
              ? "피상속인 경영 연수를 입력해야 계산합니다 (상증법 §72의2③3호)."
              : "2027.7.1. 이후 상속의 가업은 피상속인이 20년 이상 계속 경영한 기업입니다 (상증법 §18의2①1호가목) — 경영 연수를 확인하세요."}
          </p>
        )}

        {blockReason && (
          <p role="alert" className="mt-3 text-caption text-destructive" data-testid="bp7-block">
            {blockReason}
          </p>
        )}

        {data && (
          <div className="mt-3 space-y-2">
            <div className="flex justify-end print:hidden">
              <Buppyo7PdfDownloadButton data={data} deathDate={deathDate} />
            </div>
            <div className="bg-white p-3 text-black dark:bg-white" data-testid="bp7-sheet">
              <p className="text-micro">{BP7.subtitle}</p>
              <h4 className="my-1 text-center text-base font-bold">{BP7.title}</h4>
              <Blocks blocks={bp7Blocks(data)} prefix="bp7" />
              <p className="mt-2 text-caption">{BP7.statement}</p>
              <p className="whitespace-pre-wrap text-right text-caption">{BP7.sign}</p>
              <p className="text-caption font-bold">{BP7.office}</p>
              <Blocks blocks={reapplyBlocks(data)} prefix="bp7" />
              <p className="mt-2 text-caption">{BP7.reapplyStatement}</p>
              <p className="whitespace-pre-wrap text-right text-caption">{BP7.sign}</p>
              <p className="text-caption font-bold">{BP7.office}</p>
              <p className="text-right text-micro">{BP7.footer}</p>
            </div>
            <FilingAnnotationList lines={bp7Notes(data)} testId="bp7-notes" />
          </div>
        )}
      </ToggleCard>
    </div>
  );
}
