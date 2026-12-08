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
