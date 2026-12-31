"use client";

/**
 * 장기임대주택 보유자 거주주택 비과세 특례 입력 섹션 (소령 §155⑳)
 *
 * 마법사 Step1 자산 카드 내부에 배치 (주택 자산에만 표시).
 * 시나리오 A: 거주주택 양도 (요건 충족 시 1개의 주택을 소유한 것으로 봄)
 * 시나리오 B: 임대주택→거주주택 전환 후 양도 (PHRP, §161① 안분)
 */

import { useMemo } from "react";
import type { MergeRentalState } from "@/lib/calc/merge-rental-carveout-form";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { RentalCounterpartResidedQuestion } from "./RentalCounterpartResidedQuestion";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { DateInput } from "@/components/ui/date-input";
import { PeriodRangeEditor } from "./PeriodRangeEditor";
import { residenceIntervalMonths } from "@/lib/stores/calc-wizard-asset-residence";
import { HousingStdPriceLookupField } from "@/components/calc/inputs/HousingStdPriceLookupField";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import type { AssetForm } from "@/lib/stores/calc-wizard-asset";
import { makeDefaultRentalUnit } from "@/lib/stores/calc-wizard-asset-factory";
import { isPhrpStdPriceLinked } from "@/lib/calc/transfer-phrp-stdprice-link";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { RentalUnitCard } from "./RentalUnitCard";
import { RentalHousing154_10Block } from "./RentalHousing154_10Block";
import { RentalLifetimeLimitBlock } from "./RentalLifetimeLimitBlock";
import { RentalHousingCalcSummary } from "./RentalHousingCalcSummary";
import { Phrp154_10FactQuestion } from "./Phrp154_10FactQuestion";
import { phrp154_10QuestionInScope, PRIOR_RESIDENCE_155_20_ONLY_NOTE } from "@/lib/calc/phrp-154-10-fact-question";
import { RENTAL_155_22_EXCEPTIONS_SHORT } from "@/lib/calc/rental-155-22-exceptions";
import { Frac } from "@/components/calc/results/shared/FormulaParts";
import { TONE } from "@/components/calc/shared/tones";
import { cn } from "@/lib/utils";
import { IntegerInput } from "@/components/calc/inputs/IntegerInput";
import { isLifetimeLimitEra155_20, isPreLifetimeLimitRegime } from "@/lib/tax-engine/data/rental-155-20-era";
import { rentalResidenceRequirementStatus } from "@/lib/calc/rental-residence-requirement-status";
import { rentalEraAcquisitionDateOf } from "@/lib/calc/rental-residence-requirement-status";
import type { RentalResidenceRequirementFacts } from "@/lib/calc/rental-residence-requirement-status";

// ── 메인 섹션 ─────────────────────────────────────────────────────

/**
 * 표시 모드 (P4-3a 계획서 Q-7 · P6-c-2에서 `"calc"` 추가).
 *
 * - `"full"` — 판정 사실 + §161 안분 산식 입력을 **모두**. 부담부증여 카드가 쓴다
 *   (`BurdenedGiftHousingFieldSet` — 기본값이기도 하다).
 * - `"facts"` — 판정 메뉴. 판정 사실만.
 * - `"calc"` — 계산기. **세액 축만**. 아래 분할선 표를 보라.
 *
 * ## 🔴 분할선 — 계획서(§5.0)와 달랐다. 세 번째다 (P6-c-2 실측)
 *
 * 계획서는 「§161① 안분 입력만 계산기에 남기고 판정 사실은 전부 감춘다」였다. ③ 거주기간을
 * 감출 수 없어 **틀렸다**.
 *
 * | 블록 | 축 | 행선지 | 근거 |
 * |---|---|---|---|
 * | 토글 `applyException` | 판정 | 판정 메뉴 | 특례 적용 선언 그 자체 |
 * | 시나리오 A/B | 판정 | 판정 메뉴 | `checkEligibility` 입력 |
 * | ① 임대주택 정보(9유형 18필드) | 판정 | 판정 메뉴 | 〃 — 이관의 **본체** |
 * | ② §161① 안분 4필드 | **세액** | **계산기** | 실측: 직전양도 기준시가 4.5억→4억 하나로 과세분 **172,605,000 → 115,070,000**(−57,535,000) |
 * | ③ 거주기간 편집기 | 판정 **∩ 세액** | **계산기** | 🔴 아래 |
 * | ③ 실시간 충족 표시 | 판정 표시 | **계산기** | ③ 입력 바로 아래 피드백 — 떼면 왜 채우는지 맥락이 사라진다 |
 *
 * ## 🔴 ③ 거주기간을 감출 수 없는 이유 — 유일 입력 경로
 *
 * ⑧(`transfer-tax-validate-rental-exception.ts:190`)은 `deriveResidencePeriodMonths(asset, …)`
 * 을 **자산별로** 불러 24개월 미만이면 계산을 **차단**한다. 그런데 대체 입력 경로인 Step4
 * `ResidencePeriodSection`은 게이트가 `form.isOneHousehold && isOneHouseExemptionAsset(…)`이고
 * 패치도 `i === 0`만 한다(`Step4.tsx:498`). 반면 이 카드의 게이트는 자산종류뿐이다
 * (`AssetSectionExtras.tsx:42`).
 *
 * ⇒ **컴패니언 주택 자산**(i>0)이나 **`isOneHousehold` OFF**에서는 이 ③이 거주기간의 유일한
 *   입력 경로다. 감추면 「24개월 이상 입력하세요」라 막으면서 채울 칸이 없다 — 이 파일 ⑧의
 *   `:26` 주석이 이미 한 번 겪었다고 기록한 dead-end와 **같은 종류**다.
 *
 * 거주기간이 세액 축이기도 하다는 점이 이 배치를 뒷받침한다 — §95② 표2는 거주 2년 이상일 때
 * 거주분 4%/년을 얹는다(Step4가 계산기에서 그것을 안내하는 이유).
 *
 * ## 🔑 중과 축 없음 — 단, 헷갈리는 이웃이 있다
 *
 * MHS2612-MS-45 — 중과 쪽 도달: STEP 0.5가 카드 임대 호를 중과 주택 집합에 행으로 더한다(`rentalCardSurchargeRows` ·
 * `cardRentalSurchargeHouses`). 판정 메뉴 중과 payload도 같은 엔진 입력을 만든다. 소비처는 ④ 변환 2곳·⑧ 1곳·엔진 §155⑳ 스텝·
 * 중과 주택 집합 조립이다.
 *
 * 🔴 **`houses[].isLongTermRental`은 완전히 다른 필드다.** 그쪽은 명부(`HouseEntryEditor.tsx:361`,
 *    계산기 Step4 `HousesListSection.tsx:36`)에 있고 `multi-house-surcharge-count.ts:214`가
 *    소비하는 **중과 축**이다. 이름이 비슷하다고 같이 옮기지 말 것 — 계산기에 남는다.
 */
export type RentalHousingSectionMode = "full" | "facts" | "calc";

interface RentalHousingExceptionSectionProps {
  rh: AssetForm["rentalHousingException"];
  /** 자산 전체 — B 시나리오 환산 기준시가 연동 판정(isPhrpStdPriceLinked) + 값 echo용 */
  asset: AssetForm;
  /** 자산 취득일 (B 시나리오 lookupYear 계산용 + 보유기간 검증) */
  acquisitionDate: string;
  /** 양도일 (B 시나리오 lookupYear 계산용 + 보유기간 검증) */
  transferDate: string;
  /** 거주 정보(입력모드·구간·개월) patch 콜백 — 자산-수준 residence 필드 갱신(보유 상황과 자동 동기화) */
  onChangeResidence?: (patch: Partial<AssetForm>) => void;
  onChange: (rh: AssetForm["rentalHousingException"]) => void;
  /** 기본값 `"full"` — 넘기지 않으면 현행(계산기) 동작 그대로다. */
  mode?: RentalHousingSectionMode;
  /**
   * 판정 메뉴에서 사실을 **넘겨받은 적이 있는가**(`hasJudgmentProvenance`) — P6-c-5.
   * `calc` 모드 안내 문구만 가른다. 자세한 것은 안내 블록 주석.
   */
  judgmentLoaded?: boolean;
  /**
   * §154⑩(I-5) — 거주주택 **취득 당시** 조정대상지역 여부. `rentalUnits` 0호(§154⑩ 표준 경로) +
   * 2019.2.12 전 취득(「종전규정」)일 때만 거주요건 실시간 표시를 가른다(§154① 원칙 — 조정대상지역
   * 취득 시에만 거주 2년). 미전달(기본 false)이면 이 표시만 「불필요」쪽으로 보인다 — 엔진
   * (`checkPhrp154_10Eligibility`)이 최종 판정하므로 세액은 침묵으로 틀려지지 않는다.
   */
  wasRegulatedAtAcquisition?: boolean;
  /** §155④⑤ × ⑳ 상대 쪽 임대(`lib/calc/merge-rental-carveout-form.ts`) — 이 경로면 상대 쪽 거주를 묻고, 「예」면 거주 2년을 요건으로 표시하지 않는다. */
  mergeRental?: MergeRentalState;
  /**
   * 계산기만 — 폼 수준 사실(상생임대 · §154① 단서 사유)을 ⑧과 같은 값(`calcRentalResidenceFacts`)으로 받는다.
   * 넘기지 않으면(판정 메뉴·부담부증여) 그 면제는 표시하지 않는다 — 자산에서 나오는 통산·분리 거주는 화면과 무관하게 반영한다.
   */
  residenceFacts?: Pick<RentalResidenceRequirementFacts, "winWinResidenceExempt" | "provisoReason" | "provisoScope">;
}

export function RentalHousingExceptionSection({
  rh,
  asset,
  acquisitionDate,
  transferDate,
  onChangeResidence,
  onChange,
  mode = "full",
  judgmentLoaded = false,
  wasRegulatedAtAcquisition = false,
  mergeRental,
  residenceFacts,
}: RentalHousingExceptionSectionProps) {
  /** §161 안분은 **세액 산식**이다 — 판정 메뉴는 그 입력을 받지 않는다(Q-7). */
  const showAllocationInputs = mode !== "facts";
  /** 판정 사실(토글·시나리오·① 임대주택 정보) — 계산기는 받지 않는다(P6-c-2). */
  const showJudgmentFacts = mode !== "calc";
  /** 부칙 제7조①을 가르는 취득일 — 같은 세대 증여는 세대 보유 시작일(엔진·⑧과 같은 leaf). 이력 칸은 증여일 기준으로 계속 연다(확인 필요 고지가 그 답을 읽는다). */
  const eraAcquisitionDate = useMemo(() => rentalEraAcquisitionDateOf({ ...asset, acquisitionDate }), [asset, acquisitionDate]);
  /** OH-40 구간(경과조치 선언 전 기준) — 양도일·취득일이 모두 있어야 판정한다(표시 전용 파생). */
  const lifetimeEraBase =
    !!acquisitionDate &&
    !!transferDate &&
    !Number.isNaN(new Date(acquisitionDate).getTime()) &&
    !Number.isNaN(new Date(transferDate).getTime()) &&
    isLifetimeLimitEra155_20(new Date(acquisitionDate), new Date(transferDate), false);
  /**
   * S16-4 — §154⑩ 표준 경로(B · 임대 0호)에서 부칙 제7조② 경과조치 선언 칸이 필요한가. 소비 술어(`isPreLifetimeLimitRegime`)와 같은
   * 축이다: 2019.2.12. 이후 취득이어야 경과조치가 거주요건 분기를 가른다(그 전 취득은 이미 종전규정). 표시 전용 파생.
   */
  const transitionDeclarationFor154_10 =
    rh.scenario === "B" &&
    rh.rentalUnits.length === 0 &&
    !!acquisitionDate &&
    !Number.isNaN(new Date(acquisitionDate).getTime()) &&
    !isPreLifetimeLimitRegime(eraAcquisitionDate ?? new Date(acquisitionDate), false, "");
  function set<K extends keyof AssetForm["rentalHousingException"]>(
    key: K,
    val: AssetForm["rentalHousingException"][K],
  ) {
    onChange({ ...rh, [key]: val });
  }

  /**
   * 섹션 번호는 **렌더된 블록만** 센다 — 감춘 블록을 세면 화면이 「1 · 3」이 된다.
   * 모드가 3종이 되면서 ①②가 각각 빠질 수 있어 하드코딩을 걷어냈다(P6-c-2).
   */
  const allocationVisible = rh.scenario === "B" && showAllocationInputs;
  /** §154⑩ 표준 경로(I-5) — 공동보유 장기임대주택이 0호인 시나리오 B(§155⑳ 본문 미성립). */
  const isStandalone154_10Path = rh.scenario === "B" && rh.rentalUnits.length === 0;
  // ③ 거주·보유 상태 — ⑧과 같은 leaf(`rentalResidenceRequirementStatus`). 완공APT 분리 거주 · 증여·상속 전 동일세대 통산 ·
  // 상생임대 · §154① 단서 면제를 ⑧·엔진처럼 반영한다(종전에는 빠져 엔진 비과세인데 「✗ 미충족」 — 계획서
  // `rhe-e1-notice-and-card-verdict-mismatch.plan.md` B). 같은 입력이면 다시 만들지 않는다(판정 메뉴 basis 메모 D-7).
  const st = useMemo(
    () =>
      rentalResidenceRequirementStatus(rh, { ...asset, acquisitionDate }, 0, transferDate, {
        ...residenceFacts,
        wasRegulatedAtAcquisition,
        mergeRental,
      }),
    [rh, asset, acquisitionDate, transferDate, residenceFacts, wasRegulatedAtAcquisition, mergeRental],
  );
  const allocationNum = showJudgmentFacts ? 2 : 1;
  const residenceNum = (showJudgmentFacts ? 1 : 0) + (allocationVisible ? 1 : 0) + 1;

  function handleToggle(active: boolean) {
    if (active && rh.rentalUnits.length === 0) {
      // 토글 ON 시 빈 1호 자동 추가 (② 정책)
      onChange({ ...rh, applyException: true, rentalUnits: [makeDefaultRentalUnit()] });
    } else {
      onChange({ ...rh, applyException: active });
    }
  }

  function updateUnit(
    index: number,
    u: AssetForm["rentalHousingException"]["rentalUnits"][number],
  ) {
    const units = [...rh.rentalUnits];
    units[index] = u;
    set("rentalUnits", units);
  }

  function addUnit() {
    set("rentalUnits", [...rh.rentalUnits, makeDefaultRentalUnit()]);
  }

  function removeUnit(index: number) {
    const units = rh.rentalUnits.filter((_, i) => i !== index);
    set("rentalUnits", units);
  }

  const body = (
    <>
      {showJudgmentFacts && (
        <>
          {/* 시나리오 선택 */}
          <RadioCardGroup
            name={`rental-scenario-${asset.assetId ?? "primary"}`}
            data-field="rentalHousingException.scenario"
            tone="violet"
            layout="stack"
            options={[
              {
                value: "A",
                label: "거주주택 양도 (장기임대주택 보유 중)",
                description:
                  "요건을 충족하면 1개의 주택을 소유한 것으로 보아 1세대1주택 비과세 적용 — 요건을 충족하지 못하면 임대주택도 주택 수에 들어갑니다. " +
                  "세대 주택 수에 임대주택을 포함해 입력하세요(주택 수 1이면 거주주택만 센 값으로 보며, 요건 불성립 시 임대주택을 더해 판정합니다). " +
                  // MHS2612-MS-45 · MHS2612-MS-12(표시) — P-05-b 뒤 중과 판정은 성립해도 카드 호를 주택 수 판정 집합에 넣는다(R2·R4·R5). 판정 메뉴 Step3와 계산기가 이 카드를 함께 쓴다.
                  "다주택 중과 판정에는 요건 충족 여부와 관계없이 임대주택을 판정 대상 주택에 넣습니다",
              },
              {
                value: "B",
                label: "임대주택을 거주주택으로 전환 후 양도 (시행령 제161조 제1항 안분 적용)",
                description: `직전거주주택 양도일 이후 양도소득금액만 비과세 — §161① 기준시가 안분 적용. ${PRIOR_RESIDENCE_155_20_ONLY_NOTE}`,
              },
            ]}
            value={rh.scenario}
            onChange={(v) => set("scenario", v as "A" | "B")}
          />

          {/* ① 임대주택 정보 */}
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-200 text-micro font-bold text-emerald-800 select-none">
                1
              </span>
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">임대주택 정보</p>
              <LawArticleModal
                legalBasis="소득세법 시행령 §167조의3"
                label="§167조의3"
              />
            </div>
            {/*
              서면-2023-부동산-0964 — 다가구 8호 중 7호만 등록·1호 거주 + B 양도 → ⑳ 불가. 엔진은 미등록 호실을 일반 주택으로 넣으면
              세대 구성 `exceeded`로 같은 결론을 내지만, 빠뜨리면 `met`(probe 2026-11-12) — 입력 방법을 여기서 알린다(세액 산식 무변경).
            */}
            <p className="text-caption text-muted-foreground px-1" data-testid="rental-multifamily-partial-0964">
              다가구주택의 일부 호실만 임대등록했다면, 등록하지 않은 호실(본인 거주 포함)은 임대주택이 아니라 별도 주택으로 세대 주택
              수·보유 주택 목록에 넣으세요 — 이 경우 거주주택 특례가 적용되지 않습니다(서면-2023-부동산-0964, 2023.11.14.).
            </p>

            <div className="space-y-3">
              {rh.rentalUnits.map((unit, i) => (
                <RentalUnitCard
                  /**
                   * 🔴 **인덱스 key 금지** (2026-09-07 UI 리뷰). 중간 호를 삭제하면 뒤 카드가 삭제된
                   *    호의 인덱스를 물려받아 자식의 **로컬 state**(주소 검색어·기준시가 조회 연도·
                   *    수동 입력 여부·오류 메시지)가 그대로 남았다 — 그 state들은 마운트 시 1회만
                   *    초기화되기 때문이다. `unitId`는 ②·③이 보장한다.
                   */
                  key={unit.unitId}
                  unit={unit}
                  index={i}
                  onChange={(u) => updateUnit(i, u)}
                  onRemove={() => removeUnit(i)}
                  // 시나리오 B(PHRP)는 마지막 호까지 제거할 수 있다(I-5) — 0호가 §154⑩ 표준 경로다.
                  // A(§155⑳ 본문)는 공동보유 장기임대주택 1호 이상이 필수라 종전대로 막는다.
                  canRemove={rh.scenario === "B" || rh.rentalUnits.length > 1}
                  transferDate={transferDate}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={addUnit}
              className="w-full text-xs border border-dashed border-emerald-300 rounded-lg py-2 text-emerald-700 hover:bg-emerald-50 transition-colors dark:text-emerald-300 dark:border-emerald-800 dark:hover:bg-emerald-950/30"
            >
              + 임대주택 추가
            </button>
          </div>

          {/*
            OH-40 — 대통령령 제29523호(2019.2.12) 부칙 제7조①: 이후 취득한 거주주택은 ⑳ 두 괄호(생애 한 차례 ·
            직전거주주택보유주택 1주택 한정)가 적용되고, 제35349호 부칙 제14조로 2025.2.28 이후 양도분부터 삭제됐다.
            게이트는 엔진과 같은 leaf(`isLifetimeLimitEra155_20`) — 경과조치를 켜기 전 기준으로 연다.
          */}
          {lifetimeEraBase && !isStandalone154_10Path && (
            <RentalLifetimeLimitBlock
              rh={rh}
              householdHeldBefore2019={!!eraAcquisitionDate && isPreLifetimeLimitRegime(eraAcquisitionDate, false, "")}
              assetId={asset.assetId}
              onChange={(patch) => onChange({ ...rh, ...patch })}
            />
          )}
          {/*
            S16-4·S16-5 — §154⑩ 표준 경로의 부칙 제7조② 경과조치 선언 + 사유는 **양도일과 무관하게** 거주요건 축을 가른다(엔진·⑧·④·③이 모두
            양도일 무관 `isPreLifetimeLimitRegime`). 위 블록은 양도일 구간(2025.2.28. 전)에서만 열려 그 뒤 양도에는 입력 경로가 없었다
            (S16-4). 사유는 종전규정을 주는지를 가르므로(S16-5) 구간 안팎 모두 선언 + 사유를 연다 — 생애 1회 안내·이력은 ⑳ 본문 괄호의 축이라
            이 경로에는 싣지 않는다. 구간 안 §154⑩도 이 블록으로 대체한다(종전에는 ⑳ 괄호 안내 카드가 그대로 떴다).
          */}
          {transitionDeclarationFor154_10 && (
            <RentalLifetimeLimitBlock
              rh={rh}
              assetId={asset.assetId}
              path154_10
              onChange={(patch) => onChange({ ...rh, ...patch })}
            />
          )}
        </>
      )}

      {/*
        ② B 시나리오 전용: 직전거주주택 정보 + 3-시점 기준시가.
        🔑 3-시점 기준시가는 **판정에 쓰이지 않는다** — `checkEligibility`는 그 값을 보지 않는다.
           그래서 판정 메뉴(`mode="facts"`)에서는 통째로 접는다(Q-7 분할선).
        ⚠️ 직전거주주택 양도일은 예외다(I-5) — rentalUnits 0호(§154⑩ 표준 경로)면 이 날짜 자체가
           재기산 보유기간의 기산일이라 **판정 축이기도 하다**. 그 경우 `RentalHousing154_10Block`
           이 이 섹션 밖에서 같은 필드를 직접 받으므로(`showDateInput`), 안내 문구도 그 갈래를 뺀다.
      */}
      {rh.scenario === "B" && !showAllocationInputs && !isStandalone154_10Path && (
        <div
          className="rounded-lg border border-amber-200 bg-amber-50/40 p-2.5 text-xs text-amber-800 dark:text-amber-200 dark:bg-amber-950/40"
          data-testid="rental-allocation-deferred-notice"
        >
          <p className="font-semibold">§161① 안분 입력은 세액 계산에서 받습니다</p>
          <p className="mt-0.5">
            직전거주주택 양도일과 3-시점 기준시가는 <strong>과세 범위를 나누는 값</strong>이라
            비과세 판정에는 쓰이지 않습니다. 이 화면은 특례 <strong>요건 충족 여부</strong>까지 답합니다.
          </p>
        </div>
      )}
      {allocationVisible && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-amber-200 text-micro font-bold text-amber-800 select-none">
              {allocationNum}
            </span>
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">직전거주주택 + 3-시점 기준시가</p>
            <LawArticleModal
              legalBasis="소득세법 시행령 §161"
              label="§161①"
            />
          </div>

          <div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-3 dark:bg-amber-950/40">
            {/* 직전거주주택 양도일 */}
            <FieldCard
              label="직전거주주택 양도일" field="rentalHousingException.priorResidenceTransferDate"
              required
              hint="§161① 비과세 기산점"
            >
              <DateInput
                value={rh.priorResidenceTransferDate ?? ""}
                onChange={(v) => set("priorResidenceTransferDate", v || undefined)}
              />
            </FieldCard>

            {/* 취득·현양도 기준시가 — 환산취득가 모드 연동 시 자산-수준 값이 단일 소스 (입력 숨김 + echo) */}
            {isPhrpStdPriceLinked(asset) ? (
              (() => {
                const linkedAcq = parseAmount(asset.standardPriceAtAcq);
                const linkedTransfer = parseAmount(asset.standardPriceAtTransfer);
                return (
                  <div
                    className={cn("rounded border border-amber-200 p-2 text-xs", TONE.amber.chip)}
                    data-testid="phrp-stdprice-linked-echo"
                  >
                    <p className="font-semibold mb-1">취득·양도시 기준시가 — 취득 정보의 환산 입력과 자동 연동</p>
                    {linkedAcq > 0 || linkedTransfer > 0 ? (
                      <p>
                        취득시 {linkedAcq > 0 ? linkedAcq.toLocaleString("ko-KR") : "미입력"} · 양도시{" "}
                        {linkedTransfer > 0 ? linkedTransfer.toLocaleString("ko-KR") : "미입력"}
                      </p>
                    ) : null}
                    {linkedAcq <= 0 || linkedTransfer <= 0 ? (
                      <p className="mt-1">아직 미입력 항목이 있습니다 — 취득 정보에서 먼저 입력하세요.</p>
                    ) : null}
                  </div>
                );
              })()
            ) : (
              /* 취득 당시 기준시가 — 양도 물건(asset) 취득시점 공시가격 Vworld 조회 */
              <HousingStdPriceLookupField
                label="취득 당시 기준시가" data-field="rentalHousingException.standardPriceAtAcquisitionForPhrp"
                required
                hint="임대주택(양도 물건)을 처음 취득한 시점의 공동주택가격(또는 개별주택가격)"
                value={rh.standardPriceAtAcquisitionForPhrp ?? ""}
                onChange={(v) => set("standardPriceAtAcquisitionForPhrp", v || undefined)}
                jibun={asset.addressJibun || undefined}
                dong={asset.addressDong || undefined}
                ho={asset.addressHo || undefined}
                referenceDate={acquisitionDate}
                testidPrefix="phrp-stdprice-acq"
              />
            )}

            {/* 직전거주주택 양도 당시 기준시가 — 양도 물건(asset) 자신의 D_prior 시점 공시가격(§161①). 항상 독립 입력 */}
            <HousingStdPriceLookupField
              label="직전거주주택 양도 당시 기준시가" data-field="rentalHousingException.standardPriceAtPriorTransfer"
              required
              hint="직전 거주주택을 양도한 해의 임대주택(양도 물건) 공동주택가격(또는 개별주택가격)"
              value={rh.standardPriceAtPriorTransfer ?? ""}
              onChange={(v) => set("standardPriceAtPriorTransfer", v || undefined)}
              jibun={asset.addressJibun || undefined}
              dong={asset.addressDong || undefined}
              ho={asset.addressHo || undefined}
              referenceDate={rh.priorResidenceTransferDate ?? ""}
              testidPrefix="phrp-stdprice-prior"
            />

            {/* 현 양도 당시 기준시가 — 연동 시 위 echo 카드로 대체 */}
            {!isPhrpStdPriceLinked(asset) && (
              <HousingStdPriceLookupField
                label="현 양도 당시 기준시가" data-field="rentalHousingException.standardPriceAtTransferForPhrp"
                required
                value={rh.standardPriceAtTransferForPhrp ?? ""}
                onChange={(v) => set("standardPriceAtTransferForPhrp", v || undefined)}
                jibun={asset.addressJibun || undefined}
                dong={asset.addressDong || undefined}
                ho={asset.addressHo || undefined}
                referenceDate={transferDate}
                testidPrefix="phrp-stdprice-transfer"
              />
            )}

            {/* 안분 비율 미리보기 (§161①) — 소스는 API 변환(④)·validate(⑧)와 동일 ternary */}
            {(() => {
              const linked = isPhrpStdPriceLinked(asset);
              const pAcq = linked
                ? parseAmount(asset.standardPriceAtAcq)
                : parseInt((rh.standardPriceAtAcquisitionForPhrp ?? "").replace(/,/g, "") || "0", 10);
              const pPrior = parseInt((rh.standardPriceAtPriorTransfer ?? "").replace(/,/g, "") || "0", 10);
              const pTransfer = linked
                ? parseAmount(asset.standardPriceAtTransfer)
                : parseInt((rh.standardPriceAtTransferForPhrp ?? "").replace(/,/g, "") || "0", 10);
              if (pAcq > 0 && pPrior > 0 && pTransfer > 0 && pTransfer > pAcq) {
                const ratio161 = ((pPrior - pAcq) / (pTransfer - pAcq) * 100).toFixed(2);
                return (
                  <div className="rounded bg-amber-100/60 border border-amber-200 p-2 text-xs text-amber-800 dark:text-amber-200 dark:bg-amber-900/40">
                    <p className="font-semibold mb-1">과세 안분 비율 미리보기 (소득세법 시행령 제161조 제1항)</p>
                    <p className="flex flex-wrap items-center gap-1">
                      <Frac
                        top={
                          <>
                            직전 양도 당시 기준시가 {pPrior.toLocaleString("ko-KR")} − 취득 당시 기준시가{" "}
                            {pAcq.toLocaleString("ko-KR")}
                          </>
                        }
                        bottom={
                          <>
                            현 양도 당시 기준시가 {pTransfer.toLocaleString("ko-KR")} − 취득 당시 기준시가{" "}
                            {pAcq.toLocaleString("ko-KR")}
                          </>
                        }
                      />
                      <span>
                        ={" "}
                        <strong>{ratio161}%</strong>
                      </span>
                    </p>
                    <p className="mt-1 text-amber-700 dark:text-amber-300">
                      이 비율만큼이 과세 대상이며, 나머지는 비과세입니다.
                    </p>
                  </div>
                );
              }
              return null;
            })()}
          </div>
        </div>
      )}

      {/*
        §154⑩ 표준 경로(I-5) — 공동보유 장기임대주택이 0호인 시나리오 B. 아래 「③ 거주주택 요건」
        블록은 §155⑳1호(등록 이후 거주기간)·원래 취득일 기준 보유기간을 전제하는데, §154⑩은 그
        보유기간 자체를 직전거주주택 양도일 후로 재정의하므로 별도 블록으로 대체한다.
      */}
      {isStandalone154_10Path && (
        <RentalHousing154_10Block
          rh={rh}
          onChange={(patch) => onChange({ ...rh, ...patch })}
          // §161 안분 섹션(②, allocationVisible)이 감춰지는 모드(facts)에서만 이 블록이 직접 받는다.
          showDateInput={!allocationVisible}
        />
      )}

      {/*
        ③ 거주주택 요건 충족 상태 (실시간) + 적용 요건 안내.
        시나리오 A가 아직 임대주택을 1호도 추가하지 않은 **과도기 상태**(예: 토글 직후 렌더)에서도
        거주기간 편집기는 계속 보여야 한다 — 이 블록이 그 편집기의 유일한 입력 경로다(R21).
      */}
      {(() => {
        const preRegime154_10 = st.preRegime154_10;
        // 등록일 이후 거주기간(postRegistrationResidenceMonths) 칸을 쓰는 경우 — 일반 B(임대주택
        // 있음) 또는 §154⑩ 표준 경로인데 2019.2.12 이후 취득(「종전규정」 아님).
        const usesPostRegField = st.residenceAxis === "post_registration";
        const postRegRaw = rh.postRegistrationResidenceMonths ?? "";
        const liveMonths = st.residenceMonths;
        const holdPass = st.holdingMet;
        const holdYearsLabel = st.holding ? `${st.holding.years}년 ${st.holding.months}개월` : "-";
        const livePass = st.residenceMet;

        return (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-200 text-micro font-bold text-violet-800 select-none">
                {residenceNum}
              </span>
              <p className="text-xs font-semibold text-violet-700 dark:text-violet-300">거주주택 요건 충족 상태</p>
            </div>

            {/* 거주기간 입력 — 입주·퇴거일 다중 구간 (자산-수준 residence 필드 양방향 동기화).
                토글 없이 상시 표시는 `251df37b`의 의도된 설계다(최소 1건 필수 입력) — 되돌리지 말 것. */}
            {onChangeResidence && (
              <div className="space-y-1" data-field="residencePeriods">
                <p className="text-sm font-medium text-violet-800 dark:text-violet-200">
                  거주주택 거주기간 <span className="text-rose-700 dark:text-rose-400">*</span>
                </p>
                {/*
                  🔴 **direct 모드 echo** (R21). 당시 store 기본값이 `residenceInputMode: "direct"`
                     였다(2026-10-08부터 신규 자산은 구간 입력 — direct는 토글 OFF·구 기록 복원). 보유 상황 단계에서 개월 수로
                     입력한 사용자가 이 카드를 열면 구간이 비어 **「합계 거주기간 0개월」**이
                     보이는데 바로 아래 실시간 판정은 direct 개월을 읽어 **「✓ 충족」**을 찍었다
                     — 한 카드가 자기 자신과 모순됐다.
                     게다가 구간을 입력하면 `deriveResidencePeriodMonths`가 `interval`
                     모드의 구간 합산으로 갈아타므로 **그 개월 수는 버려진다**.
                     둘 다 말로 밝힌다 — 값을 몰래 옮기지 않는다(개월→날짜 역산 불가).
                */}
                {asset.residenceInputMode !== "interval" &&
                  (parseInt(asset.residencePeriodMonthsAsset) || 0) > 0 && (
                    <p
                      className="rounded-md border border-violet-200 bg-violet-100/60 px-3 py-2 text-caption text-violet-900 dark:text-violet-200 dark:bg-violet-900/40"
                      data-testid="residence-direct-months-echo"
                    >
                      「보유 상황」 단계에서 <strong>{parseInt(asset.residencePeriodMonthsAsset)}개월</strong>로
                      입력돼 있습니다. 아래에 구간을 입력하면 <strong>그 개월 수를 대체</strong>합니다.
                    </p>
                  )}
                <PeriodRangeEditor
                  tone="violet"
                  startLabel="입주일"
                  endLabel="퇴거일"
                  endHint="양도일까지 거주한 경우 양도일을 퇴거일로 입력"
                  rowLabel="거주 구간"
                  totalLabel="합계 거주기간"
                  countMonths={residenceIntervalMonths}
                  testidPrefix="residence-period"
                  periods={(asset.residencePeriods ?? []).map((p) => ({
                    start: p.moveInDate,
                    end: p.moveOutDate,
                  }))}
                  onChange={(patch) =>
                    onChangeResidence({
                      residenceInputMode: "interval",
                      residencePeriods: patch.periods.map((p) => ({
                        moveInDate: p.start,
                        moveOutDate: p.end,
                      })),
                    })
                  }
                />
                <p className="text-caption text-muted-foreground px-1">
                  ※ 보유 상황 단계의 거주기간과 동일한 값입니다. 어디서 입력해도 자동 동기화됩니다.
                </p>
              </div>
            )}

            {/*
              OH-15 — 직전거주주택보유주택(B)은 「법 제168조에 따른 사업자등록과 「민간임대주택에 관한 특별법」
              제5조에 따른 임대사업자 등록을 한 날 … 이후의 거주기간」만 센다(소령 §155⑳1호 괄호). 전체 거주기간은
              장기보유특별공제 표2 거주분에 쓰이므로 따로 받는다. 모든 모드에서 띄운다(⑧이 두 모드 모두 요구).
            */}
            {usesPostRegField && (
              <FieldCard
                label="사업자등록·임대사업자 등록 이후 거주기간" field="rentalHousingException.postRegistrationResidenceMonths"
                required
                unit="개월"
                hint={
                  isStandalone154_10Path
                    ? "이 주택의 세무서 사업자등록·임대사업자 등록 또는 어린이집 인가일 중 늦은 날 이후 거주한 기간 (소령 §155⑳1호 괄호 준용, §154⑩)"
                    : "이 주택의 세무서 사업자등록과 지자체 임대사업자 등록을 모두 마친 날 이후 이 주택에서 거주한 기간 (소령 §155⑳1호)"
                }
              >
                <IntegerInput
                  ariaLabel="사업자등록·임대사업자 등록 이후 거주기간"
                  allowEmpty
                  value={postRegRaw === "" ? undefined : Number(postRegRaw)}
                  onChange={(v) => set("postRegistrationResidenceMonths", v === undefined ? "" : String(v))}
                />
              </FieldCard>
            )}

            {isStandalone154_10Path && preRegime154_10 && (
              <p className="text-caption text-violet-700 px-1 dark:text-violet-300">
                2019.2.12 전 취득(또는 사유를 확인한 부칙 경과조치)으로 종전규정이 적용됩니다 — 소령 §154① 원칙에
                따라 <strong>취득 당시 조정대상지역인 경우에만</strong> 거주기간 2년이 필요합니다(등록일로
                자르지 않는 일반 거주기간). {wasRegulatedAtAcquisition ? "이 주택은 조정대상지역 취득입니다." : "이 주택은 조정대상지역 취득이 아니므로 거주요건이 없습니다."}
              </p>
            )}
            {isStandalone154_10Path && !preRegime154_10 && rh.residenceTransitionUnderAddendum === true && (
              <p className="text-caption text-violet-700 px-1 dark:text-violet-300" data-testid="rental-transition-not-effective-note">
                경과조치 사유가 종전 규정을 주지 않거나 선택되지 않아 종전규정을 적용하지 않았습니다 — 등록일 이후 거주기간 2년으로 판정합니다.
              </p>
            )}

            {mergeRental && (
              <RentalCounterpartResidedQuestion
                value={rh.counterpartHouseResidedTwoYears}
                onChange={(v) => onChange({ ...rh, counterpartHouseResidedTwoYears: v })}
              />
            )}

            {/* 실시간 충족 표시 (소령 §155⑳ 거주주택 요건 또는 §154⑩+§154① 원칙) */}
            <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-2.5 space-y-1.5 text-xs dark:bg-violet-950/40">
              <div className="flex items-center justify-between gap-2">
                <span className="text-violet-800 dark:text-violet-200">
                  {st.residenceWaiver === "merge_waived"
                    ? "거주주택 2년 — 합가 상대 쪽 임대 경로라 적용하지 않음 (§154① 거주는 별도 판정)"
                    : st.residenceWaiver === "pre_regime_not_regulated"
                    ? "거주주택 거주기간 (조정대상지역 취득이 아니므로 불필요)"
                    : st.residenceWaiver === "win_win"
                    ? "거주주택 거주기간 — 상생임대주택이라 적용하지 않음 (소득세법 시행령 §155의3①)"
                    : st.residenceWaiver === "proviso"
                    ? "거주주택 거주기간 — §154① 단서 사유가 성립해 적용하지 않음"
                    : usesPostRegField
                      ? "거주주택 거주기간 — 등록 이후 (2년 이상 필요)"
                      : "거주주택 거주기간 (2년 이상 필요)"}
                </span>
                <span
                  className={cn(
                    "font-semibold",
                    livePass ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300",
                  )}
                >
                  {livePass ? "✓ 충족" : "✗ 미충족"} —{" "}
                  현재 {liveMonths}개월
                  {st.residenceAxis === "total" && st.priorMonths > 0 && ` (같은 세대 거주 통산 ${st.priorMonths}개월 포함)`}
                  {st.residenceAxis === "total" && st.rebuildMonths > 0 && ` (헐린 주택 거주 ${st.rebuildMonths}개월 포함)`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-violet-800 dark:text-violet-200">
                  {st.holdingWaivedByProviso
                    ? "거주주택 보유기간 — §154① 단서 사유가 성립해 적용하지 않음"
                    : "거주주택 보유기간 (2년 이상 필요)"}
                </span>
                <span
                  className={cn(
                    "font-semibold",
                    holdPass ? "text-emerald-700 dark:text-emerald-300" : "text-rose-700 dark:text-rose-300",
                  )}
                >
                  {holdPass ? "✓ 충족" : "✗ 미충족"} —{" "}
                  현재 {holdYearsLabel}
                </span>
              </div>

              {(!livePass || !holdPass) && (
                <div className="mt-1.5 rounded border border-rose-200 bg-rose-50/60 p-1.5 text-caption text-rose-800 dark:text-rose-200 dark:bg-rose-950/40">
                  거주주택 요건이 충족되지 않으면 본 특례가 적용되지 않고 일반 양도소득세로 계산됩니다.
                </div>
              )}
            </div>

            {/* 추가 안내 */}
            <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-2.5 text-xs text-violet-800 space-y-1 dark:text-violet-200 dark:bg-violet-950/40">
              <p>• 임대주택: 기준시가 상한 준수 + 의무임대기간 충족(충족 전 양도도 적용 — 미충족 시 사후 추징, 소령 §155㉑·㉒). {RENTAL_155_22_EXCEPTIONS_SHORT}</p>
              <p>• 아파트는 2020.7.11 이전 등록분만 적용 가능</p>
              <p className="flex items-center gap-1">
                <span>• 세부 요건은</span>
                <LawArticleModal
                  legalBasis="소득세법 시행령 §155"
                  label="소령 §155⑳"
                />
                <span>참조</span>
              </p>
            </div>
          </div>
        );
      })()}
    </>
  );

  /**
   * 계산기 — 토글이 없다. 특례 선언은 판정 메뉴 몫이라 여기서 켤 수 없다(P6-c-2). 선언이 없으면 안내를, 있으면 요약을 반드시 낸다 —
   * 위젯만 없앴고 값은 살아서 세액을 바꾸기 때문이다(`RentalHousingCalcSummary`).
   */
  if (mode === "calc") {
    return <RentalHousingCalcSummary rh={rh} judgmentLoaded={judgmentLoaded} body={body} />;
  }

  return (
    <>
      {/* §154⑩ 사실 질문(Q-1 (a)) — 강행규정이라 혜택 토글 안쪽이 아니라 바깥에서 묻는다. 게이트는 ⑧과 같은 정본. */}
      {phrp154_10QuestionInScope(rh, transferDate) && (
        <Phrp154_10FactQuestion rh={rh} assetId={asset.assetId} onChange={onChange} />
      )}
      <ToggleCard
        checked={rh.applyException}
        onCheckedChange={handleToggle}
        title="장기임대주택 보유자 거주주택 비과세 특례 적용"
        // R-3 — 장기어린이집(소령 §167의3①8호의2 · ⑳3호)은 이 계산이 다루지 않는다(확정 미구현 G-8) — 불성립으로 계산되므로 알린다.
        description="임대주택을 주택수에서 제외하고 1세대1주택으로 봄 (소령 §155⑳) — 장기어린이집 보유자의 특례는 이 계산에서 다루지 않습니다"
        tone="violet"
        trailing={
          <LawArticleModal
            legalBasis="소득세법 시행령 §155"
            label="§155⑳"
          />
        }
      >
        {body}
      </ToggleCard>
    </>
  );
}
