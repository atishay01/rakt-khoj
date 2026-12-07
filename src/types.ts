// Shapes shared by the server, the browser and the tests. Type-only: nothing here exists at run time,
// so the server's .mjs files can import it in JSDoc comments without a build step.
import type { english } from './ui-english.mjs';

export type Task = 'stock' | 'directory' | 'camps';

// A search request after the server has checked it against the e-RaktKosh catalogue.
export interface Plan {
  task: Task;
  state: string | null;
  district: string | null;
  group: string | null;
  component: string | null;
  units: number | null;
  governmentOnly: boolean;
  startDate: string | null;
  endDate: string | null;
}

// A field the visitor still has to supply before a search can run.
export type MissingField = 'state' | 'district' | 'group' | 'component';

export type Freshness = 'recent' | 'old' | 'unknown';

export interface StockCentre {
  id: string;
  name: string;
  address: string;
  category: string;
  phone: string | null;
  stock: number | null;
  freshness: Freshness;
  updatedAt: string | null;
  warnings: string[];
  suspicious: boolean;
  meetsQuantity: boolean;
}

export interface DirectoryCentre {
  id: string;
  name: string;
  phone: string | null;
}

export interface Camp {
  id: string;
  name: string;
  date: string;
  time: string | null;
  venue: string | null;
  host: string | null;
  phone: string | null;
}

// Which kind of listing a result holds follows from plan.task.
export type Listing = StockCentre | DirectoryCentre | Camp;

export interface SearchResult {
  source: 'live' | 'demo';
  fetchedAt: string;
  plan: Plan;
  centres: Listing[];
  // An older server answer, shown because every endpoint failed.
  stale?: boolean;
  // Read back from this device rather than fetched just now.
  saved?: boolean;
}

export interface Interpretation {
  plan: Plan;
  missing: MissingField[];
  reasoning: string;
  language: string;
}

export interface Health {
  ok: boolean;
  groq: boolean;
  sources: Record<string, 'ok' | 'failing' | 'down' | 'unknown'>;
}

export interface VoiceLanguage {
  id: string;
  label: string;
  name: string;
  // The Ninada voice model, or null when replies use the device's own voice.
  model: string | null;
  locale: string;
  voices: string[];
  rtl: boolean;
  beta: boolean;
  translated?: boolean;
}

// Voice download progress reported by the speech worker.
export type VoiceProgress = { stage: 'download'; loaded?: number; total?: number } | { stage: 'prepare' };

export type UiKey = keyof typeof english;
export type Translate = (key: UiKey, values?: Record<string, string | number>) => string;
