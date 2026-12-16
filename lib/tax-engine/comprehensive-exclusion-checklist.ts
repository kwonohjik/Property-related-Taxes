/**
 * 종부령 §4① 사원용주택등 — 요건 확인형 15개 호(2·5·7·13·18·19·20·20의2·21·22·23·24·25·26·27호).
 * 호마다 「그 요건을 모두 갖췄다」는 사실을 사용자가 예/아니오로 확인한다 — 엔진은 모두 「예」일 때만 성립시키고
 * 「아니오」는 요건 미충족, 값이 없으면(모름) 불성립 + 확인 필요로 본다. 날짜가 필요한 호(5·21·26)만 계산한다.
 * 화면(OtherExclusionFields)·⑧(validateOtherExclusionInputs)·④(otherExclusionApiFields)가 모두 이 스펙을 쓴다(single source).
 *
 * 연혁(KoreanLaw MCP 영 §4 시행본 2021.6.1.·2022.6.1.·2023.6.1.·2024.6.1.·2024.12.1.·2025.6.1.·2026.6.1. 실독 · 2026-12-16):
 * - 21호 멸실예정: 2022.2.15. 시행본부터. 22·23·24·25호 부속토지·지분적립형: 2023.6.1. 시행본에는 없고 2024.6.1. 시행본에는 있다 —
 *   도입 개정(2023.9.5.·2024.2.29.)과 부칙 적용례는 직접 확인하지 않아 2024년분부터로 본다. 26호(2024.3.28. 이후 기업구조조정 리츠 취득):
 *   2024.6.1. 시행본에는 없고 2024.12.1. 시행본에 있다 → 2025년분부터. 20의2·27호: 2025.2.28. 시행본에 처음 확인 → 2025년분부터.
 * - 5호 단서(건축허가자로부터 받은 주택 중 주택법 §54 비공급·타인 거주 1년 이상 제외)는 2022.8.2. 시행본에서 없어졌다.
 * - 「5년 경과」 경계는 기산일 5주년 당일까지 미경과(민법 §157 초일불산입 · 규칙 §4 미분양과 같은 읽기 — 확인 필요).
 * 어린이집(4호)·사원용(1호)·미분양(3호)·등록문화유산(8호)·노인복지(12호)는 각자 모듈이 판정한다.
 */
import { addYears } from "./utc-date";
import { COMPREHENSIVE_EXCL } from "./legal-codes";
import type {
  ExclusionType,
  ExclusionValidationResult,
  OtherExclusionInput,
  PropertyForExclusion,
} from "./types/comprehensive.types";

export type ChecklistType =
  | "dormitory"
  | "in_kind_unsold"
  | "research_staff_housing"
  | "gyohyang_land"
  | "power_line_purchase"
  | "slb_reit_purchase"
  | "land_lease_land"
  | "land_lease_public_purchase"
  | "demolition_planned"
  | "public_rental_land"
  | "long_term_rental_land"
  | "temple_land"
  | "equity_accumulation"
  | "reit_unsold_after_completion"
  | "airport_noise_purchase";

/** 묻는 조건 판단에 쓰는 사실 — 과세기준일과 이미 입력한 날짜들 */
export interface ChecklistCtx {
  asmt: Date;
  dates: Record<string, Date | undefined>;
}

export interface ChecklistFact {
  id: string;
  label: string;
  yes: string;
  no: string;
  /** 이 조건일 때만 묻는다(없으면 늘 묻는다) */
  askWhen?: (c: ChecklistCtx) => boolean;
  /** true면 「예」가 제외 사유다(5호 단서) */
  excludingWhenYes?: boolean;
}

export interface ChecklistDate {
  id: string;
  label: string;
  hint: string;
}

export interface ChecklistSpec {
  ho: string;
  /** 선택지·카드 머리글 */
  title: string;
  intro: string;
  /** 이 과세기준일(UTC ms) 이후에만 있는 호 */
  from?: number;
  facts: ChecklistFact[];
  dates?: ChecklistDate[];
  /** 날짜 계산 규칙 */
  rule?: "first_tax_5y" | "demolition_3y";
  /** 수도권 밖이어야 하는 호(26호) */
  nonMetroOnly?: boolean;
}

const YES = "해당함";
const NO = "해당하지 않음";
const SPLIT: ChecklistFact = {
  id: "split",
  label: "주택의 건물과 부속토지의 소유자가 다름",
  yes: "소유자가 다름",
  no: "같은 사람",
};
const ASMT_2022_AUG = Date.UTC(2022, 7, 2);
const ASMT_2026_RULE = Date.UTC(2026, 1, 27);
const YEAR_2022 = Date.UTC(2022, 1, 15);
const YEAR_2024 = Date.UTC(2024, 0, 1);
const YEAR_2025 = Date.UTC(2025, 0, 1);

export const CHECKLIST_SPECS: Record<ChecklistType, ChecklistSpec> = {
  dormitory: {
    ho: "2",
    title: "기숙사 (시행령 §4①2호)",
    intro: "「건축법 시행령」 별표 1 제2호 라목의 기숙사로 쓰는 주택입니다.",
    facts: [{ id: "dorm", label: "「건축법 시행령」 별표 1 제2호 라목의 기숙사로 쓰는 주택", yes: YES, no: NO }],
  },
  in_kind_unsold: {
    ho: "5",
    title: "시공자가 공사대금으로 받은 미분양주택 (시행령 §4①5호)",
    intro:
      "주택의 시공자가 사업계획승인을 얻은 자 또는 건축허가를 받은 자로부터 공사대금으로 받은 미분양 주택입니다. 공사대금으로 받은 날 이후 주택분 재산세 납세의무가 최초로 성립한 날부터 5년이 지나면 제외됩니다.",
    facts: [
      { id: "received", label: "사업계획승인·건축허가를 받은 자(제3호 가·나목)로부터 해당 주택의 공사대금으로 받은 미분양 주택", yes: YES, no: NO },
      {
        id: "occupied1y",
        label: "건축허가를 받은 자로부터 받은 주택으로서 주택법 §54에 따라 공급하지 않았고 타인이 1년 이상 거주함(2022.8.2. 전 시행본 단서)",
        yes: "해당함(제외)",
        no: NO,
        askWhen: (c) => c.asmt.getTime() < ASMT_2022_AUG,
        excludingWhenYes: true,
      },
    ],
    dates: [{ id: "firstTaxDate", label: "공사대금으로 받은 날 이후 주택분 재산세 납세의무 최초 성립일", hint: "주택분 재산세가 처음 부과된 해의 과세기준일(6월 1일)입니다." }],
    rule: "first_tax_5y",
  },
  research_staff_housing: {
    ho: "7",
    title: "연구원용 주택 (시행령 §4①7호)",
    intro: "시행규칙 §4의2의 정부출연연구기관이 그 연구원에게 제공하는 주택으로서 2008.12.31. 현재 보유한 주택입니다.",
    facts: [
      { id: "institute", label: "정부출연연구기관(시행규칙 §4의2)이 그 연구원에게 제공하는 주택", yes: YES, no: NO },
      { id: "held2008", label: "2008년 12월 31일 현재 보유하고 있는 주택", yes: YES, no: NO },
    ],
  },
  gyohyang_land: {
    ho: "13",
    title: "향교 소유 주택의 부속토지 (시행령 §4①13호)",
    intro: "「향교재산법」에 따른 향교 또는 향교재단이 소유한 주택의 부속토지입니다(합산배제 신고 대상이 아닙니다).",
    facts: [{ id: "owner", label: "향교 또는 향교재단이 소유한 주택의 부속토지", yes: YES, no: NO }, SPLIT],
  },
  power_line_purchase: {
    ho: "18",
    title: "송·변전설비 주변 주택매수청구 주택 (시행령 §4①18호)",
    intro: "「송·변전설비 주변지역의 보상 및 지원에 관한 법률」 §5에 따른 주택매수 청구로 사업자가 취득하여 보유하는 주택입니다.",
    facts: [{ id: "acq", label: "주택매수 청구에 따라 사업자가 취득하여 보유하는 주택", yes: YES, no: NO }],
  },
  slb_reit_purchase: {
    ho: "19",
    title: "세일앤리스백 리츠 등이 매입한 주택 (시행령 §4①19호)",
    intro: "주택도시기금과 한국토지주택공사가 공동 출자한 부동산투자회사(또는 한국자산관리공사가 출자한 부동산투자회사 — 시행규칙 §4의3)가 매입한 주택입니다.",
    facts: [
      { id: "buyer", label: "주택도시기금·한국토지주택공사 공동 출자 부동산투자회사 등이 매입한 주택", yes: YES, no: NO },
      { id: "resident", label: "매입 시점에 거주자가 거주하고 있고 그 세대가 해당 주택 외에 보유한 주택이 없음", yes: YES, no: NO },
      { id: "lease5y", label: "그 거주자에게 5년 이상 임대하고 임대기간 종료 후 재매입할 수 있는 권리를 부여함", yes: YES, no: NO },
      { id: "price5eok", label: "매입 당시 공시가격이 5억원 이하", yes: YES, no: NO },
    ],
  },
  land_lease_land: {
    ho: "20",
    title: "토지임대부 분양주택의 부속토지 (시행령 §4①20호)",
    intro: "「주택법」 §2 9호의 토지임대부 분양주택의 부속토지입니다.",
    facts: [{ id: "land", label: "토지임대부 분양주택의 부속토지", yes: YES, no: NO }],
  },
  land_lease_public_purchase: {
    ho: "20의2",
    title: "토지임대부 분양주택 공공매입 주택 (시행령 §4①20의2호)",
    intro: "토지임대부 분양주택의 공공매입신청(주택법 §78의2)에 따라 한국토지주택공사가 취득하여 보유하는 주택입니다.",
    from: YEAR_2025,
    facts: [{ id: "lh", label: "공공매입신청에 따라 한국토지주택공사가 취득하여 보유하는 주택", yes: YES, no: NO }],
  },
  demolition_planned: {
    ho: "21",
    title: "멸실 예정 주택 (시행령 §4①21호)",
    intro:
      "공공주택사업자·정비사업 시행자·혁신지구재생사업 시행자·소규모주택정비사업 시행자·주택조합 및 등록 주택건설사업자가 주택건설사업을 위하여 멸실시킬 목적으로 취득하여 취득일부터 3년 이내에 멸실시키는 주택입니다. 3년 안에 멸실시키지 못한 정당한 사유가 있으면 포함됩니다.",
    from: YEAR_2022,
    facts: [
      { id: "builder", label: "위 사업시행자 등이 주택건설사업을 위하여 멸실시킬 목적으로 취득한 주택", yes: YES, no: NO },
      {
        id: "justified",
        label: "3년 안에 멸실시키지 못한 정당한 사유(시행규칙 §4의4 — 법령에 따른 제한 · 천재지변 등 재해 · 예측할 수 없었던 사유로 세무서장이 인정)",
        yes: "정당한 사유 있음",
        no: "사유 없음",
        askWhen: (c) => {
          const acq = c.dates.acquisitionDate;
          return !!acq && c.asmt.getTime() > addYears(acq, 3).getTime();
        },
      },
    ],
    dates: [{ id: "acquisitionDate", label: "취득일", hint: "취득일부터 3년 이내에 멸실시켜야 합니다." }],
    rule: "demolition_3y",
  },
  public_rental_land: {
    ho: "22",
    title: "공공임대주택의 부속토지 (시행령 §4①22호)",
    intro: "영 §3①1호 공공건설임대주택 또는 2호 공공매입임대주택의 부속토지입니다.",
    from: YEAR_2024,
    facts: [{ id: "land", label: "영 §3①1호 공공건설임대 또는 2호 공공매입임대주택의 부속토지", yes: YES, no: NO }, SPLIT],
  },
  long_term_rental_land: {
    ho: "23",
    title: "장기일반민간임대주택등의 부속토지 (시행령 §4①23호)",
    intro: "영 §3①7호·8호 장기일반민간임대주택등의 부속토지로서 소유자가 공공주택사업자 또는 그 출자 리츠인 경우입니다.",
    from: YEAR_2024,
    facts: [
      { id: "land", label: "영 §3①7호 또는 8호 장기일반민간임대주택등의 부속토지", yes: YES, no: NO },
      SPLIT,
      { id: "owner", label: "소유자가 공공주택사업자, 또는 공공주택사업자·주택도시기금이 직접 출자해 지분 전부를 소유한 부동산투자회사", yes: YES, no: NO },
    ],
  },
  temple_land: {
    ho: "24",
    title: "전통사찰보존지 내 주택의 부속토지 (시행령 §4①24호)",
    intro: "전통사찰보존지 내 주택의 부속토지로서 연간 사용료가 공시가격의 1천분의 20 이하인 토지입니다.",
    from: YEAR_2024,
    facts: [
      { id: "land", label: "「전통사찰의 보존 및 지원에 관한 법률」 §2 3호 전통사찰보존지 내 주택의 부속토지", yes: YES, no: NO },
      SPLIT,
      { id: "fee", label: "연간 사용료(월세 등 임차료×12 + 임대보증금×1년 정기예금 이자율 — 2025년분부터 시행규칙 §4의5)가 공시가격의 1천분의 20 이하", yes: YES, no: NO },
    ],
  },
  equity_accumulation: {
    ho: "25",
    title: "지분적립형 분양주택 (시행령 §4①25호)",
    intro: "공공주택사업자가 소유하는 지분적립형 분양주택입니다(지분 일부를 소유하면 그 지분).",
    from: YEAR_2024,
    facts: [{ id: "house", label: "공공주택사업자가 소유하는 「공공주택 특별법」 §2 1호의4 지분적립형 분양주택", yes: YES, no: NO }],
  },
  reit_unsold_after_completion: {
    ho: "26",
    title: "기업구조조정 리츠의 미분양주택 (시행령 §4①26호)",
    intro:
      "기업구조조정 부동산투자회사가 2024.3.28.부터 영 §4①26호가 정한 기한까지 직접 취득(그 기한까지 매매계약·계약금 납부 포함)한 수도권 밖의 미분양주택으로서, 취득한 날 이후 주택분 재산세 납세의무 최초 성립일부터 5년이 지나지 않아야 합니다.",
    from: YEAR_2025,
    nonMetroOnly: true,
    facts: [
      { id: "reit", label: "기업구조조정 부동산투자회사가 영 §4①26호의 취득 기간 안에 직접 취득한 미분양주택", yes: YES, no: NO },
      {
        id: "completed",
        label: "영 §4의3③3호 바목 2) 라)의 요건을 갖춘 준공 후 미분양주택(2026년분부터)",
        yes: YES,
        no: NO,
        askWhen: (c) => c.asmt.getTime() >= ASMT_2026_RULE,
      },
    ],
    dates: [{ id: "firstTaxDate", label: "취득한 날 이후 주택분 재산세 납세의무 최초 성립일", hint: "주택분 재산세가 처음 부과된 해의 과세기준일(6월 1일)입니다." }],
    rule: "first_tax_5y",
  },
  airport_noise_purchase: {
    ho: "27",
    title: "공항소음 매수청구 취득 주택 (시행령 §4①27호)",
    intro: "「공항소음 방지 및 소음대책지역 지원에 관한 법률」 §15의2 구분소유권 매수청구에 따라 공항시설관리자·공항개발사업시행자가 취득하여 보유하는 주택입니다.",
    from: YEAR_2025,
    facts: [{ id: "acq", label: "매수청구에 따라 공항시설관리자 또는 공항개발사업시행자가 취득하여 보유하는 주택", yes: YES, no: NO }],
  },
};

const PREFIX = COMPREHENSIVE_EXCL.SECTION4_PREFIX;

export function checklistSpec(type: string): ChecklistSpec | null {
  return (CHECKLIST_SPECS as Record<string, ChecklistSpec>)[type] ?? null;
}

/** 이 과세기준일에 사용자에게 물어야 하는 확인 칸 — 화면·⑧·④가 같은 함수를 쓴다 */
export function askedChecklistFacts(spec: ChecklistSpec, ctx: ChecklistCtx): ChecklistFact[] {
  return spec.facts.filter((f) => !f.askWhen || f.askWhen(ctx));
}

/** 이 호가 그 과세기준일에 시행 중인가 */
export function checklistInForce(spec: ChecklistSpec, asmt: Date): boolean {
  return !spec.from || asmt.getTime() >= spec.from;
}

function validDate(d: unknown): d is Date {
  return d instanceof Date && !Number.isNaN(d.getTime());
}

export function validateChecklistType(
  prop: PropertyForExclusion,
  type: ExclusionType,
  info: OtherExclusionInput,
  assessmentDate: Date,
): ExclusionValidationResult | null {
  const spec = checklistSpec(type);
  if (!spec) return null;
  const ho = `시행령 §4①${spec.ho}호`;
  const basis = `(종합부동산세법 ${ho})`;
  if (!checklistInForce(spec, assessmentDate)) {
    const reason = `${spec.ho}호는 ${new Date(spec.from as number).getUTCFullYear()}년분부터 있는 규정 — 그 전 과세연도에는 근거가 없음 · 도입 시점의 부칙 적용례는 확인 필요 ${basis}`;
    return { isExcluded: false, reason, failReasons: [reason] };
  }
  const dates: Record<string, Date | undefined> = {};
  for (const d of spec.dates ?? []) {
    const v = info.section4Dates?.[d.id];
    dates[d.id] = validDate(v) ? v : undefined;
  }
  const ctx: ChecklistCtx = { asmt: assessmentDate, dates };
  const reasons: string[] = [];
  const unknown: string[] = [];
  for (const f of askedChecklistFacts(spec, ctx)) {
    const v = info.section4Facts?.[f.id];
    if (v === undefined) unknown.push(f.label);
    else if (f.excludingWhenYes ? v : !v) reasons.push(`요건 미충족 — ${f.label} · 합산배제 제외 ${basis}`);
  }
  if (spec.nonMetroOnly && prop.location === "metro") reasons.push(`수도권에 있는 주택은 제외 — 수도권 밖의 지역에 있어야 함 ${basis}`);

  const first = dates.firstTaxDate;
  const acq = dates.acquisitionDate;
  if (spec.rule === "first_tax_5y") {
    if (!first) unknown.push(spec.dates?.[0].label ?? "재산세 최초 성립일");
    else if (assessmentDate.getTime() > addYears(first, 5).getTime()) {
      reasons.push(`주택분 재산세 납세의무 최초 성립일부터 5년이 지남 — 합산배제 제외 · 5주년 당일까지는 5년 미경과로 읽음(확인 필요) ${basis}`);
    }
  } else if (spec.rule === "demolition_3y") {
    // 3년이 지났으면 「정당한 사유」 칸을 묻고(askWhen) 아니오·모름은 위에서 이미 불성립 사유가 된다
    if (!acq) unknown.push("취득일");
  }
  if (unknown.length > 0) {
    reasons.push(`${unknown.join(" · ")} 중 확인되지 않은 것이 있어 합산배제 불성립으로 봄 — 확인 필요 ${basis}`);
  }
  return reasons.length > 0
    ? { isExcluded: false, reason: reasons[0], failReasons: reasons }
    : { isExcluded: true, reason: `${PREFIX}${spec.ho}호` };
}
