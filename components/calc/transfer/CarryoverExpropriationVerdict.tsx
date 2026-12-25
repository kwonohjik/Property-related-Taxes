"use client";

/**
 * 이월과세 수용 배제(소득세법 §97의2②1호) 자동 판정 표시 — 읽기 전용.
 *
 * 엔진과 같은 leaf(`judgeCarryoverExpropriation`)로 고시일과 증여 등기접수일을 견준다. 고시일이 비어 판정할 수 없는 옛 이력만
 * 저장된 선택값으로 계산하고, 사용자가 그 값을 지울 수 있다.
 */
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Button } from "@/components/ui/button";
import { toOptionalDate } from "@/lib/api/date-coerce";
import { judgeCarryoverExpropriation } from "@/lib/tax-engine/carryover-expropriation-exclusion";
import type { CarryoverExpropriationView } from "./use-carryover-expropriation-fact";

const TITLE = "§97조의2 ② 1호 — 협의매수·수용";

interface Props {
  /** 양도원인이 협의매수·수용일 때만 있다 */
  expropriation: CarryoverExpropriationView | undefined;
  giftRegistryDate: string;
  transferDate: string;
  /** 옛 이력의 선택값 */
  legacyDeclared: boolean;
  onClearLegacy: () => void;
}

export function CarryoverExpropriationVerdict({ expropriation, giftRegistryDate, transferDate, legacyDeclared, onClearLegacy }: Props) {
  const gift = toOptionalDate(giftRegistryDate);
  const transfer = toOptionalDate(transferDate);
  const verdict =
    expropriation && gift && transfer
      ? judgeCarryoverExpropriation(
          {
            giftRegistryDate: gift,
            expropriation: { noticeDate: toOptionalDate(expropriation.noticeDate) },
            exclusionDeclared: { expropriationWithin2Years: legacyDeclared },
          },
          transfer,
        ).verdict
      : undefined;
  const noticeDateField = `${expropriation?.noticeDateOnFirstCard ? "첫 번째 자산의 " : ""}② 양도정보의 「공익수용·협의매수」`;
  const dates = `사업인정고시일 ${expropriation?.noticeDate} · 증여 등기접수일 ${giftRegistryDate}`;

  if (verdict === "excluded")
    return (
      <ToneCard tone="rose" title={`${TITLE} — 배제됨`}>
        <p className="text-caption" data-testid="carryover-expropriation-verdict">
          사업인정고시일부터 소급하여 2년 이전에 증여받아 이월과세를 적용하지 않습니다 ({dates}).
        </p>
      </ToneCard>
    );
  if (verdict === "within_two_years")
    return (
      <ToneCard tone="sky" title={`${TITLE} — 해당하지 않음`}>
        <p className="text-caption" data-testid="carryover-expropriation-verdict">
          증여받은 날이 사업인정고시일부터 소급하여 2년 안이라 이 배제는 적용하지 않습니다 ({dates}).
        </p>
      </ToneCard>
    );
  if (verdict === "undetermined")
    return (
      <ToneCard tone="amber" title={`${TITLE} — 판정하지 못함`}>
        <p className="text-caption" data-testid="carryover-expropriation-verdict">
          사업인정고시일을 입력하지 않아 판정하지 못했습니다. {noticeDateField}에서 고시일을 입력하세요. 비워 두면 이 배제를 적용하지 않고
          계산합니다 (확인 필요).
        </p>
      </ToneCard>
    );
  if (verdict === "legacy_declaration")
    return (
      <ToneCard tone="amber" title={`${TITLE} — 저장 당시 직접 선택으로 계산 중`}>
        <p className="text-caption" data-testid="carryover-expropriation-verdict">
          사업인정고시일이 없어 저장 당시 선택한 「② 1호 해당」으로 계산합니다. {noticeDateField}에서 고시일을 입력하면 날짜로 판정합니다 (확인 필요).
        </p>
        <Button type="button" variant="outline" size="sm" onClick={onClearLegacy}>
          저장된 선택 지우기
        </Button>
      </ToneCard>
    );
  return (
    <p className="text-caption text-muted-foreground" data-testid="carryover-expropriation-verdict">
      {TITLE}(사업인정고시일부터 소급하여 2년 이전에 증여받은 경우)는 양도 원인이 「공익수용·협의매수」일 때 사업인정고시일과 증여 등기접수일로 자동
      판정합니다.
    </p>
  );
}
