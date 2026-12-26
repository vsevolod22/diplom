// Archive metadata and the initial text filter preserve a leading BOM.
export const archiveUtf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
// eslint-disable-next-line no-control-regex -- Reject binary/control bytes in text candidates.
const binaryControls = /[\x00-\x08\x0b-\x0c\x0e-\x1f\x7f-\x9f]/;

export function isSupportedText(bytes: Uint8Array) {
  let text: string;
  try {
    text = archiveUtf8.decode(bytes);
  } catch {
    return false;
  }

  return !binaryControls.test(text);
}

// The stage parsers consume lines without a leading BOM.
export function readTextLines(bytes: Uint8Array) {
  for (const byte of bytes) {
    if ((byte < 32 && byte !== 9 && byte !== 10 && byte !== 13) || byte === 127) {
      return null;
    }
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);

    if (/[\u0080-\u009f]/.test(text)) {
      return null;
    }

    return text.split(/\r?\n/);
  } catch {
    return null;
  }
}
