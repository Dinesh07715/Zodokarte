/** The first two digits of India Post's PIN codes. Neighbours that share some are listed with both. */
const FIRST_DIGITS: Record<string, [number, number]> = {
  delhi: [11, 11],
  haryana: [12, 13],
  punjab: [14, 16],
  chandigarh: [14, 16],
  "himachal pradesh": [17, 17],
  "jammu and kashmir": [18, 19],
  ladakh: [18, 19],
  "uttar pradesh": [20, 28],
  uttarakhand: [24, 26],
  rajasthan: [30, 34],
  gujarat: [36, 39],
  maharashtra: [40, 44],
  goa: [40, 40],
  "madhya pradesh": [45, 48],
  chhattisgarh: [49, 49],
  telangana: [50, 50],
  "andhra pradesh": [50, 53],
  karnataka: [56, 59],
  "tamil nadu": [60, 64],
  kerala: [67, 69],
  "west bengal": [70, 74],
  sikkim: [73, 73],
  odisha: [75, 77],
  assam: [78, 79],
  "arunachal pradesh": [78, 79],
  nagaland: [78, 79],
  manipur: [78, 79],
  mizoram: [78, 79],
  tripura: [78, 79],
  meghalaya: [78, 79],
  bihar: [80, 85],
  jharkhand: [81, 83],
};

/** Maps hold typing mistakes, such as 800081 in Hyderabad. A state we do not list is believed. */
export function fitsState(pincode: string, state: string | null): boolean {
  const range = FIRST_DIGITS[(state ?? "").trim().toLowerCase().replace("&", "and")];
  const digits = Number(pincode.slice(0, 2));
  return !range || (digits >= range[0] && digits <= range[1]);
}
