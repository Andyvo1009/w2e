// Where a build uploads its source maps, or null when a part is missing. Then nothing of Sentry's
// build tools is used, so the build works as if they were not there.
const { SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT } = process.env;

// The upload reads the token from the environment itself. It must not go into the app's config.
module.exports = SENTRY_AUTH_TOKEN && SENTRY_ORG && SENTRY_PROJECT
  ? { organization: SENTRY_ORG, project: SENTRY_PROJECT }
  : null;
