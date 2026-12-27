# velofit — progress

Bike-fitting MVP. Analyzes video of a rider on a stationary trainer, computes
joint angles, compares against target ranges and names what to change first.
Direction yes, millimetres no. No accounts/history/cloud — see non-goals below.

## Video fitting flow, 2026-12-26

Bike Fitting, How to Measure and Fitting Tables are built (`src/fitting/`).
Agreed on 2026-12-25: angles only, no taps; design in `doc/web-redesign.md`.
Marked "experimental" in the app until it passes on the Redmi.

**Next step: film a real ride with the Redmi.** Open "About this run" under the
result. It passes with at least 99 % of seeks exact, at most 120 s, and stills
whose skeleton sits on the joints. This replaces the separate spike.

Learned while building:

- Tested on sample clips in headless Chromium. A side view on rollers gives
  stable angles; a clip filmed at an angle is refused.
- First real ride (Samsung phone, 2026-12-27) was refused as "not square to the
  bike" although it was. Toes down at the back of the stroke and a few
  centimetres of landmark error made the ankle's loop half as wide as high. The
  shoulders now have to be apart as well before the camera is blamed.
- With the phone on the floor the angles came out 2-4° higher than at hip height
  (two rides, so partly the rider). The result now warns when the far shoulder
  is well below the near one. A camera that is too high is not noticed.
- With many tabs open the same phone failed in the body detection; closing tabs
  cured it. The failure screen now shows the browser's own error.
- MediaPipe's GPU backend can fail without an error and find nobody.
  `video.ts` asks the CPU as well until the GPU has found somebody once.
- The detector is kept while the page is open. One per video ran out of WebGL
  contexts at the third video.
- Chromium opened one WebM sample so that every seek landed on the next key
  frame; loading it again cured it only sometimes. `loadVideo` checks one seek,
  retries, and then refuses the file. Not seen with other files; phone MP4s are
  untested, because headless Chromium has no H.264.
- `@mediapipe/tasks-vision` 1.0 and later report usage to Google; pinned to
  0.10.35, and the CSP blocks other origins.
- The headline font never loaded in production (relative URL) and the file held
  one weight only. Both fixed.

## bikedb split, BuyFit one-page redesign, data cleanup, 2026-09-25/26

Everything below is deployed on tpr06 and pushed. Live tags: bikedb
`433c1c1` (three images), velofit `4e20afc`.

**bikedb became three services.** One binary became five Go modules
(`shared`, `apiclient`, `api`, `scraper`, `web`) and three containers. Only
`api` holds `DATABASE_URL`; the scraper and the GUI write through its internal
listener (`:8090`, bearer token, never published), so the write checks cannot
be bypassed. The GUI moved from `:8080/search` to its own port `:8082` behind
basic auth (`ADMIN_USER` + bcrypt `ADMIN_PASSWORD_HASH`). `make smoke` runs the
whole stack and asserts the seam. Design, steps and the deploy record are in
the bikedb repo at `docs/service-split.md`. bikedb `main` now carries the full
history; the side branches are deleted.

**BuyFit is one live page.** No Calculate button: the three measurements sit
side by side at the top and everything below updates as they are typed. Then
an analysis row (leg proportion, saddle height, bar width, crank length),
then the headline size, a brand filter, the stack/reach chart, the window and
frame-geometry cards, and the racier/more-upright list. The brand filter
narrows only the chart and the list; the window, headline and split always
use every match. The page is 64rem wide. The Manual Check tab is removed
(next step 7). Chart labels are brand + model without the size, placed by
their real width, never over another point, one per bike.

**Calculate froze the page (fixed).** The chart's label placer cycled through
the same offsets forever once more than a handful of points crowded together,
which the database had grown past. Regression test in
`src/buyfit/StackReachPlot.test.ts`.

**Bike data now means frames, not builds.** Enforced in bikedb's API write
gate, so every way in obeys it:

- framesets are refused ("Frameset", "Rahmenset", "Frame kit", or a name
  ending in "Frame"/"Rahmen");
- a brand repeated in the model is stripped, and a trailing "(2026)" moves
  into the year;
- builds of one frame merge: same brand, same first model word (a leading
  "S-Works" tier is ignored), identical stack and reach in at least three
  shared sizes. The bike is renamed to the common name start ("TCR Advanced"),
  and a bar/crank/stem value survives only when every build agrees. Giant's
  Propel and TCR share geometry but not a name, so they stay two bikes. By
  choice, Specialized's S-Works Tarmac SL9 LTD merges with the Tarmac SL8
  (same geometry in all seven sizes) as "Tarmac".

The live database was dumped, wiped and re-scraped through these rules, then
given complete-bike seed pages where a brand had too few road bikes (BMC
Roadmachine, Canyon Endurace/Aeroad/Ultimate, Specialized Tarmac SL8, Trek
Domane). Canyon's Endurace seed carries a category override to `road`,
because Canyon's URL path files it as `endurance`, which BuyFit never asks
for. Result: 18 road frames across five brands (was 27 rows full of
framesets and duplicate builds). BuyFit hides missing values instead of
printing "seat tube 0 mm" or a year of 0.

**Deploys no longer use podman-compose for updates.** podman-compose 1.0.6 on
the host ignores `--no-deps` and restarts db with whatever it recreates, and
once left db in a stale "Stopping" state that took the site down for ~7
minutes on 2026-09-25. `deploy/recreate.sh` swaps the four app containers
from their own `podman inspect` config while db keeps running; see the README.

**Superseded 2026-09-29:** the host's podman-compose is now 1.6 and runs the
stack as a pod, which `recreate.sh` cannot join (it failed twice that day).
`deploy/deploy.sh` now builds on the host via `podhost` and runs
`podman-compose up -d`; `recreate.sh` is deleted.

## API-backed BuyFit and tpr06 deployment, 2026-09-22

BuyFit now fetches bike geometry from the bikedb REST API at runtime instead of
bundling a static JSON file, so database changes are live without rebuilds.
Deployed to `ataltpr06.lnxnet.org` in three podman containers: velofit (Caddy
on port 8081), bikedb (port 8080), and postgres. Images are public at
`ghcr.io/fox27374/`. GitHub Pages deployment and bundled geometry data are both
retired. CI is test-only: push runs `npm test` in ubuntu-latest, no build or deploy.

## Migration done, 2026-09-21

`main` is now the web app: Vite + TypeScript + Preact at the repo root, a home
screen with four entries, a GitHub Pages workflow. The Flutter tree is deleted
and recoverable in full with `git checkout flutter-final`.

The migration ran **ahead of the spike**, not after it as planned below. The
reason is a second feature, **BuyFit** — frame sizing from body measurements,
no video, no pose, no camera — agreed in a grilling session the same day and
recorded in `doc/buyfit-design.md`. It ships first because it is blocked on
nothing, while the video flow is blocked on a real pedaling video existing.
Even a failed spike falls back to static photos in a web app, so the platform
choice was never the thing at risk.

What BuyFit rests on is in `doc/frame-sizing-research.md`, and it is not
flattering: Holliday & Swart (2021, n = 50) could not predict handlebar reach
(adj R² = −0.10) or saddle setback (0.07, n.s.) from anthropometry at all.
Saddle height is predictable and still carries a ±20–25 mm band. The design
prints the unsupported outputs anyway, as wide windows behind a "No source"
badge — a deliberate, recorded overrule of the research.

## Direction change, 2026-09-18: web app

**The Flutter app is being replaced by a web app.** Design agreed and
recorded in `doc/web-redesign.md`: the phone's camera app records a video,
the browser analyses it afterwards (MediaPipe pose, self-hosted), frames at
6/3/12 o'clock are picked from the ankle's loop, dynamic targets. Vite +
TypeScript + Preact, GitHub Pages. Everything below this section describes
the Flutter app and stays as the record of what was learned.

**Gated on a spike** — branch `spike-video-frames`, folder `spike/`, never to
be merged. It measures whether a phone browser reaches every frame of a
recorded video and how long pose takes over it. Headless Chrome on the Mac
with a synthetic video: 100% of seeks land on the exact frame (once frames
are addressed by observed timestamp, not a fixed grid — phone video is often
variable frame rate), ~45 ms per seek, ~24 ms per pose frame, 1x playback
missed ~3% of frames. **Not yet run on the Redmi with a real pedaling
video** — that is the next step.

To run it: `cd spike && npm install && npm run setup && npm run dev`
(`setup` copies the WASM and downloads the lite/full models, which are
gitignored). Phone over USB: `adb reverse tcp:5173 tcp:5173`, open
`http://localhost:5173`. Or over Wi-Fi at the Mac's LAN IP, port 5173.

## State as of 2026-09-17

**First real-device session done** (Redmi Note 9 Pro, Android 11, release
APK). The app installs, launches, films, calibrates and completes the capture
flow. `flutter analyze` / `flutter test` (75 tests) / `flutter build apk
--release` all pass, verified directly rather than taken on an agent's word —
which mattered: an agent reported "analyze: no issues" twice when there was a
warning, and reported tests for behaviour it had not tested.

Device testing found that almost nothing in the capture path actually worked,
and none of it was visible from the desk:

- The release APK died before Flutter started. R8 renames WorkManager's
  generated `WorkDatabase_Impl`, which Room loads by name. Debug builds do
  not run R8, so this could only ever appear on a release install.
- Cycle detection could never count. `isPeak` was asked about the newest
  sample, which it can never confirm.
- ML Kit was fed a third of a frame — NV21 metadata over a single YUV plane,
  because the controller never requested `ImageFormatGroup.nv21` — and a
  hardcoded `rotation0deg`, so it saw a sideways rider.
- Mounting the bike scored five "cycles", because any ankle-Y local maximum
  counted. The whole results set from that run was mount, not pedaling.
- The "pedal-forward" still was taken at a bottom-of-stroke detection plus
  shutter latency, so it was neither pedal-forward nor synchronised to
  anything. KOPS was systematically wrong even with perfect pedaling.

The capture redesign that followed (cycle validity gate, stream-sourced
pedal-forward frames) is designed, implemented and unit-tested, **but has
never been ridden**. See "Next steps".

### What device testing is and is not

Verified on hardware: install, launch, camera preview filling the frame in
landscape, calibration photo and four-point tapping, pose detection producing
landmarks, cycle counting reaching five, and the flow reaching the bike-point
and results screens.

NOT verified on hardware: anything the redesign changed, and every number the
app prints. No measurement has been compared to a tape measure.

### Working notes on process

The bugs that survived longest all had the same shape: **a condition
evaluated at an index where it cannot hold.** `isPeak` on the newest sample;
the X-extremum check nested under the Y-peak branch; the kept frame's
landmarks read from the current frame instead of the confirmed extremum a
lookahead window back. Unit tests of the pure helpers passed in every case —
the helpers were correct. What caught them was pushing a synthesised
pedaling signal (sinusoidal ankle x and y, 90° out of phase) through the
whole state machine and asserting on the phase of the frames it chose.
`test/capture_gate_test.dart` is that test; keep it, and extend it rather
than adding more isolated helper tests, whenever capture behaviour changes.

Commits from this session sit on the `device-testing-fixes` branch, not
`main`. Nothing is pushed.

## Toolchain (this Mac)

- Flutter installed via `brew install --cask flutter` (3.47.2, stable).
- Android SDK cmdline-tools installed (`brew install --cask
  android-commandlinetools`, copied into `~/Library/Android/sdk/cmdline-tools/latest`),
  licenses accepted, `flutter config --android-sdk` pointed at it.
  `flutter doctor` is green for Android.
- CocoaPods installed via brew, ready for whenever iOS is unblocked.
- **iOS is blocked**: only Xcode CLI tools are present, not full Xcode.
  Needs installing from the App Store (large download) before any iOS
  build/simulator work — that's on the user, not automatable here.

## Architecture decisions (from the grilling session)

- Flutter (not React Native) + `google_mlkit_pose_detection` (BlazePose,
  33 landmarks) — chosen after research showed RN pose-detection packages
  are stale (~20mo no release) vs this one being actively maintained with
  full iOS/Android parity.
- On-device only, no backend, no accounts, no persisted history.
- Capture context: bike on a stationary trainer, phone on tripod, side-on,
  **non-drive (left) side** of bike in frame, **front wheel on the right**
  of frame (fixed convention, used for pedal-forward peak-direction logic).
- Explicitly did NOT use `ffmpeg_kit_flutter*` — that project was retired/
  pulled from pub.dev in 2025 (license dispute). This is why the pipeline
  processes the **live camera image stream** directly rather than
  recording-then-decoding a video file.
- ML Kit only detects body landmarks, not bike parts — bike reference
  points (wheel rim top/bottom, bottom bracket, saddle top, pedal spindle)
  are always **manual taps** on a captured photo, by design, not a gap to
  fill later with an object-detection model.

## Pipeline / flow

The app opens on a **home screen** (`lib/screens/home_screen.dart`), not on
the fit flow: a menu of Bike Fitting, How to Measure and Fitting Tables. The
numbered flow below is what sits behind `/setup`. `FitTablesScreen` (same
file) renders the `FitTargets` ranges read-only. `HowToScreen`
(`how_to_screen.dart`) is the capture guide — distance, phone height, camera
angle, the left-side/wheel-right framing convention, and not moving the phone
after calibration; its numbers are derived from the capture geometry below
and **not yet checked against real captures**. It is also linked from an info
button on the calibration app bar, where it actually matters.

1. **Setup screen** — wheel+tire outer diameter input (mm, default 700;
   explicitly the outer diameter including tire, not the 622mm ISO
   bead-seat diameter — a common mixup).
2. **Calibration screen** — single still photo of the stationary bike, user
   taps 4 points in order: top of front wheel, bottom of front wheel,
   bottom bracket, saddle top. Taps do not auto-advance: markers are
   numbered 1-4 and Undo / Retake / Continue are explicit, and Continue runs
   `calibrationProblem()` (`angle_utils.dart`) before computing anything —
   a failed check shows the problem and refuses to navigate. Pixel distance
   between the two wheel taps + the mm value from setup → `pixelScale`
   (px/mm), via `pixelScaleFromTaps()`. Taps are stored in **photo-pixel**
   space, not widget space, so `pixelScale` is px/mm *of the calibration
   photo* and survives a device rotation between screens — treat that as the
   reference pattern for "how this must work" if debugging coordinate issues
   elsewhere. Anything measured on a stream frame must be rescaled into
   calibration-photo pixels by the width ratio before it meets `pixelScale`.
   The taps also decide which ankle-x extremum means pedal-forward (front
   wheel x vs bottom bracket x), so the filming convention is derived rather
   than assumed.
3. **Pedaling screen** — live camera stream runs pose detection at full
   frame rate (`google_mlkit_pose_detection`). Tracks the ankle landmark's
   (x,y) in a rolling buffer. A **cycle validity gate** arms once pedaling
   is proven periodic and large: cadence must be 40–110 rpm, each
   inter-peak interval within ±20% of the running median, and ankle vertical
   travel ≥150 mm (in real mm via `pixelScale`). The gate arms after K=3
   consecutive valid intervals. Once armed, each bottom-of-stroke (ankle-Y
   peak) confirms a cycle; each cycle's full landmark set is stored for
   angle averaging. For pedal-forward capture, the rolling frame buffer keeps
   the last 8 stream frames (raw NV21 bytes, dimensions, landmarks). When
   each cycle's ankle-X extremum (max or min depending on wheel position) is
   confirmed, that frame is encoded to JPEG on a compute isolate (YUV→RGB
   conversion + `image` package), keeping one per cycle for 5 total. Breaks
   (irregular/missed strokes) pause counting; gaps >3 seconds reset the gate
   and buffer. A 60-second timeout stops the capture if the gate never arms
   or pedaling stops.
4. **Bike-point screen** — shows the pedal-forward photo, user taps the
   pedal spindle center (for KOPS); tapping again moves the marker, Clear
   removes it, Continue advances. Uses a `LayoutBuilder` to get the
   actual on-screen rendered size of the image, converts the knee landmark
   from photo-pixel space into that same on-screen space via
   `photoPixelToWidget` (BoxFit.contain math) before comparing it to the
   tap — see "Known-fixed bugs".
5. **Results screen** — displays the 4 angles (already averaged across
   bottom-of-stroke cycles, passed in as plain doubles) vs target ranges
   from `lib/fit_targets.dart`, plus KOPS offset and saddle height in mm
   (no target range on those two — just reported). Above them,
   `measurementProblems()` drives a "Recapture recommended" banner. A value
   that was never measured arrives as `double.nan` (see below) and renders
   as "Not measured" rather than a red 0.0°.

## Known-fixed bugs (worth re-checking if something's off on-device)

### Found by the 2026-09-17 device session

- **Release APK crashed at startup** — R8 vs WorkManager's Room database.
  `isMinifyEnabled = false` in `android/app/build.gradle.kts`.
- **`isPeak` asked about the newest sample** — can never be confirmed, so no
  cycle was ever counted. Callers must lag the candidate by the window;
  `test/angle_utils_test.dart` pins this contract.
- **NV21 metadata over one YUV plane** — controller now requests
  `ImageFormatGroup.nv21` and all planes are concatenated.
- **`rotation0deg` hardcoded** — now derived from sensor and device
  orientation.
- **Pose stored from the wrong frame** — a peak is confirmed a lookahead
  window after it happens; the pose from the peak frame is now kept.
- **Camera preview collapsed in landscape** — bare `CameraPreview` in a
  `Stack`; `FillPreview` covers the box using the controller's own
  orientation.
- **Measurement taps were widget-space** — rotating the phone between
  screens silently corrupted every millimetre. Now photo-pixel.
- **Microphone permission prompt** — `enableAudio` defaulted true on the
  calibration controller, and the plugin merged `RECORD_AUDIO`.
- **Kept frame was the wrong frame** — the KOPS frame and its knee landmark
  were read from the current frame rather than the confirmed extremum, about
  48° of crank rotation late at 80 rpm, in precisely the coordinate KOPS
  measures.

### Found earlier by code review

1. **Saddle height mixed frames** — was computing BB-to-*pedal-tap*
   distance instead of BB-to-*saddle-tap* distance. Fixed: both points now
   come from the calibration photo (`bike_point_screen.dart`).
2. **Wrong pedal-stroke instant, no averaging** — angles were originally
   computed from a single pose snapshot taken at the pedal-forward instant
   (wrong crank position for a knee-flexion target that's only meaningful
   at bottom-of-stroke), never averaged. Fixed: `pedaling_screen.dart` now
   buffers landmarks at every bottom-of-stroke cycle and
   `_computeAveragedAngles()` averages across up to 8 cycles. **This fix was
   incomplete** — see bug 5.
3. **KOPS coordinate-space mismatch** — was subtracting a raw ML-Kit
   landmark coordinate (camera-stream pixel space, e.g. ~1920×1080) from a
   Flutter tap coordinate (on-screen widget/logical-pixel space, e.g.
   ~400×800) — meaningless on a real device. Fixed: pose detection now
   re-runs on the captured pedal-forward JPEG itself (same pixel space as
   what's displayed), and `photoPixelToWidget`/`widgetToPhotoPixel` in
   `lib/angle_utils.dart` do the actual BoxFit.contain scale+letterbox
   math to reconcile it with the tap's on-screen coordinates.
4. **`RangeError` on the 4th calibration tap** — the instruction banner
   indexed `_labels[_tappedPoints.length]`, so the rebuild triggered by the
   final tap read index 4 of a 4-element list. Never seen because nothing
   had run the flow on a device. Fixed along with the tap-correction work.
5. **Averaging denominator counted cycles, not valid samples** — the second
   half of bug 2. `_computeAveragedAngles()` divided every metric by the
   total cycle count, but a cycle where the pose detector missed a joint
   skipped that metric's accumulation while still counting in its
   denominator — so each miss quietly pulled that angle toward zero, and a
   metric with no valid cycles at all reported a confident 0°. Fixed: counts
   are per metric, and a metric with zero valid cycles returns
   `unavailableMeasurement` (`double.nan`).

6. **`hipAngle` target was the wrong end of the pedal stroke.** `FitTargets`
   set 40-50°, but essentially every published hip-angle target is the
   *minimum*, at top of stroke, while `pedaling_screen.dart` samples at
   *bottom* of stroke — which gives the maximum, roughly 45-50° larger. A
   40-50° target at BDC is geometrically unreachable, so the app scored every
   rider's hip angle red regardless of how they sat. Fixed: 90-105°, sourced in
   `doc/fit-targets-research.md`, with the sampling point spelled out in the
   doc comment and in the Fitting Tables label.

   Guarded by `test/angle_utils_test.dart`, which reconstructs a normal BDC
   position (torso 45° above horizontal, thigh 57° below) from landmark
   coordinates, asserts it measures ~102°, and asserts that value scores as
   good. Any future edit reintroducing a top-of-stroke range fails there.

All six were caught by manual code review after an agent claimed completion
and its own tests passed — `flutter test` passing does not mean the logic is
right, worth remembering for the next round too.

## Known-OPEN bugs

1. **KOPS is measured to the wrong landmark for the published figures.**
   Published KOPS values in mm are to the tibial tuberosity; the app uses the
   pose knee-joint centre, ~30-40mm posterior. App readings therefore sit a
   systematic 20-40mm negative against a fitter's plumb line — an offset wider
   than the whole proposed road target range. Currently harmless, because KOPS
   is reported without a target; it becomes a real problem the moment KOPS is
   scored. See `doc/bike-type-profiles.md`, Finding 2.

2. **The APK ships permissions the README's privacy claim disowns.** The
   merged manifest declares `INTERNET`, `ACCESS_NETWORK_STATE`, `WAKE_LOCK`,
   `RECEIVE_BOOT_COMPLETED` and `FOREGROUND_SERVICE`. None are declared by
   this app — they arrive transitively via ML Kit's WorkManager dependency
   (the same one whose Room database R8 breaks). The README opens with "Runs
   entirely on-device. No accounts, no cloud, no data leaves the phone", so
   shipping `INTERNET` contradicts the headline claim even though nothing
   sends anything. Re-check with
   `aapt2 dump badging <apk> | grep uses-permission` after any dependency
   change.

   `READ_EXTERNAL_STORAGE` is declared by our own manifest and looks
   vestigial — camera stills land in app-private storage, which needs no
   permission.

   Not yet acted on. `RECORD_AUDIO` was removed this way already
   (`tools:node="remove"` in `android/app/src/main/AndroidManifest.xml`), so
   the mechanism is proven; `INTERNET` additionally needs confirming that the
   bundled pose model never reaches out before it can be stripped.

## Plausibility guards

`calibrationProblem()` and `measurementProblems()` in `lib/angle_utils.dart`
are bounds on **physical possibility**, deliberately not fit targets (those
live in `fit_targets.dart` and are much tighter). They exist so a broken
capture reads as "recapture" instead of as a confident number.

**Calibration checks** (`calibrationProblem`): wheel diameter outside
300-1000mm; wheel taps too close together (the threshold is a parameter —
the calibration screen passes 5% of the photo's shortest side, since a fixed
50px was tuned for widget pixels and means nothing on a 1280x720 photo);
wheel taps given bottom-first;
saddle tapped below the bottom bracket; wheel and bottom-bracket x within
10px (phone not square to bike).

**Measurement checks** (`measurementProblems`): saddle height outside
400-1000mm; KOPS over 250mm; any unmeasured angle; knee-x spread across
the 5 kept pedal-forward frames > 15mm (indicating unreliable knee detection).

**Gate parameters** (in `lib/angle_utils.dart`, marked as reasoned and
unvalidated): minimum cadence 40 rpm, maximum cadence 110 rpm, interval
consistency tolerance ±20%, arming threshold K=3 intervals, minimum ankle
vertical travel 150 mm, maximum knee-x spread 15 mm.

**These numbers are guesses from the capture geometry and pilot expectations,
never validated against real captures.** Check them on the first device
walkthrough — a bound that is too tight will block valid fits, which is
worse than one that is slightly loose.

Unmeasured values propagate as `double.nan` rather than `null`, so they flow
through the existing `Map<String, dynamic>` route arguments with no
signature changes. The cost is that every display site must check `isNaN`;
the three that exist do.

## Launcher icon

`tool/make_icon.py` draws the source art (a bold V with the amber arc of a
measured angle at its vertex) at 4x and downsamples for antialiasing, into
`assets/icon/`. `flutter_launcher_icons` turns that into the Android
densities, the adaptive-icon XML and the iOS appiconset — rerun with
`dart run flutter_launcher_icons` after changing the art.

Pillow is not a project dependency and nothing in the app or the build needs
Python; the script's docstring carries the venv commands to run it.

## Non-goals (deliberately out of scope, don't reintroduce)

No accounts/cloud sync/session history, no numeric adjustment
recommendations ("raise saddle Xmm"), no reach/drop measurement, no
outdoor/unstable capture handling, no bike-parts object-detection model, no
saved-video-file/scrubbing UI.

**The riding-discipline profile switcher is no longer a non-goal.** Road /
mountain / triathlon profiles are designed and confirmed in
`doc/bike-type-profiles.md`, with sourced ranges in
`doc/fit-targets-research.md`. Road and triathlon were signed off and
built on 2026-12-26; mountain is not. Bike type is *selected by the user*, never detected from the image.

## Next steps

1. ~~**Build BuyFit**~~ — done, and redesigned as one live page on 2026-09-26.
2. **Hand-check Holliday & Swart's regression tables** against the PDF before
   shipping anything that quotes them. They were machine-read, and they carry
   both the one positive result and both null results.
3. ~~**Type the geometry database**~~ — superseded: bikedb scrapes it, 18 road
   frames across five brands as of 2026-09-26.
4. **Run the spike on the Redmi** with a 20-30 s real pedaling video (empty
   bike ~2 s, then steady pedaling, left side to camera, good light, 60 fps if
   offered). Pass criteria in `doc/web-redesign.md`: >= 99% of frames
   reachable, analysis <= 2 min, a clean ankle loop. If 1x playback misses
   frames, retry at playback rate 0.5. Pass: build the fitting flow. Fail: try
   the lite model / fewer refined frames, else fall back to static photos.
5. The Flutter next steps (validating the live-stream gate on a ride, iOS via
   Xcode, the transitive INTERNET permission) are superseded by the web
   redesign and should not be worked on.
6. **Read geometry out of JPEGs** (work lives in the `bikedb` repo, optional).
   Cannondale publishes its whole geometry table as an image, and Bianchi's
   column legend letters are defined only inside one, so both are blocked on
   reading pixels. The seam is already there: `web/internal/web/review.go` sends a
   PDF through `pdfimport.ExtractGrid` to a `[][]string` grid, then
   `NormalizeToVertical` and the human-confirmed review page. An image reader
   replaces that first step only, and the review page is what makes an
   imperfect reader safe — a misread digit is caught before it reaches
   Postgres. Two candidates: tesseract (`--psm 6 tsv`, cluster the word boxes,
   +~80 MB on a 34 MB image, no key, mangles merged headers) or a vision API
   call (no image growth, returns the grid shaped, needs a key and egress from
   tpr06, cents per family). Vision is the recommendation: Cannondale ships no
   geometry in text at all, so the deterministic column heuristics that
   rejected an LLM for Bianchi on 2026-09-23 have nothing to work on here.
   Grill it before building. Skipping Cannondale entirely also remains fine —
   five vendors already work.
7. **Manual check** — check a bike that is not in the database against the rider's
   window; removed in the one-page redesign, recoverable from commit 69d84ed
   (ManualCheckTab in src/buyfit/BuyFit.tsx, checkManualFit/compareToBand in
   src/buyfit/sizing.ts); redesign it for the one-page layout before bringing it
   back.
8. **Data gaps left after the 2026-09-26 cleanup** (bikedb):
   - BMC "Speedmachine 01" is a triathlon bike filed as road, so it shows in
     BuyFit. Category detection needs to know tri/TT, or the seed that finds
     it needs a category override.
   - Canyon frame kits named "… Frame and Bars" pass the frameset rule and
     merge into their family; harmless for fit, wrong as a source.
   - Stray 172.56 mm crank lengths on random sizes look like an extraction
     error (probably a unit conversion).
9. ~~**deploy/deploy.sh is stale**~~ — rewritten 2026-09-29: builds on the
   host via `podhost` and runs `podman-compose up -d`; `recreate.sh` deleted.
10. ~~**The stack/reach chart is capped at 34rem**~~ — done 2026-09-29: the
    plot is laid out at its container's pixel width.
