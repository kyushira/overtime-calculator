/** The masked money figure, same as SummaryCards' MASK. */
export const MASK_SGD = 'S$ ••••';

/** Matches a signed or unsigned S$ amount, e.g. "S$240", "−S$1,200.50", "S$ 15". */
const SGD_AMOUNT = /[+\-−]?S\$\s?[\d,]+(?:\.\d+)?/g;

/**
 * Replace every S$ amount in a sentence with the mask, leaving the words (and so the
 * tone colour applied to the whole line) untouched. "S$240 over in Wants" -> "S$ •••• over in Wants".
 */
export function maskMoneyInText(text: string): string {
  return text.replace(SGD_AMOUNT, MASK_SGD);
}
