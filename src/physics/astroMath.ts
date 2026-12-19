/**
 * Scientific constants and SI-unit calculations for COSMOS: Beyond Infinity.
 * Sources: CODATA 2018 / IAU 2015 Nominal Constants.
 */

export const CONSTANTS = {
  G: 6.67430e-11, // m^3 kg^-1 s^-2
  C: 299792458, // m s^-1
  AU_M: 1.495978707e11, // m
  LY_M: 9.4607304725808e15, // m
  PC_M: 3.0856775814913673e16, // m
  EARTH_RADIUS_KM: 6371.0088, // mean spherical radius in km
  MARS_RADIUS_KM: 3389.5,
  SOLAR_MASS_KG: 1.98847e30,
  EARTH_MASS_KG: 5.97217e24,
  J2000_JD: 2451545.0,
};

export function toJulianDate(date: Date): number {
  return date.getTime() / 86400000 + 2440587.5;
}

/**
 * Solve Kepler's Equation M = E - e * sin(E) using Newton-Raphson iterations.
 */
export function solveKepler(meanAnomalyRad: number, eccentricity: number): number {
  const M = ((meanAnomalyRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  let E = eccentricity < 0.8 ? M : Math.PI;
  for (let i = 0; i < 8; i++) {
    const f = E - eccentricity * Math.sin(E) - M;
    const fp = 1 - eccentricity * Math.cos(E);
    const delta = f / fp;
    E -= delta;
    if (Math.abs(delta) < 1e-10) break;
  }
  return E;
}

/**
 * Compute heliocentric ecliptic coordinates (x, y, z) in AU from simplified J2000 orbital elements.
 */
export function computeKeplerianPosition(
  a: number,
  e: number,
  inclinationDeg: number,
  meanLongitudeDeg: number,
  perihelionDeg: number,
  ascNodeDeg: number,
  periodDays: number,
  daysSinceJ2000: number
): { x: number; y: number; z: number; rAU: number; trueAnomalyRad: number } {
  const n = (2 * Math.PI) / periodDays; // rad/day
  const M0 = ((meanLongitudeDeg - perihelionDeg) * Math.PI) / 180;
  const M = M0 + n * daysSinceJ2000;
  const E = solveKepler(M, e);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const sqrtOneMinusE2 = Math.sqrt(Math.max(1e-9, 1 - e * e));
  const nu = Math.atan2(sqrtOneMinusE2 * sinE, cosE - e);
  const r = a * (1 - e * cosE);

  const inc = (inclinationDeg * Math.PI) / 180;
  const omega = ((perihelionDeg - ascNodeDeg) * Math.PI) / 180;
  const Omega = (ascNodeDeg * Math.PI) / 180;
  const u = omega + nu;

  const cosO = Math.cos(Omega);
  const sinO = Math.sin(Omega);
  const cosU = Math.cos(u);
  const sinU = Math.sin(u);
  const cosI = Math.cos(inc);
  const sinI = Math.sin(inc);

  // Map ecliptic plane to Three.js XZ plane (Y up)
  const x = r * (cosO * cosU - sinO * sinU * cosI);
  const z = -r * (sinO * cosU + cosO * sinU * cosI);
  const y = r * (sinU * sinI);

  return { x, y, z, rAU: r, trueAnomalyRad: nu };
}

/**
 * Convert geographic latitude & longitude (degrees) to 3D Cartesian on a sphere of radius R.
 * Matches Three.js SphereGeometry equirectangular UV mapping.
 */
export function latLonToVector3(latDeg: number, lonDeg: number, radius: number): [number, number, number] {
  const phi = ((90 - latDeg) * Math.PI) / 180;
  const theta = ((lonDeg + 180) * Math.PI) / 180;
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const y = radius * Math.cos(phi);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  return [x, y, z];
}

/**
 * Inverse conversion from sphere point (x, y, z) to lat/lon in degrees.
 */
export function vector3ToLatLon(x: number, y: number, z: number): { lat: number; lon: number } {
  const r = Math.sqrt(x * x + y * y + z * z) || 1;
  const lat = 90 - (Math.acos(Math.max(-1, Math.min(1, y / r))) * 180) / Math.PI;
  const theta = Math.atan2(z, -x); // [-pi, pi]
  let lon = (theta * 180) / Math.PI - 180;
  if (lon < -180) lon += 360;
  if (lon > 180) lon -= 360;
  return { lat, lon };
}

/**
 * Great-circle Haversine distance on a sphere of radiusKm (default Earth mean radius).
 */
export function geodesicDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
  radiusKm = CONSTANTS.EARTH_RADIUS_KM
): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return radiusKm * c;
}

/**
 * Geodesic spherical polygon area in km^2 using the spherical excess formula (Chamberlain-Duquette approx).
 */
export function sphericalPolygonAreaKm2(
  points: Array<{ lat: number; lon: number }>,
  radiusKm = CONSTANTS.EARTH_RADIUS_KM
): number {
  if (points.length < 3) return 0;
  const toRad = Math.PI / 180;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % points.length];
    sum += (p2.lon - p1.lon) * toRad * (2 + Math.sin(p1.lat * toRad) + Math.sin(p2.lat * toRad));
  }
  return Math.abs((sum * radiusKm * radiusKm) / 2);
}

/**
 * Approximate macro terrain elevation indicator for educational readouts on the procedural globe
 * (clearly flagged as approximate unless live elevation API is reached).
 */
export function formatSci(val: number, digits = 3): string {
  if (!Number.isFinite(val)) return '—';
  if (val === 0) return '0';
  const abs = Math.abs(val);
  if (abs >= 1e5 || abs < 1e-3) {
    return val.toExponential(digits);
  }
  return val.toLocaleString(undefined, { maximumFractionDigits: digits });
}

export function formatCoord(lat: number, lon: number): string {
  const latStr = `${Math.abs(lat).toFixed(4)}° ${lat >= 0 ? 'N' : 'S'}`;
  const lonStr = `${Math.abs(lon).toFixed(4)}° ${lon >= 0 ? 'E' : 'W'}`;
  return `${latStr}, ${lonStr}`;
}

export interface PhysicsCalculationResult {
  formula: string;
  steps: string[];
  resultLabel: string;
  resultValue: string;
  unit: string;
  explanation: string;
  caveat: string;
}

export function calcNewtonGravity(m1Kg: number, m2Kg: number, distanceM: number): PhysicsCalculationResult {
  const r2 = distanceM * distanceM;
  const F = (CONSTANTS.G * m1Kg * m2Kg) / r2;
  return {
    formula: 'F = G · (m₁ · m₂) / r²',
    steps: [
      `G = 6.67430 × 10⁻¹¹ m³·kg⁻¹·s⁻²`,
      `m₁ · m₂ = ${formatSci(m1Kg)} × ${formatSci(m2Kg)} = ${formatSci(m1Kg * m2Kg)} kg²`,
      `r² = (${formatSci(distanceM)} m)² = ${formatSci(r2)} m²`,
      `F = (6.67430 × 10⁻¹¹ × ${formatSci(m1Kg * m2Kg)}) / ${formatSci(r2)}`,
    ],
    resultLabel: 'Gravitational Force',
    resultValue: formatSci(F, 4),
    unit: 'N',
    explanation: 'Magnitude of the mutual attractive gravitational force between two spherically symmetric masses.',
    caveat: 'Newtonian weak-field approximation. Diverges from General Relativity near compact objects where r approaches the Schwarzschild radius.',
  };
}

export function calcOrbitalVelocity(centralMassKg: number, orbitalRadiusM: number): PhysicsCalculationResult {
  const v = Math.sqrt((CONSTANTS.G * centralMassKg) / orbitalRadiusM);
  return {
    formula: 'v_orb = √(G · M / r)',
    steps: [
      `G · M = 6.67430 × 10⁻¹¹ × ${formatSci(centralMassKg)} = ${formatSci(CONSTANTS.G * centralMassKg)} m³·s⁻²`,
      `G · M / r = ${formatSci((CONSTANTS.G * centralMassKg) / orbitalRadiusM)} m²·s⁻²`,
      `v_orb = √(${formatSci((CONSTANTS.G * centralMassKg) / orbitalRadiusM)}) = ${formatSci(v, 4)} m/s`,
    ],
    resultLabel: 'Circular Orbital Velocity',
    resultValue: formatSci(v / 1000, 4),
    unit: 'km/s',
    explanation: 'Required tangential velocity for a circular Keplerian orbit at radius r from the center of mass.',
    caveat: 'Assumes negligible satellite mass (m ≪ M), spherical mass distribution, and non-relativistic speed (v ≪ c).',
  };
}

export function calcEscapeVelocity(massKg: number, radiusM: number): PhysicsCalculationResult {
  const v = Math.sqrt((2 * CONSTANTS.G * massKg) / radiusM);
  return {
    formula: 'v_esc = √(2 · G · M / r)',
    steps: [
      `2 · G · M = 2 × 6.67430 × 10⁻¹¹ × ${formatSci(massKg)} = ${formatSci(2 * CONSTANTS.G * massKg)} m³·s⁻²`,
      `2 · G · M / r = ${formatSci((2 * CONSTANTS.G * massKg) / radiusM)} m²·s⁻²`,
      `v_esc = √(${formatSci((2 * CONSTANTS.G * massKg) / radiusM)}) = ${formatSci(v, 4)} m/s`,
    ],
    resultLabel: 'Escape Velocity',
    resultValue: formatSci(v / 1000, 4),
    unit: 'km/s',
    explanation: 'Minimum initial speed needed to reach infinite separation with zero residual kinetic energy without further propulsion.',
    caveat: 'Ignores atmospheric drag, planetary rotation boost, and multi-body perturbations.',
  };
}

export function calcSurfaceGravity(massKg: number, radiusM: number): PhysicsCalculationResult {
  const g = (CONSTANTS.G * massKg) / (radiusM * radiusM);
  return {
    formula: 'g = G · M / r²',
    steps: [
      `G · M = ${formatSci(CONSTANTS.G * massKg)} m³·s⁻²`,
      `r² = ${formatSci(radiusM * radiusM)} m²`,
      `g = ${formatSci(g, 4)} m/s² (${formatSci(g / 9.80665, 3)} g₀)`,
    ],
    resultLabel: 'Gravitational Acceleration',
    resultValue: formatSci(g, 4),
    unit: 'm/s²',
    explanation: 'Local gravitational field strength at distance r from a spherical body center.',
    caveat: 'Excludes centrifugal reduction from planetary spin and oblateness (J₂ gravitational harmonic).',
  };
}

export function calcKeplerPeriod(centralMassKg: number, semiMajorAxisM: number): PhysicsCalculationResult {
  const T = 2 * Math.PI * Math.sqrt(Math.pow(semiMajorAxisM, 3) / (CONSTANTS.G * centralMassKg));
  const days = T / 86400;
  return {
    formula: 'T = 2π · √(a³ / (G · M))',
    steps: [
      `a³ = (${formatSci(semiMajorAxisM)} m)³ = ${formatSci(Math.pow(semiMajorAxisM, 3))} m³`,
      `G · M = ${formatSci(CONSTANTS.G * centralMassKg)} m³·s⁻²`,
      `T = 2π × √(${formatSci(Math.pow(semiMajorAxisM, 3) / (CONSTANTS.G * centralMassKg))}) = ${formatSci(T, 4)} s`,
      `T_days = ${formatSci(days, 3)} days (${formatSci(days / 365.256, 4)} Julian years)`,
    ],
    resultLabel: 'Orbital Period',
    resultValue: formatSci(days, 3),
    unit: 'days',
    explanation: 'Kepler’s Third Law relating semi-major axis a to full orbital period T around mass M.',
    caveat: 'Valid for two-body Newtonian motion with m ≪ M. General Relativity adds perihelion precession.',
  };
}

export function calcSchwarzschildRadius(massKg: number): PhysicsCalculationResult {
  const rs = (2 * CONSTANTS.G * massKg) / (CONSTANTS.C * CONSTANTS.C);
  return {
    formula: 'r_s = 2 · G · M / c²',
    steps: [
      `2 · G · M = ${formatSci(2 * CONSTANTS.G * massKg)} m³·s⁻²`,
      `c² = (2.99792458 × 10⁸ m/s)² = ${formatSci(CONSTANTS.C * CONSTANTS.C)} m²·s⁻²`,
      `r_s = ${formatSci(rs, 4)} m (${formatSci(rs / 1000, 4)} km)`,
    ],
    resultLabel: 'Schwarzschild Radius',
    resultValue: rs >= 1000 ? formatSci(rs / 1000, 4) : formatSci(rs, 4),
    unit: rs >= 1000 ? 'km' : 'm',
    explanation: 'Radius of the event horizon for a non-rotating, uncharged (Schwarzschild) black hole of mass M.',
    caveat: 'Real astrophysical black holes carry angular momentum (Kerr metric), shifting the horizon radius inward to r₊ = GM/c² + √((GM/c²)² - a²).',
  };
}

export function calcTimeDilation(massKg: number, radiusM: number, velocityMs: number): PhysicsCalculationResult {
  const rs = (2 * CONSTANTS.G * massKg) / (CONSTANTS.C * CONSTANTS.C);
  const gravTerm = Math.max(1e-12, 1 - rs / radiusM);
  const gravFactor = Math.sqrt(gravTerm);
  const beta2 = Math.min(0.99999999, (velocityMs / CONSTANTS.C) ** 2);
  const kinFactor = Math.sqrt(1 - beta2);
  const combined = gravFactor * kinFactor;
  const diffMsPerDay = (1 - combined) * 86400 * 1000;
  return {
    formula: 'dτ / dt = √(1 − r_s / r) · √(1 − v² / c²)',
    steps: [
      `r_s = 2GM/c² = ${formatSci(rs, 4)} m`,
      `Gravitational factor √(1 − r_s/r) = ${gravFactor.toFixed(12)}`,
      `Kinematic factor √(1 − v²/c²) = ${kinFactor.toFixed(12)}`,
      `Combined clock rate dτ/dt = ${combined.toFixed(12)}`,
      `Lag relative to distant static clock = ${formatSci(diffMsPerDay, 4)} ms/day`,
    ],
    resultLabel: 'Clock Rate Difference',
    resultValue: formatSci(diffMsPerDay, 4),
    unit: 'ms / day slower',
    explanation: 'Combines Schwarzschild gravitational time dilation and special-relativistic velocity time dilation.',
    caveat: 'Assumes circular non-spinning Schwarzschild metric; ignores Earth/body oblateness and frame-dragging (Lense-Thirring effect).',
  };
}

export function calcLightTravelTime(distanceKm: number): PhysicsCalculationResult {
  const distM = distanceKm * 1000;
  const seconds = distM / CONSTANTS.C;
  const minutes = seconds / 60;
  const hours = seconds / 3600;
  const years = distM / CONSTANTS.LY_M;
  const display =
    years >= 0.05
      ? { val: formatSci(years, 4), unit: 'light-years' }
      : hours >= 2
      ? { val: formatSci(hours, 3), unit: 'hours' }
      : minutes >= 2
      ? { val: formatSci(minutes, 3), unit: 'minutes' }
      : { val: formatSci(seconds, 4), unit: 'seconds' };
  return {
    formula: 't = d / c',
    steps: [
      `d = ${formatSci(distM, 4)} m`,
      `c = 299,792,458 m/s`,
      `t = ${formatSci(seconds, 4)} s (${formatSci(minutes, 3)} min / ${formatSci(hours, 3)} hr)`,
    ],
    resultLabel: 'One-Way Light Travel Time',
    resultValue: display.val,
    unit: display.unit,
    explanation: 'Vacuum propagation time of electromagnetic radiation (radio telemetry, optical light) over distance d.',
    caveat: 'For cosmological distances (>100 Mpc), metric expansion causes light-travel time to differ from comoving proper distance.',
  };
}

export function calcMassDensity(massKg: number, radiusKm: number): PhysicsCalculationResult {
  const rM = radiusKm * 1000;
  const volM3 = (4 / 3) * Math.PI * Math.pow(rM, 3);
  const rhoKgM3 = massKg / volM3;
  const rhoGCm3 = rhoKgM3 / 1000;
  return {
    formula: 'ρ = M / ((4/3) · π · r³)',
    steps: [
      `V = (4/3)π · (${formatSci(rM)} m)³ = ${formatSci(volM3, 4)} m³`,
      `ρ = ${formatSci(massKg, 4)} / ${formatSci(volM3, 4)} = ${formatSci(rhoKgM3, 4)} kg/m³`,
      `ρ = ${formatSci(rhoGCm3, 3)} g/cm³`,
    ],
    resultLabel: 'Mean Bulk Density',
    resultValue: formatSci(rhoGCm3, 3),
    unit: 'g/cm³',
    explanation: 'Average density assuming a homogeneous sphere of radius r. Rocky worlds typically exceed 3.9 g/cm³; gas giants sit below 1.7 g/cm³.',
    caveat: 'Real planetary interiors are radially stratified with denser metallic cores and lighter mantles or envelopes.',
  };
}

export function calcRotationSpeed(radiusKm: number, rotationPeriodHours: number): PhysicsCalculationResult {
  const circumferenceKm = 2 * Math.PI * radiusKm;
  const speedKmh = circumferenceKm / Math.abs(rotationPeriodHours);
  const speedMs = (speedKmh * 1000) / 3600;
  return {
    formula: 'v_eq = 2π · R / T_rot',
    steps: [
      `Circumference C = 2π × ${formatSci(radiusKm, 2)} km = ${formatSci(circumferenceKm, 2)} km`,
      `Sidereal period T = ${formatSci(Math.abs(rotationPeriodHours), 3)} h`,
      `v_eq = C / T = ${formatSci(speedKmh, 2)} km/h (${formatSci(speedMs, 2)} m/s)`,
    ],
    resultLabel: 'Equatorial Rotation Speed',
    resultValue: formatSci(speedKmh, 2),
    unit: 'km/h',
    explanation: 'Tangential linear velocity of a point on the body’s equator due to its sidereal spin.',
    caveat: 'Speed drops with cos(latitude) toward the poles. Fluid gas giants undergo differential rotation by latitude.',
  };
}
