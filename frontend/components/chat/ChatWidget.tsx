"use client";

import { useState, useRef, useEffect } from "react";
import { MessageCircle, Send, Bot, Loader2, ChevronDown } from "lucide-react";
import { startChatSession, sendChatMessage, escalateConversation } from "@/lib/api/client";

interface Message {
  role: "customer" | "ai";
  content: string;
}

interface ChatWidgetProps {
  shopId: string;
}

export function ChatWidget({ shopId }: ChatWidgetProps) {
  const [open, setOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [escalated, setEscalated] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open]);

  async function openChat() {
    setOpen(true);
    if (conversationId) return;
    setStarting(true);
    try {
      const res = await startChatSession(shopId);
      setConversationId(res.conversation_id);
      setSessionId(res.session_id);
      setMessages([
        { role: "ai", content: "Hi! How can I help you today? Ask me anything about our products." },
      ]);
    } catch {
      setMessages([{ role: "ai", content: "Sorry, chat is unavailable right now." }]);
    } finally {
      setStarting(false);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading || !conversationId) return;

    setInput("");
    setMessages((prev) => [...prev, { role: "customer", content: text }]);
    setLoading(true);

    try {
      const res = await sendChatMessage(conversationId, text);
      setMessages((prev) => [...prev, { role: "ai", content: res.ai_message.content }]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: "ai", content: "Sorry, I couldn't process that. Please try again." },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function handleEscalate() {
    if (!conversationId || !sessionId) return;
    try {
      await escalateConversation(conversationId, sessionId);
      setEscalated(true);
      setMessages((prev) => [
        ...prev,
        { role: "ai", content: "Your conversation has been flagged for human review. We'll get back to you soon!" },
      ]);
    } catch {
      // silently fail — not critical
    }
  }

  return (
    <>
      {/* Floating button */}
      {!open && (
        <button
          onClick={openChat}
          className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center hover:bg-primary/90 transition-colors"
          aria-label="Open chat"
        >
          <MessageCircle className="h-6 w-6" />
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div className="fixed bottom-6 right-6 z-50 w-80 sm:w-96 flex flex-col rounded-2xl shadow-2xl border border-border bg-background overflow-hidden"
          style={{ height: "520px" }}>
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-primary text-primary-foreground">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5" />
              <span className="font-semibold text-sm">Shop Assistant</span>
            </div>
            <div className="flex items-center gap-1">
              {!escalated && conversationId && (
                <button
                  onClick={handleEscalate}
                  className="text-xs opacity-70 hover:opacity-100 px-2 py-0.5 rounded border border-primary-foreground/30 mr-1"
                >
                  Talk to human
                </button>
              )}
              <button onClick={() => setOpen(false)} aria-label="Close chat">
                <ChevronDown className="h-5 w-5 opacity-80 hover:opacity-100" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-muted/20">
            {starting ? (
              <div className="flex justify-center items-center h-full">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : (
              messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex ${msg.role === "customer" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                      msg.role === "customer"
                        ? "bg-primary text-primary-foreground rounded-tr-sm"
                        : "bg-background border border-border rounded-tl-sm"
                    }`}
                  >
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  </div>
                </div>
              ))
            )}
            {loading && (
              <div className="flex justify-start">
                <div className="bg-background border border-border rounded-2xl rounded-tl-sm px-3 py-2">
                  <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <form onSubmit={handleSend} className="flex gap-2 p-3 border-t border-border bg-background">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about our products..."
              disabled={loading || starting || escalated}
              className="flex-1 text-sm bg-muted rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || starting || !input.trim() || escalated}
              className="w-9 h-9 flex items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
