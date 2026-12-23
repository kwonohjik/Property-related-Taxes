"use client";

/**
 * HouseEntryPopDeclineBlock — 조특법 §71의2① 인구감소지역주택 (결정 #42 · S14a-4)
 *
 * 인구감소지역(또는 수도권 밖 인구감소관심지역)의 주택을 2024.1.4.~2029.12.31.에 취득한 1세대가 그 전에 보유한 주택·입주권·분양권을 양도하면
 * 그 인구감소지역주택을 **소유주택이 아닌 것으로 보아** 소득세법 §89①3호·4호를 적용한다(조특법 §71의2①).
 *
 * 🔑 **적용 여부를 고르는 칸이 없다** — 「…보아 …적용한다」는 강행 의제라 엔진이 명부에서 도출한다(토글·신고서 게이트를 만들지 않는다).
 *    이 블록은 명부에 없는 **과거 사실**만 받는다. 모르면 「모름」 — 적용하지 않고 판정하며, 결론을 가를 때 확인 필요를 알린다(원칙 1).
 * 🔑 소재지·가액은 이 행의 주소와 「취득 당시 공시가격」(④ 부득이 사유·장기임대 라목과 같은 칸 `acquisitionOfficialPrice`)을 쓴다 — 새 칸을 만들지 않는다.
 * 🔑 2027.1.1. 이후 취득한 수도권 밖 그 밖의 지역(①3호)은 소재지·가액을 정하는 시행령이 없어 판정할 수 없다 — 그 사실을 알리고 법률에 적힌 사실(1채 보유·선후)만 묻는다.
 * 🔑 과세특례신고서(조특령 §68의2②③)는 요건이 아니라 **제출 안내**다.
 */
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { decedentHouseholdOf } from "@/lib/calc/decedent-household";
import { popDeclinePriorRightQuestionVisible, popDeclineRowDecreePending } from "@/lib/calc/pop-decline-71-2-scope";
import { POP_DECLINE_WINDOW_END, popDeclineAcquiredFromOther } from "@/lib/tax-engine/transfer-reductions/population-decline-71-2";
import { format } from "@/lib/tax-engine/utc-date";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";

interface Props {
  house: HouseEntry;
  onUpdate: (patch: Partial<HouseEntry>) => void;
  /** 양도(종전) 주택 취득일 — 이 행보다 늦으면 「권리로 받은 집인가」를 묻는다 */
  sellingAcquisitionDate?: string;
}

const DECEDENT_LABEL = { separate: "별도세대", same: "동일세대", unknown: "모름·미답" } as const;

const YNU = [
  { v: "yes", yes: "예" },
  { v: "no", yes: "아니오" },
  { v: "unknown", yes: "모름" },
] as const;

export function HouseEntryPopDeclineBlock({ house, onUpdate, sellingAcquisitionDate }: Props) {
  const showPriorRight = popDeclinePriorRightQuestionVisible(house, sellingAcquisitionDate);
  const pending = popDeclineRowDecreePending(house);
  return (
    <ToneCard tone="rose" sectionNum="§71의2" bodyClassName="space-y-3" title={`${pending ? "인구감소지역 등 주택" : "인구감소지역주택"} — 소유주택으로 보지 않는 특례 (조특법 §71의2①)`}>
      {pending ? (
        <p className="text-micro text-muted-foreground" data-testid="house-row-pop-decline-pending">
          수도권 밖이지만 인구감소지역·인구감소관심지역이 아닌 곳의 주택도 2027.1.1. 이후 취득분부터 이 특례의 대상 지역에 들어갔습니다(3호). 다만 대상 주택의
          소재지·가액을 정하는 시행령이 아직 공포되지 않아 <b>적용하지 않고 계산</b>하며, 이 특례에 따라 비과세 여부가 달라지면 확인 필요로 알립니다. 아래는 법률에 적힌
          요건입니다.
        </p>
      ) : (
        <p className="text-micro text-muted-foreground" data-testid="house-row-pop-decline-intro">
          이 주택은 인구감소지역에 있고 2024.1.4.~{format(POP_DECLINE_WINDOW_END, "yyyy.MM.dd")}.에 취득했습니다. 요건을 갖추면 <b>적용 여부를 고르지 않아도</b> 이 주택을 소유주택으로 보지 않고
          비과세를 판정합니다(보유 주택 목록의 소재지·취득일로 도출). 아래는 목록에 없는 <b>취득 당시의 사실</b>입니다 — 모르면 「모름」을 고르세요.
        </p>
      )}

      {!pending && (
        <div className="space-y-1.5">
          <label className="text-sm font-medium">이 주택의 취득 당시 공시가격(기준시가)</label>
          <CurrencyInput
            label="취득 당시 공시가격"
            hideLabel
            value={house.acquisitionOfficialPrice ?? ""}
            onChange={(v) => onUpdate({ acquisitionOfficialPrice: v })}
            hint="취득일 현재 주택과 딸린 토지의 기준시가 합계 — 수도권 밖 인구감소지역 9억, 수도권 접경·관심지역 4억 이하(2025.8.14. 전 취득은 4억). 비우면 한도를 판단할 수 없어 적용하지 않습니다."
          />
        </div>
      )}

      <div className="space-y-1.5">
        <label className="text-sm font-medium">취득 당시 세대가 주택·조합원입주권·분양권 중 이 주택 외 1채(1개)만 보유했습니까</label>
        <RadioCardGroup
          name={`popDeclSole-${house.id}`}
          data-testid="house-row-pop-decline-sole"
          tone="rose"
          layout="inline"
          options={YNU.map((o) => ({ value: o.v, label: o.yes, testId: `house-row-pop-decline-sole-${o.v}` }))}
          value={house.popDeclSoleAtAcquisition ?? ""}
          onChange={(v) => onUpdate({ popDeclSoleAtAcquisition: v as HouseEntry["popDeclSoleAtAcquisition"] })}
        />
        <p className="text-xs text-muted-foreground">
          이 주택을 취득하기 전에 양도 주택 한 채(또는 입주권·분양권 한 개)만 있어야 합니다. 이미 목록에 둘 이상 있으면 묻지 않고 적용하지 않습니다.
        </p>
      </div>

      {!pending && !house.isInherited && (
        <div className="space-y-1.5">
          <label className="text-sm font-medium">이 주택을 증여로 받았습니까</label>
          <RadioCardGroup
            name={`popDeclGift-${house.id}`}
            data-testid="house-row-pop-decline-gift"
            tone="rose"
            layout="inline"
            options={[
              { value: "no", label: "아니오(매매 등)", testId: "house-row-pop-decline-gift-no" },
              { value: "yes", label: "예", testId: "house-row-pop-decline-gift-yes" },
              { value: "unknown", label: "모름", testId: "house-row-pop-decline-gift-unknown" },
            ]}
            value={house.popDeclAcquiredByGift ?? ""}
            onChange={(v) =>
              onUpdate({
                popDeclAcquiredByGift: v as HouseEntry["popDeclAcquiredByGift"],
                // 증여가 아니면 낡은 세대 답을 함께 지운다
                ...(v !== "yes" ? { popDeclDonorHousehold: undefined } : {}),
              })
            }
          />
          <p className="text-xs text-muted-foreground">
            증여로 받은 경우 증여자가 <b>별도세대</b>인지 이어서 묻습니다(국세청 해석이 있는 것은 별도세대뿐). 증여 여부를 모르면 적용하지 않고 확인 필요로 알립니다. 상속으로 받은 주택은 「상속 정보」의 피상속인 세대 답을 씁니다.
          </p>
        </div>
      )}

      {!pending && house.isInherited && (
        <p className="text-xs text-muted-foreground" data-testid="house-row-pop-decline-decedent-note">
          피상속인이 별도세대였는지는 이 주택의 「상속 정보」에 답한 내용을 그대로 씁니다(현재 답: {DECEDENT_LABEL[decedentHouseholdOf(house)]}).
          국세청 해석(서면-2025-법규재산-1621)이 이 특례를 적용한다고 밝힌 것은 별도세대로부터 상속받은 경우뿐이라, 같은 세대이거나 모르거나
          답하지 않았으면 적용하지 않고 확인 필요로 알립니다.
        </p>
      )}

      {!pending && !house.isInherited && popDeclineAcquiredFromOther(house) && (
        <div className="space-y-1.5" data-testid="house-row-pop-decline-donor-block">
          <label className="text-sm font-medium">이 주택을 취득할 당시 증여자는 별도세대였습니까</label>
          <RadioCardGroup
            name={`popDeclDonor-${house.id}`}
            data-testid="house-row-pop-decline-donor"
            tone="rose"
            layout="inline"
            options={[
              { value: "separate", label: "별도세대", testId: "house-row-pop-decline-donor-separate" },
              { value: "same", label: "같은 세대", testId: "house-row-pop-decline-donor-same" },
              { value: "unknown", label: "모름", testId: "house-row-pop-decline-donor-unknown" },
            ]}
            value={house.popDeclDonorHousehold ?? ""}
            onChange={(v) => onUpdate({ popDeclDonorHousehold: v as HouseEntry["popDeclDonorHousehold"] })}
          />
          <p className="text-xs text-muted-foreground">
            국세청 해석(서면-2025-법규재산-2010)이 이 특례를 적용한다고 밝힌 것은 별도세대로부터 증여받은 경우뿐입니다. 같은 세대로부터 받았거나 모르면 해석이 없어 적용하지 않고 확인 필요로 알립니다.
          </p>
        </div>
      )}

      {showPriorRight && (
        <div className="space-y-1.5" data-testid="house-row-pop-decline-prior-right-block">
          <label className="text-sm font-medium">양도하는 주택을 분양권·조합원입주권으로 받았습니까</label>
          <RadioCardGroup
            name={`popDeclPriorRight-${house.id}`}
            data-testid="house-row-pop-decline-prior-right"
            tone="rose"
            layout="inline"
            options={[
              { value: "no", label: "아니오", testId: "house-row-pop-decline-prior-right-no" },
              { value: "yes", label: "예", testId: "house-row-pop-decline-prior-right-yes" },
              { value: "unknown", label: "모름", testId: "house-row-pop-decline-prior-right-unknown" },
            ]}
            value={house.popDeclPriorRight ?? ""}
            onChange={(v) =>
              onUpdate({
                popDeclPriorRight: v as HouseEntry["popDeclPriorRight"],
                ...(v !== "yes" ? { popDeclPriorRightDate: undefined } : {}),
              })
            }
          />
          <p className="text-xs text-muted-foreground">
            양도 주택의 취득일이 이 주택보다 늦게 기록돼 있습니다. 양도 주택을 권리로 받았다면 선후를 완공일이 아니라 권리를 가진 날로 봅니다.
          </p>
          {house.popDeclPriorRight === "yes" && (
            <div className="space-y-1.5">
              <label className="text-sm font-medium">양도 주택의 권리를 가진 날</label>
              <DateInput
                data-testid="house-row-pop-decline-prior-right-date"
                value={house.popDeclPriorRightDate ?? ""}
                onChange={(v) => onUpdate({ popDeclPriorRightDate: v })}
              />
            </div>
          )}
        </div>
      )}

      {!pending && (
        <p className="text-xs text-muted-foreground" data-testid="house-row-pop-decline-filing-notice">
          <b>신고 안내</b> — 이 특례를 적용받으려면 양도소득과세표준신고와 함께 과세특례신고서를 제출해야 하며(조특령 §68의2②), 취득 전에 입주권·분양권을
          보유했다면 보유를 증명하는 서류를 함께 냅니다(③). 신고서 제출은 이 계산의 요건이 아니라 신고 때의 절차입니다.
        </p>
      )}
    </ToneCard>
  );
}
