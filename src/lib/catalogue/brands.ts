export const brands = ['fern-and-flint', 'nocturne', 'paloma'] as const;
export type Brand = (typeof brands)[number];

export const brandDetails = {
  'fern-and-flint': {
    name: 'Fern & Flint',
    line: 'Gear for the way out',
    description: 'Packs, shelters and layers for time on the trail.',
  },
  nocturne: {
    name: 'Nocturne',
    line: 'Make room for sound',
    description: 'Headphones, speakers and cables for your listening setup.',
  },
  paloma: {
    name: 'Paloma',
    line: 'Set the table your way',
    description: 'Ceramics and everyday objects for the table and home.',
  },
} satisfies Record<Brand, { name: string; line: string; description: string }>;
