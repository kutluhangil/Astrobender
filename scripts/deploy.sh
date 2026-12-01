#!/bin/zsh
# Builds and tests Astrobender on Mac, then deploys the lightweight runtime image
# to macmini-server behind Cloudflare Tunnel: astrobender -> https://astrobender.kutluhangil.dev.
# No host ports are opened. Secrets live in deploy/.env and deploy/tunnel.env (git-ignored).
set -euo pipefail

repo=${0:A:h:h}
[[ -f $repo/deploy/.env ]] || { echo "deploy/.env missing (copy deploy/.env.example)" >&2; exit 1; }
[[ -f $repo/deploy/tunnel.env ]] || { echo "deploy/tunnel.env missing (sunucu-yayin skill, step 2)" >&2; exit 1; }

cd "$repo/app"
npm run build
npm test

revision=$(git -C "$repo" rev-parse --short HEAD 2>/dev/null || echo "local")

echo "→ macmini-server: building astrobender:latest (rev=${revision}) and starting stack"
APP_REVISION="$revision" docker --context macmini compose -f "$repo/deploy/compose.yaml" up -d --build

echo "→ waiting for https://astrobender.kutluhangil.dev/health"
for i in {1..20}; do
  if curl -fsS --max-time 5 https://astrobender.kutluhangil.dev/health >/dev/null 2>&1; then
    echo "→ running production smoke against https://astrobender.kutluhangil.dev"
    ASTROBENDER_BASE_URL=https://astrobender.kutluhangil.dev npm --prefix "$repo/app" run smoke:production
    echo "live: https://astrobender.kutluhangil.dev"
    exit 0
  fi
  sleep 3
done

echo "health check failed; logs: docker --context macmini logs astrobender-cloudflared-1 | tail" >&2
exit 1
