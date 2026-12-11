#!/usr/bin/env bash
# PR 변경 파일 경로로 CI에서 돌릴 job 범위를 판정한다(.github/workflows/ci.yml `scope` job).
#
# 출력(stdout, $GITHUB_OUTPUT 형식) 네 줄:
#   vitest=full|skip            → test 4샤드를 돌릴지
#   e2e=full|specs|skip         → E2E 12샤드 / 바뀐 spec만 job 하나 / 생략
#   e2e_specs=<공백 구분 목록>   → e2e=specs일 때 돌릴 spec
#   check=run|skip              → typecheck + lint job을 돌릴지 — skip은 문서만 바뀐 PR뿐이다
#
# 왜: 무료 플랜 동시 job 상한이 20인데 PR 1건이 17 job이라, PR 두 건이 겹치면 뒤 PR이
#     최대 33분 대기한다(2026-12-04~06 성공 run 25회 중 13회). 그런데 PR의 약 29%는 앱 코드 없이
#     `__tests__/`·`e2e/`만 바꾼다 — 그 결과는 master와 같으므로 해당 job을 건너뛴다.
#     상세: docs/00-pm/ci-pipeline.md 「CI 범위 판정」.
#
# ⚠️ 설계 원칙 — **의심스러우면 전체**. 좁히는 경우는 아래 둘뿐이다:
#   · `__tests__/**`만 바뀜 → E2E 생략 (E2E는 `__tests__`를 import하지 않는다)
#   · 최상위 `e2e/*.spec.ts`만 바뀜 → vitest 생략 + 그 spec만 실행
#     (vitest는 spec을 import하지 않는다. 단 `e2e/_helpers/validation-field-jump-cases*`와
#      `playwright.config.ts`는 import하므로 그 밖의 `e2e/` 경로는 둘 다 전체다)
#   typecheck·lint(`check` job)는 문서만 바뀐 PR(`*.md`·`docs/`·`.claude/`)에서만 건너뛴다.
#   종전에는 그런 PR을 워크플로 `paths-ignore`로 통째로 건너뛰었는데, master 필수 체크
#   「CI 통과」(2026-12-11)를 켜면서 워크플로가 아예 안 돌면 그 체크가 영영 보고되지 않아
#   PR이 머지되지 못한다 — 그래서 워크플로는 항상 돌고 여기서 job을 건너뛴다.

set -euo pipefail

# spec이 이보다 많으면 job 하나로 도는 것보다 12샤드가 빠르다(샤드당 평균 약 76 spec — 907/12).
MAX_SPECS=40

full() {
  printf 'vitest=full\ne2e=full\ne2e_specs=\ncheck=run\n'
  exit 0
}

if [ "${1:-}" = "--stdin" ]; then
  FILES="$(sed '/^$/d' | sort -u)"
else
  # CI는 PR의 merge 커밋(refs/pull/N/merge)을 체크아웃한다 — 첫 부모가 base 최신이라
  # HEAD^1..HEAD가 「이 PR이 master에 더하는 변경」이다(checkout fetch-depth: 2 필요).
  FILES="$(git diff --name-only HEAD^1 HEAD 2>/dev/null | sed '/^$/d' | sort -u)" || full
fi

VITEST=skip
E2E=skip
SPECS=""
NSPECS=0
RELEVANT=0

while IFS= read -r f; do
  [ -z "$f" ] && continue
  case "$f" in
    *.md|docs/*|.claude/*) continue ;;   # 문서 — 어느 쪽에도 영향 없음
  esac
  RELEVANT=1
  case "$f" in
    __tests__/*)
      VITEST=full ;;
    e2e/*/*)
      full ;;                            # _helpers·_fixtures·하위 폴더 — vitest도 import할 수 있다
    e2e/*.spec.ts)
      # 목록은 `run:`에 들어간다 — 안전한 이름만 받고 나머지는 전체로 넘긴다.
      [[ "$f" =~ ^e2e/[A-Za-z0-9._-]+\.spec\.ts$ ]] || full
      if [ -f "$f" ]; then               # 삭제된 spec은 돌릴 것이 없다
        [ "$E2E" = full ] || E2E=specs
        SPECS="${SPECS:+$SPECS }$f"
        NSPECS=$((NSPECS+1))
      fi ;;
    *)
      full ;;                            # e2e/known-failures.ts·앱 코드·설정·스크립트 전부
  esac
done <<EOF
$FILES
EOF

# 변경 목록이 비었으면 판정 불가로 보고 전체(안전측)
[ -n "$FILES" ] || full

# 문서뿐 → 전부 생략(종전 워크플로 `paths-ignore`와 같은 범위)
if [ "$RELEVANT" -eq 0 ]; then
  printf 'vitest=skip\ne2e=skip\ne2e_specs=\ncheck=skip\n'
  exit 0
fi

if [ "$NSPECS" -gt "$MAX_SPECS" ]; then
  E2E=full
  SPECS=""
fi

printf 'vitest=%s\ne2e=%s\ne2e_specs=%s\ncheck=run\n' "$VITEST" "$E2E" "$SPECS"
