import React, { useState } from 'react';
import { Send, Sparkles, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';

export const AIAssistantDrawer: React.FC<{
  isOpen: boolean;
  onClose: () => void;
}> = ({ isOpen, onClose }) => {
  const { workspace, pushToast } = useApp();
  const isBn = workspace.uiLanguage === 'bn';

  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<Array<{ role: 'user' | 'assistant'; text: string }>>([
    {
      role: 'assistant',
      text: isBn
        ? 'আসসালামু আলাইকুম! আমি নূরআয়াহ এআই সহকারী (Antigravity)। কুরআন পাঠ, তাফসির বা যেকোনো আয়াত সম্পর্কে আমাকে প্রশ্ন করুন।'
        : 'Assalamu Alaikum! I am your Noorayah AI Assistant (Antigravity). Ask me anything about Quranic verses, tafsir, or reflections.',
    },
  ]);

  if (!isOpen) return null;

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const query = prompt.trim();
    if (!query || loading) return;

    setPrompt('');
    setMessages((prev) => [...prev, { role: 'user', text: query }]);
    setLoading(true);

    try {
      const res = await fetch('/api/ai-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: query, language: workspace.uiLanguage }),
      });
      const data = (await res.json()) as { response?: string; error?: string };
      if (!res.ok || !data.response) {
        throw new Error(data.error || 'Failed to generate response.');
      }
      setMessages((prev) => [...prev, { role: 'assistant', text: data.response || '' }]);
    } catch (err) {
      pushToast(isBn ? 'এআই সার্ভারে সংযোগ করতে সমস্যা হয়েছে।' : 'Unable to reach AI assistant.', 'error');
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: isBn
            ? 'দুঃখিত, এই মুহূর্তে এআই সার্ভার সংযোগে সমস্যা হয়েছে। দয়া করে কিছুক্ষণ পর আবার চেষ্টা করুন।'
            : 'Sorry, I am unable to connect to the AI service right now. Please try again shortly.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const quickPrompts = isBn
    ? [
        'সূরা আল-ফাতিহার মূল শিক্ষা কি?',
        'কুরআনে সবর ও ধৈর্যের গুরুত্ব সম্পর্কে বলুন',
        'প্রতিদিন নিয়মিত কুরআন পাঠের সহজ উপায় কী?',
      ]
    : [
        'What is the core lesson of Surah Al-Fatihah?',
        'Tell me about patience (Sabr) in the Quran',
        'How can I maintain a consistent daily Quran routine?',
      ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="AI Study Assistant"
      className="fixed inset-0 z-50 flex items-center justify-end bg-black/50 backdrop-blur-xs"
    >
      <div className="flex h-full w-full max-w-md flex-col bg-[var(--bg-surface)] border-l border-[var(--border-hairline)] shadow-2xl">
        <header className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-text)]">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-[var(--text-primary)]">
                {isBn ? 'নূরআয়াহ এআই স্টাডি সহকারী' : 'Noorayah AI Study Assistant'}
              </h2>
              <p className="text-[11px] text-[var(--text-secondary)]">
                {isBn ? 'পাওয়ার্ড বাই গুগল অ্যান্টিগ্র্যাভিটি' : 'Powered by Google Antigravity'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI assistant"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Message history */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[var(--accent-primary)] text-white'
                    : 'border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-primary)]'
                }`}
              >
                {m.text}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex justify-start">
              <div className="rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 text-xs text-[var(--text-muted)] animate-pulse">
                {isBn ? 'উত্তর তৈরি হচ্ছে...' : 'Generating response...'}
              </div>
            </div>
          )}
        </div>

        {/* Quick prompt suggestions */}
        {messages.length <= 2 && (
          <div className="px-4 pb-2 flex flex-wrap gap-1.5">
            {quickPrompts.map((qp, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setPrompt(qp);
                }}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] text-left"
              >
                {qp}
              </button>
            ))}
          </div>
        )}

        {/* Input form */}
        <form onSubmit={handleSend} className="border-t border-[var(--border-hairline)] p-4 bg-[var(--bg-surface)]">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={isBn ? 'কুরআন বা তাফসির সম্পর্কে জিজ্ঞাসা করুন...' : 'Ask about Quranic verses, tafsir...'}
              className="min-h-[44px] flex-1 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--accent-primary)]"
            />
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              aria-label="Send message"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-50"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
