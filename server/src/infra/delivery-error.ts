// Only explicitly rejected, transient submissions may be sent automatically again.
// An unknown outcome is terminal until an operator checks the provider's records.
export class DeliveryError extends Error {
  constructor(
    message: string,
    readonly retryable = false,
  ) {
    super(message);
  }
}
