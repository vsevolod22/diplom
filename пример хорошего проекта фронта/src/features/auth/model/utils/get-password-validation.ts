import { PASSWORD_VALIDATION_RULES } from '../constants/password-validation-rules';

export const getPasswordValidation = (password: string) => {
  const validatedRules = PASSWORD_VALIDATION_RULES.map((rule) => ({
    ...rule,
    isValid: rule.validator(password),
  }));

  const totalRules = validatedRules.length;
  const passedRules = validatedRules.filter((rule) => rule.isValid).length;
  const progress = totalRules === 0 ? 0 : Math.round((passedRules / totalRules) * 100);

  return {
    validatedRules,
    progress,
  };
};
