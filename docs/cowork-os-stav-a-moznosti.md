# Cowork OS — Stav projektu a možnosti rozvoje

**Datum:** 2026-05-15  
**Verze:** 2.0 (po redesignu)

---

## Co jsme postavili

Lokální macOS desktop aplikace (Electron) sloužící jako osobní produktivitní hub. Žádná cloud závislost kromě volitelného Google Calendar syncu — data žijí v JSON souborech na disku.

---

## Tech stack

| Vrstva | Technologie |
|--------|-------------|
| Shell | Electron 30 (Node.js + Chromium) |
| Frontend | Vanilla JS ES modules, bez frameworku |
| Styling | CSS custom properties (dark theme) |
| Data | JSON soubory v `~/.config/cowork-dashboard/` |
| Testy | Vitest (68 testů, 100% passing) |
| Drag & drop | SortableJS |
| Kalendář | Google Calendar API v3 (googleapis) |
| Build | electron-builder (macOS .app) |

---

## Co funguje (v2.0)

### Reminders — Kanban
- 3 sloupce: To Do / Doing / Done
- Drag & drop mezi sloupci (SortableJS, status se persistuje do JSON)
- Filtrování dle oblasti (chip filtry nahoře)
- Rychlé přidání z topbaru (title + oblast + datum, Enter odešle)
- Edit/smazání přes modal (kliknutí na kartu)
- Done sloupec skrývá položky starší 30 dní
- Barevné urgency badgey dle deadlinu (červená/žlutá/zelená/šedá)

### Deadliny
- Seznam deadlinů s prioritami: Urgent / Důležité / Normální
- Barevná tečka vlevo dle priority
- Řazení: dle data (skupiny Dnes/Tento týden/Příští týden/Tento měsíc/Vzdálené/Bez data) nebo dle priority — persistované v localStorage
- Priority picker při přidávání (segmentový control)
- Edit přes inline modal s priority pickerem
- **Google Calendar sync:** vytvoření deadlinu s datem → GCal event; smazání → smazání GCal eventu
- GCal eventy z kalendáře zobrazeny jako read-only modré řádky v seznamu
- GCal badge `🗓 v GCal` na deadlinu který má GCal event
- Status lišta dole (propojeno / nepropojeno + tlačítko Připojit)
- OAuth flow plně automatický (lokální HTTP server zachytí callback, žádné copy-paste kódů)

### Dashboard (hlavní stránka)
- Urgentní banner (deadliny dnes/zítra)
- Top 3 nejbližší deadliny
- Přehled oblastí s počty aktivních položek
- Quick Capture — rychlé přidání reminderu přímo z dashboardu
- Doing sekce (reminders ve stavu Doing)
- Dnešní GCal eventy (pravý sloupec)

### Poznámky
- Volný text s auto-kategorizací do oblastí
- Tagy automaticky detekované ze závorek `(tag)`
- Filtrování dle oblasti a tagu
- Full-text hledání
- Inline edit

### Sidebar navigace
- Stálý sidebar (Apple Notes styl)
- Aktivní sekce zvýrazněna žlutě
- Oblasti sekce s živými počty (aktivní reminders + deadliny per oblast)
- Datum dole

### Design
- Dark mode inspirovaný Apple Notes (`#1c1c1e` základ)
- CSS custom properties pro celou paletu (přepínání témat připraveno)
- Urgency systém: červená (≤2 dny) / žlutá (≤7 dní) / zelená (>7 dní) / šedá (bez data)
- Typografie: SF Pro / -apple-system, 14px základ

---

## Datový model

### Reminder
```json
{
  "id": "uuid",
  "title": "string",
  "area": "RWTH | Invest | Projekty | GMVV | null",
  "deadline": "YYYY-MM-DD | null",
  "status": "todo | doing | done",
  "notes": "string",
  "completedAt": "ISO datetime | null",
  "created": "ISO datetime",
  "updated": "ISO datetime"
}
```

### Deadline
```json
{
  "id": "uuid",
  "text": "string",
  "datum": "YYYY-MM-DD | null",
  "oblast": "string | null",
  "priority": "urgent | high | normal",
  "gcalEventId": "string | null",
  "created": "ISO datetime",
  "updated": "ISO datetime"
}
```

### Konfigurace (config.json)
- Oblasti: klíč, label, emoji
- Urgency thresholds (červená/žlutá/zelená v počtu dní)

---

## Omezení současného stavu

- **Žádná mobilní verze** — desktop only
- **Žádná sync mezi zařízeními** — data lokálně v JSON
- **GCal sync jen jednosměrně na zápis** — GCal eventy jsou read-only v dashboardu, nelze je editovat
- **Žádné notifikace** — žádné push/system notifikace při blížícím se deadlinu
- **Žádné opakující se tasky** — každý reminder/deadline je jednorázový
- **Žádné štítky/tagy na reminderech** — jen oblast
- **Poznámky nemají formátování** — plain text
- **Oblasti jsou hardcoded v config.json** — není UI pro jejich správu
- **Žádná história/audit log** — smazané položky jsou pryč

---

## Možnosti rozvoje — nápady k research

### 🔔 Notifikace
- macOS system notifications (Electron `Notification` API) při deadlinu dnes/zítra
- Badge na Dock ikoně s počtem urgentních položek
- Scheduled background check (launchd / cron)

### 📱 Mobilní přístup
- **Možnost A:** PWA verze (Next.js server, data v cloudu)
- **Možnost B:** Companion iOS app (Swift, sync přes iCloud)
- **Možnost C:** Sdílený JSON přes iCloud Drive / Dropbox (nejjednodušší)

### 🔄 Sync mezi zařízeními
- Backend API (Supabase / PocketBase / vlastní) místo lokálního JSON
- CRDTs pro offline-first sync bez konfliktů (např. Yjs, Automerge)

### 🤖 AI integrace
- Automatická kategorizace reminderů do oblastí (lokální LLM nebo API)
- "Smart deadlines" — navrhne deadline na základě kontextu
- Denní brief generovaný LLM ze stavu dashboardu
- Natural language input: "připomeň mi zítra odevzdat cvičení"

### 📊 Statistiky a analytika
- Burndown chart pro oblasti
- Týdenní/měsíční přehled splněných úkolů
- Velocity tracking (kolik tasků / týden)
- Heatmap aktivity (GitHub-style)

### 🗓 Hlubší kalendář integrace
- Two-way sync (GCal event → deadline, nejen dashboard → GCal)
- Time blocking: přiřadit deadline konkrétní čas v kalendáři
- Podpora více kalendářů (ne jen primary)
- Apple Calendar podpora (EventKit přes native addon)

### ⌨️ Quick capture vylepšení
- Globální klávesová zkratka (i když appka není v popředí) — `Cmd+Shift+Space`
- Mini overlay okno pro rychlý vstup
- Parsing přirozeného jazyka pro datum: "zítra", "příští pátek"

### 🏗 Architektura
- SQLite místo JSON souborů (lepší výkon, transakce, full-text search)
- Electron → Tauri (menší bundle, nativní Rust backend)
- Plugin systém pro oblasti/integracje

### 🎨 UI/UX
- Light mode přepínač
- Vlastní témata / accent barvy
- Compaktní vs. spacious layout
- Drag & drop pořadí deadlinů ručně
- Bulk actions (označit více, přesunout oblast)

---

## Soubory projektu

```
src/
  main/
    index.js              # Electron main process
    ipc.js                # IPC handlery
    services/
      reminders.js        # CRUD pro reminders.json
      deadliny.js         # CRUD pro deadliny.json + priority validace
      notes.js            # CRUD pro notes.json + auto-kategorizace
      calendar.js         # Google Calendar API + OAuth flow
      config.js           # config.json
  preload/
    index.js              # contextBridge (sandbox → main bridge)
  renderer/
    index.html            # Shell s <aside sidebar> + <main view>
    js/
      app.js              # Bootstrap, firstRun
      router.js           # Hash-based router
      state.js            # Centrální state + pub/sub
      components/
        sidebar.js        # Sidebar s navigací a počty
        modal.js          # Generický modal
        toast.js          # Toast notifikace
      views/
        dashboard.js      # Hlavní stránka
        reminders.js      # Kanban board
        deadliny.js       # Seznam deadlinů + GCal
        notes.js          # Poznámky
    css/
      app.css             # Hlavní styly (dark theme, layout)
      kanban.css          # Kanban specifické styly
tests/
  unit/                   # Vitest testy (68 testů)
docs/
  superpowers/specs/      # Design specifikace
  superpowers/plans/      # Implementační plány
```

---

## Kde data leží

```
~/.config/cowork-dashboard/
  reminders.json
  deadliny.json
  notes.json
  config.json
  credentials.json    # Google OAuth credentials (z Google Cloud Console)
  token.json          # Google OAuth token (po přihlášení)
```
