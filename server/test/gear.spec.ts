import 'reflect-metadata';
import { gearMatches } from '../src/domain/ecosystem/gear';
import { sniffFile } from '../src/domain/files/sniff';
function glb(value: object) {
  const json = Buffer.from(
    JSON.stringify(value).padEnd(Math.ceil(JSON.stringify(value).length / 4) * 4, ' '),
  );
  const result = Buffer.alloc(20 + json.length);
  [0x46546c67, 2, result.length, json.length, 0x4e4f534a].forEach((n, i) =>
    result.writeUInt32LE(n, i * 4),
  );
  json.copy(result, 20);
  return result;
}
test('gear search matches localized names or slugs without case sensitivity', () => {
  const model = { slug: 'marching-snare', name: { 'zh-CN': '行进小鼓', en: 'Marching snare' } };
  expect(gearMatches(model, ' SNARE ')).toBe(true);
  expect(gearMatches(model, '小鼓')).toBe(true);
  expect(gearMatches(model, 'trumpet')).toBe(false);
});
test('GLB uploads accept self-contained version 2 and reject truncated or external content', () => {
  const valid = glb({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }] });
  expect(sniffFile(valid, 'model/gltf-binary')).not.toBeNull();
  expect(sniffFile(valid.subarray(0, valid.length - 1), 'model/gltf-binary')).toBeNull();
  expect(
    sniffFile(
      glb({ asset: { version: '2.0' }, images: [{ uri: 'https://example.com/track' }] }),
      'model/gltf-binary',
    ),
  ).toBeNull();
  const bad = Buffer.from(valid);
  bad.writeUInt32LE(1, 4);
  expect(sniffFile(bad, 'model/gltf-binary')).toBeNull();
});
