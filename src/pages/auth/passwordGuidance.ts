const utf8 = new TextEncoder();

export type PasswordRule = {
  id: 'length' | 'case' | 'digit' | 'symbol';
  label: string;
  met: boolean;
};

export type PasswordGuidance = {
  bytes: number;
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  tone: 'empty' | 'weak' | 'medium' | 'strong';
  rules: PasswordRule[];
};

const recommendations = [
  { id: 'case', label: 'Строчная и заглавная буквы' },
  { id: 'digit', label: 'Хотя бы одна цифра' },
  { id: 'symbol', label: 'Специальный символ (!, ?, #)' },
] as const;

export function passwordGuidance(value: string): PasswordGuidance {
  const bytes = utf8.encode(value).length;
  const hasLower = /\p{Ll}/u.test(value);
  const hasUpper = /\p{Lu}/u.test(value);
  const hasDigit = /\p{Nd}/u.test(value);
  const hasSymbol = /[^\p{L}\p{N}\s]/u.test(value);
  const classes = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  const rules: PasswordRule[] = [
    { id: 'length', label: '12–128 байт', met: bytes >= 12 && bytes <= 128 },
    ...recommendations.map((rule) => ({
      ...rule,
      met: rule.id === 'case' ? hasLower && hasUpper : rule.id === 'digit' ? hasDigit : hasSymbol,
    })),
  ];

  if (bytes === 0) return { bytes, score: 0, label: 'Введите пароль', tone: 'empty', rules };
  if (bytes < 12 || bytes > 128) {
    return {
      bytes,
      score: 1,
      label: bytes > 128 ? 'Слишком длинный пароль' : 'Слишком короткий пароль',
      tone: 'weak',
      rules,
    };
  }

  // A valid password starts at "weak"; length and character variety raise the estimate.
  const score = Math.min(4, 2 + Number(bytes >= 16) + Number(classes >= 3)) as 2 | 3 | 4;
  return {
    bytes,
    score,
    label: score === 4 ? 'Надёжный пароль' : score === 3 ? 'Средний пароль' : 'Слабый пароль',
    tone: score === 4 ? 'strong' : score === 3 ? 'medium' : 'weak',
    rules,
  };
}
