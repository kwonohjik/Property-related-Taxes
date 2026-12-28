/**
 * 판정 메뉴 400 `fieldErrors`의 와이어 경로 → 화면 항목명 (리뷰 I-12).
 *
 * 명부 행(`houses.N`·`presaleRights.N`)의 N은 **본문 배열** 순서다 — ④가 행을 걸러 화면 번호와 다를 수 있어,
 * 본문 행의 id로 폼 행을 되찾는다. 이름이 없는 경로도 영문 경로를 그대로 내지 않는다.
 */
import { formatFieldErrors, translateField } from "./transfer-tax-error-format";
import type { OneHouseJudgmentFormData } from "@/lib/stores/one-house-judgment-form.types";

const GROUP_LABEL: Record<string, string> = {
  houses: "보유 주택",
  presaleRights: "분양권·입주권",
  temporaryTwoHouse: "일시적 2주택",
  contestedTemporaryTwoHouse: "일시적 2주택",
  contestedGiftedInheritedTemporaryTwoHouse: "일시적 2주택",
  specialHouseExclusions: "보유 감면주택",
  reductions: "주택 수 제외 특례",
  rentalHousingException: "장기임대주택 특례",
  residenceIntervals: "거주 기간",
  unavoidableOutsideCapitalHouse: "수도권 밖 부득이한 사유 주택",
  ruralHouse: "농어촌주택",
  culturalHeritageHouse: "문화유산주택",
  longTermMortgageHouse: "장기저당담보주택",
  winWinRentalHouse: "상생임대주택",
  replacementHouse: "대체주택",
  rightThreeYearException: "3년 경과 예외",
  mergedHouseholdFirstHouse: "합가 후 최초 양도주택",
  marriageMerge: "혼인 합가",
  parentalCareMerge: "동거봉양 합가",
  oneHouseExemptionProviso: "보유·거주 요건 예외 사유",
  finalOneHouseRestart: "최종 1주택 처분 이력",
  selfRebuiltHouse: "자가 재건축",
  oneRightExemptionFacts: "1세대1입주권 요건",
  nonResidentHoldingPeriod: "비거주자 보유기간",
  nonHousingUsePeriod: "주택 외 용도 사용 기간",
  nonHousingToHousingConversion: "주택으로 용도변경",
};

/** 행 번호를 붙이는 묶음(본문 배열) */
const LIST_GROUPS = new Set(["houses", "presaleRights", "specialHouseExclusions", "reductions", "residenceIntervals"]);

/** 묶음 안 칸 이름 */
const LEAF_LABEL: Record<string, string> = {
  acquisitionDate: "취득일",
  previousAcquisitionDate: "종전 주택 취득일",
  newAcquisitionDate: "신규 주택 취득일",
  inheritedDate: "상속개시일",
  decedentAcquisitionDate: "피상속인 취득일",
  completionDate: "준공일",
  contractDate: "계약일",
  newHouseContractDate: "신규 주택 계약일",
  wholeHouseholdMoveInDate: "세대전원 전입일",
  officialPrice: "공시가격",
  acquisitionPrice: "취득가액",
  rightValue: "권리가액",
  exclusiveArea: "전용면적",
  region: "지역",
  regionCode: "소재지",
  type: "종류",
  start: "전입일",
  end: "전출일",
  houseAcquisitionDate: "취득일",
  houseContractDate: "계약일",
  houseRentalStartDate: "임대개시일",
  rentalRegistrationDate: "임대등록일",
  businessRegistrationDate: "사업자등록일",
};

/** 판정 메뉴 화면 칸 이름(계산기와 다른 것) */
const TOP_LABEL: Record<string, string> = {
  transferDate: "양도 예정일",
  transferPrice: "예상 양도가액",
  acquisitionDate: "취득일",
  regionCode: "소재지",
};

type BodyRow = { id?: string } | undefined;

function rowPrefix(form: OneHouseJudgmentFormData, body: Record<string, unknown>, group: string, index: number): string {
  const label = GROUP_LABEL[group];
  const id = (body[group] as BodyRow[] | undefined)?.[index]?.id;
  if (group === "houses" && id === body.sellingHouseId) return "양도 주택";
  const rows: { id: string }[] | undefined =
    group === "houses" ? form.houses : group === "presaleRights" ? form.presaleRights : undefined;
  if (rows) {
    const no = rows.findIndex((r) => r.id === id);
    return no >= 0 ? `${label} ${no + 1}번` : label;
  }
  return `${label} ${index + 1}번`;
}

function judgmentFieldLabel(form: OneHouseJudgmentFormData, body: Record<string, unknown>, path: string): string {
  if (path === "_root") return "입력 전체";
  const parts = path.split(".");
  const [group] = parts;
  if (GROUP_LABEL[group]) {
    const indexed = LIST_GROUPS.has(group) && /^\d+$/.test(parts[1] ?? "");
    const prefix = indexed ? rowPrefix(form, body, group, Number(parts[1])) : GROUP_LABEL[group];
    const leaf = parts.length > 1 ? LEAF_LABEL[parts[parts.length - 1]] : undefined;
    return leaf ? `${prefix} ${leaf}` : prefix;
  }
  if (TOP_LABEL[path]) return TOP_LABEL[path];
  const shared = translateField(path);
  return shared === path ? "기타 입력 항목" : shared;
}

export function formatJudgmentFieldErrors(
  form: OneHouseJudgmentFormData,
  body: Record<string, unknown>,
  fieldErrors: Record<string, string[]>,
  baseMessage: string,
): string {
  // 이름이 같아지는 경로가 있어 덮어쓰지 않고 모은다.
  const labelled: Record<string, string[]> = {};
  for (const [path, msgs] of Object.entries(fieldErrors)) {
    const label = judgmentFieldLabel(form, body, path);
    labelled[label] = [...new Set([...(labelled[label] ?? []), ...msgs])];
  }
  return formatFieldErrors(labelled, baseMessage);
}
