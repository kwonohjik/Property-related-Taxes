"use client";

/**
 * 태아(상증법 §20①1호·2호 「태아를 포함한다」) 칸 — 상속인 카드(HeirEditor)·동거가족 편집(CohabitantDependentSection) 공용.
 * 태아가 아닌 사람의 생년월일이 상속개시일보다 뒤이면 ⑧·⑫가 막는다 — 칸 아래 경고는 같은 술어를 쓴다.
 */
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { fetusAndBirthDateIssues, fetusPre2023Notice } from "@/lib/calc/inheritance-required-inputs";
import type { CohabitantDependent, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

/** 상증령 §18② 신설(2023.2.28.) — 태아 공제 신고 때의 서류 */
const FETUS_DOCUMENT_RULE_START = "2023-02-28";

/** 켤 때 지우는 값 — 출생 전이라 있을 수 없는 입력(칸도 숨긴다). 한 번의 onChange로 비운다 */
const FETUS_ON_PATCH: Partial<Heir> = {
  isFetus: true,
  residentNumber: undefined,
  birthDate: undefined,
  gender: undefined,
  isDisabled: undefined,
  lifeExpectancyOverride: undefined,
  isMinorOverride: undefined,
  isCohabitant: undefined,
  cohabitStartDate: undefined,
  cohabitExcludedYears: undefined,
  cohabitReasons: undefined,
  cohabitAssessedFrom2022: undefined,
};

/** 태아로 표시할 수 있는 상속인·수유자 관계 (배우자·직계존속·법인 제외 — 대습상속 배우자도 제외) */
const FETUS_RELATIONS: readonly Heir["relation"][] = ["child", "sibling", "other", "legatee"];

function FetusNotices({ deathDate }: { deathDate: string | undefined }) {
  const pre2023 = fetusPre2023Notice(deathDate);
  return (
    <div className="space-y-2">
      {(!deathDate || deathDate >= FETUS_DOCUMENT_RULE_START) && (
        <p className="text-caption text-violet-700 dark:text-violet-300">
          신고할 때 임신 사실 확인 서류를 함께 제출합니다(상증령 §18②).
        </p>
      )}
      {pre2023 && (
        <div data-testid="fetus-pre2023-notice">
          <ToneCard tone="amber">
            <p className="text-xs">{pre2023}</p>
          </ToneCard>
        </div>
      )}
    </div>
  );
}

// ToggleCard는 제목·설명 전체를 <label>로 감싼다. 「월」「일」 글자를 넣으면 같은 카드의 날짜 칸 라벨(「월」「일」)과 겹친다
// (보조 기술·E2E getByLabel). 법령 배지(lawLinks)도 label 안의 버튼이 되므로 달지 않는다.
const HEIR_DESCRIPTION =
  "상속이 개시된 때 아직 태어나지 않았으면 켭니다(그 뒤 태어났어도). 상속인인 태아는 미성년자공제(19년)를, 자녀는 자녀공제도 함께 계산합니다(§20①1호·2호).";
const LEGATEE_DESCRIPTION =
  "상속이 개시된 때 아직 태어나지 않았으면 켭니다. 세대생략 할증(§27)에서 미성년으로 봅니다. 수유자는 인적공제(§20) 대상이 아닙니다.";
const DEPENDENT_DESCRIPTION =
  "상속이 개시된 때 아직 태어나지 않았으면 켭니다(그 뒤 태어났어도). 동거가족인 태아는 미성년자공제(19년)만 계산합니다(§20①2호).";

function FetusToggle({
  checked,
  onCheckedChange,
  description,
  notices,
  testId,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  description: string;
  /** 켰을 때 보이는 §20 공제 안내 — 공제 대상이 아닌 수유자에게는 없다 */
  notices?: React.ReactNode;
  testId: string;
}) {
  return (
    <ToggleCard
      tone="violet"
      title="태아 (출생 전)"
      description={description}
      checked={checked}
      onCheckedChange={onCheckedChange}
      data-testid={testId}
    >
      {notices}
    </ToggleCard>
  );
}

export function HeirFetusField({
  heir,
  deathDate,
  set,
}: {
  heir: Heir;
  deathDate: string | undefined;
  set: (patch: Partial<Heir>) => void;
}) {
  const eligible = FETUS_RELATIONS.includes(heir.relation) && heir.substituteRole !== "spouse";
  if (!eligible && !heir.isFetus) return null;
  return (
    <FetusToggle
      checked={heir.isFetus === true}
      onCheckedChange={(v) => set(v ? FETUS_ON_PATCH : { isFetus: undefined })}
      description={heir.relation === "legatee" ? LEGATEE_DESCRIPTION : HEIR_DESCRIPTION}
      notices={heir.relation === "legatee" ? undefined : <FetusNotices deathDate={deathDate} />}
      testId={`heir-fetus-${heir.id}`}
    />
  );
}

export function DependentFetusField({
  dep,
  deathDate,
  onUpdate,
}: {
  dep: CohabitantDependent;
  deathDate: string | undefined;
  onUpdate: (patch: Partial<CohabitantDependent>) => void;
}) {
  if (dep.relation === "lineal_ascendant" && !dep.isFetus) return null;
  return (
    <FetusToggle
      checked={dep.isFetus === true}
      onCheckedChange={(v) =>
        onUpdate(
          v
            ? { isFetus: true, birthDate: undefined, isDisabled: undefined, gender: undefined, lifeExpectancyOverride: undefined }
            : { isFetus: undefined },
        )
      }
      description={DEPENDENT_DESCRIPTION}
      notices={<FetusNotices deathDate={deathDate} />}
      testId={`cohabitant-fetus-${dep.id}`}
    />
  );
}

/** 태아 표시 ↔ 생년월일 모순 — 칸 아래 경고 */
export function BirthDateIssueNotice({
  heir,
  dep,
  deathDate,
}: {
  heir?: Heir;
  dep?: CohabitantDependent;
  deathDate: string | undefined;
}) {
  const [issue] = fetusAndBirthDateIssues({
    heirs: heir ? [heir] : [],
    cohabitantDependents: dep ? [dep] : [],
    deathDate: deathDate || undefined,
  });
  if (!issue) return null;
  return (
    <p className="text-caption text-amber-700 dark:text-amber-400" data-testid="birthdate-issue">
      {issue.message}
    </p>
  );
}
