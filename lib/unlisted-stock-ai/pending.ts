/**
 * 매핑이 정하지 못하고 남긴 자리 — 질문(J-n) 또는 금액 확인. 답을 받아 칸을 채우는 것은 PR-3c(`apply`).
 * 「모름」 선택지는 없다(D-11) — 남은 자리가 하나라도 있으면 종목을 만들지 않는다.
 */
import type { FyAmountField } from "./mapping-dictionary";
import type { DraftCapitalChange, NetAssetField } from "./map-net-asset";
import type { UnlistedAiAnswer } from "./answers";

export type PendingCode =
  /** 제50호(을) 행 — ③에서 빼는 유보인가(㉠·㉡·㉢·포함) */
  | "J-1"
  /** §55① 장부가액·정당한 사유(보충적 평가 행) */
  | "J-2"
  /** 지분 10% 이하 비상장주식 평가 방법 */
  | "J-3"
  /** 지분 10% 초과 비상장주식 — 상호보유·1주당 평가액 */
  | "J-3b"
  /** 충당금 중 비용 확정분인가 — 충당금 행 전부를 한 질문으로(`rows`) */
  | "J-5"
  /** 확정된 받을 권리 − 장부 중복분(⑤) */
  | "J-6"
  /** 평가기간 내 시가 */
  | "J-7"
  /** §66 담보 채권액 */
  | "J-8"
  /** 선급비용 확정분 · 예금 미수이자 */
  | "J-11"
  /** ⑬ 확정 배당·상여 등 중 재무상태표 미계상분 */
  | "J-17"
  /** ⑩⑪⑫ 평가기준일까지 법인세 등 중 재무상태표 미계상분 */
  | "J-18"
  /** ⑭ 퇴직급여추계액(기타사항에 없을 때) */
  | "J-19"
  /** ⑮ (상속만) 사망으로 확정된 퇴직수당금 등 */
  | "J-20"
  /** 자본금 변동 확인 */
  | "J-22"
  /** 사업개시일 확인 */
  | "F-7"
  /** 1주당 액면가액(문서에서 못 읽었을 때) */
  | "F-8"
  /** 제15호 미분류 행의 성격(⑩~⑰ 또는 차감 대상 아님) */
  | "J-4"
  /** ⑳ 감가상각 시인부족액·추인액 · ⑥㉑ 외화환산손익 (연도별) */
  | "J-9"
  /** 법인세 경정·수정신고 (연도별 — ⑧·⑨) */
  | "J-10"
  /** 검산·인쇄 오기 — 값 선택 */
  | "J-12"
  /** 처분이 기타사외유출이 아닌 기업업무추진비 행 */
  | "J-13"
  /** 제3호 07(이월결손금) ≠ 0인 연도의 법인세액 */
  | "J-14"
  /** 외국법인세액 (연도별) */
  | "J-15"
  /** 문서에 금액이 없어 직접 넣어야 하는 칸 */
  | "missing_amount"
  /** 기본정보에 없음 — 영업권 상당 매입 무체재산권(감가상각 후) */
  | "J-23"
  /** 사업개시 3년 미만 — §55③2호 단서·개인사업 기간 */
  | "J-24"
  /** 재무상태표에 없거나 다시 평가할 계정(하단 묶음) */
  | "J-16"
  /** 증자일 전 잉여금 유보액 */
  | "J-21"
  /** 부동산과다보유법인 */
  | "F-4"
  /** §54④ 순자산가치만 평가 사유 */
  | "F-6";

export type PendingItem = {
  /** 연도·문서·행까지 포함한 고정 키 — 답을 다시 붙일 때 쓴다 */
  id: string;
  code: PendingCode;
  fiscalYearEnd?: string;
  docKey?: string;
  /** 그 문서의 원래 파일 쪽 — J-12 카드가 어느 서식인지 보인다 */
  pages?: number[];
  /** 문서 안 금액 경로(`codes.41` · `rows[3].amount` 등) — J-12 답으로 값을 고칠 때 쓴다 */
  path?: string;
  /** 제15호 행 번호(0부터) */
  rowIndex?: number;
  account?: string;
  disposition?: string;
  /** 문서에 적힌 금액(인쇄 오기면 null) */
  amount?: number | null;
  quote?: string;
  /** 대상 칸 — 정해져 있거나 사전이 제안하는 칸(제6쪽 또는 순자산 칸 이름) */
  field?: FyAmountField | NetAssetField;
  /** 함께 보여 줄 관련 줄(차감 계정의 본 계정 · 문서에 적힌 참고 금액들). `path`는 J-12 「값을 고침」이 고칠 문서 안 금액 경로 */
  related?: { label: string; amount: number; path?: string }[];
  /** 문서에 적힌 날짜·비율 등 참고 문자열 */
  note?: string;
  /** 업로드 서식으로 판정할 수 없는 사항 — 질문 표 맨 아래 묶음에서 전체 1회 묻는다(D-18) */
  outsideDocuments?: true;
  /** 한 질문에 묶은 행(J-5 충당금 — 행마다 답) */
  rows?: { key: string; account: string; amount: number | null; parent?: { label: string; amount: number } }[];
  /** J-22 — 문서에서 읽은 자본금 변동 행(인쇄 숫자가 어긋난 행은 J-12 답 뒤에 들어온다) · `note` = 문서에 적힌 건수 */
  capitalRows?: (DraftCapitalChange & { page: number })[];
  /**
   * 작성방법 문언·조문이 답을 정하는 자리 — 질문 표가 아니라 「자동 판정」 묶음에 근거와 함께 보인다(Q-A).
   * 사용자가 답을 넣으면(「바꾸기」) 그 답이 이긴다.
   */
  auto?: { answer: UnlistedAiAnswer; basis: string; check?: string };
};
