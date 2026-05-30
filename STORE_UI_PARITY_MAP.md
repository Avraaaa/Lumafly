# Store UI Parity Map

## Scope

Public storefront UI only. Luxe Retail is the visual/source-structure reference; CloudCamp keeps its FastAPI catalog, checkout API, Supabase auth behavior, cart helpers, chat widget, and product analytics.

## File Map

| Store area | Luxe source file | CloudCamp target file | Action | Data/API adaptation |
| --- | --- | --- | --- | --- |
| Store shell | `luxe-retail/app/(store)/layout.tsx` | `frontend/app/(public)/layout.tsx` | Replace/adapt | Keep `CartProvider`, `ChatWidget`, CloudCamp auth routes, CloudCamp branding. |
| Navbar | `luxe-retail/components/layout/Navbar.tsx` | `frontend/components/shop/StoreNavbar.tsx` | Copy/adapt | Use CloudCamp `CartProvider`; no wishlist or Better Auth; link account icon to `/login`, admin to `/admin/dashboard`. |
| Footer | `luxe-retail/components/layout/Footer.tsx` | `frontend/components/shop/StoreFooter.tsx` | Copy/adapt | Keep CloudCamp name and disable public order tracking/history link. |
| Home page | `luxe-retail/app/(store)/page.tsx` | `frontend/app/(public)/page.tsx` | Replace/adapt | Fetch CloudCamp public catalog products/categories; compose Luxe-style sections. |
| Hero | `luxe-retail/components/shop/Hero.tsx` | `frontend/components/shop/StoreHomeSections.tsx` | Copy/adapt | Static premium hero image and CloudCamp copy; links to `/shop`. |
| Trust badges | `luxe-retail/components/shop/TrustBadges.tsx` | `frontend/components/shop/StoreHomeSections.tsx` | Copy/adapt | BDT/free-delivery wording; no real payment integration claims beyond secure checkout. |
| Category grid | `luxe-retail/components/shop/CategoryGrid.tsx` | `frontend/components/shop/StoreHomeSections.tsx` | Copy/adapt | Use CloudCamp categories when available; fallback visual category labels only link to `/shop`. |
| New arrivals | `luxe-retail/components/shop/NewArrivals.tsx` | `frontend/components/shop/StoreHomeSections.tsx` | Copy/adapt | Use latest CloudCamp catalog products. |
| Newsletter | `luxe-retail/components/shop/Newsletter.tsx` | `frontend/components/shop/StoreHomeSections.tsx` | Copy/adapt | Client-only visual signup acknowledgement; no backend integration. |
| Shop page | `luxe-retail/app/(store)/shop/page.tsx` | `frontend/app/(public)/shop/page.tsx` | Add/adapt | Use CloudCamp `getCatalogProducts()` and `getCatalogCategories()`; map `q`, `category`, `sort`, `page`. |
| Shop content/filter/grid | `luxe-retail/components/shop/ShopContent.tsx`, `ShopFilters.tsx`, `ShopToolbar.tsx`, `ProductGrid.tsx`, `Pagination.tsx` | `frontend/components/shop/StoreShop.tsx` | Copy/adapt | Use category ids and CloudCamp URLs; omit Luxe brand/rating/color filters that are unsupported. |
| Product card | `luxe-retail/components/shop/ProductCard.tsx` | `frontend/components/shop/StoreProductCard.tsx` | Copy/adapt | Map CloudCamp product/image/price/stock fields; use CloudCamp `AddToCartButton`; omit wishlist. |
| Product detail | `luxe-retail/app/(store)/shop/[slug]/page.tsx`, `ProductDetail.tsx` | `frontend/app/(public)/products/[id]/page.tsx`, `frontend/components/shop/StoreProductDetail.tsx` | Replace/adapt | Keep CloudCamp product id route, analytics tracking, images, stock, tags, add-to-cart. |
| Cart page | `luxe-retail/app/(store)/cart/page.tsx`, `CartContent.tsx` | `frontend/components/shop/CartPageClient.tsx` | Replace/adapt | Keep CloudCamp local cart provider, BDT formatting, quantity/stock behavior, no backend cart API. |
| Checkout page | `luxe-retail/app/(store)/checkout/page.tsx`, `CheckoutContent.tsx` | `frontend/components/shop/CheckoutPageClient.tsx` | Replace/adapt | Keep CloudCamp checkout API, four steps, simulated dev payment, trusted payload only. |
| Confirmation page | `luxe-retail/app/(store)/orders/confirmation/page.tsx`, `OrderConfirmation.tsx` | `frontend/components/shop/ConfirmationPageClient.tsx` | Replace/adapt | Use CloudCamp session-storage order snapshot; no public order history link. |

## Explicit Non-Copies

- Do not copy Luxe `app/api/*`, Better Auth, Drizzle, Neon, database schema, wishlist, or package metadata.
- Do not add public purchase history by email/phone.
- Do not modify files under `./luxe-retail`.
