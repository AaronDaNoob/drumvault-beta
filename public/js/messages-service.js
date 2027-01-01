/**
 * DrumVault Direct Messaging (DM) Service & Pure Helpers
 *
 * @typedef {Object} MessageUser
 * @property {string} id
 * @property {string} username
 * @property {string} displayName
 * @property {string} avatarUrl
 * @property {'online'|'dnd'|'invisible'|'offline'} [presenceStatus]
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
 * @property {Record<string, string[]>} [reactions]
 *
 * @typedef {Object} Conversation
 * @property {string} id
 * @property {MessageUser} peer
 * @property {string} lastMessage
 * @property {string} updatedAt
 * @property {string|null} lastReadAt
 * @property {string|null} [peerLastReadAt]
 * @property {number} unreadCount
 * @property {boolean} [localOnly]
 */

export const MAX_MESSAGE_LENGTH = 2000;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const ALLOWED_AUDIO_TYPES = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4', 'audio/webm'];
export function validateAttachment(file) {
  if (!file) return { valid: false, error: 'Choose an image or audio file.' };
  const type = String(file.type || '').toLowerCase();
  const isImage = ALLOWED_IMAGE_TYPES.includes(type);
  const isAudio = ALLOWED_AUDIO_TYPES.includes(type);
  if (!isImage && !isAudio) return { valid: false, error: 'Only JPG, PNG, WebP, GIF, MP3, WAV, OGG, M4A, or WebM files are allowed.' };
  const max = isImage ? MAX_IMAGE_BYTES : MAX_AUDIO_BYTES;
  if (Number(file.size || 0) > max) return { valid: false, error: `${isImage ? 'Images' : 'Audio'} must be under ${isImage ? '8 MB' : '15 MB'}.` };
  return { valid: true, type: isImage ? 'image' : 'audio', error: null };
}
export const PRESENCE_STATUSES = ['online', 'dnd', 'invisible', 'offline'];
export const QUICK_REACTIONS = ['❤️', '🔥', '😂', '👍', '😮'];
export const EXTRA_REACTIONS = ['🙏', '💯', '👏', '🥁', '🎹', '🎧', '💀', '👀', '🚀', '✨'];
const STORAGE_PREFIX = 'drumvault-dm-v1:';

export function normalizePresenceStatus(raw) {
  const v = String(raw || '').toLowerCase().trim();
  return PRESENCE_STATUSES.includes(v) ? v : 'offline';
}

export function getVisiblePresence(raw = {}, nowMs = Date.now()) {
  const status = normalizePresenceStatus(raw.presence_status ?? raw.presenceStatus);
  if (status === 'invisible') return 'offline';
  const lastSeenAt = raw.last_seen_at ?? raw.lastSeenAt ?? null;
  if (!lastSeenAt) {
    return status === 'online' || status === 'dnd' ? 'offline' : 'offline';
  }
  const ts = new Date(lastSeenAt).getTime();
  const active = Number.isFinite(ts) && nowMs - ts <= 5 * 60_000;
  if (!active) return 'offline';
  return status === 'dnd' ? 'dnd' : status === 'online' ? 'online' : 'offline';
}

export function isUserOnline(lastSeenAt, presenceStatus, nowMs = Date.now()) {
  const st = normalizePresenceStatus(presenceStatus);
  if (st === 'invisible') return false;
  if (st === 'online' && !lastSeenAt) return true;
  if (!lastSeenAt) return false;
  const ts = new Date(lastSeenAt).getTime();
  return Number.isFinite(ts) && nowMs - ts <= 5 * 60_000;
}

export function formatLastOnline(lastSeenAt, nowMs = Date.now()) {
  if (!lastSeenAt) return 'Offline';
  const d = new Date(lastSeenAt);
  const ts = d.getTime();
  if (!Number.isFinite(ts)) return 'Offline';
  const diff = Math.max(0, nowMs - ts);
  if (diff < 60_000) return 'Last online just now';
  if (diff < 3600_000) return `Last online ${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) {
    const startOfToday = new Date(nowMs);
    startOfToday.setHours(0, 0, 0, 0);
    if (ts < startOfToday.getTime() && diff >= 12 * 3600_000) return 'Last online yesterday';
    return `Last online ${Math.floor(diff / 3600_000)}h ago`;
  }
  if (diff < 2 * 86_400_000) return 'Last online yesterday';
  if (diff < 7 * 86_400_000) return `Last online ${Math.floor(diff / 86_400_000)}d ago`;
  return `Last online ${d.toLocaleDateString('en', { month: 'short', day: 'numeric' })}`;
}

export function normalizeReactions(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [emoji, users] of Object.entries(raw)) {
    const clean = String(emoji || '').trim();
    if (!clean || !Array.isArray(users)) continue;
    const unique = [...new Set(users.map((u) => String(u || '').trim()).filter(Boolean))];
    if (unique.length) out[clean] = unique;
  }
  return out;
}

export function toggleReactionMap(reactions, emoji, userId) {
  const clean = String(emoji || '').trim();
  const uid = String(userId || '').trim();
  if (!clean || !uid) return normalizeReactions(reactions);
  const next = normalizeReactions(reactions);
  const cur = next[clean] || [];
  if (cur.includes(uid)) {
    const filtered = cur.filter((id) => id !== uid);
    if (filtered.length) next[clean] = filtered;
    else delete next[clean];
  } else {
    next[clean] = [...cur, uid];
  }
  return next;
}

export function isMessageSeen(message, peerLastReadAt, currentUserId) {
  if (!message || !peerLastReadAt || !currentUserId) return false;
  if (String(message.senderId) !== String(currentUserId)) return false;
  if (message.status === 'sending' || message.status === 'failed') return false;
  const readTs = Date.parse(peerLastReadAt);
  const msgTs = Date.parse(message.createdAt || '');
  return Number.isFinite(readTs) && Number.isFinite(msgTs) && readTs >= msgTs;
}

export function normalizeParticipant(raw = {}) {
  const lastSeenAt = raw.last_seen_at || raw.lastSeenAt || null;
  const rawStatus = raw.presence_status ?? raw.presenceStatus;
  const visible = rawStatus !== undefined
    ? getVisiblePresence({ presence_status: rawStatus, last_seen_at: lastSeenAt })
    : (typeof raw.online === 'boolean' && raw.online ? 'online' : (isUserOnline(lastSeenAt, 'online') ? 'online' : 'offline'));
  return {
    id: String(raw.id || ''),
    username: String(raw.username || ''),
    displayName: String(raw.display_name || raw.displayName || raw.username || 'Producer'),
    avatarUrl: String(raw.avatar_url || raw.avatarUrl || ''),
    presenceStatus: visible,
    online: visible === 'online' || visible === 'dnd',
    lastSeenAt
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

      const [convRes, allPartsRes, rawMsgsRes] = await Promise.all([
        supabaseClient.from('conversations').select('id, created_at, updated_at').in('id', convIds),
        supabaseClient.from('conversation_participants').select('conversation_id, user_id, last_read_at').in('conversation_id', convIds),
        supabaseClient
          .from('messages')
          .select('id, conversation_id, sender_id, body, reactions, created_at, deleted_at')
          .in('conversation_id', convIds)
          .neq('deleted_at', 'hidden')
          .order('created_at', { ascending: true })
      ]);

      let msgsRes = rawMsgsRes;
      if (msgsRes.error && /reactions/i.test(msgsRes.error.message || '')) {
        msgsRes = await supabaseClient
          .from('messages')
          .select('id, conversation_id, sender_id, body, created_at, deleted_at')
          .in('conversation_id', convIds)
          .neq('deleted_at', 'hidden')
          .order('created_at', { ascending: true });
      }

      if (convRes.error) {
        return sortConversations(local.conversations);
      }

      const localById = new Map(local.conversations.map((c) => [String(c.id), c]));

      const peerIds = [...new Set((allPartsRes.data || [])
        .map((p) => String(p.user_id))
        .filter((uid) => uid !== String(userId)))];

      let profileMap = new Map();
      if (peerIds.length) {
        let profRes = await supabaseClient
          .from('profiles')
          .select('id, username, display_name, avatar_url, presence_status, last_seen_at')
          .in('id', peerIds);
        if (profRes.error && /presence_status|last_seen_at/i.test(profRes.error.message || '')) {
          profRes = await supabaseClient
            .from('profiles')
            .select('id, username, display_name, avatar_url')
            .in('id', peerIds);
        }
        profileMap = new Map((profRes.data || []).map((p) => [String(p.id), normalizeParticipant(p)]));
      }

      const peerByConv = new Map();
      const peerReadByConv = new Map();
      for (const p of allPartsRes.data || []) {
        if (String(p.user_id) !== String(userId)) {
          const cid = String(p.conversation_id);
          if (!peerByConv.has(cid)) {
            peerByConv.set(cid, profileMap.get(String(p.user_id)) || normalizeParticipant({ id: p.user_id }));
          }
          if (!peerReadByConv.has(cid) && p.last_read_at) {
            peerReadByConv.set(cid, p.last_read_at);
          }
        }
      }

      const msgsByConv = new Map();
      if (!msgsRes.error) {
        for (const m of msgsRes.data || []) {
          const cid = String(m.conversation_id);
          if (!msgsByConv.has(cid)) msgsByConv.set(cid, []);
          const cachedMsg = (local.messagesByConv[cid] || []).find((cm) => String(cm.id) === String(m.id));
          msgsByConv.get(cid).push({
            id: String(m.id),
            conversationId: cid,
            senderId: String(m.sender_id),
            body: String(m.body || ''),
            reactions: m.reactions !== undefined ? normalizeReactions(m.reactions) : normalizeReactions(cachedMsg?.reactions),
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
        const peerLastReadAt = peerReadByConv.get(cid) ?? cachedConv?.peerLastReadAt ?? null;
        remoteConvs.push({
          id: cid,
          peer: peer || normalizeParticipant({ id: 'unknown', displayName: 'Producer' }),
          lastMessage: last ? last.body : (cachedConv?.lastMessage || ''),
          updatedAt: last?.createdAt || c.updated_at || c.created_at,
          lastReadAt,
          peerLastReadAt,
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
      let { data, error } = await supabaseClient
        .from('messages')
        .select('id, conversation_id, sender_id, body, reactions, created_at, deleted_at')
        .eq('conversation_id', conversationId)
        .neq('deleted_at', 'hidden')
        .order('created_at', { ascending: true });

      if (error && /reactions/i.test(error.message || '')) {
        const fallback = await supabaseClient
          .from('messages')
          .select('id, conversation_id, sender_id, body, created_at, deleted_at')
          .eq('conversation_id', conversationId)
          .neq('deleted_at', 'hidden')
          .order('created_at', { ascending: true });
        data = fallback.data;
        error = fallback.error;
      }

      if (error) return cached;
      const cachedById = new Map(cached.map((cm) => [String(cm.id), cm]));
      const remote = (data || []).map((m) => ({
        id: String(m.id),
        conversationId: String(m.conversation_id),
        senderId: String(m.sender_id),
        body: String(m.body || ''),
        reactions: Object.keys(normalizeReactions(m.reactions)).length
          ? normalizeReactions(m.reactions)
          : normalizeReactions(cachedById.get(String(m.id))?.reactions),
        createdAt: m.created_at,
status: 'sent',
            deleted: !!m.deleted_at
          }));
      const failedLocal = cached.filter((m) => m.status === 'failed');
      const merged = mergeMessageList(remote, failedLocal);
      saveConversationsToLocal(userId, [], { [conversationId]: merged });
      return merged;
    } catch {
      return cached;
    }
  }

  async function editMessage(userId, conversationId, messageId, rawBody) {
    const check = validateMessageBody(rawBody);
    if (!check.valid) return { failed: true, error: check.error };
    const cid = String(conversationId), mid = String(messageId);
    const local = readLocalStore(storage, userId);
    const list = local.messagesByConv[cid] || [];
    const target = list.find((m) => String(m.id) === mid);
    if (!target || String(target.senderId) !== String(userId) || target.deleted) return { failed: true, error: 'You can only edit your own active messages.' };
    const updated = { ...target, body: check.body, edited: true, editedAt: new Date().toISOString() };
    saveConversationsToLocal(userId, [], { [cid]: list.map((m) => String(m.id) === mid ? updated : m) });
    if (supabaseClient && !cid.startsWith('local-') && !mid.startsWith('msg-') && !mid.startsWith('tmp-')) {
      try {
        const { error } = await supabaseClient.from('messages').update({ body: check.body, edited_at: updated.editedAt }).eq('id', mid).eq('sender_id', userId);
        if (error) return { failed: false, localOnly: true, error: error.message };
      } catch (err) { return { failed: false, localOnly: true, error: err?.message || 'Saved locally' }; }
    }
    return { message: updated, failed: false };
  }

  async function deleteMessage(userId, conversationId, messageId) {
    if (!userId || !conversationId || !messageId) return { failed: true, error: 'Invalid message' };
    const cid = String(conversationId), mid = String(messageId);
    const local = readLocalStore(storage, userId);
    const list = local.messagesByConv[cid] || [];
    const target = list.find((m) => String(m.id) === mid);
    if (!target || String(target.senderId) !== String(userId)) return { failed: true, error: 'You can only delete your own messages.' };
    const deleted = { ...target, body: '', attachment: null, deleted: true, status: 'sent' };
    saveConversationsToLocal(userId, [], { [cid]: list.map((m) => String(m.id) === mid ? deleted : m) });
    if (supabaseClient && !cid.startsWith('local-') && !mid.startsWith('msg-') && !mid.startsWith('tmp-')) {
      try {
        const { error } = await supabaseClient.from('messages').update({ deleted_at: new Date().toISOString(), body: '' }).eq('id', mid).eq('sender_id', userId);
        if (error) return { failed: false, localOnly: true, error: error.message };
      } catch (err) {
        return { failed: false, localOnly: true, error: err?.message || 'Saved locally' };
      }
    }
    return { failed: false };
  }

  async function markConversationRead(userId, conversationId, latestCreatedAt = null, { suppressRemote = false } = {}) {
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

    if (!suppressRemote && supabaseClient && !String(conversationId).startsWith('local-')) {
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

  async function toggleReaction(userId, conversationId, messageId, emoji) {
    if (!userId || !conversationId || !messageId) return { failed: true, error: 'Invalid reaction target' };
    const clean = String(emoji || '').trim();
    if (!clean) return { failed: true, error: 'Invalid emoji' };

    const cid = String(conversationId);
    const mid = String(messageId);
    const local = readLocalStore(storage, userId);
    const list = local.messagesByConv[cid] || [];
    let target = list.find((m) => String(m.id) === mid);
    if (!target && supabaseClient && !cid.startsWith('local-') && !mid.startsWith('msg-') && !mid.startsWith('tmp-')) {
      try {
        const remote = await supabaseClient.from('messages').select('id,conversation_id,sender_id,body,reactions,created_at').eq('id', mid).maybeSingle();
        if (remote.data) {
          target = {
            id: String(remote.data.id),
            conversationId: String(remote.data.conversation_id || cid),
            senderId: String(remote.data.sender_id || ''),
            body: String(remote.data.body || ''),
            reactions: normalizeReactions(remote.data.reactions),
            createdAt: remote.data.created_at,
            status: 'sent'
          };
        }
      } catch {
        // Keep the optimistic reaction local when the remote lookup fails
      }
    }
    let nextReactions = toggleReactionMap(target?.reactions, clean, userId);
    if (!target && supabaseClient && !cid.startsWith('local-') && !mid.startsWith('msg-') && !mid.startsWith('tmp-')) {
      try {
        const remote = await supabaseClient.from('messages').select('id,reactions').eq('id', mid).maybeSingle();
        if (remote.data) {
          nextReactions = toggleReactionMap(remote.data.reactions, clean, userId);
        }
      } catch {
        // Keep optimistic reaction map when remote lookup fails
      }
    }
    const hasTarget = list.some((m) => String(m.id) === mid);
    const updatedList = hasTarget
      ? list.map((m) => (String(m.id) === mid ? { ...m, reactions: nextReactions } : m))
      : [...list, { ...target, id: mid, conversationId: cid, reactions: nextReactions }];
    saveConversationsToLocal(userId, [], { [cid]: updatedList });

    if (false && supabaseClient && !cid.startsWith('local-') && !mid.startsWith('msg-') && !mid.startsWith('tmp-')) {
      try {
        const { data, error } = await supabaseClient.rpc('toggle_message_reaction', {
          target_message_id: mid,
          target_emoji: clean
        });
        if (!error && data && typeof data === 'object') {
          const synced = normalizeReactions(data);
          const fresh = readLocalStore(storage, userId);
          const freshList = (fresh.messagesByConv[cid] || []).map((m) =>
            String(m.id) === mid ? { ...m, reactions: synced } : m
          );
          saveConversationsToLocal(userId, [], { [cid]: freshList });
          return { reactions: Object.keys(synced).length ? synced : nextReactions, failed: false };
        }
        if (error) {
          const direct = await supabaseClient
            .from('messages')
            .update({ reactions: nextReactions })
            .eq('id', mid)
            .select('reactions')
            .maybeSingle();
          if (!direct.error && direct.data) {
            const synced = normalizeReactions(direct.data.reactions);
            const fresh = readLocalStore(storage, userId);
            const freshList = (fresh.messagesByConv[cid] || []).map((m) =>
              String(m.id) === mid ? { ...m, reactions: synced } : m
            );
            saveConversationsToLocal(userId, [], { [cid]: freshList });
            return { reactions: Object.keys(synced).length ? synced : nextReactions, failed: false };
          }
          return { reactions: nextReactions, failed: false, localOnly: true };
        }
      } catch (err) {
        return { reactions: nextReactions, failed: false, localOnly: true, error: err?.message || 'Reaction saved locally' };
      }
    }

    return { reactions: nextReactions, failed: false, localOnly: true };
  }

  async function sendMessage(userId, conversationId, rawBody, { existingId = null, attachment = null } = {}) {
    if (!userId) throw new Error('Sign in required to send messages.');
    const check = validateMessageBody(rawBody);
    if (!check.valid && !attachment) throw new Error(check.error);
    let attachmentMeta = null;
    if (attachment) {
      const attachmentCheck = validateAttachment(attachment.file || attachment);
      if (!attachmentCheck.valid) throw new Error(attachmentCheck.error);
      attachmentMeta = { type: attachmentCheck.type, url: attachment.url || '', name: attachment.name || attachment.file?.name || '', size: Number(attachment.size || attachment.file?.size || 0) };
    }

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
      body: check.body || '',
      attachment: attachmentMeta,
      reactions: {},
      createdAt: now,
      status: 'sent'
    };

    const isRemoteConv = supabaseClient && !cid.startsWith('local-') && !(conv && conv.localOnly);
    if (isRemoteConv) {
      try {
        const msgId = makeUuid();
        let { data, error } = await supabaseClient
          .from('messages')
          .insert({ id: msgId, conversation_id: cid, sender_id: userId, body: check.body || '', attachment_type: attachmentMeta?.type || null, attachment_url: attachmentMeta?.url || null, attachment_name: attachmentMeta?.name || null, attachment_size: attachmentMeta?.size || null })
          .select('id, conversation_id, sender_id, body, created_at')
          .single();

        if (error && (error.code === 'P0001' || /not a conversation participant/i.test(error.message || ''))) {
          await supabaseClient
            .from('conversation_participants')
            .insert({ conversation_id: cid, user_id: userId, last_read_at: now });
          const retryRes = await supabaseClient
            .from('messages')
            .insert({ id: msgId, conversation_id: cid, sender_id: userId, body: check.body || '', attachment_type: attachmentMeta?.type || null, attachment_url: attachmentMeta?.url || null, attachment_name: attachmentMeta?.name || null, attachment_size: attachmentMeta?.size || null })
            .select('id, conversation_id, sender_id, body, created_at')
            .single();
          data = retryRes.data;
          error = retryRes.error;
        }

        if (error) {
          const minRes = await supabaseClient
            .from('messages')
            .insert({ id: msgId, conversation_id: cid, sender_id: userId, body: check.body || '', attachment_type: attachmentMeta?.type || null, attachment_url: attachmentMeta?.url || null, attachment_name: attachmentMeta?.name || null, attachment_size: attachmentMeta?.size || null });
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
          reactions: normalizeReactions(data?.reactions),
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
          if (typeof onEvent === 'function') onEvent({ type: 'participant', conversation_id: payload.new?.conversation_id });
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_participants' },
        (payload) => {
          if (typeof onEvent === 'function') {
            onEvent({
              type: 'read',
              conversation_id: payload.new?.conversation_id,
              user_id: payload.new?.user_id,
              last_read_at: payload.new?.last_read_at
            });
          }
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
    deleteMessage,
    editMessage,
    sendMessage,
    toggleReaction,
    subscribe
  };
}
