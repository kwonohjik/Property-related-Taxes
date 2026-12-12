#!/usr/bin/env bash
#
# ship.sh — 브랜치 → 커밋 → 푸시 → PR → 머지 예약을 한 번에.
#
# 수시 수정(fix-test-merge) 사이클의 수동 단계를 없앤다.
# 게이트는 둘이다: 푸시 때 husky pre-push(typecheck + lint + 범위 선택 테스트), 머지 때
# master 필수 체크 「CI 통과」(2026-12-11 — 브랜치 보호, 관리자도 우회 불가).
#
# 사용법:
#   scripts/ship.sh <branch> "<commit message>"
#
# 동작: PR을 만들고 GitHub auto-merge를 **예약**한다 — CI 통과 후 GitHub이 머지하고 원격 브랜치를
#       지운다(repo 설정 allowAutoMerge=true · deleteBranchOnMerge=true). 이 스크립트는 기다리지 않는다.
#       머지 뒤 로컬 정리: git checkout master && git pull --ff-only && git branch -d <branch>
#
# 🔴 auto-merge는 필수 체크가 있어야 「CI 통과 후 머지」다. 필수 체크가 없으면 GitHub은 PR을
#    곧바로 머지한다(2026-08-23 실측, PR #1249 — 체크가 돌기 시작한 뒤 재시도하면 exit 0으로 즉시 머지).
#    그래서 예약 전에 master의 필수 체크에 「CI 통과」가 있는지 확인하고, 없으면 머지하지 않고 멈춘다.
#    (종전의 즉시 머지 모드는 브랜치 보호가 생기면서 서버가 거부하므로 없앴다.)
#
# 전제: master에서 작업 변경분을 들고 실행하거나, 이미 <branch>에 있는 상태.
#
set -euo pipefail

BRANCH="${1:?사용법: scripts/ship.sh <branch> \"<commit message>\"}"
MSG="${2:?커밋 메시지가 필요합니다}"
REQUIRED_CHECK="CI 통과"

# 0) 필수 체크 확인 — 커밋·푸시 전에 멈춰야 작업 트리가 어중간하게 남지 않는다
if ! gh api "repos/{owner}/{repo}/branches/master/protection/required_status_checks" \
      --jq '.checks[].context' 2>/dev/null | grep -qxF "$REQUIRED_CHECK"; then
  echo "✗ master 필수 체크에 「${REQUIRED_CHECK}」가 없습니다 — auto-merge가 CI를 기다리지 않고 즉시 머지하므로 중단." >&2
  echo "  수동: git push -u origin <b> && gh pr create --fill --base master → CI 통과 확인 → gh pr merge <n> --merge --delete-branch" >&2
  exit 1
fi

CUR="$(git branch --show-current)"

# 1) 브랜치 준비 — master/main이면 새로 분기(작업 변경분 그대로 가져감)
if [ "$CUR" = "master" ] || [ "$CUR" = "main" ]; then
  git checkout -b "$BRANCH"
elif [ "$CUR" != "$BRANCH" ]; then
  echo "✗ 현재 브랜치($CUR)가 master도 '$BRANCH'도 아닙니다. 중단." >&2
  exit 1
fi

# 2) 변경분 커밋 (pre-commit: lint-staged의 eslint --fix가 변경 파일 lint)
# git diff는 tracked 변경만 봐서 신규(untracked) 파일을 놓친다 → git status --porcelain
# (untracked·staged·modified 모두 감지, .gitignore 파일은 제외).
if [ -z "$(git status --porcelain)" ]; then
  echo "✗ 커밋할 변경이 없습니다." >&2
  exit 1
fi
git add -A
git commit -m "$MSG"

# 3) 푸시 — 여기서 husky pre-push(tsc + 전체 test)가 진짜 게이트
git push -u origin "$BRANCH"

# 4) PR 생성(이미 있으면 무시)
gh pr create --fill --base master 2>/dev/null || echo "ℹ PR 이미 존재 — 재사용"

# 5) 머지 예약 — CI 통과 후 GitHub이 머지하고 원격 브랜치를 지운다
gh pr merge "$BRANCH" --auto --merge --delete-branch
echo "✅ 머지 예약 완료 — 필수 체크 「${REQUIRED_CHECK}」 통과 시 GitHub이 머지한다."
echo "   머지 뒤 로컬 정리: git checkout master && git pull --ff-only && git branch -d $BRANCH"
