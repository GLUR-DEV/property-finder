# Rental Finder

A personal rental-search toolkit for **Trade Me Property** and **Facebook Marketplace** (New Zealand). It has three parts that work together:

1. **A Python API** (`api/`, FastAPI + Playwright) that drives a real browser to search Trade Me, collects every listing, stores the history in SQLite and runs scheduled searches.
2. **A Blazor Server web app** (`web/`, .NET 10) where you search, browse, map, chart and watch rentals.
3. **A Chrome extension** (`extension/`, Manifest V3) that reads the listing cards you scroll past on Facebook Marketplace and sends them to the API.

Everything runs on your own computer. Nothing is hosted, there are no accounts, and your data stays in local files.

The repository is named `property-finder`; the app, API and extension call themselves **Rental Finder**.

---

## Contents

- [Features](#features)
- [How it fits together](#how-it-fits-together)
- [Requirements](#requirements)
- [Getting started](#getting-started)
- [Using the web app](#using-the-web-app)
- [Facebook Marketplace and the extension](#facebook-marketplace-and-the-extension)
- [Watches and phone notifications](#watches-and-phone-notifications)
- [How the scraping works](#how-the-scraping-works)
- [HTTP API](#http-api)
- [Data storage](#data-storage)
- [Configuration](#configuration)
- [Repository layout](#repository-layout)
- [Troubleshooting](#troubleshooting)
- [Known limits](#known-limits)
- [Responsible use](#responsible-use)
- [Version history](#version-history)
- [Licence](#licence)

---

## Features

- **Search Trade Me from the browser.** Pick a region, district and suburbs, set optional filters (rent, bedrooms, bathrooms, property type) and watch live progress while every results page is scraped.
- **Every field is kept.** The full listing data from Trade Me is saved to `listings.json` and flattened to `listings.csv`. Click a Trade Me card to see every scraped field and every photo.
- **Listings page** with a Trade Me / Facebook switch, cards or a table, filters, sorting, and the median and range of rents. Each side of the switch has its own filters and sort.
- **Map page** that plots Trade Me listings on OpenStreetMap, with a colour key and seven ways to colour markers, including a smooth rent gradient.
- **Statistics page** that turns the saved search history into charts: rent spread, rent by suburb, supply, landlords versus agencies and trends over time.
- **Watches.** Scheduled searches that re-run every 15 minutes or more and send each new listing to your phone through [ntfy](https://ntfy.sh), with the photo attached.
- **Facebook Marketplace capture.** A Chrome extension reads Marketplace rental cards as you scroll, or scans a saved Marketplace page by itself when a watch needs it.
- **One command to start.** `python run.py` starts the API and the web app together.
- **Local only.** Scraped data, history, Marketplace photos and your ntfy topic are kept on your machine and kept out of Git.

---

## How it fits together

```mermaid
flowchart LR
  Browser[Your browser] --> Web[Blazor web app<br/>localhost:5080]
  Web -->|HTTP JSON| API[FastAPI<br/>127.0.0.1:8000]
  API -->|Playwright / Chromium| TM[Trade Me]
  API --> Files[(api/data<br/>CSV, JSON, SQLite)]
  API -->|ntfy| Phone[Your phone]
  Ext[Chrome extension] -->|cards, check-in| API
  Ext -->|scrolls| FB[Facebook Marketplace]
  Sched[Watch scheduler<br/>thread in the API] --> API
```

There are three paths through the system:

1. **Manual Trade Me search:** New search page, then `POST /api/searches`, then a background job that opens Trade Me in Chromium and reads every results page, then `listings.json`, `listings.csv` and the history database.
2. **Manual Marketplace scan:** you press **Scan this page** in the extension on a Marketplace rentals page, then the extension sends the cards to `POST /api/marketplace/cards`, then they appear on the Listings page under Facebook.
3. **Watch run:** the scheduler finds a due watch, then scrapes Trade Me, then asks the extension to scan the watch's saved Marketplace page, then compares both with what the watch has already seen, then sends the new ones to ntfy.

Only one browser task runs at a time. If you start a search while another is running, the API returns `409` with a message instead of opening a second browser. A watch that comes due while you are searching waits and tries again.

---

## Requirements

| Needed | Why |
| --- | --- |
| [.NET 10 SDK](https://dotnet.microsoft.com/download) | The web app (`net10.0`). If you have a different SDK, change `TargetFramework` in `web/RentalFinder.Web.csproj`. |
| Python 3.10 or newer | The API |
| Playwright and Chromium | Installed from `api/requirements.txt`, plus one browser download |
| Google Chrome or Microsoft Edge | Only for the Marketplace extension |
| An internet connection | Trade Me, the Map page (Leaflet from unpkg and OpenStreetMap tiles) and ntfy |

---

## Getting started

```bash
# 1. Install the API's packages and the browser Playwright drives
pip install -r api/requirements.txt
playwright install chromium

# 2. Start the API and the web app together (from the repo root)
python run.py
```

`run.py` starts the API first (`uvicorn` on `http://127.0.0.1:8000`), waits for it to be ready, then starts the web app (`dotnet run`), which opens **http://localhost:5080** in your browser. Output from both appears in one window, tagged `[api]` and `[web]`. Press **Ctrl+C** once to stop both. If either one exits on its own, the other is stopped too.

To run the two parts separately instead:

```bash
# API
cd api
uvicorn main:app --port 8000

# Web app (in another terminal)
cd web
dotnet run
```

### First run

1. Open **Locations**, choose a region and district, and press **Save suburbs**. A browser window opens, reads the district's suburbs from Trade Me and saves them. `api/data/searches.csv` already contains some saved Auckland suburbs.
2. Open **New search**, choose your suburbs and filters, and run the search. A browser window opens and works through every results page.
3. Open **Listings**, **Map** and **Statistics** to look at the results.

A fresh clone has no listings and no statistics until you run a search, because scraped data is not committed.

---

## Using the web app

The top bar links to six pages.

| Page | Route | What it does |
| --- | --- | --- |
| **Listings** | `/` | Browse the latest results from Trade Me and Facebook. |
| **Map** | `/map` | Plot Trade Me listings on a map. |
| **Statistics** | `/stats` | Charts and trends from the saved history of a search. |
| **New search** | `/search` | Run a Trade Me search. |
| **Watches** | `/watches` | Scheduled searches that notify your phone. |
| **Locations** | `/locations` | Save the suburbs of a district so you can search them. |

### Listings

A **Trade Me / Facebook** switch in the toolbar shows one source at a time. It starts on Trade Me and only appears once you have Facebook listings. **Each side remembers its own filters and sort**, and **Clear filters** only clears the side you are viewing.

**Trade Me side**

- Filters: search (street, suburb or agency), suburb, property type, min and max rent, bedrooms at least, bathrooms at least, available by, and landlord (agencies only or private only).
- Listings with no available date count as available now. A listing counts as an agency listing when it has an agency name.
- Sort: Newest listed, Rent low to high, Rent high to low, Available soonest, Most bedrooms.
- Click a card (or press Enter on its address) to open the **detail panel**: price, links, a photo gallery and a table of every scraped field, named the same way as in `listings.csv`. Close it with the button, Escape or a click outside it.
- The suburb and property type lists come from Trade Me listings only.

**Facebook side**

- Filters are limited to **Search** (title or suburb), **Suburb** (built from the Facebook listings), **Bedrooms at least** and **Bathrooms at least**. Listings with no bedroom or bathroom data are hidden while those two are set.
- Sort: **Newly seen** (default, in the order the extension first saw each card), Rent low to high, Rent high to low, Most bedrooms.
- Cards say "First seen 3 days ago" rather than a listed date, because Facebook gives no listing date, only when the extension first captured the card.
- Cards cannot be clicked: there is no detail panel, because a card only holds what the Marketplace feed showed. **Open on Facebook** still works.

**Cards and table**

- The **Cards / Table** switch changes the layout. Both tables fit the page without a sideways scrollbar: long text wraps, while headers and the Type, Available and First seen columns never do.
- The Trade Me table shows Rent, Address, Suburb, Bed, Bath, Type, Available, Agency and a link. The Facebook table shows Title, Rent, Bed / Bath, Suburb, Type, First seen and a link.
- The toolbar shows how many listings match, plus the median rent, the range and when the search ran.
- Listing ages are measured from the time of the search, so "days listed" matches the Statistics page.

### Map

- Plots every Trade Me listing from the latest search that has a saved location. Facebook listings are not shown: Facebook only gives an approximate area.
- Click a marker for a popup with the photo, rent, address, suburb, bedrooms, bathrooms, type, available date, listing age and a Trade Me link. **Zoom to results** re-fits the map to the markers on screen.
- **Colour markers by:** rent per week, property type, bedrooms, agency or private, availability date, days listed or suburb. A colour key lists each colour with its marker count.
- Rent uses a smooth gradient from pale yellow (cheapest) through orange to dark red (dearest) that fits the listings currently shown. With 20 or more priced listings the cheapest and dearest 5% are clamped so a few extreme rents don't wash out the rest.
- Property type and suburb colour the seven most common values and group the rest as "Other", using a colour-blind safe palette.
- Filters match the Listings page (without the Facebook source). The map filters are separate from the Listings page filters.
- The heading shows how many listings are on the map, how many match, how many have no location and when the search ran.

### Statistics

Statistics work from the **history database**, so they cover Trade Me searches only. A dropdown picks which saved search to look at.

- **Rent:** how rents are spread, rent by suburb (median rent or rent per bedroom), and the range by bedrooms and by property type.
- **Supply:** new listings each week, when places become available, and how long current listings have been up.
- **Private landlords and agencies:** the split with median rent for each, and the busiest agencies and companies.
- **Trends over time:** median rent (overall, by bedrooms or by suburb), listings on the market, new, removed and price-changed listings between runs, days listed before removal, and the share of private listings.

Trend charts need at least two saved runs of the same search. Runs of the same search (same region, district, suburbs and filters) are grouped, so trends compare like with like. Changing a search's suburbs or filters starts a new history. The charts are drawn as SVG with no chart library and follow the light and dark theme.

### New search

Choose a region, district and suburbs (from the ones you saved on the Locations page), set optional filters, and start the search. Progress (status, message, page and listings so far) updates while the job runs.

| Filter | Values |
| --- | --- |
| Rent | min and max per week |
| Bedrooms | 0 to 6, min and max |
| Bathrooms | 0 to 6, min and max |
| Property type | apartment, car park, house, townhouse, unit (any number) |

Unknown regions, districts or suburb IDs, unknown property types and a min above a max are rejected with a readable message. This page searches **Trade Me only**.

### Locations

Load the regions and districts Trade Me lists, then save a district's suburbs. Saved suburbs live in `api/data/searches.csv` and are what the New search and Watches pages offer. Picking a region waits for Trade Me to fill in its districts and retries up to three times, so a lookup that fails can take up to about 30 seconds before an error appears.

---

## Facebook Marketplace and the extension

### Installing

1. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
2. Choose **Load unpacked** and select the `extension/` folder.
3. Make sure the API is running (`python run.py`).

The extension needs only the `storage` and `alarms` permissions, plus access to `facebook.com`, `127.0.0.1:8000` and `localhost:8000`. It never reads seller names, ratings or profile links.

### Scanning by hand

1. Open a Marketplace rentals page, for example `facebook.com/marketplace/<city>/propertyrentals`. Any filters you set in Facebook's own page URL apply.
2. Open the extension popup and press **Scan this page**.
3. The extension scrolls the feed (30 scrolls by default, changeable under **Settings** in the popup), reads every card and sends them to the API in batches of 100.
4. The popup reports how many cards were new, already saved and skipped. The page's URL is also saved (newest first, up to 50) so a watch can use it.

The extension reads **only what the feed card shows**: ID, title, price, place, thumbnail and label. It does not open each listing.

### What gets stored

- Each card is stored as shown, with its original fields kept under `card`, and its thumbnail is saved locally once (Facebook's image links expire).
- Cards that aren't rentals are skipped: placeholder prices such as `$123,456`, prices over $5,000, car parks, garages, sales and "looking for" ads.
- Card prices have no period, so they are treated as per week. The price tooltip says how a figure was worked out.
- The suburb is matched against your saved Trade Me suburbs, or taken from Facebook's place text. Beds, baths and property type are read from the card title.
- A listing drops off 14 days after the extension last saw it on the rentals page (`MARKETPLACE_KEEP_DAYS`).
- Marketplace listings are stored separately from Trade Me results, so a search or watch run never removes them.

### Automatic scans for watches

While Chrome is open the extension checks in with the API every 30 seconds. When a watch that includes Marketplace is ready for its Marketplace turn, the extension opens that watch's Facebook page in a **background tab**, scrolls it, sends the cards back and closes the tab, with no clicks. If Facebook asks for a login or security check, the scan fails and the extension does not try to get past it.

The Watches page shows whether the extension is running (it counts as running if it checked in within the last 2 minutes), and the popup shows whether it can reach the API. If the extension isn't running when a watch's Marketplace turn comes, that part is skipped with a warning and the Trade Me results are saved and sent as normal.

---

## Watches and phone notifications

A **watch** is a saved search that re-runs on a schedule.

- **Sources:** Trade Me only, Facebook Marketplace only, or both.
- **Settings:** name, region, district, suburbs, filters, check interval (15 minutes to 7 days) and whether to notify. A Marketplace watch picks one of the Marketplace pages you have already scanned with the extension, and Marketplace-only watches need no suburbs.
- **Controls:** Run now, Pause or Resume, Edit and Delete (click twice to confirm).
- **Status:** Active, Paused, Running now, Waiting for first run, Needs attention or Failed, with the last result and the next run. The list refreshes every 5 seconds.

### How a run works

1. Trade Me runs first, headless (no window). If that fails or returns nothing, the run retries with a window, and if that works the watch opens a window on every run from then on.
2. Marketplace runs next, scanned by the extension.
3. **New-listing detection.** A watch's first run saves a baseline of what is on the market and sends nothing. After that, any listing the watch hasn't seen before is new. Trade Me and Marketplace each keep their own baseline and seen list, so adding Marketplace to a watch, or changing its page, doesn't notify about existing listings.
4. New listings from both sources are sent in one notification batch. If a run finds more than 5 new listings it sends 5 notifications and one "N more new listings" summary. If a notification can't be sent, those listings stay unseen so the next run tries again.
5. The run is saved as the latest search, so the Listings and Map pages show it. A run that returns nothing for a watch that has seen listings before is treated as blocked and ignored, so it doesn't wipe the pages. Marketplace-only watches don't replace the latest Trade Me search.
6. Trade Me runs are saved to the Statistics history at most once every 6 hours per search, because saving every run would add roughly 100,000 rows a day per watch at a 15 minute interval.

Changing a watch's suburbs or filters starts it over: the next run saves a new baseline and sends nothing. Changing only its name, interval or notification setting keeps the baseline.

### ntfy notifications

1. Install the [ntfy app](https://ntfy.sh) on your phone.
2. On the Watches page, enter a topic (or press **Generate a random topic**), optionally a server (default `https://ntfy.sh`) and an access token, then press **Save and send a test**.
3. Subscribe to the same topic in the app.

Each notification has the rent, bedrooms, type and suburb in the title, the address, bathrooms, availability and lister in the body, and the listing photo attached. Tapping it opens the listing. Facebook notifications show "Facebook Marketplace" as the lister. Your topic is stored in `history.db`, so it stays out of the repo.

On the public `ntfy.sh` server anyone who knows your topic can read it, so keep it random.

Watches only run while the API is running and your computer is awake. The scheduler is a thread inside the API that looks for due watches every 15 seconds and runs them one at a time.

---

## How the scraping works

**Locations.** Playwright opens the Trade Me rental search page, reads the region and district dropdowns, and for suburbs opens the suburb panel and ticks "All Suburbs". It waits for Trade Me's page to finish wiring up each dropdown before selecting an option, and pairs each suburb name with the ID in the results URL by position.

**Results URL.** The search URL is built from your saved locations and filters, in the order the site uses:

```
https://www.trademe.co.nz/a/property/residential/rent/<region>/<district>/search?suburb=...&price_min=...&bedrooms_min=...&property_type=...
```

**Listings.** Trade Me's search API needs credentials only the site's own code supplies, so the listing data is read from the JSON the server embeds in each page's HTML (`NGRX_STATE.listing.cachedSearchResults`). Angular's escaped characters are undone before parsing. Pages are fetched with a `page` parameter, with a 1.5 second delay between pages. Collection stops when a page adds no new listings or at `MAX_PAGES`. Listings are de-duplicated by `listingId`, because fields such as `asAt` change between requests.

**Storage.** Every field is kept. `listings.json` holds the full listings, and `listings.csv` has one row per listing with nested objects flattened to dotted columns (`geographicLocation.latitude`, `agency.agents[0].fullName`) and lists stored as JSON text.

If a results page has no listings, the page HTML is saved to `api/data/page.html` for inspection and the job finishes with "No listings matched this search".

---

## HTTP API

The API listens on `http://127.0.0.1:8000`. Interactive docs are at `/docs`. JSON uses camelCase to match the listings Trade Me returns.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Health check |
| `GET /api/locations` | Saved regions, districts and suburbs |
| `GET /api/site/regions` | Regions listed on Trade Me (opens a browser) |
| `GET /api/site/districts?region=` | Districts of a region (opens a browser) |
| `POST /api/locations/grab` | Save a district's suburbs (job) |
| `POST /api/searches` | Scrape listings (job) |
| `GET /api/jobs/{id}` | Progress of a job |
| `GET /api/listings` | The latest Trade Me search plus the Marketplace listings |
| `POST /api/marketplace/cards` | Marketplace cards from the extension, stored as shown |
| `GET`, `POST /api/marketplace/urls` | Marketplace pages the extension has scanned, and extension status |
| `GET /api/marketplace/task` | The extension's check-in; returns a scan to do, if any |
| `POST /api/marketplace/task/{id}` | The extension's result for that scan |
| `GET /api/marketplace/images/{name}` | A saved Marketplace photo |
| `GET /api/stats?scope_key=` | Chart data for one saved search (latest when omitted) |
| `GET`, `POST /api/watches` | List or create watches |
| `PUT`, `DELETE /api/watches/{id}` | Edit or remove a watch |
| `PATCH /api/watches/{id}/enabled` | Pause or resume a watch |
| `POST /api/watches/{id}/run` | Run a watch now (job) |
| `GET`, `PUT /api/notifications` | ntfy settings (server, topic, token) |
| `POST /api/notifications/test` | Send a test notification |

`POST /api/marketplace/details` still exists but the extension no longer uses it.

The API and web app have **no authentication** and are meant to run on your own machine only.

---

## Data storage

Everything lives in `api/data/` (or the folder in `DATA_DIR`).

| File | What it holds | In Git? |
| --- | --- | --- |
| `searches.csv` | Saved suburbs: `region`, `district`, `suburb_name`, `suburb_id` | Yes (it is configuration) |
| `listings.json` | The latest search: `searchedAt`, `url`, `count` and every listing with all fields | No |
| `listings.csv` | The same listings flattened to columns | No |
| `history.db` | SQLite: every search with one row per listing, plus watches, seen lists and settings | No |
| `marketplace.json` | Facebook Marketplace listings from the extension | No |
| `marketplace_images/` | Their thumbnails, saved locally because Facebook's links expire | No |
| `marketplace_urls.json` | Marketplace pages the extension has scanned (newest first, up to 50) | No |
| `response_raw.json` | The first results page's embedded JSON, for inspection | No |
| `page.html` | Saved when a results page has no listings | No |

**`history.db` tables**

| Table | Purpose |
| --- | --- |
| `searches` | One row per saved search run, with its scope key and label |
| `listings` | One row per listing per run, holding only what the charts need: suburb, district, type, rent per week, bedrooms, bathrooms, start and available dates, agency |
| `watches` | Saved watches and their last result |
| `watch_seen`, `watch_seen_fb` | Listings each watch has already seen, for Trade Me and Marketplace |
| `settings` | Your ntfy settings |

On first start the results already in `listings.json` are saved as the first history run. New watch columns (`sources`, `fb_url`, `fb_baselined`) are added to an older database automatically on startup. History grows with every search and the app has no way to trim it. To start again, stop the API and delete `api/data/history.db`.

---

## Configuration

Settings live in `api/config.py`. Those marked with an environment variable can be overridden without editing the file.

| Setting | Default | Purpose |
| --- | --- | --- |
| `DATA_DIR` (env) | `api/data` | Where all data files live |
| `HEADLESS` (env) | `0` | Set to `1` to hide the browser window for manual searches. Trade Me may block it. |
| `MAX_PAGES` (env) | `100` | Safety cap on results pages per search |
| `PAGE_DELAY` (env) | `1.5` | Seconds between results pages |
| `MIN_WATCH_MINUTES` | `15` | Shortest watch interval |
| `WATCH_TICK_SECONDS` | `15` | How often the scheduler looks for due watches |
| `MAX_NOTIFICATIONS_PER_RUN` (env) | `5` | Notifications per run before a summary is sent |
| `HISTORY_MIN_GAP_HOURS` (env) | `6` | Minimum gap between history saves for a watch |
| `MARKETPLACE_KEEP_DAYS` (env) | `14` | Drop a Marketplace listing this long after it was last seen |
| `MARKETPLACE_MAX_PHOTOS` | `6` | Photos saved per listing |
| `MARKETPLACE_MAX_PRICE` | `5000` | Cards above this are skipped |
| `MARKETPLACE_PLACEHOLDER_PRICES` | `0, 1, 12, 123, 1234, 12345, 123456, 1234567` | Cards with these prices are skipped |
| `MARKETPLACE_MIN_WEEKLY_HOME` | `250` | Lowest believable weekly rent for a home |
| `MARKETPLACE_MIN_WEEKLY_ROOM` | `100` | Lowest believable weekly rent for a room |
| `MARKETPLACE_LIVE_SECONDS` | `120` | The extension counts as running if it checked in this recently |
| `MARKETPLACE_SCAN_TIMEOUT` | `300` | How long a watch waits for the extension to finish a scan |

**Web app.** The API address is `Api:BaseUrl` in `web/appsettings.json` (default `http://127.0.0.1:8000`). The web app listens on `http://localhost:5080` (`web/Properties/launchSettings.json`). Requests to the API time out after 2 minutes, because opening Trade Me for regions and districts can be slow.

**Extension.** The API address and the number of scrolls are under **Settings** in the popup (defaults `http://127.0.0.1:8000` and 30).

---

## Repository layout

```
run.py                          Starts the API and the web app together
api/
  main.py                       FastAPI app, request models and every endpoint
  config.py                     Settings and file paths
  scraper.py                    Playwright: regions, districts, suburbs and listings
  locations.py                  Saved suburbs (searches.csv) and results-URL building
  store.py                      Writes listings.json and listings.csv
  history.py                    SQLite history of every search
  stats.py                      Chart calculations for the Statistics page
  watches.py                    Watches, the scheduler and new-listing detection
  notify.py                     ntfy settings and notifications
  marketplace.py                Marketplace cards, saved pages, extension tasks and photos
  jobs.py                       Background jobs and the one-browser-task lock
  requirements.txt              fastapi, uvicorn, playwright
  data/                         Saved suburbs; scraped data is created here and ignored by Git
extension/
  manifest.json                 Manifest V3
  background.js                 Service worker: manual scans, 30 second check-in, background-tab scans
  cards.js                      Content script that scrolls the feed and reads cards
  popup.html, popup.js          The extension popup
web/
  Program.cs                    Blazor Server start-up and the API client
  appsettings.json              Api:BaseUrl
  Components/
    Pages/                      Listings, Map, Stats, Search, Watches and Locations
    Charts/                     ColumnChart, BarChart, RangeChart and LineChart (SVG)
    Layout/                     Top bar
  Models/                       Models.cs and StatsModels.cs
  Services/                     ApiClient, Format and ChartMath
  wwwroot/                      app.css and map.js (a small Leaflet wrapper)
```

---

## Troubleshooting

**The web app says it can't reach the API.** Start both parts with `python run.py`. If you already did, check the `[api]` output for errors. To run the API alone, use `uvicorn main:app --port 8000` from the `api/` folder.

**"Another browser task is still running" (409).** Only one Trade Me browser task runs at a time. Wait for the current search, location lookup or watch run to finish.

**A port is already in use.** `run.py` can only stop what it started. If something else is using port 8000 or 5080, stop it first.

**Picking a region on the Locations page is slow or shows an error.** The app waits for Trade Me to fill in the districts and retries up to three times. If it keeps failing, Trade Me may have changed its page; the selectors at the top of the locations section in `api/scraper.py` (`select[name='region']`, `select[name='district']`) are what to update.

**The browser console shows many HTTP 429 errors from Trade Me.** Trade Me's page makes many ad and tracking requests and some are rate limited when you reload it repeatedly. The app doesn't use them.

**A search finds no listings.** The job finishes with "No listings matched this search" and saves the page to `api/data/page.html`. Open it to see whether Trade Me showed a block page or the search genuinely had no results.

**A watch opens a browser window on every run.** Trade Me blocked headless mode for that watch, so it now uses a window. That is expected.

**The Watches page says "Marketplace skipped: extension not running".** Chrome must be open with the extension loaded and the API running. The extension counts as running if it checked in within the last 2 minutes.

**The Facebook switch isn't on the Listings page.** It only appears once Facebook listings exist. Scan a Marketplace rentals page with the extension first.

**The Map page shows an error instead of a map.** Leaflet loads from unpkg and tiles from OpenStreetMap, so the browser needs internet access.

**No trends on the Statistics page.** Trend charts need at least two saved runs of the same search.

---

## Known limits

- Everything depends on Trade Me's current page structure and its embedded page state. A site change can break the selectors or the extraction.
- The browser window is visible by default for manual searches. `HEADLESS=1` hides it, but the site may block it.
- Each search replaces the saved Trade Me listings on the Listings and Map pages. The Statistics history keeps every run.
- Only what the results page embeds is collected. Fields that exist only on an individual Trade Me listing page are not.
- The Listings and Map pages only pick up new results when you reload them. A scheduled run overwrites the results your last manual search showed.
- "Removed" in the Statistics trends means a listing that disappeared between two runs. It could have been let or withdrawn; the data can't tell which.
- A listing counts as private when it has no agency attached, so companies that aren't real estate agencies count as agencies.
- The suburb chart on the Statistics page shows only the top 15 suburbs by listing count.
- "New listings each week" only counts listings that are still up, so older weeks look thinner than they were.
- Facebook gives no exact location and no listing date, so Marketplace listings aren't on the Map and have no available date. Their suburb comes from your saved Trade Me suburbs or Facebook's place text, so some have none and are hidden by a Suburb filter.
- Beds and baths on Marketplace come from the card title. Listings that don't state them are hidden when those filters are set.
- Marketplace listings are not included in Statistics. Only the filters in the Facebook page's own URL apply to a Marketplace watch.
- A Marketplace card is stored once, so a later price change isn't picked up.
- Watches only run while the API is running and the computer is awake. Short intervals put more load on Trade Me, which may rate limit or block repeated runs.
- The extension must be loaded in your browser and the API must be running, and Facebook can change its pages without notice.

---

## Responsible use

This is a personal tool for your own rental search.

- Using the extension goes against Facebook's terms, and Facebook can restrict an account it thinks is automated. The extension never tries to get past a login or security check and doesn't read seller names, ratings or profile links.
- Trade Me's terms apply to the scraping. Keep watch intervals sensible and don't run repeated searches you don't need.
- Facebook Marketplace listings and their photos are other people's content. They are kept on your computer only and are excluded from Git.
- The API and web app have no authentication. Don't expose them to a network.

---

## Version history

| Version | Date | Summary |
| --- | --- | --- |
| 1.7.2 | 2026-11-30 | Facebook gets its own filters, sort and table; tables fit the page; Map, Statistics and New search are Trade Me only |
| 1.7.1 | 2026-11-30 | Watches can cover Marketplace; automatic Marketplace scans by the extension |
| 1.7.0 | 2026-11-30 | Card-only Marketplace capture; Trade Me / Facebook switch on the Listings page |
| 1.6.2 | 2026-11-19 | Facebook Marketplace rentals through a Chrome extension |
| 1.5.2 | 2026-11-18 | Bathrooms, available by and landlord filters on the Listings page |
| 1.5.1 | 2026-11-17 | Watches with scheduled searches and ntfy notifications |
| 1.4.1 | 2026-11-17 | Scraped data kept local; listing ages agree across pages |
| 1.4.0 | 2026-11-17 | Map page and `run.py` |
| 1.3.0 | 2026-11-17 | Locations page reliably loads districts |
| 1.2.0 | 2026-11-17 | Statistics page and the SQLite search history |
| 1.1.0 | 2026-11-17 | Listing detail panel and correct Trade Me links |
| 1.0.0 | 2026-11-17 | FastAPI service and Blazor web app |
| 0.3.0 | 2026-11-17 | Listing collection across all results pages |
| 0.2.0 | 2026-11-17 | Slimmer scraper and a URL builder |
| 0.1.0 | 2026-11-17 | Interactive script that records Trade Me region, district and suburb IDs |

---

## Licence

No licence. All rights reserved.
