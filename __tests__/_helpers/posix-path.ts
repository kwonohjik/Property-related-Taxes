/**
 * 경로 구분자를 `/`로 통일한다 — Windows의 `path.join`·`path.relative`는 `\`를 돌려준다.
 * 소스를 훑는 테스트는 저장소 상대 경로를 `lib/…` 표기와 비교하므로, 경로를 모을 때 한 번 거친다.
 */
export const toPosix = (p: string): string => p.replaceAll("\\", "/");
