/**
 * ③ 일시적 2주택·합가 특례 — Step 4 섹션 (시행령 §155).
 *
 * 2026-08-01 분리: `Step4.tsx`가 1,148줄로 800줄 정책을 44% 초과해 가장 큰 자연 이음매인
 * 이 섹션을 그대로 옮겼다(계획서 `transfer-open-items.plan.md` R5). **JSX는 한 줄도
 * 바뀌지 않았다 — 순수 이동**이며, 노출 게이트
 * (`isHousingLike(primaryKind) && 세대 주택수 ≥ 2`)는 호출부에 남겨 두었다
 * (`HousesListSection`·`MergeDateSection`과 같은 규약).
 *
 * 판정값은 **전부 상위에서 파생해 props로 받는다** — 여기서 다시 계산하면 단건 화면과
 * 엔진 사이에 두 번째 진실이 생긴다(메모리 `feedback_ui_engine_dual_truth_avoidance`).
 *
 * 담는 특례:
 *   §155①  일시적 2주택 (요건 자동판정 카드)
 *   §155⑯  공공기관 지방이전 — 처분기한 3년→5년 + 1년 요건 면제
 *   §155⑱  처분 지연 부득이한 사유 5종
 *   §155⑧  수도권 밖 부득이한 사유 주택
 *   §155⑦  농어촌주택 (소재 요건 자동판정)
 *   §154①  단서 — 일시적 2주택 맥락
 *   §156의2⑤ 대체주택 비과세 특례
 *   합가 특례(P2)는 `MergeDateSection`에 위임
 */
import type { TransferFormData } from "@/lib/stores/calc-wizard-store";
import type { judgeTempTwoHouseFromForm } from "@/lib/calc/transfer-temp-two-house-judge";
import type { provisoGate } from "@/lib/calc/transfer-tax-api-helpers";
import { DateInput } from "@/components/ui/date-input";
import { Button } from "@/components/ui/button";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { SectionHeader } from "@/components/calc/shared/SectionHeader";
import { ExemptionProvisoSection } from "@/components/calc/transfer/ExemptionProvisoSection";
import { TempTwoHouseRegulatedInputs } from "@/components/calc/transfer/TempTwoHouseRegulatedInputs";
import { MergeDateSection } from "@/components/calc/transfer/MergeDateSection";
import {
  TempTwoHouseDelayReasonInput,
  TempTwoHouseRelocationInputs,
} from "@/components/calc/transfer/TempTwoHouseDeadlineExceptionInputs";
import type { RelocationRegionVerdict } from "@/lib/calc/relocation-region-verdict";
import { contractDateFromRightOrigin } from "@/lib/calc/declared-new-house-origin";
import { ReplacementHouseSpecialBlock } from "./ReplacementHouseSpecialBlock";
import { SaleHouseSpecialsGroup } from "@/components/calc/transfer/SaleHouseSpecialsGroup";

/** §155⑯ 연접 판정 결과 — 정본은 `lib/calc/relocation-region-verdict.ts`(E-1 한계 G3). */
export type { RelocationRegionVerdict } from "@/lib/calc/relocation-region-verdict";

/**
 * ## `mode` — 한 컴포넌트가 두 화면을 그린다 (P6-b)
 *
 * 이 섹션의 특례들은 **중과 배제의 근거 조문이 서로 다르다**. 그 차이가 어느 화면이
 * 입력을 소유해야 하는지를 가른다:
 *
 * | 조문 | 중과 배제 경로 | §154① 요건 | 소유 화면 |
 * |---|---|---|---|
 * | §155①⑥⑦⑯ · §156의2⑤ | 영 §167의10①**15호** | **필요**(15호 ② 요소) | 판정 메뉴 |
 * | **§155⑧** | 영 §167의10①**4호** | **불요** — 문언에 없다 | **계산기** |
 * | **합가**(`MergeDateSection`) | 영 §167의3**⑨**(3주택 배우자 차감) | **불요** | **계산기** |
 *
 * 15호는 「§155 … 1세대1주택으로 보아 §154①이 적용되는 주택으로서 **같은 항의 요건을 모두
 * 충족**하는 주택」이라 비과세 판정을 반드시 경유한다 ⇒ 판정 메뉴가 정합하다.
 *
 * 4호와 §167의3⑨는 §154①을 요구하지 않는다. 즉 **비과세를 주장할 수 없는 세대**가 이 두
 * 입력을 필요로 한다 — 그 사용자를 「1세대1주택 비과세 판정」 메뉴로 보낼 수 없다.
 * 라우트 실측(2026-09-21):
 *
 * - §167의3⑨ — 3주택(본인 양도 1 + 배우자 2) · 혼인일 유무: **907,185,000 → 377,970,000**
 * - §167의10①4호 — 2주택 · 거주 0개월(비과세 불가) · §155⑧ 유무: **777,435,000 → 131,140,000**
 *
 * 양쪽 모두 `isExempt: false`다. 계획서가 명부·분양권 위젯을 「다주택 중과의 유일 입력
 * 경로」라며 계산기에 남긴 것과 **같은 제약**이다.
 *
 * ⚠️ **복제하지 않는다** — 두 화면이 이 파일을 함께 쓴다(계획서 Q-7 규약).
 */
export type TemporaryTwoHouseSectionMode = "full" | "calc";

type FullOnlyProps = {
  tempTwoHouseVerdict: ReturnType<typeof judgeTempTwoHouseFromForm>;
  relocationRegionVerdict: RelocationRegionVerdict | null;
  proviso: ReturnType<typeof provisoGate>;
  /** §155① **종전 주택** 취득일 — 양도 주택이 종전 주택이면 그 취득일, 합가 상대 쪽 짝이면 그중 먼저 취득한 주택(S15-2) */
  primaryAcquisitionDate: string;
  /**
   * §155① 신규 주택 취득일 — **명부에서 파생된 값**(`resolveTemporaryTwoHouse`).
   *
   * 🔴 종전에는 사용자가 토글을 켜고 이 날짜를 **직접 입력**했다. 그 구조는 두 가지를
   *    동시에 잘못했다: ① 법령에 없는 「선언」 요건을 만들어 요건 충족 세대를 과세로 떨어뜨렸고
   *    (소령 §155①은 「…보아 §154①을 적용한다」는 강행규정이다) ② 명부와 **두 번째 진실**이
   *    되어 어긋나도 아무도 잡지 못했다. 실측·근거는 `resolveTemporaryTwoHouse` 주석 참조.
   *
   * 도출이 성립하지 않으면(`undefined`) 이 특례 블록을 **그리지 않는다** — 화면이 「신규 주택이
   * 없다」고 말하는 것이 아니라, 판정할 사실이 명부에 없다는 뜻이다.
   */
  derivedNewHouseAcquisitionDate: string | undefined;
  /**
   * 신규 주택으로 도출된 행의 취득 경위(`TemporaryTwoHouseDates.newHouseOrigin`) — 권리 유래 행이면 폼 전역 「매매계약 체결·계약금 지급일」 칸 대신
   * 그 행의 권리 취득일로 §155①1호 괄호를 판정한다(원칙 4 · 결정 #43).
   */
  derivedNewHouseOrigin?: { kind: string; rightAcquisitionDate?: string };
  /**
   * 신규 주택으로 도출된 명부 행의 법정동코드 — 있으면 §155⑯ 「신규 주택 소재지」는 이 주소로 판정한다(④·⑤ 공용 leaf
   * `resolveTempTwoHouseNewHouseSigunguCode` · C-1). 위젯은 별도 주소 칸 대신 그 사실을 알린다.
   */
  derivedNewHouseRegionCode?: string;
  /**
   * 신규 주택 취득일의 출처(`TemporaryTwoHouseDates.source`) — `"declared"`면 명부 행이 아니라 직접 선언(옛 기록·AI 추출)에서 왔다.
   * 그때는 「목록에서 자동 반영」이라고 말하지 않고, 선언을 지울 수 있게 한다(2026-11-12 리뷰 C-2).
   */
  derivedNewHouseSource?: "roster" | "declared";
  /**
   * 비과세 판정이 보는 **제외 후 세대 주택 수**(`judgmentExemptionHouseCount` — 명부 파생값 − 주택 수 제외 행).
   * 3채 이상이면 판정 카드가 「요건 충족」을 말하지 않는다 — §155①은 「1주택을 소유한 1세대가 … 일시적으로 2주택이 된 경우」라
   * 농어촌주택(§155⑦)·합가(§155④⑤)와 겹친 경우가 아니면 대상이 아니다(S15-9).
   */
  householdHousingCount: number;
  /**
   * §156의2⑤ 대체주택 블록을 그리는가 — 판정 메뉴 `judgmentReplacementHouseVisible`(⑤·④·⑧ 공용 게이트)의 값.
   * 대체주택은 양도하는 **주택**의 특례라 입주권 양도에서는 false다(S10-8).
   */
  replacementHouseVisible: boolean;
};

type BaseProps = {
  form: TransferFormData;
  onChange: (d: Partial<TransferFormData>) => void;
};

/**
 * `mode="calc"`이면 판정값 props를 **받지 않는다** — 넘기지 않아도 타입이 통과해야
 * 계산기 쪽에서 그 파생 계산(fetch·useMemo)까지 함께 지울 수 있다.
 */
export type TemporaryTwoHouseSectionProps = BaseProps &
  ({ mode: "calc" } | ({ mode?: "full" } & FullOnlyProps));

/** §155①⑯⑱ + 요건 자동판정 카드 — 판정 메뉴 전용. */
function TempTwoHouseCoreBlocks({
  form,
  onChange,
  tempTwoHouseVerdict,
  relocationRegionVerdict,
  primaryAcquisitionDate,
  derivedNewHouseAcquisitionDate,
  derivedNewHouseOrigin,
  derivedNewHouseRegionCode,
  derivedNewHouseSource,
}: BaseProps &
  Pick<
    FullOnlyProps,
    | "tempTwoHouseVerdict"
    | "relocationRegionVerdict"
    | "primaryAcquisitionDate"
    | "derivedNewHouseAcquisitionDate"
    | "derivedNewHouseOrigin"
    | "derivedNewHouseRegionCode"
    | "derivedNewHouseSource"
  >) {
  /**
   * 명부에서 신규 주택을 도출하지 못하면 이 특례 축 자체를 그리지 않는다.
   * 「양도주택보다 나중 취득한 행이 정확히 1채」가 아닌 경우다(0채 · 2채 이상 · 권리 양도).
   */
  if (!derivedNewHouseAcquisitionDate) return null;

  return (
    <>
        <p className="text-sm font-medium">일시적 2주택 특례 (§155①)</p>
        <ToneCard tone="emerald" bodyClassName="" className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium">종전 주택 취득일</label>
              {/* testid로 스코프한다 — 래퍼 div의 텍스트에는 아래 힌트까지 섞여 있어
                  텍스트 필터로는 집히지 않는다(e2e/CLAUDE.md §4 「추정 금지」). */}
              <DateInput
                data-testid="temp-two-house-prev-acq-date"
                value={primaryAcquisitionDate}
                disabled
                onChange={() => {}}
              />
              {/*
                🔴 종전 문구는 「1단계에서 입력」이었다 — **양도세 계산기**의 Step1을 가리키는
                   스테일 텍스트였고, 이 블록은 `full` 모드(= 판정 메뉴)에만 뜨는데 그 마법사의
                   1단계는 「① 세대」라 취득일 칸이 없다. 빈 칸 + 없는 단계 안내가 겹쳐
                   「입력해야 하는 칸」으로 읽혔다(사용자 제보 2026-09-23).
              */}
              <p className="text-xs text-muted-foreground">
                지금 양도하는 주택의 취득일에서 자동 반영 (② 양도 대상 주택 단계에서 입력). 합가 세대에서 상대 쪽 두
                주택이 짝이면 그중 먼저 취득한 주택의 취득일입니다.
              </p>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium">신규 주택 취득일</label>
              <DateInput value={derivedNewHouseAcquisitionDate} disabled onChange={() => {}} />
              {/*
                🔑 「위」·「아래」로 쓰지 않는다 — 이 섹션은 명부 **뒤**에 렌더되므로 목록은 위에
                   있지만, 섹션 순서가 바뀌면 그 표현이 조용히 틀려진다. 위치에 의존하지 않는
                   표현으로 둔다(종전 「② 보유 주택 목록」도 재배치로 번호가 어긋났다).
              */}
              {derivedNewHouseSource === "declared" ? (
                <>
                  {/* C-2 — 명부 행이 아니라 직접 선언(옛 기록·AI 추출)에서 온 날짜다. 출처를 바로 말하고 지울 수 있게 한다. */}
                  <p data-testid="temp-two-house-declared-source" className="text-xs text-muted-foreground">
                    보유 주택 목록에서 찾은 날짜가 아니라 <strong>직접 선언된</strong> 신규 주택 취득일입니다(이전 기록 또는
                    자동 추출). 신규 주택이 있으면 보유 주택 목록에 넣는 것이 정확합니다 — 이 선언으로 판정하지 않으려면 지우세요.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="temp-two-house-declared-clear"
                    onClick={() =>
                      onChange({
                        temporaryTwoHouseSpecial: false,
                        newHouseAcquisitionDate: "",
                        newHouseOriginKind: "",
                        newHouseRightAcquisitionDate: "",
                        newHouseRightApprovalDate: "",
                      })
                    }
                  >
                    직접 선언 지우기
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  같은 화면의 <strong>보유 주택 목록</strong>에서{" "}
                  <strong>양도 주택보다 나중에 취득한 주택</strong>을 자동으로 찾아 반영합니다(혼인·동거봉양 합가
                  세대는 합가 전 같은 쪽 안에서 나중에 취득한 주택이나 합가 후 취득한 주택) — 목록을 고치면 판정도
                  함께 바뀝니다.
                </p>
              )}
            </div>
          </div>

          {/* §155⑯ — 처분기한 3년→5년 + 1년 요건 면제(효과 둘) */}
          <div className="mt-4 space-y-3">
            {/* §155⑯ — 증여세 부담부증여 경로와 같은 위젯(E-1 한계 G3에서 옮겼다 · JSX 그대로) */}
            <TempTwoHouseRelocationInputs
              form={form}
              onChange={onChange}
              relocationRegionVerdict={relocationRegionVerdict}
              newHouseLocationFromRoster={!!derivedNewHouseRegionCode}
              // ⑯ 「수도권에 1주택을 소유한 경우에 한정」 — ⑤ 판정과 같은 술어(D-08)
              previousHouseOutsideCapital={
                tempTwoHouseVerdict.status !== "pending" && tempTwoHouseVerdict.relocationPreviousOutsideCapital === true
              }
            />

            {/* §155①2호 조정대상지역 — 결론을 바꾸는 양도 시기에만(OH-01 A2b). 게이트는 판정 카드와 같은 leaf. */}
            {tempTwoHouseVerdict.status !== "pending" && tempTwoHouseVerdict.regulated.relevant && (
              <TempTwoHouseRegulatedInputs
                form={form}
                onChange={onChange}
                regulated={tempTwoHouseVerdict.regulated}
                newHouseAcquisitionDate={derivedNewHouseAcquisitionDate}
                contractDateFromRow={contractDateFromRightOrigin(derivedNewHouseOrigin)}
              />
            )}
          </div>
        </ToneCard>

    </>
  );
}

/**
 * §155① 요건 자동판정 카드 — 판정 메뉴 전용.
 *
 * 🔑 입력 블록(핵심 · 양도 대상 주택 특례) **뒤**에 둔다 — 요건 A는 §154① 단서가, 요건 B는
 *    §155⑱이 바꾸므로 원인을 먼저 입력하고 결과를 읽는 순서다(UI 순서 = 로직 순서).
 */
function TempTwoHouseVerdictCard({
  form,
  tempTwoHouseVerdict,
  derivedNewHouseAcquisitionDate,
  householdHousingCount,
}: Pick<BaseProps, "form"> &
  Pick<FullOnlyProps, "tempTwoHouseVerdict" | "derivedNewHouseAcquisitionDate" | "householdHousingCount">) {
  // 핵심 블록과 같은 게이트 — 명부에서 신규 주택을 도출하지 못하면 판정할 사실이 없다.
  if (!derivedNewHouseAcquisitionDate) return null;
  // 3채 이상 — 기간 요건(A·B)은 보여 주되 특례가 적용된다고 말하지 않는다(S15-9). 겹침 여부는 엔진이 판정 결과에서 확정한다.
  const overThree = householdHousingCount >= 3;
  return (
    <>
        {/* §155① 요건 자동판정 카드 — 엔진 헬퍼 단일소스(judgeTempTwoHouseFromForm) */}
        {(
          <ToneCard
            tone={
              overThree
                ? "amber"
                : tempTwoHouseVerdict.status === "eligible"
                  ? "emerald"
                  : tempTwoHouseVerdict.status === "ineligible"
                    ? "amber"
                    : "rose"
            }
            title={
              overThree
                ? `일시적 2주택 특례 — 세대 주택 ${householdHousingCount}채`
                : tempTwoHouseVerdict.status === "eligible"
                ? "일시적 2주택 특례 요건 충족"
                : tempTwoHouseVerdict.status === "ineligible"
                  ? "일시적 2주택 특례 요건 미충족"
                  : "요건 자동 판정 대기"
            }
          >
            <div data-testid="temp-two-house-verdict" className="space-y-1 text-xs">
              {overThree && (
                <p data-testid="temp-two-house-over-three-notice">
                  세대 보유 주택이 {householdHousingCount}채입니다 — 이 특례는 국내에 1주택을 소유한 1세대가 신규 주택을 취득해 일시적으로
                  2주택이 된 경우에 적용하므로, 농어촌주택(§155⑦)·합가(§155④⑤)와 겹친 경우가 아니면 대상이 아닙니다. 아래는 겹친
                  경우를 가정한 기간 요건입니다.
                </p>
              )}
              {tempTwoHouseVerdict.status === "pending" ? (
                <p>양도 자산 취득일·신규 주택 취득일·양도일을 입력하면 요건을 자동 판정합니다.</p>
              ) : (
                <>
                  <p>
                    {tempTwoHouseVerdict.oneYearMet ? "충족" : "미충족"} · 요건 A — 종전주택 취득 후 1년 경과 후 신규주택 취득
                    {tempTwoHouseVerdict.orderNote
                      ? ""
                      : tempTwoHouseVerdict.oneYearWaived
                      ? form.publicInstitutionRelocation
                        ? " (§155⑯ 공공기관 이전으로 1년 요건 면제)"
                        : " (§154① 단서 사유로 1년 요건 면제)"
                      : ` (1년 경과일 ${tempTwoHouseVerdict.oneYearThreshold.toISOString().slice(0, 10)})`}
                  </p>
                  {tempTwoHouseVerdict.orderNote && (
                    <p data-testid="temp-two-house-order-note" className="text-caption">
                      {tempTwoHouseVerdict.orderNote}
                    </p>
                  )}
                  <p>
                    {tempTwoHouseVerdict.threeYearMet ? "충족" : "미충족"} · 요건 B — 신규주택 취득일부터{" "}
                    {tempTwoHouseVerdict.deadlineExtendedByTenant
                      ? "기존 임차인의 임대차계약 종료일까지(최대 2년)"
                      : `${tempTwoHouseVerdict.deadlineYears}년 내`}{" "}
                    종전주택 양도
                    {` (처분기한 ${tempTwoHouseVerdict.deadline.toISOString().slice(0, 10)})`}
                    {tempTwoHouseVerdict.delayReasonApplied && " — §155⑱ 사유로 기한 요건 충족 간주"}
                    {tempTwoHouseVerdict.remnantApplied &&
                      " — 종전 주택 일부가 수용된 날이 기한 안이라 남은 주택 양도도 그 수용에 포함(§155① 후단)"}
                  </p>
                  {tempTwoHouseVerdict.delayNote && (
                    <p data-testid="temp-two-house-delay-note" className="text-caption">
                      {tempTwoHouseVerdict.delayNote}
                    </p>
                  )}
                  {tempTwoHouseVerdict.deadlineNote && (
                    <p data-testid="temp-two-house-deadline-note" className="text-caption">
                      {tempTwoHouseVerdict.deadlineNote}
                    </p>
                  )}
                  {/* §155①2호 가목 — 2019-12-17 체제에서만(엔진 연혁 leaf가 정한다) */}
                  {(tempTwoHouseVerdict.moveInMet !== undefined || tempTwoHouseVerdict.moveInPending) && (
                    <p>
                      {tempTwoHouseVerdict.moveInPending
                        ? "미입력"
                        : tempTwoHouseVerdict.moveInMet
                          ? "충족"
                          : "미충족"}{" "}
                      · 요건 C — 같은 기한 내 신규주택으로 세대전원 이사·전입신고 (§155①2호 가목)
                      {tempTwoHouseVerdict.moveInPending && " — 전입일을 입력하지 않아 충족하지 않은 것으로 판정합니다(확인 필요)"}
                    </p>
                  )}
                  {/* 신규 주택의 취득 경위(분양권·조합원입주권 유래) — 엔진 `judgeNewHouseOrigin`이 정한 사유·확인 필요를 그대로 싣는다(결정 #43) */}
                  {tempTwoHouseVerdict.origin && (
                    <div data-testid="temp-two-house-origin-note" className="space-y-1">
                      <p className="font-medium">
                        {tempTwoHouseVerdict.origin.blocked ? "미충족" : "확인 필요"} · 요건 D — 신규주택의 취득 경위
                      </p>
                      {tempTwoHouseVerdict.origin.notes.map((n, i) => (
                        <p key={`origin-note-${i}`} className="text-caption">
                          {n}
                        </p>
                      ))}
                    </div>
                  )}
                  <p className="text-caption">최종 비과세 여부는 판정 결과에서 확정됩니다.</p>
                </>
              )}
            </div>
          </ToneCard>
        )}
    </>
  );
}

/**
 * §154① 단서 · §156의2⑤ 대체주택 — 판정 메뉴 전용.
 *
 * 🔴 §155⑥1호 문화유산·§155⑦ 농어촌은 **명부 행으로 갔다**(D-6 3a·3b). 그래서
 *    `ruralLocation` prop도 함께 사라졌다 — 소재 판정은 행 주소로 한다.
 */
function TempTwoHouseOtherSpecials({
  form,
  onChange,
  proviso,
  derivedNewHouseAcquisitionDate,
  replacementHouseVisible,
}: BaseProps & Pick<FullOnlyProps, "proviso" | "derivedNewHouseAcquisitionDate" | "replacementHouseVisible">) {
  return (
    <SaleHouseSpecialsGroup>
        {/*
          🔴 §155⑥1호 문화유산 주택 토글은 **명부 행으로 옮겼다**(D-6 · P7-3).
             정본: `HouseEntry.oneHouseCulturalHeritage`
             입력: `HouseEntryOneHouseFactsSection`(명부 행 편집 모달 ⑤)
             도출: `deriveOneHouseFactsFromHouses` → ④ `culturalHeritageHouse`

          법문이 「문화유산주택과 일반주택을 **각각 1개씩** 소유」라 문화유산주택은 **보유 중인
          다른 주택**이다 ⇒ 세대 단위 boolean이 아니라 「어느 주택인가」가 정본이다.

          ⚠️ 여기서 지우고 행에서 켜는 것을 **같은 PR에서** 한다 — 순서가 갈리면 이중 입력이거나
             유일 입력 경로 제거가 된다([[feedback_ui_gate_removes_sole_input_path]]).
             `form.culturalHeritageHouseSpecial`은 **레거시 폴백**으로 살아 있다(옛 record 세액 보존).
        */}

        {/*
          🔴 §155⑦ 농어촌주택 블록도 **명부 행으로 옮겼다**(D-6 3b · P7-4).
             정본: `HouseEntry.oneHouseRuralHouse`·`ruralHouseKind`·`rural*`
             입력: `HouseEntryRuralHouseBlock`(명부 행 편집 모달 ⑤)
             도출: `deriveOneHouseFactsFromHouses` → ④ `ruralHouse`

          법문이 「농어촌주택과 일반주택을 **각각 1개씩** 소유」라 농어촌주택은 **보유 중인
          다른 주택**이다. 행에서는 칸 셋이 사라졌다 — 소재지는 행 주소, 귀농 취득일은
          §155⑦ 단서의 「**그 주택**을 취득한 날」이므로 행의 취득일, `locationTouched`는
          `ruralOutsideCapitalEupMyeon`이 optional이라 불필요하다.

          ⚠️ `form.ruralHouse*`는 **레거시 폴백**으로 살아 있다(옛 record 세액 보존 — OH-21).
        */}

        {/* §154① 단서 — 일시적 2주택(temporary_two_house) 맥락: 종전주택 §155①→§154① 준용 — 1·2가·3호 + 5호(F-2)·삭제 전 4호(2026-11-01 Q-1) (판정 카드 아래 배치).
            §155 의제 2주택 이상(deemed_one_house — 합가·⑥⑦⑧, V-F4)·§155⑳ 거주주택(rental_residence)도 이 섹션이 소유한다(판정 메뉴는 2주택 이상이면 이 섹션이 보인다). */}
        {proviso.visible && (proviso.mode === "temporary_two_house" || proviso.mode === "deemed_one_house" || proviso.mode === "rental_residence") && (
          <ExemptionProvisoSection
            provisoReason={form.provisoReason}
            provisoDepartureDate={form.provisoDepartureDate}
            provisoDepartureOnlyHouse={form.provisoDepartureOnlyHouse}
            provisoExpropriationDate={form.provisoExpropriationDate}
            provisoBusinessApprovalDate={form.provisoBusinessApprovalDate}
            provisoRentalLeaseResidenceMonths={form.provisoRentalLeaseResidenceMonths}
            provisoRentalLeaseStartDate={form.provisoRentalLeaseStartDate}
            provisoPreContractNoHouse={form.provisoPreContractNoHouse}
            rental4ho={form}
            mode={proviso.mode}
            onChange={onChange}
          />
        )}

        {/*
          §155⑱ — 요건 B(처분기한)의 예외. 신규 주택이 도출될 때만(핵심 블록과 같은 게이트).
          판정 기준시점이 양도일이 아님을 문구로 명시(G-2).
        */}
        {derivedNewHouseAcquisitionDate && (
          <TempTwoHouseDelayReasonInput form={form} onChange={onChange} transferDate={form.transferDate} />
        )}

        {/* §156의2⑤ 대체주택 비과세 특례 — 판정 메뉴가 이 섹션 밖에서도 그린다(OH-05) */}
        {replacementHouseVisible && <ReplacementHouseSpecialBlock form={form} onChange={onChange} />}
    </SaleHouseSpecialsGroup>
  );
}

export function TemporaryTwoHouseSection(props: TemporaryTwoHouseSectionProps) {
  const { form, onChange } = props;
  const full = props.mode !== "calc";
  return (
    <section className="rounded-xl border border-emerald-200 bg-emerald-50/30 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
      <SectionHeader
        title={full ? "③ 일시적 2주택·합가 특례" : "③ 합가 특례"}
        description={
          full
            ? "종전 주택 보유 중 신규 주택 취득 후 일정 기간 내 양도 시 비과세 특례"
            : // 🔴 §155⑧이 명부 행으로 간 뒤(D-6 4) calc 모드에 남는 것은 **합가뿐**이다.
              //    종전 문구 「수도권 밖 부득이·합가」는 실제와 어긋난다.
              "혼인·동거봉양 합가는 중과 배제 근거가 영 §167의3⑨라 1세대1주택 비과세 판정을 거치지 않습니다 — 여기서 직접 입력하세요"
        }
      />
      <div className="space-y-3">
        {full && <TempTwoHouseCoreBlocks {...props} />}

        {/*
          🔴 §155⑧ 블록도 **명부 행으로 옮겼다**(D-6 4 · P7-5).
             정본: `HouseEntry.oneHouseUnavoidableOutsideCapital` + 사유·해소일
             입력: `HouseEntryUnavoidableOutsideCapitalBlock`(명부 행 편집 모달 ⑤)
             도출: `deriveOneHouseFactsFromHouses` → ④ `unavoidableOutsideCapitalHouse`

          법문이 「수도권 밖에 소재하는 주택과 그 밖의 주택을 **각각 1개씩** 소유」라
          §155⑧ 주택은 **보유 중인 다른 주택**이다.

          ⚠️ 이 블록은 `full` 가드 **밖**이라 계산기·판정 메뉴 **양쪽**에 떴다 — 저장소가 달라
             값이 두 벌 존재하는 **유일한 이중 입력**이었다. 행으로 옮기며 해소된다.
             `ImportedOneHouseFactsCard`가 §155⑧만 의도적으로 뺐던 이유도 이것이다.

          ⚠️ `form.unavoidableOutsideCapital*`는 **레거시 폴백**으로 살아 있다(OH-21).
        */}

        {full && <TempTwoHouseOtherSpecials {...props} />}

        {full && <TempTwoHouseVerdictCard {...props} />}

        <MergeDateSection form={form} onChange={onChange} />
      </div>
    </section>
  );
}
