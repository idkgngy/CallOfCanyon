import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const magazineSize = 16;
const arenaBounds = { x: 21.5, z: 25.5 };
const coverBounds = [
    { x: -7.5, z: -9, width: 3.2, depth: 1.1 },
    { x: 7.5, z: -12, width: 3.2, depth: 1.1 },
    { x: -12.5, z: 1, width: 1.1, depth: 3.4 },
    { x: 12.5, z: -1, width: 1.1, depth: 3.4 },
    { x: -5.3, z: 10.5, width: 3.4, depth: 1.1 },
    { x: 5.2, z: 7.7, width: 3.4, depth: 1.1 },
    { x: 0, z: -19, width: 4.2, depth: 1.1 }
];
const targetSpots = [
    [-15, -13],
    [-7, -21],
    [6, -16],
    [16, -7],
    [-16, 8],
    [9, 18]
];

let renderer;
let scene;
let camera;
let loader;
let callback;
let armsHolder;
let weaponHolder;
let weaponReferenceCenter;
let weaponReferenceLength;
let weaponHandTargets;
let weaponRequest = 0;
let activeWeapon = '';
let playing = false;
let ammo = magazineSize;
let reloading = false;
let lastShotAt = 0;
let yaw = 0;
let pitch = 0;
let frameTime = 0;
let lastFrameAt = 0;
let armMixer;
let reloadAction;
let reloadStartedAt = 0;
let reloadMagazine;
let weaponMagazineRig;
let weaponMagazineObject;
let weaponActionObject;
let weaponActionBasePosition;
let weaponActionBaseRotation;
let weaponActionType = 'bolt';
const reloadDuration = 2000;

const weaponClass = {
    pistol: new Set(['P226.glb', 'P320.glb', 'Revolver-AnsEmKwuu7.glb', 'Revolver.glb', 'SR1MP.glb']),
    smg: new Set(['MPX.glb', 'Mpa.glb', 'Mpsd.glb']),
    ar: new Set(['MDR.glb', 'MK14.glb']),
    marksman: new Set(['M21 EBR.glb', 'Precision Rifle Chassis.glb', 'SRSA1.glb']),
    launcher: new Set(['RPG Launcher.glb'])
};

const weaponScale = {
    pistol: 0.56,
    smg: 0.78,
    ar: 0.92,
    marksman: 1,
    launcher: 0.98
};
let targets = [];
let targetMeshes = [];
let blockers = [];
let projectiles = [];
let keys = new Set();
let movement = new THREE.Vector3();
let raycaster = new THREE.Raycaster();
let pointerLocked = false;
let victory = false;
let resizeHandler;
let keyDownHandler;
let keyUpHandler;
let mouseMoveHandler;
let pointerLockHandler;
let mouseDownHandler;

export async function initialize(canvas, initialWeapon, dotNetCallback) {
    callback = dotNetCallback;
    loader = new GLTFLoader();
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9bb7ad);
    scene.fog = new THREE.Fog(0x9bb7ad, 38, 105);
    camera = new THREE.PerspectiveCamera(73, window.innerWidth / window.innerHeight, 0.1, 140);
    camera.position.set(0, 1.72, 23);
    scene.add(camera);

    buildField();
    armsHolder = new THREE.Group();
    armsHolder.position.set(0.11, -0.32, -0.95);
    camera.add(armsHolder);
    weaponHolder = new THREE.Group();
    camera.add(weaponHolder);

    reloadMagazine = new THREE.Group();
    const magazineBody = new THREE.Mesh(
        new THREE.BoxGeometry(0.065, 0.16, 0.045),
        new THREE.MeshStandardMaterial({
            color: 0x252927,
            roughness: 0.42,
            metalness: 0.28
        })
    );
    reloadMagazine.add(magazineBody);
    for (let rib = 0; rib < 5; rib++) {
        const ribMesh = new THREE.Mesh(
            new THREE.BoxGeometry(0.067, 0.006, 0.047),
            new THREE.MeshStandardMaterial({ color: 0x151817, roughness: 0.5 })
        );
        ribMesh.position.y = 0.055 - rib * 0.022;
        reloadMagazine.add(ribMesh);
    }
    reloadMagazine.visible = false;
    reloadMagazine.traverse((part) => {
        if (part.isMesh) {
            part.castShadow = true;
        }
    });
    camera.add(reloadMagazine);

    resizeHandler = resize;
    keyDownHandler = onKeyDown;
    keyUpHandler = onKeyUp;
    mouseMoveHandler = onMouseMove;
    pointerLockHandler = onPointerLockChange;
    mouseDownHandler = onMouseDown;
    window.addEventListener('resize', resizeHandler);
    document.addEventListener('keydown', keyDownHandler);
    document.addEventListener('keyup', keyUpHandler);
    document.addEventListener('mousemove', mouseMoveHandler);
    document.addEventListener('pointerlockchange', pointerLockHandler);
    canvas.addEventListener('mousedown', mouseDownHandler);
    canvas.addEventListener('contextmenu', preventContextMenu);

    await loadPlayerArms();
    await selectWeapon(initialWeapon);
    renderer.setAnimationLoop(animate);
}

async function loadPlayerArms() {
    const candidates = [
        'models/arms/Fps%20Rig%20AKM.glb',
        'models/arms/Rigged%20Fps%20Arms.glb'
    ];
    let lastError = null;

    for (const candidate of candidates) {
        try {
            const url = new URL(candidate, document.baseURI).href;
            const gltf = await loader.loadAsync(url);
            const model = gltf.scene;
            model.updateMatrixWorld(true);

            const findNode = (name) => {
                const normalizedName = name.toLowerCase().replace(/[^a-z0-9]/g, '');
                let match = model.getObjectByName(name);
                if (!match) {
                    model.traverse((part) => {
                        if (!match && part.name &&
                            part.name.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedName) {
                            match = part;
                        }
                    });
                }
                return match;
            };

            const referenceWeapon = findNode('AKM_model');
            const frontHand = findNode('IndexBeginning.L');
            const rearHand = findNode('IndexBeginning.R.001');
            if (!frontHand || !rearHand) {
                throw new Error('The FPS rig does not contain both hand contact points.');
            }

            const bounds = new THREE.Box3().setFromObject(model, true);
            const center = bounds.getCenter(new THREE.Vector3());
            let referenceBounds;
            if (referenceWeapon) {
                referenceBounds = new THREE.Box3().setFromObject(referenceWeapon, true);
            } else {
                referenceBounds = bounds;
            }
            const referenceSize = referenceBounds.getSize(new THREE.Vector3());
            weaponReferenceCenter = referenceBounds.getCenter(new THREE.Vector3());
            weaponReferenceLength = referenceSize.x > 0 ? referenceSize.x : Math.max(referenceSize.y, referenceSize.z);
            if (weaponReferenceLength <= 0) {
                throw new Error('The FPS rig reference weapon has invalid bounds.');
            }

            const viewModelScale = 1 / weaponReferenceLength;

            armMixer = new THREE.AnimationMixer(model);
            const reloadClip = gltf.animations.find((clip) =>
                clip.name.toLowerCase().includes('reload')
            );
            reloadAction = reloadClip ? armMixer.clipAction(reloadClip) : null;

            const pitchHolder = new THREE.Group();
            armsHolder.add(pitchHolder);

            const orientationHolder = new THREE.Group();
            orientationHolder.rotation.y = (7 * Math.PI) / 12;
            orientationHolder.scale.setScalar(viewModelScale);
            pitchHolder.add(orientationHolder);

            const centeredContent = new THREE.Group();
            centeredContent.position.copy(center).negate();
            orientationHolder.add(centeredContent);
            centeredContent.add(model);
            camera.remove(weaponHolder);
            centeredContent.add(weaponHolder);
            weaponHolder.position.copy(weaponReferenceCenter);
            centeredContent.updateMatrixWorld(true);
            weaponHandTargets = {
                front: weaponHolder.worldToLocal(frontHand.getWorldPosition(new THREE.Vector3())),
                rear: weaponHolder.worldToLocal(rearHand.getWorldPosition(new THREE.Vector3()))
            };

            model.traverse((part) => {
                if (part === referenceWeapon) {
                    part.visible = false;
                }
                if (part.isSkinnedMesh) {
                    part.frustumCulled = false;
                    part.castShadow = true;
                    part.receiveShadow = true;
                    if (part.material?.name?.toLowerCase() === 'shirt') {
                        part.visible = false;
                    }
                }
            });
            centeredContent.updateMatrixWorld(true);
            return;
        } catch (error) {
            lastError = error;
            removeChildren(armsHolder);
        }
    }

    if (lastError) {
        const message = lastError instanceof Error ? lastError.message : String(lastError);
        await callback.invokeMethodAsync('ReportAssetError', 'Fps Rig AKM.glb', message);
        throw lastError;
    }
}

function removeSleeveEndCap(geometry) {
    const position = geometry.getAttribute('position');
    const index = geometry.index;
    if (!index) {
        throw new Error('The FPS sleeve geometry must be indexed.');
    }

    let minX = Infinity;
    let maxX = -Infinity;
    for (let vertex = 0; vertex < position.count; vertex++) {
        minX = Math.min(minX, position.getX(vertex));
        maxX = Math.max(maxX, position.getX(vertex));
    }

    const tolerance = (maxX - minX) * 1e-4;
    const indices = [];
    for (let offset = 0; offset < index.count; offset += 3) {
        const triangle = [index.getX(offset), index.getX(offset + 1), index.getX(offset + 2)];
        const isEndCap = triangle.every((vertex) => position.getX(vertex) >= maxX - tolerance);
        if (!isEndCap) {
            indices.push(...triangle);
        }
    }
    geometry.setIndex(indices);
}

export async function selectWeapon(fileName) {
    if (!weaponHolder || activeWeapon === fileName) {
        return;
    }

    const request = ++weaponRequest;
    activeWeapon = fileName;
    weaponMagazineRig = null;
    weaponMagazineObject = null;
    weaponActionObject = null;
    weaponActionBasePosition = null;
    weaponActionBaseRotation = null;
    removeChildren(weaponHolder);

    try {
        const url = new URL(`models/${encodeURIComponent(fileName)}`, document.baseURI).href;
        const gltf = await loader.loadAsync(url);
        if (request !== weaponRequest) {
            disposeObject(gltf.scene);
            return;
        }

        const model = gltf.scene;
        const originalBounds = new THREE.Box3().setFromObject(model);
        const originalSize = originalBounds.getSize(new THREE.Vector3());
        if (!weaponReferenceCenter || !weaponReferenceLength || originalSize.z <= 0) {
            throw new Error('The weapon cannot be aligned to the FPS rig.');
        }

        model.rotation.y = -Math.PI / 2;
        model.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(model);
        const center = bounds.getCenter(new THREE.Vector3());
        const scale = weaponReferenceLength / originalSize.z;
        model.scale.multiplyScalar(scale);
        model.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
        model.traverse((part) => {
            if (part.isMesh) {
                part.castShadow = true;
                part.receiveShadow = true;
            }
        });
        weaponHolder.add(model);
        fitWeaponToHandTargets(model, fileName);
    } catch (error) {
        if (request === weaponRequest) {
            activeWeapon = '';
            weaponMagazineRig = null;
            weaponMagazineObject = null;
            weaponActionObject = null;
            weaponActionBasePosition = null;
            weaponActionBaseRotation = null;
            const message = error instanceof Error ? error.message : String(error);
            await callback.invokeMethodAsync('ReportAssetError', fileName, message);
        }
    }
}

function fitWeaponToHandTargets(model, fileName) {
    const rearNames = ['grip', 'Pistol_Grip', 'grip_RDE', 'Grip', 'Grip_Left', 'Bottom_Grip_Ring', 'Side_Grip_Left'];
    const frontNames = [
        'handguard', 'Handguard_Short', 'MPX_Handguard', 'Handguard_Standard', 'Handguard_SD',
        'Handguard', 'Grip_Sniper_Handguard', 'Barrel_Piccatiny', 'Barrel', 'slide', 'Slide',
        'Charging_Handle', 'Bolt', 'Magnum_Barrel', 'Snub_38_Barrel'
    ];

    const findPart = (names) => names.map((name) => model.getObjectByName(name)).find(Boolean);
    const rear = findPart(rearNames);
    const front = findPart(frontNames);
    if (!weaponHandTargets || !rear || !front) {
        throw new Error(`${fileName} is missing usable grip and forward hand contact points.`);
    }

    weaponHolder.updateMatrixWorld(true);
    const getContactPoint = (part) => {
        const point = new THREE.Box3().setFromObject(part, true).getCenter(new THREE.Vector3());
        return weaponHolder.worldToLocal(point);
    };
    const sourceRear = getContactPoint(rear);
    const sourceFront = getContactPoint(front);
    const sourceSpan = sourceFront.clone().sub(sourceRear);
    const targetSpan = weaponHandTargets.front.clone().sub(weaponHandTargets.rear);
    if (sourceSpan.lengthSq() === 0 || targetSpan.lengthSq() === 0) {
        throw new Error(`${fileName} hand contact points are invalid.`);
    }

    const kind = weaponClass.pistol.has(fileName)
        ? 'pistol'
        : weaponClass.smg.has(fileName)
            ? 'smg'
            : weaponClass.ar.has(fileName)
                ? 'ar'
                : weaponClass.launcher.has(fileName)
                    ? 'launcher'
                    : 'marksman';
    const fitScale = (targetSpan.length() / sourceSpan.length()) * weaponScale[kind];
    const fitRotation = new THREE.Quaternion().setFromUnitVectors(
        sourceSpan.normalize(),
        targetSpan.normalize()
    );
    const fitGroup = new THREE.Group();
    fitGroup.scale.setScalar(fitScale);
    fitGroup.quaternion.copy(fitRotation);
    fitGroup.position.copy(weaponHandTargets.rear)
        .sub(sourceRear.multiplyScalar(fitScale).applyQuaternion(fitRotation));
    weaponHolder.add(fitGroup);
    fitGroup.add(model);

    weaponMagazineRig = null;
    weaponMagazineObject = null;
    weaponActionObject = null;

    const magazineNames = kind === 'pistol'
        ? ['Magazine', 'Magazine_Standard', 'Cylinder', 'Revolving_Cylinder']
        : ['Magazine_Standard', 'Magazine_30_Round_PMAG', 'Plastic_Mags', 'Magazine', 'Magazines'];
    const magazine = findPart(magazineNames);
    if (magazine) {
        weaponMagazineRig = new THREE.Group();
        fitGroup.updateMatrixWorld(true);
        fitGroup.add(weaponMagazineRig);
        weaponMagazineRig.attach(magazine);
        weaponMagazineObject = magazine;
    }

    const actionNames = kind === 'pistol'
        ? ['slide', 'Slide', 'Revolving_Cylinder', 'Cylinder', 'Bolt_1']
        : ['Bolt', 'Bolt_1', 'bolt', 'Bolt_Assembly', 'Charging_Handle', 'Bolt_Ball'];
    weaponActionObject = findPart(actionNames);
    weaponActionBasePosition = weaponActionObject ? weaponActionObject.position.clone() : null;
    weaponActionBaseRotation = weaponActionObject ? weaponActionObject.rotation.clone() : null;
    weaponActionType = kind === 'pistol'
        ? (weaponActionObject?.name?.toLowerCase().includes('cylinder') ? 'cylinder' : 'slide')
        : 'bolt';
}

export function setMenuMode() {
    playing = false;
    reloading = false;
    reloadStartedAt = 0;
    reloadAction?.stop();
    if (reloadMagazine) {
        reloadMagazine.visible = false;
    }
    keys.clear();
    if (document.pointerLockElement === renderer?.domElement) {
        document.exitPointerLock();
    }
}

export async function startMatch(fileName) {
    await selectWeapon(fileName);
    playing = true;
    victory = false;
    reloading = false;
    reloadStartedAt = 0;
    reloadAction?.stop();
    ammo = magazineSize;
    yaw = 0;
    pitch = 0;
    camera.position.set(0, 1.72, 23);
    camera.rotation.set(0, 0, 0);
    keys.clear();
    for (const target of targets) {
        target.group.visible = true;
        target.active = true;
    }
    for (const projectile of projectiles) {
        scene.remove(projectile.mesh);
        projectile.mesh.geometry.dispose();
        projectile.mesh.material.dispose();
    }
    projectiles = [];
}

export function dispose() {
    if (!renderer) {
        return;
    }

    playing = false;
    renderer.setAnimationLoop(null);
    window.removeEventListener('resize', resizeHandler);
    document.removeEventListener('keydown', keyDownHandler);
    document.removeEventListener('keyup', keyUpHandler);
    document.removeEventListener('mousemove', mouseMoveHandler);
    document.removeEventListener('pointerlockchange', pointerLockHandler);
    renderer.domElement.removeEventListener('mousedown', mouseDownHandler);
    renderer.domElement.removeEventListener('contextmenu', preventContextMenu);
    if (document.pointerLockElement === renderer.domElement) {
        document.exitPointerLock();
    }
    renderer.dispose();
    renderer = undefined;
}

function buildField() {
    const hemisphere = new THREE.HemisphereLight(0xe4f0e2, 0x645239, 2.15);
    scene.add(hemisphere);
    const sun = new THREE.DirectionalLight(0xffe5b7, 3.1);
    sun.position.set(-16, 30, 18);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -34;
    sun.shadow.camera.right = 34;
    sun.shadow.camera.top = 38;
    sun.shadow.camera.bottom = -34;
    scene.add(sun);

    const ground = new THREE.Mesh(
        new THREE.PlaneGeometry(64, 72),
        new THREE.MeshStandardMaterial({ color: 0x96815e, roughness: 1 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.08;
    ground.receiveShadow = true;
    scene.add(ground);

    addGroundPatch(-12, -9, 17, 12, 0x718160);
    addGroundPatch(13, 9, 16, 12, 0x7d855b);
    addGroundPatch(0, -21, 21, 6, 0x827357);
    addGroundPatch(0, 18, 19, 7, 0xa08c68);
    addCanyonWalls();
    addFieldDetails();

    for (const [x, z, width, height, depth] of coverBounds.map((cover, index) => {
        const dimensions = index === 2 || index === 3
            ? [1.1, 1.6, 3.4]
            : index === 6 ? [4.2, 1.45, 1.1] : [3.2, 1.35, 1.1];
        return [cover.x, cover.z, ...dimensions];
    })) {
        addCover(x, z, width, height, depth);
    }

    targets = targetSpots.map(([x, z], index) => createTarget(x, z, index));
    targetMeshes = targets.flatMap((target) => target.discs);
}

function addGroundPatch(x, z, width, depth, color) {
    const patch = new THREE.Mesh(
        new THREE.PlaneGeometry(width, depth),
        new THREE.MeshStandardMaterial({ color, roughness: 1 })
    );
    patch.rotation.x = -Math.PI / 2;
    patch.position.set(x, -0.035, z);
    patch.receiveShadow = true;
    scene.add(patch);
}

function addCanyonWalls() {
    const rockMaterial = new THREE.MeshStandardMaterial({ color: 0x746a53, roughness: 1 });
    const cliffMaterial = new THREE.MeshStandardMaterial({ color: 0x8c785b, roughness: 0.95 });
    for (const x of [-25.5, 25.5]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(3.2, 17, 64), rockMaterial);
        wall.position.set(x, 7.8, 0);
        wall.castShadow = true;
        wall.receiveShadow = true;
        scene.add(wall);
    }
    for (const z of [-29, 29]) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(54, 18, 3.2), cliffMaterial);
        wall.position.set(0, 8.3, z);
        wall.castShadow = true;
        scene.add(wall);
    }

    const ridgeGeometry = new THREE.DodecahedronGeometry(1, 0);
    for (const [x, z, scale] of [
        [-24, -23, [5, 8, 7]], [-24, -5, [4, 6, 9]], [-24, 15, [6, 9, 8]],
        [24, -19, [6, 9, 8]], [24, 1, [5, 7, 8]], [24, 20, [4, 8, 7]],
        [-14, -28, [8, 7, 5]], [9, -28, [9, 8, 5]], [-4, 28, [8, 7, 5]], [17, 28, [7, 9, 5]]
    ]) {
        const rock = new THREE.Mesh(ridgeGeometry, rockMaterial);
        rock.position.set(x, scale[1] * 0.45, z);
        rock.scale.set(...scale);
        rock.castShadow = true;
        rock.receiveShadow = true;
        scene.add(rock);
    }
}

function addFieldDetails() {
    const grassMaterial = new THREE.MeshStandardMaterial({ color: 0x858251, roughness: 1 });
    const stoneMaterial = new THREE.MeshStandardMaterial({ color: 0x756d58, roughness: 1 });
    for (const [x, z, scale] of [
        [-18, -2, 1.1], [-19, 4, 0.8], [-15, 20, 1.3], [18, 14, 1.1],
        [19, -18, 1.2], [15, -24, 0.8], [-19, -22, 1], [1, 25, 0.8], [19, 24, 0.7]
    ]) {
        const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.7, 0), stoneMaterial);
        stone.position.set(x, 0.35 * scale, z);
        stone.scale.set(scale * 1.3, scale * 0.65, scale);
        stone.castShadow = true;
        scene.add(stone);
    }

    for (const [x, z] of [[-21, -11], [21, 8], [-18, 24], [17, -25], [0, -26]]) {
        const shrub = new THREE.Group();
        const trunk = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.18, 2.6, 5),
            new THREE.MeshStandardMaterial({ color: 0x55452f, roughness: 1 })
        );
        trunk.position.y = 1.3;
        shrub.add(trunk);
        for (let index = 0; index < 3; index++) {
            const crown = new THREE.Mesh(
                new THREE.DodecahedronGeometry(1.05 - index * 0.12, 0),
                grassMaterial
            );
            crown.position.set((index - 1) * 0.42, 2.3 + index * 0.35, 0);
            crown.scale.set(1, 1.15, 0.9);
            crown.castShadow = true;
            shrub.add(crown);
        }
        shrub.position.set(x, 0, z);
        scene.add(shrub);
    }
}

function addCover(x, z, width, height, depth) {
    const wood = new THREE.MeshStandardMaterial({ color: 0x69523a, roughness: 0.95 });
    const highlight = new THREE.MeshStandardMaterial({ color: 0x8e7048, roughness: 1 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), wood);
    box.position.set(x, height / 2, z);
    box.castShadow = true;
    box.receiveShadow = true;
    scene.add(box);
    blockers.push(box);

    const plank = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.13, depth + 0.04), highlight);
    plank.position.set(x, height * 0.73, z - depth * 0.12);
    plank.castShadow = true;
    scene.add(plank);

    for (const offset of [-0.32, 0, 0.32]) {
        const paint = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, height * 0.52, 0.025),
            new THREE.MeshStandardMaterial({ color: 0xb9a172, roughness: 1 })
        );
        paint.position.set(x + offset * width, height * 0.25, z + depth / 2 + 0.015);
        scene.add(paint);
    }
}

function createTarget(x, z, index) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);
    const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.11, 1.55, 8),
        new THREE.MeshStandardMaterial({ color: 0x534a37, roughness: 1 })
    );
    post.position.y = 0.78;
    post.castShadow = true;
    group.add(post);

    const board = new THREE.Mesh(
        new THREE.BoxGeometry(1.05, 1.08, 0.12),
        new THREE.MeshStandardMaterial({ color: 0xe9e1ce, roughness: 0.85 })
    );
    board.position.set(0, 1.48, 0);
    board.castShadow = true;
    board.receiveShadow = true;
    group.add(board);

    const discs = [];
    for (const [radius, color] of [
        [0.43, 0xe1dfd0],
        [0.32, 0x3c7883],
        [0.21, 0xe6a43e],
        [0.105, 0xc74a39]
    ]) {
        const disc = new THREE.Mesh(
            new THREE.CircleGeometry(radius, 32),
            new THREE.MeshStandardMaterial({ color, roughness: 0.8, side: THREE.DoubleSide })
        );
        disc.position.set(0, 1.49, 0.068 + (0.43 - radius) * 0.004);
        disc.userData.targetGroup = group;
        disc.userData.targetNumber = index + 1;
        disc.castShadow = false;
        group.add(disc);
        discs.push(disc);
    }

    group.traverse((part) => {
        if (part.isMesh && part.geometry.type === 'BoxGeometry') {
            blockers.push(part);
        }
    });
    group.userData.active = true;
    scene.add(group);
    return { group, discs, active: true };
}

function animate(now) {
    if (!renderer || !scene || !camera) {
        return;
    }

    const delta = Math.min((now - (lastFrameAt || now)) / 1000, 0.05);
    lastFrameAt = now;
    frameTime += delta;
    armMixer?.update(delta);
    updateReloadAnimation(now);
    if (playing && pointerLocked) {
        updateMovement(delta);
    }
    updateProjectiles(delta);
    renderer.render(scene, camera);
}

function updateMovement(delta) {
    const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
    movement.set(0, 0, 0);
    if (keys.has('KeyW')) movement.add(forward);
    if (keys.has('KeyS')) movement.sub(forward);
    if (keys.has('KeyD')) movement.add(right);
    if (keys.has('KeyA')) movement.sub(right);
    if (movement.lengthSq() === 0) {
        return;
    }

    movement.normalize().multiplyScalar(6.2 * delta);
    const nextX = THREE.MathUtils.clamp(camera.position.x + movement.x, -arenaBounds.x, arenaBounds.x);
    const nextZ = THREE.MathUtils.clamp(camera.position.z + movement.z, -arenaBounds.z, arenaBounds.z);
    if (!collidesWithCover(nextX, camera.position.z)) {
        camera.position.x = nextX;
    }
    if (!collidesWithCover(camera.position.x, nextZ)) {
        camera.position.z = nextZ;
    }
    const bob = Math.sin(frameTime * 10) * Math.min(movement.length() * 0.45, 0.025);
    camera.position.y = 1.72 + bob;
}

function collidesWithCover(x, z) {
    const radius = 0.42;
    return coverBounds.some((cover) =>
        Math.abs(x - cover.x) < cover.width / 2 + radius &&
        Math.abs(z - cover.z) < cover.depth / 2 + radius
    );
}

async function shoot() {
    const now = performance.now();
    if (!playing || !pointerLocked || reloading || victory || now - lastShotAt < 190) {
        return;
    }
    if (ammo === 0) {
        reload();
        return;
    }

    lastShotAt = now;
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hits = raycaster.intersectObjects(targetMeshes.filter((mesh) =>
        mesh.visible && mesh.userData.targetGroup.userData.active
    ), false);
    const blockersHit = raycaster.intersectObjects(blockers, false);
    let hit = hits[0];
    if (hit && blockersHit.length && blockersHit[0].distance < hit.distance) {
        hit = undefined;
    }

    const origin = camera.getWorldPosition(new THREE.Vector3());
    const direction = raycaster.ray.direction.clone();
    const destination = hit
        ? hit.point.clone()
        : origin.clone().addScaledVector(direction, 34);
    let outcome;
    try {
        const targetNumber = hit ? hit.object.userData.targetNumber : 0;
        outcome = await callback.invokeMethodAsync('Fire', targetNumber);
    } catch (error) {
        console.error('Could not register the shot in the C# game state.', error);
        return;
    }
    if (!outcome.fired) {
        ammo = outcome.ammo;
        return;
    }

    ammo = outcome.ammo;
    const ball = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x68d4c6, roughness: 0.48 })
    );
    ball.position.copy(origin);
    ball.castShadow = true;
    scene.add(ball);
    projectiles.push({ mesh: ball, origin, destination, elapsed: 0, duration: 0.24 });

    if (hit && outcome.taggedTarget) {
        const target = targets.find((entry) => entry.group === hit.object.userData.targetGroup);
        if (target?.active) {
            target.active = false;
            target.group.userData.active = false;
            addPaintSplat(target.group, hit.point, hit.face?.normal);
        }
    }
    victory = outcome.isComplete;
}

function addPaintSplat(targetGroup, point, normal) {
    const localPoint = targetGroup.worldToLocal(point.clone());
    const localNormal = normal
        ? targetGroup.worldToLocal(point.clone().add(normal.clone())).sub(localPoint).normalize()
        : new THREE.Vector3(0, 0, 1);
    const splat = new THREE.Mesh(
        new THREE.CircleGeometry(0.15, 9),
        new THREE.MeshStandardMaterial({ color: 0x49c7a9, roughness: 0.55, side: THREE.DoubleSide })
    );
    splat.position.copy(localPoint).addScaledVector(localNormal, 0.012);
    splat.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), localNormal);
    targetGroup.add(splat);
}

function updateProjectiles(delta) {
    for (let index = projectiles.length - 1; index >= 0; index--) {
        const projectile = projectiles[index];
        projectile.elapsed += delta;
        const progress = Math.min(projectile.elapsed / projectile.duration, 1);
        projectile.mesh.position.lerpVectors(projectile.origin, projectile.destination, progress);
        if (progress === 1) {
            scene.remove(projectile.mesh);
            projectile.mesh.geometry.dispose();
            projectile.mesh.material.dispose();
            projectiles.splice(index, 1);
        }
    }
}

function reload() {
    if (!playing || reloading || ammo === magazineSize || victory) {
        return;
    }

    void callback.invokeMethodAsync('BeginReload').then((started) => {
        if (!started) {
            return;
        }
        reloading = true;
        reloadStartedAt = performance.now();
        if (reloadAction) {
            reloadAction.reset();
            reloadAction.setLoop(THREE.LoopOnce, 1);
            reloadAction.clampWhenFinished = true;
            reloadAction.setEffectiveTimeScale(reloadAction.getClip().duration / (reloadDuration / 1000));
            reloadAction.play();
        }
        window.setTimeout(async () => {
            if (!playing) {
                reloading = false;
                return;
            }
            try {
                ammo = await callback.invokeMethodAsync('CompleteReload');
            } catch (error) {
                console.error('Could not complete the reload in the C# game state.', error);
            }
            reloading = false;
            reloadStartedAt = 0;
            if (reloadMagazine) {
                reloadMagazine.visible = false;
            }
            if (weaponMagazineRig && weaponMagazineObject) {
                weaponMagazineRig.position.set(0, 0, 0);
                weaponMagazineRig.rotation.set(0, 0, 0);
                weaponMagazineObject.visible = true;
            }
            if (weaponActionObject && weaponActionBasePosition && weaponActionBaseRotation) {
                weaponActionObject.position.copy(weaponActionBasePosition);
                weaponActionObject.rotation.copy(weaponActionBaseRotation);
            }
        }, reloadDuration);
    }).catch((error) => console.error('Could not begin the reload in the C# game state.', error));
}

function getActiveWeaponKind() {
    if (weaponClass.pistol.has(activeWeapon)) return 'pistol';
    if (weaponClass.smg.has(activeWeapon)) return 'smg';
    if (weaponClass.ar.has(activeWeapon)) return 'ar';
    if (weaponClass.launcher.has(activeWeapon)) return 'launcher';
    return 'marksman';
}

function updateReloadAnimation(now) {
    if (!reloadStartedAt) {
        if (reloadMagazine) reloadMagazine.visible = false;
        return;
    }

    const progress = THREE.MathUtils.clamp((now - reloadStartedAt) / reloadDuration, 0, 1);
    const kind = getActiveWeaponKind();
    reloadMagazine.visible = false;

    if (weaponMagazineRig && weaponMagazineObject) {
        if (weaponActionType === 'cylinder') {
            if (progress < 0.12) {
                weaponMagazineRig.position.set(0, 0, 0);
                weaponMagazineRig.rotation.set(0, 0, 0);
            } else if (progress < 0.58) {
                const open = THREE.MathUtils.smoothstep((progress - 0.12) / 0.46, 0, 1);
                weaponMagazineRig.position.set(open * 0.08, 0, open * 0.06);
                weaponMagazineRig.rotation.set(open * 0.55, 0, open * 0.28);
            } else {
                const close = 1 - THREE.MathUtils.smoothstep((progress - 0.58) / 0.42, 0, 1);
                weaponMagazineRig.position.set(close * 0.08, 0, close * 0.06);
                weaponMagazineRig.rotation.set(close * 0.55, 0, close * 0.28);
            }
            weaponMagazineObject.visible = true;
        } else {
            if (progress < 0.08) {
                weaponMagazineRig.position.set(0, 0, 0);
                weaponMagazineRig.rotation.set(0, 0, 0);
                weaponMagazineObject.visible = true;
            } else if (progress < 0.48) {
                const out = THREE.MathUtils.smoothstep((progress - 0.08) / 0.40, 0, 1);
                const drop = kind === 'pistol' ? 0.22 : kind === 'smg' ? 0.28 : kind === 'marksman' ? 0.34 : 0.30;
                weaponMagazineRig.position.set(-out * 0.08, -out * drop, out * 0.08);
                weaponMagazineRig.rotation.set(out * 0.42, 0, -out * 0.58);
                weaponMagazineObject.visible = out < 0.88;
            } else if (progress < 0.58) {
                weaponMagazineObject.visible = false;
            } else {
                const incoming = THREE.MathUtils.smoothstep((progress - 0.58) / 0.42, 0, 1);
                weaponMagazineObject.visible = true;
                const drop = kind === 'pistol' ? 0.22 : kind === 'smg' ? 0.28 : kind === 'marksman' ? 0.34 : 0.30;
                weaponMagazineRig.position.set(-0.08 * (1 - incoming), -drop * (1 - incoming), 0.08 * (1 - incoming));
                weaponMagazineRig.rotation.set(0.42 * (1 - incoming), 0, -0.58 * (1 - incoming));
            }
        }
    }

    if (weaponActionObject) {
        const actionBack = progress >= 0.18 && progress < 0.58
            ? THREE.MathUtils.smoothstep((progress - 0.18) / 0.40, 0, 1)
            : progress >= 0.58
                ? 1 - THREE.MathUtils.smoothstep((progress - 0.58) / 0.32, 0, 1)
                : 0;
        if (weaponActionType === 'slide') {
            weaponActionObject.position.copy(weaponActionBasePosition);
            weaponActionObject.position.z += actionBack * (kind === 'pistol' ? 0.025 : 0.035);
        } else if (weaponActionType === 'cylinder') {
            weaponActionObject.rotation.copy(weaponActionBaseRotation);
            weaponActionObject.rotation.z += actionBack * 0.18;
        } else {
            weaponActionObject.position.copy(weaponActionBasePosition);
            weaponActionObject.position.z += actionBack * (kind === 'marksman' ? 0.045 : 0.032);
        }
    }

}

function onKeyDown(event) {
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'Space'].includes(event.code)) {
        event.preventDefault();
    }
    keys.add(event.code);
    if (event.code === 'KeyR' && !event.repeat) {
        reload();
    }
}

function onKeyUp(event) {
    keys.delete(event.code);
}

function onMouseMove(event) {
    if (!playing || !pointerLocked) {
        return;
    }

    yaw -= event.movementX * 0.0022;
    pitch = THREE.MathUtils.clamp(pitch - event.movementY * 0.002, -1.32, 1.32);
    camera.rotation.set(pitch, yaw, 0, 'YXZ');
}

function onMouseDown(event) {
    if (!playing) {
        return;
    }
    if (!pointerLocked) {
        void renderer.domElement.requestPointerLock();
        return;
    }
    if (event.button === 0) {
        shoot();
    }
}

function onPointerLockChange() {
    pointerLocked = document.pointerLockElement === renderer?.domElement;
    document.documentElement.classList.toggle('pointer-locked', pointerLocked);
}

function resize() {
    if (!renderer || !camera) {
        return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
}

function preventContextMenu(event) {
    event.preventDefault();
}

function removeChildren(parent) {
    while (parent.children.length) {
        const child = parent.children[0];
        parent.remove(child);
        disposeObject(child);
    }
}

function disposeObject(object) {
    object.traverse?.((part) => {
        if (part.geometry) {
            part.geometry.dispose();
        }
        if (Array.isArray(part.material)) {
            part.material.forEach((material) => material.dispose());
        } else if (part.material) {
            part.material.dispose();
        }
    });
}
