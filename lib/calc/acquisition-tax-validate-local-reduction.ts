/**
 * ⑧ 인구감소지역 주택(§75의5)·지방 미분양 아파트(§33의3④)·농어촌 주택개량(§16)·빈집 정비(§75의6) 감면 필수 입력
 * (계획: docs/00-pm/acquisition-pop-decline-unsold-rural-vacant.plan.md §7 · D-11)
 *
 * ⑤(Step5 카드)·④(`localReductionBody`)와 같은 칸 술어(`*Flags`) — 엔진이 「…입력 필요」로 불성립 처리하는 미입력을 명시 차단한다.
 * 범위 밖 값(가액·면적 초과·기간 밖·「아니오」 응답)은 막지 않는다(엔진 불성립 + 사유). 숨은 칸·범위 밖 취득일은 막지 않는다(3중 패턴).
 * 확인 토글이 꺼져 있으면 「해당 요건을 확인하지 않은 상태」라 막는다 — 해당하지 않으면 감면 토글을 끄게 안내한다.
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import { hasRegionCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { ORDINANCE_MAX_PERCENT } from "@/lib/calc/acquisition-local-reduction-fields";
import { ordinanceRateInvalid } from "@/lib/calc/acquisition-local-reduction-fields";
import { popDeclineFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { ruralHousingFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { unsoldAptFlags } from "@/lib/calc/acquisition-local-reduction-fields";
import { vacantHouseFlags } from "@/lib/calc/acquisition-local-reduction-fields";

/** 저장본 이상값(RA-3 — 문자열 보존)은 미응답으로 읽는다 */
const answered = (v: string) => v === "yes" || v === "no";
const HOUSEHOLDS: readonly string[] = ["no_house", "one_house", "other"];
/** ⑫ `dateOrEmpty`(lib/validators/acquisition-input-regional.ts)와 같은 형식 */
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const NEED_ADDRESS = "소재지 시·군·구를 정하세요 — 「취득 정보」 단계의 「물건 소재지」에서 주소를 검색해 결과를 선택하거나, 주소를 직접 입력했다면 이 감면 카드의 「소재지 시·군·구」를 고르세요.";
const ORDINANCE_MSG = `조례 추가 경감율(%)을 0~${ORDINANCE_MAX_PERCENT} 사이로 입력하세요 (조례를 반영하지 않으려면 「지자체 조례 추가 경감」을 끄세요).`;

function validatePopDecline(form: FormState): string | null {
  const f = popDeclineFlags(form);
  if (!f.on) return null;
  const head = "인구감소지역 주택 감면(지방세특례제한법 §75의5④)";
  if (!hasRegionCode(form)) return `${head} — ${NEED_ADDRESS}`;
  if (!HOUSEHOLDS.includes(form.popDeclineHousehold)) return `${head} — 세대 구분(무주택 · 1가구 1주택 · 그 밖)을 선택하세요 (시행령 §35의6③).`;
  if (f.existingSame && !answered(form.popDeclineExistingSameSigungu)) return `${head} — 기존 1주택이 취득 주택과 같은 시·군·구에 있는지 선택하세요 (시행령 §35의6④).`;
  if (ordinanceRateInvalid(form.popDeclineOrdinanceOn, form.popDeclineOrdinanceRate)) return `${head} — ${ORDINANCE_MSG}`;
  return null;
}

function validateUnsoldApt(form: FormState): string | null {
  const f = unsoldAptFlags(form);
  if (!f.on) return null;
  const head = "지방 미분양 아파트 감면(지방세특례제한법 §33의3④)";
  const off = "해당하지 않으면 이 감면을 끄세요.";
  if (!hasRegionCode(form)) return `${head} — ${NEED_ADDRESS}`;
  if (!form.unsoldAptIsApartment) return `${head} — 취득하는 주택이 아파트인지 확인하세요 — ${off}`;
  if (!form.unsoldAptConfirmed) return `${head} — 사용검사·사용승인(임시사용승인 포함) 후 분양되지 않은 아파트인지 확인하세요 — ${off}`;
  if (!form.unsoldAptFirstFromBuilder) return `${head} — 사업주체로부터 최초로 유상거래로 직접 취득했는지 확인하세요 — ${off}`;
  if (!form.unsoldAptOccupiedUnderYear) return `${head} — 실제 입주한 기간이 1년 미만인지 확인하세요 — ${off}`;
  if (!(parseFloat(form.areaSqm) > 0)) return `${head} — 전용면적(㎡)을 입력하세요 (1단계 물건 상세 — 85㎡ 이하 요건).`;
  if (ordinanceRateInvalid(form.unsoldAptOrdinanceOn, form.unsoldAptOrdinanceRate)) return `${head} — ${ORDINANCE_MSG}`;
  return null;
}

function validateRuralHousing(form: FormState): string | null {
  const f = ruralHousingFlags(form);
  if (!f.on) return null;
  const head = "농어촌 주택개량 감면(지방세특례제한법 §16)";
  const off = "해당하지 않으면 이 감면을 끄세요.";
  if (!form.ruralHousingSelected) return `${head} — 생활환경정비사업 주택개량 대상자로 선정됐는지 확인하세요 — ${off}`;
  if (!form.ruralHousingResideIntent) return `${head} — 본인과 가족이 상시 거주할 목적인지 확인하세요 — ${off}`;
  // 1단계 주거전용면적 — §16 150㎡는 아래 연면적 칸으로 판정하지만, 비우면 서민주택 판정 카드가 숨고 농특세 6호가 고지 없이 전부 과세된다(종전 ⑧ 유지)
  if (!(parseFloat(form.areaSqm) > 0)) return `${head} — 1단계 주거전용면적(㎡)을 입력하세요 (농어촌특별세 서민주택 판정용 — 다가구주택은 가장 큰 가구의 전용면적).`;
  if (!(parseFloat(form.ruralHousingGrossArea) > 0)) return `${head} — 연면적(㎡)을 입력하세요 (이 카드의 연면적 칸${form.acquisitionCause === "extension" ? " — 증축은 새로 증축한 연면적" : ""}).`;
  if (f.existingArea && !(parseFloat(form.ruralHousingExistingArea) >= 0)) return `${head} — 증축 전 기존 주거용 건축물 연면적(㎡)을 입력하세요 (새로 증축한 연면적과 합산해 150㎡ 요건을 판정).`;
  if (!answered(form.ruralHousingOvercrowded)) return `${head} — 과밀억제권역에 있는지 선택하세요.`;
  if (f.resided1Year && !answered(form.ruralHousingResided1Year)) return `${head} — 취득일 현재 해당 시·군·구에 1년 이상 계속 거주했는지 선택하세요 (과밀억제권역).`;
  if (f.residentAtAcq && !answered(form.ruralHousingResidentAtAcq)) return `${head} — 취득일 현재 해당 시·군·구에 거주하는지 선택하세요 (2019.1.1.~2021.12.31. 취득분).`;
  return null;
}

function validateVacantHouse(form: FormState): string | null {
  const f = vacantHouseFlags(form);
  if (!f.on) return null;
  const head = "빈집 정비 감면(지방세특례제한법 §75의6①)";
  if (!form.vacantHouseConfirmed) return `${head} — 철거한 건물이 빈집(빈집법 §2①1호·농어촌정비법 §2 12호)인지 확인하세요 — 해당하지 않으면 이 감면을 끄세요.`;
  if (!form.vacantHouseDemolishDate.trim()) return `${head} — 빈집이 사실상 철거된 날(알 수 없으면 공부상 철거된 날)을 입력하세요.`;
  // 저장본 형식 이상값(RA-3 — normalize는 문자열 보존)은 ⑫ Zod(YYYY-MM-DD)가 400으로 거절하므로 같은 형식으로 먼저 막는다(AF-25).
  // 달력에 없는 날(2026-02-30)은 형식이 맞아 ⑫를 통과하고 엔진이 불성립 사유로 판정한다.
  if (!ISO_DATE.test(form.vacantHouseDemolishDate.trim())) return `${head} — 빈집 철거일 날짜 형식이 올바르지 않습니다 — 철거된 날을 다시 입력하세요.`;
  if (!answered(form.vacantHouseMultiUnit)) return `${head} — 철거한 빈집이 공동주택·오피스텔인지 선택하세요.`;
  if (f.allUnits && !answered(form.vacantHouseAllUnitsVacant)) return `${head} — 공동주택·오피스텔은 모든 세대가 빈집이었는지 선택하세요.`;
  if (ordinanceRateInvalid(form.vacantHouseOrdinanceOn, form.vacantHouseOrdinanceRate)) return `${head} — ${ORDINANCE_MSG}`;
  return null;
}

/** 4개 감면 카드의 필수 입력 — 첫 미입력 메시지(없으면 null) */
export function validateLocalReductions(form: FormState): string | null {
  return validatePopDecline(form) ?? validateUnsoldApt(form) ?? validateRuralHousing(form) ?? validateVacantHouse(form);
}
