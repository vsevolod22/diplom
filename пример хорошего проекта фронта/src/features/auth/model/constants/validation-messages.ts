export const VALIDATION_MESSAGES = {
  required: 'validation.required',
  invalid_email: 'validation.invalid_email',
  password_min_length: 'validation.password_min_length',
  password_max_length: 'validation.password_max_length',
  password_must_contain_number: 'validation.password_must_contain_number',
  password_must_contain_uppercase: 'validation.password_must_contain_uppercase',
  password_must_contain_lowercase: 'validation.password_must_contain_lowercase',
  password_must_contain_special: 'validation.password_must_contain_special',
  passwords_must_match: 'validation.passwords_must_match',
  must_accept_terms: 'validation.must_accept_terms',
  code_must_be_6_digits: 'validation.code_must_be_6_digits',
} as const;
