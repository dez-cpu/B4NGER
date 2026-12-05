# B4NGER

A simple, reliable temporary mail tool. Open source, ad-free, and straightforward. No account, no signup, and no monetization.

https://b4nger.com

An address is reserved in the browser for one hour. When the hour ends, the address and every message are deleted from the database. Nothing is kept.

- `index.html` is the site.
- `b4nger-worker.js` receives the mail, reserves the address, and deletes it.

The Turnstile secret is not in this repo. It stays in the Cloudflare worker settings.
