# Cowork Dashboard — Redesign v2 Design Spec

**Datum:** 2026-05-14  
**Status:** Approved — ready for implementation

---

## Přehled

Tato specifikace pokrývá čtyři změny oproti původní verzi:

1. **Vizuální redesign** — Apple Notes dark mode styl, sidebar místo horní navigace
2. **Deadlines — priority + řazení** — 3-úrovňové priority s vizuálními indikátory
3. **Bidirectionální Google Calendar sync** — deadlines ↔ GCal eventy
4. **Drag & drop Kanban** — funkční přetahování karet mezi sloupci v Reminders

---

## 1. Vizuální redesign

### Motivace
Aktuální design je světlý (bílé pozadí, modrá akcenty), horní navigační lišta. Uživatel chce:
- Tmavý režim inspirovaný Apple Notes
- Sidebar navigaci (zvyklý z Apple Notes, Apple Reminders)
- Větší písmo
- Čistý, minimalistický vzhled

### Barevná paleta

| Token | Hex | Použití |
|-------|-----|---------|
| `--bg-primary` | `#1c1c1e` | Hlavní pozadí appky |
| `--bg-sidebar` | `#262626` | Sidebar pozadí |
| `--bg-card` | `#2c2c2e` | Karty, listy, inputy |
| `--bg-item` | `#3a3a3c` | Položky v kartách (kanban karty) |
| `--bg-elevated` | `#232325` | Kanban sloupce, sekce |
| `--border` | `rgba(255,255,255,0.07)` | Oddělovače |
| `--border-item` | `rgba(255,255,255,0.05)` | Oddělovače uvnitř karet |
| `--text-primary` | `#f5f5f7` | Hlavní text |
| `--text-secondary` | `#8e8e93` | Sekundární text, popisky |
| `--text-muted` | `#636366` | Sekce nadpisy, placeholdery |
| `--text-dimmed` | `#48484a` | Datum, metadata |
| `--text-ghost` | `#3a3a3c` | Nejslabší text |
| `--accent-yellow` | `#ffd60a` | Aktivní sidebar položka, primární tlačítko |
| `--accent-yellow-bg` | `rgba(255,214,10,0.18)` | Pozadí aktivní sidebar položky |
| `--urgency-red` | `#ff453a` | Urgent priority / deadline dnes/zítra |
| `--urgency-red-bg` | `rgba(255,69,58,0.13)` | Pozadí urgency badge |
| `--urgency-yellow` | `#ffd60a` | Důležité / deadline tento týden |
| `--urgency-yellow-bg` | `rgba(255,214,10,0.11)` | Pozadí důležité badge |
| `--urgency-green` | `#30d158` | Deadline vzdálený (>14 dní) |
| `--urgency-green-bg` | `rgba(48,209,88,0.10)` | Pozadí vzdálené badge |
| `--urgency-gray` | `#3a3a3c` | Normální / bez data |
| `--cal-blue` | `#0a84ff` | GCal badge, sync indikátor |
| `--cal-blue-bg` | `rgba(10,132,255,0.04)` | Pozadí GCal read-only řádků |

### Typografie

- Font: `-apple-system, 'SF Pro Text', sans-serif`
- Základní velikost: `14px` (dříve 12px)
- Sekundární text: `13px`
- Metadata/tagy: `11–12px`
- Nadpisy sekcí (uppercase): `10px`, `font-weight: 600`, `letter-spacing: 0.7px`
- Heading appky v sidebaru: `16px`, `font-weight: 700`

### Layout — sidebar nahrazuje horní navigaci

**Horní navigační lišta se odstraní úplně.** Navigace je výhradně přes sidebar.

```
┌─────────────────────────────────────────────┐
│ Sidebar (200px)  │  Main content (flex: 1)  │
│                  │                           │
│  Cowork OS       │  [aktuální view]          │
│                  │                           │
│  📊 Dashboard    │                           │
│  📋 Reminders    │                           │
│  📅 Deadliny     │                           │
│  📝 Poznámky     │                           │
│                  │                           │
│  OBLASTI         │                           │
│  🎓 RWTH    11   │                           │
│  💼 Invest   4   │                           │
│  🏗 Projekty 5   │                           │
│  🤖 GMVV     7   │                           │
│                  │                           │
│  [datum]         │                           │
└─────────────────────────────────────────────┘
```

**Sidebar chování:**
- Aktivní sekce: `background: --accent-yellow-bg`, text `--accent-yellow`, `font-weight: 600`
- Neaktivní sekce: text `--text-secondary`
- Hover: `background: rgba(255,255,255,0.04)`
- Oblasti — statický přehled s počty, neklikatelné (zatím)
- Datum dole: odděleno top border, text `--text-ghost`

### Primární tlačítko

`background: #ffd60a`, `color: #1c1c1e`, `font-weight: 700`, `border-radius: 11px`  
(Dříve modré — nyní žluté jak v Apple Notes.)

### Urgency zobrazení

Urgency se zobrazuje jako **barevný badge** (tag) vpravo na řádku, ne jako levý border stripe.

```
🔴 Urgent    → červený badge s datem   → "15.5."  (< 2 dny)
🟡 Důležité  → žlutý badge s datem    → "17.5."  (< 7 dní)
🟢 V pohodě  → zelený badge s datem   → "30.6."  (> 14 dní)
⚪ Normální  → šedý badge nebo "bez data"
```

Prahy urgency se nemění oproti v1 (overdue / ≤2 dny / ≤7 dní / >7 dní / bez data).

### CSS soubory

Změny jdou do stávajících souborů:
- `src/renderer/css/app.css` — kompletní přepis (barvy, layout, typografie, sidebar, tlačítka, inputy, modaly, toasty)
- `src/renderer/css/kanban.css` — přepis kanban sloupců a karet na nový dark styl
- `src/renderer/index.html` — odstranění `<nav id="nav">`, přidání `<aside class="sidebar" id="sidebar">`

---

## 2. Deadlines — priorita a řazení

### Priority systém

Každý deadline má prioritu. Výchozí: `normal`.

| Úroveň | Hodnota | Indikátor | Badge barva |
|--------|---------|-----------|-------------|
| Urgent | `"urgent"` | 🔴 červená tečka (10px) | `--urgency-red` |
| Důležité | `"high"` | 🟡 žlutá tečka (10px) | `--urgency-yellow` |
| Normální | `"normal"` | ⚪ šedá tečka (10px) | `--urgency-gray` |

Tečka je `10px` kruh vlevo od textu deadlinu, barva odpovídá prioritě.

### Datový model — rozšíření

`deadliny.json` dostane nové pole `priority` na každém záznamu:

```json
{
  "id": "uuid",
  "text": "Massivbau 4 cvičení 5",
  "datum": "2026-05-15",
  "oblast": "RWTH",
  "priority": "urgent",
  "gcalEventId": null,
  "created": "2026-05-14T10:00:00.000Z",
  "updated": "2026-05-14T10:00:00.000Z"
}
```

Stávající záznamy bez `priority` se považují za `"normal"`.

### Priority picker při přidávání

V toolbaru Deadlines:
```
[input: + nový deadline…]  [🔴 Urgent | 🟡 Důl. | ⚪ Norm.]  [Přidat]
```
Výchozí vybraná priorita: `normal`. Picker je segmentový control (3 tlačítka, jedno aktivní).

### Řazení

Přepínač v toolbaru: **📅 Datum** (výchozí) | **🔴 Priorita**

- **Datum:** seskupení dle období (Dnes, Tento týden, Příští týden, Tento měsíc, Vzdálené, Bez data) — stejně jako v1. V rámci skupiny: seřazeno dle data vzestupně.
- **Priorita:** seskupení dle priority (Urgent, Důležité, Normální). V rámci skupiny: seřazeno dle data vzestupně (nejbližší nahoře).

Aktivní řazení je persistované v `localStorage` klíč `deadliny-sort`.

### Edit deadline — přidání priority

Modal pro edit deadlinu dostane nové pole Priority (stejný segmentový picker jako při přidávání).

---

## 3. Google Calendar — bidirectionální sync

### Princip

```
Deadline (s datem) ──── vytvoření ────► GCal event
Deadline           ◄─── smazání  ────── GCal event (jen pokud ho dashboard vytvořil)
GCal event         ──── zobrazení ────► read-only řádek v Deadlines view
```

**Důležité omezení:** Dashboard neupravuje GCal eventy které nevytvořil. GCal eventy vytvořené jinými aplikacemi jsou vždy read-only.

### Vytváření GCal eventů z deadlinů

Když uživatel přidá nebo upraví deadline s nastaveným `datum`:
1. Pokud není `gcalEventId` — vytvoří GCal event (all-day event s názvem deadlinu), uloží `gcalEventId`
2. Pokud má `gcalEventId` — aktualizuje existující event (titulek, datum)
3. Pokud uživatel smaže deadline — smaže GCal event (pokud `gcalEventId` existuje)

GCal event formát:
```
Název:   "[oblast emoji] [text]"  → "🎓 Massivbau 4 cvičení 5"
Datum:   all-day event dle deadline.datum
Barva:   dle priority (červená/žlutá/šedá v GCal color scheme)
```

Pokud Google Calendar není autorizovaný — přidávání deadlinu funguje normálně, GCal sync se tiše přeskočí. Žádná chyba uživateli.

### Zobrazení GCal eventů v Deadlines view

Calendar service načte dnešní + budoucí eventy (next 30 dní, stejná logika jako stávající `calendarService`).

GCal eventy se zobrazují jako **read-only řádky** v Deadlines view, interleaved s deadliny (dle data):
- Pozadí: `--cal-blue-bg` (jemně modré)
- Ikona: 🗓 vlevo
- Text: název eventu, kurzíva, barva `--text-secondary`
- Metadata: `[zdroj] · [čas nebo "celý den"]`, barva `--text-dimmed`
- Badge: datum v šedém pozadí
- Žádná tlačítka, žádný edit — označení "read-only" nebo jen absence edit ikony

Filtr: GCal eventy jsou zahrnuty ve výchozím zobrazení. Budoucí možnost je toggle "Skrýt GCal".

### Sync badge na deadlinech

Deadline s `gcalEventId` zobrazuje badge `🗓 v GCal` (modrý, malý) vedle datum badge.

### Status sync

V Deadlines view dole: info lišta se stavem GCal propojení:
- Propojeno: "🗓 Google Calendar propojený · Deadliny se synchronizují"
- Nepropojeno: "🗓 Google Calendar není propojený · [Připojit →]"

---

## 4. Drag & Drop — Reminders Kanban

### Stav

SortableJS je v projektu **a drag & drop je již implementovaný** v `src/renderer/js/views/reminders.js` (řádky 178–197). Logika je správná: `group: 'kanban'`, `onEnd` volá `window.api.reminders.update(id, { status: newStatus })`.

Chybí pouze **vizuální feedback** — CSS třídy `ghostClass` a `dragClass` nejsou stylované, drop zone se nezvýrazní.

### Co přidat

Do `Sortable.create()` volání přidat `ghostClass` a `dragClass`:

```javascript
Sortable.create(list, {
  group: 'kanban',
  animation: 150,
  ghostClass: 'kanban-card--ghost',
  dragClass: 'kanban-card--drag',
  onEnd: async (evt) => { /* stávající kód beze změny */ }
});
```

### Vizuální feedback (nové CSS třídy)

- **`.kanban-card--ghost`:** `opacity: 0.35`, `border: 1px dashed rgba(255,255,255,0.15)`, `background: #232325`
- **`.kanban-card--drag`:** `box-shadow: 0 8px 24px rgba(0,0,0,0.6)`, `transform: rotate(1.5deg)`, `opacity: 0.95`
- **`.kanban__col` při over:** přidat `dragover` CSS selector: `background: rgba(255,214,10,0.05)`, `outline: 1px solid rgba(255,214,10,0.18)`
- **Cursor:** `.kanban-card { cursor: grab }`, `.sortable-drag { cursor: grabbing }`

---

## 5. Ostatní UX vylepšení (z research)

Inspirováno best practices z Things 3, Todoist, Morgen:

### Quick capture na Dashboard
Input field v Dashboard pro rychlé přidání reminderu nebo poznámky, bez nutnosti přecházet na jinou stránku. Enter odešle, ESC zruší. Oblast se detekuje automaticky (stejná logika jako v Notes service).

### Počty v sidebar Oblasti
Oblasti sekce v sidebaru zobrazuje celkový počet aktivních reminders + deadlinů pro každou oblast. Aktualizuje se po každé změně.

---

## Acceptance Criteria

1. Appka se spustí bez horní navigační lišty; veškerá navigace funguje přes sidebar
2. Sidebar zobrazuje správně aktivní sekci žlutou barvou
3. Dark mode barvy odpovídají Apple Notes paletě (#1c1c1e základ)
4. Základní velikost písma je 14px
5. Každý deadline lze označit jako Urgent / Důležité / Normální; indikátor se zobrazí
6. Deadlines lze seřadit dle data i dle priority; volba se persistuje
7. Přidání deadlinu s datem vytvoří GCal event (pokud GCal autorizovaný)
8. GCal eventy se zobrazují v Deadlines view jako read-only řádky
9. Karty v Reminders Kanban lze přetáhnout mezi sloupci; status se uloží do JSON
10. Vizuální feedback při drag & drop (ghost, rotace, drop zone highlight)
11. Quick capture na Dashboard přidá reminder a auto-detekuje oblast
12. Všechny existující testy (62/62) stále procházejí po redesignu

---

## Soubory k úpravě / vytvoření

| Soubor | Akce | Poznámka |
|--------|------|---------|
| `src/renderer/css/app.css` | Přepsat | Nová paleta, sidebar layout, typografie |
| `src/renderer/css/kanban.css` | Přepsat | Dark kanban karty, drag feedback |
| `src/renderer/index.html` | Upravit | Odstranit `<nav>`, přidat `<aside class="sidebar">` |
| `src/renderer/js/app.js` | Upravit | Sidebar logika, aktivní sekce |
| `src/renderer/js/views/deadliny.js` | Upravit | Priority picker, sort, GCal řádky |
| `src/renderer/js/views/reminders.js` | Upravit | CSS třídy pro drag & drop feedback |
| `src/renderer/js/views/dashboard.js` | Upravit | Quick capture, nový dark layout |
| `src/renderer/js/views/notes.js` | Upravit | Dark layout |
| `src/main/services/deadliny.js` | Upravit | Přidat `priority` pole, GCal sync volání |
| `src/main/services/calendar.js` | Upravit | Metody createEvent, deleteEvent pro deadliny |
| `src/main/ipc.js` | Upravit | Nové IPC handlery pro GCal sync deadlinů |
| `tests/deadliny.test.js` | Rozšířit | Testy pro priority, GCal sync |
