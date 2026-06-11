"use client";

import { useState, useRef, useEffect } from "react";
import { Send, Bot, User, Loader2, Zap, Trash2 } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPageHeader } from "@/components/admin/admin-ui";
import { askBusinessQuestion, triggerEmbedding, triggerKnowledgeEmbedding } from "@/lib/api/client";
import { toast } from "sonner";

interface Message {
  role: "user" | "assistant";
  content: string;
  sources?: string[];
  model?: string;
}

export default function AssistantPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content:
        "Hello! I'm your AI business advisor. Ask me anything about your product catalog — pricing insights, product comparisons, inventory questions, and more.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [embedding, setEmbedding] = useState(false);
  const [knowledgeEmbedding, setKnowledgeEmbedding] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  function updateStorage(newMessages: Message[]) {
    if (newMessages.length > 1) {
      sessionStorage.setItem("ai_assistant_history", JSON.stringify(newMessages));
    } else {
      sessionStorage.removeItem("ai_assistant_history");
    }
    window.dispatchEvent(new CustomEvent("ai_chat_sync", { detail: newMessages }));
  }

  useEffect(() => {
    // Initial load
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

    // Listen for sync events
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
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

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

  async function handleEmbedProducts() {
    setEmbedding(true);
    try {
      await triggerEmbedding();
      toast.success("Embedding pipeline started — your products are being indexed in the background.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to start embedding");
    } finally {
      setEmbedding(false);
    }
  }

  async function handleEmbedKnowledge() {
    setKnowledgeEmbedding(true);
    try {
      await triggerKnowledgeEmbedding();
      toast.success("Knowledge indexing started — customer questions, campaigns, and recommendations are being embedded.");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to start knowledge indexing");
    } finally {
      setKnowledgeEmbedding(false);
    }
  }

  function handleClear() {
    const defaultMessages: Message[] = [
      {
        role: "assistant",
        content:
          "Hello! I'm your AI business advisor. Ask me anything about your product catalog — pricing insights, product comparisons, inventory questions, and more.",
      },
    ];
    setMessages(defaultMessages);
    updateStorage(defaultMessages);
  }

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col gap-6">
      <AdminPageHeader
        eyebrow="Ask AI"
        title="Business Assistant"
        description="Ask business questions about your catalog, orders, inventory, pricing, customers, and campaigns."
      />

      <div className="flex flex-wrap justify-end gap-2 rounded-xl border border-border bg-white p-4 shadow-sm">
          {messages.length > 1 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleClear}
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
              title="Clear chat history"
            >
              <Trash2 className="mr-2 h-4 w-4" />
              Clear
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={handleEmbedProducts}
            disabled={embedding}
          >
            {embedding ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Zap className="mr-2 h-4 w-4" />
            )}
            Index Products
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleEmbedKnowledge}
            disabled={knowledgeEmbedding}
          >
            {knowledgeEmbedding ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Zap className="mr-2 h-4 w-4" />
            )}
            Index Knowledge
          </Button>
      </div>

      {/* Message thread */}
      <div className="flex-1 overflow-y-auto rounded-lg border border-border bg-muted/20 p-4 space-y-4">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={`flex gap-3 ${msg.role === "user" ? "justify-end" : "justify-start"}`}
          >
            {msg.role === "assistant" && (
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                <Bot className="h-4 w-4 text-primary" />
              </div>
            )}
            <div
              className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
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
              {msg.model && (
                <p className="mt-1 text-xs opacity-50">via {msg.model}</p>
              )}
            </div>
            {msg.role === "user" && (
              <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary flex items-center justify-center">
                <User className="h-4 w-4 text-primary-foreground" />
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="flex gap-3 justify-start">
            <div className="flex-shrink-0 w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
              <Bot className="h-4 w-4 text-primary" />
            </div>
            <div className="bg-background border border-border rounded-2xl rounded-tl-sm px-4 py-2.5">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSend} className="mt-3 flex gap-2">
        <Input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask a business question (e.g. What are my top 5 products by price?)"
          disabled={loading}
          className="flex-1"
        />
        <Button type="submit" disabled={loading || !input.trim()}>
          <Send className="h-4 w-4" />
        </Button>
      </form>
    </div>
  );
}
