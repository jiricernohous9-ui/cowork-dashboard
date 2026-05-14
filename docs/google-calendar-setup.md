# Google Calendar Setup

1. Otevři https://console.cloud.google.com/
2. Vytvoř nový projekt "Cowork Dashboard"
3. APIs & Services → Library → Google Calendar API → Enable
4. APIs & Services → Credentials → Create Credentials → OAuth client ID
5. Application type: Desktop app
6. Stáhni JSON, ulož jako `~/.config/cowork-dashboard/credentials.json`
7. V appce: Dashboard tab → ikona Calendar → "Připojit"
8. Otevře se prohlížeč pro autorizaci. Po souhlasu se vrátí kód, vlož ho do dialogu.
9. Token se uloží do `~/.config/cowork-dashboard/token.json`

Calendar je read-only. Eventy se cachují 5 minut.
