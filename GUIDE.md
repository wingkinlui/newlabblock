# How this project works

A guide for someone who knows Python. It explains what the pieces are, how
they fit together, and why some things are done the way they are.

## The short version

```
3DSpace/*.glb  ──┐
FloorPlan/*.jpeg├──►  tools/*.py  ──►  site/assets/  ──►  GitHub  ──►  the web
SnapShots/*.jpeg┘   (build pipeline)    (encrypted)      (push)      (pages)
```

* **Python** does all the preparation: shrinking images, compressing the 3D
  models, working out where the walls are, and encrypting everything.
* **HTML + CSS + JavaScript** do the presenting: they run in the visitor's
  browser and show the pages.
* **GitHub** stores the result and serves it as a website for free.

The important idea: **Python never runs on the website.** The website is
just files. Python is the kitchen that prepares the food before it is
served.

---

## Part 1 — The pipeline: from raw capture to web-ready asset

Everything starts in `3DSpace/`, `FloorPlan/` and `SnapShots/`. These are
your original files and are **not** committed to the repository (too big).

### 1.1 The 3D models (`tools/build_models.py`)

A PolyCam capture is a `.glb` file. It is a binary container holding:

| Part | What it is | Size in our files |
| --- | --- | --- |
| geometry | triangles: positions, normals, texture coordinates | ~7 MB |
| textures | JPEG images of the walls and floor | ~9 MB |
| metadata | JSON describing how they fit together | tiny |

Two problems: it is **far too big** for a web page, and the textures are
**4096×4096** which is overkill for a screen.

`optimize_glb.py` rewrites the file, replacing each embedded 4096 px JPEG
with a 2048 px version. This is pure Python + Pillow:

```python
with Image.open(io.BytesIO(blob)) as im:
    scale = max_dim / max(w, h)
    im = im.resize((round(w * scale), round(h * scale)), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "JPEG", quality=82)       # re-encode it
```

Then `gltf-pipeline` (a Node program) applies **Draco** compression to the
geometry. Draco stores triangles in a form that decompresses to exactly the
same numbers, but takes much less space.

The result:

| Capture | Original | Published |
| --- | --- | --- |
| Open Lab | 15.3 MB | 2.5 MB |
| Type C Lab | 7.5 MB | 0.9 MB |
| TF Office | 2.6 MB | 0.4 MB |


### 1.2 The photos (`tools/build_assets.py`)

Your photos are 24 megapixels (5712×4284) and ~4 MB each. The script
resizes them to 2560 px and makes 640 px thumbnails:

```python
full = im.copy()
full.thumbnail((2560, 2560), Image.LANCZOS)
full.save(path, "JPEG", quality=82, optimize=True, progressive=True)
```

It also **strips the EXIF data**. Phone cameras store GPS coordinates in
EXIF, and those would end up on a public website. `ImageOps.exif_transpose`
rotates the image correctly while `im.save()` without an `exif=` argument
drops the metadata.

40 MB of photos became 6.1 MB.

### 1.3 Where the walls are (`tools/build_collision.py`)

This is the most interesting piece. For the viewer to stop you walking
through a wall, the computer needs to know where the walls are. We work
that out from the geometry itself.

The approach is a **rasterised grid**: imagine looking down at the room and
drawing a 15 cm grid over it. Every square gets a label.

The tricky part is telling a *wall* from a *bench*. The naive test —
"is there geometry between knee height and head height?" — marks everything
as solid, because the ceiling hangs over the entire room.

The fix is to measure the tallest thing in each column **excluding the
ceiling**:

```python
is_ceiling = np.abs(iy - ceil_y) < 0.30     # ignore the ceiling
top = np.full((nz, nx), -INF)
np.maximum.at(top, (body_iz, body_ix), body_y.astype(np.float32))
obh = top - floor_y                             # height above the floor
```

A wall reaches towards the ceiling, so `obh` is large. A bench stops at
bench height, so `obh` is small. Then:

```python
wall = has_floor & (tall | perimeter)
```

`perimeter` means "within one cell of the edge of the floor" — that catches
the room boundary even where the wall is low or missing from the scan.

The result is three kinds of cell: **wall**, **open floor** and **object**
(furniture). The viewer uses these to let you clip through benches but not
through walls.

### 1.4 Encryption (`tools/encrypt_assets.py`)

Because GitHub Pages cannot host a private repository on the free plan, the

---

## Part 2 — The website: HTML, CSS and JavaScript

### 2.1 What each language is for

**HTML** is the structure — the skeleton of the page:

```html
<h1>Welcome to our new lab building</h1>
<div class="card-grid" id="model-cards"></div>
```

**CSS** is the appearance — colours, spacing, layout:

```css
.card {
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}
```

**JavaScript** is the behaviour — reacting to clicks and keys, and drawing
the 3D model.

They are separate files on purpose, and that separation is what makes the
site work on GitHub Pages: the site is *static*, so there is no server-side
language at all. Python could not be used here even if we wanted to,
because GitHub Pages only serves files.

### 2.2 How the browser puts them together

When someone visits the page, the browser:

1. downloads `index.html`,
2. sees `<link rel="stylesheet" href="assets/css/style.css">` and downloads
   that too,
3. sees `<script type="module" src="...">` and downloads and runs it,
4. paints the result.

The HTML can even build the page itself from JavaScript — which is what
happens with the photo galleries: the page loads `manifest.json` (a list of
the photos) and creates a card for each one.

### 2.3 A small taste of the JavaScript

Here is a complete, tiny example of the pattern used throughout:

```javascript
// Tell the browser what to do when a key is pressed.
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM') this.toggleMeasure();
});

// Move the camera a little each frame.
update() {
  const forward = (this.keys.has('KeyW') ? 1 : 0)
                - (this.keys.has('KeyS') ? 1 : 0);

---

## Part 3 — Viewing a 3D model on a web page

This is the most interesting question, so here it is in detail.

### 3.1 What a `.glb` file contains

It is a binary container. The first 4 bytes are the magic number `glTF`;
after that is a JSON chunk (the scene graph: which mesh is where, which
material goes with it, where the texture images live) and a binary chunk
(the actual vertex and pixel data).

### 3.2 Three.js: the library that draws it

`GLTFLoader` reads the file and turns it into Three.js objects — meshes with
geometry and materials — and adds them to a *scene*. A `PerspectiveCamera`
inside that scene is what the visitor sees through.

```
GLTFLoader ──► scene ──► renderer ──► pixels on screen
                  ▲
             camera ─┘
```

The three pieces:

| Piece | Job |
| --- | --- |
| **Scene** | everything in the room |
| **Camera** | where you are and which way you look |
| **Renderer** | does the maths and draws the pixels |

### 3.3 The code that does it

```javascript
const loader = new GLTFLoader();
const draco = new DRACOLoader();
draco.setDecoderPath('assets/vendor/draco/');
loader.setDRACOLoader(draco);          // can read Draco-compressed geometry

const gltf = await loadDecryptedGLTF(loader, modelInfo.file);
this.model = gltf.scene;               // add the room to the scene
```

(`loadDecryptedGLTF` is our own helper - see 3.5 below. Without the
encryption it would just be `loader.loadAsync(modelInfo.file)`.)

Then, every frame:

```javascript
update() {
  // work out which way to move from the keys that are down
  // move the camera, but do not let it through a wall
  this.moveWithCollision(moveX, moveZ);

  this.camera.position.copy(this.position);
  this.camera.rotateY(this.yaw);
  this.camera.rotateX(this.pitch);

  this.renderer.render(this.scene, this.camera);   // draw it
}
```

That last line is the whole trick: **set up the camera, then render**. The
renderer works out which triangles are visible from that camera and paints
them. Repeat 60 times a second and it looks like movement.

### 3.4 The import map — how "three" is found

The loader lives in a file called `three.module.min.js`. Your own code says:

```javascript
import * as THREE from 'three';
```

That is not a real path. The `<script type="importmap">` in `3d.html` tells
the browser what it actually means:

```html
<script type="importmap">
{
  "imports": {
    "three": "./assets/vendor/three/three.module.min.js",
    "three/addons/": "./assets/vendor/three/",
    "three-mesh-bvh": "./assets/vendor/three-mesh-bvh.module.js"
  }
}
</script>
```

This is why the site works **offline** and needs no CDN: every library is a
file in the repository.

### 3.5 Why the model is encrypted but still displays

A `.glb` file is loaded with `fetch()`, so the browser can decrypt it
first:

```javascript
const plain = await fetchDecrypted(url);       // fetch + AES-GCM decrypt
const blobUrl = URL.createObjectURL(new Blob([plain]));

---

## Part 4 — Getting it onto the internet

### 4.1 Git

Git is a version-control system: it records the history of every file.

```bash
git add -A           # stage the changes
git commit -m "..."  # record a checkpoint
git push origin main # upload to GitHub
```

### 4.2 GitHub Pages

GitHub Pages serves the contents of a folder as a website. We use a
workflow file, `.github/workflows/pages.yml`:

```yaml
- name: Upload the site
  uses: actions/upload-pages-artifact@v3
  with:
    path: site        # this folder becomes the website

- name: Deploy
  id: deployment
  uses: actions/deploy-pages@v4
```

GitHub runs this automatically on every push to `main`: it packs the `site`
folder into an artifact and publishes it. The URL is then
`https://<user>.github.io/<repo>/`.

### 4.3 The Service Worker

`sw.js` lets the site work offline. It is a small program the browser runs
in the background. The important detail is that it is **network first**: it
tries the server and only falls back to its cache when there is no
connection. A cache-first worker would keep serving an old build after a
deploy.

### 4.4 The password gate

Since GitHub Pages has no server, the password check happens in the
browser:

1. `auth-config.js` holds a PBKDF2 hash of the password.
2. `auth.js` derives the hash of what was typed and compares it.
3. On success, `crypto.js` derives the AES key and decrypts the assets.
4. The key is stored in IndexedDB as a *non-extractable* key, so a reload
   does not ask for the password again.

---

## Part 5 — Rebuilding it yourself

```bash
# one-off setup
conda create -n labblock python=3.12 pillow numpy cryptography
conda activate labblock
cd site && npm install && cd ..       # for the Draco step

# the build (order matters!)
python tools/build_models.py           # models + collision grids
python tools/build_assets.py           # photos + manifest.json
python tools/encrypt_assets.py --password "..." --decrypt-check

# test locally
cd site && python -m http.server 8099

# publish
git add -A && git commit -m "..." && git push origin main
```

> **The order matters.** The build scripts write *plaintext* files, and the
> encryption step encrypts them in place. If you skip the last step, the
> models and photos would be readable in the public repository.

---

## Part 6 — How the pieces of code fit together

| File | Role | Lines |
| --- | --- | --- |
| `tools/build_models.py` | resize textures, Draco, build the wall grid | 82 |
| `tools/build_collision.py` | work out walls vs. furniture | 279 |
| `tools/build_assets.py` | resize photos, write `manifest.json` | 277 |
| `tools/optimize_glb.py` | re-encode the textures inside a `.glb` | 114 |
| `tools/encrypt_assets.py` | AES-256-GCM the published files | 115 |
| `tools/make_auth_config.py` | hash the password | 60 |
| `site/index.html` | the overview page | 142 |
| `site/3d.html` | the viewer page + import map | 101 |
| `site/assets/js/viewer.js` | the 3D viewer itself | 572 |
| `site/assets/js/viewer-page.js` | wires the viewer to the buttons | 202 |
| `site/assets/js/crypto.js` | decrypt the assets in the browser | 197 |
| `site/assets/js/auth.js` | the password gate | 253 |
| `site/assets/js/common.js` | galleries and the lightbox | 129 |
| `site/assets/css/*.css` | all the styling | 741 |
| `site/sw.js` | offline support | 96 |
| `.github/workflows/pages.yml` | the deployment | 31 |

---

## Where to look next

| Question | File |
| --- | --- |
| How is the page laid out? | `site/index.html` |
| How is the 3D model drawn? | `site/assets/js/viewer.js` |
| How does the collision work? | `tools/build_collision.py` |
| How does the encryption work? | `tools/encrypt_assets.py`, `site/assets/js/crypto.js` |
| How does it get published? | `.github/workflows/pages.yml` |
| What are the build steps? | `tools/build_models.py`, `tools/build_assets.py` |

## Glossary

| Term | Meaning |
| --- | --- |
| **static site** | a website that is only files; no server program |
| **GLB / glTF** | the 3D file format PolyCam produces |
| **Draco** | a compression method for 3D geometry |
| **texture** | the image painted onto a surface |
| **mesh** | a set of triangles forming one object |
| **raycast** | "which object is under the mouse?" |
| **import map** | tells the browser where `import 'three'` points |
| **Service Worker** | a background program that caches files |
| **PBKDF2** | a slow, deliberate way to turn a password into a key |
| **AES-GCM** | encryption that also detects tampering |
| **nonce** | a random number used once, to make each encryption unique |

const gltf = await loader.loadAsync(blobUrl);  // load from memory
```

The model never exists on disk in readable form — it is fetched as
ciphertext, decrypted in the browser's memory, and handed to Three.js as a
temporary in-memory URL.

### 3.6 Picking and measuring

To measure, you need to know which point in 3D the mouse is pointing at.
That is a **raycast**: build a ray from the camera through the mouse
position, and ask the scene where it hits.

```javascript
const raycaster = new THREE.Raycaster();
raycaster.setFromCamera(ndc, this.camera);
const hits = raycaster.intersectObjects(this.pickables, false);
const point = hits[0].point.clone();    // a position in the room
const distance = pointA.distanceTo(pointB);  // metres
```

Because the captures are in real-world metres (PolyCam writes real scale),
that distance is a real distance. The `three-mesh-bvh` library builds a
spatial index over the triangles so this stays fast on 343,000 triangles.

  const sin = Math.sin(this.yaw);
  const cos = Math.cos(this.yaw);
  this.position.x += (-sin * forward) * speed * dt;
}
```

The pattern is always the same: **keep a record of which keys are down**,
then on every frame (60 times a second) work out what to do because of that.

repository has to be public. So the files themselves are encrypted with
**AES-256-GCM**:

* the password is stretched with PBKDF2 into a 256-bit key,
* every file is encrypted with a fresh random nonce,
* on disk the file is `nonce (12 bytes) || ciphertext || tag (16 bytes)`.

The plaintext password is never written to disk — only a hash of it. The
browser does the reverse operation after the visitor types the password.
