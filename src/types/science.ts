export type EpistemicClass =
  | 'OBSERVED DATA'
  | 'ARCHIVED OBSERVATION'
  | 'CALCULATED DATA'
  | 'SIMULATED DATA'
  | 'THEORETICAL MODEL'
  | 'PREDICTED DATA';

export type SourceDiscipline =
  | 'Space Agency'
  | 'Observatory'
  | 'Astronomical Database'
  | 'Planetary Surface'
  | 'Earth Observation'
  | 'Spacecraft Mission'
  | 'Orbital Tracking'
  | 'Relativity & Black Holes'
  | 'Research Literature';

export type IntegrationStatus =
  | 'live_integrated'
  | 'reference_catalog'
  | 'auth_required'
  | 'planned_audit';

export type PriorityLevel = 'P0 - Critical' | 'P1 - High' | 'P2 - Medium' | 'P3 - Reference';

export interface SourceRegistryEntry {
  id: string;
  organization: string;
  countryOrRegion: string;
  discipline: SourceDiscipline;
  websiteUrl: string;
  apiEndpoint?: string;
  catalogUrl: string;
  categories: string[];
  formats: string[];
  authRequirement: 'None (Public)' | 'Optional Key' | 'Free Account' | 'Institutional / Restricted';
  apiKeyRequired: boolean;
  accessRestrictions: string;
  license: string;
  updateFrequency: string;
  reliability: 'Authoritative Primary' | 'Peer-Reviewed Archive' | 'Verified Institutional' | 'Community Verified';
  priority: PriorityLevel;
  integrationStatus: IntegrationStatus;
  probeEndpoint?: string;
  defaultEpistemicClass: EpistemicClass;
  notes?: string;
}

export interface ScienceProvenance {
  sourceOrg: string;
  sourceId: string;
  datasetId: string;
  sourceUrl: string;
  retrievedAt: string;
  observationDate?: string;
  units?: string;
  crs?: string;
  processingMethod: string;
  license: string;
  confidenceOrQuality?: string;
  epistemicClass: EpistemicClass;
}

export interface ScienceRecord {
  id: string;
  title: string;
  subtitle?: string;
  category: string;
  description: string;
  metrics: Record<string, string | number | null>;
  coordinates?: {
    raDeg?: number;
    decDeg?: number;
    lat?: number;
    lon?: number;
    distanceDisplay?: string;
  };
  imageUrl?: string;
  externalUrl: string;
  localFocusId?: string;
  provenance: ScienceProvenance;
}

export interface DiscrepancyItem {
  parameter: string;
  values: Array<{
    sourceOrg: string;
    value: string;
    epistemicClass: EpistemicClass;
  }>;
  note: string;
}

export interface ProviderSummary {
  sourceId: string;
  sourceOrg: string;
  status: 'ok' | 'empty' | 'error' | 'timeout';
  count: number;
  latencyMs: number;
  message?: string;
}

export interface UnifiedSearchResponse {
  query: string;
  searchedAt: string;
  providers: ProviderSummary[];
  records: ScienceRecord[];
  discrepancies: DiscrepancyItem[];
}

export interface ProbeResult {
  sourceId: string;
  reachable: boolean;
  status: number | null;
  latencyMs: number;
  checkedAt: string;
  endpoint: string;
  note: string;
}

export interface EarthGibsLayer {
  id: string;
  label: string;
  gibsLayerId: string;
  description: string;
  category: 'Imagery' | 'Atmosphere' | 'Ocean' | 'Cryosphere' | 'Night Lights';
  defaultDate: string;
  format: 'image/jpeg' | 'image/png';
  sourceOrg: string;
  datasetId: string;
  license: string;
  epistemicClass: EpistemicClass;
}

export interface ScienceFormatSpec {
  format: string;
  fullName: string;
  domain: string;
  parserSupport: 'In-App Live Parser' | 'Metadata Inspector' | 'Pipeline Planned';
  mimeOrExt: string;
  primaryUse: string;
  keyArchives: string;
}

export interface IngestionJobLog {
  id: string;
  targetQuery: string;
  startedAt: string;
  completedAt: string;
  status: 'completed' | 'partial' | 'failed';
  sourcesQueried: number;
  recordsIngested: number;
  savedLocally: boolean;
  summary: string;
}

export interface SavedResearchRecord {
  savedAt: string;
  record: ScienceRecord;
  note?: string;
}
