"use client";

/**
 * §41의3·§41의5 요건 판정 S2·S3 입력 — 관계·취득 경로·3년 소급·합병 상대·⑨ 거짓·부정 방법.
 * 어떤 질문을 보여 줄지는 엔진 `listingRequiredFacts`(④·⑧·⑫와 같은 목록)가 정한다.
 * 「요건 충족」 토글은 만들지 않고 사실만 묻는다(D-3). 「모름」은 결론을 바꿀 수 있을 때만 결과에 고지된다(D-2).
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { DateInput } from "@/components/ui/date-input";
import { fundGiftDeadline } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { ROUTE_LABEL } from "@/lib/tax-engine/gift-deemed/listing-gain-judge";
import { isRealIsoDate } from "@/lib/tax-engine/utc-date";
import { GIFT } from "@/lib/tax-engine/legal-codes/inheritance-gift";
import { listingFactKeysFromForm } from "@/lib/calc/gift-deemed-listing-facts";
import type { DeemedFormState } from "./shared";

type Tri = "" | "yes" | "no" | "unknown";
type TriFormKey =
  | "lgRelatedToMajor"
  | "lgSourceIsMajor"
  | "lgSellerIsMajor"
  | "lgOtherCorpHeld"
  | "lgBecomesMajor"
  | "lgMergerCounterpart";

interface Props {
  form: DeemedFormState;
  set: (patch: Partial<DeemedFormState>) => void;
}

function TriQuestion({
  form,
  set,
  field,
  testId,
  question,
  hint,
}: Props & { field: TriFormKey; testId: string; question: string; hint?: string }) {
  return (
    <div data-testid={testId}>
      <p className="mb-1 text-sm font-medium">{question}</p>
      <RadioCardGroup<Tri>
        name={testId}
        tone="emerald"
        layout="inline"
        value={form[field]}
        onChange={(v) => set({ [field]: v } as Partial<DeemedFormState>)}
        options={[
          { value: "yes", label: "예", testId: `${testId}-yes` },
          { value: "no", label: "아니오", testId: `${testId}-no` },
          { value: "unknown", label: "모름", testId: `${testId}-unknown` },
        ]}
      />
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function ListingRelationFields({ form, set }: Props) {
  const isMerger = form.lgEventType === "merger";
  const keys = listingFactKeysFromForm(form);
  const routeBasis = isMerger ? GIFT.MERGER_LISTING_GAIN_REQUIREMENT : GIFT.LISTING_GAIN_ROUTE;
  const fundDeadline =
    form.lgFundGiftDate && isRealIsoDate(form.lgFundGiftDate) ? fundGiftDeadline(form.lgFundGiftDate) : undefined;
  const routes = (["gift_from_major", "purchase_from_major", "fund_gift", "fund_gift_other_corp"] as const).filter(
    (r) => isMerger || r !== "fund_gift_other_corp",
  );
  const isFund = form.lgAcqRoute === "fund_gift" || form.lgAcqRoute === "fund_gift_other_corp";

  return (
    <div className="space-y-3" data-testid="lg-relation">
      <p className="text-xs text-muted-foreground">
        「최대주주등」은 최대주주·최대출자자 또는 특수관계인 주식을 합해 25% 이상 가진 주주입니다({GIFT.LISTING_GAIN} 1호·2호). 아래
        질문은 주식을 증여받거나 취득한 때의 관계로 답하세요({GIFT.LISTING_GAIN} 「최대주주등의 특수관계인이 … 증여받거나 취득한
        경우」). 평가 할증(§63③)의 최대주주 여부와는 따로 묻습니다.
      </p>

      <div>
        <p className="mb-1 text-sm font-medium">주식을 어떻게 증여받거나 취득했나요? ({routeBasis})</p>
        <RadioCardGroup
          name="lg-route"
          tone="emerald"
          value={form.lgAcqRoute}
          onChange={(v) => set({ lgAcqRoute: v })}
          options={routes.map((r) => ({ value: r, label: ROUTE_LABEL[r], testId: `lg-route-${r}` }))}
        />
      </div>

      {keys.includes("relatedToMajor") && (
        <TriQuestion
          form={form}
          set={set}
          field="lgRelatedToMajor"
          testId="lg-related"
          question="주식을 받은(취득한) 사람이 최대주주등의 특수관계인인가요?"
        />
      )}
      {keys.includes("sourceIsMajor") && (
        <TriQuestion
          form={form}
          set={set}
          field="lgSourceIsMajor"
          testId="lg-source-major"
          question={
            form.lgAcqRoute === "gift_from_major"
              ? "주식을 증여한 사람이 최대주주등인가요?"
              : form.lgAcqRoute === "purchase_from_major"
                ? "주식을 판 사람이 최대주주등인가요?"
                : "주식 취득 자금을 증여한 사람이 최대주주등인가요?"
          }
        />
      )}
      {keys.includes("fundGiftDate") && (
        <div>
          <label className="mb-1 block text-sm font-medium">자금을 증여받은 날</label>
          <DateInput value={form.lgFundGiftDate} onChange={(v) => set({ lgFundGiftDate: v })} data-testid="lg-fund-gift-date" />
          <p className="mt-1 text-xs text-muted-foreground">
            주식을 취득한 날부터 소급하여 3년 이내에 최대주주등으로부터 증여받은 재산이어야 합니다({GIFT.LISTING_GAIN_ROUTE} 2호 괄호)
            {fundDeadline && ` · 자금 증여일부터 3년이 되는 날 ${fundDeadline}까지 주식을 취득했어야 함`}
          </p>
        </div>
      )}
      {keys.includes("sellerIsMajor") && (
        <TriQuestion
          form={form}
          set={set}
          field="lgSellerIsMajor"
          testId="lg-seller-major"
          question="주식을 판 사람이 최대주주등인가요?"
          hint={`「예」면 최대주주등으로부터 유상으로 취득한 경우(${routeBasis} 1호)로 판정합니다`}
        />
      )}
      {keys.includes("otherCorpHeldByMajor") && (
        <TriQuestion
          form={form}
          set={set}
          field="lgOtherCorpHeld"
          testId="lg-other-corp-held"
          question="최대주주등이 그 다른 법인의 주식을 보유하고 있었나요?"
        />
      )}
      {keys.includes("becomesMajorOfOtherCorp") && (
        <TriQuestion
          form={form}
          set={set}
          field="lgBecomesMajor"
          testId="lg-becomes-major"
          question="취득으로 최대주주등과 그의 특수관계인이 보유한 주식을 합하여 그 다른 법인의 최대주주등이 되었나요?"
        />
      )}
      {keys.includes("mergerCounterpartRelated") && (
        <TriQuestion
          form={form}
          set={set}
          field="lgMergerCounterpart"
          testId="lg-merger-counterpart"
          question={`합병 상대가 특수관계에 있는 주권상장법인인가요? (${GIFT.MERGER_LISTING_GAIN_COUNTERPART})`}
          hint={
            "직전 사업연도 개시일부터 합병등기일까지 ① 취득자와 그 특수관계인이 최대주주등인 유가증권시장·코스닥시장 상장법인, 또는 ② 같은 기업집단 소속이거나 경영에 영향력을 행사하는 관계의 법인(상증령 §28①2호·3호)" +
            (form.giftDate && form.giftDate < "2017-02-07"
              ? " · 2017.2.7. 전 취득분은 ①의 문언이 「주권상장법인 또는 코스닥시장상장법인」"
              : "")
          }
        />
      )}
      {keys.includes("unfairMethodRecognized") && (
        <div data-testid="lg-unfair-method">
          <p className="mb-1 text-sm font-medium">
            거짓이나 그 밖의 부정한 방법으로 증여세를 감소시킨 것으로 인정되나요? ({GIFT.LISTING_GAIN_UNFAIR_METHOD}
            {isMerger ? ` — ${GIFT.MERGER_LISTING_GAIN_SETTLEMENT} 준용` : ""})
          </p>
          <RadioCardGroup<"" | "recognized" | "none">
            name="lg-unfair-method"
            tone="emerald"
            layout="inline"
            value={form.lgUnfairMethod}
            onChange={(v) => set({ lgUnfairMethod: v })}
            options={[
              { value: "none", label: "해당 없음", testId: "lg-unfair-method-none" },
              { value: "recognized", label: "인정됨", testId: "lg-unfair-method-recognized" },
            ]}
          />
          <p className="mt-1 text-xs text-muted-foreground">
            인정되면 특수관계인이 아닌 자 간의 증여에도 요건을 적용하고 5년 기간 제한을 두지 않습니다. 특수관계인의 5년 초과분과
            유상으로 취득한 주식에는 적용하지 않고 확인 필요로 표시합니다.
          </p>
        </div>
      )}
      {isFund && (
        <p className="text-xs text-muted-foreground">
          증여받은 재산으로 취득한 주식은 평가손실 환급의 비교 기준이 「그 증여받은 재산에 대한 증여세 과세가액」이라 이 계산기는
          환급을 보류하고 확인 필요로 표시합니다({GIFT.LISTING_GAIN_SETTLEMENT} 괄호).
        </p>
      )}
    </div>
  );
}
