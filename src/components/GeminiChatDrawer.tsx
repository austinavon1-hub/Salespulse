import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Trash2, X } from 'lucide-react';
import type { ChatPersonaId } from '../types/sales';

interface ChatMessageItem {
  id?: number;
  role: 'user' | 'model';
  content: string;
}

interface GeminiChatDrawerProps {
  open: boolean;
  onClose: () => void;
  getToken: () => Promise<string | null>;
  activeCompanyId?: string;
}

const PERSONAS: { id: ChatPersonaId; label: string; subtitle: string }[] = [
  {
    id: 'sales_strategist',
    label: 'Revenue Forecast',
    subtitle: 'Revenue forecasting, target achievement prediction & quota attainment',
  },
  {
    id: 'recovery_specialist',
    label: 'Churn Risk AI',
    subtitle: 'Lost client risk analysis, competitor displacement & win-back plans',
  },
  {
    id: 'ops_analyst',
    label: 'Collections & Score',
    subtitle: 'Collection prediction, branch sales performance scoring & field cadence',
  },
];

const QUICK_PROMPTS: Record<ChatPersonaId, string[]> = {
  sales_strategist: [
    'Forecast end-of-quarter revenue and predict target achievement probability by region.',
    'Which branches are below 80% attainment and what pipeline deals can close the gap?',
  ],
  recovery_specialist: [
    'Run a lost client risk analysis on our attrition drivers and draft recovery actions.',
    'Prioritize win-back outreach by monthly revenue impact and competitor type.',
  ],
  ops_analyst: [
    'Predict collection velocity and flag pending receivables bottlenecks by branch.',
    'Generate a sales performance scorecard ranking branches and daily visit conversion.',
  ],
};

export const GeminiChatDrawer: React.FC<GeminiChatDrawerProps> = ({
  open,
  onClose,
  getToken,
  activeCompanyId,
}) => {
  const [persona, setPersona] = useState<ChatPersonaId>('sales_strategist');
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const loadHistory = async () => {
      setLoadingHistory(true);
      setErrorMsg(null);
      try {
        const token = await getToken();
        if (!token) return;
        const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
        if (activeCompanyId) headers['x-company-id'] = activeCompanyId;
        const res = await fetch(`/api/chat/history?persona=${encodeURIComponent(persona)}`, {
          headers,
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Unable to load conversation history');
        if (active) setMessages(data.messages || []);
      } catch (err: unknown) {
        if (active) setErrorMsg(err instanceof Error ? err.message : 'Unable to load chat');
      } finally {
        if (active) setLoadingHistory(false);
      }
    };
    loadHistory();
    return () => {
      active = false;
    };
  }, [open, persona, getToken, activeCompanyId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;
    setErrorMsg(null);
    setSending(true);
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);

    try {
      const token = await getToken();
      if (!token) throw new Error('Authentication session expired. Please sign in again.');
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      if (activeCompanyId) headers['x-company-id'] = activeCompanyId;
      const res = await fetch('/api/chat/message', {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: trimmed, persona }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate response');
      }
      setMessages((prev) => [...prev, { role: 'model', content: data.reply }]);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to reach assistant');
    } finally {
      setSending(false);
    }
  };

  const handleClear = async () => {
    try {
      const token = await getToken();
      if (!token) return;
      const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
      if (activeCompanyId) headers['x-company-id'] = activeCompanyId;
      const res = await fetch(`/api/chat/history?persona=${encodeURIComponent(persona)}`, {
        method: 'DELETE',
        headers,
      });
      if (res.ok) {
        setMessages([]);
        setErrorMsg(null);
      }
    } catch {
      // ignore
    }
  };

  if (!open) return null;

  const activePersona = PERSONAS.find((p) => p.id === persona) || PERSONAS[0];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[1px]">
      <div
        className="w-full max-w-lg bg-white h-full border-l border-[#DDE3EC] flex flex-col"
        role="dialog"
        aria-label="AI Revenue Forecasting and Operations Advisor"
      >
        <div className="px-5 py-4 border-b border-[#DDE3EC] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-4 h-4 text-[#2E8B84]" />
            <div>
              <h2 className="text-base font-semibold text-[#10233F]">
                AI Revenue &amp; Risk Advisor
              </h2>
              <p className="text-xs text-[#5A6B82]">
                Forecasting, Churn Risk, Collections &amp; Sales Scoring
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleClear}
              title="Clear conversation"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#5A6B82] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat"
              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-[#F3F5F7] cursor-pointer"
            >
              <X className="w-4 h-4 text-[#33465E]" />
            </button>
          </div>
        </div>

        {/* Role Instruction Selector */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-b border-[#EEF2F6] space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            {PERSONAS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPersona(p.id)}
                className={`min-h-[34px] px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                  persona === p.id
                    ? 'bg-[#10233F] text-white border-[#10233F]'
                    : 'bg-white text-[#33465E] border-[#DDE3EC] hover:border-[#2E8B84]'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-[#5A6B82]">{activePersona.subtitle}</p>
        </div>

        {/* Scrollable Message Thread */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4 thin-scroll">
          {loadingHistory ? (
            <div className="space-y-3">
              <div className="h-12 bg-[#F1F5F9] rounded-lg animate-pulse" />
              <div className="h-20 bg-[#F1F5F9] rounded-lg animate-pulse" />
            </div>
          ) : messages.length === 0 ? (
            <div className="space-y-4 py-4">
              <div className="text-sm text-[#33465E] leading-relaxed">
                Ask for live revenue forecasts, target attainment predictions, lost client risk
                analysis, collection forecasts, or branch performance scoring for your company.
              </div>
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5A6B82]">
                  AI Forecasting &amp; Risk Prompts
                </p>
                {QUICK_PROMPTS[persona].map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="w-full text-left text-xs text-[#10233F] bg-[#F8FAFC] hover:bg-[#EBF4F3] border border-[#DDE3EC] rounded-lg px-3 py-2.5 transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m, idx) => (
              <div
                key={m.id ?? idx}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-[#10233F] text-white'
                      : 'bg-[#F3F5F7] text-[#10233F] border border-[#DDE3EC]'
                  }`}
                >
                  {m.content}
                </div>
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="bg-[#F3F5F7] border border-[#DDE3EC] rounded-xl px-3.5 py-2.5 text-xs text-[#5A6B82]">
                Computing forecast &amp; company telemetry...
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg px-3 py-2.5">
              {errorMsg}
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-4 border-t border-[#DDE3EC] bg-white flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask ${activePersona.label}...`}
            disabled={sending}
            className="flex-1 min-h-[44px] px-3.5 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#2E8B84] focus:bg-white"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            aria-label="Send message"
            className="min-w-[44px] min-h-[44px] bg-[#2E8B84] hover:bg-[#25736D] disabled:opacity-50 text-white rounded-lg flex items-center justify-center cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
