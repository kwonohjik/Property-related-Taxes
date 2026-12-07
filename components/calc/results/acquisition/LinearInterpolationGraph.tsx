"use client";

/**
 * LinearInterpolationGraph — 주택 6~9억 선형보간 세율 시각화
 *
 * 취득가액이 6억~9억 구간일 때 적용 세율을 그래프로 표시.
 * SVG 진행 바 + 산식 풀이 + 결과값 highlight.
 *
 * 표시 세율은 엔진 결과(appliedRate prop)를 단일 진실로 사용 —
 * UI 자체 선형보간 산식 재구현 금지 (구간 경계 상수는 legal-codes import).
 */

import { ACQUISITION_CONST } from "@/lib/tax-engine/legal-codes";
import { Frac } from "@/components/calc/results/shared/FormulaParts";

interface Props {
  /** 세율 판정 가액 — 지분 취득이면 전체 주택 가액(엔진 `housingShareRateBasis`) */
  acquisitionValue: number;
  appliedRate: number;
  /** 지분 취득 — 라벨을 「전체 주택 가액」으로 (지방세법 §11①8호 후단) */
  isShareBasis?: boolean;
}

function formatKRW(v: number): string {
  return (v / 100_000_000).toFixed(2).replace(/\.?0+$/, "") + "억";
}

export function LinearInterpolationGraph({ acquisitionValue, appliedRate, isShareBasis }: Props) {
  const valueLabel = isShareBasis ? "전체 주택 가액" : "취득가액";
  const MIN = ACQUISITION_CONST.HOUSING_BRACKET_LOW;   // 6억
  const MAX = ACQUISITION_CONST.HOUSING_BRACKET_HIGH;  // 9억

  // 0~1 진행률 (클램핑)
  const progress = Math.max(0, Math.min(1, (acquisitionValue - MIN) / (MAX - MIN)));

  // SVG 레이아웃 상수
  const W = 320;
  const H = 80;
  const PAD_L = 32;
  const PAD_R = 32;
  const BAR_Y = 48;
  const BAR_H = 8;
  const TRACK_W = W - PAD_L - PAD_R;
  const dotX = PAD_L + TRACK_W * progress;
  const dotY = BAR_Y + BAR_H / 2;

  // 산식 풀이용 — 최종 세율은 엔진 appliedRate, 중간항은 산식 입력값의 산술 표시
  const ratePercent = (appliedRate * 100).toFixed(5).replace(/\.?0+$/, "");
  // 취득가액 × 2 ÷ 3억 (산식의 괄호 안 첫 항)
  const numeratorStr = (acquisitionValue * 2 / 300_000_000).toFixed(5).replace(/\.?0+$/, "");
  // (첫 항 − 3) = 세율 × 100 — 엔진 반올림 값과 일치하도록 appliedRate에서 도출
  const bracketStr = (appliedRate * 100).toFixed(5).replace(/\.?0+$/, "");

  return (
    <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
      <p className="text-xs font-semibold text-muted-foreground">
        6~9억 선형보간 구간 세율 시각화
      </p>

      {/* 그래프 */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        aria-label={`${valueLabel} ${formatKRW(acquisitionValue)} 기준 적용 세율 ${ratePercent}%`}
      >
        {/* 트랙 배경 */}
        <rect
          x={PAD_L}
          y={BAR_Y}
          width={TRACK_W}
          height={BAR_H}
          rx={BAR_H / 2}
          className="fill-muted"
        />

        {/* 채워진 진행 바 */}
        <rect
          x={PAD_L}
          y={BAR_Y}
          width={TRACK_W * progress}
          height={BAR_H}
          rx={BAR_H / 2}
          className="fill-violet-400"
        />

        {/* 점 (현재 위치) */}
        <circle
          cx={dotX}
          cy={dotY}
          r={7}
          className="fill-violet-600 stroke-white stroke-2"
        />

        {/* 좌측 라벨: 6억 / 1% */}
        <text x={PAD_L} y={BAR_Y - 8} className="fill-muted-foreground text-micro" fontSize={10} textAnchor="middle">
          6억
        </text>
        <text x={PAD_L} y={H - 4} className="fill-muted-foreground" fontSize={9} textAnchor="middle">
          1%
        </text>

        {/* 우측 라벨: 9억 / 3% */}
        <text x={W - PAD_R} y={BAR_Y - 8} className="fill-muted-foreground" fontSize={10} textAnchor="middle">
          9억
        </text>
        <text x={W - PAD_R} y={H - 4} className="fill-muted-foreground" fontSize={9} textAnchor="middle">
          3%
        </text>

        {/* 현재값 라벨 (점 위) */}
        <text
          x={dotX}
          y={BAR_Y - 10}
          fontSize={10}
          textAnchor={progress < 0.2 ? "start" : progress > 0.8 ? "end" : "middle"}
          className="fill-violet-700 font-bold"
          fontWeight="600"
        >
          {formatKRW(acquisitionValue)}
        </text>
      </svg>

      {/* 세율 결과 highlight */}
      <div className="flex items-center justify-between rounded-md bg-violet-50/70 border border-violet-200 px-3 py-2 dark:bg-violet-950/40">
        <span className="text-xs text-violet-700 dark:text-violet-300">
          {valueLabel} {(acquisitionValue / 100_000_000).toLocaleString("ko-KR")}억 원 적용 세율
        </span>
        <span className="text-sm font-bold text-violet-800 dark:text-violet-200">
          {ratePercent}%
        </span>
      </div>

      {/* 산식 풀이 */}
      <div className="text-caption text-muted-foreground space-y-0.5 font-mono bg-muted/30 rounded p-2">
        <p>
          세율 ={" "}
          <Frac
            top={
              <>
                <Frac top={`${valueLabel} × 2`} bottom="3억" /> − 3
              </>
            }
            bottom="100"
          />
        </p>
        <p>
          = <Frac top={`${numeratorStr} − 3`} bottom="100" /> ={" "}
          <Frac top={bracketStr} bottom="100" />
        </p>
        <p className="font-semibold text-foreground">
          = {ratePercent}% (소수점 이하 다섯째 자리에서 반올림해 넷째 자리까지)
        </p>
      </div>

      {/* 경계값 안내 */}
      <p className="text-micro text-muted-foreground">
        6억 정확히 → 1%, 9억 정확히 → 3% (경계값 직접 매핑, 보간 미적용)
      </p>
    </div>
  );
}
