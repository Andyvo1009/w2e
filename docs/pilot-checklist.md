# Pilot checklist for phones

Run this on at least one physical iPhone and one physical Android phone with the build testers get.
Use test accounts. Record the date, phone, system version, app version and result.

Automated tests already cover duplicate and out-of-order syncs, simultaneous syncs, several devices,
insufficient points and two people redeeming the last code. The rows below need a real phone.

## Account

- [ ] Sign in with Google, and with email and Apple (iPhone) if they are on.
- [ ] Close and reopen the app: still signed in, also without a connection.
- [ ] Sign out and sign in as another account: nothing from the first account is shown.
- [ ] In **Cá nhân**, add each other sign-in method, then sign in with it: same account and points.
- [ ] Add a method that already has its own account: refused with an explanation, and nothing changes.
- [ ] Delete an account: signed out, and signing in again starts from zero.

## Steps and points

- [ ] Refuse health access: the app explains it and offers a way to turn it on.
- [ ] Allow it: the total matches Apple Health or Health Connect after a refresh.
- [ ] Take access away in the phone's settings and reopen the app.
- [ ] Walk 200 steps and refresh: steps and points go up once. Refresh again: no change.
- [ ] Add steps by hand in the health app: they earn nothing.
- [ ] Walk without a connection, then connect: the steps arrive on the right day.
- [ ] Open the app just after midnight in Vietnam: yesterday is complete and today starts from zero.
- [ ] Set the phone to another time zone: days still follow Vietnam time.
- [ ] Sync two phones with one account: the higher total counts, not the sum.

## Recording

- [ ] Record 15 minutes outside with the phone locked: distance and time are plausible and the route has no gaps.
- [ ] Pause, walk and resume: the paused part is not counted.
- [ ] Open another app and take a call while recording.
- [ ] Force-close the app while recording and reopen it: the session can be continued or finished.
- [ ] Refuse location, or allow only approximate location: the app explains it.
- [ ] Turn on low power mode, or battery saving on Android, and record again.
- [ ] Compare battery level before and after 30 minutes.
- [ ] Lock screen: numbers match the app, a tap opens the recording, and it disappears at the end.
- [ ] Haptics can be felt on start, pause, resume and finish, and never on their own while browsing.
- [ ] Share a route: start and finish are hidden in the picture.
- [ ] Turn on backup, sign in on another phone and open the session. Delete it: gone on both.
- [ ] Android: the map appears before, during and after a recording.

## Vouchers

- [ ] Redeem with enough points: one code, points taken once.
- [ ] Turn on airplane mode right after confirming, then retry: still one code, points taken once.
- [ ] Redeem without enough points, and over the limit per user: refused with a clear reason.
- [ ] Redeem the last code from two phones at once: exactly one succeeds.
- [ ] Show the code at a partner's shop and use it.

## Display

- [ ] Largest text size: nothing important is cut off.
- [ ] VoiceOver or TalkBack: sign in, sync and redeem.
- [ ] Reduced motion.

Afterwards, run [integrity-checks.sql](integrity-checks.sql) on the pilot database.
