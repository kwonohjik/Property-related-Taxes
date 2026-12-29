"use client";

/**
 * HeirEditor.tsx — 개별 상속인 편집 카드
 *
 * HeirComposition.tsx(800줄 정책)에서 분리.
 * changeHeirRelation + HeirEditor 컴포넌트 전담.
 */

import type {
  Heir,
  HeirRelation,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import { DateInput } from "@/components/ui/date-input";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import { useState, useMemo } from "react";
import { differenceInYears } from "@/lib/tax-engine/utc-date";
import { CorporateHeirFields } from "@/components/calc/inheritance/CorporateHeirFields";
import {
  HEIR_RELATION_LABELS,
  HEIR_RELATIONS,
  SPECIAL_RELATIONS,
} from "@/components/calc/inheritance/heir-relation-meta";
import { isCohabitDeductionEligibleRelation } from "@/lib/tax-engine/deductions/inheritance-cohabit-helpers";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { isRenouncedHeir } from "@/lib/tax-engine/inheritance-legal-share";
import { isSubstituteLegatee } from "@/lib/tax-engine/inheritance-legal-share";
import { renouncePatch } from "@/lib/tax-engine/inheritance-legal-share";
import { renunciationNotices } from "@/lib/tax-engine/deductions/renunciation-notices";
import { heirStatusOf } from "@/lib/calc/heir-status";
import { isLowerRankHeir } from "@/lib/calc/prior-gift-donee-derive";
import { collectSubstituteGroups, substituteGroupLabel, toSubstituteHeir } from "@/lib/calc/substitute-group-id";
import { HeirCohabitFields } from "@/components/calc/inheritance/HeirCohabitFields";
import { SubstituteHeirPanel } from "@/components/calc/inheritance/SubstituteHeirPanel";
import { DisabledLifeExpectancyField } from "@/components/calc/inheritance/DisabledLifeExpectancyField";
import { BirthDateIssueNotice } from "@/components/calc/inheritance/HeirFetusField";
import { HeirFetusField } from "@/components/calc/inheritance/HeirFetusField";
import { parseResidentNumber } from "@/lib/calc/resident-number";
import { isPassportNumber } from "@/lib/calc/resident-number";
import { withResidentNumberBirthDate } from "@/lib/calc/heir-birth-date";
import { residentNumberEditPatch } from "@/lib/calc/heir-birth-date";

// ============================================================
// 관계 메타 (라벨은 공유 모듈에서 import)
// ============================================================

const RELATION_LABELS = HEIR_RELATION_LABELS;

const RELATION_ICONS: Record<HeirRelation, string> = {
  spouse: "💑",
  child: "👶",
  lineal_ascendant: "👴",
  sibling: "🤝",
  other: "👤",
  legatee: "📜",
  corporate: "🏢",
};

// ============================================================
// 관계 변경 시 정합성 정리
// ============================================================

/**
 * 이미 추가된 상속인/수유자/법인의 관계(relation)를 변경할 때, 새 관계에서 의미 없는
 * 입력 필드를 정리한다. id·이름·자산 협의분할(heirAllocations 참조)은 보존되므로
 * 삭제·재추가와 달리 배분 데이터가 소실되지 않는다.
 */
export function changeHeirRelation(heir: Heir, newRelation: HeirRelation): Heir {
  if (heir.relation === newRelation) return heir;

  const next: Heir = { ...heir, relation: newRelation, cohabitAssessedFrom2022: undefined };
  // B-2 (2026-06-01): legatee 추가 — §27 미성년 판정용 생년월일 보존
  const showBirthDate =
    newRelation === "child" ||
    newRelation === "lineal_ascendant" ||
    newRelation === "sibling" ||
    newRelation === "legatee";

  if (newRelation === "corporate") {
    // 법인 — 자연인 전용 필드 제거 (주민번호는 사업자등록번호로 대체)
    next.residentNumber = undefined;
    next.gender = undefined;
    next.birthDate = undefined;
    next.isDisabled = undefined;
    next.isCohabitant = undefined;
    next.isGenerationSkipBeneficiary = undefined;
    next.isMinorOverride = undefined;
    next.isSubstituteInheritance = undefined;
  } else {
    // 자연인 — 법인 전용 필드 제거
    next.isForProfit = undefined;
    next.shareholders = undefined;
    next.businessRegistrationNumber = undefined;
    next.businessAddress = undefined;
    next.corporateGiftComputedTax = undefined;
    // 동거주택(§23의2): G5 적격 관계 외(legatee-순수세대생략·child·대습배우자other)면 해제
    if (!isCohabitDeductionEligibleRelation(next, undefined)) {
      next.isCohabitant = undefined;
      next.cohabitStartDate = undefined;
      next.cohabitExcludedYears = undefined;
      next.cohabitReasons = undefined;
    }
    // 세대생략 체크는 legatee 전용 — legatee 외로 변경 시 제거
    if (newRelation !== "legatee") {
      next.isGenerationSkipBeneficiary = undefined;
      next.isMinorOverride = undefined;
      next.isSubstituteInheritance = undefined;
    }
    // 직접 입력한 생년월일은 배우자·기타로 가면 정리한다(종전 규칙 — 그 관계의 생년월일 칸은 주민번호가 해석되지 않을 때만 보인다).
    // 주민번호에서 나온 생년월일은 화면에 「자동 도출」로 보이는 값이라 아래에서 다시 채운다 — 종전에는 지운 뒤 되돌려도 복구되지 않아
    // 화면은 정상인데 미성년자·연로자·장애인 공제가 조용히 0원이 됐다(사용자 결정 2026-12-16).
    if (!showBirthDate) next.birthDate = undefined;
    next.birthDate = withResidentNumberBirthDate(next).birthDate;
  }

  // 태아는 배우자·직계존속·법인일 수 없다
  if (newRelation === "spouse" || newRelation === "lineal_ascendant" || newRelation === "corporate") next.isFetus = undefined;

  // 수유자의 피상속인과의 관계(§53)는 legatee 전용 — 법인 분기까지 포함해 legatee 밖이면 정리
  if (newRelation !== "legatee") next.legateeKinship = undefined;

  // 대습상속(§1001) 필드는 "기타(other)" 전용 — 다른 관계로 변경 시 정리(stale 법정상속분 오염 차단)
  if (newRelation !== "other") {
    next.substituteGroupId = undefined;
    next.substituteForRelation = undefined;
    next.substituteRole = undefined;
    next.substituteAncestorName = undefined;
    next.substituteFromLegatee = undefined;
  }

  // 상속인 여부(isHeir)는 "기타(other)" 전용 명시값 — 관계 전이 시 정리.
  //   진입: 기본 비상속인(false, handleAdd와 동일) — 며느리·사위 등 §13①2호 5년.
  //   이탈: relation 추론 복원(undefined) — false 잔존 시 자녀 등이 비상속인 처리되는 치명 경로 차단(T-4).
  // 상속포기 표시도 지운다 — 바뀐 관계에 남으면 포기자로 읽힌다
  next.renounced = undefined;
  if (newRelation === "other") {
    next.isHeir = false;
  } else {
    next.isHeir = undefined;
  }

  return next;
}

// ============================================================
// 관계 추가 버튼 (RelationPickerGrid 전용)
// ============================================================

interface RelationButtonProps {
  relation: HeirRelation;
  onAdd: (r: HeirRelation) => void;
  isCurrent?: boolean;
}

export function RelationButton({ relation, onAdd, isCurrent }: RelationButtonProps) {
  return (
    <button
      type="button"
      onClick={() => onAdd(relation)}
      aria-current={isCurrent ? "true" : undefined}
      className={
        "relative flex flex-col items-center gap-1 px-3 py-2 rounded-lg border transition-colors text-xs " +
        (isCurrent
          ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 ring-1 ring-indigo-300 dark:ring-indigo-600"
          : "border-gray-200 dark:border-gray-700 hover:border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/20")
      }
    >
      <span className="text-xl">{RELATION_ICONS[relation]}</span>
      <span className="text-gray-600 dark:text-gray-300 text-center leading-tight">
        {RELATION_LABELS[relation]}
      </span>
      {isCurrent && (
        <span className="absolute -top-1.5 -right-1.5 rounded-full bg-indigo-500 px-1.5 py-0.5 text-micro font-bold leading-none text-white">
          현재
        </span>
      )}
    </button>
  );
}

/**
 * 관계 선택 그리드 — 편집 카드 "관계 변경" 전용.
 * 법정상속인 5종 + 상속인 외(수유자·법인) 2종을 동일 레이아웃으로 노출.
 * currentRelation 전달 시 해당 버튼에 "현재" 배지 강조.
 *
 * 추가 흐름에는 사용 금지(SPECIAL_RELATIONS 포함). 추가 상속인 관계 단계는 PersonRelationPicker(4종).
 */
export function RelationPickerGrid({
  onPick,
  currentRelation,
}: {
  onPick: (r: HeirRelation) => void;
  currentRelation?: HeirRelation;
}) {
  return (
    <>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {HEIR_RELATIONS.map((r) => (
          <RelationButton
            key={r}
            relation={r}
            onAdd={onPick}
            isCurrent={r === currentRelation}
          />
        ))}
      </div>
      <div className="pt-2 border-t border-gray-200 dark:border-gray-700">
        <p className="text-micro font-medium text-violet-700 dark:text-violet-300 mb-1">
          수유자(유증)·영리법인 — 상속인 외 (§19·§24 유증액 · §3의2 부표 5)
        </p>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {SPECIAL_RELATIONS.map((r) => (
            <RelationButton
              key={r}
              relation={r}
              onAdd={onPick}
              isCurrent={r === currentRelation}
            />
          ))}
        </div>
      </div>
    </>
  );
}

// ============================================================
// 개별 상속인 편집기
// ============================================================

export interface HeirEditorProps {
  heir: Heir;
  index: number;
  deathDate?: string;
  /** 상속인 목록 전체 — CorporateHeirFields ⑦ 드롭다운 자동채움용 */
  allHeirs: Heir[];
  onUpdate: (updated: Heir) => void;
  onRemove: () => void;
}

export function HeirEditor({ heir, index, deathDate, allHeirs, onUpdate, onRemove }: HeirEditorProps) {
  const set = (patch: Partial<Heir>) => onUpdate({ ...heir, ...patch });
  const [changingRelation, setChangingRelation] = useState(false);
  // 사망한 자녀를 갈음하는 기존 대습 그룹 — 라벨 번호는 대습상속인 패널과 같다
  const childGroups = collectSubstituteGroups(allHeirs)
    .map((group, i) => ({ group, label: substituteGroupLabel(group, i) }))
    .filter(({ group }) => group.forRelation === "child");

  const isLegatee = heir.relation === "legatee";
  /** 상속세법상 상속인인가 — 인적공제(§20)는 상속인과 동거가족만 */
  const isStatutory = statutoryHeirIds(allHeirs).has(heir.id);
  const statusNotice = heirStatusOf(heir, allHeirs)?.notice;
  /** 상속인이 아닌 카드(앞 순위가 있는 직계존속·형제자매·손자녀)는 포기할 상속이 없다 — 이미 켜 둔 값은 끌 수 있게 보인다 */
  const isRenounced = isRenouncedHeir(heir);
  const canRenounce = heir.relation !== "corporate" && (isStatutory || isRenounced) && !isSubstituteLegatee(heir);
  const isCorporate = heir.relation === "corporate";
  // 대습상속(§1001) — "기타(other)" 전용
  const isSubstituteEligible = heir.relation === "other";

  // 주민번호 앞 7자리 → 생년월일·성별 도출 (단일 출처)
  const parsedRrn = useMemo(
    () => parseResidentNumber(heir.residentNumber ?? ""),
    [heir.residentNumber],
  );

  const hasDerivedBirthDate = parsedRrn !== null;

  // 주민번호 입력 처리 — 파싱 성공 시 birthDate·gender 동시 set, 해석되던 주민번호가 해석 불가가 되면 둘 다 비움
  const setResidentNumber = (raw: string) => set(residentNumberEditPatch(heir.residentNumber, raw));

  // B-3 미성년 자동 판정 — birthDate + deathDate 있을 때만
  const autoIsMinor = useMemo(() => {
    if (!heir.birthDate || !deathDate) return null;
    try {
      const death = new Date(deathDate);
      const birth = new Date(heir.birthDate);
      if (isNaN(death.getTime()) || isNaN(birth.getTime())) return null;
      return differenceInYears(death, birth) < 19;
    } catch {
      return null;
    }
  }, [heir.birthDate, deathDate]);

  return (
    <div
      className="border rounded-lg p-4 space-y-3 bg-white dark:bg-gray-900"
      data-testid={`heir-editor-${index}`}
    >
      {/* 헤더 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-lg">{RELATION_ICONS[heir.relation]}</span>
          <span className="font-semibold text-sm text-gray-700 dark:text-gray-200">
            {index + 1}. {RELATION_LABELS[heir.relation]}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setChangingRelation((v) => !v)}
            aria-expanded={changingRelation}
            aria-label="관계 변경"
            data-testid={`heir-change-relation-${index}`}
            className="text-xs text-indigo-700 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 px-2 py-1 rounded hover:bg-indigo-50 dark:hover:bg-indigo-900/20"
          >
            관계 변경
          </button>
          <button
            type="button"
            onClick={onRemove}
            className="text-xs text-red-700 hover:text-red-800 dark:hover:text-red-300 px-2 py-1 rounded hover:bg-red-50 dark:hover:bg-red-900/20 dark:text-red-400"
          >
            삭제
          </button>
        </div>
      </div>

      {/* 관계 변경 — 잘못 선택한 경우 삭제·재추가 없이 교정 (이름·자산 배분 보존) */}
      {changingRelation && (
        <div
          className="rounded-lg border border-indigo-200 bg-indigo-50/50 dark:border-indigo-700 dark:bg-indigo-900/20 p-3 space-y-2"
          data-testid={`heir-relation-picker-${index}`}
        >
          <p className="text-caption font-medium text-indigo-700 dark:text-indigo-300">
            변경할 관계를 선택하세요 — 관계에 맞지 않는 입력값(법인·자연인 전용)은 자동
            정리됩니다
          </p>
          <RelationPickerGrid
            currentRelation={heir.relation}
            onPick={(r) => {
              onUpdate(changeHeirRelation(heir, r));
              setChangingRelation(false);
            }}
          />
        </div>
      )}

      {/* 이름 (선택) */}
      <div className="space-y-1">
        <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
          이름 (선택)
        </label>
        <input
          type="text"
          value={heir.name ?? ""}
          onChange={(e) => set({ name: e.target.value || undefined })}
          placeholder="예: 홍길동"
          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      </div>

      {/* 태아 (§20①1호·2호) — 켜면 아래 생년월일·장애인·동거 칸이 달라지므로 앞에 둔다 */}
      <HeirFetusField heir={heir} deathDate={deathDate} set={set} />

      {/* 주민등록번호 (필수, 법인·태아 제외) — 앞 6자리에서 생년월일·성별 자동 도출 */}
      {!isCorporate && (
        <div className="space-y-1">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
            주민등록번호{" "}
            {heir.isFetus ? (
              <span className="text-muted-foreground">(출생신고를 한 경우 입력)</span>
            ) : (
              <span className="text-rose-700 dark:text-rose-400">(필수)</span>
            )}
          </label>
          <input
            type="text"
            value={heir.residentNumber ?? ""}
            onChange={(e) => setResidentNumber(e.target.value)}
            placeholder="앞 6자리-뒤 7자리"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <p className="text-caption text-muted-foreground">
            외국인은 외국인등록번호를, 외국인등록번호가 없는 외국인은 여권번호를 적으세요.
          </p>
          {hasDerivedBirthDate ? (
            <p className="text-caption text-emerald-700 dark:text-emerald-400">
              생년월일 <strong>{parsedRrn!.birthDate}</strong> ·{" "}
              {parsedRrn!.gender === "male" ? "남성" : "여성"} 자동 도출 (미성년·연로자·장애인
              공제 판정에 사용)
            </p>
          ) : (
            heir.residentNumber && (
              <p className="text-caption text-amber-700 dark:text-amber-400">
                {isPassportNumber(heir.residentNumber)
                  ? "여권번호에서는 생년월일·성별을 알 수 없습니다. 아래에서 생년월일을 직접 입력하세요."
                  : "생년월일을 도출할 수 없습니다. 앞 7자리를 확인하거나, 아래에서 생년월일을 직접 입력하세요."}
              </p>
            )
          )}
        </div>
      )}

      {/* 생년월일 — 주민번호로 도출되지 않은 경우의 보조입력. 배우자·기타도 — ⑧·⑫가 생년월일 원천을 요구하는데(장애인공제 기대여명,
       * 기타는 미성년자·연로자 공제도) 칸이 없어 막히던 경로(사용자 결정 2026-12-16) */}
      {!isCorporate && !hasDerivedBirthDate && !heir.isFetus && (
        <div className="space-y-1">
          <label className="block text-xs font-medium text-gray-600 dark:text-gray-400">
            생년월일{" "}
            {heir.relation === "child" && (
              <span className="text-amber-700 dark:text-amber-400">(미성년자 여부 판별용)</span>
            )}
            {heir.relation === "lineal_ascendant" && (
              <span className="text-amber-700 dark:text-amber-400">(만 65세 이상 연로자 공제 판별용)</span>
            )}
            {isLegatee && (
              <span className="text-rose-700 dark:text-rose-400">(40% 할증·미성년 판별용 — §27)</span>
            )}
            {heir.relation === "spouse" && (
              <span className="text-amber-700 dark:text-amber-400">(장애인공제 기대여명 판별용)</span>
            )}
            {heir.relation === "other" && (
              <span className="text-amber-700 dark:text-amber-400">(미성년자·연로자·장애인 공제 판별용)</span>
            )}
          </label>
          <DateInput
            value={heir.birthDate ?? ""}
            onChange={(v) => set({ birthDate: v || undefined })}
          />
        </div>
      )}

      <BirthDateIssueNotice heir={heir} deathDate={deathDate} />

      {/* B-1/B-3 — legatee 전용: 세대생략 할증 토글 + 미성년 3-state override */}
      {isLegatee && (
        <>
          <ToggleCard
            tone="rose"
            title="§27 세대생략 할증 대상 — 자녀를 건너뛴 직계비속 유증(손자녀 등)"
            description="ON 시: 산출세액 × (받은 재산 / 과세가액) × 30% (미성년+20억 초과 40%) 할증 자동 산출"
            checked={heir.isGenerationSkipBeneficiary ?? false}
            onCheckedChange={(v) =>
              set({
                isGenerationSkipBeneficiary: v || undefined,
                isMinorOverride: v ? heir.isMinorOverride : undefined,
                isSubstituteInheritance: v ? heir.isSubstituteInheritance : undefined,
                renounced: v ? heir.renounced : undefined,
                // 켜면 직계비속으로 도출하므로 관계 칸 값은 쓰이지 않는다 — 남기지 않는다
                legateeKinship: v ? undefined : heir.legateeKinship,
              })
            }
          />

          {/* 사전증여 증여재산공제(§53) 관계 — 세대생략 수유자는 직계비속 고정, 그 밖에는 고른다(미입력 + 사전증여 수증자면 ⑧ 차단) */}
          {heir.isGenerationSkipBeneficiary ? (
            <div data-testid={`legatee-kinship-fixed-${index}`}>
              <ToneCard tone="violet" title="피상속인과의 관계 — 직계비속 (§53 2호)">
                <p className="text-xs">
                  세대생략 수유자(손자녀 등 피상속인의 자녀를 제외한 직계비속)가 피상속인에게서 받은 사전증여는 직계존속으로부터
                  받은 증여로 증여재산공제를 계산합니다(증여 당시 미성년이면 미성년 공제액).
                </p>
              </ToneCard>
            </div>
          ) : (
            <ToneCard tone="violet" title="피상속인과의 관계 (사전증여 증여재산공제 §53)">
              <p className="text-caption text-muted-foreground">
                이 수유자를 사전증여 수증자로 고르면 이 관계로 증여재산공제를 정합니다 — 고르기 전에는 계산이 막힙니다. 손자녀·증손이면
                위 세대생략 토글을 켜세요.
              </p>
              <RadioCardGroup
                name={`legateeKinship-${heir.id}`}
                tone="violet"
                layout="stack"
                lawLinks="상증법"
                data-testid={`legatee-kinship-${index}`}
                aria-label="피상속인과의 관계"
                value={heir.legateeKinship ?? ""}
                onChange={(v) => set({ legateeKinship: v })}
                options={[
                  {
                    value: "lineal_ascendant",
                    label: "피상속인의 직계존속 (부모·조부모)",
                    description: "직계비속(피상속인)으로부터 받은 증여 — §53 3호",
                    testId: `legatee-kinship-lineal_ascendant-${index}`,
                  },
                  {
                    value: "stepparent",
                    label: "피상속인의 계부·계모 (피상속인의 부모와 법률혼 중)",
                    description: "증여 당시 피상속인의 부모와 혼인 중이던 배우자 — §53 3호 괄호(2010. 1. 1. 이후 증여)",
                    testId: `legatee-kinship-stepparent-${index}`,
                  },
                  {
                    value: "stepchild",
                    label: "피상속인 배우자의 자녀 (의붓자녀)",
                    description:
                      "증여 당시 피상속인이 그 자녀의 부모와 법률혼 중 — §53 2호 괄호(2010. 1. 1. 이후 증여 · 미성년이면 미성년 공제액)",
                    testId: `legatee-kinship-stepchild-${index}`,
                  },
                  {
                    value: "other_relative",
                    label: "기타 친족 — 사위·며느리·형제자매·조카 등 (§53 4호)",
                    description:
                      "2025. 3. 14. 이후 증여: 4촌 이내 혈족·3촌 이내 인척 / 그 전 증여: 6촌 이내 혈족·4촌 이내 인척",
                    testId: `legatee-kinship-other_relative-${index}`,
                  },
                  {
                    value: "none",
                    label: "친족 아님 — 증여재산공제 없음",
                    description: "위 친족 범위 밖(§53 각 호에 해당하지 않음)",
                    testId: `legatee-kinship-none-${index}`,
                  },
                ]}
              />
            </ToneCard>
          )}

          {/* §27 단서 — 대습상속 할증 배제 (gen-skip ON일 때만) */}
          {heir.isGenerationSkipBeneficiary && (
            <ToggleCard
              tone="rose"
              title="대습상속 (민법 §1001) — §27 할증 배제"
              description="손자녀가 사망·결격된 부모(피상속인의 자녀)를 갈음하여 상속하는 경우. 켜면 수유자가 아니라 대습상속인으로 바꿉니다 — 할증이 없고 법정상속분과 사전증여 10년 합산이 적용됩니다."
              checked={heir.isSubstituteInheritance ?? false}
              onCheckedChange={(v) =>
                v && childGroups.length === 0 ? onUpdate(toSubstituteHeir(heir)) : set({ isSubstituteInheritance: v || undefined })
              }
            >
              {/* 기존 대습 그룹이 있거나 옛 이력 — 누구를 갈음하는지 골라야 바뀐다(고르기 전에는 ⑧이 막는다) */}
              <div className="space-y-2" data-testid={`heir-substitute-legatee-${index}`}>
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  누구를 갈음하는지 고르면 대습상속인으로 바뀝니다. 같은 사망 자녀를 갈음하는 사람은 한 그룹이어야 그 자녀의 상속분을
                  나눕니다 (민법 §1010②).
                </p>
                <div className="flex flex-wrap gap-2">
                  {childGroups.map(({ group, label }) => (
                    <Button key={group.id} type="button" size="sm" variant="outline" onClick={() => onUpdate(toSubstituteHeir(heir, group))}>
                      {label}
                    </Button>
                  ))}
                  <Button type="button" size="sm" variant="outline" onClick={() => onUpdate(toSubstituteHeir(heir))}>
                    {childGroups.length > 0 ? "다른 사망 자녀 갈음" : "대습상속인으로 바꾸기"}
                  </Button>
                </div>
              </div>
            </ToggleCard>
          )}

          {/* 미성년 3-state override — 세대생략 ON + birthDate 입력 시만 표시. 태아는 엔진이 항상 미성년으로 본다 */}
          {heir.isGenerationSkipBeneficiary && heir.birthDate && !heir.isFetus && autoIsMinor !== null && (
            <div className="ml-4 rounded-lg border border-rose-200 bg-rose-50/40 dark:border-rose-700 dark:bg-rose-900/20 p-3 space-y-2">
              <p className="text-caption text-rose-700 dark:text-rose-300">
                상속개시일 기준 미성년자 (자동 판정:{" "}
                <strong>{autoIsMinor ? "예 (미성년)" : "아니오 (성년)"}</strong>)
                {autoIsMinor && (
                  <span className="ml-1 text-rose-700 dark:text-rose-400">
                    — 받은 상속재산이 20억원을 넘으면 40% 할증 적용
                  </span>
                )}
              </p>
              <ToggleCard
                tone="rose"
                size="sm"
                title="미성년 판정 수동 변경"
                description="자동 판정 결과를 재정의합니다 (연령기준 개정 대비)"
                checked={heir.isMinorOverride !== undefined}
                onCheckedChange={(v) =>
                  set({ isMinorOverride: v ? autoIsMinor : undefined })
                }
              >
                {heir.isMinorOverride !== undefined && (
                  <ToggleCard
                    tone="rose"
                    size="sm"
                    title="미성년자로 처리"
                    description="ON: 미성년 (40% 할증 적용 가능) / OFF: 성년 (30% 할증)"
                    checked={heir.isMinorOverride}
                    onCheckedChange={(v) => set({ isMinorOverride: v })}
                  />
                )}
              </ToggleCard>
            </div>
          )}

          {/* birthDate 미입력 시 수동 미성년 toggle (단독 제공) */}
          {heir.isGenerationSkipBeneficiary && !heir.birthDate && !heir.isFetus && (
            <div className="ml-4 rounded-lg border border-rose-200 bg-rose-50/40 dark:border-rose-700 dark:bg-rose-900/20 p-3">
              <ToggleCard
                tone="rose"
                size="sm"
                title="미성년자 (생년월일 미입력 — 수동 지정)"
                description="받은 상속재산이 20억원을 넘으면 40% 할증. 생년월일 입력 시 자동 판정으로 전환됩니다."
                checked={heir.isMinorOverride === true}
                onCheckedChange={(v) =>
                  set({ isMinorOverride: v ? true : undefined })
                }
              />
            </div>
          )}
        </>
      )}

      {statusNotice && (
        <div data-testid={`heir-status-notice-${index}`}>
          <ToneCard tone="amber">
            <p className="text-xs">{statusNotice}</p>
          </ToneCard>
        </div>
      )}

      {/* 상속포기 (민법 §1019·§1041) — 상속세법에서는 상속인으로 본다(상증법 §2 4호). 저장 칸은 관계에 따라 다르다(renouncePatch) */}
      {canRenounce && (
        <ToggleCard
          tone="violet"
          title="상속포기"
          description="법원에 상속포기를 신고한 경우. 나누지 않은 재산은 나머지 상속인의 법정상속분으로 나누고, 공제에서는 상속인으로 셉니다(상증법 §2 4호)"
          checked={isRenounced}
          onCheckedChange={(v) => set(renouncePatch(heir, v))}
        />
      )}
      {isRenounced && heir.substituteGroupId && (
        <div data-testid={`heir-substitute-renounce-notice-${index}`}>
          {renunciationNotices(allHeirs).map((n) => (
            <p key={n} className="text-xs text-amber-700 dark:text-amber-300">
              {n}
            </p>
          ))}
        </div>
      )}

      {/* 상속인 여부 — "기타(other)" 전용 (대습 아닌 일반 기타).
       *   며느리·사위 등은 비상속인(OFF, §13①2호 5년) / 4촌 이내 방계혈족(민법 §1000①4호 4순위)은 상속인(ON, 10년).
       *   기존 데이터(isHeir 미설정)는 ON. 켜도 선순위 상속인이 있으면 상속인이 아니다 — 아래 안내. */}
      {isSubstituteEligible && !heir.substituteGroupId && (
        <ToggleCard
          tone="violet"
          title="상속인 여부"
          description="ON: 민법상 상속인(4촌 이내 방계혈족 등) — §13①1호 10년 합산·법정상속분 포함 / OFF: 비상속인(며느리·사위 등) — §13①2호 5년 합산"
          checked={heir.isHeir !== false}
          // 끄면 비상속인이라 포기 표시를 남기지 않는다
          onCheckedChange={(v) => set({ isHeir: v, ...(v ? {} : { renounced: undefined }) })}
        />
      )}

      {/* 선순위 상속인이 있는 형제자매·직계존속·4촌·대습 조카 — 사전증여 화면의 「비상속인」과 같은 판정 */}
      {isLowerRankHeir(heir, allHeirs) && (
        <p className="text-xs text-amber-700 dark:text-amber-300" data-testid={`heir-lower-rank-${index}`}>
          선순위 상속인이 있어 상속인으로 계산하지 않습니다 (민법 §1000·§1003) — 사전증여는 5년 합산이고 법정상속분이 없습니다.
          피상속인이 부양하던 직계존비속·형제자매라면 「동거가족」에도 넣어야 인적공제를 계산합니다.
        </p>
      )}

      {/* 대습상속인 (민법 §1001·§1003②) — "기타(other)" 전용 */}
      {isSubstituteEligible && (
        <SubstituteHeirPanel
          heir={heir}
          index={index}
          allHeirs={allHeirs}
          deathDate={deathDate}
          set={set}
        />
      )}

      {/* 장애인 여부 — 상속인만(§20①4호). 수유자·비상속인은 공제 대상이 아니라 칸을 두지 않는다 */}
      {isStatutory && !heir.isFetus && (
        <ToggleCard
          tone="violet"
          title="장애인"
          description="성별·연령별 기대여명(년) × 1,000만원 추가 인적공제 (§20①4호, 상속개시일 현재 최신 생명표)"
          checked={heir.isDisabled ?? false}
          onCheckedChange={(v) => set({ isDisabled: v })}
        />
      )}

      {/* 장애인 성별 — 장애인 ON 시에만 노출 */}
      {isStatutory && !heir.isFetus && heir.isDisabled === true && (
        <div className="ml-4 mt-1 rounded-lg border border-violet-200 bg-violet-50/40 dark:border-violet-700 dark:bg-violet-900/20 p-3 space-y-1.5">
          <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">
            장애인 성별 (§20①4호 — 성별·연령별 기대여명 기준)
          </p>
          {parsedRrn ? (
            <p className="text-caption text-emerald-700 dark:text-emerald-400">
              주민등록번호에서 자동 도출:{" "}
              <strong>{parsedRrn.gender === "male" ? "남성" : "여성"}</strong>
            </p>
          ) : (
            <>
              <RadioCardGroup
                name={`gender-${heir.id}`}
                tone="violet"
                layout="inline"
                value={heir.gender ?? ""}
                onChange={(v) => set({ gender: v })}
                options={[
                  { value: "male", label: "남성" },
                  { value: "female", label: "여성" },
                ]}
              />
              {!heir.gender && (
                <p className="text-caption text-violet-700 dark:text-violet-400">
                  성별을 선택해야 장애인공제 기대여명을 계산합니다.
                </p>
              )}
            </>
          )}
          <DisabledLifeExpectancyField
            value={heir.lifeExpectancyOverride}
            onChange={(v) => set({ lifeExpectancyOverride: v })}
            deathDate={deathDate}
            testId={`heir-life-expectancy-${heir.id}`}
          />
        </div>
      )}

      <HeirCohabitFields heir={heir} allHeirs={allHeirs} deathDate={deathDate} set={set} />

      {/* 법인 — 영리법인 여부 */}
      {isCorporate && (
        <div data-testid="heir-is-for-profit">
          <ToggleCard
            tone="violet"
            size="sm"
            title="영리법인 여부"
            description="ON: 영리법인 (사전증여 §28 증여세액공제 · 유증 §3의2① 면제) / OFF: 비영리법인 (§3의2① 면제 미적용)"
            checked={heir.isForProfit !== false}
            onCheckedChange={(v) => set({ isForProfit: v ? undefined : false })}
          />
        </div>
      )}

      {/* 영리법인 전용 — 부표 5 ②③ + 주주 명세 */}
      {isCorporate && heir.isForProfit !== false && (
        <CorporateHeirFields heir={heir} set={set} allHeirs={allHeirs} deathDate={deathDate} />
      )}
    </div>
  );
}
