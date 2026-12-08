"use client";

import { useState } from "react";

/**
 * 계산 결과를 **그 결과를 낸 입력**에 묶어 둔다 — 입력이 바뀌면 이전 결과를 보여주지 않는다.
 *
 * 보조 계산기(공익법인 가산세·공익법인/영농/가업 사후관리)는 결과를 계산 버튼에서만 채우고
 * 지우지 않아, 계산 뒤 입력을 고치면 고치기 전 금액이 화면·인쇄물에 그대로 남았다(RO2612
 * r2-aux-results-04). 입력 setter 수십 개를 감싸는 대신, 계산 시점의 입력 스냅샷(JSON)을 결과와
 * 함께 저장하고 렌더 때 현재 입력과 비교한다 — effect·store 미러링 없이 렌더 중 파생만 한다.
 * 입력을 원래 값으로 되돌리면 그 입력의 결과이므로 다시 보인다.
 *
 * @param inputs 엔진 입력을 만드는 **모든** 화면 상태(펼침 토글 같은 표시 전용 상태는 제외)
 */
export function useInputBoundResult<T>(inputs: readonly unknown[]): [T | null, (result: T) => void] {
  const key = JSON.stringify(inputs);
  const [saved, setSaved] = useState<{ key: string; result: T } | null>(null);
  const result = saved !== null && saved.key === key ? saved.result : null;
  const setResult = (next: T) => setSaved({ key, result: next });
  return [result, setResult];
}
