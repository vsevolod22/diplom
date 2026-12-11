import { validChatText } from '@/shared/api/scans/llmChatContract';
import { utf8Bytes } from '@/shared/api/scans/vulnAdvisory';

export const SCAN_CHAT_INPUT_BYTE_LIMIT = 2048;
const byteCount = new Intl.NumberFormat('ru', { style: 'unit', unit: 'byte', unitDisplay: 'long' });

export function scanChatInputFeedback(value: string): string | null {
  // The shared contract alone decides validity; these checks only explain a rejection.
  if (validChatText(value)) return null;
  if (!value.trim()) return 'Введите вопрос.';
  const bytes = utf8Bytes(value);
  if (bytes > SCAN_CHAT_INPUT_BYTE_LIMIT)
    return `Текст слишком длинный. Сократите его минимум на ${byteCount.format(bytes - SCAN_CHAT_INPUT_BYTE_LIMIT)}.`;
  if (/[a-z][a-z0-9+.-]*:\/\/|javascript:|data:|file:|www\./iu.test(value))
    return 'Уберите ссылки и адреса с протоколом.';
  if (/[<>]/u.test(value)) return 'Уберите угловые скобки и HTML.';
  if (
    /\b(?:Bearer|password|api[_-]?key|token|secret)\s*[:=]|\b(?:sk-|sk-or-|AKIA)[A-Za-z0-9_-]+/iu.test(value)
  )
    return 'Уберите конструкции с паролями, токенами и ключами.';
  if (/[A-Za-z0-9_+/=-]{40,}/u.test(value))
    return 'Уберите длинные непрерывные последовательности символов.';
  if (/CANARY/iu.test(value)) return 'Уберите служебный маркер CANARY.';
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(value))
    return 'Уберите управляющие или повреждённые символы.';
  return 'Уберите ссылки, HTML, секреты и служебные символы.';
}
