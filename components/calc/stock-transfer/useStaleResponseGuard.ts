import { useEffect, useRef } from "react";

export const STALE_RESPONSE_MESSAGE =
  "조회하는 동안 종목이나 날짜가 바뀌어 결과를 쓰지 않았습니다. 다시 조회하세요.";

/**
 * 키움 조회 응답이 지금 화면의 입력에 대한 것인가.
 * 조회 시작 때 `start()`로 받은 함수가 응답 시점에 "stale"(입력이 바뀜)·"gone"(버튼이 사라짐)을 가린다.
 * 버튼이 사라져도 요청은 살아 있고 `onFill`은 store를 직접 고치므로, 그대로 쓰면 옛 종목·옛 날짜의 종가가 들어간다.
 */
export function useStaleResponseGuard(key: string) {
  const aliveRef = useRef(true);
  const keyRef = useRef(key);
  useEffect(() => {
    keyRef.current = key;
  }, [key]);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  return () => {
    const started = keyRef.current;
    return (): "fresh" | "stale" | "gone" =>
      !aliveRef.current ? "gone" : keyRef.current === started ? "fresh" : "stale";
  };
}
