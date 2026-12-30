# Stolovka

[English](README.md) | **Slovensky**

Party hry pre viacerých hráčov v prehliadači, na vlastnom serveri. Na jednom počítači beží server, všetci hrajú z telefónov a notebook alebo TV môže slúžiť ako spoločná veľká obrazovka.

## Hry

| Hra | Hráči | Popis |
|---|---|---|
| **Karty bez hanby** | 3–20 | Kartová hra na dopĺňanie viet. Pravidlá: [ako sa hrá Cards Against Humanity](https://en.wikipedia.org/wiki/Cards_Against_Humanity#Gameplay). |
| **Obesenec** | 2–20 | Jeden vymyslí slovo, ostatní hádajú. |
| **Čmáranica** | 2–20 | Kreslenie a hádanie, na telefónoch alebo na jednom spoločnom tablete. |
| **Minigolf** | 1–20 | 3D minigolf, 11 máp × 15 jamiek, všetci hrajú naraz. |

Ďalej: lobby so stolmi, voliteľne s heslom alebo skrytými, avatary, chat, návrat do hry do 10 minút, veľká obrazovka (`/tv`) a spoločný tablet (`/tablet`).

## Požiadavky

- Docker Engine 25+ s Docker Compose v2 (na Windows/macOS Docker Desktop)
- Len na vývoj: Node.js 18+

## Rýchly štart (Docker)

```bash
git clone <adresa-repozitára> stolovka
cd stolovka
cp .env.example .env        # nastav PUBLIC_URL na http://<IP-v-sieti>
docker compose up -d --build --wait
```

Otvor `http://<IP-v-sieti>/tv` a telefónmi naskenuj QR kód.

To isté spravia aj pomocné skripty, ktoré IP doplnia samy: `./start-docker.sh` (macOS/Linux) alebo `START-DOCKER-Windows.bat` (Windows).

## Balíčky kariet

**Repozitár neobsahuje žiadne karty.** Texty kariet sú autorské dielo, preto si balíčky musíš nahrať sám:

1. Vlož súbory `.txt` alebo `.pdf` do priečinka `cards/`. Do kontajnera sa pripája len na čítanie.
2. Reštartuj: `docker compose restart hra`.

Karty sa dajú vložiť alebo nahrať aj pre jeden stôl priamo v hre (*Nový stôl → Vlastné karty*).

Formát nájdeš vo vzore [cards/priklad.txt.vzor](cards/priklad.txt.vzor):

```
# Názov balíčka
[čierne]
Novinka roka: ____.
____ + ____ = láska na celý život.
[biele]
Pomstychtivý holub.
```

Jedna karta na riadok. `____` je prázdne miesto, `(vyber 2)` alebo `PICK 2` označí otázku na dve karty a `//` začína poznámku. Git ignoruje všetky súbory v `cards/` okrem vzoru.

## Nastavenia

Nastavuje sa v `.env` (pozri [.env.example](.env.example)):

| Premenná | Predvolene | Popis |
|---|---|---|
| `PUBLIC_URL` | – | Adresa v QR kóde, napr. `http://192.168.1.23` |
| `HTTP_PORT` | `80` | Port proxy na hostiteľovi |
| `ACCESS_CODE` | – | Vstupný kód do celej hry, aspoň 6 znakov. **Povinný, ak je hra na internete.** |
| `GRACE_MIN` | `10` | Koľko minút sa drží miesto odpojenému hráčovi |
| `IDLE_SEC` | `120` | Po koľkých sekundách sa zavrie opustený stôl |
| `DOMAIN` | – | Verejná doména (len pri HTTPS) |
| `TZ` | `Europe/Bratislava` | Časové pásmo kontajnera |
| `MAX_ROOMS` / `MAX_PER_IP` | `60` / `80` | Limity počtu stolov a spojení z jednej IP (na internete) |

## Produkcia (HTTPS s doménou)

```bash
cp .env.example .env        # nastav DOMAIN a ACCESS_CODE
docker compose -f compose.yaml -f compose.https.yaml up -d --build --wait
```

Nasmeruj DNS domény na server a otvor porty 80 a 443. Caddy vybaví a obnovuje TLS certifikáty sám. Treba Docker Compose 2.24.4 alebo novší.

Spusti **práve jednu** inštanciu hry. Stoly sú v pamäti a ukladajú sa do zväzku `stav`, preto horizontálne škálovanie ani serverless platformy nie sú podporované.

## Architektúra

```
klienti ──:80/443──> proxy (nginx | Caddy) ──interná sieť──> hra (Node.js) ──> zväzok "stav"
```

- **proxy** je jediný kontajner s otvorenými portami. Obsluhuje aj WebSocket.
- **hra** beží bez roota, s koreňovým súborovým systémom len na čítanie a bez prístupu na internet.
- **stav** je zväzok so stavom stolov a hier, ukladá sa každé 3 s a pri vypnutí. Hry prežijú reštart.

## Prevádzka

| Úloha | Príkaz |
|---|---|
| Stav / logy | `docker compose ps` / `docker compose logs -f` |
| Vypnúť (stav ostane) | `docker compose down` |
| Vypnúť a zmazať stav | `docker compose down -v` |
| Načítať nové balíčky | `docker compose restart hra` |
| Aktualizácia | `git pull && docker compose up -d --build --wait` |
| Testy | `docker compose run --rm test` |

Kontrola stavu: `/health` na aplikácii a `/healthz` na proxy.

## Vývoj

```bash
npm install
npm start        # http://localhost:3000
npm test         # všetky testy
```

Testy hrajú s vygenerovaným balíčkom z `test/fixtures/cards/` a skutočné karty nepotrebujú.

```
server/          server Express + Socket.IO, herné moduly v server/games/
public/          klient (čisté HTML/CSS/JS, bez build kroku)
cards/           tvoje balíčky (.txt / .pdf), nie sú v gite
deploy/          konfigurácia nginx a Caddy
test/            integračné, bezpečnostné a fyzikálne testy
```

Novú hru pridáš ako modul v `server/games/` s rovnakým rozhraním ako `cah.js` (`settingsSchema`, `defaultSettings`, `normalizeSettings`, `canStart`, `create`). Potom ho zapíš do `server/games/index.js`.

## Bezpečnosť

- Vstupný kód, heslá stolov a PIN-y majú limity na hádanie. Heslá sa ukladajú ako scrypt hash.
- Server obmedzuje zaplavenie, kontroluje vstupy a pôvod spojenia a posiela prísne hlavičky (CSP, HSTS).
- Overuje to `test/security.js`.
- **Nerieši:** veľké DDoS útoky. Ak to potrebuješ, daj pred server CDN, napr. Cloudflare.

## Licencia

Kód je **zverejnený, ale nie je open source**. Bez písomného súhlasu autora je zakázané:

- kopírovať ho a šíriť
- komerčne ho používať
- trénovať na ňom AI
- dávať ho spracovať AI agentom (GPT, Copilot a podobne)

Súkromné nekomerčné použitie doma je dovolené. Celé znenie je v [LICENSE](LICENSE).

Komponenty tretích strán: three.js (MIT) a písmo Archivo (SIL OFL).

---

Neoficiálny fanúšikovský projekt na nekomerčné použitie, inšpirovaný hrou Cards Against Humanity (CC BY-NC-SA 2.0). Obsah je určený dospelým.
