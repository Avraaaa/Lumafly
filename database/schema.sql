-- CloudCamp SME Intelligence Platform
-- Database Schema — PostgreSQL + pgvector
-- Multi-tenant SaaS for AI-powered SME business management

-- ============================================
-- EXTENSIONS
-- ============================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgvector";

-- ============================================
-- PHASE 1: Shops, Users, Categories, Products
-- ============================================

CREATE TABLE shops (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    owner_email VARCHAR(255) UNIQUE NOT NULL,
    category VARCHAR(100),
    currency CHAR(3) DEFAULT 'BDT',
    timezone VARCHAR(50) DEFAULT 'Asia/Dhaka',
    settings JSONB DEFAULT '{}',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID REFERENCES shops(id) ON DELETE CASCADE,
    auth_user_id UUID UNIQUE,
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(255),
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) DEFAULT 'owner' CHECK (role IN ('owner', 'staff', 'viewer')),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    name_bn VARCHAR(100),
    slug VARCHAR(100) NOT NULL,
    parent_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    sort_order INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(shop_id, slug)
);

CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
    sku VARCHAR(100),
    name VARCHAR(500) NOT NULL,
    description TEXT,
    description_bn TEXT,
    category VARCHAR(200),
    price DECIMAL(12, 2) NOT NULL,
    previous_price DECIMAL(12, 2),
    cost_price DECIMAL(12, 2),
    stock_qty INTEGER DEFAULT 0,
    expiry_date DATE,
    shelf_life_days INT,
    weight DECIMAL(8, 2),
    unit VARCHAR(20),
    comparison_data JSONB,
    tags TEXT[],
    view_count INT DEFAULT 0,
    sales_count INT DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(shop_id, sku)
);

CREATE TABLE product_images (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL,
    alt_text VARCHAR(255),
    sort_order INT DEFAULT 0,
    is_primary BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE upload_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id),
    user_id UUID NOT NULL REFERENCES users(id),
    filename VARCHAR(500),
    rows_total INTEGER,
    rows_inserted INTEGER,
    rows_rejected INTEGER,
    errors JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PHASE 1B: Customers, Orders
-- ============================================

CREATE TABLE customers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    auth_user_id UUID,
    email VARCHAR(255),
    name VARCHAR(255),
    phone VARCHAR(20),
    address_json JSONB,
    segment VARCHAR(50) DEFAULT 'new' CHECK (segment IN ('new', 'repeat', 'high_value', 'at_risk', 'churned')),
    lifetime_value DECIMAL(12, 2) DEFAULT 0,
    total_orders INT DEFAULT 0,
    first_purchase_at TIMESTAMPTZ,
    last_purchase_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(shop_id, email)
);

CREATE TABLE orders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    order_number VARCHAR(50) NOT NULL,
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned')),
    subtotal DECIMAL(12, 2) NOT NULL,
    discount_amount DECIMAL(12, 2) DEFAULT 0,
    tax_amount DECIMAL(12, 2) DEFAULT 0,
    total DECIMAL(12, 2) NOT NULL,
    currency CHAR(3) DEFAULT 'BDT',
    payment_method VARCHAR(50),
    payment_status VARCHAR(20) DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refunded', 'partial')),
    shipping_address JSONB,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(shop_id, order_number)
);

CREATE TABLE order_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id) ON DELETE SET NULL,
    product_name VARCHAR(255) NOT NULL,
    quantity INT NOT NULL,
    unit_price DECIMAL(12, 2) NOT NULL,
    cost_price DECIMAL(12, 2),
    discount_amount DECIMAL(12, 2) DEFAULT 0,
    total DECIMAL(12, 2) NOT NULL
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
    embedding vector(384),  -- all-MiniLM-L6-v2 output dimension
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
    tier VARCHAR(30) NOT NULL CHECK (tier IN ('safe', 'overpriced', 'critical_overpriced', 'underpriced', 'critical_underpriced', 'low_confidence')),
    computed_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PHASE 7: RAG Outputs
-- ============================================

-- AI-generated recommendations
CREATE TABLE recommendations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    product_id UUID REFERENCES products(id),
    variance_score_id UUID REFERENCES variance_scores(id),
    module VARCHAR(50) NOT NULL,
    type VARCHAR(30) NOT NULL CHECK (type IN ('pricing', 'campaign', 'inventory', 'finance', 'general')),
    content JSONB NOT NULL,
    source_citations JSONB,
    priority VARCHAR(20) DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'critical')),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'viewed', 'accepted', 'rejected', 'launched')),
    expires_at TIMESTAMPTZ,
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
-- PHASE 8: Analytics, Marketing, Finance
-- ============================================

CREATE TABLE analytics_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    event_type VARCHAR(50) NOT NULL,
    product_id UUID REFERENCES products(id) ON DELETE SET NULL,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    session_id VARCHAR(100),
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE marketing_campaigns (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    recommendation_id UUID REFERENCES recommendations(id) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,
    type VARCHAR(50) NOT NULL,
    status VARCHAR(20) DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'active', 'paused', 'completed', 'cancelled')),
    config JSONB NOT NULL,
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    budget DECIMAL(12, 2),
    results JSONB,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE approval_queue (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    recommendation_id UUID REFERENCES recommendations(id) ON DELETE CASCADE,
    module VARCHAR(50) NOT NULL,
    action_type VARCHAR(100) NOT NULL,
    summary TEXT NOT NULL,
    details JSONB NOT NULL,
    priority VARCHAR(20) DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'critical')),
    status VARCHAR(20) DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'edited', 'scheduled', 'expired')),
    decided_by UUID REFERENCES users(id),
    decided_at TIMESTAMPTZ,
    decision_notes TEXT,
    edited_payload JSONB,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE financial_records (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    type VARCHAR(20) NOT NULL CHECK (type IN ('revenue', 'cost', 'expense', 'tax')),
    category VARCHAR(100),
    amount DECIMAL(12, 2) NOT NULL,
    currency CHAR(3) DEFAULT 'BDT',
    reference_type VARCHAR(50),
    reference_id UUID,
    description TEXT,
    recorded_date DATE NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- PHASE 9: Customer Service AI
-- ============================================

CREATE TABLE chat_conversations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
    session_id VARCHAR(100),
    status VARCHAR(20) DEFAULT 'active' CHECK (status IN ('active', 'resolved', 'escalated')),
    escalated_to UUID REFERENCES users(id),
    escalation_reason TEXT,
    satisfaction_rating INT CHECK (satisfaction_rating BETWEEN 1 AND 5),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    closed_at TIMESTAMPTZ
);

CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('customer', 'ai', 'admin')),
    content TEXT NOT NULL,
    metadata JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- Indexes
-- ============================================

-- Products
CREATE INDEX idx_products_shop ON products(shop_id);
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_category_id ON products(category_id);
CREATE INDEX idx_products_active ON products(shop_id) WHERE is_active = TRUE;

-- Competitors
CREATE INDEX idx_competitor_products_product ON competitor_products(product_id);
CREATE INDEX idx_price_snapshots_competitor ON price_snapshots(competitor_product_id);
CREATE INDEX idx_price_snapshots_time ON price_snapshots(scraped_at DESC);

-- Scoring
CREATE INDEX idx_variance_scores_product ON variance_scores(product_id);
CREATE INDEX idx_variance_scores_tier ON variance_scores(tier);

-- Notifications
CREATE INDEX idx_notifications_user ON notifications(user_id);
CREATE INDEX idx_notifications_unread ON notifications(user_id) WHERE is_read = FALSE;

-- Customers & Orders
CREATE INDEX idx_customers_shop ON customers(shop_id);
CREATE INDEX idx_customers_segment ON customers(shop_id, segment);
CREATE INDEX idx_orders_shop ON orders(shop_id);
CREATE INDEX idx_orders_customer ON orders(customer_id);
CREATE INDEX idx_orders_status ON orders(shop_id, status);
CREATE INDEX idx_order_items_order ON order_items(order_id);
CREATE INDEX idx_order_items_product ON order_items(product_id);

-- Analytics
CREATE INDEX idx_analytics_shop_type ON analytics_events(shop_id, event_type, created_at);
CREATE INDEX idx_analytics_product ON analytics_events(product_id, created_at);

-- Marketing & Approvals
CREATE INDEX idx_campaigns_shop ON marketing_campaigns(shop_id, status);
CREATE INDEX idx_approval_shop_status ON approval_queue(shop_id, status, created_at);

-- Finance
CREATE INDEX idx_financial_shop_date ON financial_records(shop_id, recorded_date);
CREATE INDEX idx_financial_type ON financial_records(shop_id, type, recorded_date);

-- Chat
CREATE INDEX idx_chat_conversations_shop ON chat_conversations(shop_id, status);
CREATE INDEX idx_chat_messages_conversation ON chat_messages(conversation_id, created_at);

-- Recommendations
CREATE INDEX idx_recommendations_shop ON recommendations(shop_id, status);
CREATE INDEX idx_recommendations_module ON recommendations(shop_id, module);
