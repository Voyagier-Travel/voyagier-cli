# Changelog

All notable changes to `@voyagier/cli` are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [5.2.0] — 2026-12-30

`voyagier mcp install` reaches VS Code, Windsurf, Gemini CLI and Codex. Travel-policy refusals come back as `APPROVAL_REQUIRED` / `NO_ELIGIBLE_APPROVER` with the server's next step. The registry snapshot matches the server's 134 tools, including your own Travel Wallet and `request_approval`.

### Added

- **`voyagier mcp install` supports VS Code, Windsurf and Gemini CLI** (VOY-2043). `vscode` writes the Copilot-native config (`~/.copilot/mcp-config.json`, or the workspace-root `.mcp.json` with `--project`) as a typed `http` entry; `windsurf` writes `~/.config/devin/mcp_config.json` (`--project`: `./.devin/mcp_config.json`) with `serverUrl`; `gemini` writes `./.gemini/settings.json` (`--global`: `~/.gemini/settings.json`) with `httpUrl`. Same contract as before: only the `voyagier` entry is touched, an unparseable file aborts with `STATE_CORRUPT`, the token is masked in output, `--dry-run` and `--json` apply.
- **Travel-policy refusals keep their own code** (VOY-2917). A `book_plan` the company's travel policy refuses now comes back as `APPROVAL_REQUIRED`, and a `request_approval` nobody but you could decide as `NO_ELIGIBLE_APPROVER`, instead of `API_ERROR`. Both are clean refusals: nothing was applied, so the message never carries the "this WRITE errored … may have been applied" caveat (it is dropped if a server appends one), and `details.serverDetails` carries the server's `nextStep` (`REQUEST_APPROVAL` or `WAIT_FOR_DECISION`), `approvalLevel`, `pendingRequestId` and `checkoutId` when set. The `request_approval` tool is in the registry snapshot below.
- **`voyagier mcp install codex`** (VOY-2043). Writes a `[mcp_servers.voyagier]` table (`url` + `http_headers` Authorization) into `~/.codex/config.toml` (`$CODEX_HOME` honored; `--project`: `./.codex/config.toml`). The file is edited as text: an existing `voyagier` table and its sub-tables are replaced in place, otherwise the table is appended, and every other byte, comments included, is kept. The result is parsed back and compared with the input before anything is written; invalid TOML, a non-table `mcp_servers`, or a `voyagier` entry written as an inline table abort with `STATE_CORRUPT`. Adds `smol-toml` (parse-only) as a dependency.
- **Your own Travel Wallet** (VOY-2798). The server now publishes six tools that act only on the token owner's wallet: you and the people you personally travel with. They are `list_wallet_travellers`, `add_wallet_traveller`, `update_wallet_traveller`, `add_wallet_document`, `update_wallet_document` and `delete_wallet_document`. Numbers come back as the last 4 only. Sharing with an advisor stays in the web app.

### Changed

- **Checked-in registry snapshot (`src/mcp/fixtures/remote-tools.json`) refreshed to the server registry (134 tools, from 94).** New tools: trips (`create_trip`, `update_trip`, `publish_trip`, `get_my_trip`, `list_my_trips`, `get_bookable_trip`, `list_bookable_trips`), trip events and places (`create_trip_event`, `update_trip_event`, `delete_trip_event`, `list_trip_events`, `add_trip_place`, `list_trip_places`, `highlight_event`, `unhighlight_event`, `highlight_place`, `unhighlight_place`, `move_event_highlight_to_front`, `move_place_highlight_to_front`), photos (`create_photo_uploads`, `get_photo_upload_status`, `list_trip_photos`, `delete_trip_photo`, `set_cover_photos`), sharing (`get_sharing`, `set_share_access`, `email_people`), rides (`search_rides`, `set_ride_transport_event`, `remove_ride_transport_event`, `get_ride_transport_events`), Travel Wallet (`add_wallet_document`, `update_wallet_document`, `delete_wallet_document`, `add_wallet_traveller`, `update_wallet_traveller`, `list_wallet_travellers`), `set_cost_code`, `set_booking_cancelled` and `request_approval`. New parameters: `update_traveller` `--phone` / `--contact_refused` (`--telephone` kept as a deprecated alias), `search_flights` `--alternate_origins` / `--alternate_destinations`, `set_airport` groups gain `alternate_codes`, `get_search_status` `--cabin`, `update_plan` `--show_per_traveler`, `confirm_booking_import` `--contacts` / `--notes`.
- `npm run refresh:mcp-fixture` now runs the tool list through the MCP SDK's `tools/list` result schema before writing, so a registry export (`--from`) and a live response produce the same fixture — key order included — and the byte-for-byte proxy specs hold whichever source refreshed it.
- **`voyagier auth setup` points your own details at the Travel Wallet.** It used to name `update_traveller` / `add_traveller_document`, which write a plan's traveller (and an advisor's client roster), as the way to edit profile details. It now names `list_wallet_travellers` / `add_wallet_document` for your own details, and labels the plan tools as plan and client-roster tools, separate from your wallet.
- `AGENT.md` and the skill explain the wallet tools and how they differ from a plan's traveller.

## [5.1.0] — 2026-11-16

The registry snapshot now matches the server's 94 tools, including the one-call `add_flight` / `add_hotel` / `set_flight_date` / `restore_plan`. `get_plan_quote` prints the processing fee, payments received and balance due. Renamed parameters keep their old names as deprecated aliases.

### Changed

- **Checked-in registry snapshot (`src/mcp/fixtures/remote-tools.json`) refreshed to the server registry (94 tools).** New tools:
  - `add_flight` and `add_hotel` put one or more flights or hotel stays on an existing plan in one call, with every airport, date and room count set.
  - `set_flight_date` moves one flight leg to another day.
  - `restore_plan` brings back an archived plan.

  New parameters:
  - `create_plan` gains `--flights` / `--stays` (the same shapes `add_flight` / `add_hotel` take, replacing the template's flights or accommodation) and `--separate_flight_bookings`.
  - `add_goal` gains `--destination_id`.
  - `add_travellers` gains `--save_travellers_to_client`.
  - `search_hotels` gains `--room_count`.
  - `set_room_count` gains `--rooms` (who shares which room).
  - `book_plan` gains `--expect_deposit_credit_cents` (a guard on credit already paid).
  - `list_plans` gains `--query`, `--timing`, `--archived`, `--client_ids`, `--destinations`, `--sort_by` and `--sort_direction`.
  - `list_clients` gains `--client_types` and `--statuses`.

  Renamed parameters. The old names are still published as deprecated aliases of the same values, so existing scripts keep working:
  - `search_flights`: `--from` / `--to` / `--date` / `--return` → `--origin` / `--destination` / `--departure_date` / `--return_date`. Neither spelling is marked required in the schema because the server checks for one of them after resolving aliases.
  - `create_plan`: `--travel_destination_id` → `--destination_id`.
  - `set_destination`: `--name` → `--destination`. It also accepts `--travel_destination_id` as a deprecated alias of `--destination_id`.
  - `update_client_traveller`: `--telephone` → `--phone`.
  - `create_plan` / `add_travellers` `--travellers` entries: `telephone` → `phone`.

  README and skill examples use the new names.
- **Checkout guidance counts payments already received.** With a deposit on file the client owes `get_plan_quote`'s `balanceDueCents` (subtotal plus fee, minus `paymentsReceived`), not the subtotal plus the fee: the server's `book_plan` description now says so and names `--expect_deposit_credit_cents`, and AGENT.md's payment note and the skill's checkout step and quirks follow. They also say the processing fee is excluded from `chargeableTotalCents` rather than absent from the quote: the quote reports it as `processingFeeCents`.
- **`get_plan_quote` human output prints the rest of the bill.** After the chargeable total come the processing fee, each payment received (e.g. `Deposit −$250.00`) and the balance due, as the server sent them. The printed `book_plan` command adds `--expect_deposit_credit_cents` when a payment is on file. `--json` is unchanged. This is the one CLI-side change in this release; the new tools and parameters above reach generated commands from the live `tools/list`, and the snapshot only keeps the offline specs and docs in step.

## [5.0.0] — 2026-11-04

The CLI keeps only your token; identity comes from the server's `whoami`, and human output prints the server's fare, pricing and status fields as sent.

### Removed — BREAKING

- **The local traveller profile is gone.** `voyagier auth setup` no longer collects home airports (`--airports`), preferred cabin (`--cabin`), passport, frequent-flyer or hotel loyalty numbers, and `credentials.json` holds the token only — no cached profile, no API URL. Nothing in the CLI read that data (no command ever defaulted `--from` to a home airport), and the server owns all of it: the home base on the web profile (`whoami` reports it as `profile.homeLocation` and the server uses it as the default booking origin), passports and loyalty numbers on the plan's travellers via `update_traveller` / `add_traveller_document`. `auth setup` now prints that pointer, naming the traveller tools the live tool list publishes.
- **The direct GraphQL client is gone** (`src/api.ts`, `src/queries.ts`): every request the CLI makes is an MCP call. With it go `VOYAGIER_API_URL`, the `--url` option of `auth set-token` and `auth login`, the URL normalization and its one-time warning, and the `doctor` `api-url` check. `VOYAGIER_MCP_URL` is the one endpoint setting.
- Existing installs: run `voyagier login` (or `auth set-token -`) once after upgrading; the old `credentials.json` fields are ignored.

### Changed — BREAKING

- **`auth status` and `auth login` read the identity from the server's `whoami` tool** instead of a GraphQL `me` query: user (name and email), roles (travel advisor / trip planner / admin and the `role` the account plans as), home base (`profile.homeLocation`), and the token's audit label (the name given to the token when it was minted; printed when the server reports it, otherwise explained). `status` prints the MCP URL instead of the API URL and `MCP: connected` instead of `GraphQL: connected`. `login` takes `--web-url <origin>` (default `https://travel.voyagier.com`) for the tokens page and tells you to name the token for the machine, since that name is what the server's audit log records.

### Changed

- **Human output prints the server's fare, pricing and status fields verbatim.** Flight rows and `get_plan_quote` lines print the server's `fareByFlight` ("DXB→DOH Economy, Main Cabin · DOH→SIN Economy, Basic Economy") and `brand` as sent; the CLI no longer builds its own cabin label from `legs[]` (legs are listed, values as sent, only when `fareByFlight` is absent) and no longer writes "cabin per flight not reported". `get_plan_quote` lines add `priceTier` · `fetchedAt`, `refundable`, `checkedBags` and the `display_currency` `estimatedTotal`; the quote prints its `estimatedTotal`, `pricingNote` and each checkout blocker's `missingTravellerIds`. Options digests (`search_*`, `get_search_status`, `promote_search`, `get_options`) add one line with `fetchStatus.priceTier` · `fetchedAt` · `expiresAt` and the `pricingNote`. `get_plan_status` prints every blocker's and next action's `gate`, `leadProblem`, `candidateSelectionIds`, `summary.checkoutOnlyBlockerCount` and the `itemId` / `participantChoiceId` / `airportRole` / `travellerIds` a next action names. CLI-written hint sentences ("0 options yet — poll…", "No events yet — select…", "No items in the cart yet.", "To book at exactly this price:", "No gated booking possible:") are replaced by neutral labels; the server's `nextStep` / `howToRefine` / blocker text is the guidance. `--json` is unchanged.
- **Checked-in registry snapshot (`src/mcp/fixtures/remote-tools.json`) refreshed to the server registry (90 tools).** The server merged the three per-event guide tools (`add_guide_event`, `update_guide_event`, `delete_guide_event`) into `edit_plan_events` (batched `--add` / `--update` / `--delete`) and added `list_plan_events`; `list_plans` gains `--start_date` / `--end_date`. New tools: `search_restaurants` (Google Places restaurants around a destination or map point) and `search_attractions` (Viator attractions at a destination), both promotable onto a plan with `promote_search`, plus `set_goal_travellers`, already on the server's `main` but missing from the snapshot. `search_hotels` gains `--commissionable_only` and `--property_types`; `add_goal` and `promote_search` gain `--date` (the goal's day on the itinerary). Descriptions follow the server, including `search_hotels --commissionable_only` now keeping a property that sells any commissionable rate. Generated commands pick these up from the live `tools/list` at startup; the snapshot only keeps the offline specs and docs in step. No CLI behaviour changes.
- **Tool cache TTL is one hour (was 24).** Once `~/.voyagier/tools-cache.json` is older than an hour, the next tool command refetches `tools/list` before running, so a tool the server publishes reaches the generated commands within the hour of use; `doctor` and an unknown command name still refresh it at once. `voyagier --help` alone keeps printing the cached list (it never fetches), as before.
- **`doctor` drops the `state-files` check** and the `VOYAGIER_STATE_DIR` override: the `last-*.json` files it inspected were removed in 4.0.0 and nothing writes them. `--json` `data.checks[]` is now `auth`, `mcp`, `whoami`, `version`.
- **3.x `places` stubs name the server's place tools.** `places list` → `list_plan_places`, `places get` → `get_place`, `places highlight` / `unhighlight` → `update_place`; `places attach` stays unmapped (no tool attaches a place to a plan) with a note on how place records come to exist. The 4.0.0 migration table is regenerated from the same source.
- **AGENT.md:** getting started calls `voyagier whoami --json` and reads its `guidance` (the full routing rules for the account's role); a note on fare brand — the per-flight `brand` on `segments[].legs[]` (search rows), `fare.legs[]` (Fare & Cabin rows) and `legs[]` (quote lines), `fareByFlight`, and top-level `brand` only when every reporting flight agrees; date windows are inclusive at both ends; `book_plan` opens a Stripe checkout for the pre-fee `chargeableTotalCents` and the processing fee is shown on the checkout page. README's error-code list matches AGENT.md's table.

### Removed

- Internal `cents()` / `money()` helpers in `src/format.ts` (no callers since the 3.x price gate moved to the server's `book_plan --expect_total_cents`).

## [4.5.0] — 2026-10-26

`voyagier update` brings an installed CLI to the latest release.

### Added
- `voyagier update` (alias `upgrade`): updates this install to the latest release the way Gemini CLI and Vercel CLI do — detect which package manager installed the running copy (npm global, the `npm install -g voyagier` alias, pnpm, yarn, bun, volta) and run that manager's own command, then verify the copy on PATH moved. npx/pnpx/bunx runs, git checkouts and project-local installs get the right instruction instead. `--check` reports current vs latest for every install kind (exit 1 when outdated); `--json` for scripts. `update` and `upgrade` are local commands: they never contact the MCP server.

### Changed
- `doctor` now points to `voyagier update` when a newer version exists.
- **Checked-in registry snapshot** (`src/mcp/fixtures/remote-tools.json`) refreshed again from the server's registry export (88 tools): every tool now states `readOnlyHint`, `destructiveHint` and `openWorldHint` as explicit booleans (where `destructiveHint` was previously omitted on read-only tools and `openWorldHint` on every tool), so an MCP host reads the annotation instead of inferring it. The server's rules, as the snapshot now records them (OpenAI's plugin guidelines: a tool confined to a bounded account or catalog is not open-world just because it calls a hosted service): `openWorldHint: true` on exactly 11 tools — the open inventory and place searches (`search_destinations`, `search_flights`, `search_hotels`, `search_activities`, `refresh_options`) and the tools that take a caller-supplied URL or an outside identity (`add_plan_media`, `add_place_media`, `add_product_media`, `create_booking_import`, `confirm_booking_import`, `invite_collaborator`); every other tool, including `get_options`, `get_search_status`, `get_plan_status`, `get_plan_quote` and `book_plan`, says `false`. A tool is destructive when it deletes, archives, removes, overwrites generated content or clears a reference — so `set_plan_lead` (`--traveller_id null` clears the lead), `archive_client` and `clear_guide_block_overrides` now say `destructiveHint: true`, while field edits on your own records (`update_plan`, `update_client`, `update_traveller`, `update_client_traveller`) and additive copies (`save_travellers_to_client`) stay `false`. Descriptions and inputs match the server's current `main`, including the flight price tier text on `search_flights`, `get_options`, `get_plan_quote` and `book_plan` (List vs Pinned shopping prices and `fetchedAt`) and the traveller-document inputs' letters-and-digits-only rule and expiry-date requirement. Like every server tool these reach your commands on deploy with no CLI change.
- **Fare rows and quote lines print the cabin on each flight (VOY-2277).** A flight fare has no single cabin: the server now reports the cabin booked on every operated flight, in flight order, as `fare.legs[]` on a Fare & Cabin row (`get_options`) and `legs[]` on a flight quote line (`get_plan_quote`), each entry carrying `origin`, `destination`, `carrier`, `flightNumber`, `cabin` and `bookingCode`. The conditions line under a flight row and the line under each flight quote line print those cabins per flight — `BWI→ORD Economy · ORD→CDG Business` — and the Fare & Cabin row is named by the cabins it flies (`Business`, `Economy + Business`). `cabinClass` (the slot the fare was priced under, or the lowest leg cabin on a supplier primary fare) and the deprecated `bookedCabin` are no longer printed as the cabin, and the earlier `(requested <slot>)` / `(mixed cabins)` notes are gone. When `legs` is null or absent the line reads `cabin per flight not reported` instead of falling back to `cabinClass`; a `search_flights` result row, which carries only the slot, reads the same way until the journey is picked. AGENT.md gains a "Cabin is per flight" note. `--json` output is unchanged.
- **Checked-in registry snapshot** (`src/mcp/fixtures/remote-tools.json`) refreshed from the server's registry export (88 tools). Tool descriptions now explain the flight price tier (`priceTier`: List | Pinned, with `fetchedAt`) on `fetchStatus`, flight quote lines and the `book_plan` dry run — both are shopping prices and only the checkout total is final — the per-flight cabin (`legs[]`) on Fare & Cabin rows and flight quote lines with `cabinClass` as the priced slot only and `bookedCabin` deprecated, per-leg `origin` / `destination` on summary segments, the lead-traveller gate in `get_plan_status`, and serial plan writes (`PLAN_BUSY`). Six client-roster tools are added (`list_client_travellers`, `add_client_travellers`, `update_client_traveller`, `add_traveller_document`, `set_plan_lead`, `save_travellers_to_client`), `create_plan` / `add_travellers` gain roster flags and the search, status and quote tools gain `--display_currency`. No tool removed or renamed. Like every server tool these reach your commands on deploy with no CLI change; the snapshot feeds the docs and generated-surface specs and the server-side parity check. `set_plan_lead --traveller_id` is the first required flag that also accepts `null`, which the schema-flags spec now pins.

## [4.4.0] — 2026-09-30

JSON-literal flags document their keys in `--help`.

### Added
- **JSON-literal flags list their keys in `--help`.** A flag that takes an object or an array of objects now shows the keys the server's schema names — `(JSON array of {code*, traveller_names, traveller_ids})`, `*` marking a required key — followed by a `Keys:` clause with each key's type (`string`, `integer`, `string[]`, enum choices as `A|B`) and description, so `voyagier set_airport --help`, `create_plan --help` (`--travellers`) and `update_traveller --help` (`--passport`) read the nested contract without the raw schema. Local `$ref`s on the item and key schemas are resolved; a key name that is not a valid flag name is left out; past twelve keys the names alone are listed. A malformed or mis-shaped literal is rejected with the same shape line (`--groups expects a JSON array of {code*, …}`). Flags whose schema names no keys keep the previous `(JSON array)` / `(JSON object)` hint; parsing and `--json` output are unchanged.

## [4.3.0] — 2026-09-30

Flag generation and search-output changes, a registry snapshot catch-up, and the `voyagier` package now ships at the same version as `@voyagier/cli`.

### Added
- **`--no-<flag>` sends `[]` on every repeatable array flag.** An omitted array flag still sends nothing (the server's stored or default value applies) and `null` on a nullable flag still sends JSON null; `--no-airlines` sends `airlines: []`, the server's "pass an empty list to clear" where a tool defines it (`voyagier get_search_status --search_id <id> --no-airlines --no-exclude_airlines` reads every carrier of a stored search). The companion appears in `--help` under the flag it negates; JSON-array flags keep taking the literal `[]`. README and AGENT.md describe the convention.
- **Search digest footer.** The human view of `search_flights`, `search_hotels`, `search_activities`, `get_search_status` and `promote_search` now prints, from `optionsSummary`: `matchedCount` of `optionCount` when a filter is active, the carrier counts (`airlines`, `TP 9  UA 5`), `noMatchReason` when a filter matched no carrier, the next page as a copy-pasteable `voyagier get_search_status --search_id <id> --cursor <nextCursor>` line (values shell-quoted) when `nextCursor` is present, and the server's `nextStep` / `howToRefine` sentences. Rows without these fields render as before; `--json` output is unchanged.
- **Flight row fare conditions and legs.** A flight row prints a second line with the lead fare's conditions when the server sends them — cabin, refundable / non-refundable, changeable / no changes, baggage (`carry-on …`, `checked …`; a null checked allowance is unknown and not printed), fare basis codes, base fare + taxes — and each segment's legs as marketing carrier + flight number, with the operating carrier when it differs (`EK 384 (op. FZ)`). Rows without the fields render exactly as before.

### Fixed
- **Local `$ref` in a tool's input schema.** The flag generator resolves `#/definitions/…`, `#/$defs/…` and any other pointer into the tool's own `inputSchema` on property and items schemas before deciding a flag's type, so a referenced `{type: "string"}` items schema is a repeatable string flag like an inline one: `--exclude_airlines UA DL` on `search_flights` and `get_search_status` parses like `--airlines` instead of demanding a JSON literal. Sibling keywords beside the reference (its own description) win; a reference that cannot be resolved locally falls back to the JSON-literal flag as before.

### Changed
- **The `voyagier` package ships at the same version as `@voyagier/cli`.** Each release publishes both packages with one version number, and `voyagier@X.Y.Z` requires `@voyagier/cli@^X.Y.Z`. The alias description and README now present it as the official short name. A spec checks that `alias/package.json` matches the root version.
- **Checked-in registry snapshot** (`src/mcp/fixtures/remote-tools.json`) refreshed from the server's registry export (82 tools). Client records are archived rather than deleted: `delete_client` is gone, `archive_client` and `restore_client` (both `--client_id`) are added, and `list_clients` gains `--archived` to list archived clients; `create_plan` / `update_plan` refuse an archived client. Standalone flight searches gain airline filters and paging: `search_flights` takes `--airlines` / `--exclude_airlines`, and `get_search_status` takes `--airlines`, `--exclude_airlines`, `--cursor`, `--limit` and `--sort`. The `search_hotels` `country` description says it also restricts results to that country and is part of the search identity; `radius_miles` says the server scales the default radius to the geocoded place. Like every server tool these reach your commands on deploy with no CLI change. The 3.x migration table maps `voyagier clients archive` to `archive_client`.

## [4.2.0] — 2026-09-25

Registry snapshot catch-up plus two digest changes. The hotel distance / `country` / `radius_miles` entry and the bookable-pair entry describe the server contract the CLI now renders; each reaches your commands when the matching server change deploys (VOY-2350 / VOY-2340).

### Added
- **Hotel distance on the options digest.** A hotel row on `search_hotels`, `get_search_status`, `promote_search` and `get_options` output shows `· 1.2 mi` when the server's `optionsSummary.topOptions[].distanceMi` is present (miles from the searched point, one decimal); rows without one are unchanged. Checked-in registry snapshot (`src/mcp/fixtures/remote-tools.json`) refreshed from the server's registry export: `search_hotels` gains optional `country` (ISO 3166-1 alpha-2) and `radius_miles` flags and its description says to write `District, City` for a neighbourhood (the search anchors there at 3 mi; `radius_miles` overrides); hotel rows carry `distanceMi`. Requires the matching server change (VOY-2350 / VOY-2351). AGENT.md gains one line on hotel search.

### Changed
- **Checked-in registry snapshot** (`src/mcp/fixtures/remote-tools.json`) refreshed from the server's registry export: the `search_hotels` description says the 3-mile anchor for a `District, City` query holds when the city is a known destination (read `distanceMi` to confirm) and that an ambiguous city name needs its country (`Montmartre, Paris, France`). Every other descriptor is unchanged. AGENT.md's hotel-search line says the same. Requires the matching server change (VOY-2350).
- **Options digest rows carry `bookable` + `bookableReason` only where they book as themselves.** On `optionsSummary.topOptions` (`search_flights`, `search_hotels`, `search_activities`, `get_search_status`, `promote_search`, `get_options`) the row boolean `isBookable` is gone. A row that books as itself — a Fare & Cabin fare, a hotel room rate, an activity option, or an imported or custom item — carries `bookable` + `bookableReason`, the pair `get_plan_quote` lines already used (`bookableReason` names the cause: already reserved / booked / paid on this plan, or not offered for booking right now). Every other row, and every search-result row, carries no bookable key at all. The human renderers print a leaf's verdict with the server's reason and nothing on the other rows; the old blanket `not bookable` tag on every row is gone. `get_plan_status` (`summary.bookableNow`, `cart.bookableCount`), `get_plan_choices` (`isBookable`), `get_plan_quote` and `update_option --is_bookable` are unchanged. `--json` output is the server payload as sent. AGENT.md gains a "Reading search results" note; the path from a result to a booking is in the `search_flights`, `search_hotels`, `search_activities` and `get_options` descriptions. Checked-in registry snapshot (`src/mcp/fixtures/remote-tools.json`) refreshed to the matching server registry; the same refresh carries the server's earlier `delete_plan` → `archive_plan` rename (archiving hides a plan from its owner, client and collaborators instead of deleting it — `voyagier archive_plan --plan_id <PLAN_ID>`; the 3.x migration map and AGENT.md point at it) and the optional-parameter descriptions the server added since the previous snapshot. Generated command flags that move with this refresh: `add_guide_event` / `update_guide_event` gain `--media_id` (event card image, a media object id from `list_plan_media_objects`; null restores the default on update); `add_guide_comment` / `update_guide_comment` gain `--end_day_date` (multi-day day notes) and `update_guide_comment` gains `--day_date` with `--text` now optional; `delete_client` is present (81 tools).
- **Checked-in registry snapshot** (`src/mcp/fixtures/remote-tools.json`) refreshed from the server's registry export: `create_plan` no longer requires `client_id` (advisors pass the client the plan is for; trip planners omit it and the plan is created on their own client) and the `list_clients` description follows. Every other descriptor is unchanged. Requires the matching server change (VOY-2315). README describes the two account tiers accordingly.
- **Checked-in registry snapshot** gains `delete_client` (advisor-only, destructive: removes a client record that has no trip plans attached; the self client can never be deleted). Like every server tool it appears as `voyagier delete_client --client_id <CLIENT_ID>` on deploy with no CLI change. Requires the matching server change (VOY-2316).

## [4.1.0] — 2026-09-21

The hosted MCP server renamed its tools to verb-first names and grew from 30 to 80 published tools; this release brings the CLI's docs, human renderers and 3.x migration map up to that registry. The proxy and the generated command surface are unchanged: they always reflected the live `tools/list`.

### Changed
- **Verb-first tool names.** The server's tools are now `create_plan`, `list_plans`, `get_plan_status`, `get_plan_itinerary`, `get_plan_quote`, `book_plan`, `get_search_status`, `get_options`, `get_plan_choices`, `add_goal` / `update_goal` / `delete_goal`, `list_clients` / `get_client` / `create_client` / `update_client`, `add_travellers` / `list_travellers` / `update_traveller` / `delete_traveller`, `list_bookings` / `get_booking`, `set_plan_dates`, `list_collaborators` / `remove_collaborator`, `update_plan` / `delete_plan`. `choose_room_slot` is gone: `set_room_count` sets how many rooms the hotel goal shops and books (on the goal's RoomArrangement selection); each room slot row is then decided with `select_option` (row ids from `get_plan_choices`). `set_room_rates` only edits the rate list of an imported or hand-added room. `plans goal-assign-travellers` maps to `move_travellers` (`update_goal` does not assign travellers). The 3.x removal messages, the migration table below (regenerated in the 4.0.0 section), AGENT.md, README, the skill file and the `--help` quick start use the new names; every mapped replacement is live, none is "planned" any more.
- **Human renderers** follow the rename: `get_plan_status`, `get_search_status`, `get_options`, `get_plan_itinerary` and `get_plan_quote` render the compact view that `plan_status`, `search_status`, `get_selection_options`, `itinerary` and `quote` had. `refresh_options` returns `true` and prints JSON like every other tool; it no longer shares the `get_options` renderer. The copy-pasteable acceptance line reads `voyagier book_plan …`.
- **Results are the bare payload.** The server returns each tool's payload object directly; the `{ "<operation>": payload }` envelope is gone. `--json` prints exactly the parsed text block, and the renderers read the payload as sent — the single-root-key unwrap is removed, so a genuine one-field result such as `{ "items": [] }` is never opened up.
- **Checked-in registry snapshot** (`src/mcp/fixtures/remote-tools.json`) refreshed to the 80 tools the server publishes (78 planning tools plus the discovery tools `search_tools` and `get_tool_details`). The specs that build the offline command surface run against this list.
- `select_option` examples drop `--selection_id`: `option_id` is the only required input; the row and traveller inputs are optional.

### Added
- **Nullable flags accept `null`.** An input the schema declares nullable (`type: ["string", "null"]` or `anyOf` with a null member — `update_plan --description` / `--cover_media_id`, `update_guide_block --place_id` / `--start_place_id` / `--end_place_id`, `update_guide_event --description` / `--start_local` / `--local_time` / `--duration_minutes`) keeps its base type and additionally takes the literal `null`, sent as JSON null so the server's "pass null to clear" works from the CLI. `--help` marks these flags `(pass null to clear)`; `anyOf` unions with one non-null member are typed like that member instead of falling back to a JSON literal. A nullable array of strings or numbers stays a repeatable flag and takes `null` as its only value (`--x null` clears the list; `null` next to another value is an error). On every other flag `null` gets no special treatment: a string flag sends the text `null`; a number, enum or object flag rejects it like any other invalid input.
- `npm run refresh:mcp-fixture -- --from <file>` writes the fixture from a `tools/list` export on disk (bare array or `{ "tools": [...] }` envelope) through the same validation as the live mode. No token is needed, and the snapshot can follow the server's registry source rather than a deployment.
- `voyagier search_tools --query <words>` and `voyagier get_tool_details --name <tool>` appear as commands like every other server tool; the docs point at them for discovery.

## [4.0.0] — 2026-09-12

### ⚠️ BREAKING — the CLI is a client of the Voyagier MCP server

**Why.** Two implementations of one verb drift. The 3.x CLI carried its own GraphQL for every trip-planning command and the stdio server carried a second, hand-maintained tool table; each surface aged on its own schedule and agents that learned one found the other missing a tool or an input. In 4.0 there is one implementation of every verb, on the hosted Voyagier MCP server (`https://mcp.voyagier.com/api/mcp`), and every surface is a client of it: `voyagier <tool_name> --<param> <value> …` calls `tools/call`, the stdio server and the Claude Desktop extension forward `tools/list` and `tools/call` to it unchanged, and MCP-native hosts connect to it directly. A tool published on the server reaches every surface on deploy, with no CLI release.

#### Added
- **`src/mcp-client`:** a fetch-based MCP client over Streamable HTTP — `initialize`, `tools/list`, `tools/call`; Bearer PAT from the existing credential store; JSON and SSE responses; `Mcp-Session-Id` echoed when the server issues one, with one re-initialize on a stale-session 404; `429` surfaces as `RATE_LIMITED` with `details.retryAfterSeconds` from `Retry-After`; `401` → `AUTH_FAILED`, `403` → `PERMISSION_DENIED`, network failures → `NETWORK`, a tool's `isError` result → `API_ERROR` carrying the tool's own text.
- **Generated command surface:** one command per tool, flags typed from the tool's JSON input schema (string, integer/number, boolean, enum with choices, arrays as repeatable flags, objects and arrays of objects as JSON literals), required inputs enforced before any network call, the tool's description as `--help`. `--json` prints the result content as JSON; `plan_status`, `search_flights` / `search_hotels` / `search_activities` / `search_status` / `promote_search`, `get_selection_options` / `refresh_options`, `itinerary` and `quote` render a compact human view without it.
- **Tool cache:** `~/.voyagier/tools-cache.json` (24h TTL, keyed by endpoint) holds the server's `tools/list` and its `instructions`. Refreshed by `voyagier doctor`, on a cache miss, and when a command name is not in the cache (so a newly published server tool works on first use).
- **Tool-surface hash:** a stable digest of the server's tool names + input schemas, reported by `doctor` (`details.surfaceHash`, with the previous run's hash and the absolute list timestamp) and by the new global `--verbose` flag on stderr, so scripts can detect when the calling contract changed.
- **`VOYAGIER_MCP_URL`** environment variable: the MCP endpoint every command, the stdio proxy and the extension talk to (default `https://mcp.voyagier.com/api/mcp`). Same rule as `VOYAGIER_API_URL`: `https://` only, `http://` accepted for loopback hosts.
- Error codes `RATE_LIMITED` and `COMMAND_REMOVED`.

#### Changed
- **`voyagier mcp` is a proxy for the hosted server.** The stdio server holds no tool table: `tools/list` and `tools/call` are forwarded to the hosted MCP server with the token from `VOYAGIER_TOKEN` (or the stored credentials) and the results are returned exactly as the server sent them — the same descriptors, content blocks, `structuredContent` and `isError`. The server's `instructions` from `initialize` are passed through as the proxy's own. Capabilities are not: the proxy advertises plain `tools` and does not expose `listChanged`, because the hosted server sends no notifications for it to relay; hosts re-list tools on their own cadence (or after `voyagier doctor` refreshes the cache), and a token fixed while the host stays open is picked up on the next request. `doctor` and `agent_docs` are no longer tools; `voyagier doctor` and `voyagier agent-docs` are CLI commands. When the hosted server cannot be reached, the local handshake still succeeds so the host can show the problem: `instructions` explain it and each request answers with a JSON-RPC error that names the fix — `401` → set `VOYAGIER_TOKEN`; `429` → the server's `Retry-After`; unreachable → check the connection. Requests re-attempt the remote handshake, so fixing the environment needs no restart.
- **Claude Desktop extension (MCPB)** is the same proxy: same entry point (`voyagier mcp`), same `VOYAGIER_TOKEN` user setting, now described as connecting to the hosted Voyagier MCP server.
- **`voyagier agent-docs`** prints the server's `instructions` (the trip-planning guidance: tool order, search completion, booking gates) first, then the CLI's own usage notes (auth, flags-from-schema, `--json`, exit codes). The instructions are read from the tool cache when fresh and fetched otherwise; `--json` returns `{ instructions, instructionsSource, content, format }`. AGENT.md no longer carries trip-planning guidance of its own.
- **`voyagier doctor`** checks the MCP connection instead of the GraphQL schema: credentials present → `initialize` + `tools/list` (tool count, server identity, cache refresh) → `whoami` when the server publishes that tool → state files → npm version. The `schema` and `reachability` checks are gone.
- **README and AGENT.md** rewritten around the tool model.
- Every tool result is passed through the same ANSI/control-character sanitizer the 3.x GraphQL boundary used before it is rendered.
- The `graphql` package is no longer a dependency (nothing at runtime imported it; the one profile mutation behind `auth setup` is sent with `fetch`).

#### Removed
- **Every 3.x trip-planning command.** Running one still parses, prints `This command was removed in 4.0. Use: voyagier <tool> [flags]` and exits 1 (`COMMAND_REMOVED`; JSON envelope under `--json`). Kept as local commands: `auth *`, `doctor`, `mcp install`, `mcp`, `agent-docs`, `telemetry`.
- The hand-written GraphQL documents behind those commands (`src/queries.ts` keeps only the profile mutation `auth setup` uses), the local search/selection state files (`last-search.json`, `last-options.json`), and the `--agent` markdown output mode.
- The stdio server's own tool table (`src/mcp/tools.ts`), its CLI-spawning execution path, and the `doctor`, `agent_docs`, `create_client`, `add_traveller`, `listings_list`, `listings_add_to_selection`, `book_dry_run` and `booking_status` tools it alone exposed. The hosted server's `quote` is the booking preview; `bookings_list` covers booking status.
- Flags are the tool's snake_case property names (`--plan_id`, `--selection_id`) rather than the 3.x kebab-case flags (`--plan`, `--selection-id`). JSON payloads are the server's `{ "<operation>": … }` shape.
- The `refresh:plan-schema` script and the plan-schema snapshot it maintained (no GraphQL documents remain to check).

#### Rate limit
The hosted MCP endpoint is limited per token to **180 requests per minute**, across every client of that token (the CLI, the stdio proxy, MCP-native hosts). Scripted loops should back off; the CLI reports `RATE_LIMITED` with `details.retryAfterSeconds`, and the stdio proxy returns a JSON-RPC error carrying the same `Retry-After`.

#### Migration table

Generated from `src/removed-commands.ts` — the same table drives the runtime removal messages, and a spec fails when this section drifts from it. Tool names are the server's current, verb-first names (regenerated in 4.1.0). When a server has not published a replacement yet, the removal message says so at runtime and points at `voyagier doctor` to refresh the tool list.

| 3.x command | 4.0 replacement | Note |
|---|---|---|
| `voyagier destinations search` | `voyagier search_destinations` |  |
| `voyagier plan-trip` | `voyagier create_plan` | Pass travellers as a JSON array with --travellers. |
| `voyagier plan-status` | `voyagier get_plan_status` |  |
| `voyagier plans create` | `voyagier create_plan` |  |
| `voyagier plans list` | `voyagier list_plans` |  |
| `voyagier plans get` | `voyagier get_plan_status`, `voyagier get_plan_itinerary`, `voyagier get_plan_choices` | There is no raw plan read; use the read view you need. |
| `voyagier plans summary` | `voyagier get_plan_itinerary` |  |
| `voyagier plans update` | `voyagier update_plan` |  |
| `voyagier plans delete` | `voyagier archive_plan` | Plans are archived (hidden), not deleted. |
| `voyagier plans items` | `voyagier get_plan_status`, `voyagier get_plan_choices` |  |
| `voyagier plans remove-item` | `voyagier delete_goal` |  |
| `voyagier plans share` | `voyagier share_plan`, `voyagier invite_collaborator` | share_plan grants the plan's client access; invite_collaborator adds another user. |
| `voyagier plans collaborators` | `voyagier list_collaborators` |  |
| `voyagier plans unshare` | `voyagier remove_collaborator` |  |
| `voyagier plans shared` | `voyagier list_plans` | Use --relationship shared. |
| `voyagier plans comments` | — |  |
| `voyagier plans vote` | — |  |
| `voyagier plans bookable` | `voyagier get_plan_quote` |  |
| `voyagier plans goals` | `voyagier get_plan_status` |  |
| `voyagier plans goal` | `voyagier get_plan_status` |  |
| `voyagier plans goal-add` | `voyagier add_goal` |  |
| `voyagier plans goal-add-with-selection` | `voyagier add_goal`, `voyagier promote_search` |  |
| `voyagier plans goal-update` | `voyagier update_goal` |  |
| `voyagier plans goal-remove` | `voyagier delete_goal` |  |
| `voyagier plans goal-assign-travellers` | `voyagier move_travellers` | A goal's travellers are set when it is created (add_goal --scope / --include_all_travellers). To change who an existing goal's rows cover, use move_travellers on the goal's selection (row ids from get_plan_choices). |
| `voyagier plans goal-add-item` | `voyagier promote_search` |  |
| `voyagier plans goal-add-item-with-selection` | `voyagier promote_search` |  |
| `voyagier plans goal-reorder` | `voyagier update_goal` |  |
| `voyagier travellers add` | `voyagier add_travellers` | Takes a JSON array of travellers. |
| `voyagier travellers list` | `voyagier list_travellers` |  |
| `voyagier travellers remove` | `voyagier delete_traveller` |  |
| `voyagier travellers update` | `voyagier update_traveller` |  |
| `voyagier search airports` | — | search_flights accepts IATA codes or city names in --from / --to. |
| `voyagier search flights` | `voyagier search_flights`, `voyagier promote_search` | search_flights explores; promote_search puts a result on a plan goal. |
| `voyagier search hotels` | `voyagier search_hotels`, `voyagier promote_search` | As above. |
| `voyagier search activities` | `voyagier search_activities`, `voyagier promote_search` | As above. |
| `voyagier select` | `voyagier select_option` | Row-addressed picks: --participant_choice_id (rows from get_plan_choices). |
| `voyagier selection-options` | `voyagier get_options` |  |
| `voyagier refresh-options` | `voyagier refresh_options` |  |
| `voyagier choices-view` | `voyagier get_plan_choices` |  |
| `voyagier choose-room-slot` | `voyagier set_room_count`, `voyagier select_option` | set_room_count sets how many rooms the hotel goal shops and books, on the goal's RoomArrangement ("Number of Rooms") selection (id from get_plan_choices or get_plan_status); each room slot row is then decided with select_option (row ids from get_plan_choices). set_room_rates only edits the rate list of an imported or hand-added room. |
| `voyagier traveller-choices list` | `voyagier get_plan_choices` |  |
| `voyagier cart` | `voyagier get_plan_quote` |  |
| `voyagier quote` | `voyagier get_plan_quote` |  |
| `voyagier send` | `voyagier share_plan` | share_plan returns the client link; you deliver it. |
| `voyagier book` | `voyagier book_plan` | The price gate is --expect_total_cents (integer cents) plus --item_ids from get_plan_quote. |
| `voyagier bookings list` | `voyagier list_bookings` |  |
| `voyagier bookings get` | `voyagier get_booking` |  |
| `voyagier whoami` | `voyagier whoami` |  |
| `voyagier clients list` | `voyagier list_clients` |  |
| `voyagier clients get` | `voyagier get_client` |  |
| `voyagier clients create` | `voyagier create_client` |  |
| `voyagier clients update` | `voyagier update_client` |  |
| `voyagier clients archive` | `voyagier archive_client` | restore_client brings an archived client back; list_clients --archived lists them. |
| `voyagier clients upsert` | `voyagier list_clients`, `voyagier create_client` | Look up by name first, then create. |
| `voyagier itinerary` | `voyagier get_plan_itinerary` |  |
| `voyagier listings list` | — |  |
| `voyagier listings recent` | — |  |
| `voyagier listings add-to-selection` | `voyagier promote_search` | Pass --listing_ids. |
| `voyagier places search` | — |  |
| `voyagier places get` | `voyagier get_place` |  |
| `voyagier places attach` | — | Places are created by the options that point at them (update_place --option_id creates a hotel's or restaurant's place record on demand); add_place_media and add_plan_media only add photos. |
| `voyagier places list` | `voyagier list_plan_places` |  |
| `voyagier places highlight` | `voyagier update_place` | Edit the place's name, description, address or data blob. |
| `voyagier places unhighlight` | `voyagier update_place` | As above. |
| `voyagier places remove` | — |  |
| `voyagier traveller-groups list` | — |  |
| `voyagier traveller-groups get` | — |  |
| `voyagier traveller-groups create` | — |  |
| `voyagier traveller-groups update` | — |  |
| `voyagier traveller-groups delete` | — |  |
| `voyagier traveller-groups add-members` | — |  |
| `voyagier traveller-groups remove-members` | — |  |
| `voyagier traveller-groups upsert` | — |  |

#### Upgrading
1. `npm install -g @voyagier/cli@4` (or `voyagier@3`, the alias that tracks it). 3.x stays installable: `npm install -g @voyagier/cli@3`.
2. `voyagier doctor --json` — verifies the token, connects to the MCP server and fills the tool cache.
3. Replace each 3.x command with its tool from the table above; `voyagier <tool_name> --help` lists the flags.
4. Stdio MCP hosts and the Claude Desktop extension need no configuration change; they now see the hosted server's tools.

### Merged from the 3.x line before this cut
### Changed
- *(superseded in this release: `plans share` is removed; use `voyagier invite_collaborator`, which has the same API semantics)* **`plans share --email` invites through the API directly.** The address is sent to `inviteTripPlanCollaborator` as `invitedEmail`, and the server resolves it: an existing account gets a pending invite, an address with no account gets an invite that is claimed when they sign up with it. The command no longer lists users to match the address client-side and no longer falls back to a platform invitation, so it works for every account that can invite on a plan. `--json` keeps `{ ok, success, planId, invitedUser, role }` (`invitedUser` is the address when inviting by email) and adds `pending: true` when no account uses the address yet.
- **`plans share --role` sends the role key.** Both `--user` and `--email` pass `viewer`/`editor`/`agent` to the API as `role`, removing the roles lookup round-trip. Requires the matching API release.

### Added
- *(superseded in this release: the stdio server's hand-maintained tool table is replaced by the hosted server's list)* **`invite_collaborator` MCP tool:** wraps `plans share --email` (inputs `plan_id`, `email`, optional `role`, default `viewer`). Records the invite and returns its status; it sends no email.

### Fixed
- **Any configured Voyagier URL now resolves to the GraphQL API base.** The CLI sends every request to `<API URL>/graphql`, so a `VOYAGIER_API_URL` or `auth set-token --url` value of the bare origin, the `/graphql` endpoint itself, or the hosted MCP URL (`.../api/mcp`) made every command fail with `404 Not Found` and a hint about permissions. The URL is now normalized (`https://mcp.voyagier.com/api/mcp` → `https://mcp.voyagier.com/api`, `https://travel.voyagier.com` → `https://travel.voyagier.com/api`) with a one-time stderr warning, `voyagier doctor` adds an `api-url` WARN naming the configured and effective values, and a 404 with no GraphQL error body now points at the URL configuration instead of permissions. (VOY-2181)

## [3.0.0] — 2026-08-27

### Changed
- **Trip shape is now a TEMPLATE chosen at creation, not a prune afterwards.** `plan-trip --template <name>` takes `RoundTripFlightAndHotel` (default), `RoundTripFlight`, `OneWayFlight`, `OneWayFlightAndHotel`, `HotelOnly` or `Blank`, and the server builds exactly that goal graph. Previously the CLI created the full round-trip + hotel graph and then deleted the goals the brief didn't want (`--one-way`/`--flight-only`/`--hotel-only`), which meant a failed delete left a plan holding goals that block booking — an unpruned Return Flights goal stops one-way inventory from ever fetching AND stops the fare from carting. The client-side prune/ensure logic (`selectGoalsToPrune`, `desiredGoalShape`, `validateShapeFlags`, and the `createTripPlanGoal` top-ups) is gone, along with the six conflict rules between the three flags.
  - `--one-way` / `--flight-only` / `--hotel-only` still work as **deprecated aliases** and map onto the equivalent template with a warning. They will be removed in a future release.
  - `plan-trip --json` gains `template` and `goals[]`; it loses `shape[]`, `prunedGoals[]`, `addedGoals[]` and `pruneWarnings[]` (there is nothing to prune, so nothing to warn about).
  - `plan-trip` and `plans create` now issue ONE mutation for the plan, its goal graph and its party, instead of create → list goals → delete/add → add travellers one at a time.
- **`--travellers` is sent with the create.** The party is part of `createTripPlan`, so an INDIVIDUAL client is no longer auto-seeded on top of the names you gave (which used to put the client on the plan twice), and the traveller limit is checked against the whole batch before the plan row exists. Adding to an EXISTING plan (`plan-trip --plan <id> --travellers ...`) uses the new `addTripPlanTravellers` batch mutation, which reuses anyone already on the plan by name rather than duplicating them.

### Fixed
- **Plan item reads use `TripPlanItem.selectionType`.** The item's kind is `selectionType` (enum `SelectionType!`); `GET_TRIP_PLAN` (`plans get`), `GET_TRIP_PLAN_SUMMARY` (`plans summary`) and `GET_PLAN_DEEP` (`plans items`) were selecting a `type` field that the schema does not define, so the request was rejected. `plans summary --json` and `plans items --json` now report the item kind under `selectionType` (`plans get --json` is a raw passthrough and follows the API). `TripPlanSelection.type` is a separate field and is unchanged.
- **Option ids are validated before the request, and an empty pick response is reported as an error.** `select --option-id`, `choose-room-slot --option-id`, and the `select_option` / `choose_room_slot` MCP schemas now require the full 36-character UUID printed by `search` / `selection-options`. A shortened id satisfies the mutation's `String` argument but matches no option, so the pick came back empty with nothing selected; it is now rejected locally with `VALIDATION`. An empty pick or participant-choice payload is reported as `API_ERROR` — with the command to re-fetch the selection's options — instead of a success-shaped result.
- **Traveller age bands are now defined and documented by the server.** Adult 18+, Youth 12–17, Child 2–11, Infant under 2 — previously three places in the platform disagreed (a 15-year-old was a child by date of birth and an adult by declared type). A date of birth now overrides a stale declared type wherever pricing needs an exact age, and activity searches ask for a YOUTH age band where the product sells one.

## [2.11.0] — 2026-07-23

### Added
- **MCP stdio server (#100):** `voyagier mcp` exposes the agent surface — plan, search, selection-options, select, plan-status, quote, book, docs — as Model Context Protocol tools. A thin adapter: each tool call self-spawns the CLI with `--json`, so MCP inherits the same error codes and the same price-gated `book` (still requires `expect_total`). `send` is intentionally not exposed. Stdout in server mode is JSON-RPC only.
- **`--plan <id>` on every plan-taking command (#102):** all 19 commands whose leading positional is a trip plan id (`book`, `cart`, `quote`, `plan-status`, `send`, `itinerary`, and the `plans` subcommands) now also accept the plan id via `--plan`. The two forms are interchangeable; both-with-different-values is an `INVALID_INPUT` error; empty/whitespace `--plan` is rejected locally. The positional form is unchanged. (`select`'s pre-existing `--plan` keeps its distinct cache-assertion semantics; `plans remove-item`'s keeps its bulk-op scoping.)

### Changed
- **MCP results use ONE canonical envelope (#103):** success `{ ok: true, data, planContext? }`, failure `{ ok: false, error: { code, message, details? } }` with `isError`. The CLI's two payload styles are normalised at the MCP layer only — the CLI surface is untouched. `agent_docs` markdown arrives as `data.content`; a failed `doctor` folds into the failure envelope (report lossless under `error.details`); a top-level `planContext` from flat payloads is hoisted to the envelope top level.
- **All MCP tool inputs take `plan_id` (#101):** tool schemas standardised before first publish (mapped internally to the CLI).

## [2.10.0] — 2026-07-22

### Changed
- **SKILL.md (#99):** generalised the processing-fee note, clearer description, lifestyle category, version sync.

## [2.9.0] — 2026-07-22

### Added
- **TTY-aware loading spinner (#98)** for long operations (searches, `--wait` polls). Interactive terminals only — stderr, and only when it's a TTY: `--json` output, piped stdout, and non-TTY stderr remain byte-identical to before.

### Fixed
- **`plans delete --force` error text (#97)** now gives the full command path.

## [2.8.2] — 2026-07-22

### Fixed
- **UX findings from the pre-publish end-to-end test (#95):** clearer auth/status guidance, safer defaults, and small output corrections across the compose loop.
- **Type resolution under TypeScript 6 (#94):** explicit `types` field restored.

## [2.8.1] — 2026-07-22

### Security
- **Security-audit hardening (#93):** telemetry privacy, HTTPS enforcement, stdin token entry (`voyagier auth set-token -` reads the PAT from stdin), tightened file permissions, URL/argument safety.

### Changed
- **Dependency refresh (#91, #92):** commander 15, graphql 17, dev-group updates; `engines` now `^22.12 || >=24`.
- **Public-repo kit (#87):** LICENSE, CONTRIBUTING, SECURITY policy, issue templates, CI badges — groundwork for the public repository.

## [2.8.0] — 2026-07-22

### Added
- **Trip-shape flags on `plan-trip` (VOY-1727):** `--one-way` prunes the scaffold's default Return Flights goal, `--flight-only` prunes the hotel goal, `--hotel-only` prunes all flight goals (Flight + FlightJourney). The default goal graph is a round-trip + hotel template; un-pruned goals the brief doesn't need are not inert — an un-pruned Return Flights goal blocks one-way inventory fetch AND fare carting, and un-pruned hotel/flight goals pin `plan-status` readiness at `BLOCKED` forever. Shape flags prune client-side via the existing `deleteTripPlanGoal` mutation (scaffold-then-prune; no server change). JSON output additively gains `shape[]`, `prunedGoals[]`, and `pruneWarnings[]` (only when shape flags are used); delete failures degrade to warnings with a manual `plans goal-remove` fallback command. Conflicting combos (`--one-way` + `--return`, `--hotel-only` + flight flags, `--flight-only` + hotel flags, shape flags + `--plan`) fail fast with `VALIDATION`.

### Changed
- **AGENT.md: goal pruning is now a first-class documented step.** Cold-agent run 3 showed agents conclude goal deletion is impossible (it never appears in AGENT.md) and that partial-scope briefs (one-way / flight-only / hotel-only) are therefore uncompletable. New template note documents the default goal graph, why un-pruned goals break partial-scope plans, and both pruning paths (`plan-trip` shape flags; `plans goals` → `plans goal-remove --force`). Also corrected from run-3 evidence: the documented `cart --json` shape is now the real one (`data.cart.{total,currency,itemCount,byGoal}` — there is no top-level `data.items`), and the "flight fare auto-defaults to Economy" claim is softened to "often, but verify via the cart and pick explicitly when `PICK_PENDING`" (a round-trip run observed it as a hard blocker). `plan-trip --help`'s one-way example no longer implies omitting `--return` alone makes a plan one-way.

## [2.7.0] — 2026-07-21

### Fixed
- **`plan-status` maps room chains to the chosen hotel by supplier `hotelCode` (VOY-1724):** hotel options AND room options both carry the supplier hotel code, so after a hotel pick `plan-status` now marks every room/rate chain under a *different* hotel `branch: "deadBranch"` immediately — even before any room is picked — and keeps only the chosen hotel's chain `active`. The aggregated `PICK_PENDING` collapses to that one chain ("room pick pending in your chosen hotel — N candidate selection(s)") instead of "11 candidates across 6 branches", and a 1-candidate collapse routes straight to the real `select` command. The VOY-1718 completion-evidence rule stays as fallback when a code is missing on either side; a `REQUIREMENT_UNMET` pointing at a code-mismatched chain downgrades to `unverified`.
- **Hotel search prices are shown as STAY TOTALS, not per-night (VOY-1724):** the supplier's `minRate` is a whole-stay "from" price, but summaries rendered it as `$X/night` — wildly wrong on multi-night stays. `search hotels` (human / `--agent` / `--json` summaries) now renders `from $X total · N nights (~$Y/nt)` using the option's check-in/out dates.
- **Flight fares no longer imply a per-person price (VOY-1724):** the `--agent` flight list dropped the misleading `/pp` suffix, and the docs' "flight prices are per-person — multiply by traveller count" quirk was removed — it was wrong: the shown price is what checkout charges for the party as searched. The docs now advise sanity-checking multi-traveller math against `book --dry-run` / `quote`.

### Added
- **`plan-status --verify` (VOY-1724):** runs the same `book --dry-run` checkout truth (shared helper — no logic duplication) and appends `verify: { bookable, blockers, chargeableSubtotal }` to the JSON payload plus a human/agent section. On dry-run error it degrades to `verify: { error: <code> }` and never fails the command.
- **`plan-status` additive `summary.bookableNow` (VOY-1724):** `true` when the cart holds ≥1 bookable item AND every remaining blocker is `unverified`. When readiness is `BLOCKED` but `bookableNow`, the headline says all remaining blockers are unverified and names the bookable count — trust `book --dry-run`. The readiness enum is unchanged.
- **Room nights × rate breakdown (VOY-1724):** `selection-options` on a room/rate selection now derives `N nights · $total (~$/nt incl. tax)` from the option's nightly rate breakdown (human line + additive `stay` object in `--json`), via a targeted secondary read that never dumps raw `optionData`.
- **Post-hotel-pick guidance names the room chain (VOY-1724):** after a hotel pick, `select` resolves the chosen hotel's actual room chain by `hotelCode` and points next-steps at its real selection id (additive `roomSelectionId` in `--json`), falling back to the generic text when unresolvable.
- **`quote` header shows the full date range (VOY-1724):** departure AND return/end date (inclusive of the end since VOY-1723). `search hotels --json` gains additive per-result `stayTotal` / `nights` / `perNight` / `checkIn` / `checkOut` fields.

## [2.6.2] — 2026-07-21

### Fixed
- **Round-trip and hotel date ranges no longer land one day early (VOY-1723):** the Date selection's `duration` input is an INCLUSIVE day count on the server (endDate = startDate + duration − 1), but the CLI sent the exclusive difference between the two dates — so a `--return 2026-09-15` search produced return flights on 09-14 and a `--checkout` hotel stay lost its last night. The CLI now sends `daysBetween + 1`.

## [2.6.1] — 2026-07-21
### Fixed
- **`plan-status` suppresses alternate-branch picks (VOY-1718):** the goal graph pre-creates a decision chain for every candidate parent option, so after a hotel/flight pick the sibling chains (rooms/rates under hotels you didn't choose, extra mirrors of the one you did) were each emitting a phantom `PICK_PENDING`. `plan-status` now groups Single-mode selections by type within a goal; once one is complete (or a bookable cart item joins to it), the incomplete siblings are classified `branch: "alternate" | "deadBranch"` and their picks are suppressed. A group with no settled member and ≥2 pending siblings collapses into ONE aggregated `PICK_PENDING` carrying `candidateSelectionIds[]` (pick the parent first). A `REQUIREMENT_UNMET` pointing at a suppressed branch is kept but downgraded to `unverified`. On a real fully-composed plan this cut blockers from 17 to a handful of genuine ones.

### Added
- **`plan-status` additive contract fields (VOY-1718):** selection rows gain `branch` (`"active" | "alternate" | "deadBranch"`); each goal and `summary` gain `alternateBranchCount`; aggregated `PICK_PENDING` blockers gain `candidateSelectionIds[]`. `GET_PLAN_STATUS` now selects `mirrorListSelectionId` per selection (used to tell a same-list alternate from a dead branch).

### Changed
- **Decision-chain docs (VOY-1718):** AGENT.md adds a "Decision chains" section (decision → list → decision → bookable leaf; alternates are suppressed; baselines auto-fill; pick the parent first) and documents the new plan-status fields; README's "What's Bookable" table now shows hotels as bookable via the auto-carted room-rate. Both note that live-rate cart items may report `source: "OTHER"` (normal, not an error).
- **Post-pick chain guidance (VOY-1718):** `select`'s flight/hotel hints and `--agent`/`--json` output now point at the next link in the chain — after a hotel pick the room decision (baseline rate auto-carts); after the flight leg(s) the Fare & Cabin (FlightClass) pick, chosen in the CLI (defaults to Economy) — seat selection and cabin upgrades remain with the airline after booking. `--json` gains an additive `chainNote`.

## [2.6.0] — 2026-07-21

### Changed
- **Cart-item `source` values are now supplier-agnostic (breaking):** `cart` / `book` / `plans bookable` JSON emit `AIR_SUPPLIER` / `ACCOMMODATION_SUPPLIER` / `ACTIVITY_SUPPLIER` (previously vendor-branded values). `OTHER` / `UNKNOWN` unchanged. Update any switches on `source`.
- **Stale flight guidance purged from runtime output:** the air-supplier bookability reason and blocker fix string claimed flights were "itinerary display only; book directly with the airline" — wrong since flights became bookable via the fare-level (Fare & Cabin) item. Both now explain the fare-level pick, and the reason is emitted only when the line is actually not bookable.
- **"Travel fee" → "Processing fee"** across cart/book output and hints, matching the docs — it covers processing costs (credit card, booking, servicing).
- **Published docs no longer name internal suppliers or processes:** AGENT.md / README / skill docs refer to air, accommodation, and activity suppliers generically; compiled `dist/` output no longer ships source comments (`removeComments`), and `.d.ts` emission is off (the package is a CLI binary, not a library). The checkout fee line now explains what the ~6% processing fee covers (credit card, booking, servicing).
- **`skills/SKILL.md` rewritten for the v2.5 surface (was v1-era):** price-gated `book` flow, compact search envelope, `plan-status` / `quote` / `send`, uniform error envelope, and a pointer to `voyagier agent-docs` as the canonical reference. The old copy taught a gate-less `book` that now fails by design.

## [2.5.0] — 2026-07-21

### Added
- **`voyagier quote <planId>` (VOY-1212):** read-only offer snapshot — itemized cart with per-item bookability, client + trip dates, and a `chargeableTotal` computed through the same cents-rounding the `book` gate compares (quoted ≡ gated by construction). `--json` includes a machine-readable `acceptance` block (`{ command, itemIds, expectedTotal }`) — the exact gated booking that accepts the offer — or `acceptance: null` with a reason when nothing is bookable. Deliberately does NOT render client-facing documents (the webapp is the offer surface) or embed payment links (sessions expire; links are minted fresh at acceptance by `book`).
- **`voyagier send <planId> [--note <text>]` (VOY-1212):** email the client their invite link to the live trip plan in the webapp (exposes `sendTripPlanToClient`), where they can view and pay self-serve. Emails a real client and is not idempotent, so it confirms interactively and hard-requires `--yes` in non-interactive runs (`CONFIRMATION_REQUIRED`); the recipient is pre-checked before the mutation so a plan without a client email fails fast with a fix hint.
- New error code `CONFIRMATION_REQUIRED` for externally-visible actions run non-interactively without `--yes`.
- **`search --full` flag (VOY-1714):** restores the complete option dump (raw provider `bookingData` included) now that the default `--json` output is a compact envelope.
- **`plan-status` blockers gain `unverified: true` (VOY-1714/VOY-1715):** set on `REQUIREMENT_UNMET` blockers whose server requirement references no selection — these may be stale phantoms (e.g. "Cabin class" never flips fulfilled even after the fare is picked). Their `nextSteps` route to `book --dry-run` (the checkout truth) instead of a `plans goal` dead-loop, and AGENT.md documents the tie-breaker rule.

### Changed
- **`book --status --json` and `bookings list/get --json` rename `amount` → `amountCents` (VOY-1713, breaking):** the API stores integer cents but exposes them as an undocumented `Float` named `amount` — the dollar-looking name caused the v2.3.0 100× display bug and `ALREADY_BOOKED.details` already says `amountCents`. One name per unit across every CLI machine surface.
- **`book --dry-run` reports a gate verdict (VOY-1713):** when `--expect-total`/`--max-total` accompany `--dry-run`, output includes `data.gate.{wouldPass,failReason}` (and a ✓/✗ line in human/agent modes) so agents can pre-verify a gate without risking `PRICE_CHANGED`. Dry-run still requires no gate.
- **`book --dry-run` distinguishes "no paid checkouts" from "could not verify" (VOY-1713):** human/agent output now warns when the existing-checkout query fails instead of silently looking like zero.
- **`search --json` emits a compact envelope (VOY-1714, breaking):** `{selectionId, optionCount, topOptions[≤10]}` (+ `returnSelectionId`/`isRoundTrip` for round-trip flights) instead of the full option dump — a single real flight search measured 2.7 MB of raw provider JSON, scrolling the selection ids out of terminal/agent buffers. Summaries carry `{index, optionId, summary}` (+ `flightToken` for flights); pass `--full` for the old shape. Agent-mode listings cap at 10 with an "…and N more" tail. First finding of the cold-agent UX test.
- **`select --json` payloads now carry `ok: true` (VOY-1714):** success is checkable on the same key as every enveloped command instead of being inferred from the absence of an error envelope. Additive — existing keys unchanged.
- **`doctor` classifies schema drift core vs peripheral (VOY-1714):** drift confined to places/comments/booking-record reads (the known VOY-1417/1418/1419 cluster) now reports `WARN` with an explicit "core compose/close loop is unaffected; safe to proceed" instead of a blanket `FAIL` that strands a cold agent; core-surface drift still fails and names the ops in `details.coreDrifted`.

### Docs
- **AGENT.md corrections from the cold-agent UX test (VOY-1714):** search section rewritten for the compact envelope + inline-options reality (the stale "often no options yet" narrative predated VOY-1692's selection reuse); fare/cabin third pick added to Quick Start as step 4b (defaults to Economy); leg-mirrored option ids documented as intended; `plans goals`/`plans goal` corrected to Style A with a payload map for where selection ids live; `plan-trip` scaffold shortcuts (`--from/--to/--depart/--return/--hotel/…`) shown; unverified-blocker semantics + the `plan-status` vs `book --dry-run` tie-breaker rule; doctor drift-class guidance; "settled ≠ requirement flags caught up" note on `select --wait`.

### Fixed
- **`nextStep` recipe is now self-consistent (VOY-1713):** the amount is derived from the same rounded-cents value the gate compares, so the emitted command can never fail its own gate on a half-cent subtotal.

## [2.4.0] — 2026-07-20

### Added
- **`book` price hard-gate (VOY-1706):** a real checkout now REQUIRES `--expect-total <amt>` (exact, cents-compared) or `--max-total <amt>` (cap; both flags → both enforced), checked against the **chargeable subtotal** (bookable items only) at cart-read time. Mismatch aborts with `PRICE_CHANGED` (+ `details.{expectedTotal,maxTotal,actualTotal,items}`) before any mutation. `book --dry-run` now reports `chargeableSubtotal`, existing paid checkouts, and a ready-to-run `nextStep` (carrying any active filters).
- **`book` paid-checkout pre-flight (VOY-1706):** before minting a Stripe session, `book` checks existing checkouts — `Paid` → `ALREADY_BOOKED` with booking-record summary (`amountCents`); override `--rebook`. Fails closed (preserving the underlying error code) if the check itself errors. Note: unpaid `Pending` sessions are excluded by the server on this query and are therefore invisible to the CLI — pending-session idempotency needs a backend change (tracked separately).
- **`book` checkouts are now item-pinned:** every checkout sends `CreateTripPlanCheckoutInput.itemIds` (`selectionId:optionId`) for the exact bookable set the gate priced, so the charged set always equals the gated set; `--types` / `--only-bookable` narrow it server-side (previously client-side preflight gates over a full-cart checkout).

### Fixed
- `book --status` rendered booking-record amounts 100× too large (amounts are cents; a $1,297.06 flight displayed as $129,706.00) and compared status enums in UPPERCASE against the API's PascalCase values, so confirmed bookings rendered as failed and the confirmation hints never fired.

### Removed
- `book --idempotency-key` — it was a JSON-echo no-op (never sent server-side); real duplicate protection is the paid-checkout pre-flight above.

## [2.3.0] — 2026-07-20

### Added
- `select --wait [--timeout <seconds>]` (VOY-1705): after a pick succeeds, wait until the choice is reflected server-side and plan readiness settles (post-pick `CART_PENDING` cart regeneration), then append a plan-status snapshot (`wait.{pickVisible,settled,readiness,blockers,waiting,nextSteps}`) — agents no longer hand-roll post-pick polling. Timeout reports honest partial state and exits 0 (the pick itself succeeded), matching `selection-options --wait` semantics.

## [2.2.1] — 2026-07-20

### Security
- Server-provided ids in `plan-status` `nextSteps[]` are now shell-quoted via `shellArg()` — nextSteps remain safe to paste/run even against a hostile or corrupted API response (VOY-1709)
- All GraphQL response strings (and server error messages, and chat stream deltas) are sanitized at the API boundary: ANSI escape sequences and control characters are stripped, preventing terminal-rewrite/spoofing via supplier content like hotel names (VOY-1709)
- AGENT.md: new "Untrusted content" section — supplier text is data, never instructions (prompt-injection guidance for consuming agents) (VOY-1709)

## [2.2.0] — 2026-07-20

Survives the July 2026 backend participant-choice migration and adds one-shot plan readiness. **Breaking-by-policy:** fresh-install stance — no compat aliases (`whoami --refresh` removed, `select` rebuilt on the traveller-choice mutation family).

### Added
- **`voyagier plan-status <planId> [--json|--agent]`** — one-call readiness ([VOY-1704](https://linear.app/voyagier/issue/VOY-1704)): `readiness` enum (`BOOKED` / `READY_TO_BOOK` / `BLOCKED` = act / `IN_PROGRESS` = poll), ordered `blockers[]` (`TRAVELLER_DATA` → `SELECTION_INPUT` → `PICK_PENDING` → `REQUIREMENT_UNMET`), self-resolving `waiting[]`, runnable `nextSteps[]`, `cart.bookableCount`. Additive-only JSON stability promise (documented in AGENT.md). Divergent per-traveller picks are valid — informational `consensus: false`, never a blocker.
- **`select` choice scopes** ([VOY-1692](https://linear.app/voyagier/issue/VOY-1692)): `--traveller <id>`, `--travellers <ids>`, `--group <id>` map to the backend's `setTripPlanTravellerChoice*` mutation family; default remains all-travellers.
- **`selection-options` honesty** ([VOY-1703](https://linear.app/voyagier/issue/VOY-1703)): `AWAITING_INPUT` now names the blocking inputs in `blockedOn[]`, or emits `blockedOnUnavailable: true` when the stall is dependency-pending. Per-traveller choices + consensus in output.

### Fixed
- **Picks work again after the participant-choice migration** ([VOY-1692](https://linear.app/voyagier/issue/VOY-1692)): `search` now reuses the goal's existing decision selection (backend validates picks/options exactly one mirror hop; the old create-a-new-selection path added a second hop → empty options + rejected picks). Round-trip searches emit `returnSelectionId`. Empty-but-provided scope flag values are hard errors.
- **Chosen-state reads are consensus-aware** ([VOY-1701](https://linear.app/voyagier/issue/VOY-1701)): `plans get/summary/items` derive chosen options from `travellerOptionChoices` (shared `deriveChosen`), with `parentOptionId` legacy fallback — picks made under the new model no longer render as ⏳ pending.
- **`whoami` live-verifies the token by default** ([VOY-1703](https://linear.app/voyagier/issue/VOY-1703)): a dead PAT fails loudly with `AUTH_FAILED` + the fix command instead of serving cached identity. `--cached` is the explicit offline escape hatch; `--refresh` removed.
- `travellers update` works again (`UpdateTravellerInput` → `UpdateTripPlanTravellerInput` backend rename).

### Removed
- Dead pre-#386 sub-selection code paths (`findPendingSubSelections`); stale repo-root audit artifacts (`CLI-AUDIT-2026-03-16.md`, `SECTION6-DISCOVERIES.md` — both described the pre-participant-choice model).

---

## [2.1.2] — 2026-06-03

Composable goal-graph write path. A trip plan is a goal graph; you compose a trip by searching against the plan's goals and selecting options on the resulting selections.

### Fixed
- **`search` now fully resolves query inputs so the backend monitor can fetch inventory** ([VOY-1421](https://linear.app/voyagier/issue/VOY-1421)). Previously a CLI-built search added a start-date *option* but never populated the Date selection's `endDate` output, and never set the **return leg's** airports — so the monitor query stayed "insufficient" and sat in `AWAITING_INPUT` forever.
  - `search flights | hotels` now resolve a full date *range* (start + end via the Date selection's `duration` input), and `search flights` now wires the **return-leg airports** (reversed) for round-trips.
  - Empty-immediately-after-search now points at `voyagier selection-options <id> --wait` (“still fetching”) instead of a misleading “no results.”
  - **Known limitation:** round-trip flight searches may still stay empty pending a backend fix ([VOY-1422](https://linear.app/voyagier/issue/VOY-1422)) — the return leg does not yet trigger the combined `FlightJourney` search on the first save. The CLI sets all inputs correctly; the CLI surfaces this note when a round-trip search returns no options.
  - Hardening: reject impossible calendar dates (e.g. `2026-02-30`) in date-range parsing, and validate the full range before any backend mutation so an invalid range leaves no partial state.

- **`search` is asynchronous and goal-based.** `search flights | hotels | activities` resolves the target goal (`--goal <id>`, or the first matching goal) and its mirror list, sets the provided inputs, and creates a mirroring selection. The response returns a `selectionId`; options are fetched in the background. Flags: `--goal` (all), `--max-stops` (flights), `--replace` (hotels, activities).
- **`voyagier selection-options <selectionId>`** reads or polls a selection's options. `--wait` polls with backoff until options are ready or a terminal status (`READY` / `NO_RESULTS` / `AWAITING_INPUT` / `FETCH_ERROR`) is reached; `--timeout <seconds>` bounds the wait; `--human` forces readable output.
- **`select` chooses by IDs.** `voyagier select --selection-id <id> --option-id <id>` is the primary path. Index-based `select <n>` works against the last cached search; `--plan <id>` asserts plan ownership of the cache.
- **`plan-trip` is a scaffold.** It creates the plan + default goal graph (and adds travellers when `--travellers` is provided), then prints the exact compose next-steps for that plan.
- **`options` and `pick` are removed.** The sub-selection model they were built on no longer exists. Read options with `voyagier selection-options <selectionId>` and choose with `voyagier select --selection-id <id> --option-id <id>`.

---

## [2.1.0] — 2026-05-04

Minor release: ships **Sections 4 (Goals) + 6 (Traveller Groups + Choices)**, agent-surface cleanup, and AGENT.md error-code documentation. Mark unblocked these surfaces in his 2026-05-04 Slack DM: *"TripPlanGoal mutations are frozen along with ParticipantChoice and BlueprintSync."*

### Added

#### New command groups
- `voyagier plans goals | goal | goal-add | goal-add-with-selection | goal-update | goal-remove | goal-assign-travellers | goal-add-item | goal-add-item-with-selection | goal-reorder` — TripPlanGoal surface ([VOY-1202](https://linear.app/voyagier/issue/VOY-1202) / [PR #49](https://github.com/Voyagier-Travel/voyagier-cli/pull/49)).
- `voyagier traveller-groups list | get | create | update | delete | add-members | remove-members | upsert` — TripPlanTravellerGroup surface ([VOY-1204](https://linear.app/voyagier/issue/VOY-1204) / [PR #50](https://github.com/Voyagier-Travel/voyagier-cli/pull/50)).
- `voyagier traveller-choices list` — read-only inspection of per-traveller selection choices with `--pending`, `--traveller`, `--goal`, `--type` filters ([VOY-1204](https://linear.app/voyagier/issue/VOY-1204)).

#### New error codes
- `GOAL_NOT_FOUND` — goals surface.
- `GROUP_NAME_REQUIRED`, `MEMBERS_REQUIRED`, `TRAVELLER_NOT_IN_PLAN`, `PLAN_NOT_FOUND` — traveller-groups surface.

### Changed

#### Help text reframing (agent leverage points)

The help text for three flags was rewritten to read as **agent leverage points** rather than fillable form fields. The framing is meant to nudge agents toward passing distilled upstream context (when they have it) and omitting (when they don't) instead of generating boilerplate to fill the field.

- `voyagier clients create --description` / `clients update --description` — framed as "distilled client brief from the agent's upstream context."
- `voyagier plans goal-add-with-selection --question-template` — framed as "prompt template the traveller will see in the web UI; pass when the agent has distilled meaningful intent."
- `voyagier plans goal-add-with-selection --initial-search` (renamed from `--initial-query`, see below) — framed as "initial search query that seeds this selection."

#### Renamed

- `voyagier plans goal-add-with-selection --initial-query` is now `--initial-search` for clarity (reads like user intent, not GraphQL plumbing). Old flag name accepted as a deprecated alias — emits a one-line stderr warning and routes to the new flag. Removed in v2.2.0.

### Deprecated

All deprecated flags continue to work in v2.1.0 with a stderr warning. Removal target: **v2.2.0**.

- `voyagier clients create --avatar` / `clients update --avatar` / `clients upsert --avatar` — an agent has no upstream context to anchor a valid avatar URL. Set avatars in the web UI.
- `voyagier clients upsert --description` — free-text on an idempotent operation breaks the idempotency contract (re-running the same upsert with a slightly different description string is non-idempotent). Use `voyagier clients update --description` after upsert resolves.
- `voyagier places attach --country-name` — resolved server-side from `--country-id`.
- `voyagier places attach --description` / `--image` / `--url` — resolved server-side from the upstream Place entity (Google Places / Foursquare cache). Agent-supplied overrides cause drift between the place record and downstream UI surfaces.
- `voyagier plans goal-add-with-selection --initial-query` — use `--initial-search` instead.

### Documented

- AGENT.md error-code table now covers all v2.x codes including the 5 added in this release.
- Help text on agent-leverage flags includes concrete "pass when / omit when / never with" guidance — see [./AGENT.md](./AGENT.md).

### Tests

- 720 → 746 (+26 from cleanup PR; main was at 741 after VOY-1204 merged plus 5 from this cleanup work).
- All 25 suites passing.

---

## [2.0.0] — 2026-05-03

> ⚠️ **Breaking release.** v1.x is broken against the current Voyagier backend schema (37% of GraphQL operations fail on `dev.voyagier.com`). v2.0.0 is a clean rebuild against the new advisor-first / Blueprint trip-plan model.
>
> Migration is one-way: there is no compat shim. v1.x is deprecated.

### Highlights

- **Computed itinerary** replaces hand-crafted item metadata. New `voyagier itinerary <planId>` reads the platform's `tripPlanEvents` resolver.
- **Advisor CRM** is now a first-class concept. New `voyagier clients` command group manages the CRM layer.
- **Multi-source bookability.** Flights are display-only (`isBookable = false`); activities (Viator) are the primary bookable inventory; hotels (Blueprint Listings) are search-and-watch with checkout pending.
- **Inventory escape hatch.** New `voyagier listings` command group surfaces Blueprint Listing change events and adds listings to selections.
- **Place / geo layer.** New `voyagier places` command group wraps Google Places + the internal place catalog + TripPlanPlace management.
- **Self-check.** New `voyagier doctor` command verifies auth, schema reachability, state-file health, and version.

### Added

#### New command groups
- `voyagier clients list | get | create | update | archive | upsert` — advisor CRM (TripPlanClient).
- `voyagier itinerary <planId>` — computed itinerary from `tripPlanEvents`. Supports `--day`, `--from`, `--to`, `--type` filters.
- `voyagier listings recent | add-to-selection` — Blueprint Listings inventory ([VOY-1190](https://linear.app/voyagier/issue/VOY-1190)).
- `voyagier places search | get | attach | list | highlight | unhighlight | remove` — geo / place layer ([VOY-1190](https://linear.app/voyagier/issue/VOY-1190)).
- `voyagier doctor` — diagnostic self-check with PASS / WARN / FAIL rollup ([VOY-1186](https://linear.app/voyagier/issue/VOY-1186)).
- `voyagier plans bookable <planId>` — pre-flight bookability summary with per-item blockers ([VOY-1188](https://linear.app/voyagier/issue/VOY-1188)).

#### New flags on existing commands
- `voyagier book` gained `--validate`, `--only-bookable`, `--types`, `--idempotency-key` ([VOY-1188](https://linear.app/voyagier/issue/VOY-1188)). See **Known Issues** for current scope of these flags.

#### New error codes
- `LISTING_NOT_FOUND`, `PLACE_NOT_FOUND`, `NO_MONITOR` — listings + places surfaces.
- `NOT_BOOKABLE`, `BOOKING_BLOCKED`, `EXPIRED_OFFER`, `STALE_PLAN_STATE` — booking pre-flight ([VOY-1188](https://linear.app/voyagier/issue/VOY-1188)).
- `SCHEMA_DRIFT` — when CLI is built against an older schema than the backend.
- `PERMISSION_DENIED` — RBAC failures (e.g., non-advisors attempting plan creation).
- `NO_CLIENTS`, `MULTIPLE_CLIENTS`, `CLIENT_REQUIRED` — client-resolution surfaces. `CLIENT_REQUIRED` is emitted by `plan-trip --client ""` or `plans create --client ""` (explicit-but-empty); `NO_CLIENTS` and `MULTIPLE_CLIENTS` are emitted by both the `plan-trip` and `plans create` auto-resolve paths.

#### Helpers (exported for downstream tooling)
- Numeric validators: `parsePositiveInt`, `parseNonNegativeInt`, `parseFloatStrict({min, max, nonNegative})`.
- Output safety: `formatNullableBool` (tri-state Yes / No / Unknown), `escapeMdTableCell` (markdown table cell escaping for `--agent` output).
- Place / client / monitor enum normalizers: `normalizeListingChangeType`, `normalizeHighlightCategory`, `normalizePlaceType`, `parseSearchLocation`.

### Changed

- **`voyagier cart`** rewritten against the v2 schema. No more `subSelectionOptionId`. `CartItemType` is PascalCase. Cart items grouped by goal in `--json` output. Single round-trip bookability fetch ([VOY-1188](https://linear.app/voyagier/issue/VOY-1188)).
- **`voyagier book`** preflight gates introduced (`--validate`, `--only-bookable`, `--types`). PNR reservation happens at checkout time; `--dry-run` previews without reserving. (See **Known Issues** for the current scope of `--types` / `--only-bookable`.)
- **`voyagier plans create`** error semantics changed. Server-side now requires `clientId` per the new `TripPlanCreatorGuard`; the CLI does not yet pass it ([VOY-1193](https://linear.app/voyagier/issue/VOY-1193)). The CLI flag surface is unchanged from v1 (`--title`, `--start`, `--end`, `--description`).
- **`--idempotency-key`** is echoed in `--json` output for the commands that accept it (`book`, `listings add-to-selection`, four `places` mutations). Server-side de-duplication is forward-compatible.
- **`--agent` help text** standardized to `"Output plain markdown for AI agents"` across listings + places commands for `--help` consistency.
- **`--type` casing** in `places search` and `places attach` normalized through `normalizePlaceType` so `--type hotel` and `--type Hotel` behave identically. Already-PascalCase multi-word inputs (e.g. `TouristAttraction`) preserved verbatim.
- **IATA validation** on `places attach --iata-code` now boundary-validates through the existing `validateIata` helper and uppercases lowercase input.

### Deprecated

- **`@voyagier/cli@1.x`** is deprecated. v1.x cannot drive workflows against the current backend schema.

### Removed

- **GraphQL fields no longer requested** by the CLI:
  - `bookingData` on `TripPlanSelectOption` → renamed to `optionData` upstream.
  - `selection` (singular) on `TripPlanItem` → use `selections` (plural).
  - `selectedOption` on `TripPlanSelection` → use `parentOption`.
  - `subtitle`, `start_time`, `end_time`, `details`, `day`, `date` on `TripPlanItem` → all deleted; the canonical itinerary is now computed via `tripPlanEvents`.
  - `subSelectionOptionId` on cart items → no longer exists; reference `selectionId + optionId`.
  - `createdAt` on `TripPlanPaymentCheckout` → no longer exists.
- **Subselection mutations no longer called:** `setTripPlanSubSelectionOption`, `selectDepartureFlight`, `selectReturnFlight`, `setTripPlanSelectedOption`. Replaced by the v2 selection + fork model.
- **Type renames absorbed:** `Traveller` → `TripPlanTraveller`; `OfferTracker` → `BlueprintMonitor`; `CreateTravellerInput` → unified shape under `TripPlanTraveller` mutations.
- **`PLAN_REQUIRED` and `PLACE_ID_REQUIRED` error codes** dropped before publish — Commander's required-flag validation already covers those cases.

### Fixed

- N/A (v2.0.0 is a clean rebuild rather than a fix release).

### Known Issues

- **`voyagier plan-trip --auto-select navigator` is broken** on the v2 schema. The composite path uses removed `TripPlanItem.selection` (singular). Tracked as [VOY-1189](https://linear.app/voyagier/issue/VOY-1189). Use the manual flow described in [`AGENT.md`](./AGENT.md) until VOY-1189 lands.
- **`voyagier plans create --start/--end/--description` are no-ops on the current schema.** `CreateTripPlanInput` accepts only `{ clientId, title }` on the current dev backend; the extra flags warn on stderr but are not sent. A follow-on `setTripPlan` / itinerary-side mutation will rewire these.
- **`voyagier book --types` and `--only-bookable` are client-side preflight gates only.** They affect what `--validate` reports, but the actual `createTripPlanCheckout` mutation still targets the full cart. Build a clean cart (don't add display-only items) before calling `book` to control what's charged. Server-side filtering is a future enhancement.
- **The `--json` envelope is not yet uniform across commands.** Cart, book, bookable, itinerary, listings, and places emit `{ ok: true, data, planContext? }`. Clients, plans, travellers, search, select, pick, doctor, and whoami emit ad-hoc per-command shapes. Unification tracked as [VOY-1192](https://linear.app/voyagier/issue/VOY-1192). Per-command shapes are documented in `AGENT.md`.
- **Error envelope is `{ error, code, message, details? }`** today (no top-level `ok: false`, no `fix` field). Branch on `code`.
- **`voyagier plans summary` still iterates `plan.items`** rather than `tripPlanEvents`. Tracked as [VOY-1194](https://linear.app/voyagier/issue/VOY-1194). Use `voyagier itinerary <planId>` for the canonical time-sorted view.
- **State files are global, not per-plan.** `~/.voyagier/last-search.json` and `last-options.json` are single global files; cross-plan corruption is prevented by `--plan <id>` mismatch checks on `select` and `pick`, not by file partitioning. There is no `last-clients.json` cache.
- **Hotel checkout path is not fully verified** end-to-end on the new Blueprint Listings model. Default `voyagier book` will skip hotel items when present alongside non-bookable items unless the cart is curated explicitly.
- **The v2 surface assumes the live backend matches the schema introspected on 2026-05-03.** Running `voyagier doctor` after upgrade will surface drift.

### Migration Notes

If you were on `@voyagier/cli@1.8.1`:

1. Run `voyagier doctor --json` to confirm auth and schema reachability.
2. Replace any code that read `bookingData` from CLI JSON output with `optionData`.
3. Replace flat-item iteration (`tripPlan.items[].startTime` / `endTime` / `day` / `date`) with `voyagier itinerary <planId> --json`.
4. Stop relying on `voyagier book` to checkout flights. Use `voyagier book --validate` to see which selections are bookable; build the cart accordingly before calling `book` without `--validate`.
5. Hold any `plan-trip --auto-select` automation pending VOY-1189.
6. The `--client` flag does not yet exist on `plans create` / `plan-trip`. If your scripts assume it (because of pre-release docs that previewed it), the wiring is tracked as VOY-1193.

For the full per-operation breaking-changes table, see `projects/api-strategy/BREAKING-CHANGES.md` in the workspace docs (49 operations classified, 18 broken on v1.x).

### Internal

- **Test suite:** 307 → 559 (+82% growth) across 22 suites.
- **Build:** TypeScript `tsc` clean; no warnings.
- **Reproducible schema audit:** `schema/audit-cli.mjs` runs introspection + `graphql.validate()` against every operation in `src/queries.ts`. Suitable for CI integration.

---

## [1.8.1] — 2026-03-18

> ⚠️ **Deprecated.** This version is broken against the current `dev.voyagier.com` schema. Upgrade to `2.0.0` or higher.

- Last release of the v1.x line.
- Detailed v1 history is preserved in git tags (`v1.0.0` … `v1.8.1`).

---

[2.1.2]: https://github.com/Voyagier-Travel/voyagier-cli/releases/tag/v2.1.2
[2.0.0]: https://github.com/Voyagier-Travel/voyagier-cli/releases/tag/v2.0.0
[1.8.1]: https://github.com/Voyagier-Travel/voyagier-cli/releases/tag/v1.8.1
