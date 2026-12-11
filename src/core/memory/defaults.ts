import { MEMORY_SCHEMA_VERSION, type Memory } from './schema';
import { initialPlan, PROGRAM_VERSION } from '../../content/program';

export function createEmptyMemory(now: Date = new Date()): Memory {
  const iso = now.toISOString();
  return {
    schemaVersion: MEMORY_SCHEMA_VERSION,
    profile: {
      interests: [],
      preferredStyles: ['analogies', 'visual'],
      preferredMode: 'standard',
      onboarded: false,
      createdAt: iso,
      updatedAt: iso,
    },
    consent: {
      storeName: false,
      storeSensitive: false,
      storeChat: true,
      shareProfileWithAI: true,
    },
    settings: {
      aiServerUrl: '',
      aiAccessToken: '',
      reduceMotion: false,
      textSize: 'm',
      guideSeen: false,
      mentorMode: 'local',
      aiMonthlyRequestLimit: 300,
      sync: { provider: 'none', token: '' },
    },
    progress: {},
    cards: {},
    misconceptions: [],
    gaps: [],
    questions: [],
    answers: [],
    unfinished: {},
    plan: initialPlan(),
    planHistory: [{ date: iso, description: 'Создана исходная 30-дневная программа.', source: 'system' }],
    chat: [],
    log: [],
    game: { blitz: [], riddles: [], labs: [] },
    planDone: {},
    programVersion: PROGRAM_VERSION,
    hypotheses: [],
    aiUsage: [],
    contentPacks: [],
    diagnostics: [],
    updatedAt: now.toISOString(),
    tombstones: {},
    learner: { sessions: [], intake: [], notes: [], strategyHistory: [], locked: [] },
  };
}
