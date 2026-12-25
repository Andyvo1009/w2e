// Runs before the app's modules load. `.invalid` never resolves, so a missed fake cannot reach a server.
process.env.EXPO_PUBLIC_API_URL = 'https://api.invalid';
