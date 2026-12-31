"use client";

/**
 * FamilyBusinessDetailCard — ② 가업상속공제 펼침 (§18의2)
 * 기존 FamilyBusinessDeductionDetailRow 로직 흡수 + 한도표 3행 추가
 * 소비: result.deductionDetail.familyBusinessDetail
 */

import { resolveFamilyBusinessHeirId } from "@/lib/tax-engine/deductions/family-business";
import { familyBusinessReasonLabel } from "@/lib/calc/family-business-reason-label";
import { deductsFamilyBusinessSecuredDebt } from "@/lib/tax-engine/deductions/family-business-value";
import { useState } from "react";
import { formatKRW } from "@/components/calc/inputs/CurrencyInput";
import type {
  FamilyBusinessDeductionDetail,
  FamilyBusinessRequirementKey,
} from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { Heir, HeirRelation } from "@/lib/tax-engine/types/inheritance-gift.types";
import { formatBillion, DetailTable, DetailRow, SubTotalRow, ExpandButton, PrintExpandable } from "./shared";
import { familyBusinessCap } from "@/lib/tax-engine/deductions/family-business";
import { usesPre2016FamilyBusinessNumbering } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { familyBusinessOfficerItem } from "@/lib/tax-engine/deductions/family-business-article-refs";
import { inheritanceDeductionArticles } from "@/lib/tax-engine/data/inheritance-deduction-article";
import { shortArticle } from "@/lib/tax-engine/data/inheritance-deduction-article";

/** 가업상속인명 resolve — id 직접노출 금지 (feedback_no_internal_id_in_result) */
function resolveHeirName(heirId: string | undefined, heirs: Heir[] | undefined): string {
  if (!heirId || !heirs) return "미지정";
  const heir = heirs.find((h) => h.id === heirId);
  if (!heir) return "미지정";
  if (heir.name?.trim()) return heir.name.trim();
  const RELATION_LABEL: Record<HeirRelation, string> = {
    spouse: "배우자",
    child: "자녀",
    lineal_ascendant: "직계존속",
    sibling: "형제자매",
    other: "기타",
    legatee: "수유자",
    corporate: "영리법인",
  };
  return RELATION_LABEL[heir.relation] ?? heir.relation;
}

/** 판정 출처 문구. legacy = 날짜·지분으로 판정하지 않은 항목 — 고른 값이 있는지 없는지를 말한다 */
function sourceLabel(
  requirements: NonNullable<FamilyBusinessDeductionDetail["resolvedRequirements"]>,
  key: FamilyBusinessRequirementKey,
): string {
  const source = requirements.source[key];
  if (!source) return "—";
  const waived = requirements.waived?.[key];
  if (waived) return waived === "spouse" ? "배우자 간주 충족" : "기회발전특구 특례 면제";
  if (source === "auto") return "자동판정";
  if (source === "override") return "수동 보정";
  // 값이 실리기 전에 저장한 이력
  const met = requirements.met?.[key];
  if (met === undefined) return "자동판정 안 함";
  return met ? "직접 선택" : "판정 자료 없음";
}

/**
 * 한도표 — 영위 연수별 (§18의2 ①). 상속개시일 시기별 한도·구간 경계(2014~2017 15·20년)를
 * 엔진 헬퍼 familyBusinessCap에서 그대로 읽는다 — 아래 「적용한도」(엔진 값)와 같은 시기 표가 된다
 * (UI 자체 표 금지 — RO2612 view-inheritance-11). 10~40년을 훑어 한도가 바뀌는 연수를 구간 경계로 쓴다.
 */
function buildCapTable(deathDate?: string): { label: string; cap: number }[] {
  const bands: { from: number; to?: number; cap: number }[] = [];
  for (let years = 10; years <= 40; years++) {
    const cap = familyBusinessCap(years, deathDate);
    const last = bands[bands.length - 1];
    if (last && last.cap === cap) continue;
    if (last) last.to = years;
    bands.push({ from: years, cap });
  }
  return bands.map((b) => ({
    label: b.to ? `${b.from}년 이상~${b.to}년 미만` : `${b.from}년 이상`,
    cap: b.cap,
  }));
}

interface Props {
  detail?: FamilyBusinessDeductionDetail;
  triggerLabel: string;
  triggerValue: string;
  /** 가업상속인명 resolve용 — heirId→name (feedback_no_internal_id_in_result) */
  heirs?: Heir[];
  /** 가업상속인 heirId — detail.resolvedRequirements와 함께 노출 */
  heirId?: string;
  /** 상속개시일 — 영위 연수별 한도표 시기 구분 (§18의2① 개정연혁) */
  deathDate?: string;
}

export function FamilyBusinessDetailCard({ detail, triggerLabel, triggerValue, heirs, heirId, deathDate }: Props) {
  const [open, setOpen] = useState(false);

  const hasExpandable = detail !== undefined;
  // 상속인이 1명이면 고르지 않아도 자동으로 정해진다 — 엔진과 같은 규칙으로 이름을 보인다
  const autoHeirId = heirs ? resolveFamilyBusinessHeirId(heirs, heirId) : heirId;
  const fbHeirIds = detail?.heirShare?.heirIds ?? (autoHeirId ? [autoHeirId] : []);

  return (
    <>
      <div className="flex items-center justify-between px-4 py-2.5">
        <span className="text-sm">{triggerLabel}</span>
        <span className="flex items-center gap-1">
          <span className="font-mono text-sm">{triggerValue}</span>
          {hasExpandable && (
            <ExpandButton expanded={open} onClick={() => setOpen((v) => !v)} />
          )}
        </span>
      </div>

      {/* 빠진 사유는 카드를 펼치지 않아도 보인다 */}
      {detail && !detail.eligible && detail.ineligibleReasons && detail.ineligibleReasons.length > 0 && (
        <div className="mx-4 mb-2 rounded-md border border-rose-300 bg-rose-50 dark:bg-rose-950/20 dark:border-rose-800 p-2 space-y-1">
          <p className="text-caption font-semibold text-rose-800 dark:text-rose-200">
            가업상속공제 자격 미충족 — 공제 적용 불가
          </p>
          <ul className="space-y-0.5 text-micro text-rose-700 dark:text-rose-300 list-disc pl-4">
            {detail.ineligibleReasons.map((r, i) => (
              <li key={i}>{familyBusinessReasonLabel(r, { deathDate, isMedium: detail.enterpriseSize ? detail.enterpriseSize === "medium" : detail.mediumGuard !== undefined }) ?? r}</li>
            ))}
          </ul>
        </div>
      )}

      {/* 기업별 판정에서 뺀 가업 */}
      {detail?.excludedBusinesses && (
        <div
          className="mx-4 mb-2 rounded-md border border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-800 p-2 space-y-1"
          data-testid="fb-excluded-businesses"
        >
          <p className="text-caption font-semibold text-amber-800 dark:text-amber-200">공제에서 뺀 가업</p>
          <ul className="space-y-0.5 text-micro text-amber-800 dark:text-amber-300 list-disc pl-4">
            {detail.excludedBusinesses.map((b, i) => (
              <li key={i}>
                {b.label} — {familyBusinessReasonLabel(b.reason, { deathDate, isMedium: b.enterpriseSize === "medium" })}
              </li>
            ))}
          </ul>
        </div>
      )}

      {detail && (
        <PrintExpandable open={open}>
        <>
          {/* 직접 입력 모드 */}
          {detail.usedDirectInput && (
            <div className="mx-4 mb-2 rounded-md border border-violet-200 bg-violet-50 dark:bg-violet-950/20 dark:border-violet-800 p-2">
              <p className="text-caption text-violet-700 dark:text-violet-300">
                ⓘ 가업상속공제 직접 입력 모드 — 요건 판정 우회 (한도 {formatBillion(detail.appliedCap)}). 사후관리 위반 시 추징 (가업상속 사후관리 계산기에서 확인).
              </p>
            </div>
          )}

          {/* 복수가업 순차공제 (상증령 §15④ · 상증칙 §5) */}
          {detail.eligible && !detail.usedDirectInput && detail.multipleBusinessDetail && (
            <DetailTable>
              <div className="px-3 py-1 text-caption font-semibold text-muted-foreground bg-muted/30">
                복수가업 순차공제 ({usesPre2016FamilyBusinessNumbering(deathDate) ? "당시 조문 없음 — 확인 필요" : "상증령 §15④ · 상증칙 §5"}) — 총한도{" "}
                {formatBillion(detail.multipleBusinessDetail.totalCap)}
              </div>
              {detail.multipleBusinessDetail.lineItems.map((li) => (
                <DetailRow
                  key={li.order}
                  label={`${li.order}순위 ${li.label ?? `영위 ${li.operatingYears}년`}${li.ofzExempt && !detail.ofzExemptionActive ? " (기회발전특구 특례)" : ""} — 잔여 ${formatBillion(li.remainingTotalCapBefore)} · 가액 ${formatKRW(li.value)} · 개별한도 ${formatBillion(li.individualCap)} 중 가장 작은 금액`}
                  value={formatKRW(li.deduction)}
                />
              ))}
              <SubTotalRow
                label="복수가업 공제 합계"
                value={formatKRW(detail.multipleBusinessDetail.totalDeduction)}
                tone="blue"
              />
            </DetailTable>
          )}

          {/* 자격 충족 — 단일 가업 한도표 + 공제액 */}
          {detail.eligible && !detail.usedDirectInput && !detail.multipleBusinessDetail && (
            <DetailTable>
              <div className="px-3 py-1 text-caption font-semibold text-muted-foreground bg-muted/30">
                영위 연수별 한도 ({shortArticle(inheritanceDeductionArticles(deathDate).familyDefinition)})
              </div>
              {buildCapTable(deathDate).map((row) => (
                <DetailRow
                  key={row.label}
                  label={row.label}
                  value={formatBillion(row.cap)}
                  muted
                />
              ))}
              <DetailRow
                label={`영위 ${detail.operatingYears}년 → 적용한도`}
                value={formatBillion(detail.appliedCap)}
              />
              {detail.heirShare && detail.heirShare.grossValue !== detail.heirShare.receivedValue && (
                <DetailRow
                  label={`가업으로 분류한 자산 전체 (${deductsFamilyBusinessSecuredDebt(deathDate) ? "담보채무·" : ""}임대 부분·사업무관자산 차감 후)`}
                  value={formatKRW(detail.heirShare.grossValue)}
                  indent
                  muted
                />
              )}
              {detail.autoDerivedValue !== undefined && detail.autoDerivedValue > 0 && (
                <DetailRow
                  label={
                    detail.heirShare
                      ? `가업상속인이 받은 몫${detail.heirShare.usedLegalShare ? " (협의분할이 없는 자산은 법정상속분)" : ""}`
                      : "가업으로 분류한 자산 합계"
                  }
                  value={formatKRW(detail.autoDerivedValue)}
                  indent
                  muted
                />
              )}
              {detail.manualValue !== undefined && (
                <DetailRow
                  label="직접 입력한 가업상속재산가액"
                  value={formatKRW(detail.manualValue)}
                  indent
                  muted
                />
              )}
              <SubTotalRow
                label="가업상속공제액"
                value={formatKRW(detail.deduction)}
                tone="blue"
              />
            </DetailTable>
          )}

          {/* 기회발전특구 특례 */}
          {detail.ofzExemptionActive && (
            <div className="mx-4 mb-2 rounded-md border border-emerald-200 bg-emerald-50/60 dark:bg-emerald-950/20 dark:border-emerald-800 p-2 text-micro text-emerald-800 dark:text-emerald-300">
              <p className="font-semibold">기회발전특구 특례 적용 (상증령 §15㉕)</p>
              <p>본사 특구 소재·이전 + 상시근무인원 50% 이상 → 2년 내 대표이사 취임 요건 면제 (가업이 둘 이상이면 기업별로 판단)</p>
            </div>
          )}

          {/* 중견기업 200% 판정 — 가업상속인마다 (별지 제1호서식 부표 1 라.) */}
          {detail.mediumGuard && (
            <div className="mx-4 mb-2 rounded-md border border-sky-200 bg-sky-50/60 dark:bg-sky-950/20 dark:border-sky-800 p-2 text-micro text-sky-800 dark:text-sky-300">
              <p className="font-semibold mb-1">{shortArticle(inheritanceDeductionArticles(deathDate).mediumGuard)} 200% 한도 (중견기업)</p>
              {(detail.mediumGuards ?? [detail.mediumGuard]).map((g, i) => (
                <div key={g.heirId ?? i}>
                  {detail.mediumGuards && <p className="font-medium">{resolveHeirName(g.heirId, heirs)}</p>}
                  {g.active === false ? (
                    <p>
                      비교할 상속세액을 구하지 못해 200% 비교를 하지 않았습니다. 공제를 유지합니다(가업상속재산 외의 상속재산{" "}
                      {formatKRW(g.otherEstateNet)}원).
                    </p>
                  ) : (
                    <ul className="space-y-0.5 list-disc pl-4">
                      <li>
                        가업상속재산 외의 상속재산{g.typedOtherEstate ? " (직접 입력)" : ""}: {formatKRW(g.otherEstateNet)}
                      </li>
                      <li>가업상속공제를 받지 않았을 때 산출세액 중 가업상속인 부담분: {formatKRW(g.taxIfNoFBD)}</li>
                      <li>위 부담분 × 200%: {formatKRW(g.cap200pct)}</li>
                      <li>판정: {g.exceeded ? `초과 — 이 상속인이 받은 ${detail.mixedSizeGuard ? "중견기업 " : ""}가업재산은 공제 배제` : "초과하지 않음"}</li>
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* 요건 자동판정 메타 (Phase 1 — resolvedRequirements) */}
          {detail.resolvedRequirements && (
            <div className="mx-4 mb-2 rounded-md border border-sky-200 bg-sky-50/40 dark:bg-sky-950/20 dark:border-sky-800 p-2 text-micro text-sky-800 dark:text-sky-300 space-y-1">
              <p className="font-semibold">요건 자동판정 근거 ({usesPre2016FamilyBusinessNumbering(deathDate) ? "구 상증령 §15③·④" : "상증령 §15③2호"})</p>
              {/* 가업상속인명 (id 직접 노출 금지) */}
              {fbHeirIds.length > 0 && (
                <p>가업상속인: {fbHeirIds.map((id) => resolveHeirName(id, heirs)).join(", ")}</p>
              )}
              <p>신고기한 (§67): {detail.resolvedRequirements.filingDeadline} · 말일이 휴일이면 다음 영업일(국세기본법 §5①)</p>
              <ul className="space-y-0.5 list-none pl-1">
                {/* 피상속인 요건 (Phase 2 — source Partial이므로 optional) */}
                {detail.resolvedRequirements.source.decedentMajorShareholdingMet && (
                  <li>
                    피상속인 가. 지분 요건:{" "}
                    <span className={detail.resolvedRequirements.source.decedentMajorShareholdingMet === "override" ? "text-amber-700 dark:text-amber-300 font-medium" : ""}>
                      {sourceLabel(detail.resolvedRequirements, "decedentMajorShareholdingMet")}
                    </span>
                  </li>
                )}
                {detail.resolvedRequirements.source.decedentCEORequirementMet && (
                  <li>
                    피상속인 나. 대표이사:{" "}
                    <span className={detail.resolvedRequirements.source.decedentCEORequirementMet === "override" ? "text-amber-700 dark:text-amber-300 font-medium" : ""}>
                      {sourceLabel(detail.resolvedRequirements, "decedentCEORequirementMet")}
                    </span>
                  </li>
                )}
                {/* 상속인 요건 (Phase 1) */}
                <li>
                  가. 18세 이상:{" "}
                  <span className={detail.resolvedRequirements.source.heirIsAdult === "override" ? "text-amber-700 dark:text-amber-300 font-medium" : ""}>
                    {sourceLabel(detail.resolvedRequirements, "heirIsAdult")}
                  </span>
                </li>
                <li>
                  나. 2년 종사:{" "}
                  <span className={detail.resolvedRequirements.source.heirTwoYearEngagement === "override" ? "text-amber-700 dark:text-amber-300 font-medium" : ""}>
                    {sourceLabel(detail.resolvedRequirements, "heirTwoYearEngagement")}
                  </span>
                </li>
                <li>
                  {familyBusinessOfficerItem(deathDate)}. 임원취임:{" "}
                  <span className={detail.resolvedRequirements.source.heirOfficerByFilingDeadline === "override" ? "text-amber-700 dark:text-amber-300 font-medium" : ""}>
                    {sourceLabel(detail.resolvedRequirements, "heirOfficerByFilingDeadline")}
                  </span>
                </li>
                <li>
                  라. 대표이사:{" "}
                  <span className={detail.resolvedRequirements.source.heirCEOWithinTwoYears === "override" ? "text-amber-700 dark:text-amber-300 font-medium" : ""}>
                    {sourceLabel(detail.resolvedRequirements, "heirCEOWithinTwoYears")}
                  </span>
                </li>
              </ul>
              {Object.values(detail.resolvedRequirements.source).some((s) => s === "override") && (
                <p className="text-amber-700 dark:text-amber-300">
                  ⚠️ 수동 보정 항목이 있습니다. 근거서류를 보관하세요.
                </p>
              )}
            </div>
          )}
        </>
        </PrintExpandable>
      )}
    </>
  );
}
