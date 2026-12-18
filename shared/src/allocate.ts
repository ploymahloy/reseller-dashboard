export const LINE_TOTALS_EXCEED_LANDED_COST =
  'Line totals cannot exceed purchase price plus freight.';

export const LINE_TOTALS_LEAVE_A_SHORTFALL =
  'Line totals must equal purchase price plus freight, or a line must be left blank to take the remainder.';

export class AllocationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AllocationError';
  }
}

const toCents = (amount: number) => Math.round(amount * 100);

type CostLine = {
  quantity: number;
  allocated_cost?: number;
};

export type AllocatedLine<Line extends CostLine> = Omit<Line, 'allocated_cost'> & {
  allocated_cost: number;
};

export const allocateAcquisitionCosts = <Line extends CostLine>(
  purchasePrice: number,
  freightCost: number,
  lines: readonly Line[]
): AllocatedLine<Line>[] => {
  const landedCents = toCents(purchasePrice) + toCents(freightCost);
  let explicitCents = 0;
  let blankUnits = 0;

  for (const line of lines) {
    if (line.allocated_cost === undefined) blankUnits += line.quantity;
    else explicitCents += toCents(line.allocated_cost);
  }

  if (explicitCents > landedCents) throw new AllocationError(LINE_TOTALS_EXCEED_LANDED_COST);

  const remainderCents = landedCents - explicitCents;
  if (lines.length > 0 && remainderCents > 0 && blankUnits === 0) {
    throw new AllocationError(LINE_TOTALS_LEAVE_A_SHORTFALL);
  }

  const baseCents = blankUnits === 0 ? 0 : Math.floor(remainderCents / blankUnits);
  let extraCents = blankUnits === 0 ? 0 : remainderCents - baseCents * blankUnits;

  return lines.map((line) => {
    if (line.allocated_cost !== undefined) return { ...line, allocated_cost: line.allocated_cost };

    const extras = Math.min(extraCents, line.quantity);
    extraCents -= extras;
    return { ...line, allocated_cost: (baseCents * line.quantity + extras) / 100 };
  });
};
