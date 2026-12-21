#!/usr/bin/env bash
# 변경 파일 경로로 pre-push 테스트 범위를 판정한다.
#
# 출력(stdout) 한 줄:
#   none   → 테스트 불필요 (문서·E2E spec만 변경)
#   graph  → 바뀐 TS 파일에 기대는 테스트만 — 목록은 scripts/test-graph-closure.mjs가 import 그래프로 고른다
#   test   → 전체 (기본값 · 판정 불가 시)
#
# `--changed-files`: 판정 대신 변경 파일 목록을 출력한다(pre-push가 test-graph-closure.mjs에 넘긴다).
#
# ⚠️ 설계 원칙 — **의심스러우면 전체**:
#   이 저장소는 "회귀 허용치 0"(__tests__/tax-engine/CLAUDE.md)이다. graph로 보내는 것은
#   **import 그래프가 의존을 다 보는 경로**(app·components·hooks·lib·__tests__·e2e/_helpers의 .ts·.tsx)뿐이다.
#   TS가 아닌 파일(JSON 데이터·fixture)·설정·스크립트는 import로 드러나지 않으므로 전체.
#   `lib/tax-engine/**`도 전체 — 거의 모든 테스트가 기대어(실측 약 88%) 좁혀 얻는 것이 없다.
#   setupFiles가 닿는 모듈·그래프로 못 따라가는 import는 test-graph-closure.mjs가 전체로 돌린다.
#   (2026-12-21 세목 판정에서 전환 — 세목 문자열 필터가 다른 세목의 테스트를 놓쳤다. memory feedback_per_tax_test_scripts)

set -euo pipefail

FULL="test"

# ── 변경 파일 수집 ────────────────────────────────────────────────
# origin/master 기준 커밋분 + 워킹트리 미커밋분의 합집합.
# pre-push는 워킹트리를 검증하므로(memory feedback_prehook_working_tree_vs_committed)
# 양쪽을 모두 본다. 판정 불가 시 전체.
if [ "${1:-}" = "--stdin" ]; then
  # 테스트용: 변경 파일 목록을 stdin으로 받는다 (scripts/select-test-scope.test.sh)
  FILES="$(cat | sed '/^$/d' | sort -u)"
else
  BASE="$(git merge-base origin/master HEAD 2>/dev/null || true)"
  if [ -z "$BASE" ]; then
    echo "$FULL"; exit 0
  fi

  FILES="$(
    {
      git diff --name-only "$BASE"..HEAD 2>/dev/null || true
      git status --porcelain 2>/dev/null | sed 's/^...//' | sed 's/.* -> //' || true
    } | sed '/^$/d' | sort -u
  )"
fi

if [ "${1:-}" = "--changed-files" ]; then
  printf '%s\n' "$FILES"; exit 0
fi

# 변경 없음 → 전체(안전측). 빈 diff로 게이트를 통과시키지 않는다.
if [ -z "$FILES" ]; then
  echo "$FULL"; exit 0
fi

# ── 분류 ──────────────────────────────────────────────────────────
# neutral : vitest 실행에 영향 없음 (문서·Playwright spec)
# graph   : import 그래프로 의존 테스트를 고를 수 있는 TS 파일
# 그 외   : 전체
domain_of() {
  case "$1" in
    # vitest가 `e2e/_helpers/**`를 import한다(validation-field-jump-cases 등). 아래 `e2e/*` neutral보다
    # 먼저 걸러야 한다(case의 *는 /도 맞춘다).
    e2e/_helpers/*.ts|e2e/_helpers/*.tsx) echo "graph" ;;
    e2e/_helpers/*) echo "shared" ;;

    docs/*|*.md|e2e/*) echo "neutral" ;;

    # 엔진은 거의 모든 테스트가 기댄다 — 그래프로 골라도 전체와 비슷하다.
    lib/tax-engine/*) echo "shared" ;;

    app/*.ts|app/*.tsx|components/*.ts|components/*.tsx|hooks/*.ts|hooks/*.tsx\
    |lib/*.ts|lib/*.tsx|__tests__/*.ts|__tests__/*.tsx)
      echo "graph" ;;

    # TS가 아닌 파일(JSON·fixture·CSS)·설정·scripts·package.json 등
    *) echo "shared" ;;
  esac
}

PICK=""
while IFS= read -r f; do
  [ -z "$f" ] && continue
  d="$(domain_of "$f")"
  case "$d" in
    neutral) continue ;;
    shared)  echo "$FULL"; exit 0 ;;
    graph)   PICK="graph" ;;
  esac
done <<EOF
$FILES
EOF

if [ -z "$PICK" ]; then
  echo "none"      # 문서·E2E spec만 변경
else
  echo "$PICK"
fi
