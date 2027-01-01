import test from 'node:test';
import assert from 'node:assert';
import { filterKits, sortKits, validateKitUpload } from '../public/js/catalog-helpers.js';

const sampleKits = [
  { id: '1', title: 'Trap Essentials', producer: 'Metro', username: 'metro', type: 'Drumkit', price: '$20', rawPrice: 20, downloads: '1.2k', likes: 150, createdAt: 1000 },
  { id: '2', title: 'LoFi Chords', producer: 'ChillBoy', username: 'chillboy', type: 'Samples', price: 'FREE', rawPrice: 0, downloads: '3.5k', likes: 420, createdAt: 3000 },
  { id: '3', title: '808 Vault', producer: 'Metro', username: 'metro', type: 'Soundkit', price: '$15', rawPrice: 15, downloads: '500', likes: 89, createdAt: 2000 }
];

test('filterKits - query search', () => {
  const result = filterKits(sampleKits, { query: 'lofi' });
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].id, '2');
});

test('filterKits - tag filter', () => {
  const result = filterKits(sampleKits, { tag: 'samples' });
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].id, '2');
});

test('filterKits - producer filter', () => {
  const result = filterKits(sampleKits, { producer: 'metro' });
  assert.strictEqual(result.length, 2);
});

test('filterKits - free/paid filter', () => {
  const freeKits = filterKits(sampleKits, { tag: 'free' });
  assert.strictEqual(freeKits.length, 1);
  assert.strictEqual(freeKits[0].id, '2');

  const paidKits = filterKits(sampleKits, { tag: 'paid' });
  assert.strictEqual(paidKits.length, 2);
});

test('sortKits - newest vs downloads', () => {
  const newest = sortKits(sampleKits, 'newest');
  assert.strictEqual(newest[0].id, '2'); // createdAt: 3000

  const byDownloads = sortKits(sampleKits, 'downloads');
  assert.strictEqual(byDownloads[0].id, '2'); // 3.5k
});

test('validateKitUpload - success case', () => {
  const res = validateKitUpload({
    title: 'My Soundkit',
    price: 10,
    coverFile: { name: 'art.png', size: 1024 },
    archiveFile: { name: 'kit.zip', size: 10240 },
    demoFiles: [{ name: 'demo.mp3', size: 2048 }]
  });
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.errors.length, 0);
});

test('validateKitUpload - missing title & bad zip extension', () => {
  const res = validateKitUpload({
    title: '',
    price: 0,
    archiveFile: { name: 'kit.rar', size: 1024 }
  });
  assert.strictEqual(res.valid, false);
  assert.ok(res.errors.some(e => e.includes('Kit title')));
  assert.ok(res.errors.some(e => e.includes('.zip')));
});

test('validateKitUpload - oversized cover & max demo files', () => {
  const res = validateKitUpload({
    title: 'Huge Kit',
    price: 0,
    coverFile: { name: 'art.png', size: 10 * 1024 * 1024 }, // 10MB
    demoFiles: [
      { name: '1.mp3', size: 100 },
      { name: '2.mp3', size: 100 },
      { name: '3.mp3', size: 100 },
      { name: '4.mp3', size: 100 }
    ]
  });
  assert.strictEqual(res.valid, false);
  assert.ok(res.errors.some(e => e.includes('5 MB')));
  assert.ok(res.errors.some(e => e.includes('Maximum 3 demo')));
});
