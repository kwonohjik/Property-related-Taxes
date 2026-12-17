/**
 * 비상장주식 PDF 자동 입력 — LLM 지시문(분류 1회 + 문서별 추출). 공용 순수 문자열.
 * 교재·서식 원문을 옮기지 않는다 — 서식 이름과 옮겨 적기 규칙만(공개 저장소 · 계획 §3.9).
 */
import type { ExtractableKind } from "./document-schemas";
import { FORM3_CODES } from "./document-schemas";

export const UNLISTED_AI_SYSTEM = [
  "당신은 한국 법인세 신고서·재무제표·회사 자료 PDF에서 값을 옮겨 적는 도우미다. 계산·판단·보정은 하지 않는다.",
  "규칙:",
  "1. 숫자는 인쇄된 그대로 옮긴다. 합계가 안 맞거나 콤마 자리가 이상해도(인쇄 오기) 고쳐 쓰지 않는다 — quote에 인쇄 문자열을 그대로, amount에는 그 문자열을 읽은 정수를 넣는다.",
  "1-1. quote의 자리 구분 콤마는 인쇄된 대로 콤마로 쓴다 — 공백으로 바꾸거나 빼지 않는다.",
  "2. 금액은 원 단위 정수. △·▲·- 표시는 음수. 재무상태표의 괄호 금액(차감 계정)은 양수로 넣고 isContra를 참으로 한다.",
  "3. 칸이 비어 있으면 quote는 빈 문자열, amount는 0. 문서에 없는 항목은 목록에 넣지 않는다. 문자열 칸이 비어 있으면 빈 문자열.",
  "4. page는 받은 PDF 안에서 1부터 센 쪽 번호다(인쇄된 쪽 번호가 아니다).",
  "5. 날짜는 YYYY-MM-DD. 사업자등록번호는 인쇄된 그대로(가린 자리 * 포함).",
].join("\n");

export const CLASSIFY_INSTRUCTION = [
  "받은 PDF의 모든 쪽을 하나도 빼지 말고 분류하라. kind:",
  "- form3: 법인세 과세표준 및 세액조정계산서(별지 제3호서식)",
  "- form15: 소득금액조정합계표(별지 제15호서식)",
  "- form50eul: 자본금과 적립금조정명세서(을)(별지 제50호서식(을))",
  "- bs_fiscal: 사업연도말 재무상태표 · bs_valuation: 사업연도 중간 기준일(가결산 등) 재무상태표",
  "- income_stmt: 손익계산서 · corp_info: 회사 기본정보·법인 현황(발행주식·자본금 변동 등)",
  "- delta_data: 자산·부채 평가차이 자료(부동산 기준시가·장부가액·유가증권 등)",
  "- misc_notes: 그 밖의 평가 참고 사항(평가기준일까지 세액·퇴직급여추계액·확정 배당 등)",
  "- other: 위에 없는 쪽(평가서 해답·설명문 등)",
  "한 쪽에 두 종류 이상의 문서가 함께 있으면 kind에 위쪽(먼저 나오는) 문서를, alsoContains에 나머지 종류를 넣는다(없으면 빈 목록).",
  "fiscalYearEnd는 신고서·사업연도말 재무상태표·손익계산서의 사업연도 종료일, baseDate는 그 밖의 기준일(가결산·명세서 기준일·평가기준일). 모르면 빈 문자열.",
  "corpName·bizNo는 그 쪽에 인쇄된 법인명·사업자등록번호(없으면 빈 문자열).",
].join("\n");

const EXTRACT: Record<ExtractableKind, string> = {
  form3: `법인세 과세표준 및 세액조정계산서에서 사업연도 개시일·종료일, 법인명, 사업자등록번호와 금액이 적힌 코드를 옮겨라. 옮길 코드: ${FORM3_CODES.join("·")}. 각 코드는 code(두 자리 문자열)와 item.`,
  form15: "소득금액조정합계표의 모든 행을 옮겨라. side는 익금산입 및 손금불산입 쪽이면 addback, 손금산입 및 익금불산입 쪽이면 deduction. account는 과목, disposition은 처분(유보·기타사외유출 등), code는 처분 코드(없으면 빈 문자열). 합계 행은 rows에 넣지 말고 totals에 측별로.",
  form50eul: "자본금과 적립금조정명세서(을)의 모든 과목 행을 옮겨라(기초잔액·당기 중 감소·당기 중 증가·기말잔액). 합계 행은 rows에 넣지 말고 totals에 칸별로. periodStart·baseDate는 사업연도(기간) 시작일·끝일.",
  bs_fiscal: BS(),
  bs_valuation: BS(),
  income_stmt: "손익계산서에서 netIncome(당기순이익), forexGain(외화환산이익), forexLoss(외화환산손실), incomeTaxExpense(법인세비용), revenue(매출액)를 있는 것만 옮겨라. 사업연도 개시일·종료일 포함.",
  corp_info:
    "회사 기본정보에서 법인명, 사업자등록번호, 대표자, 평가기준일, 사업개시일, 사업연도 개시 월일(MM-DD), 중소기업 여부(적혀 있으면 yes/no, 없으면 not_stated)를 옮기고, amounts에 totalShares(발행주식총수 — 주 단위), faceValue(1주당 액면가액), capital(자본금)을 있는 것만. capitalChanges에는 자본금 변동마다 date, kind(유상증자 paid_in · 무상증자 free_issue · 유상감자 capital_reduction · 무상감자 free_reduction), shares(증감 주식수), pricePerShare(유상증자 1주당 납입금액 또는 유상감자 1주당 지급액 — 액면가가 아니다. 무상이면 빈 칸).",
  delta_data:
    "평가차이 자료를 옮겨라. realEstateRows: 토지 land · 건물 building · 그 밖 other로 kind, label, 취득일, 장부가액, 기준시가, 근저당 채권액, 취득가액·감가상각누계액(적혀 있을 때만, 없으면 빈 칸). securitiesRows: 발행회사, 보유주식수, 지분율(인쇄 그대로), 취득원가, 장부가액, 보충적 평가액, 시가 유무(yes/no/not_stated). otherRows: 부동산·유가증권 밖의 자산·부채 행(재무상태표 미계상이면 bsAccount 빈 문자열·장부가액 빈 칸). 평가기준일까지의 법인세·농어촌특별세·지방소득세, 퇴직급여추계액, 확정 배당·상여는 otherRows에 넣지 않는다(기타사항 문서에서 따로 옮긴다).",
  misc_notes:
    "평가 참고 사항에서 items에 평가기준일까지의 corporateTax(법인세)·farmSurtax(농어촌특별세)·localIncomeTax(지방소득세), retirementEstimate(퇴직급여추계액), dividend(확정 배당금)·officerBonus(임원 상여금)·otherConfirmedPayable(그 밖의 지급의무 확정액), confirmedRights(받을 권리가 확정된 금액)를 있는 것만 옮겨라. payableResolutionDate는 배당 등 결의일. yearlyLocalTaxes는 사업연도별 지방소득세·농어촌특별세(총결정세액) 표.",
};

function BS(): string {
  return "재무상태표의 모든 계정 줄을 위에서 아래 순서대로 옮겨라. section은 자산 asset · 부채 liability · 자본 equity. 대손충당금·감가상각누계액·국고보조금처럼 바로 위 계정에서 빼는 줄은 isContra 참. 유동자산·비유동자산·이익잉여금처럼 아래 계정을 합친 소계 줄은 isSubtotal 참. totals에 totalAssets(자산총계)·totalLiabilities(부채총계)·totalEquity(자본총계)·totalLiabilitiesAndEquity(부채와 자본총계). baseDate는 재무상태표 기준일.";
}

export function extractInstruction(kind: ExtractableKind): string {
  return EXTRACT[kind];
}
