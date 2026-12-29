// The vocabulary of the app: categories, garment types and their defaults.
// formality: 1 sport, 2 casual, 3 smart casual, 4 business, 5 formal.
// warmth: 1 light, 2 medium, 3 warm.

export const CATEGORIES = {
  top: 'Tops',
  bottom: 'Bottoms',
  outer: 'Outerwear',
  shoes: 'Shoes',
  accessory: 'Accessories',
};

export const TYPES = {
  top: {
    tee: { label: 'T-shirt', formality: 2, warmth: 1 },
    polo: { label: 'Polo', formality: 3, warmth: 1 },
    shirt: { label: 'Shirt', formality: 3, warmth: 1 },
    dressshirt: { label: 'Dress shirt', formality: 4, warmth: 1 },
    sweater: { label: 'Sweater', formality: 3, warmth: 3 },
    sweatshirt: { label: 'Sweatshirt', formality: 2, warmth: 2 },
    hoodie: { label: 'Hoodie', formality: 2, warmth: 3 },
    tank: { label: 'Tank top', formality: 1, warmth: 1 },
  },
  bottom: {
    jeans: { label: 'Jeans', formality: 2, warmth: 2 },
    chinos: { label: 'Chinos', formality: 3, warmth: 2 },
    trousers: { label: 'Trousers', formality: 4, warmth: 2 },
    shorts: { label: 'Shorts', formality: 2, warmth: 1 },
    joggers: { label: 'Joggers', formality: 1, warmth: 2 },
  },
  outer: {
    jacket: { label: 'Jacket', formality: 2, warmth: 2 },
    overshirt: { label: 'Overshirt', formality: 3, warmth: 1 },
    blazer: { label: 'Blazer', formality: 4, warmth: 2 },
    coat: { label: 'Coat', formality: 4, warmth: 3 },
    puffer: { label: 'Puffer', formality: 2, warmth: 3 },
  },
  shoes: {
    sneakers: { label: 'Sneakers', formality: 2, warmth: 1 },
    runners: { label: 'Running shoes', formality: 1, warmth: 1 },
    boots: { label: 'Boots', formality: 3, warmth: 2 },
    loafers: { label: 'Loafers', formality: 4, warmth: 1 },
    dress: { label: 'Dress shoes', formality: 5, warmth: 1 },
    sandals: { label: 'Sandals', formality: 1, warmth: 1 },
  },
  accessory: {
    watch: { label: 'Watch', formality: 3, warmth: 1 },
    belt: { label: 'Belt', formality: 3, warmth: 1 },
    bag: { label: 'Bag', formality: 2, warmth: 1 },
    hat: { label: 'Hat', formality: 2, warmth: 1 },
    scarf: { label: 'Scarf', formality: 3, warmth: 2 },
    sunglasses: { label: 'Sunglasses', formality: 2, warmth: 1 },
  },
};

export const OCCASIONS = {
  casual: { label: 'Casual', formality: 2 },
  smart: { label: 'Smart casual', formality: 3 },
  business: { label: 'Business', formality: 4 },
  formal: { label: 'Formal', formality: 5 },
};

export const FORMALITY = ['', 'Sport', 'Casual', 'Smart casual', 'Business', 'Formal'];
export const WARMTH = ['', 'Light', 'Medium', 'Warm'];

export const typeOf = (item) => TYPES[item.category]?.[item.type] || null;
export const typeLabel = (item) => typeOf(item)?.label || CATEGORIES[item.category] || 'Piece';
export const firstType = (category) => Object.keys(TYPES[category] || TYPES.top)[0];

// The situations the insights and gap finder test a wardrobe against.
export const SCENARIOS = [
  { id: 'casual-mild', label: 'casual days', occasion: 'casual', temp: 21 },
  { id: 'casual-hot', label: 'hot days', occasion: 'casual', temp: 31 },
  { id: 'casual-cold', label: 'cold days', occasion: 'casual', temp: 4 },
  { id: 'smart-mild', label: 'smart casual', occasion: 'smart', temp: 19 },
  { id: 'smart-cold', label: 'smart casual in the cold', occasion: 'smart', temp: 4 },
  { id: 'business', label: 'business', occasion: 'business', temp: 19 },
];

// Common pieces the gap finder tries adding. Colours are typical shades.
export const STAPLES = [
  ['White T-shirt', 'top', 'tee', '#f2f1ec'],
  ['Black T-shirt', 'top', 'tee', '#1d1d20'],
  ['Navy T-shirt', 'top', 'tee', '#232d47'],
  ['Grey T-shirt', 'top', 'tee', '#9a9c9f'],
  ['White Oxford shirt', 'top', 'shirt', '#f1f0ea'],
  ['Light blue shirt', 'top', 'shirt', '#a9c2df'],
  ['White dress shirt', 'top', 'dressshirt', '#f6f5f1'],
  ['Navy polo', 'top', 'polo', '#243150'],
  ['Grey crewneck sweater', 'top', 'sweater', '#8a8c90'],
  ['Navy sweater', 'top', 'sweater', '#222c46'],
  ['Cream sweater', 'top', 'sweater', '#e6dcc6'],
  ['Grey hoodie', 'top', 'hoodie', '#9b9da1'],
  ['Dark blue jeans', 'bottom', 'jeans', '#27344f'],
  ['Black jeans', 'bottom', 'jeans', '#1e1e21'],
  ['Khaki chinos', 'bottom', 'chinos', '#b5a47e'],
  ['Navy chinos', 'bottom', 'chinos', '#252f49'],
  ['Olive chinos', 'bottom', 'chinos', '#5d6242'],
  ['Charcoal trousers', 'bottom', 'trousers', '#3e4045'],
  ['Navy trousers', 'bottom', 'trousers', '#212a42'],
  ['Khaki shorts', 'bottom', 'shorts', '#b9a985'],
  ['Navy shorts', 'bottom', 'shorts', '#28324c'],
  ['Navy blazer', 'outer', 'blazer', '#1f2840'],
  ['Denim jacket', 'outer', 'jacket', '#5b7a9c'],
  ['Olive field jacket', 'outer', 'jacket', '#5a5f40'],
  ['Black bomber jacket', 'outer', 'jacket', '#1c1c1f'],
  ['Camel overcoat', 'outer', 'coat', '#b58a5a'],
  ['Charcoal overcoat', 'outer', 'coat', '#3b3d42'],
  ['Black puffer', 'outer', 'puffer', '#1b1b1e'],
  ['White sneakers', 'shoes', 'sneakers', '#f0efea'],
  ['Brown leather boots', 'shoes', 'boots', '#5f3f2a'],
  ['Brown loafers', 'shoes', 'loafers', '#603d27'],
  ['Black dress shoes', 'shoes', 'dress', '#18181a'],
].map(([name, category, type, hex]) => ({
  id: 'staple:' + name,
  name,
  category,
  type,
  hex,
  formality: TYPES[category][type].formality,
  warmth: TYPES[category][type].warmth,
}));
