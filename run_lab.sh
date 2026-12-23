#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
if command -v uv >/dev/null 2>&1; then
  exec uv run --no-project --python 3.13 --with-requirements lab-requirements.txt --with 'jupyterlab>=4.3,<5' --with ipykernel python launch.py "$@"
fi
exec python3 launch.py "$@"
