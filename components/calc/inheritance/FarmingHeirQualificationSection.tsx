"use client";

/**
 * 영농상속공제 — 상속인별 자격 평가(부록 A)와 자격 충족 상속인 선택 (§16③·⑤·⑭)
 *
 * `FarmingEligibilitySection`에서 분리(800줄 정책). 저장값은 `FarmingInheritanceInput`의 `heirAssessments`·`qualifiedHeirIds`.
 */

import { farmingDecreeText } from "@/lib/tax-engine/data/farming-decree-article";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { deriveQualifiedHeirIds } from "@/lib/tax-engine/deductions/inheritance-deductions";
import { farmingRequiresWholeTransfer } from "@/lib/calc/farming-asset-eligibility";
import type {
  FarmingHeirAssessment,
  FarmingInheritanceInput,
} from "@/lib/tax-engine/types/inheritance-farming.types";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";
import { heirShortLabel } from "./HeirAllocationInput";
import { HEIR_RELATION_LABELS } from "./heir-relation-meta";
import { HeirAssessmentCard } from "./HeirAssessmentCard";
import { farmingIncomeArticle } from "@/lib/tax-engine/data/farming-income-article";

const HEIR_REQUIREMENT_LAW_REFS = [{ label: "§16③", legalBasis: "상속세및증여세법 시행령 §16③" }];

export interface FarmingHeirQualificationSectionProps {
  farming: FarmingInheritanceInput;
  /** 상속인만 (수유자·뒤 순위 친족 제외) */
  heirs: Heir[];
  /** 상속개시일 — 소득 기준 조문(상증령 §16)을 가른다 */
  deathDate?: string;
  onUpdate: (patch: Partial<FarmingInheritanceInput>) => void;
}

export function FarmingHeirQualificationSection({
  farming,
  heirs,
  deathDate,
  onUpdate: update,
}: FarmingHeirQualificationSectionProps) {
  /** 화면에 토글이 있는 자격자만 — 옛 이력에 남은 수유자 id는 계산에서 빠지므로(§16③ 상속인) 0명 안내도 이 목록으로 정한다 */
  const visibleQualifiedIds = farming.qualifiedHeirIds?.filter((id) => heirs.some((h) => h.id === id));
  // 상속인을 지워 1명만 남아도 지정이 남아 있으면 보인다 — 숨기면 「자격자 0명」을 되돌릴 길이 없다
  const showAssessments = heirs.length > 1 || (heirs.length > 0 && farming.heirAssessments !== undefined);
  const showQualified = heirs.length > 1 || (heirs.length > 0 && farming.qualifiedHeirIds !== undefined);
  const d = (s: string) => farmingDecreeText(s, deathDate);
  const wholeTransfer = farmingRequiresWholeTransfer(deathDate);
  const incomeArticle = farmingIncomeArticle(deathDate);

  return (
    <>
      {/* 부록 A — 상속인별 분리 자격 평가 (heirAssessments, 2026-05-22) */}
      {showAssessments && (
        <div className="space-y-2">
          <ToggleCard
            lawLinks="상증령"
            // 과거분의 소득 기준 항은 현행 본문과 달라 배지를 상속인 요건(§16③)에만 단다
            lawRefs={incomeArticle.isCurrent || farming.type === "corporate" ? undefined : HEIR_REQUIREMENT_LAW_REFS}
            tone="violet"
            size="sm"
            title="상속인별 자격 분리 평가 (부록 A)"
            description={
              farming.heirAssessments !== undefined
                ? `활성화 — 각 상속인 카드에서 ${farming.type === "corporate" ? "18세·2년·임원" : "18세·2년·거주·결격소득"} 별도 입력. 자격 충족자만 영농상속재산가액 자동 합산`
                : `체크 시 상속인별 ${farming.type === "corporate" ? "18세·2년·임원 분리 평가 (§16③)" : `18세·2년·거주·결격소득 분리 평가 (§16③ + ${incomeArticle.isCurrent ? "§16⑭" : incomeArticle.label})`}. 미체크 시 폼-수준 일괄 평가 (기본)`
            }
            checked={farming.heirAssessments !== undefined}
            onCheckedChange={(v) => {
              if (v) {
                // ON — heirs로 default assessments 초기화
                const defaults: FarmingHeirAssessment[] = heirs.map((h) => ({
                  heirId: h.id,
                  heirIsAdult: farming.heirIsAdult,
                  heirTwoYearFarming: farming.heirTwoYearFarming,
                  heirResidenceMet: farming.heirResidenceMet,
                  heirCorporateOfficer: farming.heirCorporateOfficer,
                  isDesignatedSuccessor: farming.isDesignatedSuccessor,
                  hasDisqualifyingIncome: farming.hasDisqualifyingIncome,
                  hasDisqualifyingGrossReceipt: farming.hasDisqualifyingGrossReceipt,
                }));
                update({ heirAssessments: defaults, qualifiedHeirIds: undefined });
              } else {
                update({ heirAssessments: undefined });
              }
            }}
          />

          {farming.heirAssessments !== undefined && (
            <div className="space-y-2">
              {heirs.map((h, idx) => {
                const assessment =
                  farming.heirAssessments!.find((a) => a.heirId === h.id) ?? {
                    heirId: h.id,
                    heirIsAdult: false,
                    heirTwoYearFarming: false,
                    heirResidenceMet: false,
                  };
                return (
                  <HeirAssessmentCard
                    key={h.id || idx}
                    farming={farming}
                    heir={h}
                    assessment={assessment}
                    deathDate={deathDate}
                    onUpdate={(next) => {
                      const list = farming.heirAssessments!.filter(
                        (a) => a.heirId !== h.id,
                      );
                      update({ heirAssessments: [...list, next] });
                    }}
                  />
                );
              })}
              {/* 자동 도출된 qualifiedHeirIds 안내 */}
              {(() => {
                const auto = deriveQualifiedHeirIds(farming, deathDate);
                if (auto === undefined) return null;
                return (
                  <div className="rounded-md border border-violet-300 bg-violet-100/60 dark:bg-violet-900/30 dark:border-violet-700 p-2">
                    <p className="text-caption font-semibold text-violet-900 dark:text-violet-100">
                      🤖 자동 자격자 도출 — {auto.length}명 / {heirs.length}명
                    </p>
                    <p className="text-micro text-violet-800 dark:text-violet-200">
                      {auto.length === 0
                        ? "자격 충족 상속인 없음 — 영농상속재산가액 0"
                        : `자격자: ${auto.map((id) => heirs.find((h) => h.id === id)?.name || id).join(", ")}`}
                    </p>
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* §16⑤ 본문 — 자격자 분배분 (F-11). PR5: heirAssessments 입력 시에도 명시 override 노출 */}
      {showQualified && (
        <div className="space-y-1.5">
          {farming.heirAssessments !== undefined ? (
            <>
              <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
                자격자 직접 조정 — {d("§16⑤ 본문")}
              </p>
              {visibleQualifiedIds?.length === 0 ? (
                <ZeroQualifiedNotice restore="자동 도출 결과로" />
              ) : (
                <p className="text-micro text-violet-700 dark:text-violet-300">
                  미선택 시 위 자동 도출 결과를 적용합니다. 직접 선택하면 자동 판정을 무시하고
                  명시 지정한 자격자 기준으로 영농상속재산가액이 산정됩니다. 협의분할을 입력하지 않은{" "}
                  {wholeTransfer
                    ? "자산에 비자격 법정상속인 몫이 있으면 공제하지 않습니다."
                    : "자산은 자격자의 법정상속분만 합산합니다."}
                </p>
              )}
            </>
          ) : (
            <>
              <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
                자격 충족 상속인 선택 ({d("§16⑤ 본문")})
              </p>
              {/* 🔴 IG-110: `undefined`(미선택)와 `[]`(전부 해제)는 화면상 모든 토글이 꺼진
                  «같은 모습»이지만 계산은 정반대다 — `undefined`는 전체 합산, `[]`는 자격자
                  0명이라 영농상속재산가액이 0이 된다(`resolveEffectiveQualifiedHeirIds`가
                  빈 배열을 그대로 돌려준다). 고정 문구로 전자만 설명하면 후자 상태에서
                  화면이 계산과 반대되는 규칙을 안내하게 된다. */}
              {visibleQualifiedIds?.length === 0 ? (
                <ZeroQualifiedNotice restore={wholeTransfer ? "선택 전 상태로" : "전체 합산으로"} />
              ) : (
                <p className="text-micro text-violet-700 dark:text-violet-300">
                  {wholeTransfer
                    ? "영농상속재산을 2명 이상이 받으면 골라야 계산합니다. 고른 상속인이 아닌 사람이 협의분할이나 법정상속분으로 일부라도 받으면 공제하지 않습니다."
                    : "미체크 시 전체 상속인이 자격 충족된 것으로 간주 (전체 영농자산 합산). 1명 이상 체크하면 해당 상속인 분배분만 영농상속재산가액에 합산되고, 협의분할을 입력하지 않은 자산은 그 상속인의 법정상속분만 합산됩니다."}
                </p>
              )}
            </>
          )}
          {heirs.map((h) => {
            const ids = farming.qualifiedHeirIds ?? undefined;
            const checked = ids !== undefined && ids.includes(h.id);
            return (
              <ToggleCard
                lawLinks="상증법"
                key={h.id}
                tone="violet"
                size="sm"
                title={heirShortLabel(h)}
                description={`관계: ${HEIR_RELATION_LABELS[h.relation]}`}
                checked={checked}
                onCheckedChange={(v) => {
                  const current = visibleQualifiedIds ?? [];
                  const next = v
                    ? [...current, h.id]
                    : current.filter((id) => id !== h.id);
                  // 1명 이상 체크 시 명시 배열, 모두 해제 시 빈배열(자격자 0명, §16⑤ 본문 0원 명시)
                  update({ qualifiedHeirIds: next });
                }}
              />
            );
          })}
          {farming.qualifiedHeirIds !== undefined && (
            <button
              type="button"
              onClick={() => update({ qualifiedHeirIds: undefined })}
              className="text-micro underline text-violet-700 dark:text-violet-300 hover:text-violet-900"
            >
              {farming.heirAssessments !== undefined
                ? "↺ 자동 도출 결과로 되돌리기"
                : wholeTransfer
                  ? "↺ 선택 전 상태로 되돌리기"
                  : "↺ 전체 상속인 자격 충족(요건 미입력 방식)으로 되돌리기"}
            </button>
          )}
          {/* PR5 — 명시 override가 자동 판정과 다를 때 경고 (중립적 사실) */}
          {(() => {
            if (
              farming.heirAssessments === undefined ||
              farming.qualifiedHeirIds === undefined
            )
              return null;
            const auto = deriveQualifiedHeirIds(farming, deathDate) ?? [];
            const manual = farming.qualifiedHeirIds;
            const differs =
              [...manual].sort().join(",") !== [...auto].sort().join(",");
            if (!differs) return null;
            return (
              <div className="rounded-md border border-amber-300 bg-amber-50/60 dark:bg-amber-900/30 dark:border-amber-700 p-2">
                <p className="text-caption font-semibold text-amber-800 dark:text-amber-200">
                  ⚠ 명시 지정이 자동 판정과 다릅니다
                </p>
                <p className="text-micro text-amber-700 dark:text-amber-300">
                  법령 자동 판정(§16③)과 다른 자격자를 지정했습니다. 명시 지정한 자격자
                  기준으로 영농상속재산가액이 산정됩니다.
                </p>
              </div>
            );
          })()}
        </div>
      )}
    </>
  );
}

function ZeroQualifiedNotice({ restore }: { restore: string }) {
  return (
    <p
      className="text-micro font-medium text-rose-700 dark:text-rose-300"
      data-testid="farming-qualified-zero-notice"
    >
      자격 충족 상속인 <strong>0명</strong>으로 지정된 상태입니다 — 영농상속재산가액이
      0이 되어 영농상속공제가 적용되지 않습니다. {restore} 되돌리려면 아래
      「↺ 되돌리기」를 누르세요.
    </p>
  );
}
