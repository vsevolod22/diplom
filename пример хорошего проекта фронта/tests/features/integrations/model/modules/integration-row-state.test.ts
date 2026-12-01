import type { ProjectIntegrationFieldDefinition } from '@/features/integrations/model/types';
import {
  hasIntegrationInitialData,
  isIntegrationDeleteActionDisabled,
  isIntegrationPrimaryActionDisabled,
  resolveIntegrationInputType,
  resolveIntegrationPrimaryLabel,
} from '@/features/integrations/model/modules/integration-row-state';

describe('integration-row-state helpers', () => {
  it('resolves input type by field type with text fallback', () => {
    const passwordField: ProjectIntegrationFieldDefinition = { name: 'pwd', label: 'Password', type: 'password' };
    const emailField: ProjectIntegrationFieldDefinition = { name: 'email', label: 'Email', type: 'email' };
    const urlField: ProjectIntegrationFieldDefinition = { name: 'url', label: 'URL', type: 'url' };
    const textareaField: ProjectIntegrationFieldDefinition = { name: 'notes', label: 'Notes', type: 'textarea' };

    expect(resolveIntegrationInputType(passwordField)).toBe('password');
    expect(resolveIntegrationInputType(emailField)).toBe('email');
    expect(resolveIntegrationInputType(urlField)).toBe('url');
    expect(resolveIntegrationInputType(textareaField)).toBe('text');
  });

  it('prioritizes provider exists state when resolving initial data', () => {
    expect(
      hasIntegrationInitialData({
        defaultValues: { token: '' },
        providerExists: true,
      }),
    ).toBe(true);

    expect(
      hasIntegrationInitialData({
        defaultValues: { token: 'prefilled' },
        providerExists: false,
      }),
    ).toBe(false);
  });

  it('falls back to non-empty default values when provider state is absent', () => {
    expect(
      hasIntegrationInitialData({
        defaultValues: { token: '  secret  ', empty: '   ' },
      }),
    ).toBe(true);

    expect(
      hasIntegrationInitialData({
        defaultValues: { token: '   ' },
      }),
    ).toBe(false);
  });

  it('computes primary label for edit/save/saving/readOnly states', () => {
    const t = (key: string) => key;

    expect(
      resolveIntegrationPrimaryLabel({
        readOnly: true,
        isEditing: true,
        isSubmitting: false,
        isSaving: false,
        t,
      }),
    ).toBe('');

    expect(
      resolveIntegrationPrimaryLabel({
        readOnly: false,
        isEditing: false,
        isSubmitting: false,
        isSaving: false,
        t,
      }),
    ).toBe('integrations.actions.edit');

    expect(
      resolveIntegrationPrimaryLabel({
        readOnly: false,
        isEditing: true,
        isSubmitting: true,
        isSaving: false,
        t,
      }),
    ).toBe('integrations.actions.saving');

    expect(
      resolveIntegrationPrimaryLabel({
        readOnly: false,
        isEditing: true,
        isSubmitting: false,
        isSaving: false,
        t,
      }),
    ).toBe('integrations.actions.save');
  });

  it('computes primary action disabled state from edit/form flags', () => {
    expect(
      isIntegrationPrimaryActionDisabled({
        readOnly: true,
        isEditing: true,
        isDirty: true,
        isValid: true,
        isSubmitting: false,
        isSaving: false,
      }),
    ).toBe(true);

    expect(
      isIntegrationPrimaryActionDisabled({
        readOnly: false,
        isEditing: false,
        isDirty: false,
        isValid: false,
        isSubmitting: false,
        isSaving: false,
      }),
    ).toBe(false);

    expect(
      isIntegrationPrimaryActionDisabled({
        readOnly: false,
        isEditing: true,
        isDirty: true,
        isValid: true,
        isSubmitting: false,
        isSaving: false,
      }),
    ).toBe(false);

    expect(
      isIntegrationPrimaryActionDisabled({
        readOnly: false,
        isEditing: true,
        isDirty: false,
        isValid: true,
        isSubmitting: false,
        isSaving: false,
      }),
    ).toBe(true);
  });

  it('computes delete action disabled state from readOnly/delete/save flags', () => {
    expect(
      isIntegrationDeleteActionDisabled({
        readOnly: true,
        isDeleting: false,
        isSaving: false,
      }),
    ).toBe(true);

    expect(
      isIntegrationDeleteActionDisabled({
        readOnly: false,
        isDeleting: false,
        isSaving: false,
      }),
    ).toBe(false);

    expect(
      isIntegrationDeleteActionDisabled({
        readOnly: false,
        isDeleting: true,
        isSaving: false,
      }),
    ).toBe(true);

    expect(
      isIntegrationDeleteActionDisabled({
        readOnly: false,
        isDeleting: false,
        isSaving: true,
      }),
    ).toBe(true);
  });
});
