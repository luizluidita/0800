import type { Category } from './types';

/** Grupos dos filtros rápidos do Início (pelas slugs das 16 categorias). */
export const GROUPS = [
  { key: 'produtos', label: 'Produtos', slugs: ['eletronicos', 'casa', 'moda', 'esportes', 'infantil', 'animais'] },
  { key: 'comida', label: 'Comida', slugs: ['comida'] },
  { key: 'servicos', label: 'Serviços', slugs: ['reformas', 'beleza', 'limpeza', 'fretes', 'conserto', 'aulas', 'festas'] },
  { key: 'veiculos', label: 'Veículos', slugs: ['veiculos'] },
  { key: 'imoveis', label: 'Imóveis', slugs: ['imoveis'] },
] as const;

export type GroupKey = (typeof GROUPS)[number]['key'];

/** Seções da folha de categorias. */
export const SHEET_SECTIONS = [
  { title: 'Produtos', slugs: ['eletronicos', 'casa', 'moda', 'veiculos', 'imoveis', 'esportes', 'infantil', 'animais'] },
  { title: 'Comida e serviços', slugs: ['comida', 'reformas', 'beleza', 'limpeza', 'fretes', 'conserto', 'aulas', 'festas'] },
] as const;

export function groupIds(key: GroupKey, categories: Category[]): number[] {
  const slugs: readonly string[] = GROUPS.find((g) => g.key === key)?.slugs ?? [];
  return categories.filter((c) => slugs.includes(c.slug)).map((c) => c.id);
}
