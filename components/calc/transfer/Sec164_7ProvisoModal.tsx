"use client";

/**
 * §164⑦ 산식 괄호 단서(§164⑧ 준용) 가액 계산 모달 — 전기 자료 3칸을 받아 산식·결과를 미리 보이고, 적용하면 그 3값을 돌려준다.
 *
 * 화면별 폼 필드를 모른다(값 + 저장 콜백만 받는다). 계산은 엔진과 같은 `resolveSec164_7Proviso`가 한다.
 * 조정월수를 비워 두면 12로 대신하지 않고 적용을 막는다(사용자 결정 2026-12-23 Q-4).
 * 계획서: docs/00-pm/sec164-7-proviso-164-8-calc.plan.md
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { DialogContent } from "@/components/ui/dialog";
import { DialogDescription } from "@/components/ui/dialog";
import { DialogFooter } from "@/components/ui/dialog";
import { DialogHeader } from "@/components/ui/dialog";
import { DialogTitle } from "@/components/ui/dialog";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { BuildingStdPriceModalButton } from "@/components/calc/building-std-price/BuildingStdPriceModalButton";
import type { AddressValue } from "@/components/ui/address-search";
import { parseAmount } from "@/lib/calc/number-parse";
import { DEEMED_ACQUISITION_DATE } from "@/lib/calc/phd-eligibility";
import { deriveAdjustmentMonths } from "@/lib/calc/same-adjustment-period-lookup";
import { noticeYearFor } from "@/lib/calc/same-adjustment-period-lookup";
import { currentYearNoticeDate } from "@/lib/hooks/useStandardPriceLookup";
import { isNoticeAfterReference } from "@/lib/hooks/useStandardPriceLookup";
import { resolveSec164_7Proviso } from "@/lib/tax-engine/sec164-7-proviso";
import { safeMultiplyThenDivide } from "@/lib/tax-engine/tax-utils";

/** 전기 자료 3칸(입력 문자열) */
export interface Sec164_7PriorDraft {
  landPricePerSqm: string;
  buildingStdPrice: string;
  adjustMonths: string;
}

interface Props {
  /** 취득당시·최초공시 당시 합계(같은 값)·면적·두 날짜 */
  facts: { sumAtAcq: number; sumAtFirst: number; landArea: number; acquisitionDate: Date; firstDisclosureDate: Date };
  /** 취득일 YYYY-MM-DD */
  acquisitionDate: string;
  firstDisclosureHousingPrice: number;
  jibun?: string;
  address?: AddressValue;
  /** 전기 건물 기준시가 계산기의 스냅샷 키 */
  buildingSnapshotKey: string;
  initial: Sec164_7PriorDraft;
  onApply: (draft: Sec164_7PriorDraft) => void;
  buttonLabel: string;
}

const fmt = (n: number) => Math.floor(n).toLocaleString("ko-KR");
const NUM = "font-mono tabular-nums whitespace-nowrap";

export function Sec164_7ProvisoModal({ buttonLabel, ...form }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="modalLauncher" size="sm" onClick={() => setOpen(true)}>
        {buttonLabel}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>§164⑧ 준용 가액 계산</DialogTitle>
            <DialogDescription>
              취득 직전에 고시되어 있던 기준시가(전기)로 취득당시 주택가격을 산정합니다.
            </DialogDescription>
          </DialogHeader>
          {/* 닫으면 내려가므로 열 때마다 저장값에서 다시 시작한다 — 적용하지 않은 입력은 남지 않는다. */}
          <ProvisoForm {...form} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

type LookupState = { status: "idle" | "loading" } | { status: "done" | "error"; message: string };

function ProvisoForm({
  facts,
  acquisitionDate: rawAcquisitionDate,
  firstDisclosureHousingPrice,
  jibun,
  address,
  buildingSnapshotKey,
  initial,
  onApply,
  onDone,
}: Omit<Props, "buttonLabel"> & { onDone: () => void }) {
  const [draft, setDraft] = useState(initial);
  const [lookup, setLookup] = useState<LookupState>({ status: "idle" });
  const set = (patch: Partial<Sec164_7PriorDraft>) => setDraft((d) => ({ ...d, ...patch }));

  // 1985.1.1. 전 취득은 그날 취득한 것으로 본다 — 엔진의 판정·월수(`resolveSec164_7Proviso`)와 같은 날짜로 전기를 찾는다.
  const acquisitionDate = rawAcquisitionDate < DEEMED_ACQUISITION_DATE ? DEEMED_ACQUISITION_DATE : rawAcquisitionDate;
  const acqYear = Number(acquisitionDate.slice(0, 4));

  /** 전기 토지 단가와 조정월수를 함께 채운다 — 연도 규칙은 `SameAdjustmentPeriodSection`과 같다. */
  async function lookupPriorLand() {
    if (!jibun) return;
    setLookup({ status: "loading" });
    try {
      const get = async (year: number) => {
        const q = new URLSearchParams({ jibun, propertyType: "land", year: String(year) });
        const res = await fetch(`/api/address/standard-price?${q}`);
        return { ok: res.ok, json: await res.json() };
      };
      // 취득당시 고시 연도 — 취득연도분이 취득일까지 실제로 공시됐으면 그해 분, 아니면 5/31 경계(§164③).
      let noticeYear = noticeYearFor(acquisitionDate, "land");
      let acq: Awaited<ReturnType<typeof get>> | undefined;
      if (noticeYear < acqYear) {
        const cur = await get(acqYear);
        const notice = currentYearNoticeDate(cur.ok, cur.json, String(acqYear));
        if (notice && !isNoticeAfterReference(notice, acquisitionDate)) {
          noticeYear = acqYear;
          acq = cur;
        }
      }
      const [prior, acqHit] = await Promise.all([get(noticeYear - 1), acq ?? get(noticeYear)]);
      if (!prior.ok || !(Number(prior.json.price) > 0)) {
        setLookup({ status: "error", message: `${noticeYear - 1}년분 개별공시지가를 찾지 못했습니다. 직접 입력하세요.` });
        return;
      }
      const months = acqHit.ok ? deriveAdjustmentMonths("prev", acqHit.json, prior.json).months : null;
      set({ landPricePerSqm: String(prior.json.price), adjustMonths: months !== null ? String(months) : "" });
      setLookup({
        status: months !== null ? "done" : "error",
        message:
          months !== null
            ? `${noticeYear - 1}년분(공시일 ${prior.json.announcedDate})을 채웠습니다. 조정월수는 그 공시일부터 ${noticeYear}년분 공시일(${acqHit.json.announcedDate}) 전일까지입니다.`
            : `${noticeYear - 1}년분을 채웠습니다. 공시일을 확인하지 못해 조정월수는 직접 입력하세요.`,
      });
    } catch {
      setLookup({ status: "error", message: "조회에 실패했습니다. 직접 입력하세요." });
    }
  }

  const filled = draft.landPricePerSqm !== "" && draft.buildingStdPrice !== "" && draft.adjustMonths !== "";
  const proviso = resolveSec164_7Proviso({
    ...facts,
    priorLandPricePerSqm: parseAmount(draft.landPricePerSqm) || undefined,
    priorBuildingStdPrice: draft.buildingStdPrice ? parseAmount(draft.buildingStdPrice) : undefined,
    stdPriceAdjustMonths: parseAmount(draft.adjustMonths) || undefined,
  });
  const applied = proviso.kind === "applied" ? proviso.detail : null;

  return (
    <div className="space-y-3" data-testid="sec164-7-proviso-form">
      <div className="flex flex-wrap gap-1.5">
        <LawArticleModal legalBasis="소득세법 시행령 §164 ⑦" label="§164⑦ 산식 단서" />
        <LawArticleModal legalBasis="소득세법 시행령 §164 ⑧" label="§164⑧" />
        <LawArticleModal legalBasis="소득세법 시행규칙 §80" label="시행규칙 §80" />
      </div>

      <ToneCard tone="amber" sectionNum={1} title="전기 토지 단가">
        <FieldCard
          label="전기 개별공시지가"
          unit="원/㎡"
          hint="취득당시 적용한 개별공시지가의 바로 앞 고시분"
          trailing={
            <Button type="button" variant="outline" size="sm" disabled={!jibun || lookup.status === "loading"} onClick={lookupPriorLand}>
              {lookup.status === "loading" ? "조회 중…" : "전기 공시지가 조회"}
            </Button>
          }
        >
          <CurrencyInput
            label=""
            hideUnit
            value={draft.landPricePerSqm}
            onChange={(v) => set({ landPricePerSqm: v })}
            data-testid="sec164-7-prior-land"
          />
        </FieldCard>
        {!jibun && <p className="text-xs text-muted-foreground">소재지를 입력하면 조회할 수 있습니다. 지금은 직접 입력하세요.</p>}
        {"message" in lookup && (
          <p
            role="status"
            data-testid="sec164-7-lookup-message"
            className={lookup.status === "error" ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
          >
            {lookup.message}
          </p>
        )}
      </ToneCard>

      <ToneCard
        tone="amber"
        sectionNum={2}
        title="전기 건물 기준시가"
        titleExtra={
          <BuildingStdPriceModalButton
            buttonLabel="전기 건물 기준시가 계산"
            lockedTaxType="transfer"
            applyTimePoint="acquisition"
            initialAddress={address}
            snapshotKey={buildingSnapshotKey}
            // 건물 기준시가는 매년 1.1. 시행이라 전기 = 취득연도 전년 말 현재 고시분(「소득세법 시행규칙」 §80②2호).
            prefill={{ landAreaM2: String(facts.landArea), acquisitionDate: `${acqYear - 1}-12-31` }}
            onApply={(v) => set({ buildingStdPrice: String(v) })}
          />
        }
      >
        <FieldCard label="전기 건물 기준시가" unit="원" hint="취득연도 전년도 고시로 산정한 총액. 건물 가액이 없으면 0을 입력하세요.">
          <CurrencyInput
            label=""
            hideUnit
            value={draft.buildingStdPrice}
            onChange={(v) => set({ buildingStdPrice: v })}
            data-testid="sec164-7-prior-building"
          />
        </FieldCard>
      </ToneCard>

      <ToneCard tone="amber" sectionNum={3} title="기준시가 조정월수">
        <FieldCard
          label="조정월수"
          unit="개월"
          hint="전기 기준시가 결정일부터 취득당시 기준시가 결정일 전일까지의 월수. 1개월 미만은 1개월로 봅니다."
        >
          <CurrencyInput
            label=""
            hideUnit
            value={draft.adjustMonths}
            onChange={(v) => set({ adjustMonths: v })}
            placeholder="개월 수 입력"
            data-testid="sec164-7-adjust-months"
          />
        </FieldCard>
      </ToneCard>

      <ToneCard tone="emerald" sectionNum={4} title="산정 결과">
        {applied ? (
          <div className="space-y-1.5 text-xs" data-testid="sec164-7-proviso-preview">
            <p>
              전기 합계 기준시가 = 전기 공시지가 × 면적 + 전기 건물 기준시가 = <span className={NUM}>{fmt(applied.priorSum)}</span>
            </p>
            <p>
              §164⑧ 준용 분모 = 취득시 합계 + (취득시 합계 − 전기 합계) ×{" "}
              <Frac top={`보유월수 ${applied.holdingMonths}`} bottom={`조정월수 ${applied.adjustMonths}`} /> ={" "}
              <span className={NUM}>{fmt(applied.denominator)}</span>
              {applied.capApplied && " (보유월수가 조정월수를 넘어 비율은 100%)"}
            </p>
            {firstDisclosureHousingPrice > 0 && (
              <p className="font-semibold">
                취득당시 주택가격 = 최초공시 주택가격 × <Frac top="취득시 합계" bottom="§164⑧ 준용 분모" /> ={" "}
                <span className={NUM} data-testid="sec164-7-proviso-price">
                  {fmt(safeMultiplyThenDivide(firstDisclosureHousingPrice, facts.sumAtAcq, applied.denominator))}
                </span>
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs">
            {filled
              ? "입력한 값으로는 산식이 성립하지 않습니다. 전기 토지 단가·건물 기준시가·조정월수를 확인하세요."
              : "위 세 칸을 모두 채우면 산식과 결과가 나옵니다."}
          </p>
        )}
      </ToneCard>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          취소
        </Button>
        <Button
          type="button"
          disabled={!applied}
          onClick={() => {
            onApply(draft);
            onDone();
          }}
        >
          적용
        </Button>
      </DialogFooter>
    </div>
  );
}
