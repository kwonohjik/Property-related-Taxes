/**
 * ⑧ 지식산업센터(§58의2)·창업중소기업(§58의3)·공장 지방 이전(§80) 감면 필수 입력
 * (계획: docs/00-pm/acquisition-business-58-2-58-3-80.plan.md §7 · D-8·D-8a·D-11)
 *
 * ⑤(Step5 카드)·④(`businessReductionBody`)와 같은 칸 술어(`*Flags`) — 엔진이 「…입력 필요」로 불성립 처리하는 미입력을 명시 차단한다.
 * 범위 밖 값(기간 밖·「아니오」 응답·날짜 요건 미충족)은 막지 않는다(엔진 불성립 + 사유). 숨은 칸·범위 밖 취득일은 막지 않는다(3중 패턴).
 * 확인 토글이 꺼져 있으면 「해당 요건을 확인하지 않은 상태」라 막는다 — 해당하지 않으면 감면 토글을 끄게 안내한다.
 * §80 초과액은 「예·아니오」 질문(화면 전용)을 먼저 요구하고, 「예」일 때만 가액 기준·세 합계를 요구한다(④가 「예」일 때만 싣는 것과 같은 술어).
 */
import type { FormState } from "@/components/calc/acquisition/shared";
import { answered } from "@/lib/calc/acquisition-business-reduction-fields";
import { factoryRelocFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { knowledgeCenterFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { startupFlags } from "@/lib/calc/acquisition-business-reduction-fields";
import { trialRunDaysOf } from "@/lib/calc/acquisition-business-reduction-fields";
import { isListedSigunguCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { parseAmount } from "@/lib/calc/number-parse";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";

const OFF = "해당하지 않으면 이 감면을 끄세요.";
/** 저장본 복원값의 음수 — 화면 금액 칸은 음수를 만들지 않지만 ⑫ Zod `nonnegative`가 400을 내므로 먼저 막는다 */
const negative = (v: string): boolean => parseAmount(v) < 0;

function validateKnowledgeCenter(form: FormState): string | null {
  const f = knowledgeCenterFlags(form);
  if (!f.on) return null;
  const head = "지식산업센터 감면(지방세특례제한법 §58의2)";
  if (f.path === "founder") {
    if (!form.knowledgeCenterPurpose) return `${head} — 용도(직접 사용 · 중소기업 대상 분양·임대)를 선택하세요.`;
    if (!form.knowledgeCenterBusinessFacility) return `${head} — 사업시설용(산업집적활성화 및 공장설립에 관한 법률 §28의5①1·2호)인지 확인하세요 — ${OFF}`;
    if (f.leaseToSme && !form.knowledgeCenterSme) return `${head} — 분양·임대 대상이 중소기업인지 확인하세요 — ${OFF}`;
    if (f.region && !isListedSigunguCode(form.knowledgeCenterRegionCode.trim())) return `${head} — 지식산업센터 소재지 시·군·구를 고르세요 (2026.1.1. 이후 취득의 수도권 15% 판정).`;
    if (f.approvalDate && !form.knowledgeCenterApprovalDate.trim()) return `${head} — 수도권 소재는 지식산업센터 설립승인일을 입력하세요 (2026.1.1. 이후 승인분만 15%).`;
    return null;
  }
  if (!form.knowledgeCenterFirstSale) return `${head} — 지식산업센터를 설립한 자로부터 최초로 분양받았는지 확인하세요 — ${OFF}`;
  if (!form.knowledgeCenterSme) return `${head} — 「중소기업기본법」 §2 중소기업을 영위하는지 확인하세요 — ${OFF}`;
  if (!form.knowledgeCenterBusinessFacility) return `${head} — 사업시설용으로 직접 사용하기 위한 취득인지 확인하세요 — ${OFF}`;
  return null;
}

function validateStartup(form: FormState): string | null {
  const f = startupFlags(form);
  if (!f.on) return null;
  const head = "창업중소기업 감면(지방세특례제한법 §58의3)";
  if (!form.startupKind) return `${head} — 창업중소기업 / 창업벤처중소기업 구분을 선택하세요.`;
  if (!form.startupDate.trim()) return `${head} — 창업일(${form.acquiredBy === "corporation" ? "법인 설립등기일" : "사업자등록일"})을 입력하세요.`;
  if (f.venture && !form.ventureConfirmDate.trim()) return `${head} — 벤처기업 최초 확인일을 입력하세요.`;
  if (!answered(form.startupYouth)) return `${head} — 청년창업기업(대표자 15~34세)인지 선택하세요.`;
  if (!answered(form.startupOutsideCongestion)) return `${head} — 창업 장소가 과밀억제권역 밖인지 선택하세요.`;
  if (!form.startupIndustry) return `${head} — 창업 업종(§58의3④ 12종)을 선택하세요.`;
  if (!answered(form.startupIndustryExcluded)) return `${head} — 업종 안 제외 항목(비디오물 감상실·뉴스 제공·가상자산 매매중개 등)에 해당하는지 선택하세요.`;
  if (!form.startupNotExcludedCase) return `${head} — 창업으로 보지 않는 경우(§58의3⑥)가 아닌지 확인하세요 — ${OFF}`;
  if (!form.startupSameBusiness) return `${head} — 창업일 당시 업종의 사업을 계속 영위하기 위한 취득인지 확인하세요 — ${OFF}`;
  if (!form.startupSme) return `${head} — 「중소기업기본법」 §2 중소기업인지 확인하세요 — ${OFF}`;
  if (f.venture && !form.startupVentureQualified) return `${head} — 창업벤처 대상 기업(시행령 §29의2④)인지 확인하세요 — ${OFF}`;
  if (!form.startupDirectUseWhole) return `${head} — 취득 부동산 전부를 직접 사용하는지 확인하세요(일부 임대는 이 계산기 범위 밖) — ${OFF}`;
  return null;
}

function validateFactoryReloc(form: FormState): string | null {
  const f = factoryRelocFlags(form);
  if (!f.on) return null;
  const head = "공장 지방 이전 감면(지방세특례제한법 §80)";
  if (!form.factoryRelocFromMajorCity) return `${head} — 이전 전 공장이 대도시(과밀억제권역, 산업단지 제외)에 있었는지 확인하세요 — ${OFF}`;
  if (!form.factoryRelocMovedAfter2022) return `${head} — 2022.1.1. 이후 이전했는지 확인하세요 — ${OFF}`;
  if (!form.factoryRelocIndustryScale) return `${head} — 시행규칙 §8① 공장 업종·생산설비 연면적 200㎡ 이상 요건을 확인하세요 — ${OFF}`;
  if (!answered(form.factoryRelocToOutsideCongestion)) return `${head} — 이전지가 과밀억제권역 밖이고 공장 설치가 금지·제한되지 않는 지역인지 선택하세요.`;
  // 후속 리뷰 Q-2 — 법인·특수 단계의 「과밀억제권역 소재」·「공장 신설·증설(§13①)」은 취득 부동산이 과밀억제권역 안이라는 답이다(④가 법인일 때 싣고 엔진이 §13①② 중과).
  // §80 부동산은 과밀억제권역 밖(이전지)에 있으므로 「예」와 함께 성립하지 않는다 — 엔진도 불성립
  if (form.factoryRelocToOutsideCongestion === "yes" && form.acquiredBy === "corporation" && (form.isMetropolitanCongestion || form.isNonUrbanFactory)) {
    return `${head} — 「법인·특수」 단계에서 「과밀억제권역 소재」 또는 「공장 신설·증설 (§13①)」을 선택했는데 이전지가 과밀억제권역 밖이라고 답했습니다. 이 감면은 과밀억제권역 외의 지역으로 이전한 후 취득하는 부동산만 대상입니다 — 「법인·특수」 단계의 소재지 또는 이 감면의 이전지 답을 확인하세요.`;
  }
  if (!form.factoryRelocOldOperationStartDate.trim()) return `${head} — 대도시 공장 조업 시작일을 입력하세요 (시행규칙 §8②2호).`;
  if (!form.factoryRelocOldOperationStopDate.trim()) return `${head} — 대도시 공장 조업 중단일을 입력하세요 (시행규칙 §8②2호).`;
  if (!answered(form.factoryRelocOldLeased)) return `${head} — 대도시 공장이 임차한 공장인지 선택하세요 (임차는 2년 이상 조업).`;
  if (!form.factoryRelocNewBusinessStartDate.trim()) return `${head} — 이전지 사업 시작일(예정일 가능)을 입력하세요 (시행규칙 §8②1·3·4호).`;
  if (form.factoryRelocTrialRunDays.trim() && trialRunDaysOf(form.factoryRelocTrialRunDays) === undefined) return `${head} — 시운전 기간(일)은 0 이상의 정수로 입력하세요 (없으면 비워 두세요).`;
  if (!form.factoryRelocOldClosedDate.trim()) return `${head} — 대도시 공장 철거·폐쇄일(예정일 가능)을 입력하세요 (시행규칙 §8②3호).`;
  // AF-07 — 철거·폐쇄한 공장에서는 조업할 수 없다(엔진도 불성립). 형식 밖 날짜는 아래 저장본 검사가 막는다
  const closed = form.factoryRelocOldClosedDate.trim();
  for (const [label, v] of [["조업 시작일", form.factoryRelocOldOperationStartDate.trim()], ["조업 중단일", form.factoryRelocOldOperationStopDate.trim()]] as const) {
    if (isRealIsoDate(v) && isRealIsoDate(closed) && v > closed) return `${head} — 대도시 공장 ${label}(${v})이 철거·폐쇄일(${closed}) 뒤입니다 — 철거·폐쇄한 공장에서는 조업할 수 없으므로 날짜를 확인하세요 (시행규칙 §8②2호·3호).`;
  }
  if (f.landWithBuilding && !form.factoryRelocJustCause && !answered(form.factoryRelocLandWithBuilding)) return `${head} — 토지를 건축물과 동시에 취득했는지 선택하세요 (시행규칙 §8②4호 — 동시 취득이면 6개월 안 사업 시작, 토지만이면 6개월 안 착공).`;
  if (f.constructionStart && !form.factoryRelocConstructionStartDate.trim()) return `${head} — 토지만 취득하면 공장용 건축물 착공일(예정일 가능)을 입력하세요 — 정당한 사유가 있으면 「정당한 사유」를 켜세요 (시행규칙 §8②4호).`;
  if (!answered(form.factoryRelocExceeds)) return `${head} — 이전 후 공장용 부동산 가액이 이전 전보다 큰지 선택하세요 (시행규칙 §8③).`;
  if (f.exceeds) {
    if (!form.factoryRelocValueBasis) return `${head} — 가액 기준(사실상 취득가격 · 시가표준액)을 선택하세요.`;
    if (!form.factoryRelocOldTotal.trim()) return `${head} — 이전 전 공장용 부동산 가액 합계를 입력하세요.`;
    if (!form.factoryRelocNewLandTotal.trim()) return `${head} — 이전 후 공장용 토지 가액 합계(이번 취득 포함)를 입력하세요.`;
    if (!form.factoryRelocNewBuildingTotal.trim()) return `${head} — 이전 후 공장용 건축물 가액 합계(이번 취득 포함)를 입력하세요.`;
    if ([form.factoryRelocOldTotal, form.factoryRelocNewLandTotal, form.factoryRelocNewBuildingTotal].some(negative)) return `${head} — 공장용 부동산 가액 합계는 0 이상으로 입력하세요.`;
  }
  if (!form.minTaxSameOwnerPriorTax.trim()) return `${head} — 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계를 입력하세요 (없으면 0, 지방세특례제한법 §177의2①).`;
  if (negative(form.minTaxSameOwnerPriorTax)) return `${head} — 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계는 0 이상으로 입력하세요.`;
  return null;
}

/** 3개 감면 카드의 필수 입력 — 첫 미입력 메시지(없으면 null) */
export function validateBusinessReductions(form: FormState): string | null {
  return validateKnowledgeCenter(form) ?? validateStartup(form) ?? validateFactoryReloc(form);
}
