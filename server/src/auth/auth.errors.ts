export const duplicateEmailMessage = 'Email already exists.';
export const invalidCredentialsMessage = 'Invalid email or password.';
export const wrongPasswordMessage = 'Current password is incorrect.';

export const namedError = (name: string, message: string) => {
  const error = new Error(message);
  error.name = name;
  return error;
};

export const isNamedError = (error: unknown, name: string): error is Error =>
  error instanceof Error && error.name === name;

export const isDuplicateEmailError = (error: unknown) => isNamedError(error, 'DuplicateEmailError');
export const isInvalidCredentialsError = (error: unknown) => isNamedError(error, 'InvalidCredentialsError');
export const isWrongPasswordError = (error: unknown) => isNamedError(error, 'WrongPasswordError');
