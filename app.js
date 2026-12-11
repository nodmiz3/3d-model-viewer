import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { FBXLoader } from "three/addons/loaders/FBXLoader.js";

const canvas = document.querySelector("#canvas");
const viewer = document.querySelector("#viewer");
const fileInput = document.querySelector("#file-input");
const resetViewButton = document.querySelector("#reset-view");
const gridToggle = document.querySelector("#grid-toggle");
const dropZone = document.querySelector("#drop-zone");
const loading = document.querySelector("#loading");
const emptyState = document.querySelector("#empty-state");
const fileName = document.querySelector("#file-name");
const fileSize = document.querySelector("#file-size");
const fileType = document.querySelector("#file-type");
const animationPanel = document.querySelector("#animation-panel");
const animationSelect = document.querySelector("#animation-select");
const animationPlay = document.querySelector("#animation-play");
const animationPlayIcon = document.querySelector("#animation-play-icon");
const animationProgress = document.querySelector("#animation-progress");
const animationTime = document.querySelector("#animation-time");
const animationLoop = document.querySelector("#animation-loop");

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x111318);

const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10000);
camera.position.set(4, 3, 5);

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
});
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
grid.position.y = -0.01;
scene.add(grid);

let currentObject = null;
let animationMixer = null;
let animationActions = [];
let activeAction = null;
let animationClock = new THREE.Clock();

function resize() {
  const width = viewer.clientWidth;
  const height = viewer.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function setLoading(isLoading) {
  loading.classList.toggle("visible", isLoading);
}

function getExtension(fileNameValue) {
  return fileNameValue.split(".").pop().toLowerCase();
}

function disposeObject(object) {
  object.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (Array.isArray(child.material)) {
      child.material.forEach((material) => disposeMaterial(material));
    } else if (child.material) {
      disposeMaterial(child.material);
    }
  });
}

function disposeMaterial(material) {
  Object.values(material).forEach((value) => {
    if (value && value.isTexture) value.dispose();
  });
  material.dispose();
}

function removeCurrentObject() {
  if (!currentObject) return;
  if (animationMixer) {
    animationMixer.stopAllAction();
  }
  animationMixer = null;
  animationActions = [];
  activeAction = null;
  animationPanel.hidden = true;
  scene.remove(currentObject);
  disposeObject(currentObject);
  currentObject = null;
}

function centerAndFrame(object) {
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z);

  if (!Number.isFinite(maxDimension) || maxDimension === 0) {
    throw new Error("モデルの寸法を取得できません");
  }

  object.position.sub(center);

  const scaledBox = new THREE.Box3().setFromObject(object);
  const scaledSize = scaledBox.getSize(new THREE.Vector3());
  const scaledCenter = scaledBox.getCenter(new THREE.Vector3());
  grid.position.y = scaledBox.min.y - 0.02;

  const radius = scaledSize.length() * 0.5;
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const distance = radius / Math.sin(fov * 0.5);

  camera.position.set(
    scaledCenter.x + distance * 0.75,
    scaledCenter.y + distance * 0.55,
    scaledCenter.z + distance * 0.75,
  );
  camera.near = Math.max(distance / 100, 0.01);
  camera.far = Math.max(distance * 100, 1000);
  camera.updateProjectionMatrix();
  controls.target.copy(scaledCenter);
  controls.update();
}

function prepareMeshObject(object) {
  object.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;

    if (child.material) {
      const materials = Array.isArray(child.material)
        ? child.material
        : [child.material];
      materials.forEach((material) => {
        if ("roughness" in material) material.roughness = Math.min(material.roughness, 0.8);
        if ("metalness" in material) material.metalness = Math.min(material.metalness, 0.4);
      });
    }
  });
}

function showObject(object) {
  removeCurrentObject();
  prepareMeshObject(object);
  scene.add(object);
  centerAndFrame(object);
  currentObject = object;
  emptyState.hidden = true;
}

function formatTime(seconds) {
  const safeSeconds = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const minutes = Math.floor(safeSeconds / 60);
  const remainder = Math.floor(safeSeconds % 60);
  return `${minutes}:${remainder.toString().padStart(2, "0")}`;
}

function updatePlayButton() {
  const isPlaying = activeAction && !activeAction.paused;
  animationPlay.title = isPlaying ? "停止" : "再生";
  animationPlayIcon.innerHTML = isPlaying
    ? '<path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z" />'
    : '<path d="m8 5 11 7-11 7V5Z" />';
}

function setupAnimations(object, clips) {
  if (!clips || clips.length === 0) {
    animationMixer = null;
    animationActions = [];
    activeAction = null;
    animationPanel.hidden = true;
    return;
  }

  animationMixer = new THREE.AnimationMixer(object);
  animationActions = clips.map((clip) => ({
    clip,
    action: animationMixer.clipAction(clip),
  }));

  animationSelect.replaceChildren();
  animationActions.forEach((entry, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = entry.clip.name || `アニメーション ${index + 1}`;
    animationSelect.append(option);
  });

  activeAction = animationActions[0].action;
  activeAction.stop();
  activeAction.reset();
  activeAction.paused = true;
  activeAction.setLoop(
    animationLoop.checked ? THREE.LoopRepeat : THREE.LoopOnce,
    Infinity,
  );
  activeAction.clampWhenFinished = !animationLoop.checked;
  activeAction.paused = false;
  activeAction.play();
  animationProgress.value = "0";
  animationTime.textContent = `0:00 / ${formatTime(animationActions[0].clip.duration)}`;
  animationPanel.hidden = false;
  updatePlayButton();
}

async function loadFile(file) {
  if (!file) return;

  const extension = getExtension(file.name);
  if (!["glb", "gltf", "obj", "stl", "fbx"].includes(extension)) {
    window.alert("対応形式: GLB, GLTF, OBJ, STL, FBX");
    return;
  }

  setLoading(true);
  fileName.textContent = file.name;
  fileSize.textContent = formatSize(file.size);
  fileType.textContent = extension.toUpperCase();

  try {
    if (extension === "glb" || extension === "gltf") {
      const loader = new GLTFLoader();
      const data = await file.arrayBuffer();
      const result = await loader.parseAsync(data, "");
      showObject(result.scene);
      setupAnimations(result.scene, result.animations);
      return;
    }

    if (extension === "obj") {
      const text = await file.text();
      const object = new OBJLoader().parse(text);
      showObject(object);
      return;
    }

    if (extension === "fbx") {
      const data = await file.arrayBuffer();
      const object = new FBXLoader().parse(data, "");
      showObject(object);
      setupAnimations(object, object.animations);
      return;
    }

    if (extension === "stl") {
      const data = await file.arrayBuffer();
      const geometry = new STLLoader().parse(data);
      geometry.computeVertexNormals();
      const material = new THREE.MeshStandardMaterial({
        color: 0xb8c1d1,
        roughness: 0.62,
        metalness: 0.08,
        side: THREE.DoubleSide,
      });
      showObject(new THREE.Mesh(geometry, material));
    }
  } catch (error) {
    console.error(error);
    window.alert(`モデルを読み込めませんでした: ${error.message}`);
  } finally {
    setLoading(false);
  }
}

fileInput.addEventListener("change", (event) => {
  loadFile(event.target.files[0]);
  event.target.value = "";
});

resetViewButton.addEventListener("click", () => {
  if (currentObject) {
    centerAndFrame(currentObject);
  } else {
    camera.position.set(4, 3, 5);
    camera.near = 0.01;
    camera.far = 10000;
    camera.updateProjectionMatrix();
    controls.target.set(0, 0, 0);
    controls.update();
  }
});

gridToggle.addEventListener("change", () => {
  grid.visible = gridToggle.checked;
});

animationSelect.addEventListener("change", () => {
  if (!animationActions.length) return;
  if (activeAction) activeAction.stop();

  activeAction = animationActions[Number(animationSelect.value)].action;
  activeAction.stop();
  activeAction.reset();
  activeAction.paused = true;
  activeAction.setLoop(
    animationLoop.checked ? THREE.LoopRepeat : THREE.LoopOnce,
    Infinity,
  );
  activeAction.clampWhenFinished = !animationLoop.checked;
  animationProgress.value = "0";
  animationTime.textContent = `0:00 / ${formatTime(activeAction.getClip().duration)}`;
  updatePlayButton();
});

animationPlay.addEventListener("click", () => {
  if (!activeAction) return;

  if (activeAction.paused) {
    if (activeAction.time >= activeAction.getClip().duration) {
      activeAction.reset();
    }
    activeAction.paused = false;
    activeAction.play();
  } else {
    activeAction.paused = true;
  }
  updatePlayButton();
});

animationLoop.addEventListener("change", () => {
  if (!activeAction) return;
  activeAction.setLoop(
    animationLoop.checked ? THREE.LoopRepeat : THREE.LoopOnce,
    Infinity,
  );
  activeAction.clampWhenFinished = !animationLoop.checked;
});

animationProgress.addEventListener("input", () => {
  if (!activeAction) return;
  const duration = activeAction.getClip().duration;
  activeAction.time = (Number(animationProgress.value) / 100) * duration;
  animationMixer.update(0);
  animationTime.textContent =
    `${formatTime(activeAction.time)} / ${formatTime(duration)}`;
});

let dragDepth = 0;
window.addEventListener("dragenter", (event) => {
  event.preventDefault();
  dragDepth += 1;
  dropZone.classList.add("visible");
});

window.addEventListener("dragover", (event) => {
  event.preventDefault();
});

window.addEventListener("dragleave", (event) => {
  event.preventDefault();
  dragDepth -= 1;
  if (dragDepth <= 0) {
    dragDepth = 0;
    dropZone.classList.remove("visible");
  }
});

window.addEventListener("drop", (event) => {
  event.preventDefault();
  dragDepth = 0;
  dropZone.classList.remove("visible");
  loadFile(event.dataTransfer.files[0]);
});

window.addEventListener("resize", resize);

function animate() {
  controls.update();
  const delta = animationClock.getDelta();
  if (animationMixer) {
    animationMixer.update(delta);
  }
  if (activeAction) {
    const duration = activeAction.getClip().duration;
    const progress = duration > 0
      ? THREE.MathUtils.clamp((activeAction.time % duration) / duration, 0, 1)
      : 0;
    animationProgress.value = String(Math.round(progress * 100));
    animationTime.textContent =
      `${formatTime(activeAction.time % duration)} / ${formatTime(duration)}`;
  }
  renderer.render(scene, camera);
  requestAnimationFrame(animate);
}

resize();
animate();
