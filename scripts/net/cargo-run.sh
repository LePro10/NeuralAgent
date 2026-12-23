#!/bin/sh
# Cargo starts every program through this (.cargo/config.toml): test programs run under the network
# guard, `cargo run` as usual. Test programs lie in `deps/`, with newer Cargo in `build/<package>/<hash>/out/`.
case "$1" in
*/deps/* | */build/*/out/*) exec node "$(dirname "$0")/guard.mjs" "$@" ;;
*) exec "$@" ;;
esac
