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
