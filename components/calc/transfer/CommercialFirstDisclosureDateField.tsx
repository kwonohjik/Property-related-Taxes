"use client";

/**
 * CommercialFirstDisclosureDateField — 이 자산의 기준시가 **최초 고시일** 칸 (영 §164⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한」 · 리뷰 2026-11 G-12 (b)).
 *
 * store 필드 `cbFirstDisclosureDate` 하나를 환산 블록(`CommercialBuildingBlock`)·상속·증여 섹션(`CommercialInheritanceStdPriceSection`)이 같이 쓴다 —
 * 표시·④·⑧은 모두 `lib/calc/commercial-first-disclosure.ts`의 같은 함수를 읽는다(3중 패턴). 비면 **미입력**이다 — 2005로 대신 채우지 않는다.
 * 파생값을 store에 쓰지 않는다(useEffect → store 미러링 금지) — onChange가 patch를 직접 만든다.
 *
 * `mode`
 *  · "estimated"   — 양도 환산(pre_disclosure) 경로. 필수. 부적격(범위 · 취득일 이후)이면 ⑧과 같은 문구로 경고.
 *  · "inheritance" — 상속·증여 §163⑨2호. 선택. 이 날짜 **전** 상속·증여가 §164⑥ 대상(엄격 `<`) — 형식·범위만 본다.
 */

import { DateInput } from "@/components/ui/date-input";
import { FieldCard } from "@/components/calc/inputs/FieldCard";
import type { AssetForm } from "@/lib/stores/calc-wizard-store";
import {
  commercialFirstDisclosureIssue,
  commercialFirstDisclosureMessage,
  commercialInheritanceFirstDisclosureIssue,
} from "@/lib/calc/commercial-first-disclosure";

interface Props {
  asset: AssetForm;
  onChange: (patch: Partial<AssetForm>) => void;
  transferDate?: string;
  mode: "estimated" | "inheritance";
}

export function CommercialFirstDisclosureDateField({ asset, onChange, transferDate, mode }: Props) {
  const estimated = mode === "estimated";
  // 미입력은 경고하지 않는다 — 입력 필요 안내는 hint가 하고, 차단은 ⑧이 한다(계산 시도 전 빨간 경고로 데려가지 않는다).
  const issue = estimated
    ? commercialFirstDisclosureIssue(asset, transferDate)
    : commercialInheritanceFirstDisclosureIssue(asset, transferDate);
  const warning = issue && issue !== "missing" ? commercialFirstDisclosureMessage(issue) : null;
  return (
    <div className="space-y-1" data-testid={`cb-first-disclosure-${mode}`}>
      <FieldCard
        label={estimated ? "이 자산의 기준시가 최초 고시일" : "이 상가의 기준시가 최초 고시일 (선택)"}
        field="cbFirstDisclosureDate"
        required={estimated}
        stacked
        hint={
          estimated
            ? "영 §164⑥ 「해당 자산에 대하여 국세청장이 최초로 고시한 기준시가」가 고시된 날입니다. 호별 고시가 조회가 이 호의 첫 고시분을 찾으면 채워 줍니다. 아래 최초고시 시점의 호별 고시가·개별공시지가·건물 기준시가는 모두 이 날짜 기준 값입니다."
            : "이 상가의 기준시가가 상속개시일·증여일 뒤에 처음 고시됐다면 그 날짜를 입력하세요(영 §164⑥). 입력한 날짜 전에 상속·증여받은 상가는 §164⑥ 취득당시 기준시가를 입력해 상증법 평가액과 비교합니다. 비워 두면 2005.1.1. 전 상속·증여만 대상입니다."
        }
      >
        <DateInput value={asset.cbFirstDisclosureDate ?? ""} onChange={(v) => onChange({ cbFirstDisclosureDate: v })} />
      </FieldCard>
      {warning && (
        <p
          data-testid="cb-first-disclosure-warning"
          className="rounded-md border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-2.5 py-1.5 text-xs text-rose-700 dark:text-rose-300"
        >
          {warning}
        </p>
      )}
    </div>
  );
}
