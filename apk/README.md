# Everyday for Android

Capacitor wrapper that bundles the web app (the repository root) inside an APK, so the app always starts,
even with no internet. Data is saved on the phone first and synced with GitHub when there is a connection.

Build (needs Node 24, a JDK and the Android SDK):

    cd apk
    npm install
    cp /path/to/keystore.properties .   # signing key; the same key must sign every version
    npm run apk                         # → android/app/build/outputs/apk/release/app-release.apk

`npm run apk` copies the web files into `www/`, syncs them into the Android project and builds.
The APK's version comes from APP_VERSION in js/core.js.

## Updates

The app updates itself (js/appupdate.js, WebVersions.java, WebBundle.java):

- **Web app changes** (almost every release): nothing to build. Once a version with a higher APP_VERSION is on
  `main` and GitHub Pages, installed apps download the files that changed, check them against their git hashes and
  open the new version from the update bar or at the next start. If it fails to start twice, the previous one comes back.
- **Android code changes** (anything under `apk/android`, plugins, permissions): raise `build` in `native.json`, build
  the APK, attach it to a GitHub release, and put its `url` (`https://github.com/nannolo45/everyday-app/releases/download/…`)
  and `sha256` in `native.json`. Installed apps then offer it; Android asks to confirm the install.
  Set `url` and `sha256` only once the release exists. They describe the APK, so filling them in doesn't change it.

## Reminders and widget

Android can't look inside the web app while it's closed, so js/phone.js gives it a small copy of the plan after every
change (Snapshot.java): the reminders of the next 14 days and the list of each day of the next 7.

- **Reminders.java**: one exact alarm at a time; Fatto works without opening the app, Inizia and Posticipa open it.
- **TodayWidget.java**: today's list, with ticks and a + that opens the app.
- What is tapped while the app is closed waits on the phone; the web app applies it (and syncs it) when it's next open.
- Reminders come either from here or from Google Calendar (`via` in config/reminders), never both.

## Ricette and Palestra on the same phone

Android keeps each app's data closed to the others. Each of the three apps leaves one file open to the other two: the
edits it hasn't got to the server yet (js/neighbours.js, which also describes the file). Everything else they share
comes from the server.

- **SharedProvider.java**: hands the file over, read only, and only to apps whose certificate the web app named.
- **SharedPlugin.java**: `publish` writes the file, `read` fetches another app's after checking its certificate.

Ricette and Palestra use the same two files with their own package on the first line, the `<provider>` and `<queries>`
of AndroidManifest.xml, and `registerPlugin(SharedPlugin.class)`. Certificates are in js/neighbours.js, so adding one
needs no new APK.
