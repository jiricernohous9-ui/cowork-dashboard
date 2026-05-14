# Cowork Dashboard

Desktop aplikace pro Cowork OS — kanban reminders, deadliny, poznámky s auto-tříděním.

## Dev

```bash
npm install
npm run dev
```

## Test

```bash
npm test
```

## Instalace

1. `npm install && npm run build:mac`
2. `cp -R "dist/mac-arm64/Cowork Dashboard.app" /Applications/`
3. `xattr -cr "/Applications/Cowork Dashboard.app"` (pokud Gatekeeper protestuje)
4. Login Items: System Settings → General → Login Items → +

## Google Calendar

Volitelné. Viz [docs/google-calendar-setup.md](docs/google-calendar-setup.md).

Spec: [docs/superpowers/specs/2026-05-14-cowork-dashboard-design.md](docs/superpowers/specs/2026-05-14-cowork-dashboard-design.md)
Plan: [docs/superpowers/plans/2026-05-14-cowork-dashboard-implementation.md](docs/superpowers/plans/2026-05-14-cowork-dashboard-implementation.md)
