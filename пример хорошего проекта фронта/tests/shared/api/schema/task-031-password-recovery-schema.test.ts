import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../../');
const schemaPath = path.resolve(repoRoot, 'src/shared/api/schema/main.yaml');
const recoveryClientPath = path.resolve(repoRoot, 'src/shared/api/kubb/client/postApiV1AuthPasswordRecovery.ts');
const verifyRecoveryClientPath = path.resolve(repoRoot, 'src/shared/api/kubb/client/postApiV1AuthVerifyPasswordRecoveryCode.ts');
const resetRecoveryClientPath = path.resolve(repoRoot, 'src/shared/api/kubb/client/postApiV1AuthResetPasswordWithCodeToken.ts');
const recoveryTypesPath = path.resolve(repoRoot, 'src/shared/api/kubb/types/PostApiV1AuthPasswordRecovery.ts');
const verifyRecoveryTypesPath = path.resolve(repoRoot, 'src/shared/api/kubb/types/PostApiV1AuthVerifyPasswordRecoveryCode.ts');
const resetRecoveryTypesPath = path.resolve(repoRoot, 'src/shared/api/kubb/types/PostApiV1AuthResetPasswordWithCodeToken.ts');

describe('TASK-031 password recovery OpenAPI contract', () => {
  let schema = '';
  let recoveryClient = '';
  let verifyRecoveryClient = '';
  let resetRecoveryClient = '';
  let recoveryTypes = '';
  let verifyRecoveryTypes = '';
  let resetRecoveryTypes = '';

  beforeAll(() => {
    schema = fs.readFileSync(schemaPath, 'utf8');
    recoveryClient = fs.readFileSync(recoveryClientPath, 'utf8');
    verifyRecoveryClient = fs.readFileSync(verifyRecoveryClientPath, 'utf8');
    resetRecoveryClient = fs.readFileSync(resetRecoveryClientPath, 'utf8');
    recoveryTypes = fs.readFileSync(recoveryTypesPath, 'utf8');
    verifyRecoveryTypes = fs.readFileSync(verifyRecoveryTypesPath, 'utf8');
    resetRecoveryTypes = fs.readFileSync(resetRecoveryTypesPath, 'utf8');
  });

  test('main schema includes frontend password recovery endpoints', () => {
    expect(schema).toContain('/api/v1/auth/password-recovery/');
    expect(schema).toContain('/api/v1/auth/verify-password-recovery-code/');
    expect(schema).toContain('/api/v1/auth/reset-password-with-code/{token}/');
  });

  test('main schema defines DTOs for recovery body and verify response', () => {
    expect(schema).toContain('PasswordRecoveryRequestDTO');
    expect(schema).toContain('PasswordRecoveryVerifyCodeRequestDTO');
    expect(schema).toContain('PasswordRecoveryVerifyCodeResponseDTO');
    expect(schema).toContain('PasswordResetCodeRequestDTO');
  });

  test('kubb generated clients include recovery endpoints', () => {
    expect(recoveryClient).toContain('/api/v1/auth/password-recovery/');
    expect(verifyRecoveryClient).toContain('/api/v1/auth/verify-password-recovery-code/');
    expect(resetRecoveryClient).toContain('/api/v1/auth/reset-password-with-code/${token}/');
  });

  test('kubb generated types expose body/path/response contracts for recovery hooks', () => {
    expect(recoveryTypes).toContain('PostApiV1AuthPasswordRecoveryMutationRequest = PasswordRecoveryRequestDTO');

    expect(verifyRecoveryTypes).toContain(
      'PostApiV1AuthVerifyPasswordRecoveryCodeMutationRequest = PasswordRecoveryVerifyCodeRequestDTO',
    );
    expect(verifyRecoveryTypes).toContain(
      'PostApiV1AuthVerifyPasswordRecoveryCodeMutationResponse =',
    );
    expect(verifyRecoveryTypes).toContain('PasswordRecoveryVerifyCodeResponseDTO');

    expect(resetRecoveryTypes).toContain('PostApiV1AuthResetPasswordWithCodeTokenPathParams');
    expect(resetRecoveryTypes).toContain('token: string;');
    expect(resetRecoveryTypes).toContain(
      'PostApiV1AuthResetPasswordWithCodeTokenMutationRequest = PasswordResetCodeRequestDTO',
    );
  });
});
