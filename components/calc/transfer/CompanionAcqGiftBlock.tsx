"use client";

/**
 * 동반자산 증여 취득(gift) 입력 블록
 *
 * 증여 취득가액 = 증여세 신고가액 (또는 시가).
 *
 * ⚠️ 2026-08-11 — 증여자 취득일은 **단기보유 통산용이 아니다**.
 * 「소득세법」 §104②은 예외를 3개 호로 한정 열거하고 2호의 대상은
 * 「§97의2제1항에 **해당하는 자산**」(= 이월과세)뿐이므로, 단순 증여의 세율 보유기간은
 * 본문 원칙대로 **증여받은 날**부터다(법 §98 + 영 §162①5호).
 * 통산이 필요하면 취득원인에서 **「이월과세(증여)」**를 선택해야 한다.
 * 이 칸은 §97의2① 해당 여부 판정·비교과세 참고용으로 남긴다(선택 입력).
 * 계획서: docs/02-design/features/transfer-104-2-2-gift-carryover-scope.plan.md §1 D-1·D-4
 */

import Link from "next/link";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { BgSec159AcqLead } from "./BgSec159AcqLead";
import type { BgSec163_9ProvisoKind } from "@/lib/calc/bg-163-9-proviso";
import type { ReactNode } from "react";
import { MultiParcelSec163_9Notice } from "./inheritance/MultiParcelSec163_9Notice";

interface BlockProps {
  acquisitionDate: string; // 증여일
  onAcquisitionDateChange: (v: string) => void;
  donorAcquisitionDate: string;
  onDonorAcquisitionDateChange: (v: string) => void;
  fixedAcquisitionPrice: string;
  onFixedAcquisitionPriceChange: (v: string) => void;
  /**
   * 부담부증여인가 — 참이면 **신고가액 칸을 숨긴다** (2026-08-08 · 계획서 §10-5).
   *
   * 「소득세법 시행령」 제159조가 「양도로 보는 부분」의 취득가액을 채무비율로 정하고 엔진이
   * `acquisitionPrice`를 덮어쓰므로, 여기 적은 값은 계산에 도달하지 않는다(실측: 50억을 넣어도
   * 세액 불변 · 전 자산종류 동일). 매매 경로가 이미 같은 판단이다
   * (`CompanionAcqPurchaseBlock.tsx:262`). 날짜 두 칸은 보유기간·단기 통산에 쓰이므로 남긴다.
   */
  isBurdenedGift?: boolean;
  /**
   * 일반건물 부담부증여 · 시가 평가 · 의제취득일 전 증여 토지 — 그 파트의 ①(증여일 평가액)은 같은 카드의 「① 상증법 평가액」 칸이 받는다(PR-7b-6b).
   * 「입력란을 표시하지 않습니다」 안내가 그 칸과 모순되므로 이 경우에는 취득가액 자리를 비운다.
   */
  bgPartReportedElsewhere?: boolean;
  /** 부담부증여 안내 첫 문장(D-3m) — 취득가액이 취득시 기준시가 × 채무비율인가(기준시가 평가 · 담보 승). 미지정이면 그 문장(종전). */
  bgStdBasis?: boolean;
  /** §163⑨ 단서 구간(`bgSec163_9ProvisoKind`) */
  bgProvisoKind?: BgSec163_9ProvisoKind | null;
  /**
   * 신고가액 칸을 숨긴다 — 일반건물 분리 ON. 파트 카드(토지·건물)의 취득가액이 취득가액을 정하고 이 자산 전체 값은 세액에 쓰이지 않는다(⑧도 요구하지 않는다).
   * 필수로 표시된 쓰이지 않는 칸이 사용자를 헷갈리게 했다 — 매매 블록의 `hideAssetAcqAxis` 와 같은 처리다
   * (`docs/00-pm/gb-companion-gift-fixed-acq-price.plan.md` Q-2 a). 날짜 두 칸은 그대로다.
   */
  hideFixedAcquisitionPrice?: boolean;
  /**
   * 겸용주택(부담부증여 제외) — 증여일 평가액은 「주택 기준시가」·「상가 기준시가」 섹션의 주택분·상가분 「증여일 신고가액」 칸이 받고
   * 이 자산 전체 칸은 세액에 쓰이지 않는다(빈칸·6억·9억 같은 세액 — 실측 · ⑧ 요구 안 함 · ⑫ 면제). 칸 대신 그 칸을 가리키는 안내를 띄운다
   * — 상속 블록의 겸용 안내(`CompanionAcqInheritanceBlock` `isMixedUse`)와 같은 모양(`docs/00-pm/mixed-gift-fixed-acq-price.plan.md` Q-1 a).
   */
  mixedUseReportedElsewhere?: boolean;
  /** 다필지 토지 — 필지 칸이 취득가액이라 자산 전체 신고가액·부대비용 칸 대신 안내를 띄운다(`multiParcelIgnoresAssetSec163_9` · 3차 C-4) */
  parcelReportedElsewhere?: boolean;
  /** 증여일 칸의 검증 오류 이동 앵커 키(기본 `acquisitionDate`) — `CompanionAcqPurchaseBlock.types.ts`의 같은 prop */
  fieldAcquisitionDate?: string;
  /**
   * 아래에 「증여자와의 세대 관계」 칸이 붙는가(결정 #38-1, `calcGiftHouseholdFactVisible` + 첫 자산) — 참이면 증여자 취득일이
   * **필수**다(⑧ `giftHouseholdFactErrors`). 세대 통산의 기산 하한이고 엔진이 그 값 없이는 세대 사실을 반영하지 못한다.
   */
  donorDateRequiredForHousehold?: boolean;
  /** 부수토지 카드의 동일세대 질문에 「예」 — 증여자 취득일부터 거주요건을 판정해 필수다(`LandHouseholdField`) */
  donorDateRequiredForLandHousehold?: boolean;
  /** 증여 신고가액 칸 바로 아래에 붙는 「취득세 등 부대비용」 칸(`InheritanceIncidentalCostField`) — 신고가액 칸이 보일 때만 그린다 */
  incidentalCostSlot?: ReactNode;
}

export function CompanionAcqGiftBlock(props: BlockProps) {
  return (
    <div className="space-y-3 rounded-md border border-border bg-background p-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">증여일</label>
          <DateInput
            data-field={props.fieldAcquisitionDate ?? "acquisitionDate"}
            value={props.acquisitionDate}
            onChange={props.onAcquisitionDateChange}
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-sm font-medium">증여자 취득일</label>
          <DateInput
            data-field="donorAcquisitionDate"
            value={props.donorAcquisitionDate}
            onChange={props.onDonorAcquisitionDateChange}
          />
          <p className="text-caption text-muted-foreground">
            {props.donorDateRequiredForHousehold ? (
              <>필수 — 아래 증여자와의 세대 관계(1세대1주택 비과세 판정)에 씁니다. </>
            ) : props.donorDateRequiredForLandHousehold ? (
              <>필수 — 같은 세대면 이 날부터 토지분 거주요건을 판정합니다. </>
            ) : (
              <>선택 입력 — </>
            )}
            세율 보유기간은 <strong>증여받은 날</strong>부터입니다. 증여자 취득일로
            통산하려면 취득원인을 <strong>「이월과세(증여)」</strong>로 선택하세요 (소득세법 §104②2호).
          </p>
        </div>
      </div>

      <p className="text-caption text-muted-foreground">
        특수관계인(배우자·직계존비속 외)에게 증여받아 10년 안에 양도했다면 →{" "}
        <Link href="/calc/gift-resale-101-2" className="underline underline-offset-2" data-testid="gift-resale-link-gift">
          증여 후 우회양도 판정(§101②)
        </Link>
      </p>

      {!props.isBurdenedGift && props.parcelReportedElsewhere ? (
        <MultiParcelSec163_9Notice cause="gift" />
      ) : !props.isBurdenedGift && props.mixedUseReportedElsewhere ? (
        <ToneCard
          tone="violet"
          title="취득가액 — 겸용주택 증여일 평가액(주택분·상가분)"
          titleExtra={<LawArticleModal legalBasis="소득세법 시행령 §163 ⑨" label="소령 §163⑨" />}
        >
          <p className="text-xs text-violet-800 dark:text-violet-200">
            겸용주택(주택+상가)은 증여일 현재 상증법 §60~66 평가액을 주택분·상가분으로 나눠 아래
            &ldquo;주택 기준시가&rdquo;·&ldquo;상가 기준시가&rdquo; 섹션의 &ldquo;증여일 신고가액&rdquo; 칸에 입력합니다.
            자산 전체 증여 신고가액은 계산에 쓰이지 않으므로 이 화면에는 표시하지 않습니다.
          </p>
        </ToneCard>
      ) : (props.isBurdenedGift && props.bgPartReportedElsewhere) || (!props.isBurdenedGift && props.hideFixedAcquisitionPrice) ? null : props.isBurdenedGift ? (
        <ToneCard
          tone="amber"
          title="취득가액 — 부담부증여 §159 자동 산정"
          titleExtra={<LawArticleModal legalBasis="소득세법 시행령 §159" label="§159 부담부증여" />}
        >
          <p className="text-xs text-amber-800 dark:text-amber-200">
            <BgSec159AcqLead cause="gift" stdBasis={props.bgStdBasis ?? true} provisoKind={props.bgProvisoKind ?? null} />
            증여 신고가액을 이 칸에 따로 적어도 계산에 쓰이지 않으므로 입력란을 표시하지 않습니다. 위 <strong>증여일</strong>이 보유기간 기산일입니다
            (단순 증여의 세율 보유기간은 증여받은 날부터 — 소득세법 §104② 본문).
          </p>
        </ToneCard>
      ) : (
      <div className="space-y-1.5">
        <CurrencyInput
          label="증여 신고가액 (원)"
          data-field="fixedAcquisitionPrice"
          value={props.fixedAcquisitionPrice}
          onChange={props.onFixedAcquisitionPriceChange}
          required
          // 「소득세법 시행령」 §163⑨ 본문 괄호는 소스 서열을 **강행**으로 정한다 —
          // "「상속세 및 증여세법」 제76조에 따라 세무서장등이 결정·경정한 가액이 있는 경우
          // **그** 결정·경정한 가액**으로 한다**". 신고가액과 다르면 결정·경정액이 우선한다(U2-F).
          hint="증여세 신고서상 시가 또는 보충적평가액. 세무서장등이 결정·경정한 가액이 있으면 그 가액을 입력하세요."
        />
        <div className="flex flex-wrap items-center gap-1.5">
          <LawArticleModal legalBasis="소득세법 §97 ① 1호" label="§97①1호" />
          <LawArticleModal legalBasis="소득세법 시행령 §163 ⑨" label="§163⑨" />
        </div>
        {props.incidentalCostSlot}
      </div>
      )}
    </div>
  );
}
