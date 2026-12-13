"use client";

/**
 * 별지 제10호의3서식(본표 + 부표 5) 펼침 섹션 — 인쇄 시 자동 펼침(print-only-css-toggle). 계획: gift-related-corp-45-3-besshi10-3.plan.md PR-1.
 * - `RcBesshiDeemedSection`: 증여의제 결과 화면. **기존 수증자 선택(`rc-donee-selector`)을 따른다**(Q-2 — 카드 안에 별도 선택을 두지 않는다).
 *   세액 칸 ㉓~㉝는 증여세 마법사 결과가 있어야 채워지므로 빈칸(§45의4 `BoBesshiDeemedSection`과 같은 분담).
 *   인적사항·번호·관계·특수관계유형·부표5 ①②④⑤는 입력 폼의 `rcIdentity`(표시 전용)를 `identity`로 받는다 — 없으면 PR-3까지와 같은 화면.
 * - `RcBesshiGiftSection`: 증여세 결과 화면. 이관 항목의 슬림 echo로 같은 서식을 그리고, 항목이 이것 하나이고 이관 금액이 그대로일 때만
 *   ㉓~㉝를 증여세 결과(`aggregationExcludedDetail`)에서 채운다(Q-6). 표시 전용 입력은 이관 항목의 `relatedCorpIdentity`에서 읽는다.
 * PDF(PR-5): 증여세 결과 PDF의 `filing-form-10-3`은 `lib/pdf/GiftRelatedCorpBesshiPdf`가 같은 모델로 그리고, 증여의제 결과 카드 머리에는 `RcBesshiPdfButton`(세액 ㉓~㉝ 제외 서식 PDF)을 둔다.
 */

import dynamic from "next/dynamic";
import { useState } from "react";
import type { DeemedGiftResult } from "@/lib/tax-engine/gift-deemed/types";
import type { EstateItem, GiftTaxResult } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { RelatedCorpIdentity } from "@/lib/tax-engine/gift-deemed/related-corp-identity";
import { deriveRcBesshi, type RcBesshiResultLike } from "@/lib/calc/gift-deemed-rc-besshi";
import type { BoBesshiTaxCells } from "@/lib/calc/gift-deemed-bo-besshi";
import { pickRcRecipient, rcFormSlim, rcGiftSectionProps } from "@/lib/calc/gift-deemed-rc-form";
import { ExpandToggleButton } from "@/components/calc/results/shared/ExpandToggleButton";
import { RcBesshiMainForm } from "./RelatedCorpBesshiMainForm";
import { RcBesshiSchedule1 } from "./RelatedCorpBesshiSchedule1";
import { RcBesshiSchedule2 } from "./RelatedCorpBesshiSchedule2";
import { RcBesshiSchedule3 } from "./RelatedCorpBesshiSchedule3";
import { RcBesshiSchedule4Sheet } from "./RelatedCorpBesshiSchedule4";
import { RcBesshiSchedule5Sheet } from "./RelatedCorpBesshiSchedule5";

// react-pdf 번들은 무거워 PDF 버튼을 눌러 보는 화면에서만 불러온다 — 불러오기 전에는 아무것도 그리지 않는다(`BoSettlementPdfButton`과 같은 방식)
const RcBesshiPdfButton = dynamic(() => import("./RcBesshiPdfButton").then((m) => m.RcBesshiPdfButton), { ssr: false });

function Shell({ title, testId, children, action }: { title: string; testId: string; children: React.ReactNode; action?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-lg border p-3 space-y-2" data-testid={testId}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        {action}
        <ExpandToggleButton open={open} onClick={() => setOpen(!open)} />
      </div>
      <div className={open ? "block space-y-3" : "hidden print:block print:space-y-3"}>{children}</div>
    </div>
  );
}

const TITLE = "신고서 양식 — 별지 제10호의3서식(본표)·부표 1~5";

/**
 * 본표 → 부표1 → 부표2(작성 대상일 때만) → 부표3 → 부표4[n] → 부표5[n] — 서식 작성 순서. 부표4·5는 시트마다 1장씩(부표4 행·⑮⑯이 같은 출자관계는 한 장).
 * 부표1·2·3이 없는 옛 결과(`controller`·`ownership` echo 없음)는 해당 부표만 숨긴다. 모두 같은 `RcBesshiModel`에서만 읽는다
 */
function Form({ slim, tax, notes, identity }: { slim: RcBesshiResultLike; tax?: BoBesshiTaxCells; notes: string[]; identity?: Partial<RelatedCorpIdentity> | null }) {
  const model = deriveRcBesshi(slim, 0, identity);
  const recipient = slim.recipientBreakdown?.[0];
  if (!model.available || !recipient) return null;
  // ⑬ 1/1000 미만이라 이익 계산에서 제외된 출자관계는 어느 시트에도 없다(`model.sheets`) — 안내만
  const skipped = model.schedule5.filter((s) => s.sec13Excluded).length;
  const sheets = model.sheets;
  const hasSchedule4 = sheets.some((s) => s.schedule4);
  // 표시 전용 입력이 하나라도 있으면 «입력하지 않아 비워 둠» 안내 대신 «입력한 칸만 적음» 안내를 쓴다(입력이 없으면 PR-3까지의 문구 그대로)
  const hasInput = model.identity !== undefined;
  return (
    <>
      <RcBesshiMainForm model={model} recipientName={recipient.recipientName} tax={tax} notes={notes} />
      {model.schedule1 && <RcBesshiSchedule1 model={model.schedule1} />}
      {model.schedule2 && <RcBesshiSchedule2 model={model.schedule2} hasInput={hasInput} />}
      {model.schedule3 && <RcBesshiSchedule3 model={model.schedule3} sec18Known={slim.sec18Classification !== undefined} hasInput={hasInput} />}
      {sheets.map((sheet, i) => (
        <RcBesshiSchedule4Sheet key={`s4-${sheet.relationIndexes[0]}`} sheet={sheet} index={i} total={sheets.length} />
      ))}
      {hasSchedule4 ? (
        <p className="text-micro text-muted-foreground" data-testid="rc-form-s4-note">
          {hasInput
            ? "부표 4의 ② 사업자등록번호·③ 특수관계유형·⑭ 대표증여자 사업자등록번호는 입력한 칸만 적었고(입력하지 않은 칸은 빈칸 — 특수관계유형은 자동으로 정하지 않습니다), "
            : "부표 4의 ② 사업자등록번호·③ 특수관계유형·⑭ 대표증여자 사업자등록번호는 입력하지 않아 비워 두었고, "}
          ⑤ (부칙)제외매출액은 2016.12.31. 이전에 종료하는 사업연도용 칸이라(이 계산은
          2018.1.1. 이후만 계산) 비워 두었습니다. ⑧ 사유는 ⑥·⑦에 동시에 해당하는 호가 둘 이상이면 모두 적습니다.
        </p>
      ) : (
        <p className="text-micro text-muted-foreground" data-testid="rc-form-s4-note-old">
          부표 4는 매출처별 명세(이 화면의 계산 결과에 저장되는 값)가 없는 옛 계산 결과라 싣지 않았습니다 — 다시 계산하면 나옵니다.
        </p>
      )}
      {sheets.map((sheet, i) => (
        <RcBesshiSchedule5Sheet key={`s5-${sheet.relationIndexes[0]}`} sheet={sheet} index={i} total={sheets.length} />
      ))}
      <p className="text-micro text-muted-foreground" data-testid="rc-form-s5-note">
        {hasInput
          ? "부표 5의 ① 영업손익·② 세무조정·④ 산출세액·⑤ 공제·감면세액은 입력한 칸만 적었습니다(입력하지 않은 칸은 빈칸 — ③ 세무조정 후 영업손익·⑥ 차감후세액은 계산에 쓴 입력값 그대로이고 입력으로 덮어쓰지 않습니다). 부표 4 행과 ⑮·⑯이 같은 출자관계는 한 장에 함께 싣습니다."
          : "부표 5의 ① 영업손익·② 세무조정·④ 산출세액·⑤ 공제·감면세액은 입력하지 않아 비워 두었습니다(③ 세무조정 후 영업손익·⑥ 차감후세액만 계산에 씁니다). 부표 4 행과 ⑮·⑯이 같은 출자관계는 한 장에 함께 싣습니다."}
        {skipped > 0 && ` 간접보유비율 1천분의 1 미만이라 이익 계산에서 제외된 출자관계 ${skipped}건은 싣지 않았습니다.`}
      </p>
    </>
  );
}

export function RcBesshiDeemedSection({
  result,
  selectedDoneeIndex,
  identity,
}: {
  result: DeemedGiftResult;
  selectedDoneeIndex: number;
  /** 입력 폼의 표시 전용 값(`form.rcIdentity`) — 없거나 비었으면 PR-3까지와 같은 화면 */
  identity?: Partial<RelatedCorpIdentity> | null;
}) {
  const recipient = pickRcRecipient(result.recipientBreakdown, selectedDoneeIndex);
  const slim = recipient ? rcFormSlim(result, recipient) : undefined;
  if (!slim || !deriveRcBesshi(slim, 0).available) return null;
  return (
    <Shell title={TITLE} testId="rc-form-section" action={<RcBesshiPdfButton result={result} selectedDoneeIndex={selectedDoneeIndex} identity={identity} />}>
      <Form
        slim={slim}
        identity={identity}
        notes={["㉓~㉝ 세액 칸은 「증여세 계산하기」로 넘긴 증여세 결과 화면의 같은 서식에서 채워집니다. 서식은 위에서 고른 수증자(이관 대상) 1명분입니다."]}
      />
    </Shell>
  );
}

export function RcBesshiGiftSection({ item, result, singleItem, giftDate }: { item: Pick<EstateItem, "marketValue" | "relatedCorpForm" | "relatedCorpIdentity">; result: GiftTaxResult; singleItem: boolean; giftDate?: string }) {
  const slim = item.relatedCorpForm;
  if (!slim || !deriveRcBesshi(slim, 0).available) return null;
  const { tax, notes } = rcGiftSectionProps(item, result, singleItem, giftDate);
  return (
    <Shell title={TITLE} testId="rc-form-gift-section">
      <Form slim={slim} tax={tax} notes={notes} identity={item.relatedCorpIdentity} />
    </Shell>
  );
}
