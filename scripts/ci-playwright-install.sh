#!/usr/bin/env bash
# CI 전용 — Playwright chromium과 시스템 의존성(apt)을 설치한다. 실패하면 30초 뒤 최대 3회까지 다시 한다.
# 호출처: .github/workflows/ci.yml(E2E 12샤드·바뀐 spec만) · law-api-health.yml. 로컬에서 돌리지 말 것(sudo·apt).
#
# 왜 재시도인가 — apt 실패는 지금까지 전부 「그 러너 한 대에서 한 번」이었고 재실행하면 통과했다:
#   ① 2026-11-27 #3718·#3720: 이미지에 미리 등록된 packages.microsoft.com 저장소가 InRelease에 403.
#      → 아래 prep()에서 그 저장소 파일을 지운다(Playwright 의존성은 Ubuntu 기본 저장소에서 온다).
#   ② 2026-12-10 #4208 등: apt-get update가 저장소를 하나도 읽지 않아(Get/Hit 0줄) universe 글꼴을 못 찾음.
#      같은 이미지의 다른 샤드는 통과·재실행 통과. 첫 부팅 cloud-init이 저장소를 다시 쓰는 중이었다고
#      추정 → prep()에서 `cloud-init status --wait`(runner-images install-ms-repos.sh와 같은 대기).
#   대기를 넣은 뒤 CI 28회 동안 재발 0건(2026-12-11 확인)이지만 원인은 추정이라, 남은 일시 실패를
#   샤드 탈락 대신 재시도로 흡수한다. 재시도가 일어나면 `::warning::` 주석이 PR에 남는다 —
#   그때 바로 위 로그(cloud-init 상태·sources.list.d 목록)로 원인을 확정할 것.
#
# 컨테이너(mcr.microsoft.com/playwright)·ubuntu-24.04 고정은 쓰지 않았다: 설치는 샤드당 22~25초뿐인데
# 컨테이너는 이미지 내려받기·@playwright/test 버전 동기화·글꼴(렌더) 환경 변경을 함께 들여오고,
# ②는 같은 이미지에서 샤드 하나만 실패해 이미지 고정으로는 못 막는다. 상세: docs/00-pm/ci-pipeline.md.
set -uo pipefail

ATTEMPTS=3

prep() {
  timeout 120 cloud-init status --wait --long || true
  for f in $(sudo grep -rl "packages.microsoft.com" /etc/apt/sources.list.d/ 2>/dev/null); do
    echo "remove: $f"
    sudo rm -f "$f"
  done
  echo "--- /etc/apt/sources.list.d"
  ls -la /etc/apt/sources.list.d/
}

for i in $(seq 1 "$ATTEMPTS"); do
  echo "::group::apt 저장소 준비 ($i/$ATTEMPTS)"
  prep
  echo "::endgroup::"
  if npx playwright install --with-deps chromium; then
    exit 0
  fi
  if [ "$i" -lt "$ATTEMPTS" ]; then
    echo "::warning::Playwright 설치 실패 ($i/$ATTEMPTS) — 30초 뒤 다시 한다. 원인 확인: 이 로그의 cloud-init 상태·sources.list.d 목록"
    sleep 30
  fi
done

echo "::error::Playwright 설치가 ${ATTEMPTS}회 모두 실패했다 — 위 로그의 cloud-init 상태·sources.list.d 목록부터 볼 것"
exit 1
