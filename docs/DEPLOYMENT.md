# Publishing VyukAnimeTube on the internet (your name, not localhost)

`localhost` only works on your own laptop. For Google (or anyone, anywhere)
to find and open the site, three things are needed — in this order:

1. **A domain name** (your site's address, e.g. `vyukanimetube.com`)
2. **A server** running the site 24/7 (the Docker setup in this repo)
3. **HTTPS + Google indexing** (free certificate + submit sitemap)

Steps 2–3 are prepared in code. Step 1 (buying the domain) and creating any
server account/payment need **you** — nobody else can buy things in your name.

## Step 1 — Buy the domain (you, ~10 minutes, ~₹800–1,200/year)

Pick any registrar: Cloudflare Registrar, Namecheap, Porkbun, or your
existing Google/Amazon account.

Suggested names to try: `vyukanimetube.com`, `vyukanime.tube`,
`vyukanimetube.in`. Buy ONE, preferably `.com`.

## Step 2 — Run it on a server (Docker, already prepared)

On any Linux server with Docker installed (cheapest VPS is fine to start):

```bash
git clone https://github.com/MuntazarAI/vyukanimetube.git
cd vyukanimetube
# edit docker-compose.yml: set VYUK_CORS_ORIGINS to your https:// domain
docker compose up -d --build
```

- Frontend (nginx) serves the built site on port 80 and proxies `/api/*`
  to the backend container — same-origin, no CORS headaches in production.
- Backend is **not** published publicly (internal only), which is safer.
- Update flow: `git pull && docker compose up -d --build`.

## Step 3 — Point the domain at the server

In your registrar/DNS panel, add an **A record**:

| Type | Name | Value |
|---|---|---|
| A | `@` | your server's public IPv4 address |
| A | `www` | same address (or CNAME to `@`) |

DNS can take minutes to a few hours to apply worldwide.

## Step 4 — HTTPS (free automatic certificate)

Easiest: put **Caddy** in front (automatic Let's Encrypt HTTPS), or use
your cloud provider's load balancer certificate. With Caddy, a minimal
`Caddyfile` is:

```caddy
vyukanimetube.com, www.vyukanimetube.com {
    reverse_proxy localhost:80
}
```

Then update `VYUK_CORS_ORIGINS` in `docker-compose.yml` to your
`https://` domain and `docker compose up -d`.

## Step 5 — Tell Google (free)

1. Go to **search.google.com/search-console** → Add property →
   enter `vyukanimetube.com` (URL prefix method).
2. Verify ownership (DNS TXT record it gives you — add it in your DNS panel).
3. **Sitemaps → enter `sitemap.xml` → Submit.**
4. **URL Inspection → paste your homepage URL → Request Indexing.**

Google then finds `https://vyukanimetube.com/` when people search
"VyukAnimeTube" — exactly like searching "Crunchyroll" opens crunchyroll.com.
Indexing is automatic after submission; ranking grows over time with real
visits/links. There is no instant "rank #1" switch for any site.

## Files prepared for this

| File | Purpose |
|---|---|
| `backend/Dockerfile` | FastAPI backend image |
| `frontend/Dockerfile` | Build frontend, serve via nginx |
| `frontend/nginx.conf` | SPA routing + `/api` proxy to backend |
| `docker-compose.yml` | One-command run (`docker compose up -d --build`) |
| `frontend/public/robots.txt` | Allow crawling + sitemap location |
| `frontend/public/sitemap.xml` | Homepage URL for Google (expand when per-anime URLs exist) |
| `frontend/index.html` | Title, description, Open Graph/Twitter tags |

## Honest limits

- Per-anime URLs (e.g. `/anime/dr-stone`) don't exist yet — the app is a
  single-page app where the detail view is state, not a URL. Google can
  index the homepage today; individual anime pages become indexable in the
  routing phase. Don't promise Google links to every anime until then.
- The placeholder domain in tags/sitemap is `vyukanimetube.com`. If you buy
  a different name, update: `docker-compose.yml` CORS, `robots.txt`,
  `sitemap.xml`, and the `og:url` in `frontend/index.html`.
- Server and domain cost money every month/year (domain ~₹800–1,200/yr;
  small VPS typically ₹400–1,000/mo). Code in this repo is free to run
  locally forever; publishing is the paid part — same as every real website.
