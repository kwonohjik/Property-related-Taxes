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
import { factoryRelocKnownTaxBase } from "@/lib/calc/acquisition-business-reduction-fields";
import { isListedSigunguCode } from "@/lib/calc/acquisition-local-reduction-fields";
import { parseAmount } from "@/lib/calc/number-parse";
import { businessReductionShape } from "@/lib/validators/acquisition-input-business";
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
    // 신축·증축은 취득일 = 사용승인일 — 설립승인이 그 뒤일 수 없다(입력 모순). 토지 매입 뒤 승인은 가능하므로 건축물만
    const approval = form.knowledgeCenterApprovalDate.trim();
    if (f.approvalDate && form.propertyType === "building" && isRealIsoDate(approval) && approval > f.acquisitionDate) {
      return `${head} — 설립승인일(${approval})이 사용승인일(취득일 ${f.acquisitionDate}) 뒤입니다 — 지식산업센터 설립승인은 신축·증축 전에 받으므로 날짜를 확인하세요.`;
    }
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
  if (f.outsideCongestion && !answered(form.startupOutsideCongestion)) return `${head} — 창업 장소가 과밀억제권역 밖인지 선택하세요.`;
  if (f.regionInputs && !isListedSigunguCode(form.startupFoundedRegionCode.trim())) return `${head} — 창업한 곳의 시·군·구를 고르세요 (2027.1.1. 이후 취득).`;
  if (f.regionInputs && !isListedSigunguCode(form.startupPropertyRegionCode.trim())) return `${head} — 취득 부동산이 있는 시·군·구를 고르세요 (2027.1.1. 이후 취득).`;
  if (!form.startupIndustry) return `${head} — 창업 업종(§58의3④ 12종)을 선택하세요.`;
  if (!answered(form.startupIndustryExcluded)) return `${head} — 업종 안 제외 항목(비디오물 감상실·뉴스 제공·가상자산 매매중개 등)에 해당하는지 선택하세요.`;
  if (!form.startupNotExcludedCase) return `${head} — 창업으로 보지 않는 경우(§58의3⑥)가 아닌지 확인하세요 — ${OFF}`;
  if (!form.startupSameBusiness) return `${head} — 창업일 당시 업종의 사업을 계속 영위하기 위한 취득인지 확인하세요 — ${OFF}`;
  if (!form.startupSme) return `${head} — 「중소기업기본법」 §2 중소기업인지 확인하세요 — ${OFF}`;
  if (f.venture && !form.startupVentureQualified) return `${head} — 창업벤처 대상 기업(시행령 §29의2④)인지 확인하세요 — ${OFF}`;
  if (!form.startupDirectUseWhole) return `${head} — 취득 부동산 전부를 직접 사용하는지 확인하세요(일부 임대는 이 계산기 범위 밖) — ${OFF}`;
  if (f.minTaxPrior && !form.minTaxSameOwnerPriorTax.trim()) return `${head} — 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계를 입력하세요 (없으면 0, 지방세특례제한법 §177의2①).`;
  if (f.minTaxPrior && negative(form.minTaxSameOwnerPriorTax)) return `${head} — 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계는 0 이상으로 입력하세요.`;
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
  // 후속 리뷰 Q-2 — 법인·특수 단계의 「과밀억제권역 소재」는 취득 부동산이 과밀억제권역 안이라는 답이다(④가 개인·법인에게 싣는다).
  // §80 부동산은 과밀억제권역 밖(이전지)에 있으므로 「예」와 함께 성립하지 않는다 — 엔진도 불성립.
  // 「공장 신설·증설」은 이 선택이 켜졌을 때만 보이고 적용되므로 따로 보지 않는다(숨은 값으로 막지 않는다)
  if (form.factoryRelocToOutsideCongestion === "yes" && (form.acquiredBy === "corporation" || form.acquiredBy === "individual") && form.isMetropolitanCongestion) {
    return `${head} — 「법인·특수」 단계에서 「과밀억제권역 소재」를 선택했는데 이전지가 과밀억제권역 밖이라고 답했습니다. 이 감면은 과밀억제권역 외의 지역으로 이전한 후 취득하는 부동산만 대상입니다 — 「법인·특수」 단계의 소재지 또는 이 감면의 이전지 답을 확인하세요.`;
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
    // AF-08 — 이전 후 합계에는 이번 취득이 들어 있다. 사실상 취득가격 기준이면 이번 취득 과세표준(1단계로 알 때) 이상, 시가표준액 기준이면 0원이 아니어야 한다
    const side = f.isLand ? "토지" : "건축물";
    const thisTotal = parseAmount(f.isLand ? form.factoryRelocNewLandTotal : form.factoryRelocNewBuildingTotal);
    const base = factoryRelocKnownTaxBase(form);
    if (thisTotal === 0 || (form.factoryRelocValueBasis === "actual_price" && base !== undefined && thisTotal < base)) {
      return `${head} — 이전 후 공장용 ${side} 가액 합계(${thisTotal.toLocaleString("ko-KR")}원)에 이번 취득 ${side}${base !== undefined ? `(과세표준 ${base.toLocaleString("ko-KR")}원)` : ""}이 들어 있지 않습니다 — 이번 취득 가액을 포함해 입력하세요 (시행규칙 §8③④).`;
    }
  }
  if (!form.minTaxSameOwnerPriorTax.trim()) return `${head} — 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계를 입력하세요 (없으면 0, 지방세특례제한법 §177의2①).`;
  if (negative(form.minTaxSameOwnerPriorTax)) return `${head} — 1년 이내 동일 소유자·연접 부동산에서 산출한 취득세 합계는 0 이상으로 입력하세요.`;
  return null;
}

/** ⑫ Zod 스키마의 enum 칸이 받는 값인가 — 목록의 단일 소스는 ⑫ */
const inEnum = (key: "knowledgeCenterPurpose" | "startupKind" | "startupIndustry" | "factoryRelocValueBasis", v: string): boolean =>
  businessReductionShape[key].safeParse(v).success;
/** 채워진 날짜 칸이 YYYY-MM-DD 달력 날짜가 아닌가(빈칸은 위 필수 검사 몫) */
const badDate = (v: string): boolean => v.trim() !== "" && !isRealIsoDate(v.trim());

/**
 * AF-26 저장본 이상값 — 복원(③)은 저장 문자열을 보존하므로 목록 밖 enum·형식 밖 날짜가 ④로 실려 ⑫ 400이 난다. ⑧이 먼저 막는다.
 * 칸이 보이고 ④가 싣는 경로만 본다(숨은 칸은 싣지 않으므로 막지 않는다 — 3중 패턴).
 */
function validateSavedValues(form: FormState): string | null {
  const enumMsg = (head: string, label: string, v: string) => `${head} — ${label} 저장값(${v})이 선택 목록에 없습니다 — 다시 선택하세요.`;
  const dateMsg = (head: string, label: string, v: string) => `${head} — ${label} 저장값(${v})이 올바른 날짜(YYYY-MM-DD)가 아닙니다 — 다시 입력하세요.`;
  const kc = knowledgeCenterFlags(form);
  if (kc.on) {
    const head = "지식산업센터 감면(지방세특례제한법 §58의2)";
    if (kc.path === "founder" && form.knowledgeCenterPurpose && !inEnum("knowledgeCenterPurpose", form.knowledgeCenterPurpose)) return enumMsg(head, "용도", form.knowledgeCenterPurpose);
    if (kc.approvalDate && badDate(form.knowledgeCenterApprovalDate)) return dateMsg(head, "설립승인일", form.knowledgeCenterApprovalDate);
  }
  const su = startupFlags(form);
  if (su.on) {
    const head = "창업중소기업 감면(지방세특례제한법 §58의3)";
    if (form.startupKind && !inEnum("startupKind", form.startupKind)) return enumMsg(head, "창업 구분", form.startupKind);
    if (form.startupIndustry && !inEnum("startupIndustry", form.startupIndustry)) return enumMsg(head, "창업 업종", form.startupIndustry);
    if (badDate(form.startupDate)) return dateMsg(head, "창업일", form.startupDate);
    if (su.venture && badDate(form.ventureConfirmDate)) return dateMsg(head, "벤처기업 확인일", form.ventureConfirmDate);
  }
  const fr = factoryRelocFlags(form);
  if (fr.on) {
    const head = "공장 지방 이전 감면(지방세특례제한법 §80)";
    if (fr.exceeds && form.factoryRelocValueBasis && !inEnum("factoryRelocValueBasis", form.factoryRelocValueBasis)) return enumMsg(head, "가액 기준", form.factoryRelocValueBasis);
    const dates: [string, string, boolean][] = [
      ["대도시 공장 조업 시작일", form.factoryRelocOldOperationStartDate, true],
      ["대도시 공장 조업 중단일", form.factoryRelocOldOperationStopDate, true],
      ["이전지 사업 시작일", form.factoryRelocNewBusinessStartDate, true],
      ["대도시 공장 철거·폐쇄일", form.factoryRelocOldClosedDate, true],
      ["공장용 건축물 착공일", form.factoryRelocConstructionStartDate, fr.constructionDate],
    ];
    for (const [label, v, shown] of dates) if (shown && badDate(v)) return dateMsg(head, label, v);
  }
  return null;
}

/** 3개 감면 카드의 필수 입력 — 첫 미입력 메시지(없으면 null) */
export function validateBusinessReductions(form: FormState): string | null {
  return validateSavedValues(form) ?? validateKnowledgeCenter(form) ?? validateStartup(form) ?? validateFactoryReloc(form);
}
