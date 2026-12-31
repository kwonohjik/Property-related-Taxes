/**
 * Table D — 사전증여 요약 (이미지 35 하단 재현).
 *
 * 데이터: priorGifts[] (input). beneficiaryType + doneeRelation 결합으로 관계 라벨 도출.
 * 엔진 변경 0 — PriorGift.computedTax 등 input 직접 echo.
 */
"use client";

import type { PriorGift, GiftPriorPropertyCategory } from "@/lib/tax-engine/types/inheritance-prior-gift.types";
import type { DonorRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { resolveBeneficiaryLabel } from "./source-summary-constants";
import { formatCellOrDash, formatGiftDate } from "./source-summary-helpers";
import { recordedGiftDeduction } from "@/lib/calc/prior-gift-tax-base-rule";

interface Props {
  priorGifts: PriorGift[];
}

const PROPERTY_CATEGORY_LABEL: Record<GiftPriorPropertyCategory, string> = {
  cash: "현금",
  real_estate_land: "토지",
  real_estate_individual_house: "개별주택",
  real_estate_apartment: "공동주택",
  real_estate_officetel: "오피스텔·상업용",
  real_estate_building: "일반건물",
  real_estate_acquisition_right: "부동산 취득권리",
  listed_stock: "상장주식",
  unlisted_stock: "비상장주식",
  financial: "금융재산",
  deposit: "예금",
  other: "기타",
};

// satisfies — DonorRelation 키가 빠지면 컴파일러가 잡는다(빠진 키는 `?? rel`로 원문 「none」이 보였다)
const DONOR_RELATION_LABEL = {
  spouse: "배우자",
  lineal_descendant: "직계비속",
  lineal_ascendant_adult: "직계존속",
  lineal_ascendant_minor: "직계존속(미성년)",
  other_relative: "기타친족",
  none: "비친족",
} satisfies Record<DonorRelation, string>;

function resolveDoneeRelationLabel(gift: PriorGift): string | undefined {
  const rel = gift.doneeRelation;
  if (!rel) return undefined;
  return DONOR_RELATION_LABEL[rel] ?? rel;
}

function resolveItemLabel(gift: PriorGift): string {
  if (gift.propertyCategory) return PROPERTY_CATEGORY_LABEL[gift.propertyCategory];
  if (gift.beneficiaryType === "corporate") return "대여금";
  return "기타";
}

function resolveDetailLabel(gift: PriorGift): string {
  const parts: string[] = [];
  if (gift.propertyName) parts.push(gift.propertyName);
  if (gift.propertyLocation && gift.propertyLocation !== gift.propertyName) {
    parts.push(gift.propertyLocation);
  }
  return parts.join(" ") || "-";
}

/** 증여재산공제 열 — 가액 − 과세표준에서 감정평가수수료를 뺀 값(과세표준이 없으면 0) */
function deductionOf(g: PriorGift): number {
  return g.giftTaxBase == null ? 0 : recordedGiftDeduction({ ...g, giftTaxBase: g.giftTaxBase });
}

/** 비고 — 가액 − 공제 − 감정평가수수료 = 과세표준이 되게, 수수료를 뺀 행에만 적는다 */
function appraisalFeeNote(g: PriorGift): string {
  if (g.giftTaxBase == null) return "";
  const fee = g.giftAmount - g.giftTaxBase - deductionOf(g);
  if (fee === 0) return "";
  // 음수 = 직전 회차 수수료가 더 큰 합산 회차
  return `${fee > 0 ? "감정평가수수료" : "직전 회차 감정평가수수료"} ${Math.abs(fee).toLocaleString("ko-KR")}`;
}

/** auto 모드(§53 자동 도출) 셀 표기 — 형제 InheritanceFilingFormTable과 동일 문구. */
const AUTO_DERIVED = "자동 도출(§53)";

export function PriorGiftSummaryTable({ priorGifts }: Props) {
  if (!priorGifts || priorGifts.length === 0) return null;

  const totalAmount = priorGifts.reduce((acc, g) => acc + g.giftAmount, 0);
  const totalDeduction = priorGifts.reduce((acc, g) => acc + deductionOf(g), 0);
  const totalBase = priorGifts.reduce(
    (acc, g) => acc + (g.giftTaxBase ?? 0),
    0,
  );
  // 영리법인 행은 산출세액을 `corporateGiftComputedTax`에 저장하고 `computedTax`는 두지 않는다
  // — 형제 표(InheritanceFilingFormTable:200)와 같은 분기를 쓴다. 종전에는 computedTax만 읽어
  // 영리법인 사전증여의 산출세액 칸·소계가 항상 공란이었다.
  // 상속인·수유자 행은 엔진 ⑫a와 같은 소스(giftTaxPaid — inheritance-allocation.ts computedTaxByDonee)를 쓴다.
  //   상속세 마법사는 기납부 증여세를 giftTaxPaid에만 저장하므로 computedTax로 읽으면 늘 공란이었다
  //   (RO2612 view-inheritance-10).
  const computedTaxOf = (g: (typeof priorGifts)[number]): number | undefined =>
    g.beneficiaryType === "corporate" ? g.corporateGiftComputedTax : g.giftTaxPaid;
  const totalComputed = priorGifts.reduce((acc, g) => acc + (computedTaxOf(g) ?? 0), 0);
  /** 전 회차가 auto(과세표준 미입력)면 공제·과세표준 소계는 의미가 없다. */
  const allAutoDerived = priorGifts.every((g) => g.giftTaxBase == null);

  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 dark:border-slate-700">
      <div className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/20 px-4 py-2">
        <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200">
          (4) 사전증여의 요약
        </h4>
      </div>
      <table className="w-full text-xs" data-testid="prior-gift-summary-table">
        <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <tr>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">관계</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">증여일시</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">증여물건</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">세부내역</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">증여재산가액</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">증여재산공제</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">증여세 과세표준</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">증여세 산출세액</th>
            <th className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">비고</th>
          </tr>
        </thead>
        <tbody>
          {priorGifts.map((gift, i) => {
            const deduction = deductionOf(gift);
            return (
              <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">
                  {resolveBeneficiaryLabel(
                    gift.beneficiaryType,
                    resolveDoneeRelationLabel(gift),
                  )}
                </td>
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">
                  {formatGiftDate(gift.giftDate)}
                </td>
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">
                  {resolveItemLabel(gift)}
                </td>
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5">
                  {resolveDetailLabel(gift)}
                </td>
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {gift.giftAmount.toLocaleString("ko-KR")}
                </td>
                {/* 상속세 마법사의 기본은 auto 모드이고, 그때 giftTaxBase는 undefined다
                    — 엔진이 derivePriorGiftTaxBase로 내부 도출한다(inheritance-tax.ts:94-96).
                    두 열을 「-」로만 두면 값이 없는 것처럼 읽히므로 형제 표
                    (InheritanceFilingFormTable.tsx:265)와 같은 라벨을 쓴다. */}
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {gift.giftTaxBase == null ? AUTO_DERIVED : formatCellOrDash(deduction)}
                </td>
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {gift.giftTaxBase == null ? AUTO_DERIVED : formatCellOrDash(gift.giftTaxBase)}
                </td>
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                  {formatCellOrDash(computedTaxOf(gift))}
                </td>
                <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center text-slate-600 dark:text-slate-400">
                  {gift.beneficiaryType === "corporate" ? "§28" : appraisalFeeNote(gift)}
                </td>
              </tr>
            );
          })}
          <tr className="bg-amber-50 font-semibold dark:bg-amber-950/40">
            <td
              colSpan={4}
              className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center"
            >
              소계
            </td>
            <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
              {totalAmount.toLocaleString("ko-KR")}
            </td>
            {/* 소계는 «직접 입력한 회차»만 더한 부분합이다. auto 회차뿐이면 0이 되는데,
                종전에는 formatCellOrDash를 거치지 않아 그 0이 그대로 찍혔다. */}
            <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
              {allAutoDerived ? AUTO_DERIVED : formatCellOrDash(totalDeduction)}
            </td>
            <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
              {allAutoDerived ? AUTO_DERIVED : formatCellOrDash(totalBase)}
            </td>
            <td className="border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
              {totalComputed.toLocaleString("ko-KR")}
            </td>
            <td className="border border-slate-200 dark:border-slate-700"></td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
