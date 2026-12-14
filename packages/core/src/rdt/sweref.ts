/** SWEREF 99 TM (EPSG:3006, the coordinate system RDT delivers, id 323) <-> WGS84. Krüger series after Lantmäteriet's "Gauss-Krüger projections" note. */
const A = 6378137, F = 1 / 298.257222101, K0 = 0.9996, LON0 = 15, FE = 500000, FN = 0;
const e2 = F * (2 - F), n = F / (2 - F);
const aHat = (A / (1 + n)) * (1 + (n * n) / 4 + (n ** 4) / 64);
const rad = Math.PI / 180;
const a1 = n / 2 - (2 * n * n) / 3 + (37 * n ** 3) / 96 - (n ** 4) / 360;
const a2 = (n * n) / 48 + (n ** 3) / 15 - (437 * n ** 4) / 1440;
const a3 = (17 * n ** 3) / 480 - (37 * n ** 4) / 840;
const a4 = (4397 * n ** 4) / 161280;
const b1 = n / 2 - (2 * n * n) / 3 + (5 * n ** 3) / 16 + (41 * n ** 4) / 180;
const b2 = (13 * n * n) / 48 - (3 * n ** 3) / 5 + (557 * n ** 4) / 1440;
const b3 = (61 * n ** 3) / 240 - (103 * n ** 4) / 140;
const b4 = (49561 * n ** 4) / 161280;

/** [easting, northing] in metres -> [lng, lat] in degrees. */
export function sweref99tmToWgs84(e: number, nn: number): [number, number] {
  const xi = (nn - FN) / (K0 * aHat), eta = (e - FE) / (K0 * aHat);
  const xiP = xi - [a1, a2, a3, a4].reduce((s, b, i) => s + b * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta), 0);
  const etaP = eta - [a1, a2, a3, a4].reduce((s, b, i) => s + b * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta), 0);
  const chi = Math.asin(Math.sin(xiP) / Math.cosh(etaP));
  const A_ = e2 + e2 ** 2 + e2 ** 3 + e2 ** 4, B_ = -(7 * e2 ** 2 + 17 * e2 ** 3 + 30 * e2 ** 4) / 6, C_ = (224 * e2 ** 3 + 889 * e2 ** 4) / 120, D_ = -(4279 * e2 ** 4) / 1260;
  const lat = chi + Math.sin(chi) * Math.cos(chi) * (A_ + B_ * Math.sin(chi) ** 2 + C_ * Math.sin(chi) ** 4 + D_ * Math.sin(chi) ** 6);
  return [LON0 + Math.atan(Math.sinh(etaP) / Math.cos(xiP)) / rad, lat / rad];
}
/** [lng, lat] -> [easting, northing]. */
export function wgs84ToSweref99tm(lng: number, lat: number): [number, number] {
  const phi = lat * rad, dl = (lng - LON0) * rad;
  const cA = e2, cB = (5 * e2 ** 2 - e2 ** 3) / 6, cC = (104 * e2 ** 3 - 45 * e2 ** 4) / 120, cD = (1237 * e2 ** 4) / 1260;
  const ps = phi - Math.sin(phi) * Math.cos(phi) * (cA + cB * Math.sin(phi) ** 2 + cC * Math.sin(phi) ** 4 + cD * Math.sin(phi) ** 6);
  const xiP = Math.atan(Math.tan(ps) / Math.cos(dl)), etaP = Math.atanh(Math.cos(ps) * Math.sin(dl));
  const al = [b1, b2, b3, b4];
  const x = K0 * aHat * (xiP + al.reduce((s, a, i) => s + a * Math.sin(2 * (i + 1) * xiP) * Math.cosh(2 * (i + 1) * etaP), 0)) + FN;
  const y = K0 * aHat * (etaP + al.reduce((s, a, i) => s + a * Math.cos(2 * (i + 1) * xiP) * Math.sinh(2 * (i + 1) * etaP), 0)) + FE;
  return [y, x];
}
