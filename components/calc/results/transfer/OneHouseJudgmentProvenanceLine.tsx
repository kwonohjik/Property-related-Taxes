"use client";

/**
 * 계산기 결과의 **출처 한 줄** — 판정 메뉴에서 넘겨받았음을 밝힌다 (P5-b-1)
 *
 * 계획서 §5.3 「출처 표시」 · §5.9 ①②.
 *
 * ## 🔑 **하나를 4종이 쓴다**
 *
 * 양도세 결과뷰는 단건·다건·겸용·일괄 **4종**이고 공유 헤더가 없다
 * (`feedback_transfer_result_view_is_not_one`). 문구를 4벌 쓰면 한쪽만 고쳐진다.
 * ⇒ 이 컴포넌트와 술어(`hasJudgmentProvenance`)를 4곳이 공유한다.
 *
 * ## 🔑 props는 **`formData`에서 온다** — `TransferTaxResult` 경유가 아니다
 *
 * 4종의 유일한 공통 콘텐츠 지점(`DetailedCalculationStatementCard`)은 3종이 **어댑터
 * 화이트리스트**로 객체를 새로 만들어 넘겨 새 필드를 **침묵 strip**한다
 * (`aggregateToFilingResult` · `mixedUseToFilingResult` — `feedback_explicit_prop_mapping_strip`).
 * 엔진 결과에 출처를 실으면 단건만 뜨고 나머지 3종은 빈 값이 된다.
 *
 * ## 🔑 `PrintSection` **밖**에 둔다
 *
 * 출처는 「이 세액이 어떤 사실에 근거하는가」라 선택 출력과 무관하게 **항상 인쇄**되어야 한다.
 * `DisclaimerBanner`가 4종 전건에서 같은 자리에 같은 이유로 놓여 있다.
 */
import { useEffect, useState } from "react";
import { OpenSourceJudgmentLink } from "@/components/calc/transfer/OpenSourceJudgmentLink";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { kstDateOfIso } from "@/lib/utils/kst-date";
import {
  calcVerdictDiffers,
  detectJudgmentProvenance,
  hasJudgmentProvenance,
  type CalcExemptionSlice,
  type JudgmentProvenance,
} from "@/lib/calc/one-house-judgment-provenance";
import type { TransferFormData } from "@/lib/stores/calc-wizard-form.types";

type FormSlice = Pick<
  TransferFormData,
  "sourceJudgmentId" | "sourceJudgmentInputHash" | "importedOneHouseFacts" | "sourceJudgmentMenu"
>;

/** 상태별 문구 — 화면이 **아는 것만** 말한다. 모르면 모른다고 한다. */
function describe(p: JudgmentProvenance, menu: FormSlice["sourceJudgmentMenu"]): { tone: "sky" | "amber"; body: React.ReactNode } {
  if (p.state === "source_changed") {
    return {
      tone: "amber",
      body: (
        <>
          <b>원본 판정이 그 뒤에 바뀌었습니다.</b> 아래 세액은 <b>넘겨받을 당시의 사실</b>로 계산한
          것입니다. 바뀐 판정을 반영하려면 판정 메뉴에서 다시 「이 결과로 세액 계산」을 누르세요.
        </>
      ),
    };
  }
  // PR-13b — 다주택 중과 메뉴는 판정을 저장하지 않아(D4) 원본 기록이 없는 것이 정상이다 — 경고가 아니다.
  if (p.state === "unknown" && menu === "surcharge") {
    return {
      tone: "sky",
      body: (
        <>
          <b>다주택 중과 판정 메뉴</b>에서 넘겨받은 사실로 계산했습니다. 그 메뉴는 판정을 저장하지 않아 원본 판정과 대조하지
          않습니다 — 계산기는 같은 계산 방식으로 다시 판정하므로, 이 화면의 계산 결과가 지금 입력의 결론입니다.
        </>
      ),
    };
  }
  if (p.state === "unknown") {
    return {
      tone: "amber",
      body: (
        <>
          {/* 2026-11 리뷰 D-32 — 원인을 하나로 단정하지 않는다(저장 전 전달 · 다주택 중과 메뉴 전달(판정을 저장하지 않는다) · 원본 삭제 · 조회 실패 · 이전 세션). */}
          원본 판정이 그 뒤에 바뀌었는지 <b>확인할 수 없습니다</b> — 대조할 원본 판정 기록이 없습니다(판정을
          저장하기 전에 넘겼거나, 다주택 중과 판정 메뉴에서 넘겼거나, 원본 판정을 지웠거나, 이전 세션에서 넘어온
          값일 수 있습니다). 확실히 하려면 1세대1주택 비과세 판정 메뉴에서 다시 판정해 넘겨 주세요.
        </>
      ),
    };
  }
  return {
    tone: "sky",
    body: (
      <>
        판정 메뉴에서 넘겨받은 사실로 계산했습니다. 계산기는 판정 결과를 복사하지 않고{" "}
        <b>같은 계산 방식으로 다시 판정</b>하므로, 이 화면에서 양도일·양도가액·보유 주택 목록을 바꾸면 판정도 그에
        맞게 바뀝니다. 아래 「넘겨받을 당시 판정 결과」는 그 변경을 반영하지 않습니다
        {p.record?.menuOnlyFacts.length ? "." : " — 지금 결론은 이 화면의 계산 결과를 보세요."}
      </>
    ),
  };
}

/**
 * @param form 결과뷰가 이미 들고 있는 계산기 폼. 없으면 렌더하지 않는다.
 * @param label 다건처럼 여러 자산을 한 화면에 그릴 때 어느 자산인지 밝힌다.
 */
export function OneHouseJudgmentProvenanceLine({
  form,
  label,
  calcExemption,
}: {
  form: FormSlice | null | undefined;
  label?: string;
  /** PR-13b — 이 화면 계산 결과의 비과세 축. 넘겨받을 당시 판정 결과와 다르면 배지를 단다(없으면 대조하지 않는다). */
  calcExemption?: CalcExemptionSlice;
}) {
  /**
   * 🔑 **지역 state다** — store에 넣지 않는다. 파생값을 persist되는 store에 넣으면
   *    `partialize`가 sessionStorage에 싣고 자동저장 `inputData`를 타고 **이력 record에까지**
   *    저장된다(`feedback_computation_meta_discarded` 형제 함정 · 다건 합산 선례).
   */
  const [prov, setProv] = useState<JudgmentProvenance | null>(null);
  const id = form?.sourceJudgmentId;
  const baseline = form?.sourceJudgmentInputHash;
  const imported = !!form?.importedOneHouseFacts;

  /**
   * 🔑 **setState는 전부 Promise 콜백 안에서** 부른다 — effect 본문에서 동기로 부르면
   *    cascading render가 되고 `react-hooks/set-state-in-effect`가 막는다.
   *    근거가 없으면 `detectJudgmentProvenance`가 `null`을 돌려주므로 리셋도 같은 경로로 간다
   *    (`PriorGiftHistoryModal`이 같은 규약을 쓴다).
   */
  useEffect(() => {
    let alive = true;
    void detectJudgmentProvenance({
      sourceJudgmentId: id,
      sourceJudgmentInputHash: baseline,
      // 🔑 술어가 이 값을 본다 — 전달 사실은 있는데 id만 없는 경합 경로를 살린다.
      importedOneHouseFacts: imported ? ({} as never) : undefined,
    }).then((p) => {
      if (alive) setProv(p);
    });
    return () => {
      alive = false;
    };
  }, [id, baseline, imported]);

  // 🔑 술어는 공용이다 — 뷰마다 조건을 따로 쓰면 「단건엔 뜨는데 겸용엔 안 뜨는」 상태가 생긴다.
  if (!hasJudgmentProvenance(form)) return null;
  /*
   * record를 아직 못 읽었거나(로딩) 지워졌으면 **아무 말도 하지 않는다**.
   * 「출처를 찾을 수 없습니다」를 띄우면 로딩 한 프레임마다 그 문구가 깜빡인다.
   */
  if (!prov) return null;

  const menu = form?.sourceJudgmentMenu;
  const { tone, body } = describe(prov, menu);
  const rec = prov.record;
  // N-18 — 원본이 바뀌었으면 `rec`의 결론은 넘겨받은 결론이 아니다. 라벨을 가르고 대조하지 않는다(카드 본문이 다시 넘기기를 안내한다).
  const sourceChanged = prov.state === "source_changed";
  // 비거주자 등 판정 메뉴에만 있는 사실 — 계산기는 이 사실을 모르므로 계산기 결론을 「지금 결론」이라 하지 않는다. 원본이 바뀌었으면 넘길 때의 사실이 아니다.
  const menuOnlyFacts = rec && !sourceChanged ? rec.menuOnlyFacts : [];
  const differs = rec && !sourceChanged ? calcVerdictDiffers(rec.verdictLabel, calcExemption) : undefined;
  const title = label
    ? `출처 — ${label}`
    : menu === "surcharge"
      ? "출처 — 다주택 중과 판정"
      : menu === "one_house"
        ? "출처 — 1세대1주택 비과세 판정"
        : "출처 — 판정 메뉴에서 넘겨받은 사실";
  return (
    <div data-testid="one-house-judgment-provenance">
      <ToneCard tone={differs || menuOnlyFacts.length > 0 ? "amber" : tone} title={title}>
        <p className="text-sm leading-relaxed">{body}</p>
        {/*
          🔑 원본 record를 못 찾았으면 **판정 내용을 말하지 않는다.** 없는 값을 자리표시자로
             채우면 화면이 「판정 결과: —」처럼 알고 있는 척한다.
        */}
        {rec && (
          <p className="text-caption text-muted-foreground">
            판정 대상 양도(예정)일 <b className="font-mono tabular-nums">{rec.judgedFor}</b>
            {/* D-31 최소안 — 계산기에서 고쳐 결론이 바뀌어도 이 값은 원본 record의 결론이다(대조 배지는 PR-13b). */}
            {sourceChanged ? " · 바뀐 뒤 원본 판정 결과 " : " · 넘겨받을 당시 판정 결과 "}
            <b data-testid="provenance-verdict">{rec.verdictLabel}</b>
            {" · 저장 "}
            <span className="font-mono tabular-nums">{kstDateOfIso(rec.updatedAt)}</span>{" "}
            {/* I-14 — 원본 판정을 이력 재개로 연다(다건 화면에서는 링크가 스스로 숨는다) */}
            <OpenSourceJudgmentLink />
          </p>
        )}
        {/* 넘어오지 않는 사실이 있으면 결론이 같아도 알린다 — 장기보유특별공제·세율에도 닿을 수 있다 */}
        {menuOnlyFacts.length > 0 && (
          <p className="text-sm" data-testid="provenance-menu-only-facts">
            <b>계산에 반영되지 않은 사실</b> — 판정 메뉴에서 넣은 「{menuOnlyFacts.join("」·「")}」은(는) 계산기로 넘어오지 않습니다. 이 계산은 그 사실이
            없는 것으로 보고 한 것이니 세액은 따로 확인하세요.
          </p>
        )}
        {/* PR-13b(계획서 OH-18 「판정 결과와 다름」) — 넘긴 뒤 계산기에서 명부·양도일 등을 고쳐 결론이 바뀐 경우 */}
        {differs && (
          <p className="text-sm" data-testid="provenance-verdict-differs">
            <b>판정 결과와 다름</b> — 이 화면의 계산 결론이 넘겨받을 당시 판정 결과(「{rec?.verdictLabel}」)와 다릅니다.{" "}
            {menuOnlyFacts.length > 0
              ? "위 사실이 빠졌거나 넘긴 뒤 바뀐 입력(양도일·보유 주택 목록 등) 때문일 수 있습니다."
              : "넘긴 뒤 바뀐 입력(양도일·보유 주택 목록 등) 때문일 수 있습니다. 계산기 결론이 지금 입력의 결론입니다."}
          </p>
        )}
      </ToneCard>
    </div>
  );
}
