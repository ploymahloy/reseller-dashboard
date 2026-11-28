export const asMoney = (value: string): number => Number(value);

export const formatCost = (cost: number | string): string => {
    if (typeof cost === 'number')
        return cost.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
    return Number(cost).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}

export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);