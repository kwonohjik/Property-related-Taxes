/**
 * 같은 사람을 두 번 넣었는가 — ⑧·1단계 진행·⑫ 공용(대습 겹침 경고는 1단계 화면·엔진 결과).
 *
 * 인적공제(§20①2호~4호)는 상속인과 동거가족을 이어 붙여 세므로(`calcPersonalDeductions`) 같은 사람이면 두 번 공제된다.
 * 생년월일이 같고, 성명이 같거나 어느 한쪽이 비어 있으면 같은 사람으로 본다(사용자 결정 2026-12-28). 빈 생년월일끼리는 같다고 보지 않는다.
 *
 * - 동거가족 ↔ 상속인: 상속인으로 세는 카드(`statutoryHeirIds`)만 — 후순위 친족·수유자를 동거가족에 넣는 것은 정상 입력이다.
 *   관계 값은 보지 않는다(대습 손자녀 카드는 「기타」, 동거가족은 직계비속).
 * - 동거가족 ↔ 동거가족
 * - 상속인 카드 ↔ 상속인 카드: 자연인 카드 전부(영리법인·비영리법인 제외). 수유자·후순위·며느리 카드도 본다 — 한 사람의 재산·채무·
 *   사전증여는 한 카드에 모아야 사람별 배부·한도(§3의2③·§28②·§27)가 맞다. 주민등록번호가 둘 다 있으면 번호로 판정한다.
 *   대습상속 카드(`substituteGroupId`)와 겹치면 두 지위일 수 있어 막지 않고 경고한다(사용자 결정).
 */
import { withResidentNumberIdentity } from "@/lib/calc/heir-birth-date";
import { isPassportNumber } from "@/lib/calc/resident-number";
import { statutoryHeirIds } from "@/lib/tax-engine/inheritance-legal-share";
import { normalizeManualDoneeName } from "@/lib/tax-engine/inheritance-prior-gift-donee-key";
import { INH } from "@/lib/tax-engine/legal-codes";
import type { CohabitantDependent, Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

const quoted = (name: string | undefined) => (name?.trim() ? ` 「${name.trim()}」` : "");

type Person = { name?: string; birthDate?: string };

function sameBirthAndName(a: Person, b: Person): boolean {
  if (!a.birthDate || a.birthDate !== b.birthDate) return false;
  const x = normalizeManualDoneeName(a.name);
  const y = normalizeManualDoneeName(b.name);
  return !x || !y || x === y;
}

/** 사람을 특정하는 번호 — 13자리 주민·외국인등록번호 또는 여권번호. 앞자리만 적었거나 가린 값은 특정하지 못한다 */
function personNumber(raw: string | undefined): { kind: "rrn" | "passport"; value: string } | undefined {
  const value = raw?.replace(/[-\s]/g, "").toUpperCase() ?? "";
  if (/^\d{13}$/.test(value)) return { kind: "rrn", value };
  return raw && isPassportNumber(raw) ? { kind: "passport", value } : undefined;
}

/** 상속인 카드 두 장이 같은 사람인가 — 같으면 근거 */
function sameHeir(a: Heir, b: Heir): "number" | "birth" | null {
  const x = personNumber(a.residentNumber);
  const y = personNumber(b.residentNumber);
  if (x && y && x.kind === y.kind) return x.value === y.value ? "number" : null;
  return sameBirthAndName(a, b) ? "birth" : null;
}

/** 상속인 목록에서 같은 사람으로 보이는 카드 쌍 — `blocking`은 대습상속 카드가 끼지 않은 것 */
function duplicateHeirPairs(heirs: readonly Heir[]) {
  const people = heirs.map((h, i) => ({ h: withResidentNumberIdentity(h), i })).filter(({ h }) => h.relation !== "corporate");
  return people.flatMap((b, at) =>
    people.slice(0, at).flatMap((a) => {
      const by = sameHeir(a.h, b.h);
      return by ? [{ a, b, by, blocking: a.h.substituteGroupId == null && b.h.substituteGroupId == null }] : [];
    }),
  );
}

type HeirPair = ReturnType<typeof duplicateHeirPairs>[number];

const heirPairHead = ({ a, b, by }: HeirPair) =>
  `상속인 ${a.i + 1}번${quoted(a.h.name)}, 상속인 ${b.i + 1}번${quoted(b.h.name)}: ${
    by === "number" ? "주민등록번호가 같아" : "생년월일이 같고 성명이 같거나 비어 있어"
  } 같은 사람으로 봅니다.`;

/** 같은 사람을 상속인 카드에 두 번 넣었다 — 계산 차단 */
export function duplicateHeirIssues(heirs: readonly Heir[]): { index: number; message: string }[] {
  return duplicateHeirPairs(heirs)
    .filter((p) => p.blocking)
    .map((p) => ({
      index: p.b.i,
      message: `${heirPairHead(p)} 같은 사람이면 배분과 사전증여 수증자를 한 카드로 옮긴 뒤 다른 카드를 지우세요. 다른 사람이면 ${
        p.by === "number" ? "주민등록번호를 확인하세요." : "서로 다른 성명이나 각자의 주민등록번호를 입력하세요."
      }`,
    }));
}

/** 대습상속 카드와 겹친 것 — 막지 않고 1단계 화면·결과 「주의 사항」에 적는다 */
export function duplicateHeirWarnings(heirs: readonly Heir[]): string[] {
  return duplicateHeirPairs(heirs)
    .filter((p) => !p.blocking)
    .map(
      (p) =>
        `${heirPairHead(p)} 대습상속 카드가 있어 계산은 막지 않았습니다 — 한 사람을 두 번 넣은 것이면 인적공제·배분이 두 번 셈될 수 있으니 확인하세요. 두 지위를 함께 가진 사람의 인적공제를 몇 번 셀지는 확인 필요입니다.`,
    );
}

/** 같은 사람을 동거가족에 넣었다 — 상속인과 겹치거나 동거가족끼리 겹침 */
export function duplicateCohabitantIssues(
  heirs: readonly Heir[],
  cohabitantDependents: readonly CohabitantDependent[] | undefined,
): { index: number; message: string }[] {
  if (!cohabitantDependents?.length) return [];
  const ids = statutoryHeirIds(heirs);
  const counted = heirs.map((h, i) => ({ h: withResidentNumberIdentity(h), i })).filter(({ h }) => ids.has(h.id));
  return cohabitantDependents.flatMap((d, index) => {
    const same = counted.find(({ h }) => sameBirthAndName(d, h));
    if (!same) {
      const first = cohabitantDependents.slice(0, index).findIndex((o) => sameBirthAndName(o, d));
      if (first < 0) return [];
      return [
        {
          index,
          message: `동거가족 ${first + 1}번${quoted(cohabitantDependents[first].name)}, 동거가족 ${index + 1}번${quoted(d.name)}: 생년월일이 같고 성명이 같거나 비어 있어 같은 사람으로 봅니다. 같은 사람이면 하나를 지우세요. 다른 사람이면 서로 다른 성명을 입력하세요. (${INH.PERSONAL_DEDUCTION}①)`,
        },
      ];
    }
    return [
      {
        index,
        message: `동거가족 ${index + 1}번${quoted(d.name)}, 상속인 ${same.i + 1}번${quoted(same.h.name)}: 생년월일이 같고 성명이 같거나 비어 있어 같은 사람으로 봅니다. 같은 사람이면 동거가족에서 지우세요(인적공제는 상속인으로 한 번만 계산합니다). 다른 사람이면 양쪽에 서로 다른 성명을 입력하세요. (${INH.PERSONAL_DEDUCTION}①)`,
      },
    ];
  });
}
