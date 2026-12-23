"use client";

/**
 * §164⑦ 산식 괄호 단서(§164⑧ 준용) 카드 — 재개발·일반 주택 공용. 전기 자료가 없으면 안내 + 계산 버튼, 있으면 적용 내역 + 「다시 계산」.
 * 판정과 저장 칸은 호출부가 정한다(`RedevSec164_8ProvisoCard` · `PhdSec164_8ProvisoCard`).
 */
import type { ComponentProps } from "react";
import type { Sec164_8AppliedDetail } from "@/lib/tax-engine/sec164-7-proviso";
import { ToneCard } from "@/components/calc/shared/ToneCard";
import { Sec164_7ProvisoModal } from "./Sec164_7ProvisoModal";

type ModalProps = ComponentProps<typeof Sec164_7ProvisoModal>;

interface Props {
  /** 준용이 적용된 내역. 없으면 `message`를 안내한다. */
  applied: Sec164_8AppliedDetail | null;
  message: string;
  /** 저장된 전기 자료의 기준(취득일·최초공시일·지번)이 지금과 같은가 */
  sameBasis: boolean;
  /** 저장된 전기 자료 — 기준이 바뀌었으면 모달에 다시 띄우지 않는다 */
  saved: ModalProps["initial"];
  /** 검증 오류 이동 앵커 */
  field: string;
  testIdPrefix: string;
  /** 계산 모달 — 없으면 버튼을 그리지 않는다(토지·건물 취득일이 다른 주택) */
  modal?: Omit<ModalProps, "buttonLabel" | "initial">;
}

const fmt = (n: number) => Math.floor(n).toLocaleString("ko-KR");
const NUM = "font-mono tabular-nums whitespace-nowrap";

export function Sec164_8ProvisoCard({ applied, message, sameBasis, saved, field, testIdPrefix, modal }: Props) {
  const hasSaved = !!(saved.landPricePerSqm || saved.buildingStdPrice || saved.adjustMonths);
  return (
    <ToneCard tone="amber" title={applied ? "§164⑧ 준용 — 전기 기준시가로 산정했습니다" : undefined}>
      {applied ? (
        <p className="text-xs" data-testid={`${testIdPrefix}-proviso-applied`}>
          전기 합계 기준시가 <span className={NUM}>{fmt(applied.priorSum)}</span> (토지{" "}
          <span className={NUM}>{fmt(applied.priorLandPricePerSqm)}</span>원/㎡ · 건물{" "}
          <span className={NUM}>{fmt(applied.priorBuildingStdPrice)}</span>) · 보유월수 {applied.holdingMonths} · 조정월수{" "}
          {applied.adjustMonths}
        </p>
      ) : (
        <p className="text-xs" data-testid={`${testIdPrefix}-same-sum-notice`}>
          {message}
        </p>
      )}
      {!applied && modal && !sameBasis && hasSaved && (
        <p className="text-xs font-medium" data-testid={`${testIdPrefix}-proviso-stale`}>
          취득일·최초공시일·소재지가 바뀌어 앞서 적용한 전기 자료를 쓰지 않습니다. 다시 계산하세요.
        </p>
      )}
      {/* 검증 오류 이동 앵커 — 채울 칸이 모달 안에 있어 버튼으로 보낸다. */}
      <div data-field={field}>
        {modal && (
          <Sec164_7ProvisoModal
            {...modal}
            buttonLabel={applied ? "다시 계산" : "§164⑧ 준용 가액 계산"}
            initial={sameBasis ? saved : { landPricePerSqm: "", buildingStdPrice: "", adjustMonths: "" }}
          />
        )}
      </div>
    </ToneCard>
  );
}
