#!/usr/bin/env bash
# Regera xpress9.wasm. Só é necessário ao atualizar o decodificador; o app usa o binário versionado.
# Requer clang e wasm-ld (testado com a versão 18). As fontes C são da Microsoft (MIT), no pacote xpress9 0.3.12 do PyPI.
set -euo pipefail
destino="$(cd "$(dirname "$0")" && pwd)"
trabalho="$(mktemp -d)"
trap 'rm -rf "$trabalho"' EXIT
curl -fsSL -o "$trabalho/fonte.tar.gz" https://files.pythonhosted.org/packages/8b/c5/28602303851f2198ec17be065be21ffcc760e2ff71aa39f9ddd6e2566eaa/xpress9-0.3.12.tar.gz
echo "e87f1142c987a51b0878f8289ad617350c18916da04f45ee5e7e45024729664f  $trabalho/fonte.tar.gz" | sha256sum -c -
tar -xzf "$trabalho/fonte.tar.gz" -C "$trabalho"
fonte="$trabalho/xpress9-0.3.12"
mkdir "$trabalho/libc"
printf '#include <stddef.h>\nvoid *memcpy(void *, const void *, size_t);\nvoid *memmove(void *, const void *, size_t);\nvoid *memset(void *, int, size_t);\n' > "$trabalho/libc/string.h"
printf '#include <stddef.h>\n' > "$trabalho/libc/stdlib.h"
# As mensagens internas do decodificador são descartadas; o app só usa o código de erro.
printf '#include <stddef.h>\n#define snprintf(...) ((void)0)\n' > "$trabalho/libc/stdio.h"
clang --target=wasm32 -O2 -mbulk-memory -nostdlib -ffreestanding -fvisibility=hidden -w \
  -I"$trabalho/libc" -I"$fonte/include" -Wl,--no-entry -Wl,--strip-all -Wl,--max-memory=268435456 -Wl,-z,stack-size=131072 \
  -o "$destino/xpress9.wasm" "$destino/decoder.c" "$fonte/src/Xpress9DecLz77.c" "$fonte/src/Xpress9DecHuffman.c" "$fonte/src/Xpress9Misc.c"
sha256sum "$destino/xpress9.wasm"
