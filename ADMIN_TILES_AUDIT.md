# Masters tiles — React vs web, tile by tile audit

Scope: the "Masters / Admin" tile grid only.

- React source: `REACT/screens/AdminScreen.js` — `TILES` (13 entries), `TILE_MIN_ROLE`, `countFor()`, `renderTile()`.
- Web source (spec): `WEBAPP/admin.html` — `#tilesView` grid (13 tiles, `data-tile`), early role guard (lines 55–90).
- Web runtime: `WEBAPP/jawaS/admin.js` — `TILE_MIN_ROLE`, `_hideTilesByRole()`, `_loadCounts()`, `_loadCountsFromData()`, `_initTiles()`.
- Colors: `WEBAPP/assets/css/style.css` — `.ct-*` tokens (lines 4820–4833).

Result: order and labels now match 13 of 13. Role gates, colors and the Shifts count did not match; they are fixed. Icons stay deliberately different (see §6). Counts could not be run live (no login session, no Chrome).

## 1. Tile order and labels

| # | Web `data-tile` | Web label (`admin.html`) | React `id` | React label | Verdict |
|---|-----------------|--------------------------|------------|-------------|---------|
| 1 | `users` | Users | `users` | Users | match |
| 2 | `registrations` | Registrations | `registrations` | Registrations | match |
| 3 | `services` | Services | `services` | Services | match |
| 4 | `branches` | Branches | `branches` | Branches | match |
| 5 | `staff` | Staff | `staff` | Staff | match |
| 6 | `attendance` | Attendance | `attendance` | Attendance | match |
| 7 | `pincodes` | Pincodes | `pincodes` | Pincodes | match |
| 8 | `clients` | Clients | `clients` | Clients | **fixed** (was "Clients (B2B)") |
| 9 | `b2b2c` | B2B2C | `b2b2c` | B2B2C | match |
| 10 | `holidays` | Holidays | `holidays` | Holidays | match |
| 11 | `shifts` | Shifts & Leaves | `shifts` | Shifts & Leaves | match |
| 12 | `modes` | Modes | `modes` | Modes | match |
| 13 | `carriers` | Carriers | `carriers` | Carriers | match |

Grid shape: web is 2 / 3 / 4 / 7 columns by breakpoint (`grid-cols-2 sm:3 md:4 lg:7`). React is a 2-up phone grid (`gridTile` width `48%`, `AdminScreen.js` ~4494). Phone width matches; there is no 7-up desktop layout in the native app.

## 2. Role gates

Web map is the same in two places (`admin.html` early guard and `admin.js` `TILE_MIN_ROLE`).
React had five gates that were too strict or too loose.

| Tile | Web gate | React before | React now |
|------|----------|--------------|-----------|
| users | ADMIN | ADMIN | ADMIN |
| registrations | ADMIN | ADMIN | ADMIN |
| services | ADMIN | ADMIN | ADMIN |
| branches | CLIENT | CLIENT | CLIENT |
| staff | STAFF | ADMIN | **STAFF** |
| attendance | STAFF | STAFF | STAFF |
| pincodes | CLIENT | CLIENT | CLIENT |
| clients | CLIENT | CLIENT | CLIENT |
| b2b2c | CLIENT | CLIENT | CLIENT |
| holidays | CLIENT | STAFF | **CLIENT** |
| shifts | STAFF | MANAGER | **STAFF** |
| modes | CLIENT | MASTER | **CLIENT** |
| carriers | CLIENT | MASTER | **CLIENT** |

`TILES[].min` now reads `TILE_MIN_ROLE.<id>`, so one map drives both the tile list and `openTile()`.

Judgement call: web lets a CLIENT see Modes and Carriers. The React screen now does the same. Write actions inside those tiles are still gated by their own `can(...)` checks (`canAddRecord` and the form guards).

## 3. Colors

Web classes give three values per tile: icon gradient (`--icon-grad`), tile tint tail, and border.
React tiles now use those exact tokens.

| Tile | Web class | Icon gradient | Tint | Border | React before |
|------|-----------|---------------|------|--------|--------------|
| users | ct-indigo | #4338ca → #6366f1 | #eef2ff | #c7d2fe | sky/blue (#0ea5e9 → #2563eb) |
| registrations | ct-amber | #d97706 → #ef4444 | #fffbeb | #fde68a | violet (#8b5cf6 → #6366f1) |
| services | ct-purple | #9333ea → #c084fc | #faf5ff | #e9d5ff | indigo (#6366f1 → #8b5cf6) |
| branches | ct-emerald | #059669 → #10b981 | #ecfdf5 | #a7f3d0 | already correct |
| staff | ct-blue | #3b82f6 → #06b6d4 | #eff6ff | #bfdbfe | teal (#0d9488 → #14b8a6) |
| attendance | ct-green | #16a34a → #22c55e | #f0fdf4 | #bbf7d0 | amber (#f59e0b → #d97706) |
| pincodes | ct-slate | #475569 → #64748b | #f8fafc | #cbd5e1 | blue (#3b82f6 → #06b6d4) |
| clients | ct-purple | #9333ea → #c084fc | #faf5ff | #e9d5ff | green (#16a34a → #22c55e) |
| b2b2c | ct-rose | #e11d48 → #fb7185 | #fff1f2 | #fecdd3 | purple (#a855f7 → #d946ef) |
| holidays | ct-yellow | #ca8a04 → #f59e0b | #fefce8 | #fde047 | already correct |
| shifts | ct-cyan | #0891b2 → #0ea5e9 | #ecfeff | #a5f3fc | rose (#f43f5e → #ec4899) |
| modes | ct-sky | #0284c7 → #38bdf8 | #f0f9ff | #bae6fd | violet (#7c3aed → #4f46e5) |
| carriers | ct-orange | #ea580c → #f97316 | #fff7ed | #fed7aa | cyan (#0891b2 → #06b6d4) |

Side effect: Services and Clients now share one purple, as they do on the web.

## 4. Counts

Web `_loadCounts()` fills `cnt-<tile>` with `…` until data arrives; Pincodes starts at `—`.

| Tile | Web source | React `countFor()` | Verdict |
|------|-----------|--------------------|---------|
| users | `AdminAPI.listUsers()` length (ADMIN+) | `remote.users.length` | match |
| registrations | `AdminAPI.fetchRegistrations()` length (ADMIN+) | `remote.registrations.length` | match |
| services | never set, stays `…` | online/total from service probe | extra (see §7) |
| branches | `BRANCHES` keys | `localData.BRANCHES` length | match |
| staff | `STAFF` keys (STAFF+) | `localData.STAFF` length | match |
| attendance | `ATTENDANCE` keys (STAFF+) | `localData.ATTENDANCE` length | match |
| pincodes | `getPincodeCount()` | `getPincodeCount()` | match |
| clients | `B2B` keys | `localData.B2B` length | match |
| b2b2c | `B2B2C` keys | `localData.B2B2C` length | match |
| holidays | `HOLIDAYS` keys | `localData.HOLIDAYS` length | match |
| shifts | `ATTENDANCE` rows that have `SHIFT` | was all `ATTENDANCE` rows | **fixed** |
| modes | `MODES` keys | `localData.MODES` length | match |
| carriers | `CARRIERS` keys | `localData.CARRIERS` length | match |

Web prints `!` if the users/registrations call fails. React shows `0`. Not changed (small, cosmetic).

## 5. Click behaviour

| Web | React |
|-----|-------|
| Click hides the grid, opens the split view (list pane + detail pane). Browser back returns to tiles. | Click sets `activeTile`, screen switches to split (list + detail), back button on the header returns to tiles. |
| Deep link `#<tile>` opens that tile. | No deep link on native; not applicable. |
| Tile grid shows a count only. | Tile also shows a role chip (`item.min`) and a search bar above the grid. |

## 6. Icons — deliberate difference

Web uses FontAwesome solid glyphs. React uses the bold MaterialCommunityIcons gradient glyph (`GradientGlyph`), the existing "OrdersScreen tile" look of this app. Same meaning, different draw:

| Tile | Web (fa-solid) | React (MCI) | Same meaning? |
|------|----------------|-------------|---------------|
| users | fa-users | account-group | yes |
| registrations | fa-user-plus | clipboard-check | close (approval list, not new user) |
| services | fa-gears | cog-outline | yes |
| branches | fa-building | home-variant-outline | yes |
| staff | fa-user-tie | account-multiple | close |
| attendance | fa-calendar-check | clock-outline | close |
| pincodes | fa-map-location-dot | map-marker-radius | yes |
| clients | fa-handshake | handshake-outline | yes |
| b2b2c | fa-shop | shopping-outline | yes |
| holidays | fa-calendar-days | calendar-month | yes |
| shifts | fa-arrows-rotate | swap-horizontal | close |
| modes | fa-truck-fast | airplane-takeoff | **no** — web draws a truck |
| carriers | fa-warehouse | truck-delivery | **no** — web draws a warehouse |

If you want these two to match the web, the tile glyph must switch to `Icon` (FontAwesome): modes → `truck-fast`, carriers → `warehouse`. That changes the tile look for all 13 tiles, so I did not do it without your word.

## 7. What React keeps on top of the web

Dropping these would lose React features, so they stay:

1. Role chip under each label.
2. Search bar above the grid (filters by label and id).
3. Live services count (`online/total`) instead of a fixed `…`.
4. Tray header "Master & Control Tiles" and page header "Masters & Admin" (web: "Master Panel" + plain tray).

## 8. Not verified

- Build: `npx expo export --platform web` — result reported in the chat, not here.
- I did not open the screen on a device or browser (no Chrome on this machine, no login session).
- Count values, role hiding per role, and the visible colors are therefore unchecked at runtime. Check with a CLIENT login (11 tiles + Holidays, Modes, Carriers visible) and a STAFF login (no Users / Registrations / Services).
