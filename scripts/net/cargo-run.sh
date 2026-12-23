#!/bin/sh
# Cargo starts every program through this (.cargo/config.toml): test programs run under the network
# guard, `cargo run` as usual.
case "$1" in
*/deps/*) exec node "$(dirname "$0")/guard.mjs" "$@" ;;
*) exec "$@" ;;
esac
