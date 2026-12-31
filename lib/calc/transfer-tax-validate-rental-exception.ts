/*
 * 🔑 field(입력칸 이동) 부착 범위 — Phase 4
 *
 * 계산기의 장기임대 특례 카드는 `mode="calc"`라 **시나리오·임대주택 호별 정보(① 18필드)를 읽기 전용으로 보여주고**
 * 「고치려면 판정 메뉴로 돌아가세요」라고 안내한다(`RentalHousingExceptionSection`). 그 값에 대한 오류
 * (임대주택 0호 · 사업자등록일 · 등록유형·면적·기준시가 · 말소일 · 기타 요건 자기확인 · 이력 선택)는 계산기 화면에
 * 입력칸이 없으므로 field를 달지 않는다 — 카드로 후퇴하면 그 카드가 이 안내를 보여준다.
 * 계산기에서 고칠 수 있는 칸(② §161① 안분 · ③ 거주기간·등록 이후 거주기간 · §154⑩ 사실 · 취득일)만 단다.
 */
/**
 * 장기임대주택 거주주택 비과세 특례 검증 (⑧, 소령 §155⑳)
 *
 * `transfer-tax-validate-asset.ts`에서 분리 (800줄 정책). 자동 안분 fallback 금지 원칙 준수.
 * B 시나리오 취득/현양도 기준시가는 환산 모드 연동 시(isPhrpStdPriceLinked) 자산-수준
 * standardPriceAtAcq/Transfer가 단일 소스 — UI(⑤)·API 변환(④)과 동일 ternary (3중 패턴).
 */
import type { MergeRentalState } from "@/lib/calc/merge-rental-carveout-form";
import { parseAmount } from "@/lib/calc/number-parse";
import { parseDecimal } from "@/lib/calc/number-parse";
import { canDeclareRentalHousingException } from "./rental-housing-exception-scope";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { isPhrpStdPriceLinked } from "./transfer-phrp-stdprice-link";
import { deriveRentalArticle } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/eligibility";
import { isTerminationEligibleArticle } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/eligibility";
import { rentalSuccessionOf } from "@/lib/stores/calc-wizard-asset-rental-period";
import { rentalUnitRegApplicationDate } from "./rental-succession";
import { rentalUnitRegistrationBasis } from "./rental-succession";
import { rentalUnitUsesDonorRegistration } from "./rental-succession";
import { successionPeriodOverlap } from "./rental-succession-overlap";
import { successionOverlapMessage } from "./rental-succession-overlap";
import { rentalUnitPreAddendaDemolitionInScope } from "./rental-unit-termination-scope";
import {
  isLifetimeLimitEra155_20,
  isAddendumTransitionEffective,
  isPreLifetimeLimitRegime,
} from "@/lib/tax-engine/data/rental-155-20-era";
import { aptDeadlineExtensionIncomplete, rentalUnitAptDeadlineInScope } from "./apt-deadline-extension-scope";
import { fieldError } from "./transfer-tax-validate-field";
import { rentalResidenceRequirementStatus } from "./rental-residence-requirement-status";
import { rentalEraAcquisitionDateOf } from "./rental-residence-requirement-status";
import { primaryAcquisitionDateOf } from "./transfer-tax-api-carryover";
import { priorResidenceTransferDateRange } from "@/lib/tax-engine/transfer-tax/rental-housing-exception/prior-residence-range";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { TRANSFER_RENTAL_HOUSING } from "@/lib/tax-engine/legal-codes/transfer";
import { MIXED_USE_RENTAL_B_UNSUPPORTED } from "@/lib/tax-engine/transfer-tax-mixed-use-rental-residence-message";
import { resolveHighValueHouseThreshold, resolveHighValuePriceCheck } from "@/lib/tax-engine/one-house/threshold";

export function validateRentalHousingException(
  rh: AssetForm["rentalHousingException"] | undefined,
  asset: AssetForm,
  /**
   * 자산 인덱스 — **필수다**. 기본값 0을 주면 컴패니언 호출부가 인자를 빠뜨렸을 때
   * 조용히 통과해, 좁히려던 축이 그대로 열린다(P6-c-4).
   */
  assetIndex: number,
  label: string,
  formTransferDate?: string,
  /**
   * 🔴 **⑤와 같은 축이다** (P4-3a · 3중 패턴). 판정 메뉴는 §161 안분 입력을 화면에 띄우지
   *    않으므로(`RentalHousingSectionMode`), 여기서 그 값을 필수로 막으면 **화면에 없는 칸**
   *    때문에 판정이 영구 차단된다 — 이 파일이 `:26`에서 이미 한 번 겪은 dead-end다.
   *    ⑤가 감추는 것은 ⑧도 요구하지 않는다.
   */
  mode: "full" | "facts" = "full",
  /**
   * §155의3① — 거주주택이 상생임대주택이면 「제155조제20항제1호 … 거주기간의 제한을 받지 않는다」(OH-42).
   * 엔진(`checkEligibility`의 `winWinResidenceExempt`)과 같은 술어 `qualifiesWinWinRental` 결과를 호출부가
   * 넘긴다 — 여기서 24개월로 막으면 판정 메뉴·엔진은 비과세인데 계산기만 영구 차단된다.
   */
  winWinResidenceExempt = false,
  /**
   * §154⑩+§154①(I-5) — 거주주택 **취득 당시** 조정대상지역 여부. `rentalUnits`가 0호인 B
   * (§154⑩ 표준 경로)이면서 2019.2.12 **전** 취득(「종전규정」)인 경우에만 거주요건(2년, 일반
   * 거주기간) 여부를 가른다 — 엔진(`checkPhrp154_10Eligibility`)과 같은 분기.
   * 미전달(기본 false)이면 이 하위 검증만 건너뛴다 — 엔진이 여전히 최종 판정하므로 세액이
   * 침묵으로 틀려지지 않는다(막지 않을 뿐 계산은 정확하다).
   */
  wasRegulatedAtAcquisition = false,
  /**
   * OH-40 이력 칸(⑤ `RentalLifetimeLimitBlock`)이 **화면에 있을 때만** 필수로 막는다 — 판정 메뉴(`facts`)와 부담부증여(카드
   * `mode="full"` — 증여세 경로 ⑧ `gift-burdened-rental-exception.ts`가 true를 넘긴다). 계산기(`calc` 카드)는 그 칸이 없어
   * 막으면 막다른 오류라 기본값은 `mode === "facts"`다(S06-9 · 3중 패턴).
   */
  requirePriorHistory: boolean = mode === "facts",
  /**
   * §161 안분 12억 판정에 쓰는 물건 양도가액 입력(엔진 `resolveHighValuePriceCheck`의 인자). 취득 뒤 하락했다가 회복한 입력
   * (직전 양도 당시 < 취득 당시)을 12억 이하에서만 열기 위한 것이다 — 모르면(미전달) 열지 않는다(결정 #22 하위 다).
   */
  highValuePrice?: { burdenedGiftDenominator?: number; totalPropertyTransferPrice?: number; transferPrice: number },
  /**
   * ④가 실어 보내는 §154① 단서 사유(게이트·정규화를 거친 값 — `effectiveProvisoReason`). 1호·2호가목·3호면 거주주택 보유 2년을
   * 막지 않는다 — 단서 성립(수용일 기한·거주 1년 등)은 엔진이 판정한다(`rentalResidenceDecisiveProviso`). 계획서
   * `rental-residence-holding-proviso.plan.md` D-9. §154⑩ 단독 경로(B · 0호)는 엔진과 같이 범위 밖이다.
   */
  provisoReason?: string,
  /** §155④⑤ × ⑳ 상대 쪽 임대(`lib/calc/merge-rental-carveout-form.ts`) — 시나리오 A 거주 2년 분기만 본다. */
  mergeRental?: MergeRentalState,
  /**
   * 거주주택 **요건 미달**(거주 2년·등록 후 거주 2년·§154⑩ 종전규정 거주 2년·보유 2년)을 막는가. 계산기(`calc` 카드)는 false다 —
   * 선언을 끌 칸이 없어 막으면 판정 메뉴가 「과세」로 답한 사실의 세액을 낼 수 없다. 엔진은 선언이 있어도 불성립으로 계산한다 — 임대주택을
   * 센 특례 없는 세액이다(명부에 임대 행이 있으면 미선언과 같다 · 실측 6건 · 계획서 `axis-b-late-share-surcharge-and-rhe-dead-end.plan.md` B ·
   * 카드의 「✗ 미충족」 표시가 안내한다). 선언 토글이 있는
   * 부담부증여 카드(`mode="full"`)는 종전대로 막는다. 미입력·입력 모순·미답 문항은 이 값과 무관하게 막는다.
   */
  blockRequirementShortfall = true,
): string | null {
  if (!rh?.applyException) return null;
  if (asset.isMixedUseHouse && rh.scenario === "B") return fieldError("rentalHousingException.scenario", `${label}: ${MIXED_USE_RENTAL_B_UNSUPPORTED}`);
  /**
   * 🔴 자산 종류 게이트 — ⑤와 **같은 술어**를 쓴다 (2026-09-07 UI 리뷰).
   *
   * 종전에는 여기에 술어가 없어, 주택에서 특례를 켠 뒤 종류를 토지·상가 등으로 바꾸면
   * 「임대주택 정보를 1호 이상 입력하세요」로 계산이 영구 차단됐다 — 그 입력 카드는
   * ⑤ 게이트(`AssetSectionExtras.tsx:28`) 밖이라 **화면에 없다**(dead-end).
   */
  /**
   * 🔴 **위치 축도 함께 본다** (P6-c-4). ④는 primary만 보내므로(엔진 입력이 top-level 단일
   *    객체다) 컴패니언에서 검증하면 **효과 없는 입력 때문에 계산이 차단된다** — 실측으로
   *    확인했다. ⑤가 같은 술어로 카드를 감춘다.
   */
  if (!canDeclareRentalHousingException(asset.assetKind, assetIndex)) return null;

  // 재개발·재건축 완공 주택은 시나리오 A만 — B(§161 기간 안분)와 §166 산식을 결합할 근거가 없다(계획서 redev-apt-rental-residence-155-20.plan.md Q-2 (a)).
  //   엔진도 같은 입력이 오면 비과세를 거두고 확인 필요를 알린다(`REDEV_APT_RENTAL_SCENARIO_B_NOTICE`).
  if (asset.assetKind === "redevelopment_apt" && rh.scenario === "B") {
    // 계산기 카드에는 시나리오 칸이 없다(판정 메뉴에서 넘겨받은 선언) — 칸 앵커 없이 문장으로 막는다(「임대주택 정보를 1호 이상」과 같은 형식).
    return (
      `${label}: 재개발·재건축으로 완공된 주택은 장기임대주택 특례의 직전거주주택보유주택(시나리오 B · 소득세법 시행령 §161 기간 안분)으로 계산하지 않습니다 — §161 안분과 §166 양도차익 산식을 결합할 근거를 확인하지 못했습니다(확인 필요). 판정 메뉴에서 시나리오 A에 해당하는지 확인하세요.`
    );
  }

  /**
   * 임대주택 1호 이상 필수 — **시나리오 A만**. B(PHRP)는 0호를 허용한다(I-5): 양도일 현재
   * 공동보유 중인 장기임대주택이 하나도 없는 §154⑩ 표준 경로가 그 경우다.
   */
  if (!rh.rentalUnits || rh.rentalUnits.length === 0) {
    if (rh.scenario === "A") {
      return `${label}: 장기임대주택 특례 — 임대주택 정보를 1호 이상 입력하세요.`;
    }
    // §154⑩ 표준 경로(I-5) — 1호(등록·운영 사실)만 여기서 확인. 2호(PHRP)는 아래 B 전용 블록
    // (§161 안분 입력과 같은 자리)에서, 보유·거주는 더 아래(OH-15 자리·거주기간 편집기)에서 판정한다.
    if (!rh.wasRegisteredRentalOrChildcare) {
      return fieldError("rentalHousingException.wasRegisteredRentalOrChildcare", `${label}: 장기임대주택 특례(§154⑩) — 이 주택이 임대주택으로 등록되거나 어린이집으로 설치·운영된 사실이 있는지 확인하세요.`);
    }
  }

  /**
   * 🔴 호별 「요건 충족」 토글(나목 국민주택·2호 · 라목 5호 · §155⑳2호 자기확인)은 **계산기(`full`)에서만 막는다** (S16-6).
   *
   * 이 토글들은 「입력 누락」이 아니라 **요건 사실 그 자체**다. OFF는 엔진(`checkEligibility`)이 호별 불충족 사유
   * (`unitFailReasons`)와 함께 불성립으로 답한다 — 판정 메뉴는 그 답을 보여주는 화면이다
   * (`one-house-exemption-validate.ts` 헤더 「막는 것은 판정이 **불가능한** 입력뿐」). 여기서 막으면 사실대로 끄거나
   * 모르는 사용자가 「충족」을 켜야만 진행되어(모름 = 혜택 불성립 + 확인 필요와 반대 방향) 불성립 결론에 도달할 수 없다.
   * 같은 「2호 이상」 토글이 다·바·자목에서는 이미 막지 않는다. 자기확인 OFF도 엔진이 「확인 필요」 사유로 불성립 처리한다.
   * 계산기(`blockRequirementShortfall` false)도 막지 않는다 — 계산기 카드(`mode="calc"`)는 호 카드를 그리지 않아 고칠 칸이
   * 없고(판정 메뉴에서 넘겨받은 호), 엔진이 같은 입력을 불성립으로 계산한다(#2868 거주·보유 미달과 같은 구조 · 사용자 결정
   * 2026-11-04 D-3, `docs/00-pm/rental-155-20-review-fixes.plan.md` PR-3). 부담부증여 카드(`full` 기본값)는 종전대로 막는다.
   * ④는 OFF를 `false`로 보내므로(`?? false`) ⑧을 풀어도 엔진 입력이 달라지지 않는다 — 3중 패턴.
   */
  const blocksUnitFactToggles = mode === "full" && blockRequirementShortfall;

  // 호별 검증 (임대주택이 있을 때만 — §154⑩ 표준 경로는 0호라 이 루프를 건너뛴다)
  for (let i = 0; i < rh.rentalUnits.length; i++) {
    const u = rh.rentalUnits[i];
    const unitLabel = `${label} 임대주택 #${i + 1}`;
    // 사업자등록등 — 세무서·지자체 둘 다 필수
    if (!u.businessRegistrationDate) return `${unitLabel}: 세무서 사업자등록일을 입력하세요.`;
    if (!u.rentalRegistrationDate) return `${unitLabel}: 지자체 임대사업자등록신청일을 입력하세요.`;
    // V-3 — 「등록을 한」 경계·기산은 등록일(서면-2021-법규재산-3280). 신청일로 간주하지 않는다.
    if (!u.rentalRegisteredDate) return `${unitLabel}: 지자체 임대사업자 등록일(등록증의 등록일)을 입력하세요.`;
    if (u.rentalRegisteredDate.slice(0, 10) < u.rentalRegistrationDate.slice(0, 10)) {
      return `${unitLabel}: 지자체 임대사업자 등록일은 등록신청일(${u.rentalRegistrationDate.slice(0, 10)}) 이후여야 합니다.`;
    }

    // 임대기간 interval 모드 — malformed(종료<시작)·구간 겹침만 차단(월수 부족은 엔진 RENTAL_PERIOD_SHORT 위임, direct 대칭)
    if (u.rentalInputMode === "interval") {
      const ps = u.rentalPeriods ?? [];
      for (let k = 0; k < ps.length; k++) {
        if (ps[k].start && ps[k].end && ps[k].end < ps[k].start) {
          return `${unitLabel}: 임대 구간 #${k + 1} 종료일은 시작일보다 이후여야 합니다.`;
        }
      }
      // 겹침 차단 — sumRentalMonths 단순합산 이중계산 방지 (residence 정책 동일)
      const complete = ps
        .map((p, idx) => ({ ...p, idx }))
        .filter((p) => p.start && p.end)
        .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
      for (let k = 1; k < complete.length; k++) {
        if (complete[k - 1].end > complete[k].start) {
          return `${unitLabel}: 임대 구간 #${complete[k - 1].idx + 1}과 #${complete[k].idx + 1}이 겹칩니다. 겹치면 임대기간이 이중 계산되므로 분리·병합하세요.`;
        }
      }
    }

    // 임대사업 승계(상속·같은 세대원 증여·포괄양수) — 전 임대사업자 임대개월 미입력은 차단(자동 간주 없음 · 조특령 §97⑤3호 합산 대상).
    // 증여는 증여자 날짜도 필수(G-3 — 수증자 날짜로 대신하지 않는다). 상속은 피상속인 날짜 선택. ④가 `donorRegistration`을 보내는 조건과 같은 술어(`rentalUnitUsesDonorRegistration`).
    const succession = rentalSuccessionOf(u);
    if (succession && !(parseFloat(u.decedentRentalMonths ?? "") > 0)) {
      return `${unitLabel}: ${
        succession === "inheritance"
          ? "상속받은 임대주택이면 피상속인 임대기간(개월)을 입력하세요."
          : succession === "household_gift"
            ? "같은 세대원에게 증여받아 계속 임대하는 주택이면 증여자 임대기간(개월)을 입력하세요."
            : "포괄양수한 임대주택이면 전 임대사업자 임대기간(개월)을 입력하세요."
      }`;
    }
    // 상속은 피상속인 날짜가 선택 — 사업자등록일·신청일 중 하나만 넣으면 ④가 보내지 않아 조용히 상속인 날짜로 판정되므로 막는다.
    if (succession === "inheritance" && !!u.donorBusinessRegistrationDate !== !!u.donorRentalRegistrationDate) {
      return `${unitLabel}: 피상속인 세무서 사업자등록일과 지자체 임대사업자등록신청일을 함께 입력하거나 둘 다 비워 두세요.`;
    }
    if (rentalUnitUsesDonorRegistration(u)) {
      const who = succession === "inheritance" ? "피상속인" : "증여자";
      const heir = succession === "inheritance" ? "상속인" : "증여받은 사람";
      const donor = rentalUnitRegistrationBasis(u);
      if (!donor.businessRegistrationDate) return `${unitLabel}: ${who}의 세무서 사업자등록일을 입력하세요.`;
      if (!donor.rentalRegistrationDate) return `${unitLabel}: ${who}의 지자체 임대사업자등록신청일을 입력하세요.`;
      if (donor.rentalRegistrationDate.slice(0, 10) > u.rentalRegistrationDate.slice(0, 10)) {
        return `${unitLabel}: ${who}의 임대사업자등록신청일(${donor.rentalRegistrationDate.slice(0, 10)})은 ${heir}의 신청일(${u.rentalRegistrationDate.slice(0, 10)})보다 늦을 수 없습니다.`;
      }
      if (donor.rentalRegisteredDate && donor.rentalRegisteredDate.slice(0, 10) < donor.rentalRegistrationDate.slice(0, 10)) {
        return `${unitLabel}: ${who}의 임대사업자 등록일은 ${who} 등록신청일(${donor.rentalRegistrationDate.slice(0, 10)}) 이후여야 합니다.`;
      }
      // V-9 — 전 임대사업자 개월과 본인 기간이 겹치면 같은 기간을 두 번 센다(⑫ superRefine과 같은 술어).
      const months = parseFloat(u.decedentRentalMonths ?? "") || 0;
      const overlap = successionPeriodOverlap(u, donor, months);
      if (overlap) return `${unitLabel}: ${successionOverlapMessage(who, months, overlap)}`;
    }

    // 도출 목 재사용(deriveRentalArticle · 지자체 등록 신청일 기준 — D-1) — UI 조건부 노출·엔진 판정과 3중 동기화.
    // 증여 승계는 증여자 등록 기준(엔진 `registrationBasis`와 같은 술어 `rentalUnitRegApplicationDate`).
    const article = deriveRentalArticle(u.rentalCategory, u.rentalAcquisitionType, rentalUnitRegApplicationDate(u));

    if (article === "나") {
      // 나목(기존사업자 매입) — 취득당시 기준시가 3억·국민주택규모·2호 (임대개시일 기준시가 미사용)
      if (!u.acquisitionOfficialPrice || parseAmount(u.acquisitionOfficialPrice) <= 0) {
        return `${unitLabel}: 취득 당시 기준시가를 입력하세요 (나목 3억 이하 요건).`;
      }
      if (blocksUnitFactToggles && !u.isNationalSizeHousing) {
        return `${unitLabel}: 나목은 국민주택규모(전용 85㎡·수도권 도시지역 60㎡ 이하) 요건 충족 확인이 필요합니다.`;
      }
      if (blocksUnitFactToggles && !u.hasMinimum2Units) {
        return `${unitLabel}: 나목은 2호 이상 임대 요건 충족 확인이 필요합니다.`;
      }
    } else if (article === "라") {
      // 라목(미분양 매입) — 취득당시 기준시가 3억·최초분양계약일·5호·면적 (비수도권·임대개시일 기준시가 미사용)
      if (!u.acquisitionOfficialPrice || parseAmount(u.acquisitionOfficialPrice) <= 0) {
        return `${unitLabel}: 취득 당시 기준시가를 입력하세요 (라목 3억 이하 요건).`;
      }
      if (!u.firstSaleContractDate) {
        return `${unitLabel}: 라목은 최초 분양계약일(2008.6.11~2009.6.30)을 입력하세요.`;
      }
      if (blocksUnitFactToggles && !u.hasMinimum5UnitsInCity) {
        return `${unitLabel}: 라목은 같은 시·군 5호 이상 임대 요건 충족 확인이 필요합니다.`;
      }
      if (!u.rentalLandArea || parseDecimal(u.rentalLandArea) <= 0
          || !u.rentalTotalFloorArea || parseDecimal(u.rentalTotalFloorArea) <= 0) {
        return `${unitLabel}: 라목은 대지면적·연면적(㎡)을 입력하세요 (대지 298㎡·연면적 149㎡ 이하).`;
      }
    } else {
      // 그 외 목 — 임대개시일 기준시가 필수
      if (!u.standardPriceAtRentalStart || parseAmount(u.standardPriceAtRentalStart) <= 0) {
        return `${unitLabel}: 임대개시일 기준시가를 입력하세요.`;
      }
      // 건설임대 규모요건 — 도출 목이 건설(다/바/자)이면 면적 필수 (엔진 SIZE_REQUIRED와 동기화·침묵 통과 차단)
      if (article === "다" || article === "바" || article === "자") {
        if (!u.rentalLandArea || parseDecimal(u.rentalLandArea) <= 0
            || !u.rentalTotalFloorArea || parseDecimal(u.rentalTotalFloorArea) <= 0) {
          return `${unitLabel}: 건설임대는 대지면적·연면적(㎡)을 입력하세요 (규모요건 대지 298㎡·연면적 149㎡ 이하).`;
        }
      }
    }
    // §155⑳2호(양도일 현재 등록·임대 중·임대료 5% 이내)는 목을 가리지 않는다 — 나·라목 포함(OH-41).
    // 엔진 `checkEligibility`가 전 목에 요구하므로 ⑤도 전 목에 토글을 띄운다(3중 패턴).
    if (blocksUnitFactToggles && !u.requirementsConfirmed) {
      // U2 — 말소 호는 「말소 전까지」 충족을 묻는다(⑤ 문구와 같은 조건 · 기획재정부 재산세제과-151).
      const terminated =
        u.rentalAutoTermination && isTerminationEligibleArticle(article);
      return terminated
        ? `${unitLabel}: 기타 요건 자기확인이 필요합니다 (등록 말소 전까지 임대료 5% 상한·등록 유지 등 — 말소 후 임대 중단 등은 묻지 않습니다).`
        : `${unitLabel}: 기타 요건 자기확인이 필요합니다 (임대료 5% 상한 — 2019.2.12. 이후 체결·갱신 계약분, 등록 유지 등).`;
    }
    // §167의3⑪ 「연장 사유 있음」 입력 미완 — ⑤·④와 같은 범위(아파트 가·나·라·마목·구법 · ㉓ 말소 경로 제외).
    const extIssue = rentalUnitAptDeadlineInScope(u) ? aptDeadlineExtensionIncomplete(u.aptDeadlineExtension) : null;
    if (extIssue) return `${unitLabel}: 아파트 양도기한 연장 사유(소령 §167의3⑪) — ${extIssue}`;
    // ㉓1호 자진말소 1/2은 민특법 임대의무기간 기준이다 — 등록 유형 없이는 판정할 수 없다(OH-39).
    // ⑤는 말소 토글 ON + ㉓ 대상 목(가·다·라·마·구법)일 때 이 선택지를 띄운다(엔진 `terminationEligibleArticle`과 같은 목).
    if (
      u.rentalAutoTermination &&
      isTerminationEligibleArticle(article) &&
      !u.terminatedRegistrationType
    ) {
      return `${unitLabel}: 말소된 임대주택의 민간임대주택 등록 유형(단기 4년·장기일반 8년)을 선택하세요 (소령 §155㉓1호 임대의무기간 1/2 판정).`;
    }
    /**
     * I-4 — ㉓ 「말소 이후 5년 이내」는 말소일로 판정한다. 없으면 판정할 수 없으므로 두 모드 모두 막는다
     * (구 기록의 불리언만 있는 호 포함 — 엔진도 말소일이 없으면 ㉓을 주지 않는다). 순서가 뒤집힌 날짜도 막는다.
     */
    if (u.rentalAutoTermination && isTerminationEligibleArticle(article)) {
      const cd = (u.registrationCancellationDate ?? "").slice(0, 10);
      if (!cd) {
        return `${unitLabel}: 등록 말소일을 입력하세요 (소령 §155㉓ — 말소 이후 5년 이내 거주주택 양도 판정).`;
      }
      // 말소일의 하한은 실효 등록 기준(증여 승계는 증여자 신청일 — 말소는 증여자 때 등록의 말소다)
      const basisApplication = rentalUnitRegistrationBasis(u).rentalRegistrationDate.slice(0, 10);
      if (cd < basisApplication) {
        return `${unitLabel}: 등록 말소일(${cd})은 지자체 임대사업자등록신청일(${basisApplication}) 이후여야 합니다.`;
      }
      if (formTransferDate && cd > formTransferDate.slice(0, 10)) {
        return `${unitLabel}: 등록 말소일(${cd})이 양도일(${formTransferDate.slice(0, 10)}) 뒤입니다 — 양도일 현재 등록 중인 주택이면 말소 표시를 끄세요.`;
      }
      // V-10 — 2020.8.18. 전 멸실 여부(⑤·④와 같은 술어 · 미답 = 차단 — 엔진은 모름이면 ㉓을 적용하지 않는다)
      if (rentalUnitPreAddendaDemolitionInScope(u) && u.preAddendaDemolished !== "yes" && u.preAddendaDemolished !== "no") {
        return `${unitLabel}: 2020.8.18. 전에 재건축·재개발 등으로 멸실된 주택인지 선택하세요 (멸실됐으면 법률 제17482호 부칙 제7조 간주 자동말소가 아니라 소령 §155㉓을 적용하지 않습니다 — 기획재정부 조세정책과-2231).`;
      }
    }
  }

  /**
   * OH-40 — 2019.2.12 이후 취득 · 2025.2.27 이전 양도(부칙 경과조치 제외) 거주주택 양도(A)는 「생애 한 차례만
   * 거주주택을 최초로 양도하는 경우」로 한정된다. 판정 메뉴(`facts`)에서만 묻는다 — 계산기(`calc`)는 판정 사실
   * 칸이 없으므로(P6-c-2) 막지 않고, 엔진이 「판정 보류」 고지를 낸다(침묵 적용 아님).
   */
  /**
   * D11 — 경과조치를 켰으면 사유를 묻는다(⑤가 체크 아래에 띄운다 · 구간 안에서만). 2호 계약금 경로는 2019.2.12. 전
   * 등록 임대주택 소유 여부까지가 사유다 — 엔진 `isAddendumTransitionEffective`와 같은 leaf.
   */
  // 거주주택 취득일 — 이월과세는 증여 등기접수일(④ 와이어 · ⑤ 카드 · `rentalResidenceRequirementStatus`와 같은 leaf · L23). 칸 없는 `acquisitionDate` 잔재를 읽지 않는다.
  const acquisitionDate = primaryAcquisitionDateOf(asset);
  // 오류가 지목할 칸·문구 — 이월과세(일반건물 제외)는 증여 등기접수일 칸이다. 취득일 칸이 없는 카드에서 막다른 길을 만들지 않는다.
  const readsGiftRegistry = asset.acquisitionCause === "carryover_gift" && asset.assetKind !== "general_building";
  const acquisitionDateField = readsGiftRegistry ? "carryover.giftRegistryDate" : "acquisitionDate";
  const acquisitionDateLabel = readsGiftRegistry ? "증여 등기접수일" : "취득일";
  const inLifetimeEraBase =
    !!acquisitionDate &&
    !!formTransferDate &&
    isLifetimeLimitEra155_20(new Date(acquisitionDate), new Date(formTransferDate), false);
  /**
   * 경과조치 사유 필수 범위 — 사유 칸(⑤ `RentalLifetimeLimitBlock`)이 화면에 있는 경로와 같다(3중 패턴).
   *  · §155⑳(A·임대 1호 이상 B): 양도일 구간(2019.2.12. 이후 취득 · 2025.2.27. 이전 양도) 안.
   *  · §154⑩ 표준 경로(B · 임대 0호): **양도일과 무관**하게 2019.2.12. 이후 취득이면 — 소비 술어(`isPreLifetimeLimitRegime`)가
   *    양도일을 보지 않으므로 사유가 거주요건을 가른다(결정 #21 S16-5·S16-4).
   * 묻는 화면: 판정 메뉴(`facts`)와 부담부증여(`full` + `requirePriorHistory`). 계산기 카드(`calc`)는 사유 칸이 없다.
   */
  const asksTransitionBasis = mode === "facts" || requirePriorHistory;
  const isStandalone154_10Path = rh.scenario === "B" && rh.rentalUnits.length === 0;
  const transitionDeclarable = isStandalone154_10Path
    ? !!acquisitionDate && !isPreLifetimeLimitRegime(rentalEraAcquisitionDateOf(asset) ?? new Date(acquisitionDate), false, "")
    : inLifetimeEraBase;
  if (asksTransitionBasis && transitionDeclarable && rh.residenceTransitionUnderAddendum === true && !rh.residenceTransitionBasis) {
    return `${label}: 2019.2.12 부칙 경과조치의 사유(당시 거주 · 그 전 계약금 지급과 임대주택 등록 여부)를 선택하세요 (대통령령 제29523호 부칙 제7조②).`;
  }
  if (
    requirePriorHistory &&
    rh.scenario === "A" &&
    !rh.priorRentalExemptionHistory &&
    inLifetimeEraBase &&
    !isAddendumTransitionEffective(rh.residenceTransitionUnderAddendum === true, rh.residenceTransitionBasis)
  ) {
    return `${label}: 2019.2.12 이후 취득한 거주주택을 2025.2.27 이전에 양도하는 경우 — 장기임대주택을 보유한 채 거주주택을 이 특례의 요건을 갖춘 상태로 양도한 이력(과세로 신고했어도 포함 — 사전-2023-법규재산-0393)이 있는지 선택하세요 (소령 §155⑳ 괄호, 대통령령 제29523호 부칙 제7조①).`;
  }

  /**
   * B 시나리오 추가 검증 — §161① 안분 입력은 판정에 쓰이지 않으므로 facts 모드에서는 묻지 않는다.
   *
   * 🔴 **단 하나의 예외 — 직전거주주택 양도일은 §154⑩ 표준 경로(0호)에서 facts도 요구한다.**
   *    그 경로의 2호(「직전거주주택보유주택일 것」)는 이 날짜로 확인하며, 엔진이 미입력을 불충족으로 보아
   *    비과세를 회수한다(`checkPhrp154_10Eligibility`). ⑤가 그 칸을 「필수」로 띄우는데(`RentalHousing154_10Block`)
   *    ⑧이 비워 두면 「화면은 필수 · 검증은 통과 · 결론은 비과세 회수」가 된다(S06-10).
   *    임대주택이 1호 이상인 B는 판정에 이 날짜를 쓰지 않으므로 facts에서 묻지 않는다.
   */
  if (rh.scenario === 'B' && (mode === "full" || rh.rentalUnits.length === 0)) {
    if (!rh.priorResidenceTransferDate) {
      return fieldError("rentalHousingException.priorResidenceTransferDate", `${label}: PHRP 시나리오 — 직전거주주택 양도일을 입력하세요.`);
    }
  }
  // D-61 · Q-25 — 직전거주주택 양도일 범위(엔진과 같은 술어).
  const priorRangeError = priorResidenceDateFieldIssue(rh, asset, label, formTransferDate);
  if (priorRangeError) return priorRangeError;
  if (rh.scenario === 'B' && mode === "full") {
    // 환산취득가 모드 연동 시 자산-수준 기준시가가 단일 소스 — API 변환(④)·UI(⑤)와 동일 ternary (3중 패턴)
    const linked = isPhrpStdPriceLinked(asset);
    const pAcq = linked
      ? parseAmount(asset.standardPriceAtAcq)
      : parseAmount(rh.standardPriceAtAcquisitionForPhrp ?? "");
    const pPrior = parseAmount(rh.standardPriceAtPriorTransfer ?? "");
    const pTransfer = linked
      ? parseAmount(asset.standardPriceAtTransfer)
      : parseAmount(rh.standardPriceAtTransferForPhrp ?? "");

    if (pAcq <= 0) {
      return fieldError(linked ? "standardPriceAtAcq" : "rentalHousingException.standardPriceAtAcquisitionForPhrp", linked
        ? `${label}: 임대→거주 전환 주택 시나리오 — 취득 정보의 환산 취득시 기준시가를 입력하세요 (§161① 안분에 연동됩니다).`
        : `${label}: 임대→거주 전환 주택 시나리오 — 취득 당시 기준시가를 입력하세요.`);
    }
    if (pPrior <= 0) return fieldError("rentalHousingException.standardPriceAtPriorTransfer", `${label}: 임대→거주 전환 주택 시나리오 — 직전거주주택 양도 당시 기준시가를 입력하세요.`);
    if (pTransfer <= 0) {
      return fieldError(linked ? "standardPriceAtTransfer" : "rentalHousingException.standardPriceAtTransferForPhrp", linked
        ? `${label}: 임대→거주 전환 주택 시나리오 — 취득 정보의 환산 양도시 기준시가를 입력하세요 (§161① 안분에 연동됩니다).`
        : `${label}: 임대→거주 전환 주택 시나리오 — 현 양도 당시 기준시가를 입력하세요.`);
    }

    /**
     * 시점 일관성 — §161③이 예정한 정상 입력은 막지 않는다(결정 #22 S06-4).
     *
     *  · 분모 음수(현 양도 당시 < 취득 당시): 해석례 미확보 → 계산기 미지원. 분자 음수를 0으로 보는 근거(사전-2021-법규재산-0585)는
     *    분모가 양수인 사안이다.
     *  · 직전 양도 뒤 하락(현 양도 당시 < 직전 양도 당시, 직전 양도 당시 ≥ 취득 당시): 엔진이 §161②2호 분자 음수를 0으로 본다(0585 유추) → 통과.
     *  · 취득 뒤 하락했다가 회복(직전 양도 당시 < 취득 당시): 12억 이하는 과세분 0(0585)이라 통과, 12억 초과는 2호 비율이 1을 넘어
     *    계산 방식을 정할 해석례가 없어 계산기 미지원(하위 결정 다). 12억 판정가를 모르면 12억 초과로 보아 막는다.
     */
    if (pTransfer < pAcq) {
      return fieldError(linked ? "standardPriceAtTransfer" : "rentalHousingException.standardPriceAtTransferForPhrp", `${label}: PHRP 시나리오 — 현 양도 당시 기준시가(${pTransfer.toLocaleString("ko-KR")})가 취득 당시(${pAcq.toLocaleString("ko-KR")})보다 작아 §161 안분 분모가 음수입니다 — 계산기 미지원(해석례 미확보)입니다.`);
    }
    if (pPrior < pAcq) {
      const withinHighValue =
        !!highValuePrice &&
        !!formTransferDate &&
        resolveHighValuePriceCheck(highValuePrice) <= resolveHighValueHouseThreshold(new Date(formTransferDate));
      if (!withinHighValue) {
        return fieldError("rentalHousingException.standardPriceAtPriorTransfer", `${label}: PHRP 시나리오 — 직전 양도 당시 기준시가(${pPrior.toLocaleString("ko-KR")})가 취득 당시(${pAcq.toLocaleString("ko-KR")})보다 작습니다 — 양도가액이 고가주택 기준을 넘거나 알 수 없는 경우 계산기 미지원(해석례 미확보)입니다.`);
      }
    }

    // 분모 0 방지
    if (pTransfer === pAcq) {
      return fieldError(linked ? "standardPriceAtTransfer" : "rentalHousingException.standardPriceAtTransferForPhrp", `${label}: PHRP 시나리오 — 취득 당시와 현 양도 당시 기준시가가 동일하여 §161① 비율을 계산할 수 없습니다.`);
    }
  }

  /**
   * 거주주택 자신의 거주·보유 상태 — ⑤ 카드와 같은 leaf(`rentalResidenceRequirementStatus` — 계획서
   * `rhe-e1-notice-and-card-verdict-mismatch.plan.md` B). §154⑩ 종전규정 분기·완공APT 분리 거주·동일세대 통산·면제 사유가 여기 있다.
   */
  const isStandalone154_10 = isStandalone154_10Path;
  const st = rentalResidenceRequirementStatus(rh, asset, assetIndex, formTransferDate, {
    winWinResidenceExempt,
    wasRegulatedAtAcquisition,
    provisoReason,
    mergeRental,
  });
  const preRegime154_10 = st.preRegime154_10;

  /**
   * OH-15 — B의 §155⑳1호 거주요건은 「사업자등록·임대사업자 등록 또는 어린이집 인가일 이후
   * 거주기간」이다. ⑤가 ③ 거주 블록에 **모든 모드에서** 띄우므로 두 모드 모두 막는다(화면에 있는
   * 칸). 미입력이면 엔진이 요건 불충족으로 본다. §154⑩ 표준 경로(rentalUnits 0호)이면서
   * 2019.2.12 전 취득(「종전규정」)이면 이 칸이 아니라 §154① 원칙(아래)을 쓰므로 요구하지 않는다.
   */
  const needsPostReg = rh.scenario === "B" && (rh.rentalUnits.length > 0 || !preRegime154_10);
  if (needsPostReg && (rh.postRegistrationResidenceMonths ?? "") === "") {
    return fieldError("rentalHousingException.postRegistrationResidenceMonths", `${label}: 임대→거주 전환 주택 시나리오 — 사업자등록·임대사업자 등록 이후 거주기간(개월)을 입력하세요 (소령 §155⑳1호${isStandalone154_10 ? " 괄호 준용" : ""}).`);
  }

  // 거주주택 취득일 검증 (자산-수준)
  /**
   * ── 여기부터는 **거주주택 자신의 보유·거주 요건**이다 ────────────────────────────
   *
   * 🔴 **판정 메뉴(`facts`)에서는 막지 않는다.**
   *
   *   1. 이 요건들은 `checkEligibility`가 판정하는 바로 그 축이고, 판정 메뉴는 「요건 미달」을
   *      **답으로 보여주는** 화면이다. 차단하면 사용자는 왜 비과세가 아닌지 끝내 알 수 없다
   *      (`one-house-exemption-validate.ts` 헤더: 「막는 것은 판정이 **불가능한** 입력뿐」).
   *   2. 🔴 취득일은 판정 메뉴에서 **③ 단계 필드**다. ② 단계에서 요구하면 그 화면에 **없는 칸**
   *      때문에 「다음」이 영구 차단된다 — 이 파일이 `:26`에서 이미 한 번 겪은 dead-end다
   *      (E2E OHR-4가 실제로 그 상태를 잡아냈다).
   *
   * 계산기(`full`)는 종전대로 전부 차단한다 — 세액을 내려면 특례 적용 여부가 확정돼야 한다.
   */
  if (mode === "facts") return null;

  if (!acquisitionDate) {
    return fieldError(acquisitionDateField, `${label}: 장기임대주택 특례 — 거주주택 ${acquisitionDateLabel}을 입력하세요.`);
  }

  const included = [
    ...(st.priorMonths > 0 ? [`같은 세대 거주 통산 ${st.priorMonths}개월`] : []),
    ...(st.rebuildMonths > 0 ? [`헐린 주택 거주 ${st.rebuildMonths}개월`] : []),
  ].join(" · ");
  const requirementText = included ? `${st.residenceMonths}개월 — ${included} 포함` : `${st.residenceMonths}개월`;

  if (preRegime154_10) {
    // 「종전규정」 — §154① 원칙: 취득 당시 조정대상지역인 경우에만 거주 2년(일반 거주기간)
    if (blockRequirementShortfall && !st.residenceMet) {
      return fieldError("residencePeriods", `${label}: 장기임대주택 특례(§154⑩) — 2019.2.12 전 취득으로 소령 §154① 원칙이 적용됩니다. 조정대상지역 취득 주택은 거주기간 2년(24개월) 이상이 필요합니다. (현재: ${requirementText})`);
    }
  } else if (st.residenceAxis === "post_registration") {
    // OH-15 — 등록 이후 거주기간은 전체 거주기간의 일부다. 더 길면 두 입력 중 하나가 틀렸다.
    if (st.residenceMonths > st.ownMonths) {
      return fieldError("rentalHousingException.postRegistrationResidenceMonths", `${label}: 임대→거주 전환 주택 시나리오 — 등록 이후 거주기간(${st.residenceMonths}개월)이 전체 거주기간(${st.ownMonths}개월)보다 깁니다. 확인 후 재입력하세요.`);
    }
    if (blockRequirementShortfall && !st.residenceMet) {
      return fieldError("rentalHousingException.postRegistrationResidenceMonths", `${label}: 장기임대주택 특례 — 임대→거주 전환 주택은 사업자등록·임대사업자 등록 이후 거주기간이 2년(24개월) 이상이어야 합니다 (현재: ${st.residenceMonths}개월, 소령 §155⑳1호${isStandalone154_10 ? " 괄호 준용" : ""}).`);
    }
  } else if (mergeRental === "unanswered" && !st.residenceMet) {
    return fieldError(
      "rentalHousingException.counterpartHouseResidedTwoYears",
      `${label}: 합가 상대 쪽 주택에 2년 이상 거주했는지 답하세요 — 「예」면 양도 주택에는 거주주택 2년을 적용하지 않습니다(기준-2024-법규재산-0061).`,
    );
  } else if (blockRequirementShortfall && !st.residenceMet) {
    return fieldError("residencePeriods", `${label}: 장기임대주택 특례 — 거주주택 거주기간 2년(24개월) 이상이 필요합니다. "거주주택 거주기간"(개월 직접 또는 입주·퇴거 구간)을 24개월 이상으로 입력하세요. 증여·상속 전 같은 세대로 거주한 기간은 그 칸에 입력하면 통산합니다. (현재: ${requirementText})`);
  }

  // 보유기간 2년 검증 (취득일 ~ 양도일) — §154⑩ 표준 경로도 포함(재기산하지 않는다,
  // `eligibility.ts` 상단 주석 · 서면법규재산-2020-1309 질의5 · 기준-2020-법령해석재산-0143).
  // 엔진(`judgeRentalHousingEligibility`)과 **같은 함수**(`calculateHoldingPeriod` — 소령 §154⑤ → 법 §95④
  // 초일 산입)다. 일수(730일)로 세면 응당일 전날 양도에서 엔진은 충족인데 여기서만 차단됐다.
  if (blockRequirementShortfall && formTransferDate && st.holding && !st.holdingMet) {
    const hp = st.holding;
    return fieldError(acquisitionDateField, `${label}: 장기임대주택 특례 — 거주주택 보유기간 2년 이상이 필요합니다. (${acquisitionDateLabel}~양도일: ${hp.years}년 ${hp.months}개월 ${hp.days}일)`);
  }

  return null;
}

/**
 * ⑧ D-61 · Q-25 — B 직전거주주택 양도일은 이 주택의 보유기간 안(본인 취득일 ~ 양도일 · 엔진 `priorResidenceTransferDateRange`와 같은 술어).
 * ④가 B에서만 보내는 값이라 B에서만 본다. 본인 취득일 전은 동일세대 상속·증여·이월과세처럼 보유기간을 통산할 수 있는 취득이면 막지 않는다 —
 * 엔진이 통산 범위를 보고 확인 필요로 둔다(⑧이 엔진보다 넓게 막지 않는다).
 */
export function priorResidenceDateFieldIssue(
  rh: NonNullable<AssetForm["rentalHousingException"]>,
  asset: Pick<AssetForm, "acquisitionDate" | "acquisitionCause">,
  label: string,
  formTransferDate?: string,
): ReturnType<typeof fieldError> | null {
  if (rh.scenario !== "B" || !rh.priorResidenceTransferDate) return null;
  const prior = toOptionalDate(rh.priorResidenceTransferDate.slice(0, 10));
  const acq = toOptionalDate(asset.acquisitionDate);
  const transfer = toOptionalDate(formTransferDate);
  if (!prior || !acq || !transfer) return null;
  const range = priorResidenceTransferDateRange(prior, acq, transfer);
  const mayConsolidate = asset.acquisitionCause === "inheritance" || asset.acquisitionCause === "gift" || asset.acquisitionCause === "carryover_gift";
  if (range === "after_transfer") {
    return fieldError("rentalHousingException.priorResidenceTransferDate", `${label}: 직전거주주택 양도일이 이 주택의 양도일 뒤입니다 — 이 주택을 보유하는 동안 양도한 날이어야 합니다(${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20} 후단).`);
  }
  if (range === "before_acquisition" && !mayConsolidate) {
    return fieldError("rentalHousingException.priorResidenceTransferDate", `${label}: 직전거주주택 양도일이 이 주택의 취득일 전입니다 — 이 주택을 보유하는 동안 양도한 날이어야 합니다(${TRANSFER_RENTAL_HOUSING.PIT_RD_155_20} 후단).`);
  }
  return null;
}
