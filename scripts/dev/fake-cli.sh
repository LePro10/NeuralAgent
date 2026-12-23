#!/bin/sh
# Stand-in agent CLI for screenshots: ignores its args and gives a plain shell, so the daemon
# treats it like Claude/Codex/Gemini (profile engine) without spending any model quota.
export PS1='$ ' LC_ALL="${LC_ALL:-C.UTF-8}"
unset ENV
if [ -x /bin/zsh ]; then exec /bin/zsh -f -i; fi
if [ -x /bin/bash ]; then exec /bin/bash --norc --noprofile -i; fi
exec /bin/sh -i
