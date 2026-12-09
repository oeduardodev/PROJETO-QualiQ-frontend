export interface OrganogramNode {
  id: string;
  parent_id: string | null;
  position: string;
  person_name: string;
  department: string;
  color: string;
  headcount: number;
  vacancies: number;
  order_index: number;
}

export interface OrganogramVersion {
  id: string;
  establishment_id: string;
  chart_id: string;
  version_number: number;
  title: string;
  description: string;
  change_note: string;
  nodes: OrganogramNode[];
  created_by: string;
  created_at: string;
}

export interface OrganogramBranch {
  node: OrganogramNode;
  children: OrganogramBranch[];
}

export function buildOrganogram(nodes: OrganogramNode[], search = ''): OrganogramBranch[] {
  const byId = new Map(
    nodes.map((node) => [node.id, { node, children: [] as OrganogramBranch[] }]),
  );
  const roots: OrganogramBranch[] = [];
  for (const branch of byId.values()) {
    const parent = branch.node.parent_id ? byId.get(branch.node.parent_id) : null;
    if (parent && parent !== branch && !isDescendant(nodes, branch.node.id, parent.node.id))
      parent.children.push(branch);
    else roots.push(branch);
  }
  const sort = (items: OrganogramBranch[]): void => {
    items.sort(
      (a, b) =>
        a.node.order_index - b.node.order_index || a.node.position.localeCompare(b.node.position),
    );
    items.forEach((item) => sort(item.children));
  };
  sort(roots);
  const term = search.trim().toLocaleLowerCase('pt-BR');
  if (!term) return roots;
  const filter = (items: OrganogramBranch[]): OrganogramBranch[] =>
    items.flatMap((branch) => {
      const children = filter(branch.children);
      const ownText =
        `${branch.node.position} ${branch.node.person_name} ${branch.node.department}`.toLocaleLowerCase(
          'pt-BR',
        );
      return ownText.includes(term) || children.length ? [{ ...branch, children }] : [];
    });
  return filter(roots);
}

export function isDescendant(
  nodes: OrganogramNode[],
  nodeId: string,
  candidateId: string,
): boolean {
  const parents = new Map(nodes.map((node) => [node.id, node.parent_id]));
  let current: string | null | undefined = candidateId;
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    if (current === nodeId) return true;
    seen.add(current);
    current = parents.get(current);
  }
  return false;
}

export function withoutSubtree(nodes: OrganogramNode[], nodeId: string): OrganogramNode[] {
  const removed = new Set([nodeId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of nodes) {
      if (node.parent_id && removed.has(node.parent_id) && !removed.has(node.id)) {
        removed.add(node.id);
        changed = true;
      }
    }
  }
  return nodes.filter((node) => !removed.has(node.id));
}
