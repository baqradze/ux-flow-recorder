# Demo Web Shop — Mobile Checkout Flow

**Status:** `PAUSED FOR HUMAN` — Stop safely before entering personal/payment details and submitting order
**Start URL:** https://demowebshop.tricentis.com
**Viewport:** Mobile (390x844) (390x844)
**Recorded At:** 2026-12-08T04:28:27.966Z
**Authenticated Session:** No

## Instruction

> Record the checkout flow of https://demowebshop.tricentis.com on a mobile viewport of 390x844. Start from the homepage, search for a product, open its details, add it to the cart, proceed to checkout, and stop before submitting payment.

## Recording Metrics

| Metric | Value |
| :--- | :--- |
| Planned Steps | 11 |
| Executed Steps | 11 |
| Successful Steps | 10 |
| Failed Steps | 0 |
| Captured Screens (Deduplicated) | 7 |
| Skipped Duplicate Captures | 2 |
| Total Duration | 19.89s |

## Captured Screens

1. **Homepage** (`page`) — `/` -> `screenshots/01-homepage.png`
   - Mobile storefront landing page with search bar, categories, and featured products.
2. **Search Results — Laptop** (`page`) — `/search?q=laptop` -> `screenshots/02-search-results-laptop.png`
   - Search results listing matching laptop products.
3. **Product Details — 14.1-inch Laptop** (`page`) — `/141-inch-laptop` -> `screenshots/03-product-details-14-1-inch-laptop.png`
   - Product detail view with price, description, quantity input, and Add to Cart CTA.
4. **Product Added to Cart (Notification)** (`state_change`) — `/141-inch-laptop` -> `screenshots/04-product-added-to-cart-notification.png`
   - In-page state change without URL navigation: green confirmation banner appears and cart counter increments to (1).
5. **Shopping Cart** (`page`) — `/cart` -> `screenshots/05-shopping-cart.png`
   - Cart summary showing 14.1-inch Laptop, subtotal, terms checkbox, and Checkout button.
6. **Checkout — Sign In or Guest** (`page`) — `/login/checkoutasguest?returnUrl=%2Fcart` -> `screenshots/06-checkout-sign-in-or-guest.png`
   - Checkout entry screen offering Returning Customer sign-in or Checkout as Guest.
7. **Checkout — Billing Address** (`paused_gate`) — `/onepagecheckout` -> `screenshots/07-checkout-billing-address.png`
   - One-page checkout accordion starting at Billing Address before shipping and payment.

## Flow Transitions

- **Homepage** -> **Search Results — Laptop**: Enter laptop in css "#small-searchterms" -> Click "Search" (1615ms)
- **Search Results — Laptop** -> **Product Details — 14.1-inch Laptop**: Click "14.1-inch Laptop" (2336ms)
- **Product Details — 14.1-inch Laptop** -> **Product Added to Cart (Notification)**: Add 14.1-inch Laptop to shopping cart (1422ms)
- **Product Added to Cart (Notification)** -> **Shopping Cart**: Open Shopping Cart (1481ms)
- **Shopping Cart** -> **Checkout — Sign In or Guest**: Check css "#termsofservice" -> Proceed to Checkout (1479ms)
- **Checkout — Sign In or Guest** -> **Checkout — Billing Address**: Click "Checkout as Guest" (1851ms)

## Deduplicated (Skipped) Captures

- Step 6 (Redundant capture check (should be deduplicated)): Visually identical (0.000% pixel diff, dHash dist 0)
- Step 11 (Stop safely before entering personal/payment details and submitting order): Paused on same screen as screen-07: Visually identical (0.000% pixel diff, dHash dist 0)

## Integrity & Honesty Note

Recording stopped honestly at a human-required gate (payment_submission). All 7 captured screens are genuine live states up to the pause boundary.
