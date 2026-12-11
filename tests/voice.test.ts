import { describe, it, expect, vi } from 'vitest';
import { speakableText, startListening, canListen, speak } from '../src/ui/voice';

describe('Голос в окне наставника', () => {
  it('для чтения вслух убираются пометки, ссылки и разметка', () => {
    expect(speakableText('[факт] Свет — волна.\n\nСм. https://example.org **важно**')).toBe('Свет — волна.. См. важно');
  });

  it('без распознавания речи — понятная подсказка про диктовку клавиатуры, без падения', () => {
    expect(canListen()).toBe(false);
    const onError = vi.fn();
    const stop = startListening({ onText: () => undefined, onEnd: () => undefined, onError });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('клавиатуре'), true);
    expect(() => stop()).not.toThrow();
  });

  it('озвучка без поддержки браузера просто не включается (звук никогда не идёт сам)', () => {
    expect(speak('1', 'текст', () => undefined)).toBe(false);
  });
});
