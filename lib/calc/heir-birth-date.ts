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
