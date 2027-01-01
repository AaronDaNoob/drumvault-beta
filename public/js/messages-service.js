/**
 * DrumVault Direct Messaging (DM) Service & Pure Helpers
 *
 * @typedef {Object} MessageUser
 * @property {string} id
 * @property {string} username
 * @property {string} displayName
 * @property {string} avatarUrl
 * @property {boolean} [online]
 * @property {string|null} [lastSeenAt]
 *
 * @typedef {Object} DirectMessage
 * @property {string} id
 * @property {string} conversationId
 * @property {string} senderId
 * @property {string} body
 * @property {string} createdAt
 * @property {'sent'|'sending'|'failed'} [status]
 *
 * @typedef {Object} Conversation
 * @property {string} id
 * @property {MessageUser} peer
 * @property {string} lastMessage
 * @property {string} updatedAt
 * @property {string|null} lastReadAt
 * @property {number} unreadCount
 * @property {boolean} [localOnly]
 */

export const MAX_MESSAGE_LENGTH = 2000;
const STORAGE_PREFIX = 'drumvault-dm-v1:';

export function isUserOnline(lastSeenAt, presenceStatus, nowMs = Date.now()) {
  if (presenceStatus === 'online') {
    if (!lastSeenAt) return true;
  }
  if (!lastSeenAt) return false;
  const ts = new Date(lastSeenAt).getTime();
  return Number.isFinite(ts) && nowMs - ts <= 5 * 60_000;
}

export function normalizeParticipant(raw = {}) {
  return {
    id: String(raw.id || ''),
    username: String(raw.username || ''),
    displayName: String(raw.display_name || raw.displayName || raw.username || 'Producer'),
    avatarUrl: String(raw.avatar_url || raw.avatarUrl || ''),
    online: typeof raw.online === 'boolean'
      ? raw.online
      : isUserOnline(raw.last_seen_at || raw.lastSeenAt, raw.presence_status),
    lastSeenAt: raw.last_seen_at || raw.lastSeenAt || null
  };
}

export function validateMessageBody(rawBody) {
  const body = String(rawBody ?? '').replace(/\r\n/g, '\n');
  const trimmed = body.trim();
  if (!trimmed) {
    return { valid: false, error: 'Message cannot be empty.', body: '' };
  }
  if (body.length > MAX_MESSAGE_LENGTH) {
    return {
      valid: false,
      error: `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`,
      body
    };
  }
  return { valid: true, error: null, body: trimmed };
}

export function findDirectConversation(conversations, peerId) {
  const target = String(peerId || '');
  if (!target) return null;
  return (conversations || []).find((c) => String(c?.peer?.id || '') === target) || null;
}

export function filterConversations(conversations, query = '') {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return [...(conversations || [])];
  return (conversations || []).filter((c) => {
    const name = String(c?.peer?.displayName || '').toLowerCase();
    const user = String(c?.peer?.username || '').toLowerCase();
    const preview = String(c?.lastMessage || '').toLowerCase();
    return name.includes(q) || user.includes(q) || preview.includes(q);
  });
}

export function sortConversations(conversations) {
  return [...(conversations || [])].sort((a, b) => {
    const ta = new Date(a?.updatedAt || 0).getTime() || 0;
    const tb = new Date(b?.updatedAt || 0).getTime() || 0;
    return tb - ta;
  });
}

export function countTotalUnread(conversations) {
  return (conversations || []).reduce((sum, c) => sum + Math.max(0, Number(c?.unreadCount) || 0), 0);
}

export function mergeMessageList(existing = [], incoming = []) {
  const map = new Map();
  for (const m of existing) {
    if (m?.id) map.set(String(m.id), m);
  }
  for (const m of incoming) {
    if (m?.id) map.set(String(m.id), m);
  }
  return [...map.values()].sort(
    (a, b) => (new Date(a.createdAt).getTime() || 0) - (new Date(b.createdAt).getTime() || 0)
  );
}

export function computeUnreadForConversation(messages = [], currentUserId, lastReadAt) {
  const readTs = lastReadAt ? new Date(lastReadAt).getTime() : 0;
  let unread = 0;
  for (const m of messages) {
    if (String(m.senderId) === String(currentUserId)) continue;
    const msgTs = new Date(m.createdAt).getTime() || 0;
    if (!readTs || msgTs > readTs) unread += 1;
  }
  return unread;
}

export function formatDmTime(iso, nowMs = Date.now()) {
  if (!iso) return '';
  const d = new Date(iso);
  const ts = d.getTime();
  if (!Number.isFinite(ts)) return '';
  const diff = Math.max(0, nowMs - ts);
  if (diff < 60_000) return 'now';
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3600_000)}h`;
  if (diff < 7 * 86_400_000) return `${Math.floor(diff / 86_400_000)}d`;
  return d.toLocaleDateString('en', { month: 'short', day: 'numeric' });
}

function makeUuid() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `dm-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readLocalStore(storage, userId) {
  if (!storage || !userId) return { conversations: [], messagesByConv: {} };
  try {
    const raw = storage.getItem(STORAGE_PREFIX + userId);
    if (!raw) return { conversations: [], messagesByConv: {} };
    const parsed = JSON.parse(raw);
    return {
      conversations: Array.isArray(parsed?.conversations) ? parsed.conversations : [],
      messagesByConv: parsed?.messagesByConv && typeof parsed.messagesByConv === 'object' ? parsed.messagesByConv : {}
    };
  } catch {
    return { conversations: [], messagesByConv: {} };
  }
}

function writeLocalStore(storage, userId, data) {
  if (!storage || !userId) return;
  try {
    storage.setItem(STORAGE_PREFIX + userId, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function createMessagesService({ supabaseClient = null, storage = null } = {}) {
  let subSeq = 0;

  function saveConversationsToLocal(userId, conversations, messagesByConvPatch = null, { pruneIds = [] } = {}) {
    const state = readLocalStore(storage, userId);
    const pruneSet = new Set((pruneIds || []).map((id) => String(id)));
    const byId = new Map();
    for (const c of state.conversations) {
      const id = String(c.id);
      if (!pruneSet.has(id)) byId.set(id, c);
    }
    for (const c of conversations) {
      const id = String(c.id);
      if (!pruneSet.has(id)) {
        byId.set(id, { ...byId.get(id), ...c });
      }
    }
    const nextMessages = { ...state.messagesByConv };
    for (const pid of pruneSet) {
      delete nextMessages[pid];
    }
    if (messagesByConvPatch) {
      for (const [cid, list] of Object.entries(messagesByConvPatch)) {
        if (!pruneSet.has(String(cid))) nextMessages[cid] = list;
      }
    }
    const next = {
      conversations: sortConversations([...byId.values()]),
      messagesByConv: nextMessages
    };
    writeLocalStore(storage, userId, next);
    return next;
  }

  async function tryCreateRemoteConversation(userId, peer, now) {
    let remoteId = null;
    let syncError = '';
    if (!supabaseClient) return { remoteId, syncError };

    try {
      const { data: rpcId, error: rpcErr } = await supabaseClient.rpc('get_or_create_direct_conversation', {
        peer_id: peer.id
      });
      if (!rpcErr && rpcId) {
        remoteId = String(rpcId);
      } else if (rpcErr) {
        syncError = rpcErr.message || '';
      }
    } catch (e) {
      syncError = e?.message || '';
    }

    if (!remoteId) {
      try {
        const candidateId = makeUuid();
        const { error: convErr } = await supabaseClient
          .from('conversations')
          .insert({ id: candidateId, created_by: userId });

        if (!convErr) {
          const { error: partErr } = await supabaseClient
            .from('conversation_participants')
            .insert([
              { conversation_id: candidateId, user_id: userId, last_read_at: now },
              { conversation_id: candidateId, user_id: peer.id }
            ]);
          if (!partErr) {
            remoteId = candidateId;
            syncError = '';
          } else {
            syncError = partErr.message || syncError;
            try {
              await supabaseClient.from('conversations').delete().eq('id', candidateId).eq('created_by', userId);
            } catch {
              // Ignore cleanup failure under RLS
            }
          }
        } else {
          syncError = convErr.message || syncError;
        }
      } catch (e) {
        syncError = e?.message || syncError;
      }
    }

    return { remoteId, syncError };
  }

  async function listConversations(userId) {
    if (!userId) return [];
    const local = readLocalStore(storage, userId);

    if (!supabaseClient) {
      return sortConversations(local.conversations);
    }

    try {
      const partRes = await supabaseClient
        .from('conversation_participants')
        .select('conversation_id, last_read_at')
        .eq('user_id', userId);

      if (partRes.error) {
        return sortConversations(local.conversations);
      }

      const myParts = partRes.data || [];
      if (!myParts.length) {
        return sortConversations(local.conversations.filter((c) => c.localOnly));
      }

      const convIds = myParts.map((p) => p.conversation_id);
      const myReadMap = new Map(myParts.map((p) => [String(p.conversation_id), p.last_read_at || null]));

      const [convRes, allPartsRes, msgsRes] = await Promise.all([
        supabaseClient.from('conversations').select('id, created_at, updated_at').in('id', convIds),
        supabaseClient.from('conversation_participants').select('conversation_id, user_id').in('conversation_id', convIds),
        supabaseClient
          .from('messages')
          .select('id, conversation_id, sender_id, body, created_at, deleted_at')
          .in('conversation_id', convIds)
          .is('deleted_at', null)
          .order('created_at', { ascending: true })
      ]);

      if (convRes.error) {
        return sortConversations(local.conversations);
      }

      const localById = new Map(local.conversations.map((c) => [String(c.id), c]));

      const peerIds = [...new Set((allPartsRes.data || [])
        .map((p) => String(p.user_id))
        .filter((uid) => uid !== String(userId)))];

      let profileMap = new Map();
      if (peerIds.length) {
        const profRes = await supabaseClient
          .from('profiles')
          .select('id, username, display_name, avatar_url, presence_status, last_seen_at')
          .in('id', peerIds);
        profileMap = new Map((profRes.data || []).map((p) => [String(p.id), normalizeParticipant(p)]));
      }

      const peerByConv = new Map();
      for (const p of allPartsRes.data || []) {
        if (String(p.user_id) !== String(userId) && !peerByConv.has(String(p.conversation_id))) {
          peerByConv.set(String(p.conversation_id), profileMap.get(String(p.user_id)) || normalizeParticipant({ id: p.user_id }));
        }
      }

      const msgsByConv = new Map();
      if (!msgsRes.error) {
        for (const m of msgsRes.data || []) {
          const cid = String(m.conversation_id);
          if (!msgsByConv.has(cid)) msgsByConv.set(cid, []);
          msgsByConv.get(cid).push({
            id: String(m.id),
            conversationId: cid,
            senderId: String(m.sender_id),
            body: String(m.body || ''),
            createdAt: m.created_at,
            status: 'sent'
          });
        }
      }

      const remoteConvs = [];
      for (const c of convRes.data || []) {
        const cid = String(c.id);
        const cachedConv = localById.get(cid);
        const peer = peerByConv.get(cid) || cachedConv?.peer || null;
        if (!peer || peer.id === 'unknown') {
          if (!allPartsRes.error) continue;
        }
        const cachedMsgs = local.messagesByConv[cid] || [];
        const failedLocal = cachedMsgs.filter((m) => m.status === 'failed');
        const list = msgsRes.error
          ? cachedMsgs
          : mergeMessageList(msgsByConv.get(cid) || [], failedLocal);
        if (!msgsRes.error) msgsByConv.set(cid, list);
        const last = list[list.length - 1] || null;
        const lastReadAt = myReadMap.get(cid) || null;
        remoteConvs.push({
          id: cid,
          peer: peer || normalizeParticipant({ id: 'unknown', displayName: 'Producer' }),
          lastMessage: last ? last.body : (cachedConv?.lastMessage || ''),
          updatedAt: last?.createdAt || c.updated_at || c.created_at,
          lastReadAt,
          unreadCount: computeUnreadForConversation(list, userId, lastReadAt),
          localOnly: false
        });
      }

      if (!remoteConvs.length && convIds.length && (allPartsRes.error || !(convRes.data || []).length)) {
        return sortConversations(local.conversations);
      }

      const remotePeerIds = new Set(remoteConvs.map((c) => String(c.peer.id)));
      const supersededLocalIds = local.conversations
        .filter((c) => c.localOnly && remotePeerIds.has(String(c.peer?.id)))
        .map((c) => String(c.id));
      const keptLocal = local.conversations.filter((c) => c.localOnly && !remotePeerIds.has(String(c.peer?.id)));
      const merged = sortConversations([...remoteConvs, ...keptLocal]);
      const msgPatch = {};
      for (const [cid, list] of msgsByConv.entries()) msgPatch[cid] = list;
      saveConversationsToLocal(userId, merged, msgPatch, { pruneIds: supersededLocalIds });
      return merged;
    } catch {
      return sortConversations(local.conversations);
    }
  }

  async function openConversation(userId, peerInput) {
    if (!userId) throw new Error('Sign in required to send messages.');
    const peer = normalizeParticipant(peerInput);
    if (!peer.id) throw new Error('Producer is unavailable.');
    if (String(peer.id) === String(userId)) {
      throw new Error('You cannot message yourself.');
    }

    const current = await listConversations(userId);
    const existing = findDirectConversation(current, peer.id);
    if (existing && (!existing.localOnly || !supabaseClient)) {
      if (peer.username && !existing.peer.username) {
        existing.peer = { ...existing.peer, ...peer };
        saveConversationsToLocal(userId, [existing]);
      }
      return existing;
    }

    const now = new Date().toISOString();
    const { remoteId, syncError } = await tryCreateRemoteConversation(userId, peer, now);

    if (existing && !remoteId) {
      if (syncError && existing.syncError !== syncError) {
        existing.syncError = syncError;
        saveConversationsToLocal(userId, [existing]);
      }
      return existing;
    }

    const created = {
      id: remoteId || `local-${makeUuid()}`,
      peer,
      lastMessage: existing?.lastMessage || '',
      updatedAt: existing?.updatedAt || now,
      lastReadAt: now,
      unreadCount: 0,
      localOnly: !remoteId,
      ...(remoteId ? {} : { syncError })
    };
    const stored = readLocalStore(storage, userId);
    const existingMsgs = existing?.id
      ? (stored.messagesByConv[existing.id] || [])
      : (stored.messagesByConv[created.id] || []);
    const pruneIds = existing?.localOnly && remoteId && existing.id !== created.id ? [existing.id] : [];
    saveConversationsToLocal(userId, [created], existingMsgs.length ? { [created.id]: existingMsgs } : null, { pruneIds });
    return created;
  }

  async function loadMessages(userId, conversationId) {
    if (!userId || !conversationId) return [];
    const local = readLocalStore(storage, userId);
    const cached = local.messagesByConv[String(conversationId)] || [];

    if (!supabaseClient || String(conversationId).startsWith('local-')) {
      return cached;
    }

    try {
      const { data, error } = await supabaseClient
        .from('messages')
        .select('id, conversation_id, sender_id, body, created_at, deleted_at')
        .eq('conversation_id', conversationId)
        .is('deleted_at', null)
        .order('created_at', { ascending: true });

      if (error) return cached;
      const remote = (data || []).map((m) => ({
        id: String(m.id),
        conversationId: String(m.conversation_id),
        senderId: String(m.sender_id),
        body: String(m.body || ''),
        createdAt: m.created_at,
        status: 'sent'
      }));
      const failedLocal = cached.filter((m) => m.status === 'failed');
      const merged = mergeMessageList(remote, failedLocal);
      saveConversationsToLocal(userId, [], { [conversationId]: merged });
      return merged;
    } catch {
      return cached;
    }
  }

  async function markConversationRead(userId, conversationId, latestCreatedAt = null) {
    if (!userId || !conversationId) return;
    const local = readLocalStore(storage, userId);
    const msgs = local.messagesByConv[String(conversationId)] || [];
    let maxMs = Date.now();
    if (latestCreatedAt) {
      const t = Date.parse(latestCreatedAt);
      if (Number.isFinite(t) && t > maxMs) maxMs = t;
    }
    for (const m of msgs) {
      const t = Date.parse(m?.createdAt || '');
      if (Number.isFinite(t) && t > maxMs) maxMs = t;
    }
    const now = new Date(maxMs).toISOString();
    const target = local.conversations.find((c) => String(c.id) === String(conversationId));
    if (target) {
      target.unreadCount = 0;
      target.lastReadAt = now;
      writeLocalStore(storage, userId, local);
    }

    if (supabaseClient && !String(conversationId).startsWith('local-')) {
      try {
        await supabaseClient
          .from('conversation_participants')
          .update({ last_read_at: now })
          .eq('conversation_id', conversationId)
          .eq('user_id', userId);
      } catch {
        // Non-blocking read sync
      }
    }
  }

  async function sendMessage(userId, conversationId, rawBody, { existingId = null } = {}) {
    if (!userId) throw new Error('Sign in required to send messages.');
    const check = validateMessageBody(rawBody);
    if (!check.valid) throw new Error(check.error);

    let cid = String(conversationId);
    const now = new Date().toISOString();
    let local = readLocalStore(storage, userId);
    let conv = local.conversations.find((c) => String(c.id) === cid);
    let upgradedConv = null;

    if (supabaseClient && (cid.startsWith('local-') || conv?.localOnly) && conv?.peer?.id) {
      try {
        const candidate = await openConversation(userId, conv.peer);
        if (candidate && !candidate.localOnly && !String(candidate.id).startsWith('local-')) {
          cid = String(candidate.id);
          conv = candidate;
          upgradedConv = candidate;
          local = readLocalStore(storage, userId);
        }
      } catch {
        // Keep local fallback if upgrade fails
      }
    }

    const list = local.messagesByConv[cid] || [];
    const tempId = existingId || `msg-${makeUuid()}`;
    const optimistic = {
      id: tempId,
      conversationId: cid,
      senderId: String(userId),
      body: check.body,
      createdAt: now,
      status: 'sent'
    };

    const isRemoteConv = supabaseClient && !cid.startsWith('local-') && !(conv && conv.localOnly);
    if (isRemoteConv) {
      try {
        const msgId = makeUuid();
        let { data, error } = await supabaseClient
          .from('messages')
          .insert({ id: msgId, conversation_id: cid, sender_id: userId, body: check.body })
          .select('id, conversation_id, sender_id, body, created_at')
          .single();

        if (error && (error.code === 'P0001' || /not a conversation participant/i.test(error.message || ''))) {
          await supabaseClient
            .from('conversation_participants')
            .insert({ conversation_id: cid, user_id: userId, last_read_at: now });
          const retryRes = await supabaseClient
            .from('messages')
            .insert({ id: msgId, conversation_id: cid, sender_id: userId, body: check.body })
            .select('id, conversation_id, sender_id, body, created_at')
            .single();
          data = retryRes.data;
          error = retryRes.error;
        }

        if (error) {
          const minRes = await supabaseClient
            .from('messages')
            .insert({ id: msgId, conversation_id: cid, sender_id: userId, body: check.body });
          if (minRes.error) throw error;
          data = {
            id: msgId,
            conversation_id: cid,
            sender_id: userId,
            body: check.body,
            created_at: now
          };
        }

        const saved = {
          id: String(data?.id || msgId),
          conversationId: cid,
          senderId: String(data?.sender_id || userId),
          body: String(data?.body || check.body),
          createdAt: data?.created_at || now,
          status: 'sent'
        };
        try {
          await supabaseClient
            .from('conversations')
            .update({ updated_at: saved.createdAt })
            .eq('id', cid);
        } catch {
          // Non-fatal if conversations update is handled by DB trigger
        }

        const nextList = mergeMessageList(list.filter((m) => m.id !== tempId), [saved]);
        saveConversationsToLocal(
          userId,
          conv ? [{ ...conv, lastMessage: saved.body, updatedAt: saved.createdAt, lastReadAt: saved.createdAt, unreadCount: 0, localOnly: false }] : [],
          { [cid]: nextList }
        );
        return {
          message: saved,
          failed: false,
          ...(upgradedConv ? { upgradedConversationId: cid, conversation: upgradedConv } : {})
        };
      } catch (err) {
        const failedMsg = { ...optimistic, status: 'failed', error: err?.message || 'Send failed' };
        const nextList = mergeMessageList(list.filter((m) => m.id !== tempId), [failedMsg]);
        saveConversationsToLocal(userId, [], { [cid]: nextList });
        return {
          message: failedMsg,
          failed: true,
          error: failedMsg.error,
          ...(upgradedConv ? { upgradedConversationId: cid, conversation: upgradedConv } : {})
        };
      }
    }

    const nextList = mergeMessageList(list.filter((m) => m.id !== tempId), [optimistic]);
    saveConversationsToLocal(
      userId,
      conv ? [{ ...conv, lastMessage: optimistic.body, updatedAt: now, lastReadAt: now, unreadCount: 0 }] : [],
      { [cid]: nextList }
    );
    return { message: optimistic, failed: false };
  }

  /**
   * Subscribe to real-time message updates.
   * Plugs directly into Supabase Realtime `postgres_changes` when available.
   */
  function subscribe(userId, onEvent) {
    if (!supabaseClient || !userId || typeof supabaseClient.channel !== 'function') {
      return () => {};
    }
    subSeq += 1;
    const ch = supabaseClient
      .channel(`dm-messages-${userId}-${subSeq}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          if (typeof onEvent === 'function') onEvent(payload.new);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'messages' },
        (payload) => {
          if (typeof onEvent === 'function') onEvent(payload.new);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'conversation_participants', filter: `user_id=eq.${userId}` },
        (payload) => {
          if (typeof onEvent === 'function') onEvent({ conversation_id: payload.new?.conversation_id });
        }
      )
      .subscribe();

    return () => {
      try {
        supabaseClient.removeChannel(ch);
      } catch {
        // Ignore cleanup errors
      }
    };
  }

  return {
    listConversations,
    openConversation,
    loadMessages,
    markConversationRead,
    sendMessage,
    subscribe
  };
}
