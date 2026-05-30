"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Bot, Loader2, ChevronDown, Sparkles, Maximize2, Trash2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { askBusinessQuestion } from "@/lib/api/client";
import { toast } from "sonner";
import { useRouter, usePathname } from "next/navigation";

interface Message {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
  model?: string;
}

export function AdminChathead() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content:
        "Hello! I'm your AI business advisor. Ask me anything about your product catalog, pricing insights, or inventory.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();

  function updateStorage(newMessages: Message[]) {
    if (newMessages.length > 1) {
      sessionStorage.setItem("ai_assistant_history", JSON.stringify(newMessages));
    } else {
      sessionStorage.removeItem("ai_assistant_history");
    }
    window.dispatchEvent(new CustomEvent("ai_chat_sync", { detail: newMessages }));
  }

  useEffect(() => {
    const saved = sessionStorage.getItem("ai_assistant_history");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.length > 0) {
          queueMicrotask(() => setMessages(parsed));
        }
      } catch {
        // keep default
      }
    }

    function handleSync(e: Event) {
      const customEvent = e as CustomEvent<Message[]>;
      if (customEvent.detail) {
        setMessages(customEvent.detail);
      }
    }

    window.addEventListener("ai_chat_sync", handleSync);
    return () => window.removeEventListener("ai_chat_sync", handleSync);
  }, []);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, open]);

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const question = input.trim();
    if (!question || loading) return;

    setInput("");
    const newMessages: Message[] = [...messages, { role: "user", content: question }];
    setMessages(newMessages);
    updateStorage(newMessages);
    setLoading(true);

    try {
      const history = newMessages.map((m) => ({ role: m.role, content: m.content }));
      const result = await askBusinessQuestion(question, undefined, history);
      const finalMessages: Message[] = [
        ...newMessages,
        {
          role: "assistant",
          content: result.answer,
          sources: result.sources,
          model: result.model_used,
        },
      ];
      setMessages(finalMessages);
      updateStorage(finalMessages);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to get answer";
      toast.error(message);
      const finalMessages: Message[] = [
        ...newMessages,
        {
          role: "assistant",
          content: `Sorry, I couldn't process that request. ${message}`,
        },
      ];
      setMessages(finalMessages);
      updateStorage(finalMessages);
    } finally {
      setLoading(false);
    }
  }

  function handleExpand() {
    setOpen(false);
    router.push("/admin/assistant");
  }

  function handleClear() {
    const defaultMessages: Message[] = [
      {
        role: "assistant",
        content:
          "Hello! I'm your AI business advisor. Ask me anything about your product catalog, pricing insights, or inventory.",
      },
    ];
    setMessages(defaultMessages);
    updateStorage(defaultMessages);
  }

  if (pathname === "/admin/assistant") {
    return null;
  }

  return (
    <>
      {/* Floating button */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center hover:bg-primary/90 transition-colors ring-4 ring-background"
          aria-label="Open AI Assistant"
        >
          <Sparkles className="h-6 w-6" />
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div
          className="fixed bottom-6 right-6 z-50 w-80 sm:w-96 flex flex-col rounded-2xl shadow-2xl border border-border bg-background overflow-hidden"
          style={{ height: "520px" }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 bg-primary text-primary-foreground">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5" />
              <span className="font-semibold text-sm">AI Business Advisor</span>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 1 && (
                <button
                  onClick={handleClear}
                  className="p-1 hover:bg-destructive/20 text-destructive-foreground/90 rounded mr-1"
                  aria-label="Clear chat"
                  title="Clear Chat History"
                >
                  <Trash2 className="h-4 w-4 opacity-80 hover:opacity-100" />
                </button>
              )}
              <button
                onClick={handleExpand}
                className="p-1 hover:bg-primary-foreground/10 rounded"
                aria-label="Expand to full page"
                title="Open in Full Page"
              >
                <Maximize2 className="h-4 w-4 opacity-80 hover:opacity-100" />
              </button>
              <button
                onClick={() => setOpen(false)}
                className="p-1 hover:bg-primary-foreground/10 rounded"
                aria-label="Close chat"
              >
                <ChevronDown className="h-5 w-5 opacity-80 hover:opacity-100" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3 space-y-4 bg-muted/20">
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`flex gap-2 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {msg.role === "assistant" && (
                  <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center mt-1">
                    <Bot className="h-3 w-3 text-primary" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-primary text-primary-foreground rounded-tr-sm"
                      : "bg-background border border-border rounded-tl-sm"
                  }`}
                >
                  {msg.role === "assistant" ? (
                    <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1 prose-headings:my-2 prose-ul:my-1 prose-ol:my-1 prose-li:my-0.5">
                      <ReactMarkdown>{msg.content}</ReactMarkdown>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex gap-2 justify-start">
                <div className="flex-shrink-0 w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center mt-1">
                  <Bot className="h-3 w-3 text-primary" />
                </div>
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
              placeholder="Ask about inventory, pricing..."
              disabled={loading}
              className="flex-1 text-sm bg-muted rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="w-9 h-9 flex items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors shrink-0"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
