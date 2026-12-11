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
  if (!hasSelection) return;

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
  };
  mesh.position.set(entries.length * 1.15, 0.5, 0);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  entries.push(entry);
  modelRoot.add(mesh);
  selectEntry(entry);
  frameModel();
}

function deleteEntry(entry) {
  if (!entry) return;
  modelRoot.remove(entry.mesh);
  entry.mesh.geometry.dispose();
  entry.mesh.material.dispose();
  entries.splice(entries.indexOf(entry), 1);
  selectEntry(entries.at(-1) ?? null);
  frameModel();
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

async function exportModel() {
  if (entries.length === 0) {
    showStatus("先に形状を追加してください。", true);
    return;
  }

  try {
    modelRoot.updateMatrixWorld(true);
    if (exportFormat.value === "glb") {
      const exporter = new GLTFExporter();
      const binary = await new Promise((resolve, reject) => {
        exporter.parse(modelRoot, resolve, reject, { binary: true });
      });
      downloadFile(binary, "my-model.glb", "model/gltf-binary");
    } else {
      const exporter = new STLExporter();
      const result = exporter.parse(modelRoot, { binary: true });
      downloadFile(result, "my-model.stl", "model/stl");
    }
    showStatus(`${exportFormat.value.toUpperCase()}を書き出しました。`);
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
});

propertiesForm.addEventListener("input", (event) => {
  if (!selectedEntry) return;
  const { transform, axis } = event.target.dataset;
  if (!transform || !axis) return;

  const value = Number(event.target.value);
  if (!Number.isFinite(value)) return;
  if (transform === "rotation") {
    selectedEntry.mesh.rotation[axis] = THREE.MathUtils.degToRad(value);
  } else {
    selectedEntry.mesh[transform][axis] = transform === "scale"
      ? Math.max(value, 0.01)
      : value;
  }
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

function animate() {
  controls.update();
  if (selectedEntry) selectionHelper.setFromObject(selectedEntry.mesh);
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

resize();
updateObjectList();
updateProperties();
animate();
