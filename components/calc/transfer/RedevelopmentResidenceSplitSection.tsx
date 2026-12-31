"use client";

/**
 * RedevelopmentResidenceSplitSection — 재개발 1세대1주택 거주월수 분리 입력
 *
 * 분리 사유: RedevelopmentBlock 800줄 정책 (사례 46 추가 대비, 2026-05-14).
 * 시행령 §154⑧ (거주기간 통산) + 사전법령해석재산 2020-386 (청산금분 신축거주만).
 * 가시성: 1세대1주택 + householdHousingCount === 1 일 때만 노출.
 *
 * 정책 준수:
 *  - useEffect → store 미러링 금지 → buildResidencePatch 단일 패치
 */

import { redevSplitResidenceMonths } from "@/lib/stores/calc-wizard-asset-residence";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import { parseAmount } from "@/components/calc/inputs/CurrencyInput";
import { DateInput } from "@/components/ui/date-input";
import { LawArticleModal } from "@/components/ui/law-article-modal";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { useMemo } from "react";
import { highValueThresholdForDisplay } from "@/lib/calc/high-value-threshold-display";
import { landContributedOriginalApt } from "@/lib/calc/redev-field-scope";
import { houseContributedOriginalApt } from "@/lib/calc/redev-field-scope";
import { isReceiveOnlyFiling } from "@/lib/calc/redev-field-scope";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  isOneHouseSingle?: boolean;
  /** 양도일 — 안내 카드의 고가주택 기준금액(6억·9억·12억)을 고른다 (OH-65) */
  transferDate?: string;
}

/**
 * 청산금 수령분 단독 신고의 비과세 안내 — 엔진 `applySettlementExemption`과 같은 기준을 말한다.
 * 비과세는 「비과세 보유 요건」을 충족으로 선언했을 때만이고, 고가 여부는 양도가액(청산금)이 아니라 권리가액(물건 전체)으로 본다.
 */
function receiveOnlyGuidance(asset: AssetForm, highValueThreshold: number, hv: string) {
  if (asset.redevExemptionEligibleAtApproval !== "yes") {
    return {
      tone: "amber" as const,
      title: "청산금 수령분 전액 과세",
      body: "위 “비과세 보유 요건”을 “충족으로 선언”하지 않아 청산금 수령분 양도차익 전체가 과세대상입니다.",
    };
  }
  const rightsValue = parseAmount(asset.redevRightsValue || "");
  if (rightsValue <= 0) {
    return {
      tone: "sky" as const,
      title: `권리가액 미입력, ${hv} 초과 여부 판정 불가`,
      body: `청산금 수령분의 고가주택 여부는 청산금이 아니라 권리가액으로 판정합니다. 권리가액을 입력하세요.`,
    };
  }
  if (rightsValue <= highValueThreshold) {
    return {
      tone: "emerald" as const,
      title: `권리가액 ${hv} 이하 — 청산금 수령분 비과세`,
      body: `권리가액이 ${hv}원 이하이므로 청산금 수령분 양도차익이 비과세 대상입니다 (1세대1주택 충족 시).`,
    };
  }
  return {
    tone: "sky" as const,
    title: `권리가액 ${hv} 초과 — 청산금 수령분 일부 과세`,
    body: `청산금 수령분의 고가주택 여부는 청산금이 아니라 권리가액으로 판정합니다. 양도차익 중 권리가액에서 ${hv}원을 넘는 금액이 차지하는 비율만큼만 과세대상입니다 (1세대1주택 충족 시).`,
  };
}

export function RedevelopmentResidenceSplitSection({ asset, onChange, isOneHouseSingle, transferDate }: Props) {
  const { amount: highValueThreshold, label: hv } = highValueThresholdForDisplay(transferDate);
  const shouldHide = isOneHouseSingle === false;
  /** #12 — 토지만 출자한 원조합원은 멸실된 주택이 없어 통산할 종전주택 거주가 없다(엔진·④가 신축 거주만 읽는다). */
  const landContributed = landContributedOriginalApt(asset);
  /** 증여받은 종전주택으로 원조합원이 된 경우 — 증여 전 거주는 이 칸이 아니라 「증여자와의 세대 관계」 카드에서 받는다(⑧·⑫가 입주일 < 증여일을 막는다). */
  const giftedPriorHouse = (asset.acquisitionCause === "gift" || asset.acquisitionCause === "carryover_gift") && houseContributedOriginalApt(asset);
  const householdCard = asset.acquisitionCause === "carryover_gift" ? "이월과세 카드" : "「증여자와의 세대 관계」 카드";

  const saleGuidance = useMemo(() => {
    const tp = parseAmount(asset.actualSalePrice || "");
    const prior = landContributed ? 0 : parseInt((asset.redevPriorHouseResidenceMonths || "0").replace(/,/g, ""), 10) || 0;
    const newM = parseInt((asset.redevNewHouseResidenceMonths || "0").replace(/,/g, ""), 10) || 0;
    const isHighValue = tp > highValueThreshold;

    /**
     * 🔴 **양도가액이 0이면 「12억 이하」가 아니라 「판정 불가」다** (2026-09-07 UI 리뷰).
     *
     * `asset.actualSalePrice`는 지분 분할 모드와 안분(bundled) 모드에서 **입력칸 자체가
     * 렌더되지 않는다**(`CompanionSaleModeBlock.tsx` — 지분은 자동산정 카드만, 안분은
     * 기준시가 블록만 낸다). 그 모드에서 `tp`는 항상 0이라 `isHighValue`가 영원히 false가
     * 되어, 실제 양도가액이 30억이어도 초록 카드로 **「전체 양도차익이 비과세 대상」이라고
     * 단정**했다. 같은 파일군의 `RedevelopmentRightExemptionSection`은 반대로
     * **초과일 때만** 안내를 띄워 이 함정을 피하고 있었다.
     */
    if (tp <= 0) {
      return {
        tone: "sky" as const,
        title: `C-1 — 양도가액 미입력, ${hv} 초과 여부 판정 불가`,
        body: `이 모드에서는 자산-수준 양도가액을 입력하지 않으므로(지분 분할·안분 모드) ${hv} 초과 여부를 여기서 판정할 수 없습니다. 아래 거주개월 입력은 ${hv} 초과 시에만 세액에 반영되며, 최종 판정은 계산 시 자동으로 수행합니다.`,
      };
    }

    if (!isHighValue) {
      return {
        tone: "emerald" as const,
        title: `C-2 — ${hv} 이하 전액 비과세`,
        body: `양도가액이 ${hv}원 이하이므로 전체 양도차익이 비과세 대상입니다 (1세대1주택 충족 시).`,
      };
    }
    const exceedsExisting = prior + newM >= 24;
    const exceedsNew = newM >= 24;
    if (exceedsExisting && exceedsNew) {
      return {
        tone: "sky" as const,
        title: `C-3 — ${hv} 초과 + 분할 장기보유특별공제 모두 표2 적용`,
        body: landContributed
          ? "기존건물분과 청산금분 모두 표2(보유+거주) 적용. 토지만 출자한 조합원은 신축주택 거주월수만 산정됩니다."
          : "기존건물분과 청산금분 모두 표2(보유+거주) 적용. 거주월수 귀속은 분리되어 산정됩니다 (기존: 종전+신축 통산 / 청산금분: 신축만).",
      };
    }
    if (exceedsExisting && !exceedsNew) {
      return {
        tone: "violet" as const,
        title: "C-4 — 사전법령해석재산 2020-386 적용",
        body: "기존건물분은 표2(보유+거주), 청산금납부분은 표1(보유만, 30% 캡)이 적용됩니다. 신축주택에서 2년 이상 거주하지 못한 경우 청산금분은 §95② 본문 표1 강등.",
      };
    }
    return {
      tone: "amber" as const,
      title: "C-5 — 거주 2년 미충족 (두 분기 모두 표1)",
      body: `${landContributed ? "신축주택" : "종전+신축 통산"} 거주월수가 24개월 미만이면 표2(80% 캡) 진입 조건 미충족. 기존건물분·청산금분 모두 §95② 본문 표1(30% 캡) 적용.`,
    };
  }, [asset.actualSalePrice, asset.redevPriorHouseResidenceMonths, asset.redevNewHouseResidenceMonths, landContributed, highValueThreshold, hv]);

  const guidance = isReceiveOnlyFiling(asset) ? receiveOnlyGuidance(asset, highValueThreshold, hv) : saleGuidance;

  if (shouldHide) return null;

  return (
    <ToneCard tone="emerald" sectionNum="6" title={`거주개월 분리 입력 (1세대1주택 + ${hv} 초과 시)`}>
      <p className="text-caption text-emerald-800 leading-relaxed dark:text-emerald-200">
        <LawArticleModal legalBasis="소득세법 시행령 §154⑧" label="시행령 §154⑧" />
        {" "}—{" "}
        {landContributed
          ? "토지만 출자한 조합원은 멸실된 주택이 없어 통산할 종전주택 거주기간이 없습니다. 사용승인일 이후 신축주택 거주기간만 입력합니다."
          : "재개발·재건축 거주기간은 종전주택과 신축주택을 통산합니다."}
        {" "}
        사전법령해석재산 2020-386 — 청산금납부분 장기보유특별공제 표2 진입은 신축주택 거주 2년 이상이 필요합니다.
      </p>

      {!landContributed && (
      <ResidencePeriodGroup
        label="종전주택 거주기간"
        hint={
          giftedPriorHouse
            ? `증여받은 날~관리처분(또는 그 이후 철거) 사이의 실거주 입주일·퇴거일을 입력합니다. 증여받기 전 증여자와 같은 세대로 거주한 기간은 ${householdCard}의 증여 전 동일세대 거주기간에 입력합니다 — 두 칸에 같은 기간을 넣으면 두 번 셉니다.`
            : "종전주택 취득일~관리처분(또는 그 이후 철거) 사이의 실거주 입주일·퇴거일을 입력하면 개월수가 자동 산정됩니다 (§154⑧ 통산 산식의 종전주택 분)."
        }
        startValue={asset.redevPriorResidenceStartDate}
        endValue={asset.redevPriorResidenceEndDate}
        monthsValue={asset.redevPriorHouseResidenceMonths}
        fieldStart="redevPriorResidenceStartDate"
        fieldEnd="redevPriorResidenceEndDate"
        onChangeStart={(v) => onChange(buildResidencePatch("prior", v, asset.redevPriorResidenceEndDate))}
        onChangeEnd={(v) => onChange(buildResidencePatch("prior", asset.redevPriorResidenceStartDate, v))}
      />
      )}

      <ResidencePeriodGroup
        label="신축주택 거주기간"
        hint="준공검사일(사용승인일)~양도일 사이 신축아파트 실거주 입주일·퇴거일을 입력하면 개월수가 자동 산정됩니다 (해석례 2020-386 — 청산금분 표2 진입 조건)."
        startValue={asset.redevNewResidenceStartDate}
        endValue={asset.redevNewResidenceEndDate}
        monthsValue={asset.redevNewHouseResidenceMonths}
        fieldStart="redevNewResidenceStartDate"
        fieldEnd="redevNewResidenceEndDate"
        onChangeStart={(v) => onChange(buildResidencePatch("new", v, asset.redevNewResidenceEndDate))}
        onChangeEnd={(v) => onChange(buildResidencePatch("new", asset.redevNewResidenceStartDate, v))}
      />

      <div
        className={`rounded-lg border p-3 text-xs leading-relaxed ${
          guidance.tone === "emerald"
            ? "border-emerald-300 bg-emerald-100/60 text-emerald-900 dark:text-emerald-200 dark:bg-emerald-900/40"
            : guidance.tone === "sky"
              ? "border-sky-300 bg-sky-100/60 text-sky-900 dark:text-sky-200 dark:bg-sky-900/40"
              : guidance.tone === "violet"
                ? "border-violet-300 bg-violet-100/60 text-violet-900 dark:text-violet-200 dark:bg-violet-900/40"
                : "border-amber-300 bg-amber-100/60 text-amber-900 dark:text-amber-200 dark:bg-amber-900/40"
        }`}
      >
        <p className="font-semibold mb-1">{guidance.title}</p>
        <p>{guidance.body}</p>
      </div>
    </ToneCard>
  );
}

/**
 * 입주일·퇴거일 → 거주 개월 — 정본 셈(초일 산입, `residenceIntervalMonths`)과 같은 leaf다(D-45). 종전 인라인 식은 첫날을 빼
 * 2022-03-10~2024-03-09를 23개월로 저장했다(Step4 구간 입력은 24) — §154① 거주요건·표2가 뒤집혔다.
 */
function computeResidenceMonths(start: string, end: string): number | undefined {
  if (!start || !end || start > end) return undefined;
  return redevSplitResidenceMonths(start, end, undefined);
}

function buildResidencePatch(which: "prior" | "new", start: string, end: string): Partial<AssetForm> {
  const months = computeResidenceMonths(start, end);
  const monthsStr = months !== undefined ? String(months) : "";
  if (which === "prior") {
    return {
      redevPriorResidenceStartDate: start,
      redevPriorResidenceEndDate: end,
      redevPriorHouseResidenceMonths: monthsStr,
    };
  }
  return {
    redevNewResidenceStartDate: start,
    redevNewResidenceEndDate: end,
    redevNewHouseResidenceMonths: monthsStr,
  };
}

function ResidencePeriodGroup({
  label,
  hint,
  startValue,
  endValue,
  monthsValue,
  onChangeStart,
  onChangeEnd,
  fieldStart,
  fieldEnd,
}: {
  label: string;
  hint: string;
  startValue: string;
  endValue: string;
  monthsValue: string;
  onChangeStart: (v: string) => void;
  onChangeEnd: (v: string) => void;
  /** 검증 오류 → 입력칸 이동 앵커 */
  fieldStart: string;
  fieldEnd: string;
}) {
  const previewMonths = useMemo(() => computeResidenceMonths(startValue, endValue), [startValue, endValue]);
  const hasError = useMemo(() => {
    if (!startValue || !endValue) return false;
    const s = new Date(startValue);
    const e = new Date(endValue);
    if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return false;
    return s.getTime() > e.getTime();
  }, [startValue, endValue]);

  const displayMonths =
    previewMonths !== undefined
      ? previewMonths
      : monthsValue
        ? parseInt(monthsValue.replace(/,/g, ""), 10)
        : undefined;

  return (
    <div className="rounded-md border border-emerald-200 bg-white/60 dark:bg-white/5 p-3 space-y-2">
      <div className="flex flex-col gap-0.5">
        <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">{label}</p>
        <p className="text-caption text-emerald-700 dark:text-emerald-300">{hint}</p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
        <FieldCard label="입주일" field={fieldStart}>
          <DateInput value={startValue} onChange={onChangeStart} />
        </FieldCard>
        <FieldCard label="퇴거일" field={fieldEnd}>
          <DateInput value={endValue} onChange={onChangeEnd} />
        </FieldCard>
      </div>
      <div
        className={`rounded-md border p-2 text-caption ${
          hasError
            ? "border-rose-300 bg-rose-50 text-rose-800"
            : "border-emerald-200 bg-emerald-100/60 text-emerald-900 dark:text-emerald-200 dark:bg-emerald-900/40"
        }`}
      >
        {hasError ? (
          <p>입주일이 퇴거일보다 이후입니다. 날짜를 확인하세요.</p>
        ) : displayMonths !== undefined ? (
          <p>
            자동 산정 거주개월수: <span className="font-semibold font-mono">{displayMonths}</span> 개월
          </p>
        ) : (
          <p className="text-emerald-700 dark:text-emerald-300">입주일과 퇴거일을 모두 입력하면 거주개월수가 자동 산정됩니다.</p>
        )}
      </div>
    </div>
  );
}
