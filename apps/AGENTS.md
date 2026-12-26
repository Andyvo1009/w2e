# Mobile development

`apps/` is the Expo project root. Follow the repository-wide [AGENTS.md](../AGENTS.md) for pilot scope, API contracts, privacy, and rewards rules. Prioritize mobile-first patterns, performance, and compatibility on iOS and Android.

## Expo documentation

Before changing an Expo, EAS, or React Native API, read the Expo major version in `apps/package.json` and fetch the matching SDK reference at `https://docs.expo.dev/versions/v<major>.0.0/`. The project currently uses SDK 58. For other Expo topics, follow the relevant page from the [Expo documentation index](https://docs.expo.dev/llms.txt).

## Commands

Use npm and the checked-in `apps/package-lock.json`. Run `make mobile` from the repository root to start Expo locally. Keep Docker Compose for infrastructure.

Run Expo commands from `apps/`. Use `npx expo install <package>` for SDK dependencies, `npx expo-doctor` to diagnose compatibility, and `npx expo install --fix` when correcting SDK dependency versions.

Run the same lint, type checks and tests as CI. Generate Expo Router types before typechecking a clean checkout.

```sh
npm ci
npm run lint
npx --no-install expo customize tsconfig.json
npx --no-install tsc --noEmit
npm test
```

Tests run with Jest, `jest-expo` and React Native Testing Library, on fake data only. Put them in a `__tests__` folder beside the code, named `<name>-test.ts` or `.tsx`. `src/testing/` has a fake API, a fake recorder and helpers to open a screen as a signed-in user. Every test starts at the same fixed time; do not depend on the computer's time zone.

Keep generated `expo-env.d.ts` and `.expo/` files out of Git.

### Build the app with the dev or local backend

Run these from the repository root. Each builds the app, installs it, and starts Expo.

| Command | Backend |
| --- | --- |
| `make ios-dev`, `make android-dev` | Dev: the deployed backend set as `EXPO_PUBLIC_API_URL` in `apps/.env.local` |
| `make ios-local`, `make android-local` | Local: the Go API on this computer |

For the local backend, start it first in its own terminal:

```sh
make infra-up && make migrate
JWT_SECRET=$(openssl rand -hex 32) GOOGLE_CLIENT_ID=<web client ID from apps/.env.local> make backend
```

- If port 8080 is taken, add `BACKEND_PORT=8090` to both `make backend` and the build command.
- For a physical phone, add `ARGS=--device`. With the local backend, also add `API_HOST=<this computer's LAN address>`.
- Stop any running Expo server before switching backends. The build commands refuse to start while its port is in use.
- `make mobile` restarts Expo without a build and uses the dev backend.

### Build with the keys in `.env.local`

Every local app build must use the keys in `apps/.env.local`: `IOS_BUNDLE_IDENTIFIER`, `ANDROID_PACKAGE`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`, and `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`. The build commands above stop if one is missing and ignore values set in the shell.

- Do not substitute placeholder keys, hardcode them in `app.json` or `app.config.js`, print them, or commit the file.
- Git worktrees do not include the file. Link it from the main checkout: `ln -s <main-checkout>/apps/.env.local apps/.env.local`.
- After changing a native key (any of the four except the web client ID), run `npx expo prebuild --clean` before building. Expo reuses existing `ios/` and `android/` folders with their old keys.

## Navigation & Routing

- Use **Expo Router** for navigation. Put screen routes and `_layout.tsx` files in `apps/src/app/`. Put components, hooks, and business logic elsewhere under `apps/src/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## API calls

- Put a feature's API calls in `src/features/<feature>/api.ts` and its request and response types in `dto.ts` beside it. Give every request body and response a named type there; do not write them inline or export them from `api.ts`.
- Reuse another feature's call instead of repeating it, for example `fetchBalance` from `features/wallet/api`.
- Call the API through `src/api/client.ts`: `api` acts as the signed-in user, and `publicAPI` is for calls without a session, such as signing in. Both have `get`, `post`, `put` and `delete`. Name the response DTO first and the request or query DTO second.
- The client attaches and refreshes the access token, retries once after a 401, builds query strings, and encodes path segments such as `['vouchers', id]`. Never pass tokens through features, hooks or screens, and never build these by hand.
- Only `src/api/client.ts` may call `fetch`, and only `api.ts` files may import `api` or `publicAPI`; lint enforces both.

## UI styles

- The approved app design is the Canva design "Walk & Earn Vietnam — Mobile UI" (design ID `DAHePtrpj4M`), shared with the team in Canva. Follow its screens for new UI; ask for exported pages if you cannot open it. Never commit Canva edit links.
- Use Canva page 25 as the design reference. Keep palette values in `src/styles/palette.json` and typography, spacing, radii, and sizes in `src/styles/tokens.ts`.
- Define every style in `src/styles/`; lint rejects `StyleSheet.create` anywhere else. Check `components.ts` (text, controls, navigation) and `screens.ts` (layout, cards, lists, progress bars) first. Put a style only one area uses in that area's file, such as `recording.ts`, and move it to a shared file once a second area needs it.
- Keep static style declarations out of screens and reuse a token when a design value repeats.

## Building with EAS

Use `npx eas-cli@latest <command>` from `apps/` for authorized cloud builds, submissions, and over-the-air updates. Check the project's EAS configuration and the [EAS documentation](https://docs.expo.dev/eas/index.md) before running a release command.

## Rules

- Use Continuous Native Generation. Configure native behavior in `apps/app.json` and config plugins. Let Expo generate `apps/ios/` and `apps/android/`.
- Use a development build for native modules unavailable in Expo Go. Run `npx expo run:ios` or `npx expo run:android` locally, or use the configured EAS development build profile.
- Check available skills and prefer SDK-compatible Expo modules when adding dependencies.
- Validate HealthKit and Health Connect separately on physical devices. Handle denied and revoked permissions, offline sync, and foreground resume. Keep GPS recording opt-in and outside the daily step-earning path.
