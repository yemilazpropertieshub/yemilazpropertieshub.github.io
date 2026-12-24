export const propertyTypeGroups = {
  Residential: ['House', 'Apartment', 'Duplex', 'Room', 'Short-stay accommodation'],
  Commercial: ['Shop / Retail', 'Office', 'Store / Warehouse', 'Industrial / Workshop', 'Hotel / Guesthouse', 'Mixed-use building', 'Commercial'],
  'Land & agriculture': ['Residential land / plot', 'Commercial land', 'Farmland', 'Farm estate'],
  Other: ['Parking space', 'Event space', 'Other property'],
};

export const propertyTypeOptions = (properties = []) => [...new Set([
  ...Object.values(propertyTypeGroups).flat(),
  ...properties.map((property) => property.property_type).filter(Boolean),
])];

// State capitals and commonly searched cities. Visitors can also enter any city.
export const nigerianCities = [
  'Aba', 'Abakaliki', 'Abeokuta', 'Abuja', 'Ado-Ekiti', 'Akure', 'Asaba', 'Awka',
  'Bauchi', 'Benin City', 'Birnin Kebbi', 'Calabar', 'Damaturu', 'Dutse', 'Ebute Metta',
  'Enugu', 'Gombe', 'Gusau', 'Ibadan', 'Ife', 'Ikeja', 'Ilorin', 'Jalingo', 'Jos',
  'Kaduna', 'Kano', 'Katsina', 'Lagos', 'Lafia', 'Lokoja', 'Maiduguri', 'Makurdi',
  'Minna', 'Osogbo', 'Owerri', 'Oyo', 'Oyo Town', 'Port Harcourt', 'Sokoto', 'Umuahia', 'Uyo',
  'Yenagoa', 'Yola', 'Zaria',
];

export const cityOptions = (properties = []) => {
  const cities = new Map(nigerianCities.map((city) => [city.toLowerCase(), city]));
  properties.forEach(({ city }) => {
    if (city?.trim() && !cities.has(city.trim().toLowerCase())) cities.set(city.trim().toLowerCase(), city.trim());
  });
  return [...cities.values()].sort((a, b) => a.localeCompare(b));
};

export const sameCity = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();

const normalize = value => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
export const sameState = (a,b) => normalize(a).replace(/ state$/, '') === normalize(b).replace(/ state$/, '');
const commercial = /commercial|shop|retail|office|warehouse|industrial|store|hotel|guesthouse|mixed.use/;
const residential = /residential|house|apartment|duplex|room|flat|bungalow|short.stay/;
const land = /land|farm|plot|acre/;
export function matchesPropertyType(actual, selected) {
  if (!selected) return true;
  const a=normalize(actual), s=normalize(selected);
  if (a===s) return true;
  if (s==='commercial') return commercial.test(a) && !land.test(a);
  if (s==='residential') return residential.test(a) && !land.test(a);
  if (s==='land') return land.test(a);
  return false;
}
export function matchesIntendedUse(property, selected) {
  if (!selected) return true;
  const wanted=normalize(selected), recorded=normalize(property.intended_use);
  if (recorded) return recorded === wanted || recorded.split(/[,;/|]/).some(part=>normalize(part)===wanted);
  const type=normalize(property.property_type);
  // A specific type can establish its use. A generic Commercial label cannot.
  const implied = /^(shop|retail)/.test(type) ? 'retail' : /^office/.test(type) ? 'office' :
    /warehouse|store \/ warehouse/.test(type) ? 'warehouse / logistics' :
    /^(house|apartment|duplex|room|residential)/.test(type) && !land.test(type) ? 'residential' : '';
  return !!implied && implied===wanted;
}

export const intendedUses = ['Residential','Retail','Office','Warehouse / logistics','Industrial','Hospitality','Agriculture','Mixed use','Other'];

export const nigeriaStates = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue',
  'Borno', 'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu',
  'Federal Capital Territory', 'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano',
  'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos', 'Nasarawa', 'Niger',
  'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto',
  'Taraba', 'Yobe', 'Zamfara',
];
