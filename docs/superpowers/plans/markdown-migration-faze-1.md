# Markdown Migration — Fáze 1: Průzkum architektury + Migrátor JSON→MD

**Datum:** 2026-05-15  
**Status:** DRAFT — čeká na review před implementací  
**Autor:** Claude (orchestrátor)

---

## Shrnutí současné architektury

### Datová vrstva

Tři JSON soubory v `~/.config/cowork-dashboard/`, přistupované přes abstraktní `storage.js`:

| Soubor | Třída | Klíčová pole |
|--------|-------|--------------|
| `reminders.json` | `Reminders` | id, title, status (todo/doing/done), area, deadline, notes, completedAt |
| `deadliny.json` | `Deadliny` | id, title, date, area, priority (urgent/high/normal), gcalEventId |
| `notes.json` | `Notes` | — nepoužívá se, Notes píše přímo `.md` soubory |

**Zajímavé zjištění:** `Notes` třída **už funguje jako markdown storage** — každá poznámka je samostatný `.md` soubor s YAML frontmatter v `~/.config/cowork-dashboard/notes/`. Migrace notes je tedy přesun + sloučení do nové struktury, ne konverze z JSONu.

**Skutečná konverze JSON → MD se týká jen:**
1. `reminders.json` → markdown tasky
2. `deadliny.json` → markdown tasky s `>datum`

### IPC vrstva

`ipc.js` registruje handlery, `preload/index.js` je exponuje přes `contextBridge`. Renderer nikdy nevolá Node API přímo — vše jde přes `window.api.*`.

### Renderer vrstva

`state.js` drží centrální in-memory stav (reminders, deadliny, notes, config). Komponenty čtou ze state a volají IPC při mutacích. `subscribe()` triggers re-render views po změně.

### Testy

68 unit testů ve Vitest, testují services vrstvu (`Reminders`, `Deadliny`, `Notes`). Views nejsou testovány (DOM testy chybí). Testy mockují `storage` přes dependency injection.

---

## Nalezené nesrovnalosti se specifikací z promptu

Před implementací je nutné vyjasnit:

1. **Pole `text` vs `title`** — spec v promptu píše `deadline.text`, ale skutečný kód v `deadliny.js` používá `deadline.title`. Migrátor musí použít `title` (kód je source of truth).

2. **Pole `datum` vs `date`** — spec v promptu píše `deadline.datum` (česky), kód používá `deadline.date`. Opět: kód je source of truth.

3. **Notes nejsou v JSON** — prompt popisuje `notes.json`, ale Notes jsou už dávno markdown soubory. Migrátor pro notes tedy nečte JSON, ale přesouvá existující `.md` soubory.

---

## Architektonické rozhodnutí: Task ID strategie

Spec navrhuje dvě možnosti. Tady je doporučení s argumenty:

### Možnost A: Hash z `filePath + line text`

```
// ID = sha1(filePath + ":" + rawLineText)
- [ ] Statika cvičení 4 >2026-05-20 #RWTH ⚡urgent
// ID = sha1("daily/2026-05-15.md:- [ ] Statika cvičení 4 >2026-05-20 #RWTH ⚡urgent")
```

**Pro:** Žádný viditelný artefakt v souboru, čisté markdown  
**Proti:** ID se změní pokud uživatel edituje text tasku → drag&drop v Kanbanu přestane fungovat, GCal event se odpojí

### Možnost B: HTML comment na konci řádku ✅ DOPORUČUJI

```markdown
- [ ] Statika cvičení 4 >2026-05-20 #RWTH ⚡urgent <!-- id:rem-abc123 -->
- [ ] Vybrat téma diplomky >2026-06-01 <!-- id:ddl-xyz789 gcal:GCAL_EVENT_ID -->
```

**Pro:**
- ID je stabilní i po editaci textu
- Obsidian ignoruje HTML komentáře → kompatibilita zachována
- gcalEventId lze uložit do stejného komentáře (není potřeba sidecar soubor)
- Explicitní, debugovatelné

**Proti:** Mírné "znečištění" markdownu (ale neviditelné v Obsidian/renderu)

**Závěr:** HTML comment je správná volba. Alternativou by byl index v SQLite, ale ten je "derived" — při resetu indexu bychom ztratili mapování ID na GCal eventy.

**Format HTML komentáře:**
```
<!-- id:<original-id> [gcal:<gcalEventId>] -->
```
Příklady:
```markdown
- [ ] Udělat cvičení <!-- id:rem-lm8k2v-a3b4c5 -->
- [ ] Odevzdat diplomku >2026-09-15 <!-- id:ddl-lm8k2v-x9y8z7 gcal:abc123def456 -->
```

---

## Mapování JSON → Markdown (navrhované schema)

### Reminders

**Zdroj:** `reminders.json` — pole: `id`, `title`, `status`, `area`, `deadline`, `notes`, `completedAt`

| Status | Cílový soubor | Logika |
|--------|---------------|--------|
| `done` s `completedAt` | `daily/<completedAt-date>.md` | Completed v daný den |
| `done` bez `completedAt`, s `deadline` | `daily/<deadline>.md` | Best-effort |
| `done` bez čehokoli | `inbox.md` | Fallback |
| `todo`/`doing` s `deadline` | `daily/<deadline>.md` | Naplánováno na deadline den |
| `todo`/`doing` bez `deadline` | `inbox.md` | Nekategorizované |

**Formát řádku:**
```markdown
- [ ] <title> [#<area>] [>deadline] <!-- id:<id> -->
- [/] <title> [#<area>] <!-- id:<id> -->
- [x] <title> [#<area>] <!-- id:<id> -->
```

**Notes pole** (pokud neprázdné):
```markdown
- [x] Udělat cvičení #RWTH <!-- id:rem-abc -->
  - 📝 Poznámka k úkolu text here
```

**Sekce v cílovém souboru:** `## Tasks`

### Deadlines

**Zdroj:** `deadliny.json` — pole: `id`, `title`, `date`, `area`, `priority`, `gcalEventId`

| Podmínka | Cílový soubor |
|----------|---------------|
| Má `area` | `projects/<area>.md` |
| Nemá `area` | `inbox.md` |

**Formát řádku:**
```markdown
- [ ] <title> ><date> [#<area>] [⚡urgent|🔥high] <!-- id:<id> [gcal:<gcalEventId>] -->
```

Příklady:
```markdown
- [ ] Statika cvičení 5 >2026-05-22 #RWTH ⚡urgent <!-- id:ddl-lm8 gcal:abc -->
- [ ] Zaplatit pojištění >2026-06-01 #Invest <!-- id:ddl-lm9 -->
- [ ] Udělat fakturu >2026-05-30 <!-- id:ddl-lma -->
```

**Priority mapping:**
| JSON priority | Markdown symbol |
|---------------|-----------------|
| `urgent` | `⚡urgent` |
| `high` | `🔥high` |
| `normal` | *(nic)* |

**Sekce v cílovém souboru:** `## Open tasks`

### Notes (přesun, ne konverze)

**Zdroj:** `~/.config/cowork-dashboard/notes/*.md` — YAML frontmatter + body text

Každá note se přesune jako sekce do:
- `areas/<area>.md` → pokud má `area`
- `inbox.md` → pokud `area` je null/prázdná

**Formát v cílovém souboru:**
```markdown
## Notes

### <note-title> *(datum z frontmatter)*

<body text>

---
```

Původní frontmatter se zahodí (metadata jsou duplovaná v sekci). Pokud migrace proběhne vícekrát (idempotence), sekce se přidá jen pokud tam ještě není (identifikace dle title + data).

---

## Struktura cílových souborů

### `inbox.md`
```markdown
---
type: inbox
---

# Inbox

## Tasks

- [ ] Reminder bez deadlinu <!-- id:rem-xxx -->
- [ ] Deadline bez oblasti >2026-06-01 <!-- id:ddl-yyy -->

## Notes

### Název poznámky *2026-05-10*

Text poznámky...

---
```

### `daily/YYYY-MM-DD.md`
```markdown
---
date: YYYY-MM-DD
type: daily
---

# Středa 15. května 2026

## Tasks

- [ ] Cvičení 5 #RWTH >2026-05-15 <!-- id:rem-abc -->
- [x] Odeslat fakturu #Projekty <!-- id:rem-def -->
```

### `projects/<area>.md`
```markdown
---
type: project
area: RWTH
---

# RWTH

## Open tasks

- [ ] Massivbau 4 cvičení 5 >2026-05-22 ⚡urgent <!-- id:ddl-abc gcal:xyz -->
- [ ] Statika zkouška >2026-07-15 🔥high <!-- id:ddl-def -->
```

### `areas/<area>.md`
```markdown
---
type: area
area: RWTH
---

# RWTH — přehled

## Notes

### Kontakt na školitele *2026-05-10*

Text poznámky...

---
```

---

## Design migračního skriptu

**Soubor:** `src/main/migration/json-to-markdown.js`  
**Spuštění:** `npm run migrate`  
**Typ:** Standalone Node.js skript (není součástí Electron procesu)

```
json-to-markdown.js
  ├── loadSourceData()         // Načte 3 JSON soubory + notes/*.md
  ├── resolveTargetDir()       // Čte config.json pro cílovou cestu
  ├── buildFileMap()           // Vytvoří Map<filePath, FileContent>
  │     ├── processReminders()
  │     ├── processDeadlines()
  │     └── processNotes()
  ├── writeFiles()             // Zapíše soubory, idempotentně
  └── printSummary()           // Přehled co bylo migrováno
```

**Idempotence:** před zápisem každé položky zkontroluje, zda HTML comment s daným ID v cílovém souboru už existuje. Pokud ano, přeskočí. Tím lze skript spustit vícekrát bezpečně.

**Cílová cesta:** primárně z `config.json` klíč `vaultPath`. Fallback: `~/Cowork OS/`.

---

## Co skript NEDĚLÁ (out of scope pro Fázi 1)

- ❌ Nezapisuje zpět do stávajících JSONů
- ❌ Nespouští file watcher
- ❌ Nebuduje SQLite index
- ❌ Nemodifikuje žádný existující view
- ❌ Nemazáže původní JSON soubory (bezpečnostní opatření — uživatel maže ručně po ověření)

---

## Testovací plán

**Soubor:** `tests/unit/migration.test.js`

```
describe('processReminders')
  ✓ todo reminder bez deadlinu → inbox.md ## Tasks
  ✓ todo reminder s deadlinem → daily/<deadline>.md ## Tasks
  ✓ doing reminder → correct [/] syntax
  ✓ done reminder s completedAt → daily/<completedAt-date>.md
  ✓ done reminder bez completedAt bez deadlinu → inbox.md
  ✓ reminder s notes → sub-bullet 📝
  ✓ reminder s area → #<area> tag
  ✓ ID zachován v HTML comment
  ✓ idempotence: druhé spuštění nepřidá duplikát

describe('processDeadlines')
  ✓ deadline s area → projects/<area>.md ## Open tasks
  ✓ deadline bez area → inbox.md ## Tasks
  ✓ urgent priority → ⚡urgent symbol
  ✓ high priority → 🔥high symbol
  ✓ normal priority → žádný symbol
  ✓ gcalEventId uložen v HTML comment
  ✓ idempotence

describe('processNotes')
  ✓ note s area → areas/<area>.md ## Notes sekce
  ✓ note bez area → inbox.md ## Notes sekce
  ✓ frontmatter stripped, body zachován
  ✓ idempotence (title + datum jako klíč)

describe('buildFileMap')
  ✓ fixture: 3 reminders, 2 deadliny, 1 note → correct file structure
  ✓ czech date formatting v daily note headingu
```

---

## Otevřené otázky pro review

1. **Cílová složka pro notes:** Navrhuji `areas/<area>.md` jako sekce. Alternativa: `areas/<area>/notes/<slug>.md` jako individuální soubory. Co preferuješ?

2. **Done reminders bez data:** Navrhuji fallback na `inbox.md`. Alternativa: fallback na `daily/<today>.md`. Co dává větší smysl?

3. **config.json `vaultPath`:** Přidám nový klíč `vaultPath` do config-defaults.js. Default: `~/Cowork OS`. Souhlasíš?

4. **npm run migrate script:** Má skript být interaktivní (potvrdit před zápisem) nebo tichý (jen zapíše a zobrazí summary)?

---

## Fáze 2 preview (jen přehled, neimplementuje se teď)

Fáze 1 produkuje správné markdown soubory. Fáze 2 pak postaví parser, který je přečte zpět. Klíčový invariant Fáze 1→2: **každý řádek s HTML comment ID musí být parsovatelný Fází 2 zpět na původní datový model** bez ztráty dat.

---

## Závěr

Fáze 1 je relativně izolovaná — vytvoří nový adresář souborů, nic nerozbije. Největší riziko je design task ID strategie (HTML comment) a idempotence logika. Obojí pokrývají testy.

**Odhadovaný rozsah implementace:** 1 skript (~150 řádků) + 1 test soubor (~100 řádků).

**Čeká na review. Neimplementuji dokud nepotvrdíš.**
