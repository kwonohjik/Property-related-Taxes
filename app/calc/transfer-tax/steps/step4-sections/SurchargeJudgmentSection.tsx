"use client";

/**
 * SurchargeJudgmentSection — ④ 주택수·중과 판정 (**중과 트랙**, Step 4 섹션).
 *
 * 800줄 정책 분리(2026-09-02). 호출측(Step4)이 `!surchargeSuspended` 게이트를 소유하고,
 * 이 컴포넌트는 그 분기의 본문만 그린다. 한시배제 창 안에서는 대신
 * `HouseCountExemptionInputs`만 뜬다 — 두 분기는 **배타**여야 한다(같은 배열을 두 컴포넌트가
 * 각각 patch하는 last-write-wins 방지).
 *
 * 비과세(§89①3호) 주택수 입력 3종은 `HouseCountExemptionInputs`로 뽑았다 — 두 분기가
 * 같은 JSX를 복제해 한쪽만 고쳐 갈라지는 것이 §155②③·§89② 결함의 원인이었다.
 * 여기 남는 것은 **중과 전용**인 「양도일 기준 조정대상지역」과 그 안내 팁이다.
 */

import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { Amendment2027NoticeCard } from "@/components/calc/transfer/Amendment2027NoticeCard";
import { SurchargeReliefQuestion } from "@/components/calc/transfer/SurchargeReliefQuestion";
import { RegulatedAreaField } from "@/components/calc/transfer/RegulatedAreaField";
import { calcEffectiveIsRegulatedAtTransfer, calcTransferRegulatedVerdict } from "@/lib/calc/effective-regulated-at-acquisition";
import { isOneHouseExemptionAsset } from "@/lib/calc/housing-like-asset";
import { HouseCountExemptionInputs } from "./HouseCountExemptionInputs";
import { houseRosterRendered } from "@/lib/calc/house-count-inputs-scope";
import {
  SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW,
  isWithinSurchargeSuspensionWindow,
} from "@/lib/tax-engine/legal-codes/transfer";
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import { gracePeriodInScope } from "@/lib/calc/grace-period-scope";
import { GRACE_PERIOD_CLAUSES_KO } from "./GracePeriodSection";
import { countExclusionRowApplies, countExclusionRowsInScope } from "@/lib/calc/house-count-exclusion-rows";
import { mergeContextOf } from "@/lib/calc/merge-house-origin";

/** 한시배제 종료일 표시 문자열 — 상수 단일 출처에서 파생(재연장 개정 시 문구 자동 추종, 하드코딩 금지) */
const SUSPENSION_END_KO = (() => {
  const [y, m, d] = SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end.split("-");
  return `${y}.${Number(m)}.${Number(d)}.`;
})();

export function SurchargeJudgmentSection({
  form,
  onChange,
  primaryKind,
  householdKind = primaryKind,
  primaryAcquisitionDate,
  householdForm = form,
  onHouseholdChange = onChange,
  suspended = false,
}: {
  form: TransferFormData;
  onChange: (d: Partial<TransferFormData>) => void;
  primaryKind: string;
  /**
   * NH-14 — 세대 보유 주택 명부(`HouseCountExemptionInputs`)의 기준 자산 종류. 첫 자산이 주택이 아니어도 함께 양도 주택이 있으면 그 주택이다.
   * 양도일 조정대상지역 토글·안내는 첫 자산(주소 자동 판정의 기준)에 묶여 있어 `primaryKind`를 그대로 쓴다.
   */
  householdKind?: string;
  primaryAcquisitionDate: string;
  /** NH-14 후속 — 세대 명부를 그리는 세대 기준 폼 뷰와 그 patch 경로(`household-facts-view.ts`). 미지정이면 `form`·`onChange`. */
  householdForm?: TransferFormData;
  onHouseholdChange?: (d: Partial<TransferFormData>) => void;
  /**
   * 한시배제 창 안 양도(`isSurchargeSuppressedForPrimary`) — 중과 전용 칸(조정대상지역·경과조치 나·다목)을 닫고 비과세 주택수 입력 3종만 둔다.
   * 같은 컴포넌트·같은 트리 위치라 원조합원 블록 날짜 입력 중 이 값이 뒤집혀도 위젯이 언마운트되지 않는다(MHS2612-MS-16·MS-24).
   */
  suspended?: boolean;
}) {
  // ④가 싣는 값과 같은 실효값 — 주소가 있으면 주소 판정(저장된 토글이 아니다), 없으면 토글.
  const transferVerdict = calcTransferRegulatedVerdict(form);
  const regulatedAtTransfer = calcEffectiveIsRegulatedAtTransfer(form);
  return (
    <section className="rounded-xl border border-violet-200 bg-violet-50/30 p-4 dark:border-violet-900/50 dark:bg-violet-950/20">
      <SectionHeader
        title={suspended ? "④ 주택수 판정 (비과세)" : "④ 주택수·중과 판정"}
        description={
          suspended
            ? "세대 보유 주택·분양권·상속주택·감면주택은 1세대1주택 비과세 판정의 주택수를 바꿉니다 — 중과 한시배제와 무관합니다"
            : "세대 전체 보유 주택·양도일 조정대상지역으로 다주택 중과를 판정합니다"
        }
      />
      <div className="space-y-3">
        {/*
          🔴 2026-08-26 이동(C1-01): 주택 1채 미만 세대의 분양권·입주권 목록은 **② 비과세 판정**
             섹션으로 옮겼다. 이 자리는 중과 트랙이라 한시배제 기간(2022-05-10~2026-05-09)에는
             섹션 전체가 안내 카드로 대체되어 사라지는데, 「소득세법」 §89②(주택 + 권리 보유
             세대의 주택 양도 → §89①3호 배제)은 **중과와 무관한 비과세 규칙**이라 그때도
             선언 경로가 있어야 한다.
          ⚠️ 아래 `HousesListSection`도 같은 `form.presaleRights`를 렌더한다.
             두 벌이 뜨면 같은 배열을 두 컴포넌트가 각각 patch해 마지막 것이 이긴다 —
             그래서 ②는 `houseRosterRendered`의 **부정**일 때만 연다.
        */}

        {/* 비과세 판정 주택수 입력 3종 (한시배제 분기와 공용 — 두 분기는 배타) */}
        {/* 목록 게이트 = 창 안 분기와 같은 술어(S1 후속 F-2 — 값이 남아 있으면 스칼라 < 2여도 보인다) */}
        {houseRosterRendered(form, householdKind) && (
          <HouseCountExemptionInputs
            form={householdForm}
            onChange={onHouseholdChange}
            hideGracePeriod={suspended}
            countExclusionEnabled={countExclusionRowsInScope(householdKind)}
            countExclusionApplies={(h) => countExclusionRowApplies(householdKind, h)}
            // §155④⑤ 합가 전 소유 쪽 — 판정 메뉴와 같은 파생(합가일 없으면 undefined, PR-2).
            mergeContext={mergeContextOf(form)}
          />
        )}

        {/* 양도일 기준 조정대상지역 — 중과세 판단 기준 (주택·재개발 완공 APT).
            분양권의 양도일 칸은 여기가 아니라 «세대 보유 주택 수» 곁에 있다(`HouseholdHousingCountSection`) — 이 섹션은 분양권에서 열리지 않을 수 있다.
            계획서 `docs/00-pm/regulated-rights-transfer-toggle.plan.md` Q-1 a. */}
        {/* 결정 #5(G7-6) — 주소(법정동코드)가 있으면 토글을 숨기고 엔진과 같은 자동 판정을 읽기 전용으로 보인다(없으면 토글). */}
        {!suspended && isOneHouseExemptionAsset(primaryKind) && (
          <RegulatedAreaField
            verdict={transferVerdict}
            autoLabel="양도일 기준 조정대상지역"
            autoTestId="transfer-regulated-transfer-auto"
            toggleTestId="transfer-is-regulated"
            toggleTitle="양도일 기준 조정대상지역"
            toggleSize="default"
            checked={form.isRegulatedArea}
            onCheckedChange={(v) => onChange({ isRegulatedArea: v, isRegulatedAreaTouched: true })}
            toggleDescription="소재지를 입력하면 읍·면·동·택지지구 예외까지 자동 판정합니다"
          />
        )}

        {/* 메시지 ① 중과 검토 안내 — 주택 + 양도시 조정대상이면 항상(1주택 포함, 단순 주의환기).
            한시배제 충족(B1: surchargeSuspended)이면 ④ 섹션 자체가 sky 안내 카드로 대체되어 이 팁은
            미도달 — 여기서는 B2(윈도우 내·보유 2년 미만)·B3(종료일 이후)의 혼선만 보강.
            (plan: step4-regulated-tip-surcharge-suspension) */}
        {!suspended && isOneHouseExemptionAsset(primaryKind) && regulatedAtTransfer && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 dark:bg-amber-950/40">
            <p className="font-medium">⚠️ 양도일 현재 조정대상지역</p>
            <p className="mt-0.5 text-caption leading-relaxed text-amber-800 dark:text-amber-200">
              조정대상지역 주택 양도는 중과세 적용 여부를 검토하세요.
            </p>
            {/* B2: 양도일은 한시배제 윈도우 내이나 보유 2년 미만 (충족 시 섹션 대체로 미도달) */}
            {isWithinSurchargeSuspensionWindow(form.transferDate) && !!primaryAcquisitionDate && (
              <p className="mt-0.5 text-caption leading-relaxed text-amber-800 dark:text-amber-200">
                보유 2년 미만은 다주택 중과 한시배제({GRACE_PERIOD_CLAUSES_KO}) 대상이 아닙니다(단기양도세율과
                비교 적용).
              </p>
            )}
            {/*
              B3: 양도일이 한시배제 종료일 이후 — 계약·허가 기반 경과조치 가능성 안내(자동판정 미지원).

              🔴 **안내가 가리키는 곳이 틀렸고, 아예 없을 수도 있었다** (2026-09-07 UI 리뷰).
                 ① 경과조치 입력(`GracePeriodSection`)은 이 안내보다 **위**인 같은 섹션의
                    `HouseCountExemptionInputs → HousesListSection` 안에 렌더된다 —
                    「아래 ④」는 방향이 반대다.
                 ② 더 중요한 것은 **존재 여부**다. 노출 게이트는
                    `gracePeriodInScope`(1세대 + 주택·조합원입주권·분양권 합 2 이상 + 주택 목록 **또는** 분양권 1건 이상 — MHS2612-MS-04)인데,
                    주택 목록은 (당시) 화면에 「정밀 중과세 판정용, 선택」이라 적힌 **선택 입력**이었다(결정 #41로 머리글에서 「선택」을 뺐다 — ⑧이 행 또는 「없음」을 요구한다).
                    비워 두면 입력 자체가 없는데 안내만 「거기서 판정합니다」라고 말했다.
              ⇒ 같은 술어로 문구를 갈라, 없으면 **여는 방법**을 알려 준다.
            */}
            {!!form.transferDate &&
              form.transferDate > SURCHARGE_SUSPENSION_TRANSFER_DATE_WINDOW.end && (
                <p className="mt-0.5 text-caption leading-relaxed text-amber-800 dark:text-amber-200">
                  {SUSPENSION_END_KO}까지 매매계약 체결(계약금 수령)·토지거래허가 신청분은
                  경과조치로 중과가 배제될 수 있습니다({GRACE_PERIOD_CLAUSES_KO} 나·다목 — 세대의 주택·조합원입주권·분양권
                  수에 따라 호가 갈립니다).
                  {gracePeriodInScope(form)
                    ? " 위 「다른 보유 주택 목록」 아래의 «중과 경과조치 조건» 입력에서 나·다목을 판정합니다."
                    : " 나·다목 판정 입력은 1세대이고 양도 주택을 포함해 주택과 조합원입주권·분양권이 합해 2 이상이며, «다른 보유 주택 목록» 또는 «분양권·입주권»에 1건 이상 입력하면 그 아래에 열립니다."}
                </p>
              )}
          </div>
        )}

        <SurchargeReliefQuestion
          form={form}
          onAssetChange={(index, patch) => onChange({ assets: form.assets.map((a, i) => (i === index ? { ...a, ...patch } : a)) })}
        />
        <Amendment2027NoticeCard form={form} ids={["surcharge_relief_2026"]} />
      </div>
    </section>
  );
}
