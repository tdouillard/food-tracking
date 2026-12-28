const e=`# Changelog

One version per change that users can notice, newest first. A feature bumps the minor version (x.y.0), a fix bumps the
patch version (x.y.z). Documentation, CI and other internal changes have no version. The version at the top is the one
in \`package.json\`; the app shows it at the bottom of the settings page.

Versions before 2.3.0 were numbered afterwards from the commit history: the app did not show a version until then. The
numbers 1.0.0 and 2.0.0 were already set in \`package.json\` at their commits.

## 2.5.0 - 2026-12-28

### Minor Changes

- The What's new panel shows the changes in the app's language: English or French.

## 2.4.0 - 2026-12-28

### Minor Changes

- The version opens a What's new panel with the changes of each version.

### Patch Changes

- You stay signed in when the session is renewed, also with the app open in several tabs.
- Signing out signs out this browser only, not your other devices.

## 2.3.0 - 2026-12-27

### Minor Changes

- Settings: the app version is shown at the bottom of the page.

## 2.2.4 - 2026-12-10

### Patch Changes

- Food search: products that list their values only as prepared (pasta, powders...) get their nutrition values, and search results that come without nutrition details are completed. (\`0ad3b7e\`, \`9a954f9\`)

## 2.2.3 - 2026-12-09

### Patch Changes

- Dark mode: the saved theme is applied before the page appears, so there is no white flash when the app opens. (\`1ddbb7c\`)

## 2.2.2 - 2026-12-06

### Patch Changes

- Withings: the first import of weigh-ins no longer fails with a permission error, and it fetches the whole history. (\`f92a0b6\`, \`9f05b7b\`)
- Withings: a failed first import is retried on the next sync, and the number of imported weigh-ins is the real total. (\`f92a0b6\`, \`9f05b7b\`)

## 2.2.1 - 2026-12-06

### Patch Changes

- Withings: the callback answers Withings' reachability check, so an account can be linked. (\`2506538\`)

## 2.2.0 - 2026-12-06

### Minor Changes

- Signing out goes through the Hub's sign-out page, then the Hub sign-in, then back to the app. Access to the app is decided by the Hub. (\`e57e336\`)

## 2.1.1 - 2026-12-06

### Patch Changes

- Withings: the functions that need a signed-in user start again instead of failing at start-up. (\`1cf7696\`)

## 2.1.0 - 2026-12-06

### Minor Changes

- New look on the shared design system (Pebble), and sign-in through the Hub. (\`8238b26\`)
- Adding food happens in a sheet, for one meal of one day. (\`8238b26\`)
- Daily calorie and macro targets can be edited in Settings, next to the suggested values. (\`8238b26\`)
- Withings: connect an account to import your weigh-ins. (\`8238b26\`)

## 2.0.0 - 2026-12-06

### Major Changes

- The app is built around a weight-loss goal: a daily calorie target and protein, carbs and fat targets are worked out from your profile and the pace you choose. (\`d2335a3\`)
- Today shows the calories left, the macros, a short daily message and your streaks (days logged, and days on target). (\`d2335a3\`)
- Weight shows a smoothed trend, the pace in kg a week and the estimated date of your goal. (\`d2335a3\`)
- Progress shows 7 and 30 day calorie charts against your target, and 14 badges. (\`d2335a3\`)
- Sign in with a Hub account to sync your data between devices. Without an account the data stays on this device. (\`d2335a3\`)
- Data from the previous version is moved over on first start, and its JSON export can still be imported. (\`d2335a3\`)
- English and French. (\`d2335a3\`)

## 1.1.0 - 2025-09-26

### Minor Changes

- Meal history with a filter, and meals can be edited. (\`5b87e98\`)
- Dark colours when the device is set to dark mode. (\`5b87e98\`)

## 1.0.0 - 2025-09-25

### Major Changes

- The first version: track meals with Open Food Facts product search, statistics charts, data export and import, and an app that works offline once installed. (\`07ec071\`)
`;export{e as default};
