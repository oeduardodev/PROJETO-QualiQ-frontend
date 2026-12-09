import { describe, expect, it } from 'vitest';
import {
  buildOrganogram,
  isDescendant,
  withoutSubtree,
  type OrganogramNode,
} from './organogram.models';

const node = (id: string, parent_id: string | null, position = id): OrganogramNode => ({
  id,
  parent_id,
  position,
  person_name: '',
  department: '',
  color: '#168a7a',
  headcount: 0,
  vacancies: 0,
  order_index: 0,
});

describe('organogram hierarchy', () => {
  it('keeps ancestors visible when a descendant matches the search', () => {
    const tree = buildOrganogram(
      [node('presidencia', null), node('gerencia', 'presidencia', 'Gerência de Qualidade')],
      'qualidade',
    );
    expect(tree.map((branch) => branch.node.id)).toEqual(['presidencia']);
    expect(tree[0].children.map((branch) => branch.node.id)).toEqual(['gerencia']);
  });

  it('rejects a move beneath a descendant and tolerates cyclic imported data', () => {
    const nodes = [node('a', null), node('b', 'a'), node('c', 'b')];
    expect(isDescendant(nodes, 'a', 'c')).toBe(true);
    expect(isDescendant(nodes, 'c', 'a')).toBe(false);
    expect(buildOrganogram([node('a', 'b'), node('b', 'a')])).toHaveLength(2);
  });

  it('removes the entire subordinate branch but preserves other branches', () => {
    const nodes = [
      node('root', null),
      node('left', 'root'),
      node('leaf', 'left'),
      node('right', 'root'),
    ];
    expect(withoutSubtree(nodes, 'left').map((item) => item.id)).toEqual(['root', 'right']);
  });
});
