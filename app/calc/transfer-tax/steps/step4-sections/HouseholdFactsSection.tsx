"use client";

import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { REDEVELOPMENT } from "@/lib/tax-engine/legal-codes";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { PresaleRightsSection } from "@/components/calc/transfer/PresaleRightsSection";
import { HouseholdHousingCountSection } from "./HouseholdHousingCountSection";
import { isHousingLike } from "@/lib/calc/housing-like-asset";
import { householdFactsOpenedByCompanion } from "@/lib/calc/household-facts-asset";
import { houseRosterRendered } from "@/lib/calc/house-count-inputs-scope";
import { presaleRightsPatchWithConfirmClear } from "@/lib/calc/household-house-count";
import { spouseHoldingQuestionApplies } from "@/lib/calc/spouse-holding-scope";

/**
 * Step4 「① 세대·주택 현황」 — 800줄 정책으로 `Step4.tsx`에서 기능 변경 0으로 분리(P-03-b 분리 커밋).
 * 부모가 계산한 도출값(주택 수·입주권 수·잠금)을 그대로 받는다 — 여기서 store에 쓰지 않는다.
 */
export function HouseholdFactsSection({
  form,
  onChange,
  householdKind,
  householdView,
  householdOnChange,
  exemptPrimary,
  derivedHouseholdHousingCount,
  houseCountLocked,
  derivedHouseholdRightCount,
  soldRightCount,
}: {
  form: TransferFormData;
  onChange: (d: Partial<TransferFormData>) => void;
  householdKind: string;
  householdView: TransferFormData;
  householdOnChange: (d: Partial<TransferFormData>) => void;
  exemptPrimary: AssetForm | undefined;
  derivedHouseholdHousingCount: number;
  houseCountLocked: boolean;
  derivedHouseholdRightCount: number;
  soldRightCount: number;
}) {
  /**
   * 토지만 출자한 조합원입주권 — §89①4호 비과세는 **같은 세대가 철거 대상 건물을 소유**한 경우에만 성립한다(#13).
   *
   *   §89①4호 본문: 「…관리처분계획의 인가일… 현재 제3호가목에 해당하는 **기존주택을 소유하는
   *     세대**」 ⇒ 토지만 출자했고 세대도 그 건물을 소유하지 않았다면 불성립. 세대원이 건물을 가졌다면 성립할 여지가 있다
   *     (재산세과-1748).
   *   §95② 단서: 「1세대 1주택…에 해당하는 **자산**」 ⇒ 종전자산이 주택이 아니면 표2 진입 불가 — 세대원 건물 소유 「예」로 가·나목이 성립하면 표2(#13 조건 4 · 2026-10-12).
   *
   * 🔴 「1세대 해당」 토글은 **잠그지 않는다** — 1세대 성립은 프로그램이 판정하지 않고 사용자 선언으로 받는다(Q-3′).
   *    토지 출자의 불성립은 1세대 문제가 아니라 §89①4호 본문(기존주택 소유) 문제이고, 판정 메뉴의 「세대원 건물 소유」 선언과
   *    결과 고지가 말한다. subject fallback은 API 변환·validate와 동일(미입력 시 입주권 자산 → "right").
   */
  // 대상은 세대 기준 자산이다 — 첫 자산이 토지여도 함께 양도하는 입주권이 기준이면 그 입주권(`exemptPrimary` = 세대 기준 폼 뷰의 첫 자산).
  const isLandContributedRight =
    exemptPrimary?.redevOriginalAssetType === "land" &&
    (exemptPrimary?.redevSubject || (householdKind === "right_to_move_in" ? "right" : "apt")) === "right";
  const isOneHouseholdEffective = form.isOneHousehold;

  return (
    <>
      {/* 주택·입주권·분양권: 1세대 여부 + 주택 수 + 거주기간 + 조정대상지역 */}
      {isHousingLike(householdKind) && (
        <section className="rounded-xl border border-sky-200 bg-sky-50/30 p-4 dark:border-sky-900/50 dark:bg-sky-950/20">
        <SectionHeader title="① 세대·주택 현황" />
        <div className="space-y-3">
          {/* NH-14 — 첫 자산이 주택이 아닌데 함께 양도하는 주택 때문에 이 칸이 열렸다. 그 주택이 세대 사실을 첫 자산의 폼 값으로 받는다. */}
          {householdFactsOpenedByCompanion(form) && (
            <ToneCard tone="sky" title={`함께 양도하는 ${householdKind === "right_to_move_in" ? "조합원입주권" : "주택"}의 세대·주택 현황`}>
              <p className="text-caption leading-relaxed text-sky-800 dark:text-sky-300" data-testid="household-facts-companion-notice">
                {householdKind === "right_to_move_in"
                  ? "첫 자산이 주택이 아니어도, 함께 양도하는 조합원입주권의 §89①4호 비과세 판정은 이 세대 현황(1세대 여부·세대 보유 주택·분양권·입주권)을 사용합니다."
                  : "첫 자산이 주택이 아니어도, 함께 양도하는 주택의 1세대1주택 비과세·다주택 중과 판정은 이 세대 현황(1세대 여부·세대 보유 주택·분양권·입주권)을 사용합니다."}
                양도일 현재 기준으로 입력하세요.
              </p>
            </ToneCard>
          )}
          {/* 1세대 여부 */}
          <ToggleCard
            data-field="isOneHousehold"
            checked={isOneHouseholdEffective}
            onCheckedChange={(v) => onChange({ isOneHousehold: v })}
            title="1세대 해당"
            description="독립적인 생계를 유지하는 세대"
            tone="violet"
          />
          {isLandContributedRight && (
            <div
              className="rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2 text-caption leading-relaxed text-amber-900 dark:text-amber-200 dark:bg-amber-950/40"
              data-testid="land-contributed-right-notice"
            >
              <p className="font-medium">토지만 출자한 조합원입주권</p>
              <p className="mt-0.5">
                §89①4호 비과세는 관리처분계획 인가일과 양도일 현재 <b>같은 세대가 철거 대상 건물(기존주택)을 소유</b>한 경우에만 성립합니다
                (소득세법 §89①4호 본문 · 재산세과-1748). 그 선언은 판정 메뉴 §89①4호 카드에서 받습니다
                {exemptPrimary?.redevLandHouseholdOwnedBuilding === "yes"
                  ? " — 「예」로 선언되어 있습니다."
                  : exemptPrimary?.redevLandHouseholdOwnedBuilding === "no"
                    ? " — 「아니오」로 선언되어 비과세·고가 안분을 적용하지 않습니다."
                    : " — 선언이 없어 비과세·고가 안분을 적용하지 않습니다(확인 필요)."}
                {" "}장기보유특별공제 표2(1세대1주택 우대)도 「예」로 선언해 비과세 요건이 성립할 때만 적용합니다(§95② 단서).
              </p>
            </div>
          )}

          <HouseholdHousingCountSection
            form={form}
            onChange={onChange}
            primaryKind={householdKind}
            derivedHouseholdHousingCount={derivedHouseholdHousingCount}
            houseCountLocked={houseCountLocked}
          />

          {/*
            세대 보유 조합원입주권 수 — right_to_move_in 자산 유형에서만 노출 (§89①4호 본문 판정).
            PR-D(2026-10-05, 계획서 §4-6 Q-20) — 숫자 칸(0/1/2+)이 아래 「분양권·입주권」 목록과
            같은 사실의 **이중 입력**이었다(V-5). 숫자 칸을 없애고 양도 대상 입주권 1개 + 목록의
            조합원입주권(`type: "redevelopment_right"`) 항목 수로 도출한다 — ④ 단건·다건과 같은
            leaf(`resolveHouseholdRightCount`, 3중 패턴).
          */}
          {householdKind === "right_to_move_in" && (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium">세대 보유 조합원입주권 수</label>
              <p className="text-sm" data-testid="household-right-count-derived">
                {derivedHouseholdRightCount}개
                <span className="ml-1.5 text-xs text-muted-foreground">
                  (이번에 양도하는 입주권 {soldRightCount}개 + 아래 목록의 조합원입주권 항목 수로 자동 산정됩니다)
                </span>
              </p>
              {/*
                §89①4호 가목 본문 요건 안내 — 분양권 보유 여부는 **아래 목록이 정본**이라 「없음」 확인이 있을 때만
                「미보유」를 적는다(S15-13 — 입주권 항목만 있는 목록은 입주권 수가 2가 되어 이 안내가 숨는다). 목록에 분양권이 있으면 가·나목 모두 분양권 요건을 받는다 — 2022.1.1. 전 취득분
                적용 범위는 법률 제18578호 부칙 제7조 ②·③(법제처 실독)이라 여기서 충족·불성립을 가르지 않는다.
              */}
              {isOneHouseholdEffective && derivedHouseholdRightCount === 1 && form.householdHousingCount === "0" && (
                <div
                  className="rounded-lg border border-violet-200 bg-violet-50/40 px-3 py-2 text-xs text-violet-900 dark:text-violet-200 dark:bg-violet-950/40"
                  data-testid="one-right-requirement-notice"
                >
                  <p className="font-medium">1세대1입주권 비과세 요건 (양도일 현재)</p>
                  <p className="mt-0.5 text-caption leading-relaxed text-violet-800 dark:text-violet-200">
                    {form.presaleRights.some((p) => p.type === "presale_right") ? (
                      <>
                        다른 주택 없음(0채) + 1입주권만(1개)이 입력되어 있습니다. 가목·나목은 <b>분양권을 보유하지 않을 것</b>도
                        요구하며, 아래 목록의 분양권이 이 요건에 걸리는지는 입주권 취득일(관리처분계획인가일)과 분양권 취득일
                        (2022.1.1. 전·후)에 따라 갈립니다 — {REDEVELOPMENT.ONE_RIGHT_PRESALE_ADDENDUM}.
                      </>
                    ) : form.householdNoPresaleRightsConfirmed ? (
                      <>다른 주택 없음(0채) + 1입주권만(1개) + <b>분양권 미보유</b>로 입력되어 있습니다.</>
                    ) : (
                      <>
                        다른 주택 없음(0채) + 1입주권만(1개)이 입력되어 있습니다. 가목·나목은 <b>분양권을 보유하지 않을 것</b>도
                        요구하므로 아래에서 분양권 보유 여부를 입력하세요.
                      </>
                    )}{" "}
                    인가일 기준 보유·거주요건(§89①3호 가목 기존주택 소유)은 판정 메뉴에서 선언한 사실을 1단계 「판정 불러오기」로 가져오며, 이 화면에서는 수정할 수 없습니다.
                  </p>
                </div>
              )}

              {/*
                세대 보유 분양권·입주권 — §89①4호 가목 「다른 주택 **또는 분양권**을 보유하지
                아니할 것」 + 본문 「조합원입주권을 1개 보유한 1세대」(위 입주권 수도 이 목록에서
                도출한다). ④ 주택수·중과 판정 섹션은 세대 주택 2채 이상에서만 이 목록을 렌더하는데,
                가목이 요구하는 상태는 「주택 0채」라 **분양권을 선언할 경로가 전무했다**(L1-03).
                ④ 목록이 렌더 중이면 중복이므로 그 술어(`houseRosterRendered`)의 부정일 때만 연다 — 값은 같은 `form.presaleRights`다.
              */}
              {!houseRosterRendered(householdView, householdKind) && (
                <PresaleRightsSection
                  rights={householdView.presaleRights}
                  onChange={(presaleRights) => householdOnChange(presaleRightsPatchWithConfirmClear(presaleRights))}
                  showSpouseOwned={spouseHoldingQuestionApplies(householdView)}
                  primaryKind={householdKind}
                  confirmed={householdView.householdNoPresaleRightsConfirmed}
                  onConfirmedChange={(v) => householdOnChange({ householdNoPresaleRightsConfirmed: v })}
                  transferDate={householdView.transferDate}
                  askRightValue // SR1225-43
                />
              )}
            </div>
          )}

        </div>
        </section>
      )}
    </>
  );
}
