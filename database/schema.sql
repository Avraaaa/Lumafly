-- CloudCamp Market Intelligence Platform
-- Database Schema — PostgreSQL
-- Phase 0: Core tables. Extended per phase.

-- ============================================
-- PHASE 1: Users, Shops, Products
-- ============================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgvector";  -- Phase 3

-- Shops (SME businesses)
CREATE TABLE shops (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    owner_email VARCHAR(255) UNIQUE NOT NULL,
    category VARCHAR(100),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Users (shop owners/staff)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID REFERENCES shops(id) ON DELETE CASCADE,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) DEFAULT 'owner' CHECK (role IN ('owner', 'staff', 'viewer')),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Products (SME inventory)
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    sku VARCHAR(100),
    name VARCHAR(500) NOT NULL,
    description TEXT,
    category VARCHAR(200),
    price DECIMAL(12, 2) NOT NULL,
    stock_qty INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(shop_id, sku)
);

-- Upload audit log
CREATE TABLE upload_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id),
    user_id UUID NOT NULL REFERENCES users(id),
    filename VARCHAR(500),
    rows_total INTEGER,
    rows_inserted INTEGER,
    rows_rejected INTEGER,
    errors JSONB,  -- [{row: N, field: "price", reason: "negative value"}]
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PHASE 2: Competitor Tracking
-- ============================================

-- Supported scraping platforms
CREATE TABLE platforms (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,  -- 'daraz', 'pickaboo', 'chaldal'
    base_url VARCHAR(500),
    scrape_config JSONB,  -- rate limits, selectors, headers
    is_active BOOLEAN DEFAULT TRUE
);

-- Competitor product listings
CREATE TABLE competitor_products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID REFERENCES products(id) ON DELETE CASCADE,
    platform_id INTEGER REFERENCES platforms(id),
    external_url VARCHAR(1000) NOT NULL,
    external_name VARCHAR(500),
    external_seller VARCHAR(255),
    match_confidence DECIMAL(5, 4),  -- 0.0000 to 1.0000
    is_verified BOOLEAN DEFAULT FALSE,  -- manual user confirmation
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Price snapshots (time-series)
CREATE TABLE price_snapshots (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    competitor_product_id UUID NOT NULL REFERENCES competitor_products(id) ON DELETE CASCADE,
    price DECIMAL(12, 2) NOT NULL,
    original_price DECIMAL(12, 2),  -- before discount
    in_stock BOOLEAN DEFAULT TRUE,
    scraped_at TIMESTAMPTZ DEFAULT NOW()
);

-- Scrape job tracking
CREATE TABLE scrape_jobs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    platform_id INTEGER REFERENCES platforms(id),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed')),
    products_scraped INTEGER DEFAULT 0,
    errors JSONB,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PHASE 3: Vector Embeddings
-- ============================================

-- Market state embeddings (pgvector)
CREATE TABLE market_embeddings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    embedding vector(256),  -- dimension configurable, 256 default
    model_version VARCHAR(50),
    computed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_market_embeddings_vector ON market_embeddings
    USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);

-- ============================================
-- PHASE 5-6: Scoring + Decisions
-- ============================================

-- Variance scores per product
CREATE TABLE variance_scores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    score DECIMAL(5, 2) NOT NULL,  -- 0.00 to 100.00
    tier VARCHAR(20) NOT NULL CHECK (tier IN ('safe', 'opportunity', 'critical')),
    computed_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PHASE 7: RAG Outputs
-- ============================================

-- AI-generated recommendations
CREATE TABLE recommendations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID NOT NULL REFERENCES products(id),
    variance_score_id UUID REFERENCES variance_scores(id),
    type VARCHAR(20) NOT NULL CHECK (type IN ('pricing', 'campaign')),
    content JSONB NOT NULL,  -- {suggested_price, reasoning, competitor_data} OR {headline, body, cta, target_audience}
    source_citations JSONB,  -- [{source, url, retrieved_at}]
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'viewed', 'accepted', 'rejected', 'launched')),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    reviewed_at TIMESTAMPTZ
);

-- Notification log
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id),
    recommendation_id UUID REFERENCES recommendations(id),
    channel VARCHAR(20) NOT NULL CHECK (channel IN ('websocket', 'email', 'both')),
    title VARCHAR(500),
    body TEXT,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    read_at TIMESTAMPTZ
);

-- ============================================
-- Indexes
-- ============================================

CREATE INDEX idx_products_shop ON products(shop_id);
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_competitor_products_product ON competitor_products(product_id);
CREATE INDEX idx_price_snapshots_competitor ON price_snapshots(competitor_product_id);
CREATE INDEX idx_price_snapshots_time ON price_snapshots(scraped_at DESC);
CREATE INDEX idx_variance_scores_product ON variance_scores(product_id);
CREATE INDEX idx_variance_scores_tier ON variance_scores(tier);
CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_notifications_unread ON notifications(user_id) WHERE is_read = FALSE;
