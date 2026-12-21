# OpenUI integration

VaaniFlow uses the official OpenUI Lang React renderer and built-in component library.

- `@openuidev/react-lang` parses and renders OpenUI Lang responses.
- `@openuidev/react-ui` supplies the shared built-in component library and styles.
- The ADK orchestrator is instructed to return OpenUI Lang 1.0 with `root = Stack(...)` as the entry point.
- The voice assistant renders valid OpenUI programs with `<Renderer />` and preserves ordinary text for welcome messages and non-OpenUI fallback responses.

Run `npm install` (not `npm ci` until the lockfile has been regenerated), then `npm run build` from `frontend/` to regenerate the OpenUI prompt artifact and build the UI.

The existing order/payment confirmation workflow remains authoritative; generated UI must not bypass the backend confirmation endpoints.
