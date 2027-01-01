import test from 'node:test';
import assert from 'node:assert';
import {
  MAX_MESSAGE_LENGTH,
  countTotalUnread,
  createMessagesService,
  filterConversations,
  findDirectConversation,
  isUserOnline,
  validateMessageBody
} from '../public/js/messages-service.js';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

test('validateMessageBody rejects empty/whitespace and oversized messages', () => {
  assert.strictEqual(validateMessageBody('   \n\t ').valid, false);
  assert.strictEqual(validateMessageBody('a'.repeat(MAX_MESSAGE_LENGTH + 1)).valid, false);
  const ok = validateMessageBody('  Yo fire 808s!  ');
  assert.strictEqual(ok.valid, true);
  assert.strictEqual(ok.body, 'Yo fire 808s!');
});

test('openConversation prevents self-messaging and duplicate 1-on-1 threads', async () => {
  const storage = createMemoryStorage();
  const service = createMessagesService({ storage });

  await assert.rejects(
    () => service.openConversation('user-1', { id: 'user-1', username: 'me' }),
    /cannot message yourself/i
  );

  const first = await service.openConversation('user-1', {
    id: 'peer-2',
    username: 'eviltwan',
    display_name: 'eviltwan'
  });
  const second = await service.openConversation('user-1', {
    id: 'peer-2',
    username: 'eviltwan',
    display_name: 'eviltwan'
  });

  assert.strictEqual(first.id, second.id);
  const list = await service.listConversations('user-1');
  assert.strictEqual(list.length, 1);
  assert.ok(findDirectConversation(list, 'peer-2'));
});

test('sendMessage persists across fresh service instance and markConversationRead clears unread', async () => {
  const storage = createMemoryStorage();
  const svc1 = createMessagesService({ storage });
  const conv = await svc1.openConversation('user-1', {
    id: 'peer-2',
    username: 'eviltwan',
    display_name: 'EvilTwan'
  });

  const sent = await svc1.sendMessage('user-1', conv.id, 'Need those stems!');
  assert.strictEqual(sent.failed, false);
  assert.strictEqual(sent.message.body, 'Need those stems!');

  // Fresh service instance reading from the same storage
  const svc2 = createMessagesService({ storage });
  const list = await svc2.listConversations('user-1');
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].lastMessage, 'Need those stems!');
  const msgs = await svc2.loadMessages('user-1', conv.id);
  assert.strictEqual(msgs.length, 1);
  assert.strictEqual(msgs[0].body, 'Need those stems!');

  // Simulate unread count and verify markConversationRead clears it
  const raw = JSON.parse(storage.getItem('drumvault-dm-v1:user-1'));
  raw.conversations[0].unreadCount = 3;
  storage.setItem('drumvault-dm-v1:user-1', JSON.stringify(raw));

  const withUnread = await svc2.listConversations('user-1');
  assert.strictEqual(countTotalUnread(withUnread), 3);

  await svc2.markConversationRead('user-1', conv.id);
  const afterRead = await svc2.listConversations('user-1');
  assert.strictEqual(countTotalUnread(afterRead), 0);
});

test('filterConversations filters by producer name, handle, or message preview', () => {
  const convs = [
    { id: '1', peer: { id: 'p1', username: 'eviltwan', displayName: 'Evil Twan' }, lastMessage: 'Check the 808 kit' },
    { id: '2', peer: { id: 'p2', username: 'aaronlewis', displayName: 'Aaron' }, lastMessage: 'Sent stems' }
  ];
  assert.strictEqual(filterConversations(convs, 'twan').length, 1);
  assert.strictEqual(filterConversations(convs, 'stems').length, 1);
  assert.strictEqual(filterConversations(convs, 'missing').length, 0);
});

test('isUserOnline detects recent last_seen within 5 minutes', () => {
  const now = Date.UTC(2027, 0, 1, 12, 0, 0);
  assert.strictEqual(isUserOnline(new Date(now - 60_000).toISOString(), 'online', now), true);
  assert.strictEqual(isUserOnline(new Date(now - 10 * 60_000).toISOString(), 'offline', now), false);
});
