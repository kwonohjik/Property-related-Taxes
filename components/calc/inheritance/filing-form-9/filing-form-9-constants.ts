/**
 * filing-form-9-constants — 별지 제9호서식 「상속세과세표준신고 및 자진납부계산서」(앞쪽)
 * 칸 라벨·조문·하단 정적 텍스트 단일 출처. 화면(`FilingForm9CoverSection`)·PDF가 공유.
 *
 * 라벨 문구는 별지 제9호서식(2026.3.20. 개정) 앞쪽 — KoreanLaw MCP get_annexes 2026-11-30 조회본 1:1 매칭
 * (종전 2020.3.13. 개정본 재현에서 번호 재정렬 — 계획서 inheritance-filing-form-9-2026-renumber.plan.md).
 *
 * Plan: docs/00-pm/inheritance-filing-form-9-replica.plan.md
 * Design: docs/02-design/features/inheritance-filing-form-9-replica.ui.design.md
 */

export const FF9_FORM_TITLE = "상속세과세표준신고 및 자진납부계산서";
export const FF9_FORM_SUBTITLE = "[별지 제9호서식] <개정 2026. 3. 20.> (앞쪽)";
export const FF9_FILING_KINDS = ["기한 내 신고", "수정신고", "기한 후 신고"] as const;

/** 신고인·피상속인·세무대리인 식별정보 칸 라벨 (2026.3.20. 개정 — ⑦ 신설로 피상속인 이후 번호 +1) */
export const FF9_IDENTITY_LABELS = {
  declarantTitle: "신고인",
  decedentTitle: "피상속인",
  agentTitle: "세무대리인",
  "①": "성명",
  "②": "주민등록번호",
  "③": "전자우편 주소",
  "④": "주소",
  "⑤": "피상속인과의 관계",
  "⑥": "전화번호",
  postManagement: "사후관리위반신고",
  "⑦": "외국에 주소를 둔 상속인이 있는지 여부",
  "⑧": "성명",
  "⑨": "주민등록번호",
  "⑩": "거주구분",
  "⑪": "주소",
  "⑫": "상속원인",
  "⑬": "상속개시일",
  "⑭": "성명",
  "⑮": "사업자등록번호",
  "⑯": "관리번호",
  "⑰": "전화번호",
} as const;

/** 머리의 관리번호 칸 — 세무서가 적는다 */
export const FF9_CONTROL_NO = { label: "관리번호", value: "-" } as const;

/** ⑤ 서식의 틀 「피상속인의 (   )」 */
export function ff9RelationLine(relationLabel: string | undefined): string {
  return `피상속인의 (${relationLabel || "   "})`;
}

/** ⑥·⑰ 전화번호 칸의 구분 틀 */
export const FF9_PHONE_FRAME = ["(자택)", "(휴대전화)"] as const;
export const FF9_AGENT_PHONE_FRAME = ["(사무실)", "(휴대전화)"] as const;

/** 머리의 신고 구분 — 수정신고 여부는 받지 않아 정기신고·기한후신고만 표시한다 */
export function ff9FilingKindLine(kind: "on_time" | "late" | undefined): string {
  const checked = kind === "on_time" ? FF9_FILING_KINDS[0] : kind === "late" ? FF9_FILING_KINDS[2] : undefined;
  return FF9_FILING_KINDS.map((k) => ff9CheckLabel(k, k === checked)).join("   ");
}

/** ⑩ 거주구분 체크 줄 — 화면·PDF 공용 */
export function ff9ResidencyLine(decedentType: "resident" | "non_resident" | undefined): string {
  const checked =
    decedentType === "resident" ? FF9_RESIDENCY_OPTIONS[0] : decedentType === "non_resident" ? FF9_RESIDENCY_OPTIONS[1] : undefined;
  return FF9_RESIDENCY_OPTIONS.map((o) => ff9CheckLabel(o, o === checked)).join(" ");
}

/** 신고인 서명란 — 날짜는 신고하는 날 손으로 적는다(신고기한을 찍지 않는다) */
export const FF9_SIGNATURE_LINE = "년      월      일      신고인 (서명 또는 인)";

/** ⑦ 외국 주소 상속인 / ⑩ 거주구분 / ⑫ 상속원인 옵션 */
export const FF9_FOREIGN_HEIR_OPTIONS = ["있음", "없음"] as const;
export const FF9_RESIDENCY_OPTIONS = ["거주자", "비거주자"] as const;
export const FF9_CAUSE_OPTIONS = ["사망", "실종", "인정사망", "기타"] as const;

/** 체크칸 표기 — 화면·PDF 공용 */
export function ff9CheckLabel(label: string, checked: boolean): string {
  return `${checked ? "[V]" : "[ ]"} ${label}`;
}

/**
 * 계산 표 칸 라벨 (⑱~㊺, 2026.3.20. 개정). FilingFormRow.label 로 주입.
 * ㉑ 서식 원문은 「과세표준 (⑰ - ⑱ - ⑲ - ⑳)」이나 ⑰은 세무대리인 전화번호라 산식이 성립하지 않는다 —
 * 칸 의미대로 「⑱ − ⑲ − ⑳」로 적는다(계획서 inheritance-filing-form-9-2026-renumber.plan.md).
 */
export const FF9_CALC_LABELS: Record<string, string> = {
  "⑱": "상속세과세가액",
  "⑲": "상속공제액",
  "⑳": "감정평가수수료",
  "㉑": "과세표준 (⑱ − ⑲ − ⑳)",
  "㉒": "세율",
  "㉓": "산출세액",
  "㉔": "세대생략가산액 (「상속세 및 증여세법」 제27조)",
  "㉕": "산출세액 (㉓ + ㉔)",
  "㉖": "이자상당액",
  "㉗": "문화재 등 징수유예세액",
  "㉘": "계 (㉙ + ㉜ + ㉝ + ㉞ + ㉟)",
  "㉙": "증여세액공제 소계 (㉚ + ㉛)",
  "㉚": "「상속세 및 증여세법」 제28조",
  "㉛": "「조세특례제한법」 제30조의5 및 제30조의6",
  "㉜": "외국납부세액공제 (「상속세 및 증여세법」 제29조)",
  "㉝": "단기세액 공제 (「상속세 및 증여세법」 제30조)",
  "㉞": "신고세액공제 (「상속세 및 증여세법」 제69조)",
  "㉟": "그 밖의 공제",
  corporateExemptionTitle: "영리법인 면제",
  bequestValue: "유증 등 재산가액",
  exemptionAmount: "면제세액 (「상속세 및 증여세법」 제3조의2)",
  "㊱": "면제분 납부세액(합계액)",
  "㊲": "공제·면제 후 납부할 세액 (㉕ + ㉖ − ㉗ − ㉘ + ㊱)",
  "㊳": "가업상속 납부유예 세액",
  "㊴": "신고불성실가산세",
  "㊵": "납부지연가산세",
  "㊶": "납부할 세액(합계액) (㊲ − ㊳ + ㊴ + ㊵)",
  paymentMethodTitle: "납부방법",
  paymentDateTitle: "납부ㆍ신청 일자",
  "㊷": "연부연납",
  "㊸": "물납",
  "㊹": "분납",
  "㊺": "신고납부",
};

/** 하단 신고인 제출서류 5종 (부표 1~5) */
export const FF9_SUBMISSION_TITLE = "신고인 제출서류";
export const FF9_SUBMISSION_DOCS = [
  "1. 상속세과세가액계산명세서(부표 1) 1부",
  "2. 상속인별 상속재산 및 평가명세서(부표 2) 1부",
  "3. 채무·공과금·장례비용 및 상속공제명세서(부표 3) 1부",
  "4. 상속개시 전 1(2)년 이내 재산처분·채무부담 내역 및 사용처소명명세서(부표 4) 1부",
  "5. 영리법인 상속세 면제 및 납부 명세서(부표 5) 1부",
] as const;

/** 담당공무원 확인사항 */
export const FF9_OFFICER_CHECK_DOCS = [
  "1. 주민등록표등본",
  "2. 피상속인 및 상속인의 관계를 알 수 있는 가족관계등록부",
] as const;

export const FF9_FEE_TEXT = "수수료 없음";

/** 행정정보 공동이용 동의서의 서명란 */
export const FF9_CONSENT_SIGNATURE_LINE = "신고인 (서명 또는 인)";

/** 확인 문구 (신고인 서명란 위) */
export const FF9_CONFIRM_TEXT =
  "「상속세 및 증여세법」 제67조 및 같은 법 시행령 제64조제1항에 따라 상속세의 과세가액 및 과세표준을 신고하며, 위 내용을 충분히 검토하였고 신고인이 알고 있는 사실을 그대로 적었음을 확인합니다.";

export const FF9_AGENT_CONFIRM_TEXT =
  "세무대리인은 조세전문자격자로서 위 신고서를 성실하고 공정하게 작성하였음을 확인합니다.";

/** 신고인 해당자가 없을 때 — 신고서 양식 밖 「신고서 항목 주석」 */
export const FF9_NO_DECLARANT_NOTE =
  "①②⑤를 비웠습니다 — 상속세 납부의무가 있으면서 재산을 받은 사람이 없습니다.";

/**
 * 인쇄 후 수기 작성 안내 — 실제로 비는 칸만 가리킨다(RO2612 pdf-besshi-inheritance-13).
 * 신고서 양식 밖 「신고서 항목 주석」의 줄(머리 「※」는 목록이 붙인다).
 */
export const FF9_HANDWRITE_NOTES = [
  "이 계산기가 받지 않는 칸(③ 전자우편 주소·④ 주소·⑥ 전화번호·사후관리위반신고·세무대리인 ⑭~⑰·서명란의 날짜·납부·신청 일자)과 입력하지 않아 비어 있는 칸(①②⑧⑨⑪, ⑦은 외국에 주소를 둔 상속인이 있다고 넣었을 때만 표시)은 인쇄 후 수기 작성.",
  "신고 구분은 정기신고·기한후신고만 표시합니다(수정신고·과소신고·무신고는 비움). ⑫ 상속원인은 묻지 않고 「사망」으로 표시합니다 — 실종·인정사망이면 고쳐 적고, 실종은 ⑬에 실종선고일을 적으세요.",
  "㉖ 이자상당액과 ㊳ 가업상속 납부유예 세액은 계산하지 않습니다 — 직접 적으면 ㊲·㊶·㊺도 함께 고쳐 적으세요.",
];

/** 행정정보 공동이용 동의서 */
export const FF9_CONSENT_TITLE = "행정정보 공동이용 동의서";
export const FF9_CONSENT_TEXT =
  "본인은 이 건 업무처리와 관련하여 담당 공무원이 「전자정부법」 제36조제1항에 따른 행정정보의 공동이용을 통하여 위의 담당 공무원 확인 사항을 확인하는 것에 동의합니다. * 동의하지 않는 경우에는 신고인이 직접 관련 서류를 제출해야 합니다.";

/** 좌측 계산 표 칸 순서 (FilingFormRow 빌드 순서) */
export const FF9_LEFT_ORDER = [
  "⑱", "⑲", "⑳", "㉑", "㉒", "㉓", "㉔", "㉕", "㉖", "㉗",
  "㉘", "㉙", "㉚", "㉛", "㉜", "㉝", "㉞", "㉟",
] as const;
