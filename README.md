# Stolovka

**English** | [Slovensky](README.sk.md)

Self-hosted multiplayer party games in the browser. One machine runs the server, everyone plays from their phone, and a laptop or TV can act as a shared big screen.

> The user interface is in **Slovak**.

## Games

| Game | Players | Description |
|---|---|---|
| **Karty bez hanby** | 3–20 | Fill-in-the-blank card game. Rules: [how to play Cards Against Humanity](https://en.wikipedia.org/wiki/Cards_Against_Humanity#Gameplay). |
| **Obesenec** | 2–20 | Hangman: one player picks a word, the others guess. |
| **Čmáranica** | 2–20 | Drawing and guessing, on phones or one shared tablet. |
| **Minigolf** | 1–20 | 3D mini golf, 11 maps × 15 holes, everyone plays at once. |

Also included: lobby with optional password-protected or hidden tables, avatars, chat, reconnect within 10 minutes, a big-screen view (`/tv`) and a shared-tablet view (`/tablet`).

## Requirements

- Docker Engine 25+ with Docker Compose v2 (Docker Desktop on Windows/macOS)
- For local development only: Node.js 18+

## Quick start (Docker)

```bash
git clone <repository-url> stolovka
cd stolovka
cp .env.example .env        # set PUBLIC_URL to http://<your-LAN-IP>
docker compose up -d --build --wait
```

Open `http://<your-LAN-IP>/tv` and scan the QR code with your phones.

The helper scripts do the same thing and fill in the LAN IP for you: `./start-docker.sh` (macOS/Linux) or `START-DOCKER-Windows.bat` (Windows).

## Card decks

**The repository contains no cards.** Card texts are copyrighted by their authors, so you have to provide your own decks:

1. Put `.txt` or `.pdf` files into `cards/`. The folder is mounted read-only into the container.
2. Restart: `docker compose restart hra`.

You can also paste or upload cards per table in the UI (*New table → Custom cards*).

For the format, see [cards/priklad.txt.vzor](cards/priklad.txt.vzor):

```
# Deck name
[black]
Newcomer of the year: ____.
____ + ____ = love for life.
[white]
A vengeful pigeon.
```

One card per line. `____` is a blank, `PICK 2` marks a two-card question and `//` starts a comment. `[čierne]`/`[biele]` work as headings too. Every file in `cards/` except the example is ignored by git.

## Configuration

Set these in `.env` (see [.env.example](.env.example)):

| Variable | Default | Description |
|---|---|---|
| `PUBLIC_URL` | – | Address encoded in the QR code, e.g. `http://192.168.1.23` |
| `HTTP_PORT` | `80` | Host port of the proxy |
| `ACCESS_CODE` | – | Access code for the whole app, at least 6 characters. **Required when exposed to the internet.** |
| `GRACE_MIN` | `10` | Minutes a disconnected player keeps their seat |
| `IDLE_SEC` | `120` | Seconds before an abandoned table is closed |
| `DOMAIN` | – | Public domain (HTTPS setup only) |
| `TZ` | `Europe/Bratislava` | Container time zone |
| `MAX_ROOMS` / `MAX_PER_IP` | `60` / `80` | Limits on tables and on connections per IP (hosted mode) |

## Production (HTTPS with a domain)

```bash
cp .env.example .env        # set DOMAIN and ACCESS_CODE
docker compose -f compose.yaml -f compose.https.yaml up -d --build --wait
```

Point the domain's DNS at the server and open ports 80 and 443. Caddy obtains and renews TLS certificates automatically. This needs Docker Compose 2.24.4 or newer.

Run **exactly one** instance of the game. Tables are held in memory and saved to the `stav` volume, so horizontal scaling and serverless platforms are not supported.

## Architecture

```
clients ──:80/443──> proxy (nginx | Caddy) ──internal network──> hra (Node.js) ──> volume "stav"
```

- **proxy** is the only container with published ports. It also handles WebSockets.
- **hra** runs as a non-root user with a read-only root filesystem and no outbound internet access.
- **stav** is a volume holding a snapshot of tables and games, written every 3 s and on shutdown. Games survive restarts.

## Operations

| Task | Command |
|---|---|
| Status / logs | `docker compose ps` / `docker compose logs -f` |
| Stop (keep state) | `docker compose down` |
| Stop and wipe state | `docker compose down -v` |
| Reload card decks | `docker compose restart hra` |
| Update | `git pull && docker compose up -d --build --wait` |
| Run tests | `docker compose run --rm test` |

Health endpoints: `/health` on the app and `/healthz` on the proxy.

## Development

```bash
npm install
npm start        # http://localhost:3000
npm test         # full test suite
```

The tests use a generated deck from `test/fixtures/cards/` and don't need any real cards.

```
server/          Express + Socket.IO server, game engines in server/games/
public/          client (plain HTML/CSS/JS, no build step)
cards/           your decks (.txt / .pdf), not committed
deploy/          nginx and Caddy configuration
test/            integration, security and physics tests
```

To add a game, create a module in `server/games/` that has the same interface as `cah.js` (`settingsSchema`, `defaultSettings`, `normalizeSettings`, `canStart`, `create`), then register it in `server/games/index.js`.

## Security

- The access code, table passwords and PINs are rate-limited. Passwords are stored as scrypt hashes.
- The server enforces flood limits, validates input, checks the connection origin and sends strict headers (CSP, HSTS).
- `test/security.js` covers these.
- **Not covered:** large DDoS attacks. Put a CDN such as Cloudflare in front of the server if you need that.

## License

The code is **source-available, not open source**. Without the author's written permission you may not:

- copy or redistribute it
- use it commercially
- use it to train AI
- have it processed by AI agents (GPT, Copilot and similar)

Private, non-commercial use at home is allowed. See [LICENSE](LICENSE).

Third-party components: three.js (MIT) and Archivo font (SIL OFL).

---

This is an unofficial fan project for non-commercial use, inspired by Cards Against Humanity (CC BY-NC-SA 2.0). The content is intended for adults.
