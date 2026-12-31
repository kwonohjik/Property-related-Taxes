/**
 * deduction-besshi-constants — 부표3·별지5호·별지1호·별지2호·별지6호의2 라벨·코드표·제목 단일출처 (화면·PDF 공유).
 * 라벨은 KoreanLaw MCP 검증 본문(계획 §1) 1:1. 별지1호는 최신본 2023.3.20 환류.
 */
import type { Buppyo3DeductionValues } from "@/lib/calc/deduction-besshi-data";
import type { EstateItem } from "@/lib/tax-engine/types/inheritance-gift.types";

export const PAPER_FOOTER = "210mm×297mm[백상지 80g/㎡]";

/** 별지 제6호의2서식 — KoreanLaw get_annexes bylSeq=000602 원문 <개정 2020. 3. 13.> */
export const B6_2 = {
  title: "동거주택상속공제신고서",
  subtitle: "[별지 제6호의2서식] <개정 2020. 3. 13.>",
  minHeirRows: 4, // 상속인 데이터 4행 (서식 원문)
} as const;

/** 별지6호의2 앞쪽 하단 — 제출서류·행정정보 공동이용 동의서 (서식 원문, 화면·PDF 단일출처) */
export const B6_2_FOOT = {
  attach: ["1. 피상속인과 동거주택 상속인이 10년 이상 함께 동거한 사실을 알 수 있는 서류"],
  official: ["1. 건물 등기사항증명서", "2. 주민등록표등본"],
  fee: "수수료 없음",
  consentTitle: "행정정보 공동이용 동의서",
  consent:
    "본인은 이 건 업무처리와 관련하여 담당 공무원이 「전자정부법」 제36조제1항에 따른 행정정보의 공동이용을 통하여 위의 담당 공무원 확인사항 제2호를 확인하는 것에 동의합니다. *\u00a0동의하지 아니하는 경우에는 신청인이 직접 관련 서류를 제출하여야 합니다.",
  consentSign: "신청인 (서명 또는 인)",
} as const;

/**
 * 별지 제6호의2서식 ④ 예외유형 범례 (작성방법 §④).
 * 화면 캡션 및 인쇄 공란 안내용.
 */
export const B6_2_EXCEPTION_TYPES = [
  "① 일시적 2주택",
  "② 혼인합가주택",
  "③ 문화재주택",
  "④ 이농주택",
  "⑤ 귀농주택",
  "⑥ 동거봉양",
  "⑦ 피상속인 혼인 합가주택",
  "⑧ 공동상속주택 소수지분 소유",
] as const;
export const HANDWRITE_NOTE =
  "※ 식별정보(주민등록번호·주소·계좌번호·사업자등록번호 등)는 자동 산출되지 않습니다 — 인쇄 후 수기 작성.";

/** 부표3 — 기본 입력 모드 「공과금+채무」 한 금액을 가.채무 한 행으로 실었을 때 (RO2612 pdf-besshi-inheritance-01) */
export const BP3_COMBINED_DEBT_NOTE =
  "※ 공과금과 채무를 한 금액으로 입력해 「가. 채무」에 「채무·공과금」 한 행으로 적었습니다 — 공과금은 인쇄 후 「나. 공과금」으로 나누어 수기 작성.";

export const BP3 = {
  title: "채무·공과금·장례비용 및 상속공제명세서",
  subtitle: "[별지 제9호서식 부표 3] (2020. 3. 13. 개정)",
  rowsDebt: 4,
  rowsUtility: 4,
  rowsFuneral: 5,
} as const;

/** 부표3 표 컬럼 폭 — 화면(colgroup)·PDF(width) 단일출처. 계 행은 앞 컬럼 합폭으로 병합. */
export const BP3_COLS = {
  debt: ["16%", "12%", "12%", "14%", "14%", "16%", "16%"], // ①종류~⑥금액 (계: 84%+16%)
  utility: ["34%", "22%", "22%", "22%"], // ⑧코드~⑪금액 (계: 78%+22%)
  funeral: ["24%", "24%", "30%", "22%"], // ⑬주민번호~⑯금액 (계: 78%+22%)
  deduction: ["72%", "28%"], // 라. 라벨·금액
} as const;

export const B5 = {
  title: "금융재산 상속공제 신고서",
  subtitle: "[별지 제5호서식] (2020. 3. 13. 개정)", // KoreanLaw get_annexes bylSeq=000500 원문 <개정 2020. 3. 13.>
  rows: 10, // 가-1·가-2 각 데이터 10행 + 합계행 (서식 원문)
} as const;

/** 별지5호 표 컬럼 폭 — 화면(colgroup)·PDF(width) 단일출처. */
export const B5_COLS = {
  person: ["18%", "32%", "18%", "32%"], // 1. 인적사항 라벨·값·라벨·값
  financial: ["18%", "20%", "16%", "18%", "12%", "16%"], // 종류~가액 (합계: 84%+16%)
  amount: ["72%", "28%"], // 3. 공제금액 라벨·금액
  limit: ["40%", "60%"], // 한도액 산정표
} as const;

export const B1 = {
  title: "가업상속공제신고서",
  subtitle: "상속세 및 증여세법 시행규칙 [별지 제1호서식] 〈개정 2023. 3. 20.〉", // 최신본 환류 (첨부 2022.3.18 구판)
  rowsAsset: 2,
} as const;

/**
 * 별지1호 표 컬럼 폭 — 화면(colgroup)·PDF(width) 단일출처.
 * 값 셀이 비어도 동일 폭을 확보(table-fixed) → 데이터 유무와 무관하게 양식 폭 고정.
 */
export const B1_COLS = {
  pair: ["18%", "32%", "18%", "32%"], // 라벨·값·라벨·값 (가·다·라)
  sme: ["16%", "26%", "26%", "32%"], // 나. 중소·중견 (col3 라벨 김)
  asset: ["18%", "18%", "16%", "28%", "20%"], // 마. 종류·수량·단가·가액·비고
  declare: ["70%", "30%"], // 바. 신고액
} as const;

export const B2 = {
  title: "영농상속공제신고서",
  subtitle: "[별지 제2호서식] (2025. 3. 21. 개정)", // KoreanLaw get_annexes bylSeq=000200 원문 <개정 2025. 3. 21.>
  rows: 3, // 가-1·가-2 각 데이터 3행 + 합계행 (서식 원문)
} as const;

/** 별지2호 앞쪽 하단 — 제출 문구·서명란·제출서류 (서식 원문, 화면·PDF 단일출처) */
export const B2_FOOT = {
  statement:
    "「상속세 및 증여세법」 제18조의3제2항 및 같은 법 시행령 제16조제11항에 따라 위와 같이 영농상속공제신고서를 제출합니다.",
  date: "년   월   일",
  sign: "신고인 (서명 또는 인)",
  office: "세무서장 귀하",
  fee: "수수료 없음",
  attach: [
    "1. 영농사실 증명서류 1부",
    "2. 「어선법」 제13조제3항 각 호의 구분에 따른 선박국적증서, 선적증서 또는 등록필증 사본 1부",
    "3. 「내수면어업법 시행규칙」 제12조제1항제1호에 따른 내수면어업면허증 사본 1부",
    "4. 「수산업법 시행규칙」 제6조제2항에 따른 어업면허증 사본 1부",
    "5. 「양식산업발전법 시행규칙」 제5조제2항에 따른 양식업면허증 사본 1부",
    "6. 영농상속재산이 주식 또는 출자지분인 경우에는 해당 주식 또는 출자지분을 발행한 법인의 상속개시일 현재와 직전 8년간의 사업연도의 주주현황 각 1부",
    "7. 영농상속인의 농업 또는 수산계열학교의 재학증명서 또는 졸업증명서",
    "8. 「임업 및 산촌 진흥촉진에 관한 법률」에 따른 임업후계자임을 증명하는 서류",
    "9. 그 밖에 영농상속사실을 증명할 수 있는 서류",
  ],
  official: [
    "1. 농지ㆍ초지ㆍ산림지ㆍ염전의 등기사항증명서 1부",
    "2. 창고ㆍ저장고ㆍ작업장ㆍ퇴비사ㆍ축사ㆍ양어장 등 건축물 및 이에 딸린 토지 등이 있는 경우에는 해당 등기사항증명서 1부",
  ],
} as const;

/** 별지2호 표 컬럼 폭 — 화면(colgroup)·PDF(width) 단일출처. */
export const B2_COLS = {
  person: ["14%", "10%", "28%", "18%", "30%"], // 구분·성명·값·주민등록번호·값
  personal: ["16%", "38%", "16%", "12%", "18%"], // 가-1 종류~가액 (합계: 82%+18%)
  corporate: ["24%", "22%", "16%", "18%", "20%"], // 가-2 상호~가액 (합계: 80%+20%)
  amount: ["14%", "14%", "46%", "26%"], // 3. 구분·소구분·항목·금액
} as const;

/** 별지2호 가-1 종류(코드) — 작성방법 2 */
export const B2_ASSET_CODE: Record<
  Exclude<NonNullable<EstateItem["farmingCategory"]>, "corporate_stock">,
  string
> = {
  farmland: "① 농지",
  pasture: "② 초지",
  forest_land: "③ 산림지",
  fishing_vessel: "④ 어선",
  fishing_right: "⑤ 어업권 및 양식업권",
  agricultural_building: "⑥ 창고 등",
  salt_field: "⑦ 염전",
};

/** 부표3 라.상속공제 14항목 (번호+라벨+키). group 있으면 rowSpan 그룹 라벨 셀 */
export const BP3_DEDUCTION_ROWS = [
  { no: "⑱", label: "기초공제", key: "basic", group: "기초공제 및 그 밖의 인적공제", groupSize: 5 },
  { no: "⑲", label: "자녀공제", key: "child" },
  { no: "⑳", label: "미성년자공제", key: "minor" },
  { no: "㉑", label: "연로자공제", key: "elderly" },
  { no: "㉒", label: "장애인공제", key: "disabled" },
  { no: "㉓", label: "일괄공제", key: "lumpSum" },
  { no: "㉔", label: "가업상속공제", key: "familyBusiness", group: "추가상속공제", groupSize: 2 },
  { no: "㉕", label: "영농상속공제", key: "farming" },
  { no: "㉖", label: "배우자상속공제", key: "spouse" },
  { no: "㉗", label: "금융재산상속공제", key: "financial" },
  { no: "㉘", label: "재해손실공제", key: "disaster" },
  { no: "㉙", label: "동거주택상속공제", key: "cohabit" },
  { no: "㉚", label: "공제적용한도액", key: "ceiling" },
  { no: "㉛", label: "상속공제금액합계", key: "total" },
] as const satisfies readonly {
  no: string;
  label: string;
  key: keyof Buppyo3DeductionValues;
  group?: string;
  groupSize?: number;
}[];

/** 별지5호 ④ 금융재산 상속공제 한도액 표 (작성방법 §4) */
export const B5_LIMIT_TABLE = [
  { range: "2,000만원 이하", deduct: "해당 순금융재산가액 전액" },
  { range: "2,000만원 초과 ~ 1억원 이하", deduct: "2천만원" },
  { range: "1억원 초과 ~ 10억원 이하", deduct: "해당 순금융재산가액 × 20%" },
  { range: "10억원 초과", deduct: "2억원" },
] as const;
