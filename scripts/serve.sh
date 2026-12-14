#!/usr/bin/env bash
# Optional dev launcher: serve this checkout with the OpenCode Go model.
#
# Not needed to use the extension. Users set provider, model and key in the
# settings form (toolbar button, or "AI in Notebook: Set up model and key"),
# which is stored in ~/.config/ai-in-notebook/config.json. This script exists
# for development: it uses the repo as root dir, disables the token, and reads
# a key from AI_NOTEBOOK_API_KEY, OPENCODE_API_KEY, a key file at
# ~/.config/ai-in-notebook/key, or the signed-in OpenCode desktop app.
# Any other AI_NOTEBOOK_* variable can be set before running this script.
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)

key() {
  python3 - <<'EOF'
import json, os, shutil, sqlite3, tempfile, time

data = os.environ.get("XDG_DATA_HOME") or os.path.expanduser("~/.local/share")
src = os.path.join(data, "opencode", "opencode.db")
if not os.path.exists(src):
    raise SystemExit(1)

# Read a copy so the running app keeps its lock.
tmp = tempfile.mkdtemp()
try:
    for suffix in ("", "-wal", "-shm"):
        if os.path.exists(src + suffix):
            shutil.copy(src + suffix, os.path.join(tmp, "db" + suffix))
    rows = sqlite3.connect(os.path.join(tmp, "db")).execute(
        "select value from credential where integration_id in ('opencode', 'opencode-go')"
    )
    tokens = []
    for (value,) in rows:
        cred = json.loads(value)
        if cred.get("type") == "oauth" and float(cred.get("expires", 0)) / 1000 > time.time():
            tokens.append(cred.get("access") or "")
        elif cred.get("type") == "api":
            tokens.append(cred.get("key") or "")
    print(next((t for t in tokens if t), ""))
finally:
    shutil.rmtree(tmp, ignore_errors=True)
EOF
}

export AI_NOTEBOOK_PROVIDER=${AI_NOTEBOOK_PROVIDER:-openai}
export AI_NOTEBOOK_BASE_URL=${AI_NOTEBOOK_BASE_URL:-https://opencode.ai/inference/go/openai/v1}
export AI_NOTEBOOK_MODEL=${AI_NOTEBOOK_MODEL:-deepseek-v4.1-flash}
keyfile="${XDG_CONFIG_HOME:-$HOME/.config}/ai-in-notebook/key"
if [ -z "${AI_NOTEBOOK_API_KEY:-}" ] && [ -r "$keyfile" ]; then
  AI_NOTEBOOK_API_KEY=$(tr -d '[:space:]' < "$keyfile")
fi
if [ -z "${AI_NOTEBOOK_API_KEY:-}" ]; then
  AI_NOTEBOOK_API_KEY=$(key || true)
fi
if [ -z "${AI_NOTEBOOK_API_KEY:-}" ] && [ -n "${OPENCODE_API_KEY:-}" ]; then
  AI_NOTEBOOK_API_KEY=$OPENCODE_API_KEY
fi
if [ -z "${AI_NOTEBOOK_API_KEY:-}" ]; then
  echo "No OpenCode key found. Set OPENCODE_API_KEY or create one at https://opencode.ai/console/account#api-keys" >&2
  exit 1
fi
export AI_NOTEBOOK_API_KEY

exec jupyter lab --no-browser --port 8888 \
  --ServerApp.ip=127.0.0.1 \
  --ServerApp.token= \
  --ServerApp.password= \
  --ServerApp.root_dir="$root" "$@"
