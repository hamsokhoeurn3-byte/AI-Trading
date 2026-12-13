"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { MessageCircle, Plus, Send, Sparkles } from "lucide-react";
import PageHeader from "@/components/PageHeader";

type GroundingSource = {
  title: string;
  url: string;
};

type ChatGrounding = {
  retrievedAt: string;
  sources: GroundingSource[];
  searchSuggestionsHtml: string | null;
};

type ChatMessage = {
  id: string;
  role: "user" | "model";
  content: string;
  grounding: ChatGrounding | null;
};

type Conversation = {
  id: number;
  title: string;
  updatedAt: string;
};

type ConversationListResponse = {
  conversations: Conversation[];
};

type ConversationResponse = {
  conversation: Conversation;
  messages: ChatMessage[];
};

type ChatErrorResponse = {
  error?: string;
};

function renderCitations(content: string, sources: GroundingSource[]) {
  return content.split(/(\[\d+\])/g).map((part, index) => {
    const match = /^\[(\d+)\]$/.exec(part);
    const source = match ? sources[Number(match[1]) - 1] : undefined;

    return source ? (
      <a
        className="ai-chat-citation"
        href={source.url}
        key={`citation-${index}`}
        rel="noreferrer"
        target="_blank"
      >
        {part}
      </a>
    ) : (
      part
    );
  });
}

function formatRetrievedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : `${date.toISOString().slice(0, 19).replace("T", " ")} UTC`;
}

export default function AIChat() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [loadingConversationId, setLoadingConversationId] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    setLoadingHistory(true);
    setError("");

    try {
      const response = await fetch("/api/ai/chat", { cache: "no-store" });
      const data: ConversationListResponse & ChatErrorResponse = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not load your conversations.");
      }

      setConversations(data.conversations);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not load your conversations.");
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  async function openConversation(id: number) {
    if (sending || loadingConversationId !== null) {
      return;
    }

    setLoadingConversationId(id);
    setError("");

    try {
      const response = await fetch(`/api/ai/chat?conversationId=${id}`, { cache: "no-store" });
      const data: ConversationResponse & ChatErrorResponse = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Could not open this conversation.");
      }

      setConversationId(data.conversation.id);
      setMessages(data.messages);
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Could not open this conversation.");
    } finally {
      setLoadingConversationId(null);
    }
  }

  function startNewChat() {
    if (sending || loadingConversationId !== null) {
      return;
    }

    setConversationId(null);
    setMessages([]);
    setInput("");
    setError("");
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = input.trim();

    if (!message || sending || loadingConversationId !== null) {
      return;
    }

    setSending(true);
    setError("");

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, conversationId }),
      });
      const data: ConversationResponse & ChatErrorResponse = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "The message could not be sent.");
      }

      setConversationId(data.conversation.id);
      setMessages((currentMessages) => [...currentMessages, ...data.messages]);
      setConversations((currentConversations) => [
        data.conversation,
        ...currentConversations.filter((item) => item.id !== data.conversation.id),
      ]);
      setInput("");
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "The message could not be sent.");
    } finally {
      setSending(false);
    }
  }

  function handleInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.currentTarget.form?.requestSubmit();
    }
  }

  return (
    <>
      <PageHeader
        title="AI Analyst"
        subtitle="Analyze markets, build trading courses, and evaluate setups with AI."
      />
      <div className="ai-chat-layout">
        <aside className="panel ai-chat-history" aria-label="Chat history">
          <button className="primary-button ai-new-chat" type="button" onClick={startNewChat} disabled={sending || loadingConversationId !== null}>
            <Plus size={16} />
            New chat
          </button>
          <h2 className="ai-history-title">Recent conversations</h2>
          <div className="ai-history-list">
            {loadingHistory ? (
              <p className="ai-history-empty">Loading conversations...</p>
            ) : conversations.length ? (
              conversations.map((conversation) => (
                <button
                  className={`ai-history-item ${conversation.id === conversationId ? "active" : ""}`}
                  key={conversation.id}
                  type="button"
                  onClick={() => void openConversation(conversation.id)}
                  disabled={sending || loadingConversationId !== null}
                  aria-current={conversation.id === conversationId ? "page" : undefined}
                >
                  <MessageCircle size={15} />
                  <span>{conversation.title}</span>
                </button>
              ))
            ) : (
              <p className="ai-history-empty">Your saved chats will appear here.</p>
            )}
          </div>
        </aside>

        <section className="panel ai-chat-panel" aria-label="AI chat">
          <div className="ai-chat-safety">
            Informational analysis only. Web research can be delayed; no automatic trade execution is connected.
          </div>
          <div className="ai-chat-messages" aria-live="polite">
            {messages.length ? (
              messages.map((message) => (
                <article className={`ai-chat-message ${message.role}`} key={message.id}>
                  <span className="ai-chat-avatar" aria-hidden="true">
                    {message.role === "user" ? "You" : <Sparkles size={15} />}
                  </span>
                  <div className="ai-chat-bubble">
                    <span className="ai-chat-role">{message.role === "user" ? "You" : "TRADELAB AI"}</span>
                    <p>{renderCitations(message.content, message.grounding?.sources ?? [])}</p>
                    {message.grounding?.searchSuggestionsHtml && (
                      <iframe
                        className="ai-search-suggestions"
                        title="Google Search suggestions"
                        srcDoc={message.grounding.searchSuggestionsHtml}
                        sandbox="allow-popups allow-popups-to-escape-sandbox"
                      />
                    )}
                    {message.grounding?.sources.length ? (
                      <div className="ai-chat-sources" aria-label="Sources">
                        <strong>Sources</strong>
                        <ol>
                          {message.grounding.sources.map((source, index) => (
                            <li key={`${source.url}-${index}`}>
                              <a href={source.url} rel="noreferrer" target="_blank">
                                {source.title}
                              </a>
                            </li>
                          ))}
                        </ol>
                      </div>
                    ) : null}
                    {message.grounding?.retrievedAt && (
                      <time
                        className="ai-chat-retrieved-at"
                        dateTime={message.grounding.retrievedAt}
                      >
                        Web research retrieved {formatRetrievedAt(message.grounding.retrievedAt)}
                      </time>
                    )}
                  </div>
                </article>
              ))
            ) : (
              <div className="ai-chat-empty">
                <span className="ai-chat-empty-icon"><Sparkles size={22} /></span>
                <h2>How can I help your trading business?</h2>
                <p>Analyze market setups, draft paid course modules, or review risk management.</p>
              </div>
            )}
            {sending && (
              <div className="ai-chat-thinking" role="status">Thinking...</div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {error && <p className="ai-chat-error" role="alert">{error}</p>}

          <form className="ai-chat-compose" onSubmit={sendMessage}>
            <textarea
              aria-label="Message"
              maxLength={4000}
              placeholder="Ask about market setups, strategy, or course creation..."
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={handleInputKeyDown}
              rows={2}
              disabled={sending || loadingConversationId !== null}
            />
            <button
              className="primary-button ai-send-button"
              type="submit"
              disabled={sending || loadingConversationId !== null || !input.trim()}
              aria-label="Send message"
            >
              <Send size={17} />
            </button>
            <span className="ai-chat-hint">Enter to send · Shift+Enter for a new line</span>
          </form>
        </section>
      </div>
    </>
  );
}
