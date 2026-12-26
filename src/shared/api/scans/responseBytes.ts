// Each transport enforces its own byte limit while reading the stream.
export function decodeJsonChunks(chunks: readonly Uint8Array[], size: number): unknown {
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }

  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
