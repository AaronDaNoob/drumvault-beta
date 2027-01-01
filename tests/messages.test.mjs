import test from 'node:test';
import assert from 'node:assert';
import {
  MAX_MESSAGE_LENGTH,
  countTotalUnread,
  createMessagesService,
  filterConversations,
  findDirectConversation,
  formatLastOnline,
  getVisiblePresence,
  isMessageSeen,
  isUserOnline,
  normalizePresenceStatus,
  toggleReactionMap,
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

test('Supabase direct insert fallback works without RETURNING select and preserves failed messages on error', async () => {
  const storage = createMemoryStorage();
  const db = {
    conversations: [],
    participants: [],
    messages: [],
    profiles: [{ id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan', avatar_url: '' }]
  };
  let failMessageInsert = false;

  const supabaseClient = {
    async rpc() {
      return { data: null, error: { code: 'PGRST202', message: 'RPC not found' } };
    },
    from(table) {
      const filters = {};
      const builder = {
        _op: 'select',
        _payload: null,
        _selected: false,
        select() { this._selected = true; return this; },
        insert(payload) { this._op = 'insert'; this._payload = payload; return this; },
        update(payload) { this._op = 'update'; this._payload = payload; return this; },
        eq(col, val) { filters[col] = val; return this; },
        in(col, vals) { filters[col + '_in'] = vals; return this; },
        is() { return this; },
        order() { return this; },
        async single() {
          const res = await builder._exec();
          if (res.error) return { data: null, error: res.error };
          return { data: Array.isArray(res.data) ? res.data[0] : res.data, error: null };
        },
        then(onFulfilled, onRejected) {
          return builder._exec().then(onFulfilled, onRejected);
        },
        async _exec() {
          if (this._op === 'insert') {
            if (table === 'conversations') {
              const row = { created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...this._payload };
              db.conversations.push(row);
              return { data: null, error: null };
            }
            if (table === 'conversation_participants') {
              if (Array.isArray(this._payload)) db.participants.push(...this._payload);
              else db.participants.push(this._payload);
              return { data: null, error: null };
            }
            if (table === 'messages') {
              if (failMessageInsert) return { data: null, error: { message: 'Temporary DB error' } };
              if (this._selected) {
                return { data: null, error: { code: '42501', message: 'Select blocked on insert' } };
              }
              const row = { created_at: new Date().toISOString(), deleted_at: null, ...this._payload };
              db.messages.push(row);
              return { data: [row], error: null };
            }
          }
          if (this._op === 'update') {
            return { data: null, error: null };
          }
          if (table === 'conversation_participants') {
            let rows = db.participants;
            if (filters.user_id) rows = rows.filter((r) => r.user_id === filters.user_id);
            if (filters.conversation_id_in) rows = rows.filter((r) => filters.conversation_id_in.includes(r.conversation_id));
            return { data: rows, error: null };
          }
          if (table === 'conversations') {
            let rows = db.conversations;
            if (filters.id_in) rows = rows.filter((r) => filters.id_in.includes(r.id));
            return { data: rows, error: null };
          }
          if (table === 'messages') {
            let rows = db.messages;
            if (filters.conversation_id) rows = rows.filter((r) => r.conversation_id === filters.conversation_id);
            if (filters.conversation_id_in) rows = rows.filter((r) => filters.conversation_id_in.includes(r.conversation_id));
            return { data: rows, error: null };
          }
          if (table === 'profiles') {
            return { data: db.profiles, error: null };
          }
          return { data: [], error: null };
        }
      };
      return builder;
    }
  };

  const service = createMessagesService({ supabaseClient, storage });
  const conv = await service.openConversation('user-1', { id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan' });
  assert.strictEqual(conv.localOnly, false);
  assert.strictEqual(db.conversations.length, 1);
  assert.strictEqual(db.participants.length, 2);

  const ok = await service.sendMessage('user-1', conv.id, 'Yo sending via fallback!');
  assert.strictEqual(ok.failed, false);
  assert.strictEqual(db.messages.length, 1);

  failMessageInsert = true;
  const bad = await service.sendMessage('user-1', conv.id, 'This fails temporarily');
  assert.strictEqual(bad.failed, true);

  const listAfter = await service.listConversations('user-1');
  assert.strictEqual(listAfter.length, 1);
  const msgs = await service.loadMessages('user-1', conv.id);
  assert.strictEqual(msgs.length, 2);
  assert.strictEqual(msgs[1].status, 'failed');

  failMessageInsert = false;
  const retried = await service.sendMessage('user-1', conv.id, bad.message.body, { existingId: bad.message.id });
  assert.strictEqual(retried.failed, false);
  assert.strictEqual(db.messages.length, 2);
});

test('listConversations skips orphaned remote conversations and openConversation cleans up failed participant insert', async () => {
  const storage = createMemoryStorage();
  let allowParticipants = false;
  const db = {
    conversations: [{ id: 'orphan-conv', created_by: 'user-1', created_at: new Date().toISOString(), updated_at: new Date().toISOString() }],
    participants: [{ conversation_id: 'orphan-conv', user_id: 'user-1', last_read_at: null }],
    messages: [],
    profiles: [{ id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan', avatar_url: '' }]
  };

  const supabaseClient = {
    async rpc() {
      return { data: null, error: { code: 'PGRST202', message: 'RPC not found' } };
    },
    from(table) {
      const filters = {};
      const builder = {
        _op: 'select',
        _payload: null,
        select() { return this; },
        insert(payload) { this._op = 'insert'; this._payload = payload; return this; },
        delete() { this._op = 'delete'; return this; },
        eq(col, val) { filters[col] = val; return this; },
        in(col, vals) { filters[col + '_in'] = vals; return this; },
        is() { return this; },
        order() { return this; },
        then(onFulfilled, onRejected) { return builder._exec().then(onFulfilled, onRejected); },
        async _exec() {
          if (this._op === 'insert') {
            if (table === 'conversations') {
              db.conversations.push({ created_at: new Date().toISOString(), updated_at: new Date().toISOString(), ...this._payload });
              return { data: null, error: null };
            }
            if (table === 'conversation_participants') {
              if (!allowParticipants) return { data: null, error: { code: '42501', message: 'RLS blocked peer insert' } };
              if (Array.isArray(this._payload)) db.participants.push(...this._payload);
              else db.participants.push(this._payload);
              return { data: null, error: null };
            }
          }
          if (this._op === 'delete' && table === 'conversations') {
            db.conversations = db.conversations.filter((c) => c.id !== filters.id);
            return { data: null, error: null };
          }
          if (table === 'conversation_participants') {
            let rows = db.participants;
            if (filters.user_id) rows = rows.filter((r) => r.user_id === filters.user_id);
            if (filters.conversation_id_in) rows = rows.filter((r) => filters.conversation_id_in.includes(r.conversation_id));
            return { data: rows, error: null };
          }
          if (table === 'conversations') {
            let rows = db.conversations;
            if (filters.id_in) rows = rows.filter((r) => filters.id_in.includes(r.id));
            return { data: rows, error: null };
          }
          if (table === 'messages') return { data: db.messages, error: null };
          if (table === 'profiles') return { data: db.profiles, error: null };
          return { data: [], error: null };
        }
      };
      return builder;
    }
  };

  const service = createMessagesService({ supabaseClient, storage });
  const initial = await service.listConversations('user-1');
  assert.strictEqual(initial.length, 0);

  const localConv = await service.openConversation('user-1', { id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan' });
  assert.strictEqual(localConv.localOnly, true);
  assert.strictEqual(db.conversations.length, 1);

  const localSent = await service.sendMessage('user-1', localConv.id, 'Draft local hello');
  assert.strictEqual(localSent.failed, false);

  allowParticipants = true;
  const upgraded = await service.openConversation('user-1', { id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan' });
  assert.strictEqual(upgraded.localOnly, false);
  const afterUpgrade = await service.listConversations('user-1');
  assert.strictEqual(afterUpgrade.length, 1);
  assert.strictEqual(afterUpgrade[0].id, upgraded.id);
});

test('sendMessage upgrades an existing localOnly conversation when Supabase becomes ready', async () => {
  const storage = createMemoryStorage();
  const db = {
    conversations: [],
    participants: [],
    messages: [],
    profiles: [{ id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan', avatar_url: '' }]
  };
  let sqlInstalled = false;

  const supabaseClient = {
    async rpc(name, args) {
      if (!sqlInstalled) return { data: null, error: { code: 'PGRST202', message: 'RPC missing' } };
      if (name === 'get_or_create_direct_conversation') {
        const cid = 'remote-conv-1';
        db.conversations.push({ id: cid, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
        db.participants.push(
          { conversation_id: cid, user_id: 'user-1', last_read_at: new Date().toISOString() },
          { conversation_id: cid, user_id: args.peer_id, last_read_at: null }
        );
        return { data: cid, error: null };
      }
      return { data: null, error: null };
    },
    from(table) {
      const filters = {};
      const builder = {
        _op: 'select',
        _payload: null,
        select() { return this; },
        insert(payload) { this._op = 'insert'; this._payload = payload; return this; },
        update() { this._op = 'update'; return this; },
        eq(col, val) { filters[col] = val; return this; },
        in(col, vals) { filters[col + '_in'] = vals; return this; },
        is() { return this; },
        order() { return this; },
        async single() {
          const res = await builder._exec();
          if (res.error) return { data: null, error: res.error };
          return { data: Array.isArray(res.data) ? res.data[0] : res.data, error: null };
        },
        then(onFulfilled, onRejected) {
          return builder._exec().then(onFulfilled, onRejected);
        },
        async _exec() {
          if (!sqlInstalled) return { data: null, error: { code: 'PGRST205', message: 'Table missing' } };
          if (this._op === 'insert' && table === 'messages') {
            const row = { created_at: new Date().toISOString(), deleted_at: null, ...this._payload };
            db.messages.push(row);
            return { data: [row], error: null };
          }
          if (this._op === 'update') return { data: null, error: null };
          if (table === 'conversation_participants') {
            let rows = db.participants;
            if (filters.user_id) rows = rows.filter((r) => r.user_id === filters.user_id);
            if (filters.conversation_id_in) rows = rows.filter((r) => filters.conversation_id_in.includes(r.conversation_id));
            return { data: rows, error: null };
          }
          if (table === 'conversations') return { data: db.conversations, error: null };
          if (table === 'messages') return { data: db.messages.filter((m) => m.conversation_id === filters.conversation_id || filters.conversation_id_in?.includes(m.conversation_id)), error: null };
          if (table === 'profiles') return { data: db.profiles, error: null };
          return { data: [], error: null };
        }
      };
      return builder;
    }
  };

  const service = createMessagesService({ supabaseClient, storage });
  const localConv = await service.openConversation('user-1', { id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan' });
  assert.strictEqual(localConv.localOnly, true);

  sqlInstalled = true;
  const sent = await service.sendMessage('user-1', localConv.id, 'Now synced to cloud!');
  assert.strictEqual(sent.failed, false);
  assert.strictEqual(sent.upgradedConversationId, 'remote-conv-1');
  assert.strictEqual(db.messages.length, 1);
  assert.strictEqual(db.messages[0].body, 'Now synced to cloud!');

  const list = await service.listConversations('user-1');
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].id, 'remote-conv-1');
  assert.strictEqual(list[0].localOnly, false);
});

test('presence statuses mask invisible as offline and formatLastOnline renders relative times', () => {
  const now = Date.now();
  assert.strictEqual(normalizePresenceStatus('DND'), 'dnd');
  assert.strictEqual(normalizePresenceStatus('invisible'), 'invisible');
  assert.strictEqual(normalizePresenceStatus('weird'), 'offline');

  assert.strictEqual(getVisiblePresence({ presence_status: 'online', last_seen_at: new Date(now).toISOString() }, now), 'online');
  assert.strictEqual(getVisiblePresence({ presence_status: 'dnd', last_seen_at: new Date(now).toISOString() }, now), 'dnd');
  assert.strictEqual(getVisiblePresence({ presence_status: 'invisible', last_seen_at: new Date(now).toISOString() }, now), 'offline');
  assert.strictEqual(getVisiblePresence({ presence_status: 'online', last_seen_at: new Date(now - 6 * 60_000).toISOString() }, now), 'offline');

  assert.strictEqual(formatLastOnline(new Date(now - 5 * 60_000).toISOString(), now), 'Last online 5m ago');
  assert.strictEqual(formatLastOnline(new Date(now - 2 * 3600_000).toISOString(), now), 'Last online 2h ago');
  assert.strictEqual(formatLastOnline(null, now), 'Offline');
});

test('isMessageSeen and suppressRemote respect invisible mode', async () => {
  const t1 = '2027-01-01T10:00:00.000Z';
  const t2 = '2027-01-01T10:05:00.000Z';
  assert.strictEqual(isMessageSeen({ senderId: 'user-1', createdAt: t1 }, null, 'user-1'), false);
  assert.strictEqual(isMessageSeen({ senderId: 'user-1', createdAt: t2 }, t1, 'user-1'), false);
  assert.strictEqual(isMessageSeen({ senderId: 'user-1', createdAt: t1 }, t2, 'user-1'), true);
  assert.strictEqual(isMessageSeen({ senderId: 'peer-2', createdAt: t1 }, t2, 'user-1'), false);

  const storage = createMemoryStorage();
  let remoteReadUpdates = 0;
  const supabaseClient = {
    async rpc() { return { data: 'conv-1', error: null }; },
    from(table) {
      return {
        _op: 'select',
        select() { return this; },
        update() { this._op = 'update'; return this; },
        eq() { return this; },
        in() { return this; },
        is() { return this; },
        order() { return this; },
        then(onFulfilled, onRejected) {
          if (this._op === 'update' && table === 'conversation_participants') remoteReadUpdates += 1;
          return Promise.resolve({ data: [], error: null }).then(onFulfilled, onRejected);
        }
      };
    }
  };

  const service = createMessagesService({ supabaseClient, storage });
  const conv = await service.openConversation('user-1', { id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan' });
  await service.markConversationRead('user-1', conv.id, t2, { suppressRemote: true });
  assert.strictEqual(remoteReadUpdates, 0);

  await service.markConversationRead('user-1', conv.id, t2, { suppressRemote: false });
  assert.strictEqual(remoteReadUpdates, 1);
});

test('toggleReactionMap and toggleReaction add, toggle off, and persist emoji reactions', async () => {
  const m1 = toggleReactionMap({}, '🔥', 'user-1');
  assert.deepStrictEqual(m1, { '🔥': ['user-1'] });
  const m2 = toggleReactionMap(m1, '🔥', 'peer-2');
  assert.deepStrictEqual(m2, { '🔥': ['user-1', 'peer-2'] });
  const m3 = toggleReactionMap(m2, '🔥', 'user-1');
  assert.deepStrictEqual(m3, { '🔥': ['peer-2'] });
  const m4 = toggleReactionMap(m3, '🔥', 'peer-2');
  assert.deepStrictEqual(m4, {});

  const storage = createMemoryStorage();
  const service = createMessagesService({ supabaseClient: null, storage });
  const conv = await service.openConversation('user-1', { id: 'peer-2', username: 'eviltwan', display_name: 'Evil Twan' });
  const sent = await service.sendMessage('user-1', conv.id, 'Fire kit!');
  const r1 = await service.toggleReaction('user-1', conv.id, sent.message.id, '❤️');
  assert.strictEqual(r1.failed, false);
  assert.deepStrictEqual(r1.reactions, { '❤️': ['user-1'] });

  const reloaded = await service.loadMessages('user-1', conv.id);
  assert.deepStrictEqual(reloaded[0].reactions, { '❤️': ['user-1'] });
});
