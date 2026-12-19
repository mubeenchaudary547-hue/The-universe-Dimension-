export type CosmosMode =
  | 'universe'
  | 'solar'
  | 'earth'
  | 'mars'
  | 'planetmap'
  | 'blackhole'
  | 'spacetime4d'
  | 'gravity'
  | 'satellites'
  | 'voyager';

export type ScaleMode = 'presentation' | 'scientific';
export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';
export type BlackHoleTarget = 'sgrA' | 'm87' | 'wormhole';
export type EarthMeasureMode = 'none' | 'distance' | 'multipoint' | 'area' | 'marker';

export type ObjectCategory =
  | 'Cosmic Structure'
  | 'Galaxy Cluster'
  | 'Galaxy'
  | 'Nebula'
  | 'Star Cluster'
  | 'Black Hole'
  | 'Star'
  | 'Planet'
  | 'Dwarf Planet'
  | 'Moon'
  | 'Comet'
  | 'Theoretical Concept'
  | 'Earth Location'
  | 'Mars Landmark'
  | 'Mars Mission'
  | 'Satellite'
  | 'Spacecraft'
  | 'Observatory';

export interface CelestialObject {
  id: string;
  name: string;
  catalogId?: string;
  category: ObjectCategory;
  parentMode: CosmosMode;
  summary: string;
  scientificDescription: string;
  dimensions: string;
  massKg?: number;
  massDisplay: string;
  radiusKm?: number;
  distanceDisplay: string;
  distanceFromEarthKm?: number;
  temperatureDisplay?: string;
  rotationPeriodDisplay?: string;
  rotationPeriodHours?: number;
  orbitalPeriodDisplay?: string;
  orbitalPeriodDays?: number;
  semiMajorAxisAU?: number;
  eccentricity?: number;
  inclinationDeg?: number;
  axialTiltDeg?: number;
  gravityMs2?: number;
  escapeVelocityKms?: number;
  meanDensityGcm3?: number;
  discovery: string;
  facts: string[];
  imageUrl?: string;
  imageCredit?: string;
  dataSources: string[];
  epistemicStatus: 'Observed Fact' | 'Physical Model' | 'Simulation' | 'Theoretical Solution';
  accentColor: string;
}

export interface EarthCity {
  id: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  elevationM: number;
  population: string;
  description: string;
}

export interface EarthMarker {
  id: string;
  name: string;
  description: string;
  lat: number;
  lon: number;
  createdAt: string;
}

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface MarsFeature {
  id: string;
  name: string;
  kind: 'landmark' | 'mission';
  lat: number;
  lon: number;
  elevationM: number;
  year?: string;
  agency?: string;
  status?: string;
  terrain: string;
  description: string;
  routePoints?: GeoPoint[];
  sources: string[];
}

export interface SatelliteRecord {
  id: string;
  name: string;
  noradId?: string;
  category: 'Station' | 'Observatory' | 'Earth Observation' | 'Weather' | 'Navigation';
  launchDate: string;
  agency: string;
  status: string;
  trackingType: 'Propagated from TLE' | 'Reference L2 Orbit' | 'Reference MEO Constellation';
  epochNote: string;
  altitudeKm: number;
  inclinationDeg: number;
  periodMin: number;
  description: string;
  tleLine1?: string;
  tleLine2?: string;
  sources: string[];
}

export interface VoyagerMilestone {
  date: string;
  title: string;
  distanceAU: number;
  detail: string;
  historical: boolean;
}

export interface VoyagerMission {
  id: 'voyager1' | 'voyager2';
  name: string;
  launchDate: string;
  distanceAU: number;
  speedKms: number;
  lightTimeHours: number;
  status: string;
  summary: string;
  discoveries: string[];
  milestones: VoyagerMilestone[];
  sources: string[];
}

export interface ObservatoryRecord {
  id: string;
  name: string;
  agency: string;
  launchDate: string;
  status: string;
  wavelength: string;
  orbit: string;
  description: string;
  discoveries: string[];
  imageUrl?: string;
  imageCaption: string;
  sources: string[];
}

export interface LayerVisibility {
  orbits: boolean;
  labels: boolean;
  asteroids: boolean;
  grid: boolean;
  atmosphere: boolean;
  clouds: boolean;
  nightLights: boolean;
  constellations: boolean;
}
