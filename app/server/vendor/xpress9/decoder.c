// Ponte mínima, sem libc, entre o decodificador Xpress9 (Microsoft, MIT) e o WebAssembly usado pelo app.
// Cada instância atende um único fluxo comprimido; a memória é liberada junto com a instância.
#include <stddef.h>
#include "xpress9.h"

#define EXPORT(name) __attribute__((export_name(name)))

extern unsigned char __heap_base;
static size_t heapTop;
static XPRESS9_DECODER decoder;

void *memcpy(void *target, const void *source, size_t size) { return __builtin_memcpy(target, source, size); }
void *memmove(void *target, const void *source, size_t size) { return __builtin_memmove(target, source, size); }
void *memset(void *target, int value, size_t size) { return __builtin_memset(target, value, size); }

EXPORT("reserve") void *reserve(size_t size) {
  if (!heapTop) heapTop = (size_t)&__heap_base;
  const size_t start = (heapTop + 63) & ~(size_t)63;
  const size_t end = start + size;
  if (end < start) return NULL;
  const size_t available = (size_t)__builtin_wasm_memory_size(0) << 16;
  if (end > available && __builtin_wasm_memory_grow(0, (end - available + 65535) >> 16) == (size_t)-1) return NULL;
  heapTop = end;
  return (void *)start;
}

static void *XPRESS9_CALL allocate(void *context, int size) {
  (void)context;
  return size > 0 ? reserve((size_t)size) : NULL;
}

EXPORT("start") int start(void) {
  XPRESS9_STATUS status = {0};
  decoder = Xpress9DecoderCreate(&status, NULL, allocate, XPRESS9_WINDOW_SIZE_LOG2_MAX, 0);
  if (!decoder || status.m_uStatus != Xpress9Status_OK) return 0;
  Xpress9DecoderStartSession(&status, decoder, 1);
  return status.m_uStatus == Xpress9Status_OK;
}

// Retorna o total de bytes escritos, ou -1 quando o bloco é inválido ou não cabe na saída.
EXPORT("decompress") int decompress(const unsigned char *input, int inputSize, unsigned char *output, int outputSize) {
  XPRESS9_STATUS status = {0};
  Xpress9DecoderAttach(&status, decoder, input, inputSize);
  if (status.m_uStatus != Xpress9Status_OK) return -1;
  int total = 0;
  unsigned remaining = 0;
  do {
    unsigned written = 0, consumed = 0;
    remaining = Xpress9DecoderFetchDecompressedData(&status, decoder, output + total, outputSize - total, &written, &consumed);
    if (status.m_uStatus != Xpress9Status_OK) return -1;
    if (!written) break;
    total += (int)written;
  } while (remaining && total < outputSize);
  if (remaining) return -1;
  Xpress9DecoderDetach(&status, decoder, input, inputSize);
  return status.m_uStatus == Xpress9Status_OK ? total : -1;
}
