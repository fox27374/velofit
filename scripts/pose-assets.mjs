// Puts MediaPipe's runtime and the pose model into public/mediapipe, so the
// browser loads them from our own server. Runs before dev and build; the
// folder is gitignored.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'
const MODEL_SHA256 = '5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1'

const out = 'public/mediapipe'
const model = `${out}/pose_landmarker_full.task`
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

mkdirSync(out, { recursive: true })
for (const file of ['vision_wasm_internal.js', 'vision_wasm_internal.wasm']) {
  copyFileSync(`node_modules/@mediapipe/tasks-vision/wasm/${file}`, `${out}/${file}`)
}

if (!existsSync(model) || sha256(readFileSync(model)) !== MODEL_SHA256) {
  const response = await fetch(MODEL_URL)
  if (!response.ok) throw new Error(`${MODEL_URL}: HTTP ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (sha256(bytes) !== MODEL_SHA256) throw new Error('Pose model checksum mismatch')
  // Rename last, so an interrupted run never leaves half a model in place.
  writeFileSync(`${model}.part`, bytes)
  renameSync(`${model}.part`, model)
}
