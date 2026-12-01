const UTF8_DECODER = 'utf-8';
const WINDOWS_1251_DECODER = 'windows-1251';

const getCharsetFromContentType = (contentType?: string | null) => {
  const charset = contentType
    ?.match(/charset=([^;]+)/i)?.[1]
    ?.trim()
    .toLowerCase();

  if (!charset) {
    return null;
  }

  return charset.replace(/^["']|["']$/g, '');
};

const decodeWithCharset = (buffer: ArrayBuffer, charset: string, options?: TextDecoderOptions) =>
  new TextDecoder(charset, options).decode(buffer);

export const decodeAdminSupportAttachmentText = (buffer: ArrayBuffer, contentType?: string | null) => {
  try {
    return decodeWithCharset(buffer, UTF8_DECODER, { fatal: true });
  } catch {
    const charset = getCharsetFromContentType(contentType);

    if (charset && charset !== UTF8_DECODER) {
      try {
        return decodeWithCharset(buffer, charset);
      } catch {
        // Fall through to local legacy fallback.
      }
    }

    try {
      return decodeWithCharset(buffer, WINDOWS_1251_DECODER);
    } catch {
      return decodeWithCharset(buffer, UTF8_DECODER);
    }
  }
};
