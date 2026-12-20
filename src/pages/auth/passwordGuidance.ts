import { authPasswordBytes, PASSWORD_MAX_BYTES, PASSWORD_MIN_BYTES } from '@/shared/api/auth/accountSecurity';

const RECOMMENDED_CHARACTERS = 16;
const RECOMMENDED_CLASSES = 3;

export function passwordLength(value: string) {
  const size = authPasswordBytes(value);
  let error = '';

  if (size < PASSWORD_MIN_BYTES) {
    error = size === 0 ? 'Введите пароль.' : 'Пароль слишком короткий.';
  }

  if (size > PASSWORD_MAX_BYTES) {
    error = 'Пароль слишком длинный.';
  }

  return { count: Array.from(value).length, error, tooLong: size > PASSWORD_MAX_BYTES };
}

export function passwordGuidance(
  value: string,
  { count, error, tooLong }: ReturnType<typeof passwordLength>,
) {
  const classes = [/\p{Ll}/u, /\p{Lu}/u, /\p{Nd}/u, /[^\p{L}\p{N}\s]/u].filter((pattern) =>
    pattern.test(value),
  ).length;
  const rules = [
    {
      id: 'length',
      label: tooLong ? 'Сократите пароль' : `От ${RECOMMENDED_CHARACTERS} символов`,
      met: !tooLong && count >= RECOMMENDED_CHARACTERS,
    },
    {
      id: 'variety',
      label: `${RECOMMENDED_CLASSES} из 4 типов: строчные, заглавные, цифры, спецсимволы`,
      met: classes >= RECOMMENDED_CLASSES,
    },
  ];

  if (error) {
    return { score: 0, label: '', tone: 'empty', rules };
  }

  const score = 2 + rules.filter((rule) => rule.met).length;

  return {
    score,
    label: score === 4 ? 'Надёжный пароль' : score === 3 ? 'Средний пароль' : 'Слабый пароль',
    tone: score === 4 ? 'strong' : score === 3 ? 'medium' : 'weak',
    rules,
  };
}
