"use client";

/**
 * HouseEntrySecondHomeCompareBlock — 세컨드홈 비교 전용 칸 (SR1225-44 · 사용자 결정 17)
 *
 * 영 §167의3①12호 다목 2)·라목 2) 괄호 「해당 주택 취득 전에 조합원입주권 또는 분양권을 보유한 경우에는 … 통해 공급하는 주택」 —
 * 인구감소지역·관심지역 세컨드홈 후보보다 나중에 완공·취득한 주택이라도 그 권리를 후보 취득 전부터 가졌다면 「취득 전에 보유한 주택」이다.
 *
 * 🔑 §155① 경위 질문(`HouseEntryNewHouseOriginBlock`)이 닫힌 행(양도 주택보다 먼저 취득한 행) 중 세컨드홈 후보보다 나중에 취득한 행에만 연다
 *    (`secondHomeCompareQuestionOpen` — ④와 같은 술어). §155① 경위 칸(`acquisitionOrigin` · `rightAcquisitionDate`)과 값을 나누지 않는다.
 * 🔑 「모름」·미답은 유효한 답이다 — 특례를 유지하고 확인 필요를 알린다(결정 Q-24 (가)). ⑧은 이 칸으로 계산을 막지 않는다.
 * 🔑 상가·토지를 출자한 원조합원은 따로 묻는다(A3F-2) — 관리처분계획 인가일을 권리 보유 시작으로 본 해석을 확인하지 못해, 열린 경위 칸
 *    (`original_member_non_house`)과 같이 인가일로 비교하되 결론을 가를 때 확인 필요를 함께 낸다.
 * 🔴 미러링을 하지 않는다 — 답을 바꾸면 권리 취득일을 onChange에서 함께 비운다(useEffect 아님).
 */
import { RadioCardGroup } from "@/components/calc/inputs/RadioCardGroup";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { DateInput } from "@/components/ui/date-input";
import { MULTI_HOUSE } from "@/lib/tax-engine/legal-codes";
import type { HouseEntry } from "@/lib/stores/calc-wizard-store";

interface Props {
  house: HouseEntry;
  onUpdate: (patch: Partial<HouseEntry>) => void;
}

type Origin = NonNullable<HouseEntry["secondHomeCompareRightOrigin"]>;

export function HouseEntrySecondHomeCompareBlock({ house, onUpdate }: Props) {
  return (
    <ToneCard tone="rose" sectionNum="세컨드홈 비교" bodyClassName="space-y-2.5" title="이 주택을 분양권·조합원입주권으로 취득했습니까">
      <p className="text-micro text-muted-foreground" data-testid="house-row-second-home-compare-intro">
        인구감소지역·관심지역 세컨드홈 후보보다 나중에 취득한 주택입니다. 분양권·조합원입주권으로 취득해 완공된 주택이면 그 권리를 가진 날부터 이 주택을
        보유한 것으로 보고 세컨드홈 후보와 비교합니다({MULTI_HOUSE.SECOND_HOME_PRIOR_HOLDING_BASIS}). 다주택 중과 주택 수 판정에만 쓰입니다.
      </p>
      <RadioCardGroup
        name={`secondHomeCompareRightOrigin-${house.id}`}
        data-testid="house-row-second-home-compare"
        tone="rose"
        layout="stack"
        options={[
          { value: "general", label: "일반 취득 — 매매·상속·증여·신축 등", testId: "house-row-second-home-compare-general" },
          {
            value: "right",
            label: "분양권·조합원입주권으로 취득해 완공된 주택(기존주택을 재건축한 주택 포함)",
            testId: "house-row-second-home-compare-right",
          },
          {
            value: "member_non_house",
            label: "상가·토지를 출자한 원조합원으로 받은 주택",
            testId: "house-row-second-home-compare-member-non-house",
          },
          {
            value: "unknown",
            label: "모름",
            description: "세컨드홈 특례를 그대로 두고, 결론을 가를 때 확인 필요를 알립니다.",
            testId: "house-row-second-home-compare-unknown",
          },
        ]}
        value={house.secondHomeCompareRightOrigin ?? ""}
        onChange={(v) => onUpdate({ secondHomeCompareRightOrigin: v as Origin, secondHomeCompareRightDate: undefined })}
      />
      {house.secondHomeCompareRightOrigin === "right" && (
        <div className="space-y-1.5">
          <label className="text-sm font-medium">권리(분양권·조합원입주권) 취득일</label>
          <DateInput
            data-testid="house-row-second-home-compare-date"
            value={house.secondHomeCompareRightDate ?? ""}
            onChange={(v) => onUpdate({ secondHomeCompareRightDate: v || undefined })}
          />
          <p className="text-xs text-muted-foreground">
            분양권은 청약 당첨일(선착순 분양은 동·호 지정 후 계약일), 승계 조합원입주권은 승계취득일, 기존주택을 출자한 원조합원과 기존주택을 재건축한 주택은 기존주택
            취득일입니다. 비우거나 이 주택 취득일보다 늦으면 확인 필요로 알립니다.
          </p>
        </div>
      )}
      {house.secondHomeCompareRightOrigin === "member_non_house" && (
        <div className="space-y-1.5">
          <label className="text-sm font-medium">관리처분계획 인가일</label>
          <DateInput
            data-testid="house-row-second-home-compare-date"
            value={house.secondHomeCompareRightDate ?? ""}
            onChange={(v) => onUpdate({ secondHomeCompareRightDate: v || undefined })}
          />
          <p className="text-xs text-muted-foreground">
            상가·토지를 출자한 원조합원은 관리처분계획 인가일로 비교합니다. 인가일을 권리 보유 시작으로 본 해석은 확인하지 못해, 인가일이 세컨드홈 후보 취득일보다
            늦거나 비어 있으면 특례를 그대로 두고 확인 필요로 알립니다.
          </p>
        </div>
      )}
    </ToneCard>
  );
}
