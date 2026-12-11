/**
 * Голос в окне наставника — только средствами браузера, без платных сервисов.
 *  • Ввод голосом: Web Speech API (SpeechRecognition). В Safari он есть, но в приложении с экрана «Домой»
 *    iOS его часто не пускает (ошибка service-not-allowed) — тогда подсказываем диктовку клавиатуры iPhone.
 *  • Озвучка ответа: speechSynthesis, голос ru-RU устройства. ТОЛЬКО по нажатию «Прослушать», никогда сама.
 */

/* ───────────── Ввод голосом ───────────── */

interface RecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResultLike> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => RecognitionLike;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function canListen(): boolean {
  return !!recognitionCtor();
}

export interface ListenHandlers {
  /** Весь распознанный текст на данный момент (окончательный + промежуточный). */
  onText: (text: string) => void;
  onEnd: () => void;
  /** Понятное сообщение об ошибке; unsupported — голосовой ввод здесь недоступен совсем. */
  onError: (message: string, unsupported: boolean) => void;
}

const ERRORS: Record<string, { text: string; unsupported?: boolean }> = {
  'not-allowed': { text: 'Нет доступа к микрофону. Разреши его в настройках браузера или продиктуй с клавиатуры: значок 🎤 на клавиатуре iPhone.' },
  'service-not-allowed': { text: 'В этом режиме iPhone не даёт сайтам распознавать речь. Нажми на поле ввода и затем 🎤 на клавиатуре — диктовка iPhone вставит текст.', unsupported: true },
  'no-speech': { text: 'Не расслышал. Попробуй ещё раз, ближе к микрофону.' },
  network: { text: 'Распознавание речи работает через интернет, а его сейчас нет. Можно написать текстом или продиктовать с клавиатуры.' },
  'audio-capture': { text: 'Микрофон не найден.' },
  aborted: { text: '' },
};

/** Начать слушать. Возвращает функцию «готово» (остановить и оставить текст). */
export function startListening(h: ListenHandlers): () => void {
  const Ctor = recognitionCtor();
  if (!Ctor) {
    h.onError('Этот браузер не умеет распознавать речь. Нажми на поле ввода и затем 🎤 на клавиатуре — диктовка вставит текст.', true);
    return () => undefined;
  }
  const rec = new Ctor();
  rec.lang = 'ru-RU';
  rec.interimResults = true;
  rec.continuous = true;
  let finalText = '';
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    h.onText((finalText + interim).replace(/\s+/g, ' ').trim());
  };
  rec.onerror = (e) => {
    const err = ERRORS[e.error] ?? { text: `Распознавание речи не сработало (${e.error}).` };
    if (err.text) h.onError(err.text, !!err.unsupported);
  };
  rec.onend = () => h.onEnd();
  try {
    rec.start();
  } catch {
    h.onError('Не удалось включить микрофон.', false);
    h.onEnd();
  }
  return () => {
    try {
      rec.stop();
    } catch {
      /* уже остановлен */
    }
  };
}

/* ───────────── Озвучка ответа ───────────── */

export function canSpeak(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

/** Текст для чтения вслух: без служебных пометок, разметки и ссылок. */
export function speakableText(text: string): string {
  return text
    .replace(/\[(факт|гипотеза|философский вопрос|модель|теория)\]/gi, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[*_#`>«»]/g, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();
}

function russianVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('ru'));
  // Локальные голоса работают без интернета; среди них предпочитаем «улучшенные».
  return voices.find((v) => v.localService && /enhanced|premium|улучш/i.test(v.name)) ?? voices.find((v) => v.localService) ?? voices[0];
}

let speakingId: string | null = null;

/** Прочитать вслух. Повторный вызов прерывает предыдущее чтение. */
export function speak(id: string, text: string, onEnd: () => void): boolean {
  if (!canSpeak()) return false;
  const synth = window.speechSynthesis;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(speakableText(text));
  u.lang = 'ru-RU';
  const v = russianVoice();
  if (v) u.voice = v;
  u.rate = 1;
  const done = () => {
    if (speakingId === id) speakingId = null;
    onEnd();
  };
  u.onend = done;
  u.onerror = done;
  speakingId = id;
  synth.speak(u);
  return true;
}

export function stopSpeaking() {
  speakingId = null;
  if (canSpeak()) window.speechSynthesis.cancel();
}
