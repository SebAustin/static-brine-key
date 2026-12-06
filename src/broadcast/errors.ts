/** A spending-cap refusal from the Gateway: out of credit, over budget, or payment required. */
export function isCapError(error: unknown): boolean {
  const status = (error as { statusCode?: number } | null)?.statusCode;
  const message = error instanceof Error ? error.message : String(error);
  return status === 402 || /insufficient|budget|credit|quota|payment/i.test(message);
}
