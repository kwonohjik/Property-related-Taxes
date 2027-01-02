"use client";

/**
 * 부담부증여 — 10년 이내 사전증여 동적 리스트 입력 (Phase 3 후속, 2026-05-12)
 *
 * 책임:
 *   - 상증법 §47② 합산 + §58 기납부세액공제 입력
 *   - 동일 증여자(직계존속이면 그 배우자 포함 — §47② 괄호) → 동일 수증자. 배우자 회차는 사망일·만료·할증세액 칸으로 엔진과 같은 규칙
 *   - 다른 사람의 증여(조부모 등 §53 같은 공제 구분)는 표시하면 증여일·가액만 받아 순차 공제에만 쓴다
 *   - 행 추가·삭제·필드 수정 (useEffect → store 미러링 금지, onChange 직결)
 *
 * 800줄 정책: BurdenedGiftBlock.tsx에서 분리하여 단일 책임 컴포넌트로 유지.
 */

import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { CurrencyInput } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { bgRoundMarriageBirthRequired } from "@/lib/calc/transfer-bg-round-marriage-birth";
import { parseAmount } from "@/lib/calc/number-parse";
import { bgR6PriorInputDates } from "@/lib/calc/transfer-bg-r6-gate";
import { bgR6InfoFromAsset } from "@/lib/calc/transfer-bg-prior-gifts";
import { bgPriorRowContext } from "@/lib/calc/transfer-bg-prior-gifts";
import { isOtherDonorRow } from "@/lib/calc/transfer-bg-prior-gifts";
import { ToggleCard } from "@/components/calc/inputs/ToggleCard";
import { GIFT } from "@/lib/tax-engine/legal-codes";
import { latestMinorGiftDate } from "@/lib/tax-engine/gift-prior-round-rules";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  /** 양도일 = 증여일 — 그 회차 혼인·출산 공제액 칸의 표시·필수 판정 기준(미입력이면 필수 판정을 하지 않는다) */
  transferDate?: string;
}

type OtherDonorKind = "parent" | "grandparent" | "descendant" | "relative";

/** 이번 증여자에 따라 「다른 사람」이 누구인지 — 배우자 증여에는 이 칸이 없다 */
function otherDonorKind(asset: Pick<AssetForm, "bgDonorRelation" | "bgIsGenerationSkip">): OtherDonorKind {
  if (asset.bgDonorRelation === "lineal_descendant") return "descendant";
  if (asset.bgDonorRelation === "other_relative") return "relative";
  return asset.bgIsGenerationSkip ? "grandparent" : "parent";
}

const OTHER_DONOR_TAIL = "합산하지 않고, 앞 사전증여가 그때 받은 공제를 계산하는 데만 씁니다. 10년 안의 증여면 그때 받은 공제를 「10년 내 기사용 증여재산공제 합계」에도 더하세요.";
const OTHER_DONOR_DESCRIPTION: Record<OtherDonorKind, string> = {
  parent: `조부모가 한 증여면 켜세요(부와 모는 한 사람으로 봅니다). ${OTHER_DONOR_TAIL}`,
  grandparent: `부모나 다른 쪽 조부모가 한 증여면 켜세요(조부와 조모는 한 사람으로 봅니다). ${OTHER_DONOR_TAIL}`,
  descendant: `다른 자녀·손자녀가 한 증여면 켜세요. ${OTHER_DONOR_TAIL}`,
  relative: `다른 친족이 한 증여면 켜세요. ${OTHER_DONOR_TAIL}`,
};

export function BurdenedGiftPriorGiftsBlock({ asset, onChange, transferDate }: Props) {
  const rows = asset.bgPriorGifts ?? [];
  // §58 R-6 — 「그 회차 납부세액공제」·「그 회차 증여세 과세가액」 칸을 여는 증여일(⑧·⑫와 같은 판정 — 증여세 마법사와 같다)
  const r6Dates = bgR6PriorInputDates(transferDate, bgR6InfoFromAsset(asset));
  // 행 칸 조건 — ④·⑧과 같은 판정(세대생략 → 할증세액 · 직계존속 → 배우자 사망일)
  const rowCtx = bgPriorRowContext(asset);
  // 어느 증여 때 미성년이었으면 그 전 증여 때도 미성년이다 — 엔진(`withEarlierMinorRows`)과 같은 기준으로 칸 대신 결과를 보인다
  const minorUntil = latestMinorGiftDate(rows);
  const minorByLater = (r: (typeof rows)[number]) =>
    minorUntil !== undefined && r.doneeWasMinorAtGift !== true && r.giftDate !== "" && r.giftDate <= minorUntil;

  function addRow() {
    onChange({
      bgPriorGifts: [
        ...rows,
        { giftDate: "", giftAmount: "", giftTaxPaid: "", computedTax: "", giftTaxBase: "" },
      ],
    });
  }

  function removeRow(idx: number) {
    onChange({
      bgPriorGifts: rows.filter((_, i) => i !== idx),
    });
  }

  function updateRow(idx: number, patch: Partial<(typeof rows)[number]>) {
    onChange({
      bgPriorGifts: rows.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    });
  }

  return (
    <div className="rounded-lg border border-violet-200 bg-violet-50/40 p-3 space-y-2 dark:bg-violet-950/40">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-violet-200 text-micro font-bold text-violet-800 select-none">
            §47
          </span>
          <p className="text-xs font-semibold text-violet-800 dark:text-violet-200">
            사전증여 (상증법 §47② 합산·§58 기납부세액공제)
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <LawArticleModal legalBasis="상속세및증여세법 §47 ②" label="상증법 §47②" />
            <LawArticleModal legalBasis="상속세및증여세법 §58" label="상증법 §58" />
          </div>
        </div>
        <button
          type="button"
          onClick={addRow}
          className="text-xs font-semibold text-violet-700 hover:text-violet-900 px-2 py-1 rounded border border-violet-300 bg-white dark:bg-gray-900 dark:text-violet-300"
        >
          + 사전증여 추가
        </button>
      </div>
      <p className="text-caption text-violet-700 dark:text-violet-300">
        동일 증여자가 동일 수증자에게 10년 이내 한 증여재산을 합산하여 누진세율 적용(§47②).
        증여자가 직계존속이면 <strong>그 배우자(부·모, 조부·조모)에게서 받은 증여도 넣으세요</strong> — 같은 사람으로 합산합니다.
        배우자가 이번 증여 전에 사망했으면 그 회차도 넣고 사망일을 표시하세요.
        §58 기납부세액공제(이중과세 방지) 적용을 위해 <strong>당시 산출세액·과세표준</strong> 입력 필수 —
        {/* 🔴 종전 「미입력 시 합산 누진만 적용되고 공제가 누락됩니다」는 사실과 **반대**였다(R16).
              ⑧ `transfer-tax-validate-bg.ts:306-313`이 유효한 사전증여 행에 대해 두 값을
              요구하며 **계산을 차단**한다. 안내가 「진행은 된다」고 말하면 사용자는 차단 사유를
              엉뚱한 곳에서 찾는다(`feedback_blocked_message_is_not_missing_input_path`). */}
        미입력 시 <strong>계산이 차단됩니다</strong>. 행이 필요 없으면 삭제하세요.
        10년이 지났어도 그 뒤 회차가 합산한 증여(그 회차 과세표준에 들어 있는 증여)는 지우지 마세요 — 납부세액공제 계산에 씁니다.
        {rowCtx.otherDonor && (
          <>
            {" "}이번 증여자와 다른 사람(같은 공제 구분)에게서 받은 증여도 이번 증여나 위 사전증여 전 10년 안이면 넣고 표시하세요({GIFT.GIFT_DEDUCTION}).
          </>
        )}{" "}
        다만 인수한 채무가 증여가액 이상이면(여러 물건을 함께 증여하면 전체 합계로 비교) 증여받은 재산이 없어 여기 입력한 사전증여를 검사하지도 쓰지도 않습니다({GIFT.ASSUMED_DEBT_IS_TRANSFER}).
      </p>

      {rows.length === 0 ? (
        <p className="text-xs text-violet-700 italic dark:text-violet-400">
          사전증여 없음 (해당 없을 시 비워두세요)
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((row, idx) => {
            const other = isOtherDonorRow(row, rowCtx); // 다른 사람의 증여 — 증여일·가액만 받는다
            return (
            <div
              key={idx}
              className="rounded-md border border-violet-200 bg-white dark:bg-gray-900 p-2 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-caption font-semibold text-violet-800 dark:text-violet-200">
                  사전증여 #{idx + 1}
                </p>
                <button
                  type="button"
                  onClick={() => removeRow(idx)}
                  className="text-caption text-rose-700 hover:text-rose-900 px-1.5 py-0.5 rounded border border-rose-200 dark:text-rose-300"
                >
                  삭제
                </button>
              </div>
              {rowCtx.otherDonor && (
                <ToggleCard
                  tone="violet"
                  title="이번 증여자와 다른 사람의 증여"
                  description={OTHER_DONOR_DESCRIPTION[otherDonorKind(asset)]}
                  checked={other}
                  onCheckedChange={(v) => updateRow(idx, { fromOtherDonor: v ? true : undefined })}
                  data-testid={`bg-prior-other-donor-toggle-${idx}`}
                />
              )}
              {rowCtx.adultAscendant && (minorByLater(row) ? (
                <p className="text-caption text-violet-800 dark:text-violet-300" data-testid={`bg-prior-minor-decided-${idx}`}>
                  수증자가 {minorUntil} 증여 때 미성년이므로 이 증여 때도 미성년으로 계산합니다.
                </p>
              ) : (
                <ToggleCard
                  tone="violet"
                  title="그 증여 때 수증자가 미성년"
                  description={`직계존속 공제 한도가 성년보다 작았던 증여입니다(${GIFT.GIFT_DEDUCTION}).`}
                  checked={row.doneeWasMinorAtGift === true}
                  onCheckedChange={(v) => updateRow(idx, { doneeWasMinorAtGift: v ? true : undefined })}
                  data-testid={`bg-prior-minor-toggle-${idx}`}
                />
              ))}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">증여일</p>
                  <DateInput
                    value={row.giftDate} data-field={`bgPriorGifts.${idx}.giftDate`}
                    onChange={(v) => updateRow(idx, { giftDate: v })}
                  />
                </div>
                <div>
                  <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">
                    당시 증여재산가액
                  </p>
                  <CurrencyInput
                    label=""
                    hideUnit
                    value={row.giftAmount} data-field={`bgPriorGifts.${idx}.giftAmount`}
                    onChange={(v) => updateRow(idx, { giftAmount: v })}
                  />
                </div>
                {!other && (
                  <div>
                    <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">
                      당시 납부 증여세액
                    </p>
                    <CurrencyInput
                      label=""
                      hideUnit
                      value={row.giftTaxPaid}
                      onChange={(v) => updateRow(idx, { giftTaxPaid: v })}
                    />
                  </div>
                )}
              </div>
              {!other && (<>
              {/* §58 Phase A 안분 필수 — 당시 산출세액·과세표준 (PR3) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 rounded-md border border-violet-200 bg-violet-50/60 p-1.5 dark:bg-violet-950/40">
                <div>
                  <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">
                    당시 산출세액 (§58 공제)
                  </p>
                  <CurrencyInput
                    label=""
                    hideUnit
                    value={row.computedTax ?? ""} data-field={`bgPriorGifts.${idx}.computedTax`}
                    onChange={(v) => updateRow(idx, { computedTax: v })}
                  />
                </div>
                <div>
                  <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">
                    당시 과세표준 (§58 한도)
                  </p>
                  <CurrencyInput
                    label=""
                    hideUnit
                    value={row.giftTaxBase ?? ""} data-field={`bgPriorGifts.${idx}.giftTaxBase`}
                    onChange={(v) => updateRow(idx, { giftTaxBase: v })}
                  />
                </div>
              </div>
              {/* §58 R-6 — 겹쳐 쌓이지 않는 합산의 합산 회차(재산세과-602)·역산 공제가 한도보다 작은 탈락 회차에서만 연다 */}
              {r6Dates.roundCreditDates.includes(row.giftDate) && (
                <div className="rounded-md border border-violet-200 bg-violet-50/60 p-1.5 dark:bg-violet-950/40">
                  <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">그 회차 납부세액공제 (§58) *</p>
                  <CurrencyInput
                    label=""
                    hideUnit
                    value={row.roundPriorTaxCredit ?? ""}
                    data-field={`bgPriorGifts.${idx}.roundPriorTaxCredit`}
                    data-testid={`bg-prior-round-tax-credit-${idx}`}
                    onChange={(v) => updateRow(idx, { roundPriorTaxCredit: v })}
                  />
                  <p className="mt-0.5 text-caption text-violet-700 dark:text-violet-300">
                    그 회차 신고서·결정 내역에서 앞 회차 증여세로 공제받은 금액입니다. 앞 회차를 합산하지 않았으면 0을 입력하세요.
                  </p>
                </div>
              )}
              {r6Dates.taxableValueDates.includes(row.giftDate) && (
                <div className="rounded-md border border-violet-200 bg-violet-50/60 p-1.5 dark:bg-violet-950/40">
                  <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">그 회차 증여세 과세가액 *</p>
                  <CurrencyInput
                    label=""
                    hideUnit
                    value={row.roundGiftTaxableValue ?? ""}
                    data-field={`bgPriorGifts.${idx}.roundGiftTaxableValue`}
                    data-testid={`bg-prior-round-taxable-value-${idx}`}
                    onChange={(v) => updateRow(idx, { roundGiftTaxableValue: v })}
                  />
                  <p className="mt-0.5 text-caption text-violet-700 dark:text-violet-300">
                    그 회차 신고서·결정 내역의 증여세 과세가액(앞 회차 가산액 포함)입니다. 증여자가 대신 낸 증여세가 더해져 있으면 그대로 입력하고, 증여재산가액에도 그 금액을 더해 입력하세요.
                  </p>
                </div>
              )}
              {/* §57 — 세대생략이면 그 회차 할증세액(상증령 §46의3② 「종전에 납부한 할증과세액」 — 이번 할증에서 뺀다) */}
              {rowCtx.isGenerationSkip && (
                <div className="rounded-md border border-violet-200 bg-violet-50/60 p-1.5 dark:bg-violet-950/40">
                  <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">당시 세대생략 할증세액 (§57) *</p>
                  <CurrencyInput
                    label=""
                    hideUnit
                    value={row.surcharge ?? ""}
                    data-field={`bgPriorGifts.${idx}.surcharge`}
                    data-testid={`bg-prior-surcharge-${idx}`}
                    onChange={(v) => updateRow(idx, { surcharge: v })}
                  />
                  <p className="mt-0.5 text-caption text-violet-700 dark:text-violet-300">
                    그 회차 신고서의 세대생략 할증세액입니다. 할증이 없었으면 0을 입력하세요.
                  </p>
                </div>
              )}
              {/* 직계존속의 배우자 회차 — 이번 증여 전 사망이면 §47② 합산 제외·§58 곱셈 안분(재산-58·서일46014-11750). 증여세 마법사와 같은 엔진 경로 */}
              {rowCtx.ascendant && (
                <ToggleCard
                  tone="rose"
                  title="이 회차 증여자가 이번 증여 전 사망"
                  description="이번 증여자의 배우자가 한 증여이고, 그 배우자가 이번 증여일 전에 사망했으면 켜세요. 합산에서 빠지고 납부세액공제는 생존자 몫으로 나눕니다."
                  checked={row.donorDeceasedDate !== undefined}
                  onCheckedChange={(v) => updateRow(idx, { donorDeceasedDate: v ? "" : undefined })}
                  data-testid={`bg-prior-deceased-toggle-${idx}`}
                >
                  <div className="space-y-1">
                    <p className="text-micro text-rose-700 dark:text-rose-300">증여자 사망일 *</p>
                    <DateInput
                      value={row.donorDeceasedDate ?? ""}
                      data-field={`bgPriorGifts.${idx}.donorDeceasedDate`}
                      onChange={(v) => updateRow(idx, { donorDeceasedDate: v })}
                    />
                  </div>
                </ToggleCard>
              )}
              {/* §58① 단서 — 부과제척기간 만료 회차(그 세액은 공제에서 빼고 합산은 유지). 증여세 마법사와 같은 칸·같은 문구 */}
              <ToggleCard
                tone="amber"
                title="증여세 부과제척기간 만료 (납부세액공제 제외)"
                description={`이 회차 증여세가 부과되지 않은 채 부과제척기간(국기법 §26의2④ — 10년, 무신고·부정행위·거짓·누락신고 15년)이 지났으면 켜세요. ${GIFT.PRIOR_TAX_CREDIT_PROVISO}에 따라 이 회차 세액은 납부세액공제에서 빼고 합산은 그대로 합니다. 이미 신고·결정된 회차는 해당하지 않습니다.`}
                checked={row.giftTaxTimeBarred === true}
                onCheckedChange={(v) => updateRow(idx, { giftTaxTimeBarred: v ? true : undefined })}
                data-testid={`bg-prior-time-barred-toggle-${idx}`}
              />
              {/* 부표 3 ⑨ — 그 회차 혼인·출산 공제액(§53의2). 이번 증여에 합산되는 2024.1.1. 이후 회차에서만 필수, 값이 남은 행은 지울 수 있게 보인다 */}
              {(() => {
                const required = bgRoundMarriageBirthRequired(row, transferDate, asset.bgDonorRelation);
                if (!required && parseAmount(row.roundMarriageBirthDeduction) <= 0) return null; // 쓰이지 않는 행은 값이 남았을 때만 보인다(지울 수 있게)
                return (
                  <div className="rounded-md border border-violet-200 bg-violet-50/60 p-1.5 dark:bg-violet-950/40">
                    <p className="text-micro text-violet-700 mb-0.5 dark:text-violet-300">
                      그 회차 혼인·출산 공제액 (§53의2 · 부표 3 ⑨){required ? " *" : ""}
                    </p>
                    <CurrencyInput
                      label=""
                      hideUnit
                      value={row.roundMarriageBirthDeduction ?? ""}
                      data-field={`bgPriorGifts.${idx}.roundMarriageBirthDeduction`}
                      onChange={(v) => updateRow(idx, { roundMarriageBirthDeduction: v })}
                    />
                    <p className="mt-0.5 text-caption text-violet-700 dark:text-violet-300">
                      그 회차 신고서에서 실제 공제받은 혼인·출산 공제액(혼인과 출산을 합친 값)입니다. 없으면 0을 입력하세요.
                      {required
                        ? " 이번 증여에 합산되는 회차라 비워 둘 수 없습니다."
                        : " 이 회차는 이번 증여에서 쓰이지 않으니 값을 지워 주세요."}
                    </p>
                  </div>
                );
              })()}
              </>)}
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
