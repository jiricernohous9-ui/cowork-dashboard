# Google Calendar — Plná integrace (náhrada GCal)

**Datum:** 2026-05-15
**Status:** Schváleno
**Rozsah:** Záložka Denní → Kalendář, plné CRUD pro GCal události, drag & drop, notifikace, polling sync

---

## Cíl

Přeměnit záložku „Denní" na plnohodnotný Google Calendar klient integrovaný do Cowork Dashboard. Uživatel nesmí potřebovat otevírat Google Calendar v prohlížeči pro žádnou běžnou operaci.

---

## Architektura

### Přehled komponent

```
Main process
├── services/calendar.js          ← rozšíření: listCalendars, getAllEvents, createEvent,
│                                    updateEvent, deleteEvent, moveEvent, token auto-persist
├── services/calendar-sync.js     ← NEW: polling loop (60s), notification scheduler
└── ipc.js                        ← nové handlery pro calendar:* IPC kanály

Renderer
├── views/calendar.js             ← NEW: přepis daily.js — den/týden/měsíc timeline
├── components/event-modal.js     ← NEW: modal pro tvorbu/editaci eventu
├── css/calendar.css              ← NEW: timeline layout, event bloky, drag handles
└── state.js                      ← rozšíření: state.calendarEvents, state.calendars
```

### Data flow

```
Startup:
  bootstrap() → new CalendarSync(store, win)
  CalendarSync.start()
    → calendar.listCalendars()       → state.calendars
    → calendar.getAllEvents(±60 dní) → state.calendarEvents
    → setInterval(poll, 60_000)

Polling tick (každých 60s):
  calendar.getAllEvents() → porovnat s cache → pokud změna: win.webContents.send('calendar:changed')
  → renderer: refreshCalendar() → state.calendarEvents aktualizován → UI překreslí

Uživatel vytvoří event:
  event-modal.js → validate → IPC calendar:createEvent(calendarId, eventData)
  → calendar.createEvent() → Google API → CalendarSync.pollNow()
  → renderer optimisticky přidá event → po pollu finální stav

Drag & drop přesun:
  mouseup → IPC calendar:moveEvent(calendarId, eventId, newStart, newEnd)
  → optimistický update v UI (bez čekání) → Google API async
  → při chybě: rollback + toast

Token auto-refresh:
  oAuth2.on('tokens', tokens => fs.writeFile(TOKEN_FILE, tokens))
  googleapis refreshuje automaticky před expirací
```

---

## Soubory — co se vytvoří / změní

### Nové soubory

| Soubor | Odpovědnost |
|---|---|
| `src/main/services/calendar-sync.js` | Background polling, notification scheduler, `pollNow()` |
| `src/renderer/js/views/calendar.js` | Calendar view — den/týden/měsíc timeline, navigation |
| `src/renderer/js/components/event-modal.js` | Modal pro create/edit event |
| `src/renderer/css/calendar.css` | Timeline grid, event bloky, drag handles, all-day pruhy |

### Upravené soubory

| Soubor | Změny |
|---|---|
| `src/main/services/calendar.js` | `listCalendars()`, `getAllEvents()`, `createEvent()`, `updateEvent()`, `deleteEvent()`, `moveEvent()`, token auto-persist |
| `src/main/ipc.js` | Registrace nových `calendar:*` handlerů |
| `src/main/index.js` | Inicializace `CalendarSync`, forward `calendar:changed` do rendereru |
| `src/renderer/js/state.js` | `state.calendarEvents`, `state.calendars`, `refreshCalendar()` |
| `src/renderer/js/components/sidebar.js` | Přejmenování záložky Denní → Kalendář, ikona 📅 |
| `src/renderer/js/app.js` | Routing `calendar` → `renderCalendar()` (místo `renderDaily`) |
| `src/renderer/js/views/settings.js` | Nová sekce Kalendář: viditelnost kalendářů + čas notifikace |
| `src/preload/index.js` | Expose nových IPC kanálů jako `window.api.calendar.*` |

---

## Google Calendar API — rozšíření `calendar.js`

### Nové funkce

```js
// Vrátí všechny uživatelovy kalendáře s barvou a názvem
listCalendars() → [{ id, summary, backgroundColor, foregroundColor, primary }]

// Vrátí eventy ze všech viditelných kalendářů v daném rozsahu
getAllEvents(timeMin, timeMax) → [{ id, calendarId, calendarColor, summary, description,
  start, end, isAllDay, recurrence, status, recurringEventId }]

// CRUD
createEvent(calendarId, { summary, description, start, end, isAllDay, recurrence }) → eventId
updateEvent(calendarId, eventId, patch) → void
deleteEvent(calendarId, eventId) → void
moveEvent(calendarId, eventId, newStart, newEnd) → void  // optimalizovaný update pouze času

// Token auto-persist (voláno při inicializaci OAuth2 klienta)
setupTokenPersist(oAuth2) → void  // oAuth2.on('tokens', cb)
```

### Výběr kalendářů

Config soubor `~/.config/cowork-dashboard/config.json` rozšíří o:
```json
{
  "calendar": {
    "enabled": true,
    "visibleCalendarIds": ["primary", "xxx@group.calendar.google.com"],
    "notificationMinutesBefore": 10
  }
}
```

Poprvé (nebo když `visibleCalendarIds` chybí) → zobrazí se všechny kalendáře, uživatel může skrýt v Nastavení.

---

## `CalendarSync` service

```js
class CalendarSync extends EventEmitter {
  constructor(configDir, win)
  async start()           // první poll + spustí interval
  async pollNow()         // okamžitý poll (po každém zápisu)
  stop()                  // clearInterval

  // Notifikace
  _scheduleNotifications(events)  // pro každý event naplánuj Notification X min před
  _notifiedSet: Set<string>       // `${eventId}_${startISO}` — reset o půlnoci
}
```

Polling strategie:
- Polluje vždy 3 časová okna: dnešní den, aktuální týden, +30 dní
- Porovnává `etag` nebo `updated` timestamp s cache → webhook-like efektivita
- Po zápisu (create/update/delete): `pollNow()` se spustí okamžitě, pak obnoví 60s interval

---

## Calendar View — UI (`calendar.js`)

### Sdílené prvky

**Header (všechny módy):**
```
[<]  [Dnes]  [>]    Pondělí 15. května 2026    [Den] [Týden] [Měsíc]
         [Název-kalendáře ●] [Název-kalendáře ●]        [+ Nová událost]
```

Záhlaví kalendářů = kliknutelné chipsy (toggle viditelnosti).

### Den view — 24h timeline

```
┌─────────────────────────────────────────────────────┐
│ Celý den │  [Event celý den #1]  [Event celý den #2] │
├──────────┼─────────────────────────────────────────┤
│  8:00    │                                          │
│          │  ┌──────────────────┐                   │
│  8:30    │  │ Standup          │                   │
│          │  │ 8:30 – 9:00      │                   │
│  9:00    │  └──────────────────┘                   │
│ ─────────│─────── (červená linka = teď) ───────── │
│  9:30    │                                          │
│ ...      │                                          │
└──────────┴─────────────────────────────────────────┘
```

- CSS grid: levý sloupec = časy (každých 30 min), pravý = eventy
- Eventy: absolutně pozicované v rámci časového sloupce, `top` = minuty od půlnoci, `height` = délka trvání
- Překryv: eventy ve stejném čase dostávají `width: 50%` a `left` offset (max 4 sloupce)
- Všechny eventy: pruh nahoře nad timelinelí
- Aktuální čas: `position:absolute` červená linka, aktualizuje se každou minutu

### Týden view — 7 sloupců

```
         Po 15   Út 16   St 17   Čt 18   Pá 19   So 20   Ne 21
Celý den [----]
──────────────────────────────────────────────────────────────
 8:00    │       │       │       │       │       │       │
 8:30    │  ┌─┐  │       │       │       │       │       │
 9:00    │  └─┘  │       │       │       │       │       │
```

- Stejný 24h timeline jako den, ale každý den má svůj sloupec
- Dnešní sloupec: jemné zvýraznění (accent tint)

### Měsíc view

Existující gcal-grid doplní o:
- Eventy jako barevné pilulky (ne jen tečky) s názvem eventu
- Max 3 viditelné, zbytek `+N další`
- Barva pilulky = barva kalendáře

### Drag & Drop

**Přesun eventu:**
```
mousedown na event body
  → nastavit dragging=true, uložit offset kurzoru v rámci eventu
  → mousemove: zobrazit ghost event na nové pozici (přichycení na 15 min)
  → mouseup: IPC calendar:moveEvent(calendarId, id, newStart, newEnd)
    → optimistický update v state.calendarEvents
    → pokud API chyba: rollback + toast "Nepodařilo se přesunout"
```

**Resize eventu (prodloužení/zkrácení):**
```
mousedown na dolní handle eventu (4px pruh)
  → mousemove: mění pouze endTime, minimum 15 min
  → mouseup: IPC calendar:moveEvent s novým endTime
```

Granularita: 15 minutové sloty. Ghost event ukazuje přesný čas.

---

## Event Modal

### Fieldy

| Field | Type | Popis |
|---|---|---|
| Název | text input | Povinný |
| Celý den | toggle | Pokud ON, schová time pickery |
| Datum | date picker | Povinný |
| Čas začátku | time input | Krok 15 min, HH:MM |
| Čas konce | time input | Krok 15 min, min = začátek + 15 min |
| Kalendář | select | Dropdown se všemi viditelný kalendáři + barevná tečka |
| Opakování | select | Neopakuje / Denně / Týdně / Měsíčně / Ročně |
| Popis | textarea | Volitelný |

### Akce

- **Uložit** (create / update)
- **Smazat** (jen při editaci) — potvrzovací dialog: "Smazat jen tuto událost / Všechny v sérii"
- **Zavřít** bez uložení

---

## macOS Notifikace

`CalendarSync._scheduleNotifications(events)`:

```js
const minutesBefore = config.notificationMinutesBefore ?? 10;
for (const event of upcomingEvents) {
  const notifyAt = new Date(event.start) - minutesBefore * 60_000;
  const key = `${event.id}_${event.start}`;
  if (notifiedSet.has(key)) continue;
  const delay = notifyAt - Date.now();
  if (delay > 0 && delay < 60 * 60_000) { // max 1 hodina dopředu
    setTimeout(() => {
      new Notification({ title: event.summary, body: `Za ${minutesBefore} min` }).show();
      notifiedSet.add(key);
    }, delay);
  }
}
```

Reset `notifiedSet` o půlnoci (jeden `setTimeout` na začátku dne).

---

## Settings rozšíření

Nová sekce „Kalendář" v `settings.js`:

```
KALENDÁŘE
  [● Osobní]     [skrýt]
  [● Práce]      [skrýt]
  [● Narozeniny] [skrýt]

NOTIFIKACE
  Upozornit před: [10] minut

SYNCHRONIZACE
  Poslední sync: 14:32:07   [Synchronizovat teď]
```

---

## Datové schéma — event v state

```js
{
  id: 'google_event_id',
  calendarId: 'primary',
  calendarColor: '#4285F4',   // barva z listCalendars()
  summary: 'Standup',
  description: 'Denní standup',
  start: '2026-05-15T09:00:00+02:00',   // ISO string
  end:   '2026-05-15T09:30:00+02:00',
  isAllDay: false,
  recurrence: ['RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR'],  // nebo null
  recurringEventId: 'base_event_id',    // nebo null
  status: 'confirmed',                  // confirmed | cancelled | tentative
}
```

---

## Integrace s Deadlines

Stávající chování (při přidání deadline → vytvoří GCal event) zůstane beze změny. Nově: deadliny vytvořené v app budou viditelné přímo v Calendar view (jako celodení eventy s barvou dle priority).

---

## Pořadí implementace (tasks)

1. **Rozšíření `calendar.js`** — `listCalendars`, `getAllEvents`, `createEvent`, `updateEvent`, `deleteEvent`, `moveEvent`, token auto-persist
2. **`CalendarSync` service** — polling loop, `pollNow()`, IPC forward
3. **IPC + preload + state** — nové handlery, `state.calendarEvents`, `state.calendars`, `refreshCalendar()`
4. **`calendar.css`** — timeline grid, event bloky, all-day pruh, drag handles, aktuální čas linka
5. **Měsíc view** — upgrade stávající gcal-grid na barevné event pilulky z GCal
6. **Den view** — 24h timeline renderer, event positioning, overlap handling
7. **Týden view** — 7-sloupec timeline, sdílí logiku s den view
8. **Event modal** — `event-modal.js`, všechna pole, create/update/delete
9. **Drag & drop přesun** — mousedown/move/up, ghost event, 15min snap
10. **Drag & drop resize** — spodní handle, endTime změna
11. **macOS notifikace** — scheduler v CalendarSync, reset o půlnoci
12. **Settings sekce Kalendář** — viditelnost kalendářů, čas notifikace, sync status
13. **Sidebar rename + routing** — Denní → Kalendář, app.js routing update
