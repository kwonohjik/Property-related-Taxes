"use client";

/**
 * 1990.8.30. 전 취득 토지 — 「취득시 토지 공시지가」(㎡당) 칸 옆 「§164④ 환산 계산」 모달. 두 곳에서 쓴다:
 *
 * - 「건물(토지 제외)」 두 칸 경로(`CompanionAcqStdPriceSection`) — 합계는 `CompanionAssetsSection.updateAsset`의
 *   `withBuildingStdTotals`가 다시 쓴다(클릭 이벤트 · useEffect 미러링 아님).
 * - 별개 취득의 토지 파트 카드(`LandBuildingSplitSection.PartAcqStdPrice`) — 기준일은 **토지 취득일**이다.
 *
 * 그 시기에는 개별공시지가가 없어 칸의 「공시지가 조회」가 「없음」이 된다. 앱에 있는 §164④ 계산기
 * (`Pre1990LandValuationInput`)를 모달로 띄우고 「적용」이 **㎡당 가액 하나**를 칸에 쓴다.
 *
 * - 등급 입력값은 이 컴포넌트의 상태에만 있다(사용자 결정 Q-1 a — 자산 `pre1990*` 필드에 쓰지 않는다).
 * - `onCalculatedPrice`를 넘기지 않는다 — 계산기의 자동 입력 effect가 돌지 않는다.
 *
 * 계획서: docs/00-pm/building-land-sec164-button.plan.md · building-std-land-only-other-paths.plan.md PR-4
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Pre1990LandValuationInput, type Pre1990FormSlice } from "@/components/calc/inputs/Pre1990LandValuationInput";
import { parseDecimal } from "@/components/calc/inputs/DecimalInput";
import { sec164PerSqmFromSlice } from "@/lib/calc/building-land-sec164";
import { calcLandStdPriceAtAcq } from "@/lib/calc/transfer-tax-split-acq-mode";

const EMPTY: Pre1990FormSlice = {
  pre1990Enabled: true,
  pre1990PricePerSqm_1990: "",
  pre1990PricePerSqm_atTransfer: "",
  pre1990Grade_current: "",
  pre1990Grade_prev: "",
  pre1990Grade_atAcq: "",
  pre1990GradeMode: "number",
};

export function LandSec164PerSqmButton(props: {
  /** testid 접두 — 두 칸 경로 `bundled-land-sec164` · 파트 카드 `split-land-sec164`(`-open`·`-apply`·`-preview`). */
  testIdPrefix: string;
  /** 토지분에 곱하는 면적 — 칸과 같은 면적(일부양도면 양도분). */
  area: string | undefined;
  acquisitionDate: string | undefined;
  transferDate: string | undefined;
  jibun: string | undefined;
  onApply: (pricePerSqm: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [slice, setSlice] = useState<Pre1990FormSlice>(EMPTY);
  const areaNum = parseDecimal(props.area ?? "");
  const perSqm = sec164PerSqmFromSlice(slice, props.acquisitionDate, props.transferDate, areaNum);
  const landStd = perSqm != null ? calcLandStdPriceAtAcq(perSqm, areaNum) : null;

  return (
    <>
      <div className="flex justify-end">
        <Button type="button" variant="modalLauncher" size="sm" data-testid={`${props.testIdPrefix}-open`} onClick={() => setOpen(true)}>
          §164④ 환산 계산
        </Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-[min(48rem,calc(100%-2rem))] w-full">
          <DialogHeader>
            <DialogTitle>취득시 토지 공시지가 — §164④ 환산</DialogTitle>
          </DialogHeader>
          <Pre1990LandValuationInput
            alwaysOpen
            form={slice}
            onChange={(patch) => setSlice((s) => ({ ...s, ...patch }))}
            acquisitionArea={props.area}
            jibun={props.jibun}
            acquisitionDate={props.acquisitionDate}
            transferDate={props.transferDate}
          />
          <DialogFooter className="items-center">
            <p className="mr-auto text-sm" data-testid={`${props.testIdPrefix}-preview`}>
              {perSqm != null ? (
                <>
                  ㎡당 가액 <span className="font-mono tabular-nums">{perSqm.toLocaleString("ko-KR")}</span>원
                  {landStd != null && (
                    <>
                      {" "}· 토지분 <span className="font-mono tabular-nums">{landStd.toLocaleString("ko-KR")}</span>원
                    </>
                  )}
                </>
              ) : (
                <span className="text-muted-foreground">1990.1.1. 기준 개별공시지가와 등급 3칸을 모두 넣으면 계산됩니다.</span>
              )}
            </p>
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
              취소
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={perSqm == null}
              data-testid={`${props.testIdPrefix}-apply`}
              onClick={() => {
                if (perSqm == null) return;
                props.onApply(String(perSqm));
                setOpen(false);
              }}
            >
              적용
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
