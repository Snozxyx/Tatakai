import { expect, test } from 'bun:test';
import { morpherCollectionColumns, morpherLastRowStart } from '../src/lib/morpherHomeLayout';

test('Nine posters make two balanced rows instead of a full row followed by a half row', () => {
  const columns = morpherCollectionColumns(9, 1160, 172, 16, 'grid');
  expect(columns).toBe(5);
  expect(morpherLastRowStart(9, columns)).toEqual({ index: 5, column: 2 });
});

test('A single reading card keeps the same footprint as a populated reading grid', () => {
  expect(morpherCollectionColumns(1, 1160, 320, 16, 'grid')).toBe(3);
  expect(morpherCollectionColumns(6, 1160, 320, 16, 'grid')).toBe(3);
  expect(morpherLastRowStart(1, 3)).toBeUndefined();
});

test('Landscape episodes and reading cards do not inherit portrait column counts', () => {
  expect(morpherCollectionColumns(4, 1160, 260, 16, 'grid')).toBe(4);
  expect(morpherCollectionColumns(6, 1160, 320, 16, 'grid')).toBe(3);
  expect(morpherCollectionColumns(6, 1160, 172, 16, 'grid')).toBe(6);
});

test('Responsive shelves fill complete visible slots and retain additional cards in one row', () => {
  expect(morpherCollectionColumns(9, 1160, 172, 16, 'shelf')).toBe(6);
  expect(morpherCollectionColumns(9, 720, 172, 16, 'shelf')).toBe(3);
  expect(morpherCollectionColumns(6, 328, 280, 16, 'shelf')).toBe(1);
  expect(morpherCollectionColumns(9, 328, 150, 16, 'shelf')).toBe(2);
});

test('Visible and temporarily hidden collections always have at least one usable column', () => {
  for (const width of [0, -1, NaN, 120, 328, 720, 1160]) {
    for (const count of [0, 1, 4, 6, 9, 24]) {
      const columns = morpherCollectionColumns(count, width, 320, 16, 'grid');
      expect(Number.isFinite(columns)).toBe(true);
      expect(columns).toBeGreaterThanOrEqual(1);
      if (width >= 320) expect((width - (columns - 1) * 16) / columns).toBeGreaterThanOrEqual(320);
    }
  }
});
