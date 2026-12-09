import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { App } from '../src/App';
import { MemoryProvider } from '../src/ui/MemoryContext';
import { __resetDbConnection } from '../src/core/memory/db';

beforeEach(() => {
  cleanup();
  globalThis.indexedDB = new IDBFactory();
  __resetDbConnection();
  window.location.hash = '';
  window.scrollTo = () => {};
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});

const renderApp = () =>
  render(
    <MemoryProvider>
      <App />
    </MemoryProvider>,
  );

async function completeOnboarding() {
  renderApp();
  await screen.findByText('Добро пожаловать во Вселенную знаний');
  fireEvent.click(screen.getByText('Дальше'));
  fireEvent.click(screen.getByText('Дальше'));
  fireEvent.click(screen.getByText('Дальше'));
  expect(screen.getByText('Зачем тебе это?')).toBeTruthy();
  fireEvent.click(screen.getByText('Глубоко в науку'));
  fireEvent.click(screen.getByText('Дальше'));
  fireEvent.click(screen.getByText('Начать исследование'));
  // После знакомства — экран «Как устроен GENESIS».
  expect(await screen.findByText('Один день в GENESIS')).toBeTruthy();
  fireEvent.click(screen.getByText('Понятно, начинаем'));
}

describe('интерфейс', () => {
  it('онбординг → главный экран с первым уроком маршрута', async () => {
    await completeOnboarding();
    expect(await screen.findByText(/День 1: Что такое знания/, { selector: 'h3' })).toBeTruthy();
    expect(screen.getByText(/День 1 из 30/)).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^.?(Сегодня|Карта|Лаборатория|Наставник|Память)$/ }).length).toBe(5);
    expect(screen.getByText('План на сегодня')).toBeTruthy();
    expect(screen.getByText(/Цель: глубоко в науку/)).toBeTruthy();
  });

  it('объяснение: ключевые идеи видны только после своего текста', async () => {
    await completeOnboarding();
    await screen.findByText(/День 1: Что такое знания/, { selector: 'h3' });
    act(() => {
      window.location.hash = '#/lesson/knowledge?mode=quick';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await screen.findByText('Ты уверен — но знаешь ли ты?');
    for (let i = 0; i < 12 && !screen.queryByLabelText('Твоё объяснение'); i++) {
      const answer = screen.queryByText(/Это хорошо объясняло наблюдения/);
      if (screen.queryByText('Выбери ответ') && answer) fireEvent.click(answer);
      fireEvent.click(screen.getByText(/Дальше|К проверке/));
    }
    expect(screen.queryByText(/Честно отметь/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Твоё объяснение'), { target: { value: 'Знание — это убеждение, которое можно проверить и которое выдержало проверку.' } });
    fireEvent.click(screen.getByText('Сравнить с ключевыми идеями'));
    expect(screen.getByText(/Честно отметь/)).toBeTruthy();
  });

  it('урок: быстрый режим, проверка блокирует «Дальше» до ответа', async () => {
    await completeOnboarding();
    await screen.findByText(/День 1: Что такое знания/, { selector: 'h3' });
    act(() => {
      window.location.hash = '#/lesson/knowledge?mode=quick';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(await screen.findByText('Ты уверен — но знаешь ли ты?')).toBeTruthy();
    // Переходим к встроенной проверке.
    for (let i = 0; i < 10 && !screen.queryByText('Выбери ответ'); i++) fireEvent.click(screen.getByText(/Дальше|К проверке/));
    expect(screen.getByText('Выбери ответ').closest('button')?.disabled).toBe(true);
    fireEvent.click(screen.getByText(/Это хорошо объясняло наблюдения/));
    expect(screen.getByText(/Модель была разумной/)).toBeTruthy();
  });

  it('наставник в демо-режиме помечен как «не ИИ»', async () => {
    await completeOnboarding();
    await screen.findByText(/День 1: Что такое знания/, { selector: 'h3' });
    act(() => {
      window.location.hash = '#/tutor';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(await screen.findByText(/Демо-режим · не ИИ/)).toBeTruthy();
  });

  it('карта знаний показывает 12 галактик', async () => {
    await completeOnboarding();
    await screen.findByText(/День 1: Что такое знания/, { selector: 'h3' });
    act(() => {
      window.location.hash = '#/map';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(await screen.findByText('Вселенная знаний')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /понимание \d+%/ })).toHaveLength(12);
  });
});
