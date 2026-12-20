export function PasswordLengthFeedback({
  id,
  invalid,
  error,
}: {
  id: string;
  invalid: boolean;
  error: string;
}) {
  // Reserve the error line while typing so blur cannot move the submit target.
  if (!error && !invalid) {
    return null;
  }

  return (
    <p id={`${id}-error`} role={error ? 'alert' : undefined} className="demo-auth__password-error">
      {error}
    </p>
  );
}
