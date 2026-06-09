from backend.models.base import Base
from backend.models.shop import Shop, User
from backend.models.product import Product, Category, ProductImage
from backend.models.order import Order, OrderItem
from backend.models.customer import Customer
from backend.models.competitor import Platform, CompetitorProduct, PriceSnapshot, ScrapeJob
from backend.models.analytics import AnalyticsEvent
from backend.models.marketing import MarketingCampaign
from backend.models.finance import FinancialRecord
from backend.models.chat import ChatConversation, ChatMessage
from backend.models.embedding import MarketEmbedding
from backend.models.recommendation import Recommendation, ApprovalQueue, Notification, VarianceScore
from backend.models.upload import UploadLog
from backend.models.notification import (
    BrowserPushSubscription,
    NotificationContact,
    NotificationDelivery,
    NotificationEvent,
    NotificationPreference,
    NotificationTemplate,
)

__all__ = [
    "Base",
    "Shop", "User",
    "Product", "Category", "ProductImage",
    "Order", "OrderItem",
    "Customer",
    "Platform", "CompetitorProduct", "PriceSnapshot", "ScrapeJob",
    "AnalyticsEvent",
    "MarketingCampaign",
    "FinancialRecord",
    "ChatConversation", "ChatMessage",
    "MarketEmbedding",
    "Recommendation", "ApprovalQueue", "Notification", "VarianceScore",
    "UploadLog",
    "BrowserPushSubscription", "NotificationContact", "NotificationDelivery",
    "NotificationEvent", "NotificationPreference", "NotificationTemplate",
]
