# New Lab Block — private site tour

A small static website for the lab: the **5th floor plan**, the **site
snapshots**, and — the main event — **interactive 3D walkthroughs** of our
rooms captured with PolyCam.

The site is password protected and published with GitHub Pages.

**Live site:** <https://wingkinlui.github.io/newlabblock/>

> **New to the project?** [GUIDE.md](GUIDE.md) explains how everything works —
> the Python build pipeline, how HTML/CSS/JavaScript fit together, how a 3D
> model is displayed in a web page, and how it all gets published.

> **Note on the repository being public.** GitHub's free plan does not support
> Pages for private repositories, so the repository has to be public. The
> *content* is still protected: the 3D models, the photos and the collision
> grids are stored as AES-256-GCM ciphertext and cannot be read without the
> site password. See [Password protection](#password-protection) for the
> details, and for what to do if the repository is ever switched to private.

| Page | What it shows |
| --- | --- |
| `index.html` | Overview: room cards, photo galleries, quick statistics |
| `3d.html` | First-person 3D viewer with WASD/mouse roaming and distance measuring |
| `floorplan.html` | The 5th floor plan (click to zoom) |
| `snapshots.html` | Photo gallery of the site visit |

## The 3D viewer

* **Move** with `W` `A` `S` `D` (or the arrow keys), hold `Shift` to run.
* **Look** with the mouse — drag to look, or double-click the canvas to lock
  the pointer for a proper first-person feel (`Esc` releases it again).
* **Measure** — press `M`, then click points on the model. Each segment and
  the total are shown in metres. Press `Esc` or `M` again to leave measure mode.
* **Fly** — press `F` (or use the *Fly* button) to switch to a free-flying
  drone camera that passes through everything, walls included. Use `Space`
  and `Q` to go up and down; `W` follows the direction you are looking in, so
  looking up moves you up. Press `F` again to go back to walking.
* **Clip / solid** — press `C` (or use the *Collision* button) to switch
  between walking through the furniture and being stopped by it.
* **Reset** the view with `R`.
* The minimap in the corner shows the walkable floor, your position and the
  direction you are facing.

The PolyCam captures are in real-world scale (one unit = one metre), so the
measurements are actual distances.

The **Lock** button in the header clears the unlock state and the stored
decryption key, so you can hand the screen over without leaving the site
open.

### Collision

You cannot walk out of the room: the walls and the boundary of the scanned
space always stop you. Everything *inside* the room is different — the lab is
still being built, and benches, crates and building materials would otherwise
block the way to half the benches.

The grid distinguishes three kinds of cell:

| Cell | Meaning | Blocks the camera? |
| --- | --- | --- |
| `1` | wall or the boundary of the captured space | always (except in flight mode) |
| `2` | open floor | no |
| `3` | furniture, benches, building materials | only in "solid objects" mode |

The classification is derived from the capture geometry: a wall reaches up
towards the ceiling, while a bench stops at bench height. Cells on the
perimeter of the floor region are treated as boundary, so the room is closed
off even where the geometry is low.

By default the camera **clips through objects** and only the walls stop it.
Press `C` or click the *Collision* button to make the furniture solid again.

### Flight mode

Some of the captures are too incomplete to walk around in - there are gaps in
the scan and parts of the lab that were not recorded at all. **Flight mode**
(`F`) switches the camera into a free-flying drone:

* it ignores the collision grid completely and passes through walls,
  furniture and everything else,
* it moves in three dimensions - `Space` and `Q` go up and down,
* `W`/`S` follow the direction the camera is looking in, so tilting the view
  up makes the camera climb,
* the position readout shows the height as well,
* switching back to walking puts the camera back on the floor of the room,
  at the nearest walkable spot.



## Password protection

GitHub Pages is a static host with no server-side authentication, so the
protection is built into the files themselves:

1. **The assets are encrypted.** The 3D models, the photos and the collision
   grids are stored as **AES-256-GCM ciphertext**. The key is derived from the
   password with PBKDF2-HMAC-SHA256 (600 000 iterations). Someone who
   downloads the files from the repository gets unreadable data — there is no
   readable GLB, JPEG or JSON in the published site.
2. **The password itself is never stored.** `assets/js/auth-config.js` holds a
   separate PBKDF2-HMAC-SHA256 hash (150 000 iterations) of the password.
   `assets/js/auth.js` derives the hash of what the visitor types and
   compares it.
3. **The browser decrypts on the fly.** `assets/js/crypto.js` derives the
   AES key after a successful unlock and decrypts each file in memory. The
   model is handed to Three.js as a blob URL; photos become object URLs.
4. **The key is kept safely.** The derived `CryptoKey` is stored in IndexedDB
   as a *non-extractable* key, so a reload does not ask for the password
   again while the raw key material never leaves the browser.
5. **The gate covers the pages too.** The HTML/CSS/JS is served normally
   (it has to be, so the browser can show the password form), but every page
   is blank until the password is accepted.

> **What this does and does not achieve:** the models and photos cannot be
> extracted from the published site without the password, and the page content
> is hidden until someone enters it. The remaining exposure is that the
> *page code* itself is public — an attacker can see how the gate works.
> That is inherent to a static host.
>
> **The repository has to be public.** GitHub's free plan does not support
> Pages for private repositories, so the repository is public. That is *not*
> a problem for your data: the models, photos and collision grids are stored
> as AES-256-GCM ciphertext, so a visitor who clones the repository gets
> unreadable files (verified: the published `.glb` starts with `57 90 4E B4`
> rather than the `glTF` magic bytes, and the photos are not JPEGs).
>
> **Do not make the repository private** unless you are prepared to lose the
> site: switching a repository to private *deletes* its GitHub Pages
> deployment, and switching it back to public does **not** bring the site
> back automatically. The Pages site has to be recreated:
>
> ```bash
> gh api repos/<owner>/<repo>/pages -X POST -f build_type=workflow
> gh workflow run pages.yml --repo <owner>/<repo>
> ```
>
> If the content ever has to stay truly private, host it somewhere with real
> server-side authentication (Cloudflare Access, Netlify password protection)
> or with a GitHub plan that supports Pages on private repositories.

### Changing the password

Both the verification hash and the encryption key are derived from the
password, so they have to be regenerated together — and the assets have to be
re-encrypted:

```bash
# 1. new verification hash
python tools/make_auth_config.py --password "new-password" --force

# 2. restore the plaintext assets and re-encrypt them
#    (rebuild them with tools/build_models.py + tools/build_assets.py,
#     or restore from work/plaintext_assets/)
python tools/encrypt_assets.py --password "new-password" --decrypt-check
```

## Rebuilding the assets

The published site is built from the raw captures with a small Python/Node
pipeline. The source assets live in `FloorPlan/`, `SnapShots/` and `3DSpace/`
and are deliberately **not** committed (they are ~40 MB).

```bash
# 1. one-off: create the build environment
conda create -n labblock python=3.12 pillow numpy cryptography
conda activate labblock

# 2. build the 3D models (texture resize -> Draco compression -> collision grid)
python tools/build_models.py

# 3. build the images and the manifest
python tools/build_assets.py

# 4. encrypt the assets with the site password
python tools/encrypt_assets.py --password "..." --decrypt-check

# 5. regenerate the password hash (only needed when the password changes)
python tools/make_auth_config.py --password "..." --force
```

`tools/build_models.py` needs Node for the Draco step:

```bash
cd site && npm install && cd ..
```

> The build order matters: `build_assets.py` and `build_models.py` write the
> **plaintext** assets, and `encrypt_assets.py` then encrypts them in place.
> Re-running the build scripts therefore un-encrypts the files, and
> `encrypt_assets.py` must always be the last step.

### What the pipeline does

| Step | Effect |
| --- | --- |
| Texture resize | PolyCam embeds 4096 px JPEGs; they are downscaled to 2048 px |
| Draco compression | Geometry is compressed (`gltf-pipeline`) |
| Collision grid | A 15 cm walkability grid is derived from the geometry |
| Image resize | Photos are downscaled to 2560 px and stripped of EXIF (GPS!) |
| Encryption | Models, photos and grids are encrypted with AES-256-GCM |

Results:

| Capture | Original | Published (compressed) | Published (encrypted) |
| --- | --- | --- | --- |
| Open Lab | 15.3 MB | 2.5 MB | 2.5 MB |
| Type C Lab | 7.5 MB | 0.9 MB | 0.9 MB |
| TF Office | 2.6 MB | 0.4 MB | 0.4 MB |
| 12 photos | ~40 MB | 6.1 MB | 6.1 MB |

## Local preview

```bash
cd site
python -m http.server 8099
# open http://127.0.0.1:8099
```

The Service Worker needs `http://localhost` or HTTPS, so use the server rather
than opening the files directly.

## Tests

```bash
cd site
node tools/test_site.mjs             # end-to-end: gate, pages, 3D viewer, measuring
node tools/test_collision.mjs        # the camera never leaves the walkable floor
node tools/test_clip_modes.mjs       # clipping and solid objects really differ
node tools/test_flight.mjs            # the drone camera passes through everything
node tools/test_visitor_journey.mjs  # a fresh visitor: encrypted files, unlock, browse
node tools/test_returning_visitor.mjs # a returning visitor (service worker active)
node tools/test_service_worker.mjs   # a new deployment reaches a returning visitor
node tools/test_subdir.mjs           # works from a sub-directory (project pages)
```

> The last two matter: the service worker caches the site, so a returning
> visitor can otherwise keep running an old build. `test_returning_visitor.mjs`
> and `test_service_worker.mjs` use a *persistent browser profile* to
> reproduce that situation.

## Credits

* [Three.js](https://threejs.org) — MIT licence, vendored under
  `assets/vendor/three/`.
* [three-mesh-bvh](https://github.com/gkjohnson/three-mesh-bvh) — MIT licence.
* [gltf-pipeline](https://github.com/donmccurdy/gltf-pipeline) — Apache 2.0.

## Deployment

`.github/workflows/pages.yml` publishes the `site/` folder to GitHub Pages on
every push to `main`. To deploy a change:

```bash
git add -A
git commit -m "..."
git push origin main
```

Then watch the run:

```bash
gh run list --repo wingkinlui/newlabblock
gh run watch --repo wingkinlui/newlabblock
```

### If the site goes down

The most likely cause is that the repository was switched to private: GitHub
deletes the Pages deployment, and switching back to public does not restore
it. One command fixes everything:

```bash
python tools/restore_pages.py
```

It recreates the Pages site and triggers a deployment. Use `--dry-run` first
if you just want to see what it would do.

> **Important:** if you re-run the asset build scripts, the published assets
> become plaintext again. Always finish with `tools/encrypt_assets.py` before
> committing, or the models and photos would be readable in the repository.

### Caching

The site is served through a Service Worker so that it keeps working offline.
It is **network first**: the files are always fetched from the server when
there is a connection, and the cache is only used when there is not.

> **When you change the site files, bump `CACHE` in `site/sw.js`.** The cache
> name is what tells the browser that a new build has been deployed - without
> it a returning visitor can keep running the previous version. The worker
> also shows a "a new version of the site is available" bar, but bumping the
> version is what makes sure everybody gets the new files.


