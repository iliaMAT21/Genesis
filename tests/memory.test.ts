import { describe, it, expect, beforeEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { loadMemory, saveMemory, saveMirrorNow, backupMemory, listBackups, restoreBackup, pickFresher, __resetDbConnection } from '../src/core/memory/db';
import { exportMemory, parseImport, ImportError, migrateMemory } from '../src/core/memory/io';
import { createEmptyMemory } from '../src/core/memory/defaults';
import { redactSensitive, sanitizeForStorage } from '../src/core/memory/privacy';
import { MEMORY_SCHEMA_VERSION } from '../src/core/memory/schema';

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  __resetDbConnection();
});

describe('IndexedDB', () => {
  it('создаёт пустую память при первом запуске и сохраняет изменения', async () => {
    const m = await loadMemory();
    expect(m.profile.onboarded).toBe(false);
    m.profile.onboarded = true;
    m.questions.push({ id: 'q1', text: 'Что такое время?', askedAt: new Date().toISOString(), status: 'open' });
    await saveMemory(m);
    __resetDbConnection();
    const again = await loadMemory();
    expect(again.profile.onboarded).toBe(true);
    expect(again.questions[0].text).toBe('Что такое время?');
  });

  it('профиль переживает перезапуск, даже если IndexedDB не успела записать (зеркало)', async () => {
    const m = await loadMemory();
    m.profile.onboarded = true;
    m.profile.interests = ['physics'];
    m.updatedAt = new Date(Date.now() + 1000).toISOString();
    // Синхронная копия сделана, а запись в IndexedDB «не успела» (приложение закрыли).
    saveMirrorNow(m);
    __resetDbConnection(true);
    const again = await loadMemory();
    expect(again.profile.onboarded).toBe(true);
    expect(again.profile.interests).toEqual(['physics']);
    // И восстановленная память записана обратно в IndexedDB.
    __resetDbConnection();
    expect((await loadMemory()).profile.onboarded).toBe(true);
  });

  it('если IndexedDB стёрта, память поднимается из зеркала', async () => {
    const m = await loadMemory();
    m.profile.onboarded = true;
    await saveMemory(m);
    globalThis.indexedDB = new IDBFactory();
    __resetDbConnection(true);
    expect((await loadMemory()).profile.onboarded).toBe(true);
  });

  it('выбор копии: пройденное знакомство важнее, затем свежесть', () => {
    const a = { profile: { onboarded: true }, updatedAt: '2026-01-01' };
    const b = { profile: { onboarded: false }, updatedAt: '2026-06-01' };
    const c = { profile: { onboarded: true }, updatedAt: '2026-03-01' };
    expect(pickFresher(a, b)).toBe(a);
    expect(pickFresher(a, c)).toBe(c);
    expect(pickFresher(null, b)).toBe(b);
    expect(pickFresher(null, null)).toBeNull();
  });

  it('хранит не больше 8 резервных копий и восстанавливает их', async () => {
    const m = await loadMemory();
    for (let i = 0; i < 10; i++) {
      m.questions = [{ id: `q${i}`, text: `v${i}`, askedAt: '', status: 'open' }];
      await backupMemory(m, `копия ${i}`);
    }
    const list = await listBackups();
    expect(list).toHaveLength(8);
    expect(list[0].reason).toBe('копия 9');
    const restored = await restoreBackup(list[0].key);
    expect(restored?.questions[0].text).toBe('v9');
  });
});

describe('экспорт и импорт JSON', () => {
  it('круговой экспорт/импорт сохраняет данные', () => {
    const m = createEmptyMemory();
    m.profile.interests = ['math', 'astro'];
    m.misconceptions.push({ id: 'x:1', text: 'Тяжёлое падает быстрее', topicId: 'physics.laws', firstSeen: '', lastSeen: '', count: 2, resolved: false });
    const restored = parseImport(JSON.stringify(exportMemory(m)));
    expect(restored.profile.interests).toEqual(['math', 'astro']);
    expect(restored.misconceptions[0].count).toBe(2);
  });

  it('токен доступа к серверу не попадает в экспорт; переписку можно исключить', () => {
    const m = createEmptyMemory();
    m.settings.aiAccessToken = 'secret-token';
    m.chat.push({ id: 'c', role: 'user', text: 'привет', date: '' });
    const out = exportMemory(m, { includeChat: false });
    expect(JSON.stringify(out)).not.toContain('secret-token');
    expect(out.memory.chat).toHaveLength(0);
    expect(m.settings.aiAccessToken).toBe('secret-token'); // оригинал не изменён
  });

  it('понятные ошибки для неверных файлов', () => {
    expect(() => parseImport('{не json')).toThrow(ImportError);
    expect(() => parseImport('[]')).toThrow(/объект/);
    expect(() => parseImport(JSON.stringify({ kind: 'memory-export', memory: { schemaVersion: MEMORY_SCHEMA_VERSION + 1, profile: {} } }))).toThrow(/новой версией/);
    expect(() => parseImport(JSON.stringify({ foo: 1 }))).toThrow(/профиль/);
  });

  it('миграция чинит неполные данные и удаляет имя без согласия', () => {
    const m = migrateMemory({ profile: { name: 'Тест', interests: ['math'] }, consent: { storeName: false }, progress: { 'math.what': { attempts: 'oops' } } });
    expect(m.profile.name).toBeUndefined();
    expect(m.profile.interests).toEqual(['math']);
    expect(m.progress['math.what'].attempts).toEqual([]);
    expect(m.progress['math.what'].srs.ease).toBe(2.5);
    expect(m.plan.length).toBe(30);
  });
});

describe('фильтр личных данных', () => {
  it('скрывает email, телефоны, карты, адреса и сведения о здоровье', () => {
    const r = redactSensitive('Пиши на ilya@example.com или +7 (999) 123-45-67, карта 4276 1234 5678 9012, живу ул. Ленина, д. 5, мне выписали антидепрессанты');
    expect(r.text).not.toMatch(/example|999|4276|Ленина|антидепрессант/);
    expect(r.redacted).toEqual(expect.arrayContaining(['email', 'телефон', 'карта', 'адрес', 'здоровье']));
  });

  it('не трогает обычный учебный текст', () => {
    const t = 'Свет идёт от Солнца 8 минут, а до Луны 384 400 км. Дом — это где учатся.';
    expect(redactSensitive(t).text).toBe(t);
  });

  it('с согласием текст сохраняется как есть', () => {
    expect(sanitizeForStorage('мой email a@b.co', true).text).toBe('мой email a@b.co');
  });
});
