/**
 * InheritanceTaxResultView — Props 타입 + 자산 카테고리 라벨 상수.
 * 800줄 정책에 따라 InheritanceTaxResultView.tsx에서 분리 (2026-06-09).
 */
import type { InstallmentCollateralForm } from "@/lib/calc/collateral-form-data";
import type {
  EstateItem,
  InheritanceTaxResult,
  Heir,
  PriorGift,
  DebtItem,
  PresumedInheritanceItem,
  ExemptionCheckedItem,
} from "@/lib/tax-engine/types/inheritance-gift.types";
import type { FamilyBusinessInheritanceInput } from "@/lib/tax-engine/types/inheritance-family-business.types";
import type { FarmingInheritanceInput } from "@/lib/tax-engine/types/inheritance-gift.types";
import type { AddressValue } from "@/components/ui/address-search";
import type { PaymentInKindAcceptanceInputs } from "@/components/calc/results/payment-in-kind/PaymentInKindAcceptanceBlock";
import type { InstallmentFbSelection } from "@/lib/calc/inheritance-installment-family-business";
import type { LegacyFuneralDebtInput } from "@/lib/calc/inheritance-legacy-funeral-debt";

/**
 * 재산 평가 내역 표시명 — 사용자가 자산 이름(name)을 비우면 내부 id(prop-…·stock-…) 대신
 * 카테고리 한글 라벨 표시. (출처: CategoryChangeDialog CATEGORY_LABELS + listed/unlisted_stock)
 */
export const ASSET_CATEGORY_LABELS: Record<EstateItem["category"], string> = {
  real_estate_land: "토지",
  real_estate_building: "상업용 건물",
  real_estate_apartment: "주택",
  listed_stock: "상장주식",
  unlisted_stock: "비상장주식",
  cash: "현금",
  financial: "예금·펀드·채권·공제금",
  deposit: "전세보증금 반환채권",
  superficies: "지상권",
  intangible_ip: "무체재산권",
  receivable: "채권 (대여금·외상매출금 등)",
  convertible_bond: "전환사채등 (전환사채·신주인수권부사채 등)",
  trust_benefit: "신탁수익권",
  periodic_payment: "정기금받을권리",
  crypto_asset: "가상화폐 (가상자산)",
  other: "기타 재산",
};

export interface InheritanceTaxResultViewProps {
  result: InheritanceTaxResult;
  onReset: () => void;
  onBack: () => void;
  /** 1단계로 이동 (입력값 보존) */
  onGoToFirst?: () => void;
  /** 특정 입력 단계(0~4)로 이동해 수정 (입력값 보존) — 결과 화면 "입력 수정" 칩 */
  onEditStep?: (step: number) => void;
  showLoginPrompt?: boolean;
  /** 상속인·수유자·영리법인 배열 — HeirAllocationSummaryTable 표시용 */
  heirs?: Heir[];
  /** 채무·공과·장례비 협의분할 항목 (방안 C — undefined: OFF 모드) */
  debtItems?: DebtItem[];
  /** 상속재산 입력 — §22 카운트 계산용 */
  estateItems?: EstateItem[];
  /** 사전증여 행별 명세 — InheritanceFilingFormTable 표시용 (Phase 3) */
  priorGifts?: PriorGift[];
  /** 비과세·과세가액불산입 입력 — 부표2 계 ⑲~㉔ per-heir 기재용 */
  exemptions?: ExemptionCheckedItem[];
  /** 상속개시일 (ISO date) — InheritanceFilingFormTable 13년 cutoff 분기용 */
  deathDate?: string;
  /** 추정상속재산 입력 — SourceDataSummarySection Table B용 (2026-05-28) */
  presumedItems?: PresumedInheritanceItem[];
  /** 가업상속 입력 — 별지 제1호서식(가업상속공제신고서) 나·다 칸용 */
  familyBusinessInput?: FamilyBusinessInheritanceInput;
  /** 영농 요건 입력 — 별지 제2호서식(영농상속공제신고서) */
  farmingInput?: FarmingInheritanceInput;
  /** 피상속인 성명 — 각 신고서 인적사항 칸 (계산 미사용, 식별정보) */
  decedentName?: string;
  /** 피상속인 주민등록번호 — 각 신고서 인적사항 칸 */
  decedentResidentNumber?: string;
  /** 피상속인 주소 (Vworld) — 별지9호 ⑪칸. 선택 입력, 미입력 시 빈칸. */
  decedentAddress?: AddressValue;
  /** 저장된 계산 id — 서버 PDF 선택 출력(PR-2)용. 미저장/비로그인 시 undefined */
  savedId?: string;
  /** 연부연납 입력 (Step4, §71·§72) — 결정세액 미영향 투영 */
  installmentEnabled?: boolean;
  /** 납세담보제공서 표시 전용 */
  installmentCollateral?: InstallmentCollateralForm;
  installmentYears?: string;
  /** 가업상속재산분 선택 — 「가업상속재산 포함」을 끄면 undefined */
  installmentFb?: InstallmentFbSelection;
  installmentFutureRate?: string;
  installmentPermitDate?: string;
  installmentElect2020?: boolean;
  installmentOptOut2023?: boolean;
  /** 분납 입력 (Step4, §70②) — 연부연납과 배타. 결정세액 미영향 투영 */
  splitPaymentEnabled?: boolean;
  splitPaymentAmount?: string;
  /** 물납 입력 (Step4, §73) — 결정세액 미영향 투영 */
  paymentInKindEnabled?: boolean;
  paymentInKindIneligibleAmount?: string;
  /** 상속 뒤에 부적당해진 재산(§73③) */
  paymentInKindLaterIneligibleAmount?: string;
  paymentInKindRequestedAmount?: string;
  /** 물납 신청일(빈칸이면 기한 후 신고일, 그것도 없으면 신고기한) */
  paymentInKindApplicationDate?: string;
  /** 기한 후 신고일 — 정기신고면 빈칸 */
  lateFilingDate?: string;
  /** 무신고 — 물납 신청일을 신고기한으로 보지 않는다 */
  isUnfiled?: boolean;
  /** 유가증권 수납가액(상증령 §75①3호) 입력 — 폼에서 한 덩어리로 */
  paymentInKindSecurities?: PaymentInKindAcceptanceInputs;
  /** 거주자/비거주자 — 연부연납 신고기한 6/9개월 산정 (§67④) */
  decedentType?: "resident" | "non_resident";
  /** 기본 입력 모드(협의분할 OFF) 장례비·「공과금+채무」 — 엔진에 보낸 값(부표3 화면·PDF용). 협의분할 ON이면 undefined */
  legacyFuneralDebt?: LegacyFuneralDebtInput;
}
