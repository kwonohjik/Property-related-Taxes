"use client";

/**
 * 별지 제10호의4서식(본표 + 부표3) 펼침 섹션 — 인쇄 시 자동 펼침(print-only-css-toggle).
 * - `BoBesshiDeemedSection`: 사업기회 결과 화면. 정산이면 세액 칸까지, 당초면 세액 칸은 빈칸(증여세 마법사 결과에서 채움 — 사용자 결정).
 * - `BoBesshiGiftSection`: 증여세 마법사 결과 화면 — 당초 신고 세액 칸(㉓~㉞)을 그 결과에서 채운다.
 */

import dynamic from "next/dynamic";
import { useState } from "react";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { BusinessOpportunityIdentity } from "@/lib/tax-engine/gift-deemed/business-opportunity-identity";
import { boGiftSectionProps, boNeedsSchedule2, boSettlementSectionProps } from "@/lib/calc/gift-deemed-bo-besshi";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { BoBesshiMainForm, BoBesshiScheduleB } from "./BusinessOpportunityBesshiForm";
import { BoBesshiSchedule4 } from "./BusinessOpportunityBesshiSchedule4";
import { BoBesshiSchedule1 } from "./BusinessOpportunityBesshiSchedule1";
import { BoBesshiSchedule2 } from "./BusinessOpportunityBesshiSchedule1";

// react-pdf 번들은 무거워 PDF 버튼을 눌러 보는 화면에서만 불러온다
const BoSettlementPdfButton = dynamic(() => import("./BoSettlementPdfButton").then((m) => m.BoSettlementPdfButton), { ssr: false });

type Detail = NonNullable<DeemedGiftResult["businessOpportunityDetail"]>;
type Form = NonNullable<Detail["form"]>;

function Shell({ title, testId, children, action }: { title: string; testId: string; children: React.ReactNode; action?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <div className="flex items-center gap-2">
          {action}
          <ExpandToggleButton open={open} onClick={() => setOpen(!open)} />
        </div>
      </div>
      <div className={open ? "block space-y-3" : "hidden print:block print:space-y-3"}>{children}</div>
    </div>
  );
}

const titleOf = (form: Form) => {
  const roster = form.roster;
  const nums = [roster ? 1 : 0, roster && boNeedsSchedule2(roster) ? 2 : 0, 3, form.years.some((y) => y.statement) ? 4 : 0].filter((n) => n > 0);
  return `신고서 양식 — 별지 제10호의4서식(본표)·부표 ${nums.join("·")}`;
};

/** 부표1·2 — 주주 명부로 비율을 계산한 경우만(본표 다음, 부표3 앞) */
function Roster12({ detail, form, identity }: { detail: Detail; form: Form; identity?: BusinessOpportunityIdentity }) {
  const roster = form.roster;
  if (!roster) return null;
  return (
    <>
      <BoBesshiSchedule1 detail={detail} form={form} roster={roster} identity={identity} />
      {boNeedsSchedule2(roster) && <BoBesshiSchedule2 roster={roster} identity={identity} />}
    </>
  );
}

export function BoBesshiDeemedSection({ detail, identity }: { detail: Detail; identity?: BusinessOpportunityIdentity }) {
  const form = detail.form;
  if (!form) return null;
  const s = detail.settlement;
  if (s) {
    const p = boSettlementSectionProps(s);
    return (
      <Shell title={titleOf(form)} testId="bo104-section" action={<BoSettlementPdfButton detail={detail} identity={identity} />}>
        <BoBesshiMainForm form={form} identity={identity} {...p} />
        <Roster12 detail={detail} form={form} identity={identity} />
        <BoBesshiScheduleB detail={detail} form={form} identity={identity} />
        <BoBesshiSchedule4 detail={detail} form={form} />
      </Shell>
    );
  }
  return (
    <Shell title={titleOf(form)} testId="bo104-section">
      <BoBesshiMainForm
        form={form}
        phase="initial"
        profit={form.years[0]?.profit ?? detail.profit}
        dividendDeduction={detail.dividendDeduction}
        value={detail.preDividendValue - detail.dividendDeduction}
        identity={identity}
        notes={["㉓~㉞ 세액 칸은 「증여세 계산하기」로 넘긴 증여세 결과 화면의 같은 서식에서 채워집니다."]}
      />
      <Roster12 detail={detail} form={form} identity={identity} />
      <BoBesshiScheduleB detail={detail} form={form} identity={identity} />
      <BoBesshiSchedule4 detail={detail} form={form} />
    </Shell>
  );
}

/** 증여세 결과 — 마법사 항목이 §45의4 하나뿐일 때만 세액 칸을 채운다(이 서식은 수증자별·수혜법인별) */
export function BoBesshiGiftSection({ detail, result, singleItem, identity }: { detail: Detail; result: GiftTaxResult; singleItem: boolean; identity?: BusinessOpportunityIdentity }) {
  const form = detail.form;
  if (!form || detail.settlement) return null;
  return (
    <Shell title={titleOf(form)} testId="bo104-gift-section">
      <BoBesshiMainForm form={form} identity={identity} {...boGiftSectionProps(detail, result, singleItem)} />
      <Roster12 detail={detail} form={form} identity={identity} />
      <BoBesshiScheduleB detail={detail} form={form} identity={identity} />
      <BoBesshiSchedule4 detail={detail} form={form} />
    </Shell>
  );
}
