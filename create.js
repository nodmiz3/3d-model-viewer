import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";

const page = document.querySelector("#create-page");
const canvas = document.querySelector("#create-canvas");
const objectList = document.querySelector("#object-list");
const objectCount = document.querySelector("#object-count");
const emptyModelHint = document.querySelector("#empty-model-hint");
const noSelection = document.querySelector("#no-selection");
const propertiesForm = document.querySelector("#properties-form");
const nameInput = document.querySelector("#property-name");
const colorInput = document.querySelector("#property-color");
const exportFormat = document.querySelector("#export-format");
const status = document.querySelector("#editor-status");
const animationDurationInput = document.querySelector("#animation-duration");
const animationTimeInput = document.querySelector("#animation-time");
const animationTimeLabel = document.querySelector("#animation-time-label");
const animationPlayButton = document.querySelector("#animation-play");
const animationLoopInput = document.querySelector("#animation-loop");
const keyframeList = document.querySelector("#keyframe-list");
const addKeyframeButton = document.querySelector("#add-keyframe");
const deleteKeyframeButton = document.querySelector("#delete-keyframe");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111318);

const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10000);
camera.position.set(5, 4, 6);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.screenSpacePanning = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.8));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.4);
keyLight.position.set(4, 6, 8);
scene.add(keyLight);
const fillLight = new THREE.DirectionalLight(0x91a9ff, 1.1);
fillLight.position.set(-5, 2, -4);
scene.add(fillLight);

const grid = new THREE.GridHelper(20, 20, 0x3a4050, 0x262b36);
scene.add(grid);

const modelRoot = new THREE.Group();
scene.add(modelRoot);
const selectionHelper = new THREE.BoxHelper(new THREE.Mesh(), 0x91a9ff);
selectionHelper.visible = false;
scene.add(selectionHelper);

const objectNames = {
  box: "立方体",
  sphere: "球",
  cylinder: "円柱",
  cone: "円錐",
  torus: "トーラス",
};
const colors = [0x829cf0, 0x56b9a8, 0xd89069, 0xc07dcc, 0xe0b75e];
const entries = [];
let selectedEntry = null;
let nextObjectNumber = 1;
let statusTimeout = 0;
let animationDuration = 5;
let currentTime = 0;
let isPlaying = false;
let previousFrameTime = null;

function resize() {
  const width = page.clientWidth;
  const height = page.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function createGeometry(type) {
  switch (type) {
    case "box":
      return new THREE.BoxGeometry(1, 1, 1);
    case "sphere":
      return new THREE.SphereGeometry(0.5, 32, 24);
    case "cylinder":
      return new THREE.CylinderGeometry(0.5, 0.5, 1, 32);
    case "cone":
      return new THREE.ConeGeometry(0.5, 1, 32);
    case "torus":
      return new THREE.TorusGeometry(0.38, 0.12, 16, 48);
    default:
      throw new Error("未対応の形状です");
  }
}

function updateObjectList() {
  objectList.replaceChildren();
  for (const entry of entries) {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "object-list-item";
    button.classList.toggle("selected", entry === selectedEntry);
    button.dataset.objectId = String(entry.id);
    button.textContent = entry.name;
    item.append(button);
    objectList.append(item);
  }
  objectCount.textContent = String(entries.length);
  emptyModelHint.hidden = entries.length > 0;
}

function updateProperties() {
  const hasSelection = selectedEntry !== null;
  noSelection.hidden = hasSelection;
  propertiesForm.hidden = !hasSelection;
  if (!hasSelection) {
    updateKeyframeControls();
    return;
  }

  nameInput.value = selectedEntry.name;
  colorInput.value = `#${selectedEntry.mesh.material.color.getHexString()}`;
  for (const input of propertiesForm.querySelectorAll("[data-transform]")) {
    const transform = input.dataset.transform;
    const axis = input.dataset.axis;
    const value = transform === "rotation"
      ? THREE.MathUtils.radToDeg(selectedEntry.mesh.rotation[axis])
      : selectedEntry.mesh[transform][axis];
    input.value = String(Number(value.toFixed(2)));
  }
  updateKeyframeControls();
}

function getAnimationDuration() {
  return animationDuration;
}

function hasAnimatableEntry() {
  return entries.some((entry) => entry.keyframes.length >= 2);
}

function findCurrentKeyframe(entry) {
  return entry?.keyframes.find((frame) => Math.abs(frame.time - currentTime) < 0.005);
}

function updateKeyframeControls() {
  const duration = getAnimationDuration();
  animationTimeInput.max = String(duration);
  animationTimeInput.value = String(Number(currentTime.toFixed(2)));
  animationTimeLabel.textContent = `${currentTime.toFixed(2)} / ${duration.toFixed(2)} 秒`;
  animationPlayButton.disabled = !hasAnimatableEntry();
  animationPlayButton.textContent = isPlaying ? "❚❚ 停止" : "▶ 再生";
  addKeyframeButton.disabled = !selectedEntry;
  deleteKeyframeButton.disabled = !findCurrentKeyframe(selectedEntry);
}

function updateKeyframeList() {
  keyframeList.replaceChildren();
  const frames = entries
    .flatMap((entry) => entry.keyframes.map((frame) => ({ entry, frame })))
    .sort((a, b) => a.frame.time - b.frame.time);

  if (frames.length === 0) {
    const hint = document.createElement("span");
    hint.className = "keyframe-empty";
    hint.textContent = "時刻を選択し、形状を編集して「この時刻にキーを追加」を押してください。";
    keyframeList.append(hint);
    updateKeyframeControls();
    return;
  }

  for (const { entry, frame } of frames) {
    const button = document.createElement("button");
    button.className = "keyframe-chip";
    button.type = "button";
    button.dataset.objectId = String(entry.id);
    button.dataset.time = String(frame.time);
    button.textContent = `${entry.name} · ${frame.time.toFixed(2)}s`;
    keyframeList.append(button);
  }
  updateKeyframeControls();
}

function getFrameQuaternion(frame) {
  return new THREE.Quaternion().setFromEuler(
    new THREE.Euler(...frame.rotation),
  );
}

function applyAnimationTime(time) {
  const duration = getAnimationDuration();
  currentTime = THREE.MathUtils.clamp(time, 0, duration);
  for (const entry of entries) {
    const frames = entry.keyframes;
    if (frames.length === 0) continue;

    let before = frames[0];
    let after = frames[frames.length - 1];
    for (let index = 1; index < frames.length; index += 1) {
      if (frames[index].time >= currentTime) {
        before = frames[index - 1];
        after = frames[index];
        break;
      }
    }

    const span = after.time - before.time;
    const alpha = span > 0
      ? THREE.MathUtils.clamp((currentTime - before.time) / span, 0, 1)
      : 0;
    entry.mesh.position.fromArray(before.position).lerp(
      new THREE.Vector3().fromArray(after.position),
      alpha,
    );
    entry.mesh.scale.fromArray(before.scale).lerp(
      new THREE.Vector3().fromArray(after.scale),
      alpha,
    );
    entry.mesh.quaternion.copy(getFrameQuaternion(before)).slerp(
      getFrameQuaternion(after),
      alpha,
    );
  }

  if (selectedEntry) selectionHelper.setFromObject(selectedEntry.mesh);
  updateProperties();
}

function selectEntry(entry) {
  selectedEntry = entry;
  selectionHelper.visible = Boolean(entry);
  if (entry) selectionHelper.setFromObject(entry.mesh);
  updateObjectList();
  updateProperties();
}

function frameModel() {
  if (entries.length === 0) {
    controls.target.set(0, 0.5, 0);
    camera.position.set(5, 4, 6);
    controls.update();
    return;
  }

  const bounds = new THREE.Box3().setFromObject(modelRoot);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3());
  const radius = Math.max(size.length() * 0.5, 0.5);
  const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov * 0.5));

  controls.target.copy(center);
  camera.position.set(
    center.x + distance * 0.75,
    center.y + distance * 0.55,
    center.z + distance * 0.75,
  );
  camera.near = Math.max(distance / 100, 0.01);
  camera.far = Math.max(distance * 100, 1000);
  camera.updateProjectionMatrix();
  controls.update();
}

function addShape(type) {
  const geometry = createGeometry(type);
  const color = colors[(entries.length) % colors.length];
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.65,
    metalness: 0.08,
  });
  const mesh = new THREE.Mesh(geometry, material);
  const entry = {
    id: nextObjectNumber++,
    name: `${objectNames[type]} ${nextObjectNumber - 1}`,
    type,
    mesh,
    keyframes: [],
  };
  mesh.name = `Object_${entry.id}`;
  mesh.position.set(entries.length * 1.15, 0.5, 0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  entries.push(entry);
  modelRoot.add(mesh);
  selectEntry(entry);
  frameModel();
  updateKeyframeList();
}

function deleteEntry(entry) {
  if (!entry) return;
  stopPlayback();
  modelRoot.remove(entry.mesh);
  entry.mesh.geometry.dispose();
  entry.mesh.material.dispose();
  entries.splice(entries.indexOf(entry), 1);
  selectEntry(entries.at(-1) ?? null);
  frameModel();
  updateKeyframeList();
}

function showStatus(message, isError = false) {
  window.clearTimeout(statusTimeout);
  status.textContent = message;
  status.classList.toggle("error", isError);
  status.classList.add("visible");
  statusTimeout = window.setTimeout(() => status.classList.remove("visible"), 3000);
}

function downloadFile(contents, fileName, mimeType) {
  const blob = new Blob([contents], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stopPlayback() {
  isPlaying = false;
  previousFrameTime = null;
  updateKeyframeControls();
}

function createAnimationClip() {
  const tracks = [];

  for (const entry of entries) {
    if (entry.keyframes.length < 2) continue;
    const frames = [...entry.keyframes].sort((a, b) => a.time - b.time);
    const times = frames.map((frame) => frame.time);
    const positions = frames.flatMap((frame) => frame.position);
    const rotations = frames.flatMap((frame) => {
      const quaternion = getFrameQuaternion(frame);
      return [quaternion.x, quaternion.y, quaternion.z, quaternion.w];
    });
    const scales = frames.flatMap((frame) => frame.scale);

    tracks.push(
      new THREE.VectorKeyframeTrack(`${entry.mesh.name}.position`, times, positions),
      new THREE.QuaternionKeyframeTrack(`${entry.mesh.name}.quaternion`, times, rotations),
      new THREE.VectorKeyframeTrack(`${entry.mesh.name}.scale`, times, scales),
    );
  }

  if (tracks.length === 0) return null;
  return new THREE.AnimationClip("ModelAnimation", getAnimationDuration(), tracks);
}

async function exportModel() {
  if (entries.length === 0) {
    showStatus("先に形状を追加してください。", true);
    return;
  }

  stopPlayback();
  try {
    const animationClip = createAnimationClip();
    const hasKeyframes = entries.some((entry) => entry.keyframes.length > 0);
    modelRoot.updateMatrixWorld(true);
    if (exportFormat.value === "glb") {
      const exporter = new GLTFExporter();
      const binary = await new Promise((resolve, reject) => {
        exporter.parse(modelRoot, resolve, reject, {
          binary: true,
          animations: animationClip ? [animationClip] : [],
        });
      });
      downloadFile(binary, "my-model.glb", "model/gltf-binary");
    } else {
      const exporter = new STLExporter();
      const result = exporter.parse(modelRoot, { binary: true });
      downloadFile(result, "my-model.stl", "model/stl");
    }
    if (exportFormat.value === "stl" && hasKeyframes) {
      showStatus("STLはアニメーション非対応です。GLBを選ぶと動きも保存できます。");
    } else if (exportFormat.value === "glb" && animationClip) {
      showStatus("アニメーション付きGLBを書き出しました。");
    } else if (exportFormat.value === "glb" && hasKeyframes) {
      showStatus("アニメーション化には同じ形状に2つ以上のキーフレームが必要です。");
    } else {
      showStatus(`${exportFormat.value.toUpperCase()}を書き出しました。`);
    }
  } catch (error) {
    console.error(error);
    showStatus(`書き出しに失敗しました: ${error.message}`, true);
  }
}

for (const button of document.querySelectorAll("[data-shape]")) {
  button.addEventListener("click", () => addShape(button.dataset.shape));
}

objectList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-object-id]");
  if (!button) return;
  const entry = entries.find((item) => item.id === Number(button.dataset.objectId));
  if (entry) selectEntry(entry);
});

nameInput.addEventListener("input", () => {
  if (!selectedEntry) return;
  selectedEntry.name = nameInput.value || objectNames[selectedEntry.type];
  updateObjectList();
  updateKeyframeList();
});

propertiesForm.addEventListener("input", (event) => {
  if (!selectedEntry) return;
  const { transform, axis } = event.target.dataset;
  if (!transform || !axis) return;

  const value = Number(event.target.value);
  if (!Number.isFinite(value)) return;
  stopPlayback();
  if (transform === "rotation") {
    selectedEntry.mesh.rotation[axis] = THREE.MathUtils.degToRad(value);
  } else {
    selectedEntry.mesh[transform][axis] = transform === "scale"
      ? Math.max(value, 0.01)
      : value;
  }
});

addKeyframeButton.addEventListener("click", () => {
  if (!selectedEntry) return;
  stopPlayback();
  const frame = {
    time: currentTime,
    position: selectedEntry.mesh.position.toArray(),
    rotation: selectedEntry.mesh.rotation.toArray().slice(0, 3),
    scale: selectedEntry.mesh.scale.toArray(),
  };
  const existingFrame = findCurrentKeyframe(selectedEntry);
  if (existingFrame) {
    Object.assign(existingFrame, frame);
  } else {
    selectedEntry.keyframes.push(frame);
    selectedEntry.keyframes.sort((a, b) => a.time - b.time);
  }
  updateKeyframeList();
  showStatus(`${selectedEntry.name} の ${currentTime.toFixed(2)} 秒にキーを設定しました。`);
});

deleteKeyframeButton.addEventListener("click", () => {
  if (!selectedEntry) return;
  const frame = findCurrentKeyframe(selectedEntry);
  if (!frame) return;
  selectedEntry.keyframes.splice(selectedEntry.keyframes.indexOf(frame), 1);
  updateKeyframeList();
  updateProperties();
  showStatus("キーフレームを削除しました。");
});

keyframeList.addEventListener("click", (event) => {
  const button = event.target.closest("[data-object-id][data-time]");
  if (!button) return;
  const entry = entries.find((item) => item.id === Number(button.dataset.objectId));
  if (!entry) return;
  stopPlayback();
  selectEntry(entry);
  applyAnimationTime(Number(button.dataset.time));
});

animationTimeInput.addEventListener("input", () => {
  const time = Number(animationTimeInput.value);
  stopPlayback();
  applyAnimationTime(time);
});

animationDurationInput.addEventListener("change", () => {
  const previousDuration = getAnimationDuration();
  const nextDuration = Number(animationDurationInput.value);
  const lastKeyframe = Math.max(
    0,
    ...entries.flatMap((entry) => entry.keyframes.map((frame) => frame.time)),
  );
  if (
    !Number.isFinite(nextDuration) ||
    nextDuration < 0.1 ||
    nextDuration > 60 ||
    nextDuration < lastKeyframe
  ) {
    animationDurationInput.value = String(previousDuration);
    showStatus("長さは0.1〜60秒で、最後のキーフレーム以降に設定してください。", true);
    return;
  }

  animationDuration = nextDuration;
  stopPlayback();
  currentTime = Math.min(currentTime, nextDuration);
  applyAnimationTime(currentTime);
  updateKeyframeList();
});

animationPlayButton.addEventListener("click", () => {
  if (isPlaying) {
    stopPlayback();
    return;
  }
  if (!hasAnimatableEntry()) {
    showStatus("再生には同じ形状に2つ以上のキーフレームが必要です。", true);
    return;
  }
  if (currentTime >= getAnimationDuration()) applyAnimationTime(0);
  isPlaying = true;
  previousFrameTime = null;
  updateKeyframeControls();
});

colorInput.addEventListener("input", () => {
  if (selectedEntry) selectedEntry.mesh.material.color.set(colorInput.value);
});

document.querySelector("#delete-selected").addEventListener("click", () => {
  deleteEntry(selectedEntry);
});

document.querySelector("#clear-model").addEventListener("click", () => {
  for (const entry of [...entries]) deleteEntry(entry);
});

document.querySelector("#export-model").addEventListener("click", exportModel);

let pointerStart = null;
canvas.addEventListener("pointerdown", (event) => {
  pointerStart = { x: event.clientX, y: event.clientY, button: event.button };
});

canvas.addEventListener("pointerup", (event) => {
  if (!pointerStart) return;
  const { button } = pointerStart;
  const moved = Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y);
  pointerStart = null;
  if (button !== 0 || moved > 4) return;

  const rect = canvas.getBoundingClientRect();
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(modelRoot.children, false)[0];
  const entry = hit && entries.find((item) => item.mesh === hit.object);
  selectEntry(entry ?? null);
});

window.addEventListener("resize", resize);

function animate(timestamp = performance.now()) {
  controls.update();
  if (isPlaying) {
    const delta = previousFrameTime === null
      ? 0
      : Math.min((timestamp - previousFrameTime) / 1000, 0.1);
    previousFrameTime = timestamp;
    let nextTime = currentTime + delta;
    const duration = getAnimationDuration();
    if (nextTime >= duration) {
      if (animationLoopInput.checked) {
        nextTime %= duration;
      } else {
        nextTime = duration;
        stopPlayback();
      }
    }
    applyAnimationTime(nextTime);
  }
  if (selectedEntry) selectionHelper.setFromObject(selectedEntry.mesh);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

resize();
updateObjectList();
updateProperties();
updateKeyframeList();
animate();
