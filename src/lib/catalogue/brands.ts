export const brands = ['fern-and-flint', 'nocturne', 'paloma'] as const;
export type Brand = (typeof brands)[number];
