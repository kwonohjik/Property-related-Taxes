"use client";

/**
 * 별지 제10호의3서식(본표 + 부표 5) 펼침 섹션 — 인쇄 시 자동 펼침(print-only-css-toggle). 계획: gift-related-corp-45-3-besshi10-3.plan.md PR-1.
 * - `RcBesshiDeemedSection`: 증여의제 결과 화면. **기존 수증자 선택(`rc-donee-selector`)을 따른다**(Q-2 — 카드 안에 별도 선택을 두지 않는다).
 *   세액 칸 ㉓~㉝는 증여세 마법사 결과가 있어야 채워지므로 빈칸(§45의4 `BoBesshiDeemedSection`과 같은 분담).
 * - `RcBesshiGiftSection`: 증여세 결과 화면. 이관 항목의 슬림 echo로 같은 서식을 그리고, 항목이 이것 하나이고 이관 금액이 그대로일 때만
 *   ㉓~㉝를 증여세 결과(`aggregationExcludedDetail`)에서 채운다(Q-6).
 */

import { useState } from "react";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import { deriveRcBesshi, type RcBesshiResultLike } from "@/lib/calc/gift-deemed-rc-besshi";
import type { BoBesshiTaxCells } from "@/lib/calc/gift-deemed-bo-besshi";
import { pickRcRecipient, rcFormSlim, rcGiftSectionProps } from "@/lib/calc/gift-deemed-rc-form";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { RcBesshiMainForm } from "./RelatedCorpBesshiMainForm";
import { RcBesshiSchedule5Sheet } from "./RelatedCorpBesshiSchedule5";

function Shell({ title, testId, children }: { title: string; testId: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <ExpandToggleButton open={open} onClick={() => setOpen(!open)} />
      </div>
      <div className={open ? "block space-y-3" : "hidden print:block print:space-y-3"}>{children}</div>
    </div>
  );
}

const TITLE = "신고서 양식 — 별지 제10호의3서식(본표)·부표 5";

/** 본표 + 부표 5(관계마다 1장). 본표·부표 5는 같은 `RcBesshiModel`에서만 읽는다 */
function Form({ slim, tax, notes }: { slim: RcBesshiResultLike; tax?: BoBesshiTaxCells; notes: string[] }) {
  const model = deriveRcBesshi(slim, 0);
  const recipient = slim.recipientBreakdown?.[0];
  if (!model.available || !recipient) return null;
  // ⑬ 1/1000 미만이라 이익 계산에서 제외된 출자관계는 시트를 싣지 않는다(이익 0 — 안내만)
  const sheets = model.schedule5.filter((s) => !s.sec13Excluded);
  const skipped = model.schedule5.length - sheets.length;
  return (
    <>
      <RcBesshiMainForm model={model} recipientName={recipient.recipientName} tax={tax} notes={notes} />
      {sheets.map((row, i) => (
        <RcBesshiSchedule5Sheet key={row.relationIndex} row={row} sheet={i} total={sheets.length} grandTotal={i === sheets.length - 1 ? model.main?.total : undefined} />
      ))}
      <p className="text-micro text-muted-foreground" data-testid="rc-form-s5-note">
        부표 5의 ① 영업손익·② 세무조정·④ 산출세액·⑤ 공제·감면세액은 입력 칸이 없어 비워 두었습니다(③ 세무조정 후 영업손익·⑥ 차감후세액만 계산에 씁니다). 출자관계마다 한 장씩 싣습니다.
        {skipped > 0 && ` 간접보유비율 1천분의 1 미만이라 이익 계산에서 제외된 출자관계 ${skipped}건은 싣지 않았습니다.`}
      </p>
    </>
  );
}

export function RcBesshiDeemedSection({ result, selectedDoneeIndex }: { result: DeemedGiftResult; selectedDoneeIndex: number }) {
  const recipient = pickRcRecipient(result.recipientBreakdown, selectedDoneeIndex);
  const slim = recipient ? rcFormSlim(result, recipient) : undefined;
  if (!slim || !deriveRcBesshi(slim, 0).available) return null;
  return (
    <Shell title={TITLE} testId="rc-form-section">
      <Form slim={slim} notes={["㉓~㉝ 세액 칸은 「증여세 계산하기」로 넘긴 증여세 결과 화면의 같은 서식에서 채워집니다. 서식은 위에서 고른 수증자(이관 대상) 1명분입니다."]} />
    </Shell>
  );
}

export function RcBesshiGiftSection({ item, result, singleItem, giftDate }: { item: Pick<EstateItem, "marketValue" | "relatedCorpForm">; result: GiftTaxResult; singleItem: boolean; giftDate?: string }) {
  const slim = item.relatedCorpForm;
  if (!slim || !deriveRcBesshi(slim, 0).available) return null;
  const { tax, notes } = rcGiftSectionProps(item, result, singleItem, giftDate);
  return (
    <Shell title={TITLE} testId="rc-form-gift-section">
      <Form slim={slim} tax={tax} notes={notes} />
    </Shell>
  );
}
