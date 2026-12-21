# Starters Challenge Firebase environments

The two environments use the same Firestore document structure. Local development connects Auth, Firestore, and Functions to emulators. Production connects all three services to the `starters-challenge` Firebase project.

## Run on the iOS simulator

Start Firebase in the first terminal from the repository root.

```sh
npm run build:functions
npm run emulate
```

In a second terminal, pull the production slates and start Expo.

```sh
npm run sync:slates
npm start
```

Press `i` in Expo. Use `npm run ios` if the simulator needs its first native build.

The sync command reads through `~/starters-challenge.json` by default. Set `GOOGLE_APPLICATION_CREDENTIALS` to use a different service account key for the same project. It writes only `AVAILABLE_SLATES` and `SLATES` to loopback Firestore at `127.0.0.1:8080`. It updates documents with matching IDs, leaves local-only documents in place, and preserves dates and statuses. It never copies user profiles, drafts, or coins. Use `npm run sync:slates -- --dry-run` to check production counts without writing to the emulator.

If production has no slates, run `npm run script:mock-slate --workspace=functions` to populate a disposable local database. That script replaces existing local slate documents.

## Use production

Expo development defaults to `local`. Release builds default to `prod`. To test production with a development build, run `EXPO_PUBLIC_APP_ENV=prod npm start` and reload the app. Copy `.env.example` to `.env.local` if you need to set the public Firebase Web app configuration on another machine. On your release builder, set the same three client configuration variables. Keep the service account files out of Expo environment variables and Git.

## Publish slates from Sports Lab

Two scheduled Functions in `starters-challenge` publish and settle Sports Lab contests. Both use the configured `SPORTS_LAB_RUNTIME_SERVICE_ACCOUNT` identity. Its default is `sportslab-slates@starters-challenge.iam.gserviceaccount.com`. Grant that identity Firestore Viewer (`roles/datastore.viewer`) in `sportslab-e9454` and Firestore User (`roles/datastore.user`) in `starters-challenge`. Create the runtime account and configure IAM before deploying. The deployer must be able to act as that account, deploy Functions, and manage their Cloud Scheduler jobs.

- `publishSportsLabSlatesScheduled` checks today's and tomorrow's Eastern dates every 30 minutes. It creates up to one free six-round slate per sport and date under stable IDs in `AVAILABLE_SLATES`. It waits for a complete pregame slate and keeps the published player pool fixed so drafts never shift underneath players.
- `settleSportsLabSlatesScheduled` runs every 15 minutes. Registration and picks lock five minutes before the first game. Once all games are marked played and their box scores are present, the job scores each round on its stated metric and writes both players' results to History. Tied rounds award neither player a round win. A tied overall result is a draw. If final data is missing 48 hours after the last scheduled start, the contest is canceled.
- NBA uses individual box-score stats. NFL uses QB, RB, WR, and TE rounds and resolves projection names to stable roster IDs. NHL uses skaters. Each human pick has a 60-second clock. After five minutes in the public lobby, the maintenance job can match an unmatched entry with an opponent from the dedicated system profile pool. The system waits 5–22 seconds on each turn and usually favors stronger projected players. Expired human turns use the highest-ranked available player. Cloud Tasks schedules each pick, and the minute-by-minute maintenance job retries overdue drafts. Drafts against system opponents appear in History and do not change the ranked head-to-head record. Free Sports Lab contests have no paid draft advantages.

Use Node.js 22 for the Functions build and deployment. The Sports Lab jobs do not use an API-Sports key. The older API-Sports slate schedules skip publishing by default when their updated code is deployed. The optional legacy CLI requires a server-side `API_SPORTS_KEY` environment variable. Bind that name to a Secret Manager secret before re-enabling the legacy cloud jobs. Existing legacy producer jobs should be paused at cutover if they use an older deployed version. Publish the Firestore rules along with the app backend before enabling the guest lobby. Review and deploy the changed joining and drafting Functions along with the publisher and settlement jobs.

To try the feed locally with your Sports Lab service account at `~/sports-lab.json`:

```sh
npm run sports:slates -- preview
npm run sports:slates -- publish
npm run sports:slates -- settle
```

You can pass an Eastern date in `YYYY-MM-DD` format to preview or publish. Publishing and settlement commands only write to a loopback Firestore emulator. Set `SPORTS_LAB_CREDENTIALS` to override the source key path locally. The deployed functions use Google-managed credentials.


Run `npm run script:seed-system --workspace=functions` to seed dedicated profiles in a local emulator. The production maintenance schedule initializes them automatically under the server-only `SYSTEM_DRAFT_USERS` collection. The older `script:seed` remains a source of mock local player profiles.
