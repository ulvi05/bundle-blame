/** A user-facing error: the CLI prints its message without a stack trace. */
export class InputError extends Error {
  override name = 'InputError';
}
