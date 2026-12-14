/**
 * PCI MPoC / DSS boundary helpers.
 *
 * NorthPay never stores or transmits a full PAN, Track 2 equivalent data, CVV/CVC or PIN block outside
 * the certified kernel. The only card data allowed beyond the kernel boundary is:
 *   - maskedPan   e.g. "476173******0119"  (first 6 / last 4 max, per PCI DSS 3.4)
 *   - panLast4    e.g. "0119"
 *   - panToken    non-reversible HMAC produced by the kernel/backend HSM, for duplicate & refund matching
 */

/** First-6/last-4 max, middle masked with '*'. Total length 13–19. */
export const MASKED_PAN_REGEX = /^\d{0,6}\*{3,13}\d{4}$/;

export function isMaskedPan(s: string): boolean {
  return MASKED_PAN_REGEX.test(s) && s.length >= 13 && s.length <= 19;
}

/** Field names that must never appear in persisted models, API contracts or logs. */
export const FORBIDDEN_CARD_FIELD_PATTERNS: readonly RegExp[] = [
  /^pan$/i,
  /^(full|clear|plain|raw)_?pan$/i,
  /^card_?number$/i,
  /^primary_?account_?number$/i,
  /track_?[12]/i,
  /^cvv2?$/i,
  /^cvc2?$/i,
  /^cid$/i,
  /pin_?block/i,
  /^pin$/i,
  /^expiry|^exp_?date|^expiration/i,
];

export function isForbiddenCardField(name: string): boolean {
  return FORBIDDEN_CARD_FIELD_PATTERNS.some((re) => re.test(name));
}

function luhnValid(digits: string): boolean {
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

// Not glued to letters/digits: identifiers like MID "NP0000000000001" are not PANs.
const PAN_CANDIDATE = /(?<![\dA-Za-z])\d{13,19}(?![\dA-Za-z])/g;
/** Track 2 equivalent: PAN 'D' or '=' YYMM service-code ... (EMV tag 57 rendered as hex/ascii). */
const TRACK2_CANDIDATE = /(?<![\dA-Za-z])\d{13,19}[=D]\d{4}\d{3}/gi;

/** Heuristic detector used by log redaction and tests to catch accidental card data leaks. */
export function containsSensitiveCardData(text: string): boolean {
  if (TRACK2_CANDIDATE.test(text)) {
    TRACK2_CANDIDATE.lastIndex = 0;
    return true;
  }
  for (const m of text.matchAll(PAN_CANDIDATE)) {
    if (luhnValid(m[0])) return true;
  }
  return false;
}

/** Redact anything that looks like a PAN or Track 2 data from a log line. */
export function redactCardData(text: string): string {
  return text
    .replace(TRACK2_CANDIDATE, '[REDACTED_TRACK2]')
    .replace(PAN_CANDIDATE, (m) => (luhnValid(m) ? '[REDACTED_PAN]' : m));
}
