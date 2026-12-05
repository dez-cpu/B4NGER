# B4NGER

A simple, reliable temporary mail tool. Open source, ad-free, and straightforward. No account, no signup, and no monetization.

https://b4nger.com

You pick a name and press Create. The site stores a private key in your browser and reserves that address for one hour. Only that browser can open the inbox. Anyone else who tries the same name is told it is taken.

The server keeps a copy of the key only to check that the inbox belongs to you. There is no account. If you make another address and want the old one back, type the same name and press Create again. The browser still has the key, so it opens. If you clear the site data, the key is gone and that address stays locked until the hour ends.

When the hour ends, the address, the key, and every message are deleted from the database. Nothing is kept, and the site does not track you.

- `index.html` is the site.
- `b4nger-worker.js` receives the mail, reserves the address, and deletes it.

The Turnstile secret is not in this repo. It stays in the Cloudflare worker settings.
