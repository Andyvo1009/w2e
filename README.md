# Walk & Earn Vietnam

- [apps/](apps/) contains the Expo mobile app.
- [backend/](backend/) is reserved for the Go backend.

## Run the mobile app

From the repository root, run:

```sh
cd apps
npm ci
npm start
```

See the [mobile app README](apps/README.md) for platform and development instructions.

## Run the mobile dev server with Docker

With Docker Compose 2.22 or later, run this from the repository root:

```sh
docker compose up --build --watch
```

Open [localhost:8081](http://localhost:8081) for the web app. Compose syncs changes to source and assets and rebuilds when dependencies or app configuration change.

To connect a physical device on the same network, substitute your computer's LAN IP for `192.168.1.10`:

```sh
EXPO_BIND_ADDRESS=0.0.0.0 EXPO_PACKAGER_PROXY_URL=http://192.168.1.10:8081 docker compose up --build --watch
```

On the device, open `exp://192.168.1.10:8081` in Expo Go. [Expo CLI networking options](https://docs.expo.dev/more/expo-cli/#server-url)
