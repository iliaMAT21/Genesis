import type { ComponentType } from 'react';
import type { DisciplineId, WidgetId } from '../../../core/types';
import { ClaimSorter, BatAndBall, TechChain, Exponential } from './simple';
import { Eratosthenes, CosmicScale, Neuron } from './svgWidgets';
import { NewtonCannon, NaturalSelection } from './canvasWidgets';
import { Coins, Bits, Lever } from './handsOn';

export interface WidgetDef {
  title: string;
  description: string;
  discipline: DisciplineId;
  lessonId: string;
  Component: ComponentType;
}

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  'newton-cannon': { title: 'Пушка Ньютона', description: 'Как запустить спутник, стреляя с горы', discipline: 'physics', lessonId: 'physics', Component: NewtonCannon },
  eratosthenes: { title: 'Опыт Эратосфена', description: 'Измерь Землю палкой и тенью', discipline: 'math', lessonId: 'math', Component: Eratosthenes },
  'cosmic-scale': { title: 'Масштабы Вселенной', description: 'От атома до наблюдаемой Вселенной', discipline: 'astro', lessonId: 'universe', Component: CosmicScale },
  exponential: { title: 'Бумага до Луны', description: 'Сила экспоненты', discipline: 'math', lessonId: 'math', Component: Exponential },
  'natural-selection': { title: 'Естественный отбор', description: 'Стань хищником и посмотри, как меняется популяция', discipline: 'bio', lessonId: 'life', Component: NaturalSelection },
  neuron: { title: 'Собери нейрон', description: 'Веса, порог и первый шаг к ИИ', discipline: 'neuro', lessonId: 'brain', Component: Neuron },
  'bat-and-ball': { title: 'Бита и мяч', description: 'Поймай свою интуицию на ошибке', discipline: 'psych', lessonId: 'mind', Component: BatAndBall },
  'claim-sorter': { title: 'Факт или гипотеза?', description: 'Разложи утверждения по полкам', discipline: 'philo', lessonId: 'knowledge', Component: ClaimSorter },
  'tech-chain': { title: 'От открытия до радио', description: 'Восстанови цепочку изобретения', discipline: 'eng', lessonId: 'tech', Component: TechChain },
  coins: { title: 'Помнит ли монета?', description: 'Бросай монету и проверь, влияет ли прошлое на следующий бросок', discipline: 'math', lessonId: 'probability', Component: Coins },
  bits: { title: 'Восемь лампочек', description: 'Собери число из включённых и выключенных лампочек', discipline: 'math', lessonId: 'binary', Component: Bits },
  lever: { title: 'Рычаг', description: 'Подними камень в четыре раза тяжелее своей силы', discipline: 'eng', lessonId: 'mechanisms', Component: Lever },
};
