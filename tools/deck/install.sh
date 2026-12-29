#!/bin/sh
# deck 명령을 ~/.local/bin 에 건다. 다시 돌려도 된다.
set -e
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$HOME/.local/bin"
ln -sf "$here/deck" "$HOME/.local/bin/deck"
echo "deck: $HOME/.local/bin/deck"
