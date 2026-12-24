/**
 * 평가차액 「평가액 계산」 계정 종류 — 라벨·순서(교재 자산 ①~⑫·부채 ①~⑤)·안내 문구.
 * 산식·하한 판정은 엔진 `account-valuation.ts`가 정하고 여기는 표시만 한다.
 */
import type { AccountCalc, AccountCalcKind } from "@/lib/tax-engine/property-valuation/account-valuation";

export const ACCOUNT_CALC_LABEL: Record<AccountCalcKind, string> = {
  deposit: "예금·적금",
  receivable: "매출채권·대여금 등",
  receivable_pv: "장기채권 (현재가치)",
  land: "토지",
  building: "건물",
  structure: "구축물",
  presale_building: "분양 중인 건물",
  presale_land: "분양 중인 건물의 부수토지",
  intangible: "매입 무체재산권",
  fx_asset: "외화자산",
  bond: "사채",
  loan: "차입금",
  presale_income: "익금산입 분양수입금액",
  fx_liability: "외화부채",
};

/** 숫자 칸 — 엔진 계산 순서대로 */
export interface AccountCalcFieldSpec {
  key: Exclude<keyof AccountCalc, "kind" | "schedule" | "termUndetermined" | "contentChanged" | "jibun" | "useLocalStandard">;
  label: string;
  hint?: string;
  /** 기본 "원"(정수). 그 밖의 단위는 소수 입력 */
  unit?: "㎡" | "%" | "외화" | "원/외화";
}

const INTEREST: AccountCalcFieldSpec = {
  key: "accruedInterest",
  label: "미수이자",
  hint: "평가기준일까지 발생한 이자상당액입니다. 없으면 비워 둡니다.",
};
const UNPAID_INTEREST: AccountCalcFieldSpec = {
  key: "accruedInterest",
  label: "미지급이자",
  hint: "평가기준일까지 발생한 이자상당액입니다. 없으면 비워 둡니다.",
};
const FX: AccountCalcFieldSpec[] = [
  { key: "foreignAmount", label: "외화 금액", unit: "외화" },
  {
    key: "exchangeRate",
    label: "환율",
    unit: "원/외화",
    hint: "평가기준일 현재 기준환율 또는 재정환율(외화 1단위당 원). 100단위로 고시되는 통화는 1단위로 바꿔 입력합니다.",
  },
];

/** 토지(면적·공시지가)·건물·구축물·장기채권의 전용 위젯은 `AccountCalcFields`가 그린다 */
export const ACCOUNT_CALC_FIELDS: Record<AccountCalcKind, AccountCalcFieldSpec[]> = {
  deposit: [
    { key: "principal", label: "예입총액" },
    INTEREST,
    { key: "withholdingTax", label: "원천징수세액", hint: "미수이자에 대한 원천징수세액 상당액입니다." },
  ],
  receivable: [
    { key: "principal", label: "채권 원본", hint: "대손충당금을 빼기 전 금액입니다." },
    {
      key: "uncollectible",
      label: "회수불가능한 금액",
      hint: "평가기준일 현재 회수할 수 없다고 인정되는 금액만 넣습니다. 대손충당금 설정액이 아닙니다.",
    },
    INTEREST,
  ],
  receivable_pv: [],
  land: [{ key: "area", label: "토지 면적", unit: "㎡", hint: "필지마다 행을 하나씩 만듭니다." }],
  building: [{ key: "standardValue", label: "건물 기준시가" }],
  structure: [
    { key: "replacementCost", label: "재취득가액등", hint: "다시 건축하거나 다시 취득할 때 드는 금액입니다." },
    { key: "depreciation", label: "감가상각비상당액", hint: "설치일부터 평가기준일까지, 법인세법상 기준내용연수로 계산한 금액입니다(상증칙 §16④)." },
  ],
  presale_building: [
    { key: "saleAmount", label: "건물 분양가액" },
    { key: "progressPct", label: "작업진행률", unit: "%", hint: "평가기준일 현재 진행률을 소수 2자리까지 입력합니다." },
  ],
  presale_land: [{ key: "saleAmount", label: "부수토지 분양가액" }],
  intangible: [
    { key: "acquisitionCost", label: "취득가액" },
    { key: "depreciation", label: "감가상각비", hint: "취득일부터 평가기준일까지 법인세법상 감가상각비입니다." },
    {
      key: "futureIncomeValue",
      label: "장래 이익을 고려한 평가액",
      hint: "상증법 §64 2호 평가액입니다. 취득가액 − 감가상각비와 비교해 큰 금액을 씁니다.",
    },
  ],
  fx_asset: FX,
  bond: [{ key: "principal", label: "사채 액면금액", hint: "사채할인·할증발행차금은 가감하지 않습니다." }, UNPAID_INTEREST],
  loan: [{ key: "principal", label: "차입금 원본" }, UNPAID_INTEREST],
  presale_income: [
    { key: "recognizedPrior", label: "직전 사업연도까지 익금산입액" },
    { key: "recognizedCurrent", label: "이후 평가기준일까지 익금산입액" },
  ],
  fx_liability: FX,
};

/** 계정별 주의 — 다른 칸과 두 번 더해지는 경우 등 */
export const ACCOUNT_CALC_NOTE: Partial<Record<AccountCalcKind, string>> = {
  receivable:
    "표의 「장부」 칸에는 대손충당금을 뺀 재무상태표 금액을 넣습니다. 그러면 충당금만큼 평가차액이 생기므로, 같은 대손충당금을 순자산가액 표의 ⑰ 제충당금에 다시 넣으면 두 번 더해집니다.",
  building:
    "토지와 건물을 함께 고시한 가격(공동주택가격·개별주택가격·상업용 건물 등)이 있는 부동산은 토지 행을 따로 만들지 말고 그 고시가격을 한 행에 넣습니다.",
  presale_building:
    "분양가액이 시가로 인정될 때 씁니다(사실판단). 「장부」 칸에는 재무상태표에 남아 있는 그 건물의 재고·미완성공사 금액을 넣고, 익금에 산입한 분양수입금액은 부채 행에 따로 더합니다.",
  presale_land:
    "분양가액이 시가로 인정될 때 씁니다(사실판단). 시가로 볼 수 없으면 「토지」로 전체 면적을 평가하고, 익금에 산입한 분양수입금액 중 토지분을 부채 행에 더합니다.",
  intangible:
    "영업권에 포함해 평가하는 무체재산권은 여기 넣지 않고 영업권 입력의 「아」 칸에 넣습니다. 개발비는 자산에서 빼는 항목이므로 순자산가액 표에서 뺍니다.",
  loan: "평가기준일이 2010.2.18. 이후이고 상환기간이 5년을 넘는 장기 채무는 이 계산 대신 행의 「현재가치 할인」을 씁니다.",
  presale_income:
    "분양가액이 시가면 건물·토지 상당액을, 시가가 아니면 토지 상당액만 넣습니다. 재무상태표 부채에 이미 들어 있지 않은 금액이므로 「장부」 칸은 비워 둡니다.",
};

/** 장부가액 하한을 따지지 않는 자산 계정의 이유 */
export const NO_FLOOR_REASON: Partial<Record<AccountCalcKind, string>> = {
  deposit: "장부가액보다 적어도 정당한 사유가 있는 것으로 보아 이 평가액을 씁니다 (서면4팀-133, 2004.2.25.).",
  receivable_pv:
    "상증칙 §18의2②1호로 평가한 채권은 장부가액보다 적어도 정당한 사유가 있는 것으로 보아 이 평가액을 씁니다 (서면4팀-133, 2004.2.25. — 5년 초과 채권 회신).",
  receivable: "회수불가능한 금액은 상증령 §58② 단서에 따라 빼므로 장부가액과 비교하지 않습니다.",
  presale_building: "분양가액(시가)으로 평가하므로 장부가액과 비교하지 않습니다.",
  presale_land: "분양가액(시가)으로 평가하므로 장부가액과 비교하지 않습니다.",
  intangible: "평가액이 이미 취득가액 − 감가상각비 이상이므로 장부가액과 따로 비교하지 않습니다.",
};
