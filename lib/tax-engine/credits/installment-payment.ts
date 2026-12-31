/**
 * 연부연납 (상증법 §71) — 기존 import 경로 유지용 재수출
 *
 * 상속세·증여세 연부연납 일정표(§71·§72·§68·§69)는 installment-schedule.ts.
 * 종전 증여세 간이 안내용 calcInstallmentPayment(원금 끝수·10원 미만 버림·허가일 미반영)는
 * 증여세 결과 화면이 같은 일정표 엔진을 쓰게 되면서 제거했다.
 */

export { CURRENT_SURCHARGE_RATE } from "../data/installment-surcharge-rates";
export {
  calcInstallmentSchedule,
  familyBusinessInstallmentEraBlock,
  giftMaxYears,
  inheritanceGeneralMaxYears,
  isInstallmentEligible,
  type FamilyBusinessInstallmentMode,
  type InstallmentScheduleInput,
  type InstallmentScheduleResult,
  type InstallmentScheduleRow,
  type SurchargeElections,
} from "./installment-schedule";
export { surchargeElectionAvailability } from "./installment-surcharge";
