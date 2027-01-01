/**
 * 지방세법 시행령 §28의2 2~16·18·19호 — **취득하는 주택 자체**가 §13의2①(주택 유상거래 중과)의
 * 「중과세 대상으로 보지 않는」 주택인지 판정한다. (1호 저가주택은 `exclusion.ts` 4단계,
 * 17호 미분양 아파트는 `assessUnsoldApt17hoExclusion`이 따로 본다.)
 *
 * - 범위: §28의2 본문은 「법 제13조의2제1항을 적용할 때」 — 유상거래 주택 중과(법인 12%·2~4주택
 *   8/12%)만 뺀다. §13의2②(무상취득)·§13⑤(사치성)는 그대로다. 그래서 증여·상속·원시취득에는
 *   이 선택이 효과가 없다고 알린다.
 * - 요건 대부분은 취득자 신분·취득 목적이라 사용자 선언을 믿는다. 입력으로 확인할 수 있는 수치·기간
 *   (7호 시가표준액 5억, 12호 면적, 13의3 합병 세율특례, 16호 수도권 외·기간, 18호 기간)만 엔진이
 *   확인하고, 모르면 적용하지 않고 알린다(「모름」=혜택 불성립).
 * - 연혁: 호마다 신설 개정령의 적용례가 다르다 — `legal-codes/acquisition-28-2-exclusion.ts` 표.
 *   신설 전 취득에는 적용하지 않는다. 2020.8.12. 전 취득은 §13의2 자체가 없어 이 판정 전에 끝난다
 *   (법률 제17473호 부칙 — `transitional-17473.ts`).
 * - 사후 요건(단서 — 기간 안에 용도에 쓰지 않거나 처분하지 않으면 제외)은 계산할 수 없어 안내만 한다.
 */

import { ACQUISITION, ACQUISITION_28_2 } from "../legal-codes";

export const ACQUIRED_HOUSE_EXCLUSION_CODES = [
  "2_ga", "2_na", "2_2", "2_3", "3", "3_2", "4_national_registered", "4_other", "5", "6", "7",
  "8_ga", "8_na_1to4", "8_na_5", "8_na_6", "8_na_7", "8_da", "8_ra", "9", "10", "11", "12", "12_metro_depop",
  "13", "13_2", "13_3", "14", "15_ga_na", "15_da_ma", "16", "18", "19",
] as const;
export type AcquiredHouseExclusionCode = (typeof ACQUIRED_HOUSE_EXCLUSION_CODES)[number];

interface ClauseCtx {
  acquisitionDate: string;
  areaSqm?: number;
  isMetropolitanRegion?: boolean;
  /** 전체 주택 시가표준액 (지분·부속토지만 취득해도 전체 주택 기준) */
  wholeStdValue?: number;
  specialRateType?: string;
}

interface ClauseSpec {
  /** 호·목 표기 — 「§28의2 N호」 뒤에 붙는다 */
  ho: string;
  /** 화면 선택지 이름 */
  label: string;
  /** 취득 당시 갖춰야 할 요건 요약 (화면 안내) */
  requirement: string;
  /** 이 날 이후 취득분부터 (§20 취득일) */
  from: string;
  /** 신설 개정령의 적용례 — 2020.8.12. 본조 신설 때부터 있던 호는 없음 */
  fromBasis?: string;
  /** 이 날까지 취득분만 (기간이 정해진 호) */
  until?: string;
  /** 단서 — 취득 뒤 이 사유가 생기면 중과 제외에서 빠진다 */
  clawback?: (acquisitionDate: string) => string;
  /** 입력으로 확인할 수 있는 요건 — 못 갖췄거나 모르면 그 사유 */
  check?: (c: ClauseCtx) => string | undefined;
}

const BASE = "2020-08-12";
const PUBLIC_SUPPLY_CLAWBACK = (what: string) => () =>
  `정당한 사유 없이 취득일부터 2년이 지날 때까지 ${what}으로 공급하지 않거나, ${what}으로 공급한 기간이 3년 미만인 상태에서 매각·증여하거나 다른 용도로 사용`;
const DIRECT_USE_CLAWBACK = () =>
  "정당한 사유 없이 취득일부터 1년이 지날 때까지 해당 용도에 직접 사용하지 않거나, 직접 사용한 기간이 3년 미만인 상태에서 매각·증여하거나 다른 용도로 사용";
/**
 * 8호 단서 — 취득일별 사후 요건.
 * - 나목6): 2021.4.27. 이후 취득분 전부 1년 멸실·3년 신축·7년 판매 — 제37060호 부칙 제5조①1호가 2021.4.27.~2026.12.31. 취득분에도 적용.
 * - 라목: 3년 멸실만(2027.1.1. 이후 취득분).
 * - 가목: 2027.1.1. 이후 3년 멸실만. 그 전 취득도 「주택건설사업이 아닌 공익사업」이면 같다(제37060호 부칙 제5조①2호) —
 *   주택건설사업이었는지는 입력에 없어, 종전 단서가 신축 기한을 둔 2024.1.1.~2026.12.31. 취득분은 두 경우를 함께 안내한다.
 * - 그 밖: 신축 기한(7년, 나목5) 6년)은 2024.1.1. 이후 취득분부터(제34080호 부칙 제5조). 그 전은 멸실 기한만(3년, 나목5) 2년).
 */
const demolitionClawback = (variant: "general" | "ga" | "na5" | "na6" | "ra") => (d: string): string => {
  const demolishOnly = "정당한 사유 없이 취득일부터 3년이 지날 때까지 해당 주택을 멸실시키지 않음";
  if (d < "2021-04-27" || variant === "ra") return demolishOnly;
  if (variant === "na6")
    return "정당한 사유 없이 취득일부터 1년이 지날 때까지 멸실시키지 않거나, 3년이 지날 때까지 주택을 신축하지 않거나, 7년이 지날 때까지 신축 주택을 판매하지 않음";
  const withBuild = d >= "2024-01-01";
  if (variant === "na5")
    return withBuild
      ? "정당한 사유 없이 취득일부터 2년이 지날 때까지 멸실시키지 않거나 6년이 지날 때까지 주택을 신축하지 않음"
      : "정당한 사유 없이 취득일부터 2년이 지날 때까지 해당 주택을 멸실시키지 않음";
  const general = withBuild
    ? "정당한 사유 없이 취득일부터 3년이 지날 때까지 멸실시키지 않거나 7년이 지날 때까지 주택을 신축하지 않음"
    : demolishOnly;
  if (variant !== "ga") return general;
  if (d >= "2027-01-01" || !withBuild) return demolishOnly;
  return `주택건설사업이 아닌 공익사업: ${demolishOnly} · 주택건설사업: ${general}`;
};

/** 12호 면적 한도 — 2026.6.1. 이후 취득분은 수도권 외·수도권 인구감소지역 85㎡ (대통령령 제36364호 부칙 제3조) */
function staffRentalAreaIssue(c: ClauseCtx, metroDepopulation: boolean): string | undefined {
  if (c.areaSqm === undefined) return "전용면적을 입력하지 않아 면적 요건을 확인할 수 없습니다";
  const wide = c.acquisitionDate >= "2026-06-01" && (metroDepopulation || c.isMetropolitanRegion === false);
  const limit = wide ? 85 : 60;
  if (!wide && !metroDepopulation && c.isMetropolitanRegion === undefined && c.areaSqm > 60)
    return `수도권 소재 여부를 알 수 없어 60㎡ 한도로 봤고, 전용면적 ${c.areaSqm}㎡가 넘습니다`;
  return c.areaSqm > limit ? `전용면적 ${c.areaSqm}㎡가 ${limit}㎡를 넘습니다` : undefined;
}

export const ACQUIRED_HOUSE_EXCLUSION_CLAUSES: Record<AcquiredHouseExclusionCode, ClauseSpec> = {
  "2_ga": {
    ho: "2호 가목", label: "공공주택사업자 — 공공매입임대주택 공급용",
    requirement: "「공공주택 특별법」 공공주택사업자가 공공매입임대주택으로 공급(신축·개축 공급 포함)하기 위하여 취득",
    from: BASE, clawback: PUBLIC_SUPPLY_CLAWBACK("공공매입임대주택"),
  },
  "2_na": {
    ho: "2호 나목", label: "공공주택사업자 — 지분적립형·이익공유형 분양주택 공급용",
    requirement: "공공주택사업자가 지분적립형 분양주택이나 이익공유형 분양주택을 공급하기 위하여 취득",
    from: "2022-02-28", fromBasis: ACQUISITION_28_2.ADDENDA_32511,
  },
  "2_2": {
    ho: "2호의2", label: "공공주택사업자 — 지분적립형·이익공유형 분양주택 환매",
    requirement: "공공주택사업자가 2호 나목 주택을 분양받은 자로부터 환매하여 취득",
    from: "2022-02-28", fromBasis: ACQUISITION_28_2.ADDENDA_32511,
  },
  "2_3": {
    ho: "2호의3", label: "공공주택 복합사업 토지등소유자 — 현물보상",
    requirement: "「공공주택 특별법」 토지등소유자가 공공주택사업자로부터 현물보상으로 공급받아 취득",
    from: "2022-02-28", fromBasis: ACQUISITION_28_2.ADDENDA_32511,
  },
  "3": {
    ho: "3호", label: "노인복지주택 운영용",
    requirement: "「노인복지법」 노인복지주택으로 운영하기 위하여 취득",
    from: BASE, clawback: DIRECT_USE_CLAWBACK,
  },
  "3_2": {
    ho: "3호의2", label: "도시재생 혁신지구 토지등소유자 — 현물보상",
    requirement: "「도시재생 활성화 및 지원에 관한 특별법」 토지등소유자가 혁신지구사업시행자로부터 현물보상으로 공급받아 취득",
    from: "2022-02-28", fromBasis: ACQUISITION_28_2.ADDENDA_32511,
  },
  "4_national_registered": {
    ho: "4호", label: "국가등록문화유산(종전 국가등록문화재) 주택",
    requirement: "국가등록문화유산(2024.5.17. 전 「문화재보호법」 국가등록문화재)에 해당하는 주택",
    from: BASE,
  },
  "4_other": {
    ho: "4호", label: "지정문화유산·시도등록문화유산·천연기념물등 주택",
    requirement: "지정문화유산·등록문화유산·천연기념물등(2024.5.17. 전 「문화재보호법」 지정문화재·등록문화재)에 해당하는 주택 — 2021.4.27. 전 취득은 국가등록문화재만",
    from: "2021-04-27", fromBasis: ACQUISITION_28_2.ADDENDA_31646,
  },
  "5": {
    ho: "5호", label: "임대사업자 — 공공지원민간임대주택 공급용",
    requirement: "「민간임대주택에 관한 특별법」 임대사업자가 공공지원민간임대주택으로 공급하기 위하여 취득",
    from: BASE, clawback: PUBLIC_SUPPLY_CLAWBACK("공공지원민간임대주택"),
  },
  "6": {
    ho: "6호", label: "가정어린이집 운영용",
    requirement: "「영유아보육법」 가정어린이집으로 운영하기 위하여 취득",
    from: BASE,
    clawback: (d) =>
      DIRECT_USE_CLAWBACK() + (d >= "2022-01-01" ? " (국공립어린이집으로 전환하면 당초 용도대로 직접 사용한 것으로 봄)" : ""),
  },
  "7": {
    ho: "7호", label: "주택도시기금·LH 또는 캠코 출자 부동산투자회사 — 매도자 재임대",
    requirement: "매도자가 거주하는 그 세대 유일 주택 · 매도자에게 5년 이상 임대하고 재매입권 부여 · 전체 주택 시가표준액 5억원 이하",
    from: BASE,
    check: (c) =>
      c.wholeStdValue === undefined || c.wholeStdValue <= 0
        ? "전체 주택 시가표준액을 입력하지 않아 5억원 요건을 확인할 수 없습니다"
        : c.wholeStdValue > 500_000_000
          ? `전체 주택 시가표준액 ${c.wholeStdValue.toLocaleString("ko-KR")}원이 5억원을 넘습니다`
          : undefined,
  },
  "8_ga": {
    ho: "8호 가목", label: "멸실 목적 — 공공기관·지방공기업의 공익사업",
    requirement: "공공기관·지방공기업이 공익사업을 위하여 멸실시킬 목적으로 취득 (2027.1.1. 이후 취득분은 주택건설사업 제외 — 나목7)을 고르세요)",
    from: BASE, clawback: demolitionClawback("ga"),
  },
  "8_na_1to4": {
    ho: "8호 나목", label: "멸실 목적 — 정비사업시행자·소규모정비 사업시행자·주택조합·등록 주택건설사업자",
    requirement: "나목 1)~4)의 자가 주택건설사업을 위하여 멸실시킬 목적으로 취득 (주택·비주택 함께 신축하면 주택 부분 한정)",
    from: BASE, clawback: demolitionClawback("general"),
  },
  "8_na_5": {
    ho: "8호 나목5)", label: "멸실 목적 — 공공지원민간임대주택 개발사업 시행자",
    requirement: "공공지원민간임대주택 개발사업 시행자가 주택건설사업을 위하여 멸실시킬 목적으로 취득",
    from: "2021-04-27", fromBasis: ACQUISITION_28_2.ADDENDA_31646, clawback: demolitionClawback("na5"),
  },
  "8_na_6": {
    ho: "8호 나목6)", label: "멸실 목적 — 주택신축판매업 사업자",
    requirement: "주택신축판매업을 영위할 목적으로 사업자등록을 한 자가 주택건설사업을 위하여 멸실시킬 목적으로 취득",
    from: "2021-04-27", fromBasis: ACQUISITION_28_2.ADDENDA_31646, clawback: demolitionClawback("na6"),
  },
  "8_na_7": {
    ho: "8호 나목7)", label: "멸실 목적 — 공공기관·지방공기업의 주택건설사업",
    requirement: "공익사업을 시행하는 공공기관·지방공기업이 주택건설사업을 위하여 멸실시킬 목적으로 취득 (주택·비주택 함께 신축하면 주택 부분 한정)",
    from: "2027-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_37060, clawback: demolitionClawback("general"),
  },
  "8_da": {
    ho: "8호 다목", label: "멸실 목적 — 공공매입임대주택 건설 약정자",
    requirement: "공공주택사업자와 공공매입임대주택을 건설해 양도하기로 약정한 자가 그 건설을 위하여 멸실시킬 목적으로 취득",
    from: "2025-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_35177,
    clawback: (d) => `약정이 해제·해지되거나 약정대로 건설·양도하지 않음 · ${demolitionClawback("general")(d)}`,
  },
  "8_ra": {
    ho: "8호 라목", label: "멸실 목적 — 개발사업시행자의 토지 조성·공급 사업",
    requirement: "「도시개발법」 등 개발 관련 법령에 따른 사업시행자가 토지를 조성 또는 공급하는 사업을 위하여 해당 사업구역 내에서 멸실시킬 목적으로 취득",
    from: "2027-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_37060, clawback: demolitionClawback("ra"),
  },
  "9": {
    ho: "9호", label: "시공자 — 공사대금으로 받은 미분양 주택",
    requirement: "시공자가 건축허가·사업계획승인을 받은 자로부터 공사대금으로 취득한 미분양 주택 (건축허가자로부터 받은 주택에 1년 이상 거주한 사람이 있으면 제외)",
    from: BASE,
  },
  "10": {
    ho: "10호", label: "농협·수협·신협·새마을금고·산림조합·저축은행·은행 — 저당권 실행·채권변제",
    requirement: "열거된 금융기관이 저당권의 실행 또는 채권변제로 취득",
    from: BASE, clawback: () => "취득일부터 3년이 지날 때까지 해당 주택을 처분하지 않음",
  },
  "11": {
    ho: "11호", label: "농어촌주택",
    requirement: "읍·면 소재(2024.1.1. 이후 취득분 — 대통령령 제34080호, 그 전은 시행령 §28② 농어촌주택 요건만) · 대지 660㎡·연면적 150㎡ 이내 · 건축물 가액 6,500만원 이내 · 광역시 군·수도권·도시지역·허가구역 등 제외 지역이 아닐 것",
    from: BASE,
  },
  "12": {
    ho: "12호", label: "사원 임대용 — 전용 60㎡ 이하 (2026.6.1. 이후 수도권 외 85㎡)",
    requirement: "사원 임대용으로 직접 사용할 목적의 공동주택(2023.3.14. 이후 호수별 면적 기재 다가구 포함) · 관계인(개인)·과점주주(법인)에게 제공하면 제외",
    from: BASE, clawback: DIRECT_USE_CLAWBACK,
    check: (c) => staffRentalAreaIssue(c, false),
  },
  "12_metro_depop": {
    ho: "12호", label: "사원 임대용 — 수도권 중 인구감소지역 (2026.6.1. 이후 85㎡)",
    requirement: "12호 요건 + 수도권 중 「지방자치분권 및 균형성장에 관한 특별법」 인구감소지역 소재",
    from: BASE, clawback: DIRECT_USE_CLAWBACK,
    check: (c) => staffRentalAreaIssue(c, true),
  },
  "13": {
    ho: "13호", label: "물적분할 — 분할신설법인이 받는 미분양 주택",
    requirement: "「법인세법」 §46② 요건(주식등 전액)을 갖춘 물적분할로 분할신설법인이 분할법인으로부터 취득하는 미분양 주택(2025.1.1. 이후 분양계약 체결 주택 포함)",
    from: "2021-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_31343,
    clawback: () => "분할등기일부터 3년 이내 「법인세법」 §47③ 각 호의 사유 발생",
  },
  "13_2": {
    ho: "13호의2", label: "적격분할 — 분할신설법인이 받는 미분양 주택",
    requirement: "「법인세법」 §46② 적격분할로 분할신설법인이 분할법인으로부터 취득하는 미분양 주택·분양계약 체결 주택",
    from: "2025-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_35177,
    clawback: () => "분할등기일부터 3년 이내 「법인세법」 §46의3③ 각 호의 사유 발생",
  },
  "13_3": {
    ho: "13호의3", label: "합병 — §15①3호 세율특례가 적용되는 합병으로 취득",
    requirement: "지방세법 §15①3호 세율 특례가 적용되는 법인 합병으로 취득 (세율특례에서 「법인 합병」을 선택해야 함)",
    from: "2025-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_35177,
    check: (c) =>
      c.specialRateType === "corp_merger" ? undefined : "세율 특례 「법인 합병(§15①3호)」이 선택되지 않았습니다",
  },
  "14": {
    ho: "14호", label: "리모델링주택조합 — 주택법 §22② 매도청구 취득",
    requirement: "「주택법」 리모델링주택조합이 같은 법 §22②에 따라 취득",
    from: "2022-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_32293,
  },
  "15_ga_na": {
    ho: "15호 가·나목", label: "주택법 사업주체(공공) — 토지임대부 분양주택 공급·환매",
    requirement: "「주택법」 §2⑩나목 사업주체가 토지임대부 분양주택을 공급하기 위하여 또는 분양받은 자로부터 환매하여 취득",
    from: "2022-02-28", fromBasis: ACQUISITION_28_2.ADDENDA_32511,
  },
  "15_da_ma": {
    ho: "15호 다~마목", label: "주택법 사업주체(공공) — 분양가상한제 주택 매입·전매제한 위반 취득 등",
    requirement: "「주택법」 §2⑩나목 사업주체가 거주의무 위반·매입신청 주택, 우선 매입 분양가상한제 주택, 전매제한 위반 주택 등을 취득",
    from: "2025-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_35177,
  },
  "16": {
    ho: "16호", label: "기업구조조정 부동산투자회사 — 수도권 외 준공 후 미분양 아파트",
    requirement: "기업구조조정 부동산투자회사가 2024.3.28.~2027.12.31. 최초로 유상승계취득하는 수도권 외 사용검사 후 미분양 아파트",
    from: "2024-03-28", fromBasis: ACQUISITION_28_2.ADDENDA_34528, until: "2027-12-31",
    check: (c) =>
      c.isMetropolitanRegion === false
        ? undefined
        : c.isMetropolitanRegion === undefined
          ? "수도권 소재 여부를 알 수 없습니다 — 수도권 외 아파트만 해당"
          : "수도권 소재 아파트는 해당하지 않습니다",
  },
  "18": {
    ho: "18호", label: "인구감소지역 — 임대주택 등록용 취득 (2026~2027년)",
    requirement: "2026.1.1.~2027.12.31. 인구감소지역에서 취득하고 60일 이내 임대주택으로 등록(임대사업자가 아니면 60일 이내 사업자 등록 후 임대주택 등록)",
    from: "2026-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_36043, until: "2027-12-31",
    clawback: () => "임대의무기간에 임대 외 용도로 사용·매각·증여하거나, 허용 사유가 아닌 사유로 임대사업자 등록이 말소",
  },
  "19": {
    ho: "19호", label: "공항소음 매수청구 — 공항시설관리자·공항개발사업시행자",
    requirement: "「공항소음 방지 및 소음대책지역 지원에 관한 법률」 §15의2에 따른 구분소유권 매수청구에 따라 공항시설관리자나 공항개발사업시행자가 취득",
    from: "2027-01-01", fromBasis: ACQUISITION_28_2.ADDENDA_37060,
  },
};

/** §13의2①(유상거래 주택 중과)이 걸리는 원인 — 부담부증여는 유상분(채무 승계액) */
const SURCHARGE_13_2_1_CAUSES = ["purchase", "exchange", "auction", "in_kind_investment", "burdened_gift"];

/** 이 선택이 세율에 영향을 줄 수 있는 취득 원인인가 — 화면 칸 표시·④ 전송과 같은 술어 */
export const isAcquiredHouseExclusionCause = (cause: string) => SURCHARGE_13_2_1_CAUSES.includes(cause);

/** 적용 문구의 표지 — 결과 화면(중과세율 결정 흐름)이 이 문구로 사유를 찾는다 */
export const ACQUIRED_HOUSE_EXCLUSION_MARKER = "주택 유상거래 중과 배제";

export interface AcquiredHouseExclusionResult {
  excluded: boolean;
  /** 적용됐을 때 「중과 배제 적용 항목」 문구 */
  exception?: string;
  warnings: string[];
}

export function assessAcquiredHouseExclusion(input: {
  code?: string;
  acquisitionCause: string;
  acquisitionDate: string;
  areaSqm?: number;
  isMetropolitanRegion?: boolean;
  wholeStdValue?: number;
  specialRateType?: string;
}): AcquiredHouseExclusionResult {
  const warnings: string[] = [];
  const spec = input.code ? ACQUIRED_HOUSE_EXCLUSION_CLAUSES[input.code as AcquiredHouseExclusionCode] : undefined;
  if (!spec) return { excluded: false, warnings };
  const name = `${spec.label}(${ACQUISITION.SURCHARGE_EXCLUSION} ${spec.ho})`;
  if (!SURCHARGE_13_2_1_CAUSES.includes(input.acquisitionCause)) {
    warnings.push(`${name} — §13의2①(주택 유상거래 중과)에만 적용되는 예외라 이 취득 원인의 세율에는 영향이 없습니다.`);
    return { excluded: false, warnings };
  }
  const d = input.acquisitionDate;
  if (d < spec.from) {
    warnings.push(
      `${name} — ${spec.from.replace(/-/g, ".")}. 이후 취득분부터 적용되어(${spec.fromBasis ?? ACQUISITION.SURCHARGE_EXCLUSION}) 취득일 ${d} 주택에는 적용하지 않았습니다.`
    );
    return { excluded: false, warnings };
  }
  if (spec.until && d > spec.until) {
    warnings.push(`${name} — ${spec.until.replace(/-/g, ".")}.까지 취득분만 해당해 취득일 ${d} 주택에는 적용하지 않았습니다.`);
    return { excluded: false, warnings };
  }
  const issue = spec.check?.({
    acquisitionDate: d,
    areaSqm: input.areaSqm,
    isMetropolitanRegion: input.isMetropolitanRegion,
    wholeStdValue: input.wholeStdValue,
    specialRateType: input.specialRateType,
  });
  if (issue) {
    warnings.push(`${name} — ${issue}. 중과 제외를 적용하지 않았습니다.`);
    return { excluded: false, warnings };
  }
  if (spec.clawback) {
    warnings.push(`${name} 사후 요건 — 다음에 해당하면 중과 제외 대상에서 빠집니다(같은 호 단서): ${spec.clawback(d)}.`);
  }
  return {
    excluded: true,
    exception: `${spec.label} — ${ACQUIRED_HOUSE_EXCLUSION_MARKER} (${ACQUISITION.SURCHARGE_EXCLUSION} ${spec.ho})`,
    warnings,
  };
}
