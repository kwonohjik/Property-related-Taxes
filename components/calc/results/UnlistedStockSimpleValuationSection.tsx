"use client";

/**
 * UnlistedStockSimpleValuationSection — 간편평가(보충적) 비상장주식 요약 평가조서.
 *
 * 정책:
 *   - 출력 전용 연결 (엔진·타입·API·validate 변경 0). estateItems만 받는 순수 섹션.
 *   - 간편평가(unlistedStockData) 자산만 대상 — 정식평가 V2(별지4 부표3)는 별도 섹션.
 *   - 계산 단일소스 = calcUnlistedStockPerShareValue (엔진과 동일 함수, dual-truth 0).
 *   - 상속세·증여세 결과뷰 공용.
 *   - 기본 접힘 + 펼치기(다른 섹션 통일). 인쇄 시 CSS 자동 펼침.
 */

import { useState } from "react";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";
import { isSimpleModeUnlisted } from "@/lib/calc/unlisted-valuation-mode";
import { evaluateUnlistedSimpleStock } from "@/lib/tax-engine/property-valuation-stock";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import { ExpandToggleButton } from "./shared/ExpandToggleButton";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { premiumMultiplierPercentLabel } from "@/lib/calc/max-shareholder-premium-display";
import { premiumExclusionDisplayLabel } from "@/lib/calc/max-shareholder-premium-display";
import { section54_1FloorPercentLabel } from "@/lib/tax-engine/property-valuation/section-54-1-floor-era";
import { section54_1EraNotices } from "@/lib/tax-engine/property-valuation/section-54-1-floor-era";
import { section54_4BasisText } from "@/lib/tax-engine/data/section-54-4-basis-labels";

export interface UnlistedStockSimpleValuationSectionProps {
  estateItems: EstateItem[];
  /** 평가기준일(상속개시일·증여일) — §54④ 단서 연혁 게이트(U-03), 엔진과 같은 값 */
  valuationDate?: string;
}

const AMT = "py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap";
const LBL = "py-1.5 px-2 text-left";

export function UnlistedStockSimpleValuationSection({
  estateItems,
  valuationDate,
}: UnlistedStockSimpleValuationSectionProps) {
  const [open, setOpen] = useState(false);

  const simpleItems = estateItems.filter(isSimpleModeUnlisted);
  if (simpleItems.length === 0) return null;
  // §54①·④ 평가기준일 연혁 고지 — 엔진 V1 warnings·V2 orchestrator와 같은 헬퍼 (U-19)
  const eraNotices = section54_1EraNotices(toOptionalDate(valuationDate));

  return (
    <section
      className="border border-border rounded-xl overflow-hidden"
      data-testid="unlisted-simple-valuation-section"
    >
      <div className="px-4 py-3 bg-muted/30 flex items-center justify-between gap-2">
        <h4 className="text-sm font-medium">
          비상장주식 평가조서 (간편) — {simpleItems.length}건
        </h4>
        <ExpandToggleButton open={open} onClick={() => setOpen((v) => !v)} tone="slate" />
      </div>

      <div className={open ? "block" : "hidden print:block"}>
        {simpleItems.map((it, i) => {
          const data = it.unlistedStockData!;
          // 세액 경로(computeStockValuation)와 같은 함수 — §54 1주당 + §63③ 최대주주 할증 (U-26)
          const sv = evaluateUnlistedSimpleStock(it, toOptionalDate(valuationDate))!;
          const v = sv.perShare;
          const ownedValue = sv.totalValue;
          const weightLabel = data.isRealEstateHeavy
            ? "순손익 2 : 순자산 3 (부동산과다보유법인)"
            : "순손익 3 : 순자산 2";
          return (
            <div
              key={it.id ?? i}
              className="p-3 border-t border-border first:border-t-0"
              data-testid={`unlisted-simple-item-${i}`}
            >
              <p className="text-xs font-semibold mb-2 text-muted-foreground">
                {it.name?.trim() || `비상장법인 ${i + 1}`}
              </p>
              <table className="w-full text-xs border-collapse">
                <tbody>
                  <tr className="border-b border-border/60">
                    <th className={`${LBL} font-medium text-muted-foreground`}>
                      발행주식총수
                    </th>
                    <td className={AMT}>{data.totalShares.toLocaleString("ko-KR")} 주</td>
                  </tr>
                  <tr className="border-b border-border/60">
                    <th className={`${LBL} font-medium text-muted-foreground`}>
                      보유주식수
                    </th>
                    <td className={AMT}>{data.ownedShares.toLocaleString("ko-KR")} 주</td>
                  </tr>
                  <tr className="border-b border-border/60">
                    <th className={LBL}>1주당 순손익가치 (§56)</th>
                    <td className={AMT}>{formatKRW(v.perShareIncomeValue)}</td>
                  </tr>
                  <tr className="border-b border-border/60">
                    <th className={LBL}>1주당 순자산가치 (§55)</th>
                    <td className={AMT}>{formatKRW(v.perShareAssetValue)}</td>
                  </tr>
                  <tr className="border-b border-border/60">
                    <th className={LBL}>가중평균 1주당 ({weightLabel})</th>
                    <td className={AMT}>{formatKRW(v.perShareWeightedValue)}</td>
                  </tr>
                  {/* U-27: §54④ 사유가 있으면 엔진이 §54① 단서 하한을 쓰지 않는다 — 하한 행 대신 §54④ 줄 */}
                  {data.assetValueOnlyReason ? (
                    <tr className="border-b border-border/60" data-testid={`unlisted-simple-item-${i}-section-54-4`}>
                      <th className={LBL} colSpan={2}>
                        {section54_4BasisText(data.assetValueOnlyReason, v.perShareFinalValue, v.perShareAssetValue)}
                      </th>
                    </tr>
                  ) : (
                    <tr className="border-b border-border/60">
                      <th className={LBL}>
                        {v.perShareMinRate > 0
                          ? `순자산가치 ${section54_1FloorPercentLabel(v.perShareMinRate)} 하한 (§54①)`
                          : "순자산가치 하한 (§54① — 평가기준일 2017.4.1. 전 하한 없음)"}
                      </th>
                      <td className={AMT}>{v.perShareMinRate > 0 ? formatKRW(v.perShareMinValue) : "—"}</td>
                    </tr>
                  )}
                  <tr className="border-b border-border font-semibold">
                    <th className={LBL}>1주당 평가액</th>
                    <td className={AMT}>{formatKRW(v.perShareFinalValue)}</td>
                  </tr>
                  {sv.premium.premiumRate > 0 && (
                    <tr className="border-b border-border font-semibold" data-testid={`unlisted-simple-premium-${i}`}>
                      <th className={LBL}>
                        최대주주 할증 후 1주당 (§63③ — 1주당 평가액 × {premiumMultiplierPercentLabel(sv.premium.premiumPercent)})
                      </th>
                      <td className={AMT}>{formatKRW(sv.premium.premiumPerShare)}</td>
                    </tr>
                  )}
                  {sv.premium.exclusionReason && (
                    <tr className="border-b border-border/60" data-testid={`unlisted-simple-premium-excluded-${i}`}>
                      <th className={LBL}>
                        최대주주 할증 배제 (§53⑧ — {premiumExclusionDisplayLabel(sv.premium.exclusionReason, sv.premium.smeExcludedBy)})
                      </th>
                      <td className={AMT}>0%</td>
                    </tr>
                  )}
                  <tr className="font-semibold">
                    <th className={LBL}>보유주식 평가액 (1주당 × 보유주식수)</th>
                    <td className={AMT}>{formatKRW(ownedValue)}</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-2 text-caption text-muted-foreground">
                ※ 시행령 §54 보충적 평가(간편). 최대주주등이면 §63③ 할증을 반영한 1주당 가액으로 계산했습니다.
              </p>
              {[...eraNotices, ...sv.premiumNotices].map((n) => (
                <p key={n} className="mt-1 text-caption text-amber-700 dark:text-amber-400">⚠️ {n}</p>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
