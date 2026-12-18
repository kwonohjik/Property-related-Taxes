/**
 * 비상장주식 PDF 자동 입력 — 질문 문구(계획 §3.5 J·F 표). 공용 순수 함수.
 * 「모름」 선택지는 없다(D-11). 근거 문구는 계획서 §3.5에서 확인된 조문만 쓴다.
 */
import type { PendingItem } from "@/lib/unlisted-stock-ai/pending";
import type { FyAmountField } from "@/lib/unlisted-stock-ai/mapping-dictionary";
import type { UnlistedAiAnswer } from "@/lib/unlisted-stock-ai/answers";
import { pagesLabel } from "@/lib/unlisted-stock-ai/cross-check";

export type QuestionText = { title: string; detail?: string };

const won = (n: number | null | undefined) => (n == null ? "인쇄 오기 — 원문 확인" : `${n.toLocaleString("ko-KR")}원`);
const year = (p: PendingItem) => (p.fiscalYearEnd ? `${p.fiscalYearEnd.slice(0, 4)} 사업연도 ` : "");
/** 어느 서식인지 — 「(2023 사업연도 · 7쪽)」 */
const where = (p: PendingItem) => {
  const parts = [p.fiscalYearEnd ? `${p.fiscalYearEnd.slice(0, 4)} 사업연도` : "", p.pages?.length ? pagesLabel(p.pages) : ""].filter(Boolean);
  return parts.length ? `(${parts.join(" · ")})` : "";
};

/** J-22 표의 종류 · 1주당 금액 이름 */
export const CAPITAL_CHANGE_LABEL = {
  paid_in: { kind: "유상증자", price: "납입액" },
  free_issue: { kind: "무상증자", price: "" },
  capital_reduction: { kind: "유상감자", price: "지급액" },
  free_reduction: { kind: "무상감자", price: "" },
} as const;

/** 「없으면 0」 금액 질문 — 먼저 있음/없음을 고른다(없음 = 0으로 답함 · 계획 Q-2) */
export const ZERO_IF_NONE_CODES: readonly string[] = ["J-6", "J-17", "J-20", "J-21", "J-23"];

/** J-4에서 고를 수 있는 차감 칸(제6쪽) */
export const J4_TARGETS: { value: FyAmountField | "none"; label: string }[] = [
  { value: "subFines", label: "⑩ 벌금·과료·과태료·가산금·강제징수비(법인세법 §21 3호)" },
  { value: "subCompulsoryPublicCharges", label: "⑪ 법령상 의무 아닌 공과금(§21 4호)" },
  { value: "subPunitiveDamages", label: "⑫ 징벌적 손해배상금 등(§21의2)" },
  { value: "subWithholdingPenalty", label: "⑬ 의무불이행 세액·가산세(§21 1호 — 원천징수·대리납부·간접국세 징수불이행분 포함)" },
  { value: "subExcessiveExpenses", label: "⑭ 과다경비 등(§26)" },
  { value: "subNonBusinessExpenses", label: "⑰ 업무무관 비용(§27)" },
  { value: "none", label: "차감 대상 아님" },
];

/** 손금산입 측 업무용승용차 행(P-4) — ⑤에 더하는지 */
export const J4_CAR_TARGETS: { value: FyAmountField | "none"; label: string }[] = [
  { value: "addCarriedCarPayment", label: "⑤ 이월 손금산입액(법인세법 §27의2③④ — 감가상각비 800만원 초과 이월분·처분손실)" },
  { value: "none", label: "⑤가 아님(시행령 §50의2③ 정액법 5년 의무 상각 신고조정 등)" },
];

const TREATMENT_LABEL = {
  excluded_insurance_reserve: "㉠ 빼는 유보(보험업 준비금)",
  excluded_allowance: "㉡ 빼는 유보(제충당금·제준비금)",
  excluded_valued_asset: "㉢ 빼는 유보(상증법으로 평가한 자산)",
  included: "③에 넣는 유보",
} as const;

/** 자동 판정 한 줄 — 무엇을 어떻게 정했는가 */
export function autoDecisionText(p: PendingItem, a: UnlistedAiAnswer): string {
  if (a.code === "J-1") return `제50호(을) 「${p.account}」 ${won(p.amount)} → ${TREATMENT_LABEL[a.treatment]}`;
  if (a.code === "J-4") {
    const label = [...J4_TARGETS, ...J4_CAR_TARGETS].find((t) => t.value === a.target)?.label ?? a.target;
    return `${year(p)}제15호 「${p.account}」 ${won(p.amount)}(처분 ${p.disposition || "없음"}) → ${label}`;
  }
  if (a.code === "J-17") return `⑬ 배당금·상여금 → ${won(a.amount)}`;
  return p.code;
}

export function questionText(p: PendingItem): QuestionText {
  switch (p.code) {
    case "J-1":
      return {
        title: `제50호(을) 「${p.account}」 기말잔액 ${won(p.amount)} — ③ 유보금액에서 빼는 유보입니까?`,
        detail: p.related?.length
          ? "작성방법 3 ㉢ — 상각자산 중 일부만 상증법으로 평가했습니다. 장부를 유지하는 자산의 유보는 빼지 않습니다(아래 목록 참고)"
          : "평가심의위원회 운영규정 별지 제4호 서식 부표3 제2쪽 작성방법 3",
      };
    case "J-2":
      return { title: `「${p.account}」 — §55① 장부가액(취득가액 − 감가상각누계액)과, 평가액이 그보다 적을 때 정당한 사유가 있는지`, detail: "상증령 §55① 후단 · 재무상태표 금액과 다를 수 있습니다(대법원 2024두41069)" };
    case "J-3":
      return { title: `「${p.account}」(지분 ${p.note}) 주식의 평가 방법과 평가액`, detail: "상증령 §54③ — 10% 이하 보유 비상장주식" };
    case "J-3b":
      return { title: `「${p.account}」(지분 ${p.note}) — 그 법인이 평가 대상 법인 주식을 가지고 있습니까? 아니면 1주당 상증법 평가액`, detail: "상호보유면 이 기능에서는 평가할 수 없습니다" };
    case "J-4":
      if (p.field === "addCarriedCarPayment") {
        return { title: `${year(p)}제15호 손금산입 「${p.account}」 ${won(p.amount)} — ⑤ 이월 손금산입액입니까?`, detail: "⑤는 법인세법 §27의2③④ 이월분만 더합니다(상증령 §56④1다)" };
      }
      return { title: `${year(p)}제15호 「${p.account}」 ${won(p.amount)}(처분 ${p.disposition || "없음"}) — 어느 칸에서 뺍니까?`, detail: "그 해 법인세 가산세는 법인세액(⑧)에 이미 들어 있어 여기서 다시 빼지 않습니다" };
    case "J-5":
      return { title: `재무상태표 충당금 ${p.rows?.length ?? 0}개 중 평가기준일 현재 비용으로 확정된 것이 있습니까?`, detail: "상증칙 §17의2 4호 · 작성방법 15 「비용 확정분 제외」 — 확정분은 재무상태표 금액 그대로 두고, 확정되지 않은 충당금은 부채에서 뺍니다" };
    case "J-6":
      return { title: "평가기준일 현재 받을 권리가 확정된 금액(보험금 등) − 장부에 이미 계상된 금액", detail: "상증칙 §17의2 1호 · 없으면 0" };
    case "J-7":
      return { title: "평가기간 안에 매매·감정·수용·경매(공매) 가액이 있는 자산이 있습니까?", detail: "상증법 §60① — 서식으로는 알 수 없는 사항" };
    case "J-8":
      return { title: `「${p.account}」에 담보된 채권액`, detail: "상증법 §66 — 보충적 평가액과 채권액 중 큰 금액" };
    case "J-9":
      return { title: "감가상각 시인부족액(⑳)이나 장부에 반영하지 않은 외화환산손익(⑥·㉑)이 있습니까?", detail: "상증령 §56④2라·마 — ⑳ = 시인부족액 − 그 해 손금 추인한 전기 상각부인액 · 감가상각비조정명세서에만 나오는 사항" };
    case "J-10":
      return { title: "각 사업연도 법인세를 경정·수정신고했습니까?", detail: "상증령 §56④2가 — 경정 후 세액이 ⑧·⑨를 대신합니다" };
    case "J-11":
      return { title: "선급비용 중 평가기준일 현재 비용으로 확정된 금액 · 예금의 경과 미수이자(장부 미계상분)·원천징수세액 상당액", detail: "상증칙 §17의2 2호 · 상증법 §63④ — 없으면 0" };
    case "J-12":
      return { title: `검산이 맞지 않습니다${where(p)} — ${p.note ?? (p.quote ? `인쇄 「${p.quote}」` : "")}`, detail: "값을 고쳐 넣지 않습니다. 원본을 보고 쓸 값을 정하세요." };
    case "J-13":
      return { title: `${year(p)}제15호 「${p.account}」 ${won(p.amount)}(처분 ${p.disposition}) — 법인세법 §25 손금불산입액입니까?`, detail: "처분이 기타사외유출이 아닌 기업업무추진비 행 · §25면 ⑯에서 뺍니다" };
    case "J-14":
      return { title: `${year(p)}이월결손금 공제 전 소득 기준으로 다시 계산한 법인세액`, detail: "서식 08·09는 이월결손금 때문에 0으로 적혀 있을 수 있어 자동 계산하지 않습니다" };
    case "J-15":
      return { title: "해당 사업연도 외국법인세액이 있습니까?", detail: "상증령 §56④2가 괄호 — ⑧에 더합니다" };
    case "J-16":
      return { title: "재무상태표에 없는 자산·부채, 또는 상증법으로 다시 평가할 계정이 있습니까?", detail: "회수불능 채권 · 외화자산·부채 · 장기 채무 현재가치 · 미계상 자산·부채 등 — 영업권·확정 권리(J-6)는 넣지 않습니다" };
    case "J-17":
      return { title: "평가기준일 현재 처분결의된 배당금·임원 상여금·기타 지급의무 확정액 중 재무상태표에 없는 금액(⑬)", detail: "상증칙 §17의2 3호 나 · 없으면 0" };
    case "J-18":
      return { title: "평가기준일까지 발생한 소득분 법인세·농어촌특별세·지방소득세 중 재무상태표에 없는 금액(⑩⑪⑫)", detail: "상증칙 §17의2 3호 가 · 없으면 0" };
    case "J-19":
      return { title: "평가기준일 현재 임원·사용인 전원이 퇴직할 때의 퇴직급여추계액(⑭)", detail: "상증칙 §17의2 3호 다 — 재무상태표 퇴직급여충당부채는 ⑰로 옮깁니다" };
    case "J-20":
      return { title: "피상속인 사망으로 지급이 확정된 퇴직수당금·공로금 등 중 재무상태표에 없는 금액(⑮)", detail: "상속만 · 없으면 0" };
    case "J-21":
      return { title: "평가 대상 주식이 증자일 전 잉여금을 분배하지 않는 조건으로 증자한 주식이면 그 잉여금 유보액(⑦)", detail: "부표3 작성방법 7 · 해당하지 않으면 0" };
    case "J-22":
    {
      const shown = p.capitalRows?.length ?? 0;
      const total = Number(p.note ?? shown);
      const waiting = total > shown ? ` · 문서의 ${total}건 중 ${total - shown}건은 인쇄 숫자 확인(J-12)에 답하면 표에 나옵니다` : "";
      return { title: `PDF에서 읽은 자본금 변동 ${shown}건 — 아래 표가 문서와 맞습니까?`, detail: `상증령 §56③ 단서·⑤ — 맞으면 사업연도별 순손익(라)과 환산주식수(바)에 반영합니다${waiting}` };
    }
    case "J-23":
      return { title: "재무상태표 무형자산 중 영업권에 포함해 평가하는 매입 무체재산권의 감가상각 후 금액", detail: "상증령 §59② 단서 · 부표3 제5쪽 「아」 · 없으면 0" };
    case "J-24":
      return { title: `사업개시일(${p.note})이 평가기준일 전 3년 미만 — 개인사업자의 법인전환으로 개인·법인 사업기간 합계가 3년 이상입니까?`, detail: "상증령 §55③2호 단서 · §59② 괄호 — 개인사업 기간 순손익은 연도별로 직접 입력(법령에 산정 방법 없음 — 확인 필요)" };
    case "F-4":
      return { title: "부동산과다보유법인(소득세법 §94①4호다목)에 해당합니까?", detail: "문서 금액을 참고로 보입니다 — 비율 산식(소득령 §158④)은 직접 확인하세요" };
    case "F-6":
      return { title: "순자산가치로만 평가하는 사유(상증령 §54④)가 있습니까?", detail: "문서 금액을 참고로 보입니다" };
    case "F-7":
      return { title: "사업개시일 — 처음으로 재화·용역을 공급한 날", detail: "문서에서 읽은 날짜를 채워 두었습니다 · 상증령 §54④2호" };
    case "F-8":
      return { title: "1주당 액면가액 — 문서에서 읽지 못했습니다" };
    case "missing_amount":
      return { title: `${year(p)}문서에서 읽지 못한 금액 — ${p.note ?? p.field ?? ""}` };
  }
}
