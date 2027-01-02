# Everyday on your own server

One small program (Node, no dependencies) that keeps your data in a SQLite file, syncs your devices and serves the web
app. It replaces the GitHub repository `everyday-data`. Ricette and Palestra can keep their data here too, see below.

## On a NAS that already runs Tailscale

No Tailscale key is needed: the NAS's own Tailscale gives the address.

1. **On the NAS:** open the Docker app, **Project → Create**, name it `everyday`, paste
   [docker-compose.own-tailscale.yml](docker-compose.own-tailscale.yml) and start it. At home, `http://<the NAS>:8787` opens it in a browser.
   The phone app needs an **https** address, which is what the next two steps give.
2. In Tailscale's admin console, under **DNS**, turn on **MagicDNS** and **HTTPS Certificates**.
3. In the NAS's terminal (SSH), first `tailscale serve status`. If it shows nothing, `tailscale serve --bg 8787`. The address is then
   `https://<the NAS's name in Tailscale>.<your tailnet>.ts.net`, and it stays after a restart.
   - Something is served there already: `tailscale serve --bg --https=8443 8787`, and the address ends in `:8443`.
   - Tailscale runs in a container: put `docker exec <its name>` in front. If that container doesn't use the host's network, give it the
     NAS's home address instead of the port: `tailscale serve --bg http://192.168.x.x:8787`.
4. Go on from step 3 (Access key) below, with this address; step 4 isn't needed.

## On a NAS with Docker, with a Tailscale of its own

Written for UGREEN's UGOS Pro; any NAS or computer with Docker Compose works the same way. The phone app and the web
version need an **https** address: Tailscale gives the NAS one that only your own devices can open, with no ports opened
on the router.

1. **Tailscale:** make a free account at [tailscale.com](https://tailscale.com) and install its app on your phone and
   computers. In the admin console, under **DNS**, turn on **MagicDNS** and **HTTPS Certificates**. Under
   **Settings → Keys**, generate an **auth key** and copy it.
2. **On the NAS:** open the Docker app (from the App Center if it isn't there), **Project → Create**, name it `everyday`
   and paste [docker-compose.yml](docker-compose.yml). Put the auth key in place of `PUT-YOUR-TAILSCALE-KEY-HERE` and start it.
3. **Access key:** open the log of the `everyday` container. At the first start it shows `Your access key`: copy it. It is
   shown only that once (a new one: `docker exec everyday node /app/now/server/server.mjs user key me`).
4. **In Tailscale's admin console → Machines**, the NAS appears as `everyday`. Its address is
   `https://everyday.<your tailnet>.ts.net`. In its **⋯** menu choose **Disable key expiry**, or it drops out after 180 days.
5. **On each device** that has Everyday: **Settings → Advanced → Sync → Your own server**, type the address and the
   access key, **Move my data here**. It first does a last sync with GitHub, then brings over every month and the archive.
   Do all your devices, one after the other: one still on GitHub doesn't see what the others do on the server.
6. **The web version** is that same address in a browser. It's a new site for the browser, so it asks for the access key once;
   Ricette, Palestra and the Google Calendar keys are typed again there too.

Your GitHub repository isn't touched and stays as a copy from the day you moved.

**Updates:** the phone app updates by itself. The server and its web version take the latest version when the `everyday`
container restarts.

**With a domain of your own instead:** leave out the `tailscale` service and point your https reverse proxy at port 8787.
Let it pass `/api/live` without buffering or a timeout under 30 seconds.

## What happens to your data

- Every device has all of it and works without the server. An edit is saved on the device together with a note to send it,
  and the note goes only when the server answers that it is on its disk. Sent twice, it counts once.
- Two devices changed the same task: different fields both stay. The same field: the newest change wins, and the other
  version is kept: `docker exec everyday node /app/now/server/server.mjs conflicts`. Deleted on one and changed on the
  other: whichever was last.
- Every version of every record is kept: `… server.mjs history me tasks <id>`.
- A copy a day goes to `data/backups` (the last 30). To go back to one: stop the project, put the copy in place of
  `data/me.db`, delete `data/me.db-wal` and `data/me.db-shm`, start. Devices notice and send what the copy doesn't have.
  Those copies are on the same disks: include the folder in the NAS's own backup to another place.
- While the phone app is closed nothing is sent: what was waiting goes when you open it again.

## Ricette and Palestra (v141)

Each app has its own data and its own key on the same server:
`docker exec everyday node /app/now/server/server.mjs user add ricette` (or `palestra`) prints the key, once. Move the app
itself first, on all its devices; then, in Everyday on each device, **Settings → Advanced → Ricette** (or **Palestra**):
the same address, and that app's key. On the phone, once those apps have their own part (v142), one tap is enough.

Ricette's photos and books are plain files in `data/ricette-files`. What is deleted or replaced there stays in `.trash` for 30 days.
The daily copies hold the records only, not these files: include the whole `data` folder in the NAS's own backup.

**More people:** `docker exec everyday node /app/now/server/server.mjs user add anna` gives Anna a key and a separate set of data.

## Without Docker

Node 22.13 or newer: `node server/server.mjs`. `PORT` (8787), `HOST` and `EVERYDAY_DATA` (the folder for the data) can be set.
Tests: `npm test` in this folder.
