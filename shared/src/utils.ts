export const asMoney = (value: string): number => Number(value);

export const formatCost = (cost: number | string): string => {
    if (typeof cost === 'number')
        return cost.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
    return Number(cost).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}

const ordinalDay = (day: number): string => {
    const mod100 = day % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
    switch (day % 10) {
        case 1: return `${day}st`;
        case 2: return `${day}nd`;
        case 3: return `${day}rd`;
        default: return `${day}th`;
    }
};

const utcDate = (value: Date | string): Date => (value instanceof Date ? value : new Date(value));

export const formatDate = (value: Date | string): string => {
    const date = utcDate(value);
    const month = date.toLocaleString('en-US', { month: 'long', timeZone: 'UTC' });
    return `${month} ${ordinalDay(date.getUTCDate())}, ${date.getUTCFullYear()}`;
};

export const formatNumericDate = (value: Date | string): string => {
    const date = utcDate(value);
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${month}/${day}/${date.getUTCFullYear()}`;
};

export const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (char) => `\\${char}`);
