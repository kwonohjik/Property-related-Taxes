/**
 * 상속인 생년월일 — 주민등록번호에서 다시 채운다 (단일 소스).
 *
 * 엔진은 `Heir.birthDate`만 읽어 §20①2호·3호·4호(미성년자·연로자·장애인 공제)·§27 세대생략 미성년 할증·사전증여 §53 미성년
 * 한도를 판정한다. 화면은 주민번호 파싱값으로 「생년월일 자동 도출」을 보여 주고 ⑧·⑫는 주민번호만 있어도 통과시키므로, 저장값이
 * 비면 표시·검증은 정상인데 공제가 조용히 0원이 된다(2026-12-16 조사 — 관계를 배우자·기타로 바꿨다 되돌린 경로).
 * 주민번호가 해석되면 그 생년월일로 채운다(사용자 결정 2026-12-16). 이미 있는 생년월일은 건드리지 않는다.
 */
import { parseResidentNumber } from "@/lib/calc/resident-number";
import type { Heir } from "@/lib/tax-engine/types/inheritance-gift.types";

export function withResidentNumberBirthDate<T extends Pick<Heir, "relation" | "birthDate" | "residentNumber">>(heir: T): T {
  if (heir.relation === "corporate" || heir.birthDate) return heir;
  const parsed = parseResidentNumber(heir.residentNumber ?? "");
  return parsed ? { ...heir, birthDate: parsed.birthDate } : heir;
}

/**
 * 저장된 이력 복원·상속세 API route(⑭ — 직접 호출) — 주민번호가 해석되면 생년월일·성별을 그 값으로 맞춘다(빈 값 채우기 + 어긋난 값 덮어쓰기).
 * 화면은 주민번호가 해석되면 생년월일·성별 칸을 숨기고 주민번호 파싱값을 보여 주므로 저장값이 다르면 표시와 엔진이 갈린다
 * (2026-06-08 전에는 둘을 따로 입력 — 실측: 미성년자공제 9천만 → 0, 장애인공제 성별 기대여명 ±5천만. 사용자 결정 2026-12-16).
 * 바뀐 것 없으면 같은 객체.
 */
export function withResidentNumberIdentity<T extends Pick<Heir, "relation" | "birthDate" | "gender" | "residentNumber">>(heir: T): T {
  if (heir.relation === "corporate") return heir;
  const parsed = parseResidentNumber(heir.residentNumber ?? "");
  if (!parsed || (heir.birthDate === parsed.birthDate && heir.gender === parsed.gender)) return heir;
  return { ...heir, birthDate: parsed.birthDate, gender: parsed.gender };
}

/**
 * 주민번호 칸 수정 patch — 해석되면 생년월일·성별을 그 값으로 쓴다. 해석되지 않으면(비움·날짜가 틀린 13자리 등) 직전 주민번호가
 * 해석되던 경우에만 생년월일·성별을 비운다: 그 값은 직전 주민번호에서 나온 것이라, 남기면 「직접 입력하세요」 칸에 옛 값이 채워진
 * 채 ⑧·⑫를 통과해 계산된다(사용자 결정 2026-12-16). 직전에도 해석되지 않았으면 직접 입력한 값이므로 둔다.
 */
export function residentNumberEditPatch(
  prevResidentNumber: string | undefined,
  raw: string,
): Pick<Heir, "residentNumber" | "birthDate" | "gender"> {
  const residentNumber = raw || undefined;
  const parsed = raw ? parseResidentNumber(raw) : null;
  if (parsed) return { residentNumber, birthDate: parsed.birthDate, gender: parsed.gender };
  if (parseResidentNumber(prevResidentNumber ?? "")) return { residentNumber, birthDate: undefined, gender: undefined };
  return { residentNumber };
}
