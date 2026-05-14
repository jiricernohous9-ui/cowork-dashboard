# Cowork Dashboard — Design Spec

_Datum: 2026-05-14_
_Autor: brainstorming session s Jiřím_
_Status: návrh ke schválení_

---

## 1. Cíl

Postavit Macovou desktop aplikaci, která bude **plnohodnotným centrem** pro:

1. **Poznámky** — quick capture inbox z dashboardu
2. **Deadliny** — vizuální přehled s barevným kódováním podle urgency
3. **Termíny** — dnešní a nadcházející události z Google Calendar
4. **Upozornění** — vizuální alerty na dashboardu (push notifikace ne)
5. **Reminders kanban** — To Do / Doing / Done s drag-drop, přidávání, mazání

Sekundární cíle:
- Rozcestník na oblasti života (RWTH, Invest, Tutoring, Projekty, GMVV, Osobní)
- Top 3 dnes

Dashboard nahrazuje současný manuální `_DNES.md`. Existující Cowork OS markdown struktura zůstává nedotčená (MEMORY.md, MAPA.md, CLAUDE.md, doménové složky).

---

## 2. Klíčová rozhodnutí

| Co | Volba | Důvod |
|---|---|---|
| Forma | Mac desktop app (Electron) | Uživatel chce ikonu v docku, ne webovou appku v prohlížeči |
| Stack | Electron + Node + vanilla HTML/CSS/JS | Minimum dependencies, čitelný kód |
| Storage | JSON + markdown soubory v Cowork OS | Backup přes Google Drive, čitelné, ne databáze |
| Kalendář | Google Calendar API (read-only iter 1) | Zobrazit eventy, write přidat v dalším kole |
| Push notifikace | Vynechat (jen vizuální v appce) | Uživatel řekl "asi nemusí být pokud složité" |
| Email integrace | Vynechat | Uživatel řekl není potřeba |
| `_DNES.md` | Smazat (přesun do `_archiv/`) | Dashboard = jediný zdroj pravdy pro deadliny |
| Auto-start | Ano (Electron app v `Login Items`) | "Mac aplikace v docku" implikuje běžnou Mac app |

---

## 3. Architektura

### 3.1 Vysoká úroveň

```
┌─────────────────────────────────────────────────────┐
│  Cowork Dashboard (Electron app, ikona v docku)     │
├─────────────────────────────────────────────────────┤
│  Renderer (HTML/CSS/JS)        IPC ──┐              │
│  ├─ Dashboard view                    │              │
│  ├─ Reminders (Kanban + Sortable.js)  │              │
│  ├─ Deadliny (list view)              │              │
│  └─ Poznámky (inbox)                  │              │
│                                       ▼              │
│  Main process (Node)                                 │
│  ├─ Storage layer (FS read/write)                    │
│  ├─ Markdown parser (čte _DNES.md při migraci)       │
│  └─ Google Calendar API klient                       │
└──────────────────────┬──────────────────────────────┘
                       │
                       ▼
            File system (Cowork OS folder)
            ├─ Dashboard/
            │  └─ data/
            │     ├─ reminders.json
            │     ├─ deadliny.json
            │     ├─ config.json
            │     └─ notes/
            │        ├─ 2026-05-14-1318-poznamka.md
            │        └─ ...
            └─ (existující Cowork OS struktura)
                       │
                       ▼
            Google Calendar API (OAuth2)
```

### 3.2 Komponenty (units)

| Komponenta | Účel | Vstupy | Výstupy |
|---|---|---|---|
| `StorageService` | Read/write JSON a markdown v `Dashboard/data/` | filename, data | promise<data> |
| `RemindersService` | CRUD pro reminders, validace stavů | reminder objekt | reminder list |
| `DeadlineService` | CRUD pro deadliny, výpočet urgency barvy | deadline objekt | deadline list s `urgency` |
| `NotesService` | Append-only quick capture, list recent | text | note s timestamp |
| `CalendarService` | OAuth + fetch dnešních / týdenních eventů | dateRange | event list |
| `MigrationService` | Jednorázová migrace `_DNES.md` → data soubory | _DNES.md path | seeded data files |
| `Renderer Views` | 4 stránky (Dashboard / Reminders / Deadliny / Poznámky) | data ze service | UI |

Každá service je nezávisle testovatelná. Renderer komunikuje s main přes IPC (`ipcRenderer.invoke`).

### 3.3 Datové schéma

**`reminders.json`** (pole objektů):
```json
[
  {
    "id": "rem-2026-05-14-001",
    "title": "Massivbau 4 cvičení 5",
    "status": "todo",         // "todo" | "doing" | "done"
    "area": "RWTH",           // viz config.json areas
    "deadline": "2026-05-15", // null pokud bez data
    "notes": "Volitelný delší popis nebo wikilink [[RWTH/Massivbau4]]",
    "created": "2026-05-14T11:18:00",
    "updated": "2026-05-14T11:18:00",
    "completedAt": null       // ISO timestamp když status=done
  }
]
```

**`deadliny.json`** (pole objektů — pro fixní deadliny bez kanban statusu, např. zkoušky):
```json
[
  {
    "id": "ddl-2026-05-15-001",
    "title": "Massivbau 4 cv 5",
    "date": "2026-05-15",
    "area": "RWTH",
    "linkedReminderId": "rem-2026-05-14-001",  // optional
    "notes": ""
  }
]
```

Pozn.: Deadliny a reminders se překrývají — reminder s `deadline` se ukáže v obou pohledech. Deadliny.json je hlavně pro fixní termíny (zkoušky, schůzky) bez kanban workflow.

**`config.json`**:
```json
{
  "areas": [
    {"key": "RWTH",      "label": "🎓 RWTH",      "color": "#3b82f6"},
    {"key": "CVUT",      "label": "🎓 ČVUT",      "color": "#6366f1"},
    {"key": "Invest",    "label": "💼 Invest",    "color": "#10b981"},
    {"key": "Tutoring",  "label": "👨‍🏫 Tutoring",  "color": "#f59e0b"},
    {"key": "Projekty",  "label": "🏗 Projekty",  "color": "#ef4444"},
    {"key": "GMVV",      "label": "🤖 GMVV",      "color": "#8b5cf6"},
    {"key": "Osobni",    "label": "❤️ Osobní",    "color": "#ec4899"}
  ],
  "calendar": {
    "enabled": false,
    "calendarIds": []
  },
  "urgencyThresholds": {
    "red": 1,     // dní od dnes (≤1 = dnes a zítra)
    "yellow": 7,  // ≤7 dní = tento týden
    "green": 30   // ≤30 dní; nad 30 = bez urgency
  },
  "areaKeywords": {
    "RWTH":     ["massivbau", "stahlbau", "hausmann", "rwth", "aachen"],
    "CVUT":     ["čvut", "cvut", "diplomka", "diplomová"],
    "Invest":   ["portfolio", "dividenda", "akcie", "etf", "broker", "t212", "xtb"],
    "Tutoring": ["doučování", "doucovani", "student", "matika", "fyzika", "fakturace"],
    "Projekty": ["projekce", "mvp", "mac mini", "cowork"],
    "GMVV":     ["gmvv", "šíma", "sima", "zuzi", "míra", "mira"],
    "Osobni":   ["linda", "rodina", "táta", "tata", "brácha", "bracha", "terapeut"]
  }
}
```

**`notes/<timestamp>-<slug>.md`** (jeden soubor per poznámka):
```markdown
---
created: 2026-05-14T13:18:00
area: null
---

text poznámky tady, markdown podporován
```

### 3.4 Data flow

**Add reminder:**
```
User klik "+ nová reminder" → Renderer (form) → IPC invoke('reminders:add', data)
  → Main: RemindersService.add()
    → Validace, generate id, set timestamps
    → StorageService.writeJSON('reminders.json', list)
    → Return updated list
  → Renderer rerender Kanban
```

**Move reminder (drag-drop):**
```
Sortable.js onEnd event → IPC invoke('reminders:update', {id, status: 'doing'})
  → Main: RemindersService.update(id, {status})
    → Set updated timestamp; pokud status=done, set completedAt
    → StorageService write
  → Renderer optimistic update + rerender
```

**Dashboard load (otevření appky):**
```
App ready → load všech 4 service paralelně:
  - RemindersService.list()
  - DeadlineService.list()
  - NotesService.recent(10)
  - CalendarService.today() (pokud calendar.enabled)
→ Renderer render Dashboard view (Top 3 = reminders status=doing first, jinak todo s deadline today)
```

### 3.5 Error handling

| Scénář | Reakce |
|---|---|
| `data/` neexistuje | MigrationService spustí migration ze `_DNES.md`, vytvoří složky |
| `reminders.json` corrupted (parse fail) | Přejmenuj na `reminders.broken-<timestamp>.json`, založ prázdný, alert v UI s odkazem na broken soubor |
| Google Calendar offline | UI zobrazí "Kalendář nedostupný", zbytek funguje |
| OAuth expirovaný | Banner "Reconnect Google Calendar", klik → re-auth flow |
| Disk full / write fail | Toast s errorem, neaplikuj change v UI |

Žádné silent fails. Žádné try/catch které spolknou chybu.

### 3.6 Testing strategie

| Vrstva | Co testovat | Jak |
|---|---|---|
| Services (unit) | Validace, CRUD logika, urgency výpočet | Vitest, mock filesystem |
| Storage | Read/write na temp fs | Vitest + tmp dir |
| Migration | Parser _DNES.md → reminders/deadliny | Fixture _DNES.md → expected JSON |
| Renderer (e2e) | Drag-drop kanban, add/delete reminder | Playwright proti Electron |
| Google Calendar | Mock OAuth + API response | Fixture JSON, mock fetch |

Žádné mocky pro `RemindersService` v testech které ověřují migration end-to-end — tam jede real fs.

---

## 4. Migration plán (jednorázový, prvním spuštěním)

1. App detekuje `Dashboard/data/` neexistuje
2. Najde `Cowork OS/_DNES.md`
3. Parsuje sekci `## Aktivní úkoly per oblast` → každý úkol = reminder
   - Status = `todo` (default)
   - Area = odvozené z H3 nadpisu (např. `### Studium / RWTH` → area=`RWTH`)
   - Deadline = parse `(📅 YYYY-MM-DD)` z textu
4. Parsuje sekci `## Nejbližší deadliny` (tabulka) → každý řádek = deadline v `deadliny.json`
5. Pokud položka existuje v obou (úkol + deadline tabulka): link přes `linkedReminderId`
6. Po úspěšné migraci: `_DNES.md` → `_archiv/2026-05-14-_DNES-pre-dashboard.md`
7. UI zobrazí "Migrace dokončena: X reminders, Y deadlinů. Zkontroluj a uprav."

Migration je idempotentní — pokud user zruší app a spustí znova, ale `data/` už existuje, neopakuje.

---

## 5. UI specifikace (per stránka)

### 5.1 Dashboard (default view)

Layout 2 sloupce (2:1 ratio):

**Levý (main):**
- ⚠ Urgent banner (jen pokud existuje něco se `urgency=red`) — červené pozadí
- 🎯 Top 3 dnes — heuristika: max 3 položky s `status=doing` nebo `status=todo` a `deadline=today`
- 📅 Tento týden — deadliny v rozsahu `today + 7 dní`, seřazené, s "za N dní" pravým zarovnáním
- 🗂 Oblasti — grid 3×N kartiček, klik otevře filtr na Reminders s `area=X`

**Pravý (sidebar):**
- ✏️ Rychlá poznámka — input + Enter, save do `notes/`
- 📋 Doing teď (N) — preview kanban "doing" sloupce, klik → Reminders view
- 🗓 Dnes v kalendáři — eventy z Google Calendar (jen pokud `calendar.enabled`)

### 5.2 Reminders (Kanban)

- Top: add bar (input + area select + date picker + tlačítko)
- Filter chips podle area (multi-select)
- 3 sloupce: 📥 To Do / 🔄 Doing / ✅ Done
- Drag-drop mezi sloupci (Sortable.js)
- Kartička: title, area chip, deadline chip s urgency barvou, klik = detail modal
- Detail modal: title, notes (markdown editor), area, deadline, delete tlačítko
- Done sloupec: položky starší 30 dnů se schovají (lze rozkliknout "Zobrazit archiv")

### 5.3 Deadliny

- List seřazený podle data
- Skupiny: "Dnes", "Tento týden", "Tento měsíc", "Později"
- Color stripe podle `urgency`
- Klik na řádek = detail (úprava)
- Tlačítko "+ Přidat deadline" — vytvoří záznam v `deadliny.json` (ne reminder)

### 5.4 Poznámky (first-class feature)

Poznámky jsou rovnocenná část dashboardu, ne jen quick capture. Read i write.

**Stránka má 2 módy přepínané tabem nahoře:**

**A) Po oblastech (default)** — grid nebo akordeon, jedna sekce per area:
- 🎓 RWTH (12)
- 🎓 ČVUT (3)
- 💼 Invest (8)
- 👨‍🏫 Tutoring (5)
- 🏗 Projekty (7)
- 🤖 GMVV (4)
- ❤️ Osobní (15)
- 📥 Bez oblasti (6) — capture inbox, zatím netříděno

Klik na sekci → rozbalí list poznámek dané oblasti.

**B) Chronologicky** — flat list, nejnovější nahoře, area chip vedle každé.

**Auto-třídění — jak se area přiřazuje:**

1. **Explicitní výběr** — při psaní nové poznámky dropdown `Oblast: [Bez oblasti ▾]`
2. **Auto-detection z obsahu** (best-effort, lze přepsat):
   - Wikilink `[[RWTH/...]]` nebo `[[Investice/...]]` → area = první segment
   - Hashtag `#RWTH`, `#invest`, `#projekt` → area = match z `config.areas.key` (case-insensitive)
   - Klíčová slova v titulku — `Massivbau`, `Stahlbau` → RWTH; `dividenda`, `portfolio` → Invest; lze rozšířit v `config.json` (sekce `areaKeywords`)
3. **Quick capture z Dashboard sidebar** → vždy uloží jako `Bez oblasti`, později uživatel přeřadí

**Detail/edit poznámky:**
- Modal s plnohodnotným markdown editorem
- Pole: title (optional, jinak z prvního řádku), area dropdown, body
- Tlačítka: Save / Delete / Přesunout (rychlá změna area)
- Hashtags v textu se zvýrazní; wikilinks `[[X]]` se taky zvýrazní

**Soubor per poznámka — frontmatter rozšíření:**
```markdown
---
created: 2026-05-14T13:18:00
updated: 2026-05-14T13:18:00
area: RWTH
title: "Poznámka k Massivbau"
tags: ["#zkouška", "#TODO"]
---

text poznámky tady, markdown podporován,
včetně [[wikilinků]] na Cowork OS soubory
```

**Hledání:**
- Fulltext klient-side přes všechny `.md` soubory v `notes/`
- Filter podle area + tag chip
- Sort: newest / oldest / by area

**Migration poznámek:** Při prvním spuštění se ze `_DNES.md` jiné než deadliny/úkoly nemigrují (žádné free-form notes tam nejsou). Existující poznámky v Apple Notes inbox řeší jiný systém (mimo scope).

---

## 6. Setup a deployment

### 6.1 Folder struktura repozitáře

```
Dashboard/
├── package.json
├── electron.config.js
├── src/
│   ├── main/                  # Electron main process
│   │   ├── index.js
│   │   ├── ipc.js
│   │   └── services/
│   │       ├── storage.js
│   │       ├── reminders.js
│   │       ├── deadliny.js
│   │       ├── notes.js
│   │       ├── calendar.js
│   │       └── migration.js
│   └── renderer/              # Frontend
│       ├── index.html
│       ├── css/
│       ├── js/
│       │   ├── app.js
│       │   ├── views/
│       │   │   ├── dashboard.js
│       │   │   ├── reminders.js
│       │   │   ├── deadliny.js
│       │   │   └── notes.js
│       │   └── components/
│       └── vendor/sortable.min.js
├── tests/
│   ├── unit/
│   ├── migration/
│   └── e2e/
└── docs/
    └── superpowers/specs/    # tento spec
```

### 6.2 Build a distribuce

- `npm run dev` — Electron dev mode s hot reload
- `npm run build` — `electron-builder` → `.app` bundle do `dist/`
- Jiří dostane `Cowork Dashboard.app`, přesune do `/Applications/`
- Login Items: System Settings → General → Login Items → přidá appku ručně

### 6.3 První spuštění (onboarding)

1. App ready, zkontroluje `Dashboard/data/`
2. Pokud neexistuje + `_DNES.md` existuje → MigrationService.run()
3. Pokud `data/` existuje → load
4. Modal "Připojit Google Calendar?" (skip = vypnuté, lze později)
5. Default view = Dashboard

---

## 7. Co je mimo scope (YAGNI)

- Sync mezi víc Macy (Google Drive už zajišťuje, dashboard read/write je single-instance)
- Push notifikace (vynecháno explicitně)
- Mobile app
- Spolupráce / sdílení s jinými lidmi
- Tagy a fulltext search napříč Cowork OS (jen v Poznámkách)
- Integrace s Apple Notes (řeší se samostatně mimo tento projekt)
- Integrace s Obsidian pluginy (Tasks/Dataview) — dashboard je nezávislý
- Týmové features
- Themes / dark mode (default = light, dark přidám pokud bude chtít)

---

## 8. Otevřené body k iteraci

Tyto body **nejsou** v scope MVP, ale stojí za to si je poznamenat:

1. **Push notifikace** — kdyby chtěl, přidat `node-notifier` + cron uvnitř main procesu
2. **Calendar write** — push deadlinů jako eventy do Google Calendar
3. **Týdenní review modul** — automatický skript co projde MEMORY.md a navrhne `(stale)` taggy (rozšíření existujícího Cowork OS rituálu)
4. **Inbox capture z mobilu** — webhook endpoint pro iOS Shortcut
5. **Web verze na doméně (kamarádův hosting)** — Electron app refactor: oddělit Node backend a vystavit HTTP API + statický frontend, deploy na server. Lokální data soubory přesunout do databáze (SQLite/Postgres) nebo zachovat fs s sync wrapper. Vyžaduje auth vrstvu a HTTPS. **Architektura už počítá** — main proces a renderer jsou oddělené přes IPC, takže nahradit IPC za HTTP fetch je realistický refactor (ne kompletní přepis)

---

## 9. Akceptační kritéria pro MVP

Dashboard MVP je hotový když:

1. ✅ Spustím `Cowork Dashboard.app` z docku → vidím Dashboard view do 2 sekund
2. ✅ Můžu přidat reminder se title, area, deadlinem → objeví se v To Do sloupci
3. ✅ Můžu reminder přetáhnout do Doing → změna se uloží do `reminders.json`
4. ✅ Můžu reminder smazat (detail modal → Delete)
5. ✅ Dashboard view ukazuje urgent banner pro deadliny dnes/zítra
6. ✅ Můžu napsat quick poznámku v sidebaru, Enter → uloží se do `notes/<timestamp>.md` jako `area=Bez oblasti`
7. ✅ Můžu otevřít plný editor poznámek, napsat poznámku s area dropdownem a uložit
8. ✅ Auto-detection area funguje pro klíčové slovo z `areaKeywords` (např. "Massivbau" → RWTH) a wikilinky/hashtagy
9. ✅ Poznámky se zobrazují grupované po area (default tab), lze přepnout na chronologické
10. ✅ Google Calendar OAuth flow funguje a ukazuje dnešní eventy (pokud připojeno)
11. ✅ První spuštění migruje `_DNES.md` → reminders + deadliny, archivuje původní
12. ✅ Když dashboard ukončím a otevřu znova, data jsou tam
13. ✅ Cowork OS markdown soubory (MEMORY.md, MAPA.md) jsou nedotčené

---

_Konec spec dokumentu. Po schválení následuje implementační plán._
