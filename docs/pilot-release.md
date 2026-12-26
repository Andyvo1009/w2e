# Pilot release guide

How to release Dibo to the closed beta in Ho Chi Minh City, undo a bad release, restore the
data and handle feedback. Test on phones with [pilot-checklist.md](pilot-checklist.md).

## Before inviting testers

- [ ] Approve the privacy policy and terms, which are still drafts, and name who runs Dibo.
- [ ] Set a public support address: `SUPPORT_EMAIL` on the API and `EXPO_PUBLIC_SUPPORT_EMAIL` in the app build.
- [ ] Turn on automatic backups where the production database runs, and restore one as described below.
- [ ] Give each operator access and check they can sign in at `/admin`.
- [ ] Add partners, campaigns and codes at `/admin`. Set a limit per user, the cost per code and an end date on each campaign, also on ones created before limits existed.
- [ ] Redeem one real code at each partner's shop.
- [ ] Decide what happens to unused points and vouchers when the pilot ends, and tell testers.

## Releasing the API

Each merge to `main` deploys by itself, as described under Deployment in the [README](../README.md).
After every merge, check that:

1. Backend CI passes on `main`, not only on the pull request.
2. The Railway deployment succeeded. If it did not, the previous version keeps running.
3. `/health` answers, and sign-in, step sync and the voucher list work in the app.

## Releasing the app

Merging does not change installed apps. Build a new version when the app changes, with a higher
build number, and send it through TestFlight and Google Play internal testing. The release build needs:

| Setting | Needed for |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | The production API |
| `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID` | Google sign-in |
| `EXPO_PUBLIC_SUPPORT_EMAIL` | Contacting support |
| `EXPO_PUBLIC_EMAIL_SIGN_IN` | Email sign-in, only when the API can send email |
| `EXPO_PUBLIC_APPLE_SIGN_IN` | Apple sign-in, only after its setup in the README |
| `IOS_BUNDLE_IDENTIFIER`, `ANDROID_PACKAGE` | The app's identity in each store |
| `GOOGLE_MAPS_ANDROID_API_KEY` | Maps on Android |
| `EXPO_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | Crash reports, only after their setup in the README |

Both stores ask about health and location data. Answer from the privacy policy: steps are read only
after consent, location is used only while recording, and neither is used for advertising. Google Play
also needs the Health Connect and foreground location declarations.

Android sign-in fails when the Google OAuth client does not have the certificate of the build that
testers install. With Play App Signing, that is Google's certificate, not the upload one.

The iOS app has a second target for the lock screen, with its own bundle ID and an app group. Register
both before the first build, as described under *Recording on the lock screen* in the README.

## Undoing a bad release

**API:** release the last good commit again.

```sh
railway redeploy -s <service> -e production --commit <sha>
```

Then revert the pull request on `main`, because the next merge releases `main` again.

Migrations are not undone. The older version starts against the newer database, since each migration
must work with the code that was live before it. If a migration itself is wrong, add a new one that corrects it.

**App:** an installed version cannot be taken back. Stop the rollout in the store, fix the problem and
send a new build. Keep the API working with every version testers still have.

**One campaign:** turn it off at `/admin`. Codes already redeemed stay valid.

## Restoring the database

Use the provider's own point-in-time restore if there is one. Otherwise:

```sh
# Backup. The file holds personal data: keep it encrypted and delete it when done.
pg_dump --format=custom --no-owner --no-privileges -f dibo.dump "$DATABASE_URL"

# Restore into a new, empty database that has PostGIS available. Never over the live one.
pg_restore --exit-on-error --no-owner --no-privileges -d "$RESTORE_URL" dibo.dump
psql "$RESTORE_URL" -f docs/integrity-checks.sql
```

Use PostgreSQL 17 tools or newer. Every check must show `0`. To switch over, stop the API, point
`DATABASE_URL` to the restored database and deploy.

A restore loses what happened after the backup:

- Steps from the last 7 days sync again by themselves, with their points.
- Redemptions are lost and their codes look unused. **Before turning campaigns back on**, compare with the
  partners and remove used codes, or a second person could get one.
- Deleted accounts come back. Delete them again.

## Checking the data

Run [integrity-checks.sql](integrity-checks.sql) each day of the pilot and after each restore. It only
reads, and prints counts without personal data. If a count is not `0`, turn off the campaigns involved and
investigate. Correct points with a new ledger entry, never by editing old ones.

## Support and feedback

Reply to each tester within one working day. Record problems as GitHub issues without names, emails,
voucher codes, step counts or locations.

| Level | Examples | Response |
| --- | --- | --- |
| Urgent | Wrong points, a code given twice, someone sees another person's data, nobody can sign in | Stop the affected part now and fix it the same day |
| High | One person cannot sync or redeem, a crash while recording | Within two working days |
| Normal | Wording, layout, ideas | Review weekly |

Ask for the app version, the phone model, what they did and what they saw. To help with points or
vouchers, find the user at `/admin`. Never ask for a password or verification code.

If personal data may have leaked, stop the affected part, keep the logs, and tell the person responsible
for Dibo at once. They decide who has to be informed and by when.

Ask testers after the first week: did the steps match the phone, was earning clear, did a redemption
work at the shop, and what nearly made them stop?
