# CloudCamp SME Intelligence Platform: AI & RAG Architecture

## Problem Statement & Platform Objectives

Small and Medium Enterprises (SMEs) in emerging markets like Bangladesh form the backbone of the retail economy but face critical operational and technological challenges. The CloudCamp SME Intelligence Platform is designed to solve these exact problems:

1. **Information Asymmetry in Competitive Pricing**: Merchants lack real-time visibility into market prices on major platforms (e.g., Daraz, Pickaboo, Chaldal), leading to blind pricing decisions that either cause lost sales (overpricing) or sacrificed margins (underpricing).
2. **Inefficient Inventory Management**: Lack of analytics leads to high rates of out-of-stock items for high-demand goods, and costly financial write-offs for overstocked products nearing their expiry dates.
3. **Marketing & Copywriting Resource Constraints**: Small shop owners generally lack the digital marketing expertise, budget, or time to design targeted customer campaigns (Facebook, WhatsApp, SMS) or draft high-converting copy.
4. **High Customer Support Overhead**: Responding manually to repetitive inquiries about product specifications, pricing, stock, and deals in multiple languages (English and Bangla) consumes excessive manual labor.
5. **Opaque Financial Health**: Basic ledger-keeping fails to track real product-level profitability or estimate tax obligations (like the local 15% VAT).

This platform acts as an **AI-driven Command Center** that automates competitor intelligence tracking, matches catalog item similarity, runs price simulations, monitors inventory health, and deploys localized customer support chatbots to directly address these pain points.

---

## 1. Retrieval-Augmented Generation (RAG) System

The core question-answering architecture is managed by the **`RAGEngine`** ([`backend/rag/engine.py`](file:///e:/avra/cloudcampbuildathon/backend/rag/engine.py)) and handles two distinct modes: customer-facing support and merchant business intelligence.

```mermaid
graph TD
    UserQuery[User/Customer Query] --> EmbedText[Local Embeddings: all-MiniLM-L6-v2]
    EmbedText --> VectorSearch[PostgreSQL / pgvector Cosine Distance]
    VectorSearch --> RetrieveContext[Product Catalog & Metadata]
    RetrieveContext --> EnrichContext[Context Enrichment: Sales/Analytics]
    EnrichContext --> PromptBuilder[Mode-Specific Prompt Builder]
    PromptBuilder --> LLMChain{LLM Selection Router}
    LLMChain -->|Primary| GroqAPI[Groq: llama-3.3-70b-versatile]
    LLMChain -->|Fallback 1| Ollama[Ollama: llama3.2:3b]
    LLMChain -->|Fallback 2| LocalTemplate[Local Regex/Metadata Fallback]
```

### A. Semantic Search & Vector DB
* **Embeddings Model**: Uses **`SentenceTransformer`** running **`all-MiniLM-L6-v2`** (384-dimensional dense vectors) to vectorize catalog titles, descriptions, and SKUs. 
  * *Gemini Upgrade Path*: Supported configuration is present in the codebase to swap to Google Gemini embeddings (`text-embedding-004` or `gemini-embedding-exp-03-07`, 256-dimensions) by toggling config values.
* **Non-Blocking Execution**: Since local embedding generation is CPU-bound, it runs asynchronously within a thread pool executor (`loop.run_in_executor`) to prevent blocking FastAPI's event loop.
* **Vector Store**: Vector similarity is computed in PostgreSQL via **`pgvector`** utilizing the Cosine Distance operator (`<=>`).
* **Multi-Tenant Isolation**: Every search query strictly scopes product/vector matches using a mandatory `shop_id` filter, ensuring total tenant data isolation.

### B. Generative Model Rotation & Rate-Limiting
* **Primary generation**: Handled via Groq utilizing **`llama-3.3-70b-versatile`** for rapid generation.
* **Gemini Model Pool Rotation**: A sliding-window token/request counter (**`ModelPool`** in [`backend/rag/model_pool.py`](file:///e:/avra/cloudcampbuildathon/backend/rag/model_pool.py)) enforces a 20 Requests Per Minute (RPM) rate-limit per tier. When active, it cycles request traffic across:
  * `gemini-2.5-flash-lite-preview`
  * `gemini-2.5-flash-lite`
  * `gemini-2.0-flash`
  * `gemini-1.5-flash`
  * `gemini-2.5-flash`
  * `gemini-2.0-flash-lite`
* **Local/API Fallbacks**: If the primary APIs are rate-limited or experience downtime, the engine executes graceful fallbacks in this order:
  1. Groq (`llama-3.3-70b-versatile`)
  2. Ollama (`llama3.2:3b` or `llama3`)
  3. Local Retrieval Text Builder (raw text template matching directly from database returns)

---

## 2. Dynamic Persona Orchestration

The `RAGEngine` parses prompts differently depending on the actor context:

### A. Customer Chat Mode (`customer_mode = True`)
* **Role & Guidelines**: Acts as a friendly, polite, and helpful retail shop assistant.
* **Safety Guards**: Strictly configured to *only* answer questions regarding product descriptions, pricing, inventory availability, and promotional discounts. It is blocked from revealing internal business metrics (e.g. total store sales, revenue, margins, or other customers' orders).
* **Language Handling**: Automatically performs **Bangla script detection** on incoming text. If Bengali characters are present, the pipeline forces the language preference to Bangla and returns natural, conversational replies in Bengali script.

### B. Merchant Advisor Mode (`customer_mode = False`)
* **Role & Guidelines**: Acts as a data-driven business consultant for Bangladeshi SME owners.
* **Context Enrichment**: Dynamically retrieves and injects real-time SQL analytics summaries into the prompt:
  * **Sales Data**: 30-day orders count, revenue totals, order status counts (pending, shipped, delivered, cancelled), and payment metrics.
  * **Customer Activity**: Top viewed items, search terms, and raw customer questions.
  * **AI Chat Metrics**: Aggregated customer chat categories and keyword counts.

---

## 3. Automated Business Intelligence Systems

The platform uses LLMs asynchronously to guide merchants in decision-making by placing recommendations in the **Approval Queue**:

### A. Marketing Campaign Suggestions
* **Service**: Located in [`backend/services/marketing/service.py`](file:///e:/avra/cloudcampbuildathon/backend/services/marketing/service.py).
* **Intelligence Hook**: Aggregates top-performing products, search query volume, customer demographic segments, sales revenue, and conversation keywords.
* **AI Generation**: Leverages Groq to design 3 highly contextual, low-cost marketing campaigns tailored for local platforms (e.g., Facebook boosted ads, WhatsApp loyalty lists, targeted SMS campaigns) with estimated budgets in BDT.
* **Queue Placement**: Automatically inserts these options into the merchant's Dashboard Action Center as pending recommendations.

### B. Marketing Copywriting Engine
* **Service**: Generates copy variations for active campaigns.
* **AI Generation**: Prompts Groq to write 3 short copywriting variants (Headline, Body, Call to Action) under 80 words, targeting specific segments, returning structure-guaranteed JSON directly to the frontend.

### C. Inventory Reorder & Expiry Advisor
* **Service**: Located in [`backend/services/inventory/service.py`](file:///e:/avra/cloudcampbuildathon/backend/services/inventory/service.py).
* **Intelligence Hook**: Extracts list of low-stock items ($\le 10$ units) and products nearing expiration ($\le 30$ days).
* **AI Generation**: Prompts Groq to recommend specific replenishment quantities (calculated based on historical sales velocity) or discount percentages to clear near-expiry stock before write-off.

---

## 4. Rule-Based Fallbacks & Mathematical Simulation

To preserve system stability and mathematical accuracy, complex logic is handled via non-generative, rule-based fallbacks:

### A. Customer Chat NLP Categorization
* **Fallback**: Located in [`backend/services/chat/conversation_intel.py`](file:///e:/avra/cloudcampbuildathon/backend/services/chat/conversation_intel.py).
* **Mechanism**: Uses predefined regex mapping lists categorized by specificity (e.g., matching keywords like `ভাঙা` / `issue` to complaints, `দাম` / `price` to price inquiries). This runs as a guaranteed fallback when LLM categorization is offline or delayed.

### B. Pricing Simulator & Inventory Verdicts
* **Service**: Located in [`backend/services/pricing/service.py`](file:///e:/avra/cloudcampbuildathon/backend/services/pricing/service.py).
* **Mechanism**: When estimating pricing changes, the platform **does not** rely on fuzzy LLM outputs. Instead, it uses a deterministic mathematical model:
  * **Demand Elasticity**: Estimates product volume impact using a calibrated demand multiplier ($1 - (\Delta Price\% \times 0.8)$).
  * **Security Floors**: Automatically flags margins falling below the critical threshold ($15\%$ minimum floor) or selling below product cost.
  * **Inventory Health Integration**: Cross-references stock level and remaining days to expiration to compute a precise inventory verdict (e.g. `bad_for_overstock_expiry`, `good_for_clearance`, `revenue_positive_margin_risky`), helping merchants evaluate the financial trade-offs of price adjustments.
