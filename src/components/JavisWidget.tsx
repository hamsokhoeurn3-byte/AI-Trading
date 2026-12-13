"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { Bot, Mic, MicOff, Send, Sparkles, Trash2, Volume2, VolumeX, X } from "lucide-react";

type JavisMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolsUsed?: string[];
};

type SpeechRecognitionAlternativeLike = {
  transcript: string;
};

type SpeechRecognitionResultLike = {
  0: SpeechRecognitionAlternativeLike;
  isFinal: boolean;
};

type SpeechRecognitionEventLike = {
  results: ArrayLike<SpeechRecognitionResultLike>;
};

type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  }
}

const INITIAL_MESSAGE: JavisMessage = {
  id: "javis-welcome",
  role: "assistant",
  content:
    "Hi, I'm Javis. Ask me for live quotes, recent candles, your watchlist, trading journal insights, or trading concepts.",
};

const QUICK_PROMPTS = [
  "What is EUR/USD trading at right now?",
  "Summarize my watchlist",
  "Review my recent trading journal",
];

export default function JavisWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<JavisMessage[]>([INITIAL_MESSAGE]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    const hasRecognition = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
    setSpeechSupported(hasRecognition);
    setTtsSupported("speechSynthesis" in window);
  }, []);

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open, loading]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const speakText = useCallback((text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    window.speechSynthesis.speak(utterance);
  }, []);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || loading) {
        return;
      }

      const userMsg: JavisMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: trimmed,
      };

      const historyPayload = messages
        .filter((item) => item.id !== INITIAL_MESSAGE.id)
        .slice(-10)
        .map((item) => ({ role: item.role, content: item.content }));

      setMessages((prev) => [...prev, userMsg]);
      setInput("");
      setError("");
      setLoading(true);

      try {
        const response = await fetch("/api/javis", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: trimmed,
            history: historyPayload,
          }),
        });

        const data = (await response.json()) as {
          reply?: string;
          toolsUsed?: string[];
          error?: string;
        };

        if (!response.ok || !data.reply) {
          throw new Error(data.error || "Javis could not respond.");
        }

        const replyMsg: JavisMessage = {
          id: `javis-${Date.now()}`,
          role: "assistant",
          content: data.reply,
          toolsUsed: data.toolsUsed,
        };

        setMessages((prev) => [...prev, replyMsg]);
        if (autoSpeak) {
          speakText(data.reply);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Javis could not respond.");
      } finally {
        setLoading(false);
      }
    },
    [autoSpeak, loading, messages, speakText],
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  function toggleVoiceInput() {
    if (!speechSupported || loading) {
      return;
    }

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Ctor) {
      return;
    }

    const recognition = new Ctor();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript?.trim() ?? "";
      if (transcript) {
        setInput(transcript);
        void sendMessage(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setError("");
    setListening(true);
    recognition.start();
  }

  function clearConversation() {
    if (ttsSupported) {
      window.speechSynthesis.cancel();
    }
    setMessages([INITIAL_MESSAGE]);
    setError("");
  }

  return (
    <div className="javis-root">
      {open && (
        <section className="javis-drawer" aria-label="Javis AI Assistant">
          <header className="javis-header">
            <div className="javis-title">
              <span className="javis-avatar" aria-hidden="true">
                <Bot size={17} />
              </span>
              <div>
                <strong>Javis</strong>
                <small>Quotes · Watchlist · Journal · Voice</small>
              </div>
            </div>
            <div className="javis-header-actions">
              {ttsSupported && (
                <button
                  type="button"
                  className={`javis-icon-btn ${autoSpeak ? "active" : ""}`}
                  onClick={() => {
                    if (autoSpeak) {
                      window.speechSynthesis.cancel();
                    }
                    setAutoSpeak((prev) => !prev);
                  }}
                  title={autoSpeak ? "Mute auto-speak" : "Auto-speak Javis replies"}
                  aria-label={autoSpeak ? "Mute auto-speak" : "Auto-speak Javis replies"}
                >
                  {autoSpeak ? <Volume2 size={15} /> : <VolumeX size={15} />}
                </button>
              )}
              <button
                type="button"
                className="javis-icon-btn"
                onClick={clearConversation}
                title="Clear conversation"
                aria-label="Clear conversation"
              >
                <Trash2 size={15} />
              </button>
              <button
                type="button"
                className="javis-icon-btn"
                onClick={() => setOpen(false)}
                title="Close Javis"
                aria-label="Close Javis"
              >
                <X size={16} />
              </button>
            </div>
          </header>

          <div className="javis-messages" ref={listRef}>
            {messages.map((msg) => (
              <div key={msg.id} className={`javis-msg ${msg.role}`}>
                <div className="javis-bubble">
                  <p>{msg.content}</p>
                  {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                    <div className="javis-tools">
                      {msg.toolsUsed.map((tool) => (
                        <span key={tool} className="javis-tool-tag">
                          {tool}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                {msg.role === "assistant" && ttsSupported && msg.id !== INITIAL_MESSAGE.id && (
                  <button
                    type="button"
                    className="javis-speak-btn"
                    onClick={() => speakText(msg.content)}
                    aria-label="Speak reply"
                  >
                    <Volume2 size={12} /> Listen
                  </button>
                )}
              </div>
            ))}

            {loading && (
              <div className="javis-msg assistant">
                <div className="javis-bubble javis-typing">Javis is thinking…</div>
              </div>
            )}

            {error && (
              <div className="javis-error" role="alert">
                {error}
              </div>
            )}
          </div>

          {messages.length === 1 && (
            <div className="javis-prompts">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="javis-prompt-chip"
                  disabled={loading}
                  onClick={() => void sendMessage(prompt)}
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          <form className="javis-input-row" onSubmit={handleSubmit}>
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={listening ? "Listening…" : "Ask Javis anything…"}
              maxLength={2000}
              disabled={loading}
            />
            {speechSupported && (
              <button
                type="button"
                className={`javis-mic-btn ${listening ? "listening" : ""}`}
                onClick={toggleVoiceInput}
                disabled={loading}
                aria-label={listening ? "Stop listening" : "Voice input"}
                title={listening ? "Stop listening" : "Speak to Javis"}
              >
                {listening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            )}
            <button
              type="submit"
              className="javis-send-btn"
              disabled={loading || !input.trim()}
              aria-label="Send message to Javis"
            >
              <Send size={15} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={`javis-fab ${open ? "open" : ""}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={open ? "Close Javis" : "Open Javis AI"}
      >
        <Sparkles size={17} />
        <span>Javis</span>
      </button>
    </div>
  );
}
