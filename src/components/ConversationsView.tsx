import { useEffect, useState } from 'react';
import { Check, CheckCheck, MessageSquare, Search, Send, Trash2 } from 'lucide-react';
import type { ConversationDetail, ConversationSummary } from '../../shared/wisdom-types';
import { api, formatRelativeTime, formatTimeShort } from '../utils/api';

interface ConversationsViewProps {
  initialSelectedId: string | null;
  whatsappApiConfigured: boolean;
  onNotify: (kind: 'success' | 'error', text: string) => void;
  onNavigateWebhook: () => void;
  onDataChanged: () => void;
}

export function ConversationsView({
  initialSelectedId,
  whatsappApiConfigured,
  onNotify,
  onNavigateWebhook,
  onDataChanged,
}: ConversationsViewProps) {
  const [search, setSearch] = useState('');
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(initialSelectedId);
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadList = async (q: string) => {
    try {
      const res = await api.getConversations(q);
      setConversations(res.conversations);
      if (!selectedId && res.conversations.length > 0) {
        setSelectedId(res.conversations[0].id);
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to load conversations.');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadList(search);
    }, 150);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    if (initialSelectedId) {
      setSelectedId(initialSelectedId);
    }
  }, [initialSelectedId]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let active = true;
    setLoadingDetail(true);
    api
      .getConversation(selectedId)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch(() => {
        if (active) setDetail(null);
      })
      .finally(() => {
        if (active) setLoadingDetail(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const handleSendManualReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    const text = replyText.trim();
    if (!text) return;
    setSending(true);
    try {
      await api.sendMessage(detail.conversation.phoneNumber, text);
      setReplyText('');
      onNotify('success', 'Message sent via Meta WhatsApp Cloud API.');
      const refreshed = await api.getConversation(detail.conversation.id);
      setDetail(refreshed);
      await loadList(search);
      onDataChanged();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to send reply.');
      const refreshed = await api.getConversation(detail.conversation.id).catch(() => null);
      if (refreshed) setDetail(refreshed);
      await loadList(search);
      onDataChanged();
    } finally {
      setSending(false);
    }
  };

  const handleDeleteConversation = async () => {
    if (!detail) return;
    setDeleting(true);
    try {
      await api.deleteConversation(detail.conversation.id);
      const removedId = detail.conversation.id;
      setDetail(null);
      setSelectedId((prev) => (prev === removedId ? null : prev));
      await loadList(search);
      onDataChanged();
      onNotify('success', 'Conversation removed.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Could not remove conversation.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[600px]">
      {/* Left List */}
      <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="p-4 border-b border-slate-100">
          <label htmlFor="conversation-search" className="sr-only">
            Search conversations
          </label>
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="conversation-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, phone, or text"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto clean-scroll max-h-[520px] divide-y divide-slate-100">
          {loadingList ? (
            <div className="p-6 text-sm text-slate-500">Loading conversations...</div>
          ) : conversations.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm font-medium text-slate-900">
                {search ? 'No matching conversations' : 'No conversations yet'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {search
                  ? 'Try a different keyword or phone number.'
                  : 'Incoming webhook messages will appear here.'}
              </p>
              {!search && (
                <button
                  type="button"
                  onClick={onNavigateWebhook}
                  className="mt-4 px-3.5 py-2 rounded-lg bg-[#0A1628] text-white text-xs font-medium hover:bg-[#11223D] transition-colors"
                >
                  Send test message
                </button>
              )}
            </div>
          ) : (
            conversations.map((conv) => {
              const active = conv.id === selectedId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setSelectedId(conv.id)}
                  className={`w-full text-left px-4 py-3.5 transition-colors ${
                    active ? 'bg-[#EFF6FF]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm text-slate-900 truncate">
                      {conv.contactName}
                    </span>
                    <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                      {formatRelativeTime(conv.lastMessageAt)}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                    +{conv.phoneNumber} · {conv.totalCount} msg{conv.totalCount === 1 ? '' : 's'}
                  </div>
                  <div className="text-xs text-slate-600 truncate mt-1">
                    {conv.lastMessageDirection === 'outbound' ? 'You: ' : ''}
                    {conv.lastMessageBody}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Thread */}
      <div className="lg:col-span-8 flex flex-col min-h-[460px]">
        {loadingDetail ? (
          <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
            Loading message thread...
          </div>
        ) : !detail ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <MessageSquare className="w-8 h-8 text-slate-300 mb-3" />
            <p className="text-sm font-medium text-slate-800">Select a conversation</p>
            <p className="text-xs text-slate-500 mt-1 max-w-xs">
              Review incoming WhatsApp messages, automated reply intents, and delivery statuses.
            </p>
          </div>
        ) : (
          <>
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-slate-900 truncate">
                  {detail.conversation.contactName}
                </h2>
                <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                  +{detail.conversation.phoneNumber} · {detail.conversation.inboundCount} received ·{' '}
                  {detail.conversation.outboundCount} sent
                </div>
              </div>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteConversation}
                aria-label={`Delete conversation with ${detail.conversation.contactName}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>

            <div className="flex-1 overflow-y-auto clean-scroll p-6 space-y-4 bg-[#F8FAFC] max-h-[430px]">
              {detail.messages.map((msg) => {
                const isOut = msg.direction === 'outbound';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isOut ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                        isOut
                          ? 'bg-[#0A1628] text-white'
                          : 'bg-white border border-slate-200 text-slate-900'
                      }`}
                    >
                      {msg.body}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 px-1 tabular-nums">
                      <span>{formatTimeShort(msg.timestamp)}</span>
                      {msg.matchedIntent && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{msg.matchedIntent === 'manual' ? 'Manual reply' : `Auto: ${msg.matchedIntent}`}</span>
                        </>
                      )}
                      {msg.simulated && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Test</span>
                        </>
                      )}
                      {isOut && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 font-medium capitalize ${
                              msg.status === 'failed'
                                ? 'text-red-700'
                                : msg.status === 'read'
                                  ? 'text-blue-700'
                                  : msg.status === 'delivered'
                                    ? 'text-emerald-700'
                                    : 'text-slate-600'
                            }`}
                          >
                            {msg.status === 'read' || msg.status === 'delivered' ? (
                              <CheckCheck className="w-3.5 h-3.5" />
                            ) : msg.status === 'sent' ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : null}
                            {msg.status}
                          </span>
                        </>
                      )}
                    </div>
                    {msg.errorMessage && (
                      <div className="mt-1 text-[11px] text-red-700 max-w-[80%] text-right">
                        {msg.errorMessage}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <form
              onSubmit={handleSendManualReply}
              className="p-4 border-t border-slate-200 bg-white space-y-2"
            >
              {!whatsappApiConfigured && (
                <p className="text-xs text-amber-700">
                  Live sending requires WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID on the server.
                </p>
              )}
              <div className="flex items-center gap-2.5">
                <label htmlFor="manual-reply-input" className="sr-only">
                  Manual WhatsApp reply
                </label>
                <input
                  id="manual-reply-input"
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a manual WhatsApp reply..."
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
                />
                <button
                  type="submit"
                  disabled={sending || !replyText.trim()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  {sending ? 'Sending...' : 'Send'}
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
