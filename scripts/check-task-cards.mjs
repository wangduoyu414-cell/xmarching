// Only active development work needs a card. Other features stay in the catalog.
export function checkTaskCards(md, byId, check) {
  const gates = new Set();
  for (const [, slug, id] of md
    .get('docs/release.md')
    .matchAll(/<a id="(x\d+)"><\/a>\*\*(X\d+) /g)) {
    check(id.toLowerCase() === slug, '外验编号错位 ' + id);
    gates.add(id);
  }
  const cards = new Set();
  const owners = new Map();
  const scenarios = new Map();
  for (const block of md
    .get('docs/tasks.md')
    .split(/^<a id="/m)
    .slice(1)) {
    const [, slug, id] = block.match(/^(t\d+)"><\/a>\s+### (T\d+)　/) ?? [];
    if (!id) {
      check(false, '任务卡格式错误 ' + block.slice(0, 30));
      continue;
    }
    check(!cards.has(id) && id.toLowerCase() === slug, '任务卡重复或错位 ' + id);
    cards.add(id);
    check(block.includes('](../') && block.includes('**验收**'), id + ' 缺少落点或验收');
    const [, gate, target] = block.match(/\[外验 (X\d+)\]\(release\.md#(x\d+)\)/) ?? [];
    check(gates.has(gate) && gate.toLowerCase() === target, id + ' 外验错位');
    const features = [...block.matchAll(/\[([A-H]\d\d)\]\(catalog\.md#(\w+)\)/g)];
    check(features.length, id + ' 缺少关联功能');
    for (const [, feature, anchor] of features) {
      check(byId.has(feature) && feature.toLowerCase() === anchor, id + ' 归属错位 ' + feature);
      check(!owners.has(feature), '重复派工 ' + feature);
      owners.set(feature, id);
      const scope = byId.get(feature);
      if (!scenarios.has(scope)) scenarios.set(scope, new Set());
      scenarios.get(scope).add(id);
    }
  }
  function verify(key, text, expected) {
    const links = [...text.matchAll(/\[(T\d+)\]\(tasks\.md#(\w+)\)/g)];
    check(
      links.length === expected.size &&
        new Set(links.map((m) => m[1])).size === links.length &&
        links.every(([, id, slug]) => id.toLowerCase() === slug && expected.has(id)),
      '任务关联不一致 ' + key,
    );
  }
  for (const [, feature, line] of md
    .get('docs/catalog.md')
    .matchAll(/^\| <a [^>]+><\/a>\*\*([A-H]\d\d)\*\*(.*)$/gm)) {
    verify(feature, line, new Set(owners.has(feature) ? [owners.get(feature)] : []));
  }
  for (const block of md
    .get('docs/plan.md')
    .split(/^### (?=[POIS]\d\d)/m)
    .slice(1)) {
    const key = block.slice(0, 3);
    verify(key, block, scenarios.get(key) ?? new Set());
  }
  return { cards: cards.size, gates: gates.size };
}
