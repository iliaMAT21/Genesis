import { useState } from 'react';
import { useMemory } from '../../ui/MemoryContext';
import { checkServer, monthlyAiRequests, aiAvailability, type ServerStatus } from '../../core/ai/tutor';

/**
 * Режимы наставника: ЛОКАЛЬНЫЙ (по умолчанию, без интернета и без затрат) и ИИ (через свой сервер).
 * Ключ API никогда не вводится в приложение: он живёт только на сервере.
 */
export function AiSettings() {
  const { memory, update, toast } = useMemory();
  const s = memory.settings;
  const [serverUrl, setServerUrl] = useState(s.aiServerUrl);
  const [token, setToken] = useState(s.aiAccessToken);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [checking, setChecking] = useState(false);
  const now = new Date();
  const used = monthlyAiRequests(memory.aiUsage, now);
  const month = memory.aiUsage.filter((u) => u.date.slice(0, 7) === now.toISOString().slice(0, 7));
  const tokens = month.reduce((a, u) => a + (u.inputTokens ?? 0) + (u.outputTokens ?? 0), 0);
  const failed = month.filter((u) => !u.ok).length;
  const avail = aiAvailability(s, memory.aiUsage, now);

  const check = async () => {
    const url = serverUrl.trim();
    if (!/^https?:\/\//.test(url)) return toast('Адрес должен начинаться с https://');
    update((m) => {
      m.settings.aiServerUrl = url;
      m.settings.aiAccessToken = token.replace(/\s+/g, '');
    });
    setChecking(true);
    const res = await checkServer(url, token.replace(/\s+/g, ''));
    setChecking(false);
    setStatus(res);
    toast(res.ok ? 'Сервер отвечает.' : `Сервер не отвечает: ${res.error}`);
  };

  return (
    <div className="card">
      <div className="grid2">
        <button className={`btn small ${s.mentorMode === 'local' ? 'primary' : ''}`} onClick={() => update((m) => void (m.settings.mentorMode = 'local'))} aria-pressed={s.mentorMode === 'local'}>
          Локальный
        </button>
        <button className={`btn small ${s.mentorMode === 'ai' ? 'primary' : ''}`} onClick={() => update((m) => void (m.settings.mentorMode = 'ai'))} aria-pressed={s.mentorMode === 'ai'}>
          ИИ
        </button>
      </div>
      <p className="small dim">
        {s.mentorMode === 'local'
          ? 'Локальный режим: всё обучение работает на устройстве без интернета и без затрат. Наставник ищет ответы в уроках и честно помечается «не ИИ».'
          : avail.ai
            ? 'Режим ИИ включён. Если сервер не ответит или закончится лимит, GENESIS сам перейдёт в локальный режим.'
            : `Режим ИИ выбран, но сейчас недоступен. ${avail.reason} Работает локальный режим.`}
      </p>

      {s.mentorMode === 'ai' && (
        <>
          <div className="small faint">Адрес твоего сервера (инструкция: docs/AI_SETUP.md). Бесплатный сервер засыпает: первая проверка может занять до минуты.</div>
          <input type="url" placeholder="https://genesis-ai.example.com" value={serverUrl} onChange={(e) => setServerUrl(e.target.value)} autoCapitalize="off" autoCorrect="off" />
          <input type="password" placeholder="Токен доступа к серверу (не ключ API)" value={token} onChange={(e) => setToken(e.target.value)} style={{ marginTop: 8 }} autoComplete="off" />
          <button className="btn block" style={{ marginTop: 8 }} onClick={check} disabled={checking || !serverUrl.trim()}>
            {checking ? 'Проверяю…' : 'Сохранить и проверить связь'}
          </button>
          {status && (
            <div className={`banner ${status.ok ? '' : 'danger'}`}>
              {status.ok ? '✓ Сервер отвечает' : `✗ ${status.error}`}
              {status.usage && (status.usage.budgetUsd ?? 0) > 0 && (
                <div className="small faint">
                  Расходы сервера за {status.usage.month}: ≈${(status.usage.spentUsd ?? 0).toFixed(2)} из ${status.usage.budgetUsd}
                </div>
              )}
              {status.usage && status.usage.cap > 0 && (
                <div className="small faint">
                  Запросов: {status.usage.used} из {status.usage.cap}
                </div>
              )}
            </div>
          )}

          {(status?.models?.length ?? 0) > 0 && (
            <>
              <div className="small faint" style={{ marginTop: 10 }}>
                Модель (список задаёт сервер)
              </div>
              <select value={s.aiModel ?? status!.model ?? ''} onChange={(e) => update((m) => void (m.settings.aiModel = e.target.value))} aria-label="Модель">
                {status!.models!.map((x) => (
                  <option key={x} value={x}>
                    {x}
                  </option>
                ))}
              </select>
            </>
          )}

          <div className="small faint" style={{ marginTop: 10 }}>
            Мой лимит запросов в месяц (0 — без лимита)
          </div>
          <input
            type="text"
            inputMode="numeric"
            defaultValue={String(s.aiMonthlyRequestLimit)}
            onBlur={(e) => update((m) => void (m.settings.aiMonthlyRequestLimit = Math.max(0, Math.floor(Number(e.target.value.replace(/\s/g, '')) || 0))))}
            aria-label="Лимит запросов в месяц"
          />
          <label className="check" style={{ marginTop: 8 }}>
            <input type="checkbox" checked={memory.consent.shareProfileWithAI} onChange={(e) => update((m) => void (m.consent.shareProfileWithAI = e.target.checked))} />
            <span>Передавать ИИ краткий срез памяти (тема урока, её предпосылки, слабые места). Без переписки, ответов и личных данных.</span>
          </label>
        </>
      )}

      <div className="small dim" style={{ marginTop: 10 }}>
        Запросов к ИИ в этом месяце: {used}
        {s.aiMonthlyRequestLimit > 0 ? ` из ${s.aiMonthlyRequestLimit}` : ''}
        {failed ? ` · с ошибкой: ${failed}` : ''}
        {tokens ? ` · токенов: ${tokens.toLocaleString('ru-RU')}` : ''}
      </div>
      <p className="small faint">
        Ключ API хранится только на сервере, в приложение его вводить не нужно. Расходы возникают только на твоём аккаунте Anthropic и только в режиме ИИ. Точный лимит трат задаётся в консоли Anthropic.
      </p>
      {s.mentorMode === 'ai' && (
        <button
          className="btn block ghost danger"
          onClick={() =>
            update((m) => {
              m.settings.mentorMode = 'local';
              m.consent.shareProfileWithAI = false;
            })
          }
        >
          Отключить ИИ
        </button>
      )}
    </div>
  );
}
