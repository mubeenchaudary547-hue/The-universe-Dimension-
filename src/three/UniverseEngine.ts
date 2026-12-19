import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as satellite from 'satellite.js';
import {
  BlackHoleTarget,
  CosmosMode,
  EarthMarker,
  EarthMeasureMode,
  GeoPoint,
  LayerVisibility,
  QualityPreset,
  ScaleMode,
} from '../types/cosmos';
import { getGlobalEarthMapUrl, getPlanetMosaicUrl } from '../utils/apiConfig';
import {
  EARTH_CITIES,
  MARS_FEATURES,
  PLANET_ORBITS,
  PlanetOrbitElement,
} from '../data/catalog';
import { getPlanetMapById } from '../data/planetMaps';
import { SATELLITE_CATALOG } from '../data/satellites';
import {
  CONSTANTS,
  computeKeplerianPosition,
  latLonToVector3,
  toJulianDate,
  vector3ToLatLon,
} from '../physics/astroMath';
import {
  PlanetTextureSet,
  createCeresTextures,
  createDeepSpaceSkyTexture,
  createEarthTextures,
  createEuropaTextures,
  createGlowSpriteTexture,
  createJupiterTexture,
  createMarsTextures,
  createMercuryTextures,
  createMoonTextures,
  createNeptuneTexture,
  createPlanetTextureSetById,
  createPlutoTextures,
  createSaturnRingTexture,
  createSaturnTexture,
  createSimplePlanetTexture,
  createStarSpriteTexture,
  createSunTexture,
  createTitanTextures,
  createVenusTextures,
} from './proceduralTextures';
import { buildISSModel, buildJWSTModel, buildVoyagerModel } from './spacecraftModels';

export interface EngineCallbacks {
  onSelectObject?: (id: string) => void;
  onEarthHover?: (coord: GeoPoint | null) => void;
  onEarthClick?: (coord: GeoPoint) => void;
  onSelectMarsFeature?: (id: string) => void;
  onPlanetMapHover?: (coord: GeoPoint | null) => void;
  onPlanetMapClick?: (coord: GeoPoint) => void;
  onSelectPlanetMapFeature?: (id: string) => void;
  onSelectSatellite?: (id: string) => void;
  onSelectVoyager?: (id: 'voyager1' | 'voyager2') => void;
  onSimDateChange?: (iso: string) => void;
  onSatTelemetry?: (
    positions: Record<string, { lat: number; lon: number; altKm: number; velKms: number }>
  ) => void;
}

export interface TesseractAngles {
  xw: number;
  yw: number;
  zw: number;
  xy: number;
  autoRotate: boolean;
}

export interface GravitySimParams {
  massSolar: number; // 0.2 to 5.0 M_sun
  initialRadiusAU: number; // 0.5 to 3.0 AU
  initialVelocityKms: number; // 10 to 65 km/s
  paused: boolean;
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _v3A = new THREE.Vector3();
const _v3B = new THREE.Vector3();
const _v3C = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function createLatLonGrid(radius: number, color = 0x38bdf8, opacity = 0.2): THREE.Group {
  const grp = new THREE.Group();
  const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity });
  for (let lat = -75; lat <= 75; lat += 15) {
    const pts: THREE.Vector3[] = [];
    for (let lon = -180; lon <= 180; lon += 6) {
      const [x, y, z] = latLonToVector3(lat, lon, radius);
      pts.push(new THREE.Vector3(x, y, z));
    }
    grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  }
  for (let lon = -180; lon < 180; lon += 15) {
    const pts: THREE.Vector3[] = [];
    for (let lat = -90; lat <= 90; lat += 5) {
      const [x, y, z] = latLonToVector3(lat, lon, radius);
      pts.push(new THREE.Vector3(x, y, z));
    }
    grp.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat));
  }
  return grp;
}

function createAtmosphereMesh(radius: number, colorHex: string, intensity = 0.72): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      glowColor: { value: new THREE.Color(colorHex) },
      intensity: { value: intensity },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      uniform float intensity;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float rim = pow(max(0.0, 0.68 - dot(vNormal, viewDir)), 4.2);
        gl_FragColor = vec4(glowColor, rim * intensity);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 56, 36), mat);
}

function buildRadialRingGeometry(innerR: number, outerR: number, segments = 96): THREE.RingGeometry {
  const geo = new THREE.RingGeometry(innerR, outerR, segments, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    const t = (r - innerR) / (outerR - innerR);
    uv.setXY(i, t, 0.5);
  }
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function buildSpiralGalaxy(
  starCount: number,
  radius: number,
  arms: number,
  spin: number,
  coreColor: string,
  armColor: string,
  dustColor: string,
  spriteTex: THREE.Texture
): THREE.Points {
  const positions = new Float32Array(starCount * 3);
  const colors = new Float32Array(starCount * 3);
  const cCore = new THREE.Color(coreColor);
  const cArm = new THREE.Color(armColor);
  const cDust = new THREE.Color(dustColor);
  const cTmp = new THREE.Color();

  for (let i = 0; i < starCount; i++) {
    const i3 = i * 3;
    const frac = Math.pow(Math.random(), 1.65);
    const r = frac * radius;
    const armAngle = ((i % arms) / arms) * Math.PI * 2;
    const spinAngle = r * spin;
    const spread = (0.15 + frac * 0.85) * radius * 0.14;
    const rx = (Math.random() - 0.5) * 2 * spread * Math.random();
    const ry = (Math.random() - 0.5) * 2 * radius * 0.06 * Math.exp(-frac * 2.2);
    const rz = (Math.random() - 0.5) * 2 * spread * Math.random();

    positions[i3] = Math.cos(armAngle + spinAngle) * r + rx;
    positions[i3 + 1] = ry;
    positions[i3 + 2] = Math.sin(armAngle + spinAngle) * r + rz;

    if (frac < 0.25) {
      cTmp.copy(cCore).lerp(cArm, frac * 2.4);
    } else if (i % 7 === 0) {
      cTmp.copy(cDust);
    } else {
      cTmp.copy(cCore).lerp(cArm, Math.min(1, frac * 1.15));
    }
    colors[i3] = cTmp.r;
    colors[i3 + 1] = cTmp.g;
    colors[i3 + 2] = cTmp.b;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.PointsMaterial({
    size: radius * 0.015,
    map: spriteTex,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  return new THREE.Points(geo, mat);
}

export class UniverseEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private callbacks: EngineCallbacks;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private mode: CosmosMode = 'solar';
  private scaleMode: ScaleMode = 'presentation';
  private quality: QualityPreset = 'high';
  private simSpeedDaysPerSec = 4.0;
  private isPaused = false;
  private simDate = new Date();
  private lastClockTime = performance.now();
  private elapsedSec = 0;
  private lastUiSync = 0;
  private frameId = 0;
  private disposed = false;

  // Smooth camera transition targets
  private camTransition: {
    active: boolean;
    targetPos: THREE.Vector3;
    targetLook: THREE.Vector3;
    followId: string | null;
  } = {
    active: false,
    targetPos: new THREE.Vector3(),
    targetLook: new THREE.Vector3(),
    followId: null,
  };

  // Module scene groups
  private starfield!: THREE.Points;
  private starfieldMat?: THREE.ShaderMaterial;
  private universeGroup = new THREE.Group();
  private universeHorizonMat?: THREE.ShaderMaterial;
  private solarGroup = new THREE.Group();
  private earthGroup = new THREE.Group();
  private marsGroup = new THREE.Group();
  private planetMapGroup = new THREE.Group();
  private blackHoleGroup = new THREE.Group();
  private bhPlasmaRing?: THREE.Points;
  private spacetime4dGroup = new THREE.Group();
  private gravityGroup = new THREE.Group();
  private satellitesGroup = new THREE.Group();
  private voyagerGroup = new THREE.Group();

  // Dynamic references
  private planetNodes = new Map<
    string,
    {
      orbit: PlanetOrbitElement;
      mesh: THREE.Mesh;
      pivot: THREE.Group;
      orbitLine: THREE.Line;
      atmosphere?: THREE.Mesh;
      clouds?: THREE.Mesh;
      moonPivot?: THREE.Group;
    }
  >();
  private sunSurfaceMat?: THREE.ShaderMaterial;
  private sunCoronaMat?: THREE.ShaderMaterial;
  private asteroidBelt?: THREE.InstancedMesh;
  private kuiperBelt?: THREE.InstancedMesh;
  private cometMesh?: THREE.Group;
  private cometOrbitLine?: THREE.Line;
  private clickableObjects: THREE.Object3D[] = [];

  // Earth Explorer dynamic references
  private earthSphere!: THREE.Mesh;
  private earthClouds!: THREE.Mesh;
  private earthAtmo!: THREE.Mesh;
  private earthGrid!: THREE.Group;
  private earthNightMesh!: THREE.Mesh;
  private earthNightMat!: THREE.ShaderMaterial;
  private earthSunLight!: THREE.DirectionalLight;
  private earthSunDir = new THREE.Vector3(1, 0.22, 0.5).normalize();
  private earthSolarHour = 12.0;
  private earthDayCycleAuto = false;
  private earthMarkerGroup = new THREE.Group();
  private earthFocusGroup = new THREE.Group();
  private earthMeasureGroup = new THREE.Group();
  private earthMeasureMode: EarthMeasureMode = 'none';
  private earthLiveTextureLoaded = false;
  private earthBaseMap?: THREE.Texture;
  private earthActiveGibsLayerId: string | null = null;
  private earthGibsRequestToken = 0;
  private marsLiveTextureLoaded = false;
  private realPlanetMaps = new Map<string, THREE.Texture>();
  private realPlanetMapLoading = new Set<string>();

  // Mars dynamic references
  private marsSphere!: THREE.Mesh;
  private marsGrid!: THREE.Group;
  private marsFeatureGroup = new THREE.Group();

  // Universal Planet Map dynamic references
  private planetMapId = 'jupiter';
  private planetMapSphere?: THREE.Mesh;
  private planetMapClouds?: THREE.Mesh;
  private planetMapAtmo?: THREE.Mesh;
  private planetMapRings?: THREE.Mesh;
  private planetMapGrid?: THREE.Group;
  private planetMapFeatureGroup = new THREE.Group();
  private planetMapSunLight!: THREE.DirectionalLight;
  private planetMapSolarHour = 10.5;
  private planetMapDayAuto = false;
  private planetMapTextureCache = new Map<string, PlanetTextureSet>();
  private planetMapDataUrls = new Map<string, string>();
  private sharedSaturnRingTex?: THREE.CanvasTexture;

  // Black Hole dynamic references
  private bhShaderMat!: THREE.ShaderMaterial;
  private bhJetGroup = new THREE.Group();
  private bhWellMesh!: THREE.LineSegments;
  private bhLightPaths = new THREE.Group();
  private bhWormholeGroup = new THREE.Group();
  private bhTarget: BlackHoleTarget = 'sgrA';

  // 4D Tesseract dynamic references
  private tesseractLines!: THREE.LineSegments;
  private tesseractVertsMesh!: THREE.InstancedMesh;
  private tesseractEdges: Array<[number, number]> = [];
  private tesseractBase4D: Array<[number, number, number, number]> = [];
  private tesseractAngles: TesseractAngles = { xw: 0.4, yw: 0.25, zw: 0, xy: 0, autoRotate: true };

  // Interactive 3D Gravity Simulator references
  private gravParams: GravitySimParams = {
    massSolar: 1.0,
    initialRadiusAU: 1.0,
    initialVelocityKms: 29.78,
    paused: false,
  };
  private gravCentralMesh!: THREE.Mesh;
  private gravWellLines!: THREE.LineSegments;
  private gravProbeMesh!: THREE.Mesh;
  private gravTrailLine!: THREE.Line;
  private gravTrailPts: THREE.Vector3[] = [];
  private gravState = { x: 1.0, z: 0.0, vx: 0.0, vz: 29.78 }; // AU and km/s

  // Satellites dynamic references
  private satGlobe!: THREE.Mesh;
  private satObjects = new Map<
    string,
    {
      satrec?: satellite.SatRec;
      marker: THREE.Object3D;
      orbitLine: THREE.Line;
      color: number;
    }
  >();
  private selectedSatelliteId = 'iss';
  private satLastUpdate = 0;
  private satNadirLine?: THREE.Line;

  // Voyager references
  private voyagerModels = new Map<string, THREE.Object3D>();
  private voyagerMilestoneCoords = new Map<string, THREE.Vector3>();
  private voyagerHelioMat?: THREE.ShaderMaterial;
  private layers: LayerVisibility = {
    orbits: true,
    labels: true,
    asteroids: true,
    grid: true,
    atmosphere: true,
    clouds: true,
    nightLights: true,
    constellations: true,
  };

  private maxAniso = 4;
  private glowTex: THREE.CanvasTexture;
  private starSpriteTex: THREE.CanvasTexture;
  private resizeObserver?: ResizeObserver;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x02040a);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.08, 4500);
    this.camera.position.set(0, 42, 82);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.maxAniso = this.renderer.capabilities.getMaxAnisotropy();

    // Subtle PBR environment reflections for metallic spacecraft models
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.container.appendChild(this.renderer.domElement);

    // WebGL context safety
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 900;
    this.controls.addEventListener('start', () => {
      this.camTransition.active = false;
      this.camTransition.followId = null;
    });

    // Balanced cool sky fill for spacecraft & night-side legibility without flattening contrast
    const hemi = new THREE.HemisphereLight(0xb8d4ff, 0x101828, 0.34);
    this.scene.add(hemi);

    this.glowTex = createGlowSpriteTexture('rgba(255,255,255,1)', 'rgba(180,220,255,0.34)');
    this.starSpriteTex = createStarSpriteTexture();

    this.buildStarfield();
    this.buildUniverseScene();
    this.buildSolarSystemScene();
    this.buildEarthExplorerScene();
    this.buildMarsExplorerScene();
    this.buildPlanetMapScene();
    this.buildBlackHoleScene();
    this.buildSpacetime4DScene();
    this.buildGravitySimScene();
    this.buildSatellitesScene();
    this.buildVoyagerScene();

    this.scene.add(
      this.universeGroup,
      this.solarGroup,
      this.earthGroup,
      this.marsGroup,
      this.planetMapGroup,
      this.blackHoleGroup,
      this.spacetime4dGroup,
      this.gravityGroup,
      this.satellitesGroup,
      this.voyagerGroup
    );

    this.setMode('solar', false);
    this.bindEvents();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.tick();
  }

  private bindEvents() {
    const dom = this.renderer.domElement;
    let pointerDownPos = { x: 0, y: 0 };

    dom.addEventListener('pointerdown', (e) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    let lastHover = 0;
    dom.addEventListener('pointermove', (e) => {
      if (this.mode !== 'earth' && this.mode !== 'planetmap') return;
      const now = performance.now();
      if (now - lastHover < 60) return;
      lastHover = now;
      this.updatePointer(e);
      this.raycaster.setFromCamera(this.pointer, this.camera);
      if (this.mode === 'earth') {
        const hit = this.raycaster.intersectObject(this.earthSphere, false);
        if (hit.length > 0) {
          const pt = this.earthSphere.worldToLocal(hit[0].point.clone());
          this.callbacks.onEarthHover?.(vector3ToLatLon(pt.x, pt.y, pt.z));
        } else {
          this.callbacks.onEarthHover?.(null);
        }
      } else if (this.mode === 'planetmap' && this.planetMapSphere) {
        const hit = this.raycaster.intersectObject(this.planetMapSphere, false);
        if (hit.length > 0) {
          const pt = this.planetMapSphere.worldToLocal(hit[0].point.clone());
          this.callbacks.onPlanetMapHover?.(vector3ToLatLon(pt.x, pt.y, pt.z));
        } else {
          this.callbacks.onPlanetMapHover?.(null);
        }
      }
    });

    dom.addEventListener('pointerup', (e) => {
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return; // Ignore drag orbits
      this.handleClick(e, false);
    });

    dom.addEventListener('dblclick', (e) => {
      this.handleClick(e, true);
    });

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    window.addEventListener('resize', this.handleResize);
  }

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.starfieldMat) {
      this.starfieldMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    }
  };

  private updatePointer(e: MouseEvent | PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handleClick(e: MouseEvent, isDouble: boolean) {
    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);

    if (this.mode === 'earth') {
      // Check city/marker hits first
      const markerHits = this.raycaster.intersectObjects(this.earthMarkerGroup.children, true);
      if (markerHits.length > 0 && this.earthMeasureMode === 'none') {
        const obj = markerHits[0].object;
        if (obj.userData.cityId) {
          this.flyToEarthCoord(obj.userData.lat, obj.userData.lon, 15.5);
          this.callbacks.onEarthClick?.({ lat: obj.userData.lat, lon: obj.userData.lon });
          return;
        }
      }
      const hit = this.raycaster.intersectObject(this.earthSphere, false);
      if (hit.length > 0) {
        const local = this.earthSphere.worldToLocal(hit[0].point.clone());
        const coord = vector3ToLatLon(local.x, local.y, local.z);
        this.callbacks.onEarthClick?.(coord);
        if (isDouble) {
          this.flyToEarthCoord(coord.lat, coord.lon, 15.5);
        }
      }
      return;
    }

    if (this.mode === 'mars') {
      const featureHits = this.raycaster.intersectObjects(this.marsFeatureGroup.children, true);
      if (featureHits.length > 0) {
        const id = featureHits[0].object.userData.marsFeatureId;
        if (id) {
          this.callbacks.onSelectMarsFeature?.(id);
          const f = MARS_FEATURES.find((m) => m.id === id);
          if (f) this.flyToMarsCoord(f.lat, f.lon, 17);
          return;
        }
      }
      return;
    }

    if (this.mode === 'planetmap') {
      const featureHits = this.raycaster.intersectObjects(this.planetMapFeatureGroup.children, true);
      if (featureHits.length > 0) {
        const id = featureHits[0].object.userData.planetFeatureId;
        if (id) {
          this.callbacks.onSelectPlanetMapFeature?.(id);
          const def = getPlanetMapById(this.planetMapId);
          const f = def?.features.find((item) => item.id === id);
          if (f) this.flyToPlanetMapCoord(f.lat, f.lon, 17.5);
          return;
        }
      }
      if (this.planetMapSphere) {
        const hit = this.raycaster.intersectObject(this.planetMapSphere, false);
        if (hit.length > 0) {
          const local = this.planetMapSphere.worldToLocal(hit[0].point.clone());
          const coord = vector3ToLatLon(local.x, local.y, local.z);
          this.callbacks.onPlanetMapClick?.(coord);
          if (isDouble) {
            this.flyToPlanetMapCoord(coord.lat, coord.lon, 16.5);
          }
        }
      }
      return;
    }

    // Raycast active mode clickable targets
    const activeGroup = this.getActiveGroup();
    const hits = this.raycaster.intersectObjects(this.clickableObjects, true);
    const validHit = hits.find((h) => this.isDescendantOf(h.object, activeGroup));
    if (validHit) {
      let curr: THREE.Object3D | null = validHit.object;
      while (curr && !curr.userData.cosmosId && !curr.userData.satId && !curr.userData.voyagerId) {
        curr = curr.parent;
      }
      if (!curr) return;
      if (curr.userData.satId) {
        this.selectSatellite(curr.userData.satId);
        this.callbacks.onSelectSatellite?.(curr.userData.satId);
        return;
      }
      if (curr.userData.voyagerId) {
        this.callbacks.onSelectVoyager?.(curr.userData.voyagerId);
        this.focusObject(curr.userData.voyagerId);
        return;
      }
      if (curr.userData.cosmosId) {
        this.callbacks.onSelectObject?.(curr.userData.cosmosId);
        if (isDouble) this.focusObject(curr.userData.cosmosId);
      }
    }
  }

  private isDescendantOf(obj: THREE.Object3D, parent: THREE.Object3D): boolean {
    let curr: THREE.Object3D | null = obj;
    while (curr) {
      if (curr === parent) return true;
      curr = curr.parent;
    }
    return false;
  }

  private getActiveGroup(): THREE.Group {
    switch (this.mode) {
      case 'universe': return this.universeGroup;
      case 'solar': return this.solarGroup;
      case 'earth': return this.earthGroup;
      case 'mars': return this.marsGroup;
      case 'planetmap': return this.planetMapGroup;
      case 'blackhole': return this.blackHoleGroup;
      case 'spacetime4d': return this.spacetime4dGroup;
      case 'gravity': return this.gravityGroup;
      case 'satellites': return this.satellitesGroup;
      case 'voyager': return this.voyagerGroup;
    }
  }

  private buildStarfield() {
    // High-resolution Milky Way nebula sky sphere
    const skyTex = createDeepSpaceSkyTexture(this.maxAniso);
    const skySphere = new THREE.Mesh(
      new THREE.SphereGeometry(2200, 64, 36),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, depthWrite: false })
    );
    this.scene.add(skySphere);

    // Multi-size spectral twinkling pinpoint starfield via custom GLSL
    const count = 7200;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const starPalette = [0xa8ccff, 0xd8e8ff, 0xffffff, 0xfff3dc, 0xffd29f, 0x90dcff];
    for (let i = 0; i < count; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * 2 * Math.PI;
      const phi = Math.acos(2 * v - 1);
      const r = 1350 + Math.random() * 680;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      _color.setHex(starPalette[i % starPalette.length]);
      const dim = 0.5 + Math.pow(Math.random(), 0.72) * 0.65;
      col[i * 3] = _color.r * dim;
      col[i * 3 + 1] = _color.g * dim;
      col[i * 3 + 2] = _color.b * dim;
      sizes[i] = 1.15 + Math.pow(Math.random(), 3.2) * 3.8;
      phases[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.starfieldMat = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        uPixelRatio: { value: this.renderer.getPixelRatio() },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        varying vec3 vColor;
        varying float vTwinkle;
        uniform float time;
        uniform float uPixelRatio;
        void main() {
          vColor = color;
          vTwinkle = 0.78 + 0.22 * sin(time * 1.45 + aPhase);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(aSize * uPixelRatio * (1150.0 / max(280.0, -mv.z)), 1.0, 7.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = exp(-d * d * 34.0);
          float halo = pow(max(0.0, 1.0 - d * 2.0), 3.6) * 0.48;
          float alpha = clamp(core + halo, 0.0, 1.0);
          gl_FragColor = vec4(vColor * (0.95 + core * 0.65), alpha * vTwinkle);
        }
      `,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.starfield = new THREE.Points(geo, this.starfieldMat);
    this.scene.add(this.starfield);
  }

  private buildUniverseScene() {
    // 0. Observable Universe Cosmic Microwave Background (CMB) Horizon Shell
    this.universeHorizonMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = normalize(wp.xyz);
          vec4 mv = viewMatrix * wp;
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec3 vViewPos;
        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float noise(vec3 x) {
          vec3 i = floor(x); vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        void main() {
          float n1 = noise(vWorldPos * 4.5 + vec3(time * 0.015, 0.0, 0.0));
          float n2 = noise(vWorldPos * 9.5 - vec3(0.0, time * 0.012, 0.0));
          float aniso = n1 * 0.65 + n2 * 0.35;
          vec3 cool = vec3(0.08, 0.24, 0.58);
          vec3 mid = vec3(0.14, 0.56, 0.78);
          vec3 warm = vec3(0.76, 0.52, 0.22);
          vec3 col = mix(cool, mid, smoothstep(0.28, 0.62, aniso));
          col = mix(col, warm, smoothstep(0.62, 0.88, aniso) * 0.7);
          float rim = pow(max(0.0, 1.0 - abs(dot(normalize(vNormal), normalize(vViewPos)))), 2.8);
          float alpha = 0.008 + rim * 0.40;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    });
    const horizonShell = new THREE.Mesh(new THREE.SphereGeometry(225, 64, 40), this.universeHorizonMat);
    this.universeGroup.add(horizonShell);

    const horizonRingGeo = new THREE.TorusGeometry(225, 0.32, 10, 160);
    const horizonRingMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28 });
    const hEq = new THREE.Mesh(horizonRingGeo, horizonRingMat);
    hEq.rotation.x = Math.PI / 2;
    const hMer = new THREE.Mesh(horizonRingGeo, horizonRingMat);
    this.universeGroup.add(hEq, hMer);

    // 1. Milky Way Spiral Galaxy (crisp pinpoint stars + tight core bulge)
    const milkyWay = buildSpiralGalaxy(
      14000,
      38,
      4,
      0.16,
      '#fff5dc',
      '#7cbcff',
      '#c4875e',
      this.starSpriteTex
    );
    milkyWay.rotation.x = 0.25;
    milkyWay.userData.cosmosId = 'milky-way';
    this.universeGroup.add(milkyWay);

    const mwCore = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(255,246,220,0.92)', 'rgba(251,191,36,0.16)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    mwCore.scale.set(16, 12, 1);
    milkyWay.add(mwCore);

    const mwHit = new THREE.Mesh(
      new THREE.SphereGeometry(18, 16, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    mwHit.userData.cosmosId = 'milky-way';
    this.universeGroup.add(mwHit);
    this.clickableObjects.push(mwHit);

    // 2. Andromeda Galaxy (M31)
    const andromeda = buildSpiralGalaxy(
      9500,
      31,
      2,
      0.22,
      '#ffedd5',
      '#9cb4ff',
      '#b5927a',
      this.starSpriteTex
    );
    andromeda.position.set(84, 22, -62);
    andromeda.rotation.set(0.95, 0.2, -0.5);
    this.universeGroup.add(andromeda);

    const m31Core = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(255,238,200,0.92)', 'rgba(147,197,253,0.2)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    m31Core.scale.set(18, 14, 1);
    andromeda.add(m31Core);

    const m31Hit = new THREE.Mesh(
      new THREE.SphereGeometry(16, 16, 12),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    m31Hit.position.copy(andromeda.position);
    m31Hit.userData.cosmosId = 'andromeda';
    this.universeGroup.add(m31Hit);
    this.clickableObjects.push(m31Hit);

    // 3. M87 Elliptical Galaxy with relativistic polar jet
    const m87Pos = new THREE.Vector3(-120, -18, -90);
    const m87Halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(255,224,165,0.95)', 'rgba(245,158,11,0.28)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    m87Halo.scale.set(48, 48, 1);
    m87Halo.position.copy(m87Pos);
    m87Halo.userData.cosmosId = 'm87-galaxy';
    this.universeGroup.add(m87Halo);
    this.clickableObjects.push(m87Halo);

    const m87Jet = new THREE.Mesh(
      new THREE.ConeGeometry(1.1, 34, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    m87Jet.position.copy(m87Pos).add(new THREE.Vector3(8, 12, 5));
    m87Jet.rotation.z = -0.55;
    this.universeGroup.add(m87Jet);

    // 4. Curved Cosmic Web filament network + cluster nodes + micro-galaxy scatter
    const nodes: THREE.Vector3[] = [
      new THREE.Vector3(0, 0, 0),
      m31Hit.position.clone(),
      m87Pos.clone(),
      new THREE.Vector3(-60, 48, 82),   // Laniakea Great Attractor focus
      new THREE.Vector3(114, -40, 78),
      new THREE.Vector3(38, 76, -135),
      new THREE.Vector3(-140, 52, 24),
      new THREE.Vector3(15, -70, -112),
      new THREE.Vector3(145, 28, -130),
      new THREE.Vector3(-92, -60, 122),
      new THREE.Vector3(-25, 118, -32),
      new THREE.Vector3(75, -108, -28),
    ];

    const microGalPos: number[] = [];
    const microGalCol: number[] = [];

    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const dist = nodes[i].distanceTo(nodes[j]);
        if (dist < 175) {
          const mid = nodes[i].clone().lerp(nodes[j], 0.5);
          const arch = new THREE.Vector3(
            Math.sin(i * 3.1 + j) * 14,
            Math.cos(j * 2.3 + i) * 14,
            Math.sin(i + j * 1.7) * 14
          );
          mid.add(arch);
          const curve = new THREE.QuadraticBezierCurve3(nodes[i], mid, nodes[j]);
          const pts = curve.getPoints(24);
          this.universeGroup.add(
            new THREE.Line(
              new THREE.BufferGeometry().setFromPoints(pts),
              new THREE.LineBasicMaterial({ color: i === 3 || j === 3 ? 0x60a5fa : 0x3b82f6, transparent: true, opacity: 0.36 })
            )
          );
          // Populate crisp unresolved galaxies along cosmic web filaments
          for (let k = 0; k < 28; k++) {
            const p = curve.getPoint(Math.random());
            const jitter = 6.5;
            microGalPos.push(
              p.x + (Math.random() - 0.5) * jitter,
              p.y + (Math.random() - 0.5) * jitter,
              p.z + (Math.random() - 0.5) * jitter
            );
            const warm = Math.random() > 0.65;
            microGalCol.push(warm ? 1.0 : 0.58, warm ? 0.86 : 0.82, warm ? 0.68 : 1.0);
          }
        }
      }
      if (i >= 3) {
        const isLaniakea = i === 3;
        const cluster = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: createGlowSpriteTexture(
              isLaniakea ? 'rgba(125,211,252,0.92)' : 'rgba(160,210,255,0.78)',
              isLaniakea ? 'rgba(56,189,248,0.18)' : 'rgba(56,189,248,0.09)'
            ),
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        cluster.scale.set(isLaniakea ? 32 : 20, isLaniakea ? 32 : 20, 1);
        cluster.position.copy(nodes[i]);
        cluster.userData.cosmosId = isLaniakea ? 'laniakea' : 'observable-universe';
        this.universeGroup.add(cluster);
        this.clickableObjects.push(cluster);
      }
    }

    const mgGeo = new THREE.BufferGeometry();
    mgGeo.setAttribute('position', new THREE.Float32BufferAttribute(microGalPos, 3));
    mgGeo.setAttribute('color', new THREE.Float32BufferAttribute(microGalCol, 3));
    this.universeGroup.add(
      new THREE.Points(
        mgGeo,
        new THREE.PointsMaterial({
          size: 1.05,
          map: this.starSpriteTex,
          vertexColors: true,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        })
      )
    );

    // 5. Multi-layered Volumetric Nebulae & Star Cluster markers around Milky Way neighborhood
    const nebulaMarkers: Array<{ id: string; pos: [number, number, number]; core: string; outer: string; size: number }> = [
      { id: 'eagle-nebula', pos: [14, 2.8, 12], core: 'rgba(94,234,212,0.9)', outer: 'rgba(245,158,11,0.18)', size: 8.5 },
      { id: 'orion-nebula', pos: [-11, -1.6, 15], core: 'rgba(56,189,248,0.92)', outer: 'rgba(168,85,247,0.18)', size: 7.5 },
      { id: 'pleiades', pos: [8, 1.4, -13], core: 'rgba(186,230,253,0.95)', outer: 'rgba(59,130,246,0.2)', size: 6.5 },
    ];
    nebulaMarkers.forEach((n) => {
      const grp = new THREE.Group();
      grp.position.set(...n.pos);
      for (let i = 0; i < 4; i++) {
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: createGlowSpriteTexture(i === 0 ? n.core : n.outer, 'rgba(15,23,42,0)'),
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const s = n.size * (i === 0 ? 1.0 : 0.75 + i * 0.25);
        sp.scale.set(s, s * (i === 0 ? 1 : 0.78), 1);
        sp.position.set(
          (i === 0 ? 0 : (i - 2) * 1.1),
          (i === 0 ? 0 : (i % 2 === 0 ? 0.6 : -0.5)),
          (i === 0 ? 0 : (i - 1.5) * 0.5)
        );
        grp.add(sp);
      }
      const hit = new THREE.Mesh(
        new THREE.SphereGeometry(n.size * 0.65, 12, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hit.userData.cosmosId = n.id;
      grp.add(hit);
      this.universeGroup.add(grp);
      this.clickableObjects.push(hit);
    });
  }

  private createAnimatedSunMaterial(): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vPos;
        varying vec3 vViewPos;
        void main() {
          vPos = position;
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec3 vNormal;
        varying vec3 vPos;
        varying vec3 vViewPos;
        float hash(vec3 p) {
          p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }
        float noise(vec3 x) {
          vec3 i = floor(x);
          vec3 f = fract(x);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
                mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
            mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) {
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.12; a *= 0.5; }
          return v;
        }
        void main() {
          vec3 p = normalize(vPos) * 5.2 + vec3(time * 0.08, -time * 0.045, time * 0.06);
          float g1 = fbm(p);
          float g2 = fbm(p * 2.35 - vec3(time * 0.12, time * 0.07, 0.0));
          float gran = clamp(g1 * 0.58 + g2 * 0.48, 0.0, 1.0);
          float sunspot = smoothstep(0.26, 0.37, g1);
          vec3 viewDir = normalize(vViewPos);
          float ndv = max(0.0, dot(vNormal, viewDir));
          float limb = pow(ndv, 0.48);
          float rimGlow = pow(1.0 - ndv, 3.0);
          vec3 hot = vec3(1.0, 0.97, 0.78);
          vec3 mid = vec3(1.0, 0.56, 0.12);
          vec3 cool = vec3(0.72, 0.19, 0.03);
          vec3 col = mix(cool, mid, gran);
          col = mix(col, hot, pow(gran, 2.0) * 0.95);
          col *= (0.42 + 0.58 * sunspot) * (0.62 + 0.48 * limb);
          col += vec3(1.0, 0.68, 0.22) * rimGlow * 0.78;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
  }

  private buildSolarSystemScene() {
    // 1. Sun with live animated GLSL plasma photosphere, Fresnel corona & central PointLight
    this.sunSurfaceMat = this.createAnimatedSunMaterial();
    const sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(5.2, 64, 42),
      this.sunSurfaceMat
    );
    sunMesh.userData.cosmosId = 'sun';
    this.solarGroup.add(sunMesh);
    this.clickableObjects.push(sunMesh);
    void createSunTexture;

    this.sunCoronaMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 v = normalize(vViewPos);
          float pulse = 0.94 + 0.06 * sin(time * 1.8);
          float rim = pow(max(0.0, 0.72 - dot(vNormal, v)), 3.2) * pulse;
          vec3 col = mix(vec3(1.0, 0.48, 0.09), vec3(1.0, 0.92, 0.62), rim);
          gl_FragColor = vec4(col, rim * 0.82);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const corona = new THREE.Mesh(new THREE.SphereGeometry(6.15, 48, 32), this.sunCoronaMat);
    this.solarGroup.add(corona);

    const sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(255,230,165,0.85)', 'rgba(251,146,60,0.16)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sunGlow.scale.set(22, 22, 1);
    this.solarGroup.add(sunGlow);

    const sunLight = new THREE.PointLight(0xfff4df, 4.1, 0, 0);
    sunLight.position.set(0, 0, 0);
    this.solarGroup.add(sunLight);

    // Prepare planetary textures (cached for Planet Map reuse)
    const earthSet = this.getCachedPlanetTextures('earth');
    const marsSet = this.getCachedPlanetTextures('mars');
    const mercurySet = this.getCachedPlanetTextures('mercury');
    const venusSet = this.getCachedPlanetTextures('venus');
    const moonSet = this.getCachedPlanetTextures('moon');
    const ceresSet = this.getCachedPlanetTextures('ceres');
    const europaSet = this.getCachedPlanetTextures('europa');
    const titanSet = this.getCachedPlanetTextures('titan');
    const plutoSet = this.getCachedPlanetTextures('pluto');
    const jupTex = this.getCachedPlanetTextures('jupiter').map;
    const satTex = this.getCachedPlanetTextures('saturn').map;
    const neptuneTex = this.getCachedPlanetTextures('neptune').map;
    const satRingTex = createSaturnRingTexture(this.maxAniso);
    this.sharedSaturnRingTex = satRingTex;

    PLANET_ORBITS.forEach((p) => {
      const pivot = new THREE.Group();
      pivot.rotation.z = THREE.MathUtils.degToRad(p.axialTiltDeg);

      let mat: THREE.MeshStandardMaterial;
      let clouds: THREE.Mesh | undefined;
      if (p.id === 'earth') {
        mat = new THREE.MeshStandardMaterial({
          map: earthSet.map,
          bumpMap: earthSet.bumpMap,
          bumpScale: 0.06,
          roughnessMap: earthSet.roughnessMap,
          roughness: 0.85,
          metalness: 0.1,
        });
        clouds = new THREE.Mesh(
          new THREE.SphereGeometry(p.visualRadius * 1.018, 40, 28),
          new THREE.MeshStandardMaterial({
            map: earthSet.cloudMap,
            transparent: true,
            opacity: 0.74,
            depthWrite: false,
          })
        );
        pivot.add(clouds);
      } else if (p.id === 'mars') {
        mat = new THREE.MeshStandardMaterial({
          map: marsSet.map,
          bumpMap: marsSet.bumpMap,
          bumpScale: 0.08,
          roughness: 0.9,
          metalness: 0.04,
        });
      } else if (p.id === 'jupiter') {
        mat = new THREE.MeshStandardMaterial({ map: jupTex, roughness: 0.76, metalness: 0.02 });
      } else if (p.id === 'saturn') {
        mat = new THREE.MeshStandardMaterial({ map: satTex, roughness: 0.76, metalness: 0.02 });
      } else if (p.id === 'mercury') {
        mat = new THREE.MeshStandardMaterial({ map: mercurySet.map, bumpMap: mercurySet.bumpMap, bumpScale: 0.05, roughness: 0.92 });
      } else if (p.id === 'venus') {
        mat = new THREE.MeshStandardMaterial({ map: venusSet.map, roughness: 0.72 });
      } else if (p.id === 'uranus') {
        const s = this.getCachedPlanetTextures('uranus');
        mat = new THREE.MeshStandardMaterial({ map: s.map, roughness: 0.68 });
      } else if (p.id === 'neptune') {
        mat = new THREE.MeshStandardMaterial({ map: neptuneTex, roughness: 0.66 });
      } else if (p.id === 'pluto') {
        mat = new THREE.MeshStandardMaterial({ map: plutoSet.map, bumpMap: plutoSet.bumpMap, bumpScale: 0.04, roughness: 0.88 });
      } else {
        mat = new THREE.MeshStandardMaterial({ map: ceresSet.map, bumpMap: ceresSet.bumpMap, bumpScale: 0.05, roughness: 0.92 });
      }

      const mesh = new THREE.Mesh(new THREE.SphereGeometry(p.visualRadius, 48, 32), mat);
      mesh.userData.cosmosId = p.id;
      pivot.add(mesh);
      this.clickableObjects.push(mesh);

      let atmosphere: THREE.Mesh | undefined;
      if (p.atmosphereColor) {
        atmosphere = createAtmosphereMesh(p.visualRadius * 1.075, p.atmosphereColor, p.id === 'venus' ? 0.72 : 0.62);
        pivot.add(atmosphere);
      }

      if (p.hasRings && p.ringInner && p.ringOuter) {
        const ringGeo = buildRadialRingGeometry(p.visualRadius * p.ringInner, p.visualRadius * p.ringOuter, 128);
        const ringMat =
          p.id === 'saturn'
            ? new THREE.MeshStandardMaterial({
                map: satRingTex,
                transparent: true,
                side: THREE.DoubleSide,
                roughness: 0.78,
                depthWrite: false,
              })
            : new THREE.MeshBasicMaterial({
                color: 0xa5d8e2,
                transparent: true,
                opacity: 0.28,
                side: THREE.DoubleSide,
                depthWrite: false,
              });
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        pivot.add(ringMesh);
      }

      // Major documented moons with authentic procedural textures
      let moonPivot: THREE.Group | undefined;
      if (p.id === 'earth') {
        moonPivot = new THREE.Group();
        const moon = new THREE.Mesh(
          new THREE.SphereGeometry(0.27, 28, 20),
          new THREE.MeshStandardMaterial({ map: moonSet.map, bumpMap: moonSet.bumpMap, bumpScale: 0.03, roughness: 0.94 })
        );
        moon.position.set(2.4, 0.12, 0);
        moon.userData.cosmosId = 'moon';
        moonPivot.add(moon);
        pivot.add(moonPivot);
        this.clickableObjects.push(moon);
      } else if (p.id === 'jupiter') {
        moonPivot = new THREE.Group();
        const europa = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 24, 18),
          new THREE.MeshStandardMaterial({ map: europaSet.map, bumpMap: europaSet.bumpMap, bumpScale: 0.02, roughness: 0.62 })
        );
        europa.position.set(4.1, 0, 0);
        europa.userData.cosmosId = 'europa';
        moonPivot.add(europa);
        pivot.add(moonPivot);
        this.clickableObjects.push(europa);
      } else if (p.id === 'saturn') {
        moonPivot = new THREE.Group();
        const titan = new THREE.Mesh(
          new THREE.SphereGeometry(0.28, 24, 18),
          new THREE.MeshStandardMaterial({ map: titanSet.map, roughness: 0.72 })
        );
        titan.position.set(6.2, 0.25, 0);
        titan.userData.cosmosId = 'titan';
        moonPivot.add(titan);
        pivot.add(moonPivot);
        this.clickableObjects.push(titan);
      }

      const orbitLine = new THREE.Line(
        new THREE.BufferGeometry(),
        new THREE.LineBasicMaterial({ color: p.color, transparent: true, opacity: 0.34 })
      );
      this.solarGroup.add(orbitLine);
      this.solarGroup.add(pivot);

      this.planetNodes.set(p.id, {
        orbit: p,
        mesh,
        pivot,
        orbitLine,
        atmosphere,
        clouds,
        moonPivot,
      });
    });

    // Main Asteroid Belt (InstancedMesh)
    this.asteroidBelt = this.buildBelt(1400, 32.5, 37.5, 1.3, 0x8b8680, 0.14);
    this.solarGroup.add(this.asteroidBelt);

    // Kuiper Belt (InstancedMesh)
    this.kuiperBelt = this.buildBelt(1800, 88, 108, 4.2, 0x7c8ea6, 0.18);
    this.solarGroup.add(this.kuiperBelt);

    // 1P/Halley Comet & eccentric orbit
    this.cometMesh = new THREE.Group();
    const coma = new THREE.Mesh(
      new THREE.SphereGeometry(0.25, 14, 12),
      new THREE.MeshBasicMaterial({ color: 0xbae6fd })
    );
    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 3.6, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    tail.rotation.x = Math.PI / 2;
    tail.position.z = 1.8;
    this.cometMesh.add(coma, tail);
    this.cometMesh.userData.cosmosId = 'halley';
    this.solarGroup.add(this.cometMesh);
    this.clickableObjects.push(this.cometMesh);

    this.cometOrbitLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.38 })
    );
    this.solarGroup.add(this.cometOrbitLine);

    this.rebuildSolarOrbits();
    this.updateSolarPositions(0);
  }

  private buildBelt(
    count: number,
    innerR: number,
    outerR: number,
    heightSpread: number,
    colorHex: number,
    maxScale: number
  ): THREE.InstancedMesh {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.9, metalness: 0.08 });
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = innerR + Math.random() * (outerR - innerR);
      const y = (Math.random() - 0.5) * heightSpread;
      _v3A.set(Math.cos(a) * r, y, Math.sin(a) * r);
      _quat.setFromEuler(new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6));
      const s = 0.04 + Math.random() * maxScale;
      _scale.set(s * (0.8 + Math.random() * 0.4), s * 0.75, s * (0.8 + Math.random() * 0.4));
      _mat4.compose(_v3A, _quat, _scale);
      mesh.setMatrixAt(i, _mat4);
      const tint = 0.75 + Math.random() * 0.45;
      _color.setHex(colorHex).multiplyScalar(tint);
      mesh.setColorAt(i, _color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    return mesh;
  }

  private getOrbitScaleAU(a: number): number {
    if (this.scaleMode === 'scientific') {
      return a * 18.0; // Linear scientific AU scaling (1 AU = 18 units)
    }
    // Presentation spacing matching PLANET_ORBITS.presentationOrbitRadius smoothly
    return a;
  }

  private mapPlanetPos(p: PlanetOrbitElement, posAU: { x: number; y: number; z: number }): THREE.Vector3 {
    if (this.scaleMode === 'scientific') {
      const k = 18.0;
      return new THREE.Vector3(posAU.x * k, posAU.y * k, posAU.z * k);
    }
    const rAU = Math.hypot(posAU.x, posAU.y, posAU.z) || 1;
    const scaleFactor = p.presentationOrbitRadius / p.a;
    const eccShift = p.e * p.presentationOrbitRadius * 0.35;
    return new THREE.Vector3(
      posAU.x * scaleFactor,
      posAU.y * scaleFactor,
      posAU.z * scaleFactor
    ).multiplyScalar(1 + (rAU - p.a) / p.a * 0.0 + (eccShift * 0));
  }

  private rebuildSolarOrbits() {
    this.planetNodes.forEach(({ orbit, orbitLine, mesh, atmosphere, clouds }) => {
      const pts: THREE.Vector3[] = [];
      const steps = 96;
      for (let i = 0; i <= steps; i++) {
        const day = (i / steps) * orbit.periodDays;
        const pAU = computeKeplerianPosition(
          orbit.a,
          orbit.e,
          orbit.iDeg,
          orbit.L0Deg,
          orbit.periDeg,
          orbit.ascNodeDeg,
          orbit.periodDays,
          day
        );
        pts.push(this.mapPlanetPos(orbit, pAU));
      }
      orbitLine.geometry.dispose();
      orbitLine.geometry = new THREE.BufferGeometry().setFromPoints(pts);

      // Update relative body scaling in scientific vs presentation mode
      const ratio =
        this.scaleMode === 'scientific'
          ? Math.max(0.08, (orbit.radiusKm / 69911) * 1.15) / orbit.visualRadius
          : 1.0;
      mesh.scale.setScalar(ratio);
      if (atmosphere) atmosphere.scale.setScalar(ratio);
      if (clouds) clouds.scale.setScalar(ratio);
    });

    if (this.cometOrbitLine) {
      const cPts: THREE.Vector3[] = [];
      const steps = 128;
      for (let i = 0; i <= steps; i++) {
        const day = (i / steps) * 27510;
        const pAU = computeKeplerianPosition(17.834, 0.96714, 162.26, 38.38, 111.33, 58.42, 27510, day);
        const s = this.scaleMode === 'scientific' ? 18.0 : 3.2;
        cPts.push(new THREE.Vector3(pAU.x * s, pAU.y * s, pAU.z * s));
      }
      this.cometOrbitLine.geometry.dispose();
      this.cometOrbitLine.geometry = new THREE.BufferGeometry().setFromPoints(cPts);
    }

    if (this.asteroidBelt) {
      this.asteroidBelt.scale.setScalar(this.scaleMode === 'scientific' ? 1.42 : 1.0);
    }
    if (this.kuiperBelt) {
      this.kuiperBelt.scale.setScalar(this.scaleMode === 'scientific' ? 6.2 : 1.0);
    }
    // Keep parameter referenced for lint
    void this.getOrbitScaleAU;
  }

  private updateSolarPositions(deltaDays: number) {
    const daysSinceJ2000 = toJulianDate(this.simDate) - CONSTANTS.J2000_JD;
    this.planetNodes.forEach(({ orbit, pivot, mesh, clouds, moonPivot }) => {
      const pAU = computeKeplerianPosition(
        orbit.a,
        orbit.e,
        orbit.iDeg,
        orbit.L0Deg,
        orbit.periDeg,
        orbit.ascNodeDeg,
        orbit.periodDays,
        daysSinceJ2000
      );
      const pos = this.mapPlanetPos(orbit, pAU);
      pivot.position.copy(pos);

      const spinDelta = (deltaDays * 24) / orbit.rotationHours;
      mesh.rotation.y += spinDelta * 0.08;
      if (clouds) clouds.rotation.y += spinDelta * 0.095;
      if (moonPivot) moonPivot.rotation.y = (daysSinceJ2000 / 27.322) * Math.PI * 2;
    });

    if (this.cometMesh) {
      const pAU = computeKeplerianPosition(
        17.834,
        0.96714,
        162.26,
        38.38,
        111.33,
        58.42,
        27510,
        daysSinceJ2000
      );
      const s = this.scaleMode === 'scientific' ? 18.0 : 3.2;
      this.cometMesh.position.set(pAU.x * s, pAU.y * s, pAU.z * s);
      // Point comet ion tail radially away from the Sun
      this.cometMesh.lookAt(0, 0, 0);
    }
  }

  private buildEarthExplorerScene() {
    const R = 10;
    const earthSet = createEarthTextures(this.maxAniso);

    this.earthBaseMap = earthSet.map;
    this.earthSphere = new THREE.Mesh(
      new THREE.SphereGeometry(R, 96, 64),
      new THREE.MeshStandardMaterial({
        map: earthSet.map,
        bumpMap: earthSet.bumpMap,
        bumpScale: 0.14,
        roughnessMap: earthSet.roughnessMap,
        roughness: 0.80,
        metalness: 0.08,
      })
    );
    this.earthGroup.add(this.earthSphere);

    this.earthNightMat = new THREE.ShaderMaterial({
      uniforms: {
        nightMap: { value: earthSet.nightMap },
        sunDir: { value: this.earthSunDir.clone() },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D nightMap;
        uniform vec3 sunDir;
        varying vec2 vUv;
        varying vec3 vWorldNormal;
        void main() {
          float sunDot = dot(normalize(vWorldNormal), normalize(sunDir));
          float nightMask = smoothstep(0.14, -0.22, sunDot);
          vec3 lights = texture2D(nightMap, vUv).rgb * nightMask * 1.45;
          gl_FragColor = vec4(lights, max(lights.r, max(lights.g, lights.b)));
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.earthNightMesh = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.003, 96, 64),
      this.earthNightMat
    );
    this.earthGroup.add(this.earthNightMesh);

    this.earthClouds = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.012, 64, 48),
      new THREE.MeshStandardMaterial({
        map: earthSet.cloudMap,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      })
    );
    this.earthGroup.add(this.earthClouds);

    this.earthAtmo = createAtmosphereMesh(R * 1.045, '#4da6ff', 0.44);
    this.earthGroup.add(this.earthAtmo);

    this.earthGrid = createLatLonGrid(R * 1.008, 0x38bdf8, 0.14);
    this.earthGroup.add(this.earthGrid);

    this.earthGroup.add(this.earthMarkerGroup, this.earthFocusGroup, this.earthMeasureGroup);

    // Directional solar illumination for crisp day/night terminator + subtle cool starlight rim
    this.earthSunLight = new THREE.DirectionalLight(0xfff6e5, 2.75);
    this.earthGroup.add(this.earthSunLight);
    const earthRim = new THREE.DirectionalLight(0x7dd3fc, 0.55);
    earthRim.position.set(-28, 12, -26);
    this.earthGroup.add(earthRim);
    this.setEarthSolarHour(this.earthSolarHour, false);

    this.updateEarthMarkers([]);
  }

  public setEarthSolarHour(utcHour: number, autoRotate: boolean) {
    this.earthSolarHour = ((utcHour % 24) + 24) % 24;
    this.earthDayCycleAuto = autoRotate;
    // Sub-solar longitude: 12:00 UTC => 0° lon, moving westward 15°/hour
    const sunLonDeg = (12 - this.earthSolarHour) * 15;
    const sunLatDeg = 12.0; // subtle seasonal axial declination
    const [sx, sy, sz] = latLonToVector3(sunLatDeg, sunLonDeg, 36);
    this.earthSunLight.position.set(sx, sy, sz);
    this.earthSunDir.set(sx, sy, sz).normalize();
    if (this.earthNightMat) {
      this.earthNightMat.uniforms.sunDir.value.copy(this.earthSunDir);
    }
  }

  private createMarkerLabelSprite(
    text: string,
    borderColor = '#38bdf8',
    textColor = '#f8fafc',
    scaleFactor = 1.0
  ): THREE.Sprite {
    const clean = text.length > 26 ? `${text.slice(0, 24)}…` : text;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const fontSize = 26;
    ctx.font = `600 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
    const metrics = ctx.measureText(clean);
    const padX = 16;
    const h = 44;
    const w = Math.max(88, Math.ceil(metrics.width + padX * 2));
    canvas.width = w;
    canvas.height = h;

    // Rounded dark obsidian pill backing with crisp border
    const r = 8;
    ctx.fillStyle = 'rgba(5, 9, 17, 0.90)';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(w - r, 0);
    ctx.quadraticCurveTo(w, 0, w, r);
    ctx.lineTo(w, h - r);
    ctx.quadraticCurveTo(w, h, w - r, h);
    ctx.lineTo(r, h);
    ctx.quadraticCurveTo(0, h, 0, h - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.font = `600 ${fontSize}px Inter, system-ui, -apple-system, sans-serif`;
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(clean, w / 2, h / 2 + 1);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
      })
    );
    sprite.renderOrder = 20;
    const aspect = w / h;
    const baseH = 0.42 * scaleFactor;
    sprite.scale.set(baseH * aspect, baseH, 1);
    return sprite;
  }

  private createGroundTargetRing(radius: number, innerRatio: number, color: number): THREE.Mesh {
    const geo = new THREE.RingGeometry(radius * innerRatio, radius, 28);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    return new THREE.Mesh(geo, mat);
  }

  private orientOnSphere(obj: THREE.Object3D, lat: number, lon: number, radius: number) {
    const [x, y, z] = latLonToVector3(lat, lon, radius);
    obj.position.set(x, y, z);
    const normal = new THREE.Vector3(x, y, z).normalize();
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  }

  public tryUpgradeEarthImagery() {
    if (this.earthLiveTextureLoaded) return;
    this.earthLiveTextureLoaded = true;
    const loader = new THREE.TextureLoader();

    const applyTex = (tex: THREE.Texture) => {
      if (this.disposed || this.earthActiveGibsLayerId !== null) return;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = this.maxAniso;
      this.realPlanetMaps.set('earth', tex);
      const mat = this.earthSphere.material as THREE.MeshStandardMaterial;
      mat.map = tex;
      mat.needsUpdate = true;
      if (this.satGlobe) {
        const satMat = this.satGlobe.material as THREE.MeshStandardMaterial;
        satMat.map = tex;
        satMat.needsUpdate = true;
      }
      if (this.planetMapId === 'earth' && this.planetMapSphere) {
        const pmMat = this.planetMapSphere.material as THREE.MeshStandardMaterial;
        pmMat.map = tex;
        pmMat.needsUpdate = true;
      }
    };

    // Load 4K real Esri World Imagery (server proxy or direct CORS on GitHub Pages); fallback to NASA Blue Marble
    loader.setCrossOrigin('anonymous');
    loader.load(
      getGlobalEarthMapUrl('esri-world-imagery'),
      applyTex,
      undefined,
      () => {
        loader.load(getGlobalEarthMapUrl('blue-marble-bathy'), applyTex, undefined, () => {
          // Silent graceful fallback to procedural PBR globe
        });
      }
    );
  }

  private tryUpgradeMarsImagery() {
    if (this.marsLiveTextureLoaded) return;
    this.marsLiveTextureLoaded = true;
    this.loadRealPlanetTexture('mars', (tex) => {
      if (this.marsSphere) {
        const mat = this.marsSphere.material as THREE.MeshStandardMaterial;
        mat.map = tex;
        mat.needsUpdate = true;
      }
    });
  }

  private loadRealPlanetTexture(id: string, onReady: (tex: THREE.Texture) => void) {
    const existing = this.realPlanetMaps.get(id);
    if (existing) {
      onReady(existing);
      return;
    }
    const urlMap: Record<string, string> = {
      earth: getGlobalEarthMapUrl('esri-world-imagery'),
      mars: getPlanetMosaicUrl('mars'),
      moon: getPlanetMosaicUrl('moon'),
    };
    const url = urlMap[id];
    if (!url || this.realPlanetMapLoading.has(id)) return;
    this.realPlanetMapLoading.add(id);

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    loader.load(
      url,
      (tex) => {
        this.realPlanetMapLoading.delete(id);
        if (this.disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = THREE.LinearFilter;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.generateMipmaps = true;
        tex.anisotropy = this.maxAniso;
        this.realPlanetMaps.set(id, tex);
        onReady(tex);
      },
      undefined,
      () => {
        this.realPlanetMapLoading.delete(id);
      }
    );
  }

  public setEarthGibsLayer(layerId: string | null): Promise<boolean> {
    this.earthActiveGibsLayerId = layerId;
    const token = ++this.earthGibsRequestToken;

    if (!layerId) {
      if (this.earthBaseMap && this.earthSphere) {
        const mat = this.earthSphere.material as THREE.MeshStandardMaterial;
        mat.map = this.earthBaseMap;
        mat.needsUpdate = true;
        if (this.satGlobe) {
          const satMat = this.satGlobe.material as THREE.MeshStandardMaterial;
          satMat.map = this.earthBaseMap;
          satMat.needsUpdate = true;
        }
      }
      return Promise.resolve(true);
    }

    const loader = new THREE.TextureLoader();
    loader.setCrossOrigin('anonymous');
    return new Promise((resolve) => {
      loader.load(
        getGlobalEarthMapUrl(layerId),
        (tex) => {
          if (this.disposed || token !== this.earthGibsRequestToken) {
            tex.dispose();
            resolve(false);
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.magFilter = THREE.LinearFilter;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.generateMipmaps = true;
          tex.anisotropy = this.maxAniso;
          const mat = this.earthSphere.material as THREE.MeshStandardMaterial;
          mat.map = tex;
          mat.needsUpdate = true;
          if (this.satGlobe) {
            const satMat = this.satGlobe.material as THREE.MeshStandardMaterial;
            satMat.map = tex;
            satMat.needsUpdate = true;
          }
          resolve(true);
        },
        undefined,
        () => {
          if (token === this.earthGibsRequestToken) {
            this.earthActiveGibsLayerId = null;
          }
          resolve(false);
        }
      );
    });
  }

  public setEarthFocusMarker(point: GeoPoint | null, label?: string) {
    while (this.earthFocusGroup.children.length) {
      const c = this.earthFocusGroup.children[0];
      this.earthFocusGroup.remove(c);
    }
    if (!point) return;

    const R = 10.04;
    const outerRing = this.createGroundTargetRing(0.42, 0.78, 0x10b981);
    this.orientOnSphere(outerRing, point.lat, point.lon, R + 0.03);
    this.earthFocusGroup.add(outerRing);

    const innerRing = this.createGroundTargetRing(0.2, 0.45, 0xecfdf5);
    this.orientOnSphere(innerRing, point.lat, point.lon, R + 0.04);
    this.earthFocusGroup.add(innerRing);

    const stemHeight = 0.75;
    const stemGeo = new THREE.CylinderGeometry(0.025, 0.025, stemHeight, 8);
    const stemMat = new THREE.MeshBasicMaterial({ color: 0x34d399 });
    const stem = new THREE.Mesh(stemGeo, stemMat);
    const [sx, sy, sz] = latLonToVector3(point.lat, point.lon, R + stemHeight / 2);
    stem.position.set(sx, sy, sz);
    stem.quaternion.setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(sx, sy, sz).normalize()
    );
    this.earthFocusGroup.add(stem);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x34d399 })
    );
    const [hx, hy, hz] = latLonToVector3(point.lat, point.lon, R + stemHeight + 0.08);
    head.position.set(hx, hy, hz);
    this.earthFocusGroup.add(head);

    const shortLabel = (label || `${point.lat.toFixed(2)}°, ${point.lon.toFixed(2)}°`).split(',')[0].trim();
    const sprite = this.createMarkerLabelSprite(shortLabel, '#10b981', '#ecfdf5', 1.15);
    const [lx, ly, lz] = latLonToVector3(point.lat, point.lon, R + stemHeight + 0.58);
    sprite.position.set(lx, ly, lz);
    this.earthFocusGroup.add(sprite);
  }

  public updateEarthMarkers(customMarkers: EarthMarker[]) {
    while (this.earthMarkerGroup.children.length) {
      this.earthMarkerGroup.remove(this.earthMarkerGroup.children[0]);
    }
    const R = 10.06;
    const cityGeo = new THREE.SphereGeometry(0.11, 14, 10);
    const cityMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    EARTH_CITIES.forEach((c) => {
      const [x, y, z] = latLonToVector3(c.lat, c.lon, R + 0.03);
      const pin = new THREE.Mesh(cityGeo, cityMat);
      pin.position.set(x, y, z);
      pin.userData = { cityId: c.id, lat: c.lat, lon: c.lon };
      this.earthMarkerGroup.add(pin);

      const ring = this.createGroundTargetRing(0.22, 0.72, 0x38bdf8);
      this.orientOnSphere(ring, c.lat, c.lon, R);
      ring.userData = { cityId: c.id, lat: c.lat, lon: c.lon };
      this.earthMarkerGroup.add(ring);

      const lbl = this.createMarkerLabelSprite(c.name, '#38bdf8', '#e0f2fe', 0.78);
      const [lx, ly, lz] = latLonToVector3(c.lat, c.lon, R + 0.42);
      lbl.position.set(lx, ly, lz);
      lbl.userData = { cityId: c.id, lat: c.lat, lon: c.lon };
      this.earthMarkerGroup.add(lbl);
    });

    const userStemGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.48, 8);
    const userHeadGeo = new THREE.ConeGeometry(0.13, 0.3, 12);
    const userMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    customMarkers.forEach((m) => {
      const [bx, by, bz] = latLonToVector3(m.lat, m.lon, R + 0.24);
      const stem = new THREE.Mesh(userStemGeo, userMat);
      stem.position.set(bx, by, bz);
      stem.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(bx, by, bz).normalize()
      );
      stem.userData = { markerId: m.id, lat: m.lat, lon: m.lon };
      this.earthMarkerGroup.add(stem);

      const [hx, hy, hz] = latLonToVector3(m.lat, m.lon, R + 0.52);
      const pin = new THREE.Mesh(userHeadGeo, userMat);
      pin.position.set(hx, hy, hz);
      pin.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        new THREE.Vector3(hx, hy, hz).normalize()
      );
      pin.userData = { markerId: m.id, lat: m.lat, lon: m.lon };
      this.earthMarkerGroup.add(pin);

      const ring = this.createGroundTargetRing(0.28, 0.70, 0xf59e0b);
      this.orientOnSphere(ring, m.lat, m.lon, R);
      ring.userData = { markerId: m.id, lat: m.lat, lon: m.lon };
      this.earthMarkerGroup.add(ring);

      const lbl = this.createMarkerLabelSprite(m.name, '#f59e0b', '#fef3c7', 0.96);
      const [lx, ly, lz] = latLonToVector3(m.lat, m.lon, R + 0.96);
      lbl.position.set(lx, ly, lz);
      lbl.userData = { markerId: m.id, lat: m.lat, lon: m.lon };
      this.earthMarkerGroup.add(lbl);
    });
  }

  public updateEarthMeasurePoints(points: GeoPoint[], closePolygon: boolean) {
    while (this.earthMeasureGroup.children.length) {
      const c = this.earthMeasureGroup.children[0];
      this.earthMeasureGroup.remove(c);
    }
    if (points.length === 0) return;
    const R = 10.12;
    const dotGeo = new THREE.SphereGeometry(0.11, 10, 8);
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    points.forEach((p) => {
      const [x, y, z] = latLonToVector3(p.lat, p.lon, R);
      const d = new THREE.Mesh(dotGeo, dotMat);
      d.position.set(x, y, z);
      this.earthMeasureGroup.add(d);
    });

    const lineMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, linewidth: 2 });
    const drawArc = (a: GeoPoint, b: GeoPoint) => {
      const va = new THREE.Vector3(...latLonToVector3(a.lat, a.lon, 1)).normalize();
      const vb = new THREE.Vector3(...latLonToVector3(b.lat, b.lon, 1)).normalize();
      const pts: THREE.Vector3[] = [];
      const segs = 32;
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        _v3A.copy(va).lerp(vb, t).normalize().multiplyScalar(R + Math.sin(t * Math.PI) * 0.08);
        pts.push(_v3A.clone());
      }
      this.earthMeasureGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lineMat));
    };

    for (let i = 0; i < points.length - 1; i++) {
      drawArc(points[i], points[i + 1]);
    }
    if (closePolygon && points.length >= 3) {
      drawArc(points[points.length - 1], points[0]);
    }
  }

  public setEarthMeasureMode(mode: EarthMeasureMode) {
    this.earthMeasureMode = mode;
  }

  private buildMarsExplorerScene() {
    const R = 10;
    const marsSet = createMarsTextures(this.maxAniso);
    this.marsSphere = new THREE.Mesh(
      new THREE.SphereGeometry(R, 96, 64),
      new THREE.MeshStandardMaterial({
        map: marsSet.map,
        bumpMap: marsSet.bumpMap,
        bumpScale: 0.24,
        roughness: 0.88,
        metalness: 0.04,
      })
    );
    this.marsGroup.add(this.marsSphere);

    const marsAtmo = createAtmosphereMesh(R * 1.038, '#e08b63', 0.34);
    this.marsGroup.add(marsAtmo);

    this.marsGrid = createLatLonGrid(R * 1.01, 0xf97316, 0.14);
    this.marsGroup.add(this.marsGrid);

    const sunDir = new THREE.DirectionalLight(0xffe9cf, 2.55);
    sunDir.position.set(24, 10, 20);
    this.marsGroup.add(sunDir);
    const marsRim = new THREE.DirectionalLight(0xfdba74, 0.52);
    marsRim.position.set(-24, 8, -22);
    this.marsGroup.add(marsRim);

    MARS_FEATURES.forEach((f) => {
      const [x, y, z] = latLonToVector3(f.lat, f.lon, R + 0.13);
      const isMission = f.kind === 'mission';
      const colorHex = isMission ? 0x22d3ee : 0xfbbf24;
      const borderCss = isMission ? '#22d3ee' : '#fbbf24';
      const marker = new THREE.Mesh(
        isMission ? new THREE.OctahedronGeometry(0.18, 0) : new THREE.SphereGeometry(0.14, 14, 10),
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      marker.position.set(x, y, z);
      marker.userData.marsFeatureId = f.id;
      this.marsFeatureGroup.add(marker);

      const ring = this.createGroundTargetRing(0.28, 0.72, colorHex);
      this.orientOnSphere(ring, f.lat, f.lon, R + 0.06);
      ring.userData.marsFeatureId = f.id;
      this.marsFeatureGroup.add(ring);

      const lbl = this.createMarkerLabelSprite(f.name, borderCss, '#f8fafc', 0.85);
      const [lx, ly, lz] = latLonToVector3(f.lat, f.lon, R + 0.56);
      lbl.position.set(lx, ly, lz);
      lbl.userData.marsFeatureId = f.id;
      this.marsFeatureGroup.add(lbl);

      if (f.routePoints && f.routePoints.length > 1) {
        const pts = f.routePoints.map((rp) => {
          const [rx, ry, rz] = latLonToVector3(rp.lat, rp.lon, R + 0.1);
          return new THREE.Vector3(rx, ry, rz);
        });
        this.marsFeatureGroup.add(
          new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineBasicMaterial({ color: 0x38bdf8 })
          )
        );
      }
    });
    this.marsGroup.add(this.marsFeatureGroup);
  }

  private getCachedPlanetTextures(id: string): PlanetTextureSet {
    const existing = this.planetMapTextureCache.get(id);
    if (existing) return existing;
    let set: PlanetTextureSet;
    switch (id) {
      case 'earth': set = createEarthTextures(this.maxAniso); break;
      case 'mars': set = createMarsTextures(this.maxAniso); break;
      case 'mercury': set = createMercuryTextures(this.maxAniso); break;
      case 'venus': set = createVenusTextures(this.maxAniso); break;
      case 'moon': set = createMoonTextures(this.maxAniso); break;
      case 'ceres': set = createCeresTextures(this.maxAniso); break;
      case 'jupiter': set = { map: createJupiterTexture(this.maxAniso) }; break;
      case 'europa': set = createEuropaTextures(this.maxAniso); break;
      case 'saturn': set = { map: createSaturnTexture(this.maxAniso) }; break;
      case 'titan': set = createTitanTextures(this.maxAniso); break;
      case 'neptune': set = { map: createNeptuneTexture(this.maxAniso) }; break;
      case 'pluto': set = createPlutoTextures(this.maxAniso); break;
      default: set = createPlanetTextureSetById(id, this.maxAniso); break;
    }
    this.planetMapTextureCache.set(id, set);
    return set;
  }

  public getPlanetMapDataUrl(id: string): string | null {
    const cached = this.planetMapDataUrls.get(id);
    if (cached) return cached;
    const set = this.getCachedPlanetTextures(id);
    const img = set.map.image as HTMLCanvasElement | undefined;
    if (img && typeof img.toDataURL === 'function') {
      try {
        const url = img.toDataURL('image/jpeg', 0.93);
        this.planetMapDataUrls.set(id, url);
        return url;
      } catch {
        return null;
      }
    }
    return null;
  }

  private buildPlanetMapScene() {
    this.planetMapSunLight = new THREE.DirectionalLight(0xfff6e5, 2.65);
    this.planetMapGroup.add(this.planetMapSunLight);
    const rim = new THREE.DirectionalLight(0x93c5fd, 0.58);
    rim.position.set(-28, 12, -24);
    this.planetMapGroup.add(rim);
    this.planetMapGroup.add(this.planetMapFeatureGroup);
    this.setPlanetMapTarget(this.planetMapId);
    this.setPlanetMapSolarHour(this.planetMapSolarHour, false);
  }

  public setPlanetMapTarget(id: string) {
    this.planetMapId = id;
    const def = getPlanetMapById(id) || getPlanetMapById('jupiter')!;
    const texSet = this.getCachedPlanetTextures(def.id);

    // Clear previous globe meshes cleanly
    if (this.planetMapSphere) {
      this.planetMapGroup.remove(this.planetMapSphere);
      this.planetMapSphere.geometry.dispose();
      (this.planetMapSphere.material as THREE.Material).dispose();
    }
    if (this.planetMapClouds) {
      this.planetMapGroup.remove(this.planetMapClouds);
      this.planetMapClouds.geometry.dispose();
      (this.planetMapClouds.material as THREE.Material).dispose();
      this.planetMapClouds = undefined;
    }
    if (this.planetMapAtmo) {
      this.planetMapGroup.remove(this.planetMapAtmo);
      this.planetMapAtmo.geometry.dispose();
      (this.planetMapAtmo.material as THREE.Material).dispose();
      this.planetMapAtmo = undefined;
    }
    if (this.planetMapRings) {
      this.planetMapGroup.remove(this.planetMapRings);
      this.planetMapRings.geometry.dispose();
      (this.planetMapRings.material as THREE.Material).dispose();
      this.planetMapRings = undefined;
    }
    if (this.planetMapGrid) {
      this.planetMapGroup.remove(this.planetMapGrid);
    }
    while (this.planetMapFeatureGroup.children.length) {
      this.planetMapFeatureGroup.remove(this.planetMapFeatureGroup.children[0]);
    }

    const R = 10;
    const realTex = this.realPlanetMaps.get(def.id);
    this.planetMapSphere = new THREE.Mesh(
      new THREE.SphereGeometry(R, 96, 64),
      new THREE.MeshStandardMaterial({
        map: realTex || texSet.map,
        bumpMap: texSet.bumpMap,
        bumpScale: def.id === 'mars' || def.id === 'moon' || def.id === 'mercury' ? 0.22 : 0.12,
        roughnessMap: texSet.roughnessMap,
        roughness: def.id === 'earth' ? 0.8 : def.id === 'europa' ? 0.56 : 0.84,
        metalness: def.id === 'earth' ? 0.08 : 0.03,
      })
    );
    this.planetMapGroup.add(this.planetMapSphere);

    if (!realTex && (def.id === 'earth' || def.id === 'mars' || def.id === 'moon')) {
      const targetId = def.id;
      this.loadRealPlanetTexture(targetId, (tex) => {
        if (this.planetMapId === targetId && this.planetMapSphere) {
          const mat = this.planetMapSphere.material as THREE.MeshStandardMaterial;
          mat.map = tex;
          mat.needsUpdate = true;
        }
      });
    }

    if (def.id === 'earth' && texSet.cloudMap) {
      this.planetMapClouds = new THREE.Mesh(
        new THREE.SphereGeometry(R * 1.012, 64, 48),
        new THREE.MeshStandardMaterial({
          map: texSet.cloudMap,
          transparent: true,
          opacity: 0.24,
          depthWrite: false,
        })
      );
      this.planetMapClouds.visible = this.layers.clouds;
      this.planetMapGroup.add(this.planetMapClouds);
    }

    if (def.atmosphereColor) {
      this.planetMapAtmo = createAtmosphereMesh(
        R * 1.045,
        def.atmosphereColor,
        def.id === 'venus' || def.id === 'titan' ? 0.62 : 0.40
      );
      this.planetMapAtmo.visible = this.layers.atmosphere;
      this.planetMapGroup.add(this.planetMapAtmo);
    }

    if (def.hasRings && def.ringInner && def.ringOuter) {
      const ringGeo = buildRadialRingGeometry(R * def.ringInner, R * def.ringOuter, 128);
      const ringMat =
        def.id === 'saturn'
          ? new THREE.MeshStandardMaterial({
              map: this.sharedSaturnRingTex || createSaturnRingTexture(this.maxAniso),
              transparent: true,
              side: THREE.DoubleSide,
              roughness: 0.78,
              depthWrite: false,
            })
          : new THREE.MeshBasicMaterial({
              color: 0xa5d8e2,
              transparent: true,
              opacity: 0.3,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
      this.planetMapRings = new THREE.Mesh(ringGeo, ringMat);
      this.planetMapGroup.add(this.planetMapRings);
    }

    this.planetMapGrid = createLatLonGrid(R * 1.01, def.gridColor, 0.14);
    this.planetMapGrid.visible = this.layers.grid;
    this.planetMapGroup.add(this.planetMapGrid);

    const accentColorObj = new THREE.Color(def.accentColor);
    def.features.forEach((f) => {
      const [x, y, z] = latLonToVector3(f.lat, f.lon, R + 0.16);
      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.19, 0),
        new THREE.MeshBasicMaterial({ color: accentColorObj })
      );
      marker.position.set(x, y, z);
      marker.userData.planetFeatureId = f.id;
      this.planetMapFeatureGroup.add(marker);

      const ring = this.createGroundTargetRing(0.32, 0.74, accentColorObj.getHex());
      this.orientOnSphere(ring, f.lat, f.lon, R + 0.06);
      ring.userData.planetFeatureId = f.id;
      this.planetMapFeatureGroup.add(ring);

      const lbl = this.createMarkerLabelSprite(f.name, def.accentColor, '#f8fafc', 0.86);
      const [lx, ly, lz] = latLonToVector3(f.lat, f.lon, R + 0.58);
      lbl.position.set(lx, ly, lz);
      lbl.userData.planetFeatureId = f.id;
      this.planetMapFeatureGroup.add(lbl);
    });
  }

  public setPlanetMapSolarHour(hour: number, autoRotate: boolean) {
    this.planetMapSolarHour = ((hour % 24) + 24) % 24;
    this.planetMapDayAuto = autoRotate;
    const sunLonDeg = (12 - this.planetMapSolarHour) * 15;
    const [sx, sy, sz] = latLonToVector3(14.0, sunLonDeg, 36);
    this.planetMapSunLight.position.set(sx, sy, sz);
  }

  public flyToPlanetMapCoord(lat: number, lon: number, dist = 18.5) {
    const [x, y, z] = latLonToVector3(lat, lon, dist);
    this.camTransition = {
      active: true,
      targetPos: new THREE.Vector3(x, y, z),
      targetLook: new THREE.Vector3(0, 0, 0),
      followId: null,
    };
  }

  private buildBlackHoleScene() {
    // 1. Custom GLSL relativistic accretion disk & gravitational lensing shader quad
    this.bhShaderMat = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        tint: { value: new THREE.Color('#f59e0b') },
        brightness: { value: 1.0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        uniform vec3 tint;
        uniform float brightness;
        varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453123); }
        float noise(vec2 p){
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f*f*(3.0-2.0*f);
          return mix(mix(hash(i), hash(i+vec2(1,0)), u.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), u.x), u.y);
        }
        float fbm(vec2 p){
          float v = 0.0; float a = 0.5;
          for (int i = 0; i < 3; i++) { v += a * noise(p); p *= 2.15; a *= 0.5; }
          return v;
        }
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float angle = atan(p.y, p.x);

          // Crisp event horizon shadow & razor-sharp primary/secondary photon ring
          float shadow = smoothstep(0.246, 0.262, r);
          float photonRing = exp(-pow((r - 0.268) / 0.0085, 2.0)) * 2.35;
          float photonRing2 = exp(-pow((r - 0.296) / 0.012, 2.0)) * 0.65;

          // Upper/lower lensed halo arch (sharper filamentary streaks)
          float archR = abs(r - 0.375);
          float swirl = fbm(vec2(angle * 5.0 - time * 0.42, r * 24.0));
          float halo = exp(-pow(archR / 0.115, 2.0)) * (0.35 + 0.72 * swirl) * smoothstep(0.245, 0.30, r);

          // Equatorial Doppler-beamed accretion band with crisp plasma striations
          float diskY = abs(p.y) * 5.8;
          float diskBand = exp(-diskY * diskY) * smoothstep(0.95, 0.28, abs(p.x)) * smoothstep(0.22, 0.28, r);
          float diskTex = fbm(vec2(p.x * 8.5 - time * 0.68, r * 22.0));
          float doppler = mix(0.4, 1.72, smoothstep(-0.78, 0.62, -p.x));

          float intensity = (photonRing + photonRing2 + halo * 0.66 + diskBand * (0.62 + 0.92 * diskTex) * doppler) * brightness;
          vec3 col = mix(tint * 0.78, vec3(1.0, 0.96, 0.84), clamp(intensity * 0.52, 0.0, 1.0)) * intensity;
          col *= shadow;
          float alpha = clamp(intensity * 0.98 + (1.0 - shadow) * 0.99, 0.0, 1.0);
          if (r > 0.98) alpha = 0.0;
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const lensBillboard = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), this.bhShaderMat);
    lensBillboard.name = 'bhBillboard';
    this.blackHoleGroup.add(lensBillboard);

    // Event horizon dark physical core
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(2.8, 48, 36),
      new THREE.MeshBasicMaterial({ color: 0x000000 })
    );
    this.blackHoleGroup.add(core);

    // Spiraling crisp hot plasma spark particles in the equatorial accretion plane
    const sparkCount = 950;
    const sparkPos = new Float32Array(sparkCount * 3);
    const sparkCol = new Float32Array(sparkCount * 3);
    for (let i = 0; i < sparkCount; i++) {
      const r = 3.5 + Math.pow(Math.random(), 1.35) * 9.5;
      const a = Math.random() * Math.PI * 2;
      sparkPos[i * 3] = Math.cos(a) * r;
      sparkPos[i * 3 + 1] = (Math.random() - 0.5) * 0.42 * (1 + (r - 3.5) * 0.07);
      sparkPos[i * 3 + 2] = Math.sin(a) * r;
      const heat = 1 - Math.min(1, (r - 3.5) / 9.5);
      sparkCol[i * 3] = 1.0;
      sparkCol[i * 3 + 1] = 0.46 + heat * 0.5;
      sparkCol[i * 3 + 2] = 0.16 + heat * 0.58;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkCol, 3));
    this.bhPlasmaRing = new THREE.Points(
      sparkGeo,
      new THREE.PointsMaterial({
        size: 0.24,
        map: this.starSpriteTex,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.bhPlasmaRing.rotation.x = 0.18;
    this.blackHoleGroup.add(this.bhPlasmaRing);

    // Relativistic jets (visible on M87*)
    for (const s of [-1, 1]) {
      const jet = new THREE.Mesh(
        new THREE.ConeGeometry(1.15, 22, 20, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0x60a5fa,
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      jet.position.y = s * 13;
      if (s === -1) jet.rotation.x = Math.PI;
      this.bhJetGroup.add(jet);
    }
    this.blackHoleGroup.add(this.bhJetGroup);

    // Spacetime curvature gravity-well grid with depth-mapped vertex colors
    const wellPts: number[] = [];
    const wellCols: number[] = [];
    const extent = 28;
    const divs = 30;
    const wellY = (x: number, z: number) => {
      const r = Math.hypot(x, z);
      return -2.2 - 14.5 / (r + 2.0);
    };
    const pushCol = (y: number) => {
      const t = Math.max(0, Math.min(1, (-y - 2.4) / 6.2));
      _color.setHex(0x1d4ed8).lerp(new THREE.Color(0x38bdf8), Math.min(1, t * 1.4));
      if (t > 0.55) _color.lerp(new THREE.Color(0xf59e0b), (t - 0.55) / 0.45);
      wellCols.push(_color.r, _color.g, _color.b);
    };
    for (let i = 0; i <= divs; i++) {
      const coord = -extent + (i / divs) * extent * 2;
      for (let j = 0; j < divs; j++) {
        const a = -extent + (j / divs) * extent * 2;
        const b = -extent + ((j + 1) / divs) * extent * 2;
        const ya = wellY(coord, a);
        const yb = wellY(coord, b);
        wellPts.push(coord, ya, a, coord, yb, b);
        pushCol(ya);
        pushCol(yb);
        const yc = wellY(a, coord);
        const yd = wellY(b, coord);
        wellPts.push(a, yc, coord, b, yd, coord);
        pushCol(yc);
        pushCol(yd);
      }
    }
    const wellGeo = new THREE.BufferGeometry();
    wellGeo.setAttribute('position', new THREE.Float32BufferAttribute(wellPts, 3));
    wellGeo.setAttribute('color', new THREE.Float32BufferAttribute(wellCols, 3));
    this.bhWellMesh = new THREE.LineSegments(
      wellGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.46 })
    );
    this.blackHoleGroup.add(this.bhWellMesh);

    // Bent light geodesic paths around gravitational well
    const rayMat = new THREE.LineBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.72 });
    [-6.5, -4.6, 4.6, 6.5].forEach((b) => {
      const pts: THREE.Vector3[] = [];
      for (let i = -30; i <= 30; i++) {
        const x = i * 0.68;
        const bend = -Math.sign(b) * (13 / (x * x * 0.08 + Math.abs(b) + 1.0));
        pts.push(new THREE.Vector3(x, bend * 0.35 + (b > 0 ? 1.2 : -1.2), b + bend * 0.6));
      }
      this.bhLightPaths.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), rayMat));
    });
    this.blackHoleGroup.add(this.bhLightPaths);

    // Theoretical Einstein-Rosen Bridge double-funnel embedding diagram
    const whPts: THREE.Vector3[] = [];
    const rings = 18;
    const segs = 32;
    const whRadius = (y: number) => 2.6 + (y * y) * 0.14;
    for (let i = 0; i <= rings; i++) {
      const y = -9 + (i / rings) * 18;
      const r = whRadius(y);
      for (let j = 0; j < segs; j++) {
        const a1 = (j / segs) * Math.PI * 2;
        const a2 = ((j + 1) / segs) * Math.PI * 2;
        whPts.push(new THREE.Vector3(Math.cos(a1) * r, y, Math.sin(a1) * r));
        whPts.push(new THREE.Vector3(Math.cos(a2) * r, y, Math.sin(a2) * r));
      }
    }
    for (let j = 0; j < segs; j += 2) {
      const a = (j / segs) * Math.PI * 2;
      for (let i = 0; i < rings; i++) {
        const y1 = -9 + (i / rings) * 18;
        const y2 = -9 + ((i + 1) / rings) * 18;
        whPts.push(new THREE.Vector3(Math.cos(a) * whRadius(y1), y1, Math.sin(a) * whRadius(y1)));
        whPts.push(new THREE.Vector3(Math.cos(a) * whRadius(y2), y2, Math.sin(a) * whRadius(y2)));
      }
    }
    const whLines = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(whPts),
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72 })
    );
    const whGlow = new THREE.Mesh(
      new THREE.SphereGeometry(2.55, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.25, wireframe: true })
    );
    this.bhWormholeGroup.add(whLines, whGlow);
    this.bhWormholeGroup.visible = false;
    this.blackHoleGroup.add(this.bhWormholeGroup);

    this.setBlackHoleTarget('sgrA');
  }

  public setBlackHoleTarget(target: BlackHoleTarget) {
    this.bhTarget = target;
    const isWormhole = target === 'wormhole';
    const billboard = this.blackHoleGroup.getObjectByName('bhBillboard');
    if (billboard) billboard.visible = !isWormhole;
    this.bhWellMesh.visible = !isWormhole;
    this.bhLightPaths.visible = !isWormhole;
    this.bhJetGroup.visible = target === 'm87';
    this.bhWormholeGroup.visible = isWormhole;

    if (target === 'sgrA') {
      this.bhShaderMat.uniforms.tint.value.set('#f59e0b');
      this.bhShaderMat.uniforms.brightness.value = 1.05;
    } else if (target === 'm87') {
      this.bhShaderMat.uniforms.tint.value.set('#ea580c');
      this.bhShaderMat.uniforms.brightness.value = 1.25;
    }
  }

  private buildSpacetime4DScene() {
    // 1. 4D Hypercube (Tesseract) vertices [-1,1]^4
    for (let i = 0; i < 16; i++) {
      this.tesseractBase4D.push([
        i & 1 ? 1 : -1,
        i & 2 ? 1 : -1,
        i & 4 ? 1 : -1,
        i & 8 ? 1 : -1,
      ]);
    }
    for (let i = 0; i < 16; i++) {
      for (let j = i + 1; j < 16; j++) {
        const diff = i ^ j;
        if (diff && (diff & (diff - 1)) === 0) {
          this.tesseractEdges.push([i, j]);
        }
      }
    }

    const edgePositions = new Float32Array(this.tesseractEdges.length * 6);
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePositions, 3));
    this.tesseractLines = new THREE.LineSegments(
      edgeGeo,
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 })
    );
    this.spacetime4dGroup.add(this.tesseractLines);

    this.tesseractVertsMesh = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.18, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xfde68a }),
      16
    );
    this.spacetime4dGroup.add(this.tesseractVertsMesh);

    // 2. Minkowski Spacetime Light Cone Diagram (offset cleanly beside tesseract)
    const coneGroup = new THREE.Group();
    coneGroup.position.set(11.5, 0, 0);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    });
    const futureCone = new THREE.Mesh(new THREE.ConeGeometry(4.5, 5.2, 24, 6, true), coneMat);
    futureCone.position.y = 2.6;
    futureCone.rotation.x = Math.PI;
    const pastCone = new THREE.Mesh(new THREE.ConeGeometry(4.5, 5.2, 24, 6, true), coneMat);
    pastCone.position.y = -2.6;

    // Present hypersurface plane (t = 0)
    const present = new THREE.GridHelper(9, 8, 0xf59e0b, 0x334155);
    // Timelike worldline
    const wl = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-0.9, -5.2, 0.2),
        new THREE.Vector3(-0.2, -1.8, -0.1),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0.45, 2.2, 0.15),
        new THREE.Vector3(1.1, 5.2, -0.2),
      ]),
      new THREE.LineBasicMaterial({ color: 0xf59e0b })
    );
    coneGroup.add(futureCone, pastCone, present, wl);
    this.spacetime4dGroup.add(coneGroup);

    this.updateTesseractGeometry();
  }

  public setTesseractAngles(angles: TesseractAngles) {
    this.tesseractAngles = angles;
  }

  private updateTesseractGeometry() {
    const { xw, yw, zw, xy } = this.tesseractAngles;
    const proj: THREE.Vector3[] = [];
    const cXW = Math.cos(xw), sXW = Math.sin(xw);
    const cYW = Math.cos(yw), sYW = Math.sin(yw);
    const cZW = Math.cos(zw), sZW = Math.sin(zw);
    const cXY = Math.cos(xy), sXY = Math.sin(xy);

    this.tesseractBase4D.forEach((v, idx) => {
      let [x, y, z, w] = v;
      // Rotate XW
      [x, w] = [x * cXW - w * sXW, x * sXW + w * cXW];
      // Rotate YW
      [y, w] = [y * cYW - w * sYW, y * sYW + w * cYW];
      // Rotate ZW
      [z, w] = [z * cZW - w * sZW, z * sZW + w * cZW];
      // Rotate XY
      [x, y] = [x * cXY - y * sXY, x * sXY + y * cXY];

      // Stereographic / perspective projection from 4D -> 3D
      const d = 3.2;
      const scale4 = d / (d - w);
      const px = x * scale4 * 2.55 - 4.2;
      const py = y * scale4 * 2.55;
      const pz = z * scale4 * 2.55;
      proj.push(new THREE.Vector3(px, py, pz));

      _mat4.makeTranslation(px, py, pz);
      this.tesseractVertsMesh.setMatrixAt(idx, _mat4);
    });
    this.tesseractVertsMesh.instanceMatrix.needsUpdate = true;

    const attr = this.tesseractLines.geometry.attributes.position as THREE.BufferAttribute;
    this.tesseractEdges.forEach(([a, b], i) => {
      attr.setXYZ(i * 2, proj[a].x, proj[a].y, proj[a].z);
      attr.setXYZ(i * 2 + 1, proj[b].x, proj[b].y, proj[b].z);
    });
    attr.needsUpdate = true;
  }

  private buildGravitySimScene() {
    // Glowing animated plasma central mass body
    this.gravCentralMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1.75, 48, 32),
      this.sunSurfaceMat || new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );
    const starGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(255,228,150,0.9)', 'rgba(249,115,22,0.2)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    starGlow.scale.set(9.5, 9.5, 1);
    this.gravCentralMesh.add(starGlow);
    this.gravityGroup.add(this.gravCentralMesh);

    const gLight = new THREE.PointLight(0xfff4df, 3.6, 0, 0);
    this.gravityGroup.add(gLight);

    // Dynamic potential well grid with depth-mapped vertex colors
    const gridGeo = new THREE.BufferGeometry();
    const divs = 30;
    const vertCount = (divs + 1) * divs * 2 * 2;
    const linePts = new Float32Array(vertCount * 3);
    const lineCols = new Float32Array(vertCount * 3);
    gridGeo.setAttribute('position', new THREE.BufferAttribute(linePts, 3));
    gridGeo.setAttribute('color', new THREE.BufferAttribute(lineCols, 3));
    this.gravWellLines = new THREE.LineSegments(
      gridGeo,
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62 })
    );
    this.gravityGroup.add(this.gravWellLines);

    // Orbiting test planet/probe with subtle cyan halo
    this.gravProbeMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 28, 20),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0369a1, emissiveIntensity: 0.7, roughness: 0.35 })
    );
    const probeHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(125,211,252,0.9)', 'rgba(14,165,233,0.18)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    probeHalo.scale.set(2.4, 2.4, 1);
    this.gravProbeMesh.add(probeHalo);
    this.gravityGroup.add(this.gravProbeMesh);

    // Fading vertex-colored orbital trail
    this.gravTrailLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 })
    );
    this.gravityGroup.add(this.gravTrailLine);

    this.rebuildGravityWell();
    this.resetGravityOrbit();
  }

  private rebuildGravityWell() {
    const divs = 30;
    const extent = 28;
    const attr = this.gravWellLines.geometry.attributes.position as THREE.BufferAttribute;
    const colAttr = this.gravWellLines.geometry.attributes.color as THREE.BufferAttribute;
    const depthScale = 3.2 * this.gravParams.massSolar;
    const wellY = (x: number, z: number) => {
      const r = Math.hypot(x, z);
      return -1.4 - depthScale / Math.sqrt(r * r * 0.25 + 1.4);
    };
    const writeColor = (vi: number, y: number) => {
      const norm = Math.max(0, Math.min(1, (-y - 1.6) / Math.max(2.0, depthScale * 0.85)));
      _color.setHex(0x1e3a8a).lerp(new THREE.Color(0x38bdf8), Math.min(1, norm * 1.45));
      if (norm > 0.5) _color.lerp(new THREE.Color(0xf59e0b), (norm - 0.5) / 0.5);
      colAttr.setXYZ(vi, _color.r, _color.g, _color.b);
    };
    let idx = 0;
    for (let i = 0; i <= divs; i++) {
      const c = -extent + (i / divs) * extent * 2;
      for (let j = 0; j < divs; j++) {
        const a = -extent + (j / divs) * extent * 2;
        const b = -extent + ((j + 1) / divs) * extent * 2;
        const y1 = wellY(c, a);
        const y2 = wellY(c, b);
        const y3 = wellY(a, c);
        const y4 = wellY(b, c);
        attr.setXYZ(idx, c, y1, a); writeColor(idx++, y1);
        attr.setXYZ(idx, c, y2, b); writeColor(idx++, y2);
        attr.setXYZ(idx, a, y3, c); writeColor(idx++, y3);
        attr.setXYZ(idx, b, y4, c); writeColor(idx++, y4);
      }
    }
    attr.needsUpdate = true;
    colAttr.needsUpdate = true;

    const rScale = Math.pow(this.gravParams.massSolar, 0.34);
    this.gravCentralMesh.scale.setScalar(Math.max(0.55, Math.min(2.1, rScale)));
  }

  public setGravityParams(next: GravitySimParams, resetOrbit = false) {
    const massChanged = next.massSolar !== this.gravParams.massSolar;
    this.gravParams = { ...next };
    if (massChanged) this.rebuildGravityWell();
    if (resetOrbit) this.resetGravityOrbit();
  }

  public resetGravityOrbit() {
    this.gravState = {
      x: this.gravParams.initialRadiusAU,
      z: 0,
      vx: 0,
      vz: this.gravParams.initialVelocityKms,
    };
    this.gravTrailPts = [];
    this.updateGravityProbeVisual();
  }

  private stepGravitySim(dt: number) {
    if (this.gravParams.paused) return;
    // Exact dimensionless-scaled units: r in AU, v in km/s, mu = GM_sun / AU ≈ 887.128 AU*(km/s)^2
    // 1 time unit = 1 AU / (1 km/s) ≈ 4.74 years; h = dt * 0.034 completes 1 AU orbit in ~6.2 s.
    const mu = 887.128 * this.gravParams.massSolar;
    const subSteps = 12;
    const h = (dt * 0.034) / subSteps;
    for (let i = 0; i < subSteps; i++) {
      const r2 = this.gravState.x * this.gravState.x + this.gravState.z * this.gravState.z + 0.025;
      const r = Math.sqrt(r2);
      const acc = -mu / (r2 * r);
      const ax = acc * this.gravState.x;
      const az = acc * this.gravState.z;
      this.gravState.vx += ax * h;
      this.gravState.vz += az * h;
      this.gravState.x += this.gravState.vx * h;
      this.gravState.z += this.gravState.vz * h;
    }
    this.updateGravityProbeVisual();
  }

  private updateGravityProbeVisual() {
    const visScale = 8.5;
    const px = this.gravState.x * visScale;
    const pz = this.gravState.z * visScale;
    const r = Math.hypot(px, pz);
    const py = -1.1 - (3.2 * this.gravParams.massSolar) / Math.sqrt(r * r * 0.25 + 1.4);
    this.gravProbeMesh.position.set(px, py + 0.45, pz);

    const last = this.gravTrailPts[this.gravTrailPts.length - 1];
    if (!last || last.distanceTo(this.gravProbeMesh.position) > 0.24) {
      this.gravTrailPts.push(this.gravProbeMesh.position.clone());
      if (this.gravTrailPts.length > 300) this.gravTrailPts.shift();
      const n = this.gravTrailPts.length;
      const posArr = new Float32Array(n * 3);
      const colArr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const p = this.gravTrailPts[i];
        posArr[i * 3] = p.x;
        posArr[i * 3 + 1] = p.y;
        posArr[i * 3 + 2] = p.z;
        const t = i / Math.max(1, n - 1);
        _color.setHex(0x0284c7).lerp(new THREE.Color(0xfbbf24), t);
        colArr[i * 3] = _color.r * (0.25 + 0.75 * t);
        colArr[i * 3 + 1] = _color.g * (0.25 + 0.75 * t);
        colArr[i * 3 + 2] = _color.b * (0.25 + 0.75 * t);
      }
      this.gravTrailLine.geometry.dispose();
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
      tg.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      this.gravTrailLine.geometry = tg;
    }
  }

  private buildSatellitesScene() {
    const R = 7.5;
    const earthSet = createEarthTextures(this.maxAniso);
    this.satGlobe = new THREE.Mesh(
      new THREE.SphereGeometry(R, 48, 32),
      new THREE.MeshStandardMaterial({
        map: earthSet.map,
        bumpMap: earthSet.bumpMap,
        bumpScale: 0.1,
        roughness: 0.85,
      })
    );
    this.satellitesGroup.add(this.satGlobe);
    this.satellitesGroup.add(createAtmosphereMesh(R * 1.045, '#38bdf8', 0.55));
    this.satellitesGroup.add(createLatLonGrid(R * 1.008, 0x38bdf8, 0.12));

    const sunDir = new THREE.DirectionalLight(0xfff4df, 2.3);
    sunDir.position.set(22, 10, 18);
    this.satellitesGroup.add(sunDir);

    const palette = [0x22d3ee, 0xfbbf24, 0x34d399, 0x60a5fa, 0xf472b6, 0xa78bfa, 0xfb923c, 0x38bdf8, 0xeab308];

    SATELLITE_CATALOG.forEach((sat, idx) => {
      const color = palette[idx % palette.length];
      let satrec: satellite.SatRec | undefined;
      if (sat.tleLine1 && sat.tleLine2) {
        try {
          satrec = satellite.twoline2satrec(sat.tleLine1, sat.tleLine2);
        } catch {
          satrec = undefined;
        }
      }

      // Build orbit ellipse
      const orbitPts: THREE.Vector3[] = [];
      const visRadius =
        sat.id === 'jwst-sat' ? R + 16 : sat.id === 'gps-biir' ? R + 8.5 : R + 1.1 + (sat.altitudeKm / 900) * 1.8;

      if (satrec) {
        const now = new Date();
        const periodMin = sat.periodMin || 95;
        for (let i = 0; i <= 96; i++) {
          const t = new Date(now.getTime() + (i / 96) * periodMin * 60000);
          const pv = satellite.propagate(satrec, t);
          if (pv && pv.position && typeof pv.position !== 'boolean') {
            const p = pv.position;
            const mag = Math.hypot(p.x, p.y, p.z) || 1;
            const scaleR = (R + (sat.id === 'gps-biir' ? 8.5 : 1.0 + (mag - 6371) / 420)) / mag;
            orbitPts.push(new THREE.Vector3(p.x * scaleR, p.z * scaleR, -p.y * scaleR));
          }
        }
      } else {
        for (let i = 0; i <= 72; i++) {
          const a = (i / 72) * Math.PI * 2;
          orbitPts.push(new THREE.Vector3(Math.cos(a) * visRadius, Math.sin(a) * 2.1, Math.sin(a) * visRadius));
        }
      }

      const orbitLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(orbitPts),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: sat.id === this.selectedSatelliteId ? 0.92 : 0.25 })
      );
      this.satellitesGroup.add(orbitLine);

      let marker: THREE.Object3D;
      if (sat.id === 'iss') {
        marker = buildISSModel(0.28);
      } else if (sat.id === 'jwst-sat') {
        marker = buildJWSTModel(0.45);
      } else {
        marker = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.24, 0),
          new THREE.MeshBasicMaterial({ color })
        );
      }
      marker.userData.satId = sat.id;
      this.satellitesGroup.add(marker);
      this.clickableObjects.push(marker);

      this.satObjects.set(sat.id, { satrec, marker, orbitLine, color });
    });

    // Sub-satellite nadir beam line connecting selected spacecraft to Earth surface
    this.satNadirLine = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.75 })
    );
    this.satellitesGroup.add(this.satNadirLine);

    this.updateSatellites(new Date());
  }

  public selectSatellite(id: string) {
    this.selectedSatelliteId = id;
    this.satObjects.forEach((entry, sid) => {
      const mat = entry.orbitLine.material as THREE.LineBasicMaterial;
      mat.opacity = sid === id ? 0.96 : 0.2;
      mat.color.setHex(sid === id ? 0x22d3ee : entry.color);
    });
    const sel = this.satObjects.get(id);
    if (sel) {
      const pos = sel.marker.position.clone();
      const dir = pos.clone().normalize();
      this.camTransition = {
        active: true,
        targetPos: pos.clone().add(dir.multiplyScalar(7)).add(new THREE.Vector3(3, 2, 4)),
        targetLook: pos,
        followId: null,
      };
    }
  }

  private updateSatellites(now: Date) {
    const R = 7.5;
    const telemetry: Record<string, { lat: number; lon: number; altKm: number; velKms: number }> = {};

    SATELLITE_CATALOG.forEach((sat) => {
      const entry = this.satObjects.get(sat.id);
      if (!entry) return;
      if (entry.satrec) {
        const pv = satellite.propagate(entry.satrec, now);
        if (pv && pv.position && typeof pv.position !== 'boolean' && pv.velocity && typeof pv.velocity !== 'boolean') {
          const p = pv.position;
          const v = pv.velocity;
          const mag = Math.hypot(p.x, p.y, p.z) || 1;
          const scaleR = (R + (sat.id === 'gps-biir' ? 8.5 : 1.0 + (mag - 6371) / 420)) / mag;
          entry.marker.position.set(p.x * scaleR, p.z * scaleR, -p.y * scaleR);
          entry.marker.lookAt(0, 0, 0);

          const gmst = satellite.gstime(now);
          const geo = satellite.eciToGeodetic(p, gmst);
          telemetry[sat.id] = {
            lat: satellite.degreesLat(geo.latitude),
            lon: satellite.degreesLong(geo.longitude),
            altKm: geo.height,
            velKms: Math.hypot(v.x, v.y, v.z),
          };
        }
      } else {
        const ang = now.getTime() * 0.00008;
        const visR = R + 16;
        entry.marker.position.set(Math.cos(ang) * visR, Math.sin(ang) * 2.1, Math.sin(ang) * visR);
        telemetry[sat.id] = { lat: 0, lon: ((ang * 180) / Math.PI) % 180, altKm: sat.altitudeKm, velKms: 0.2 };
      }
    });

    const active = this.satObjects.get(this.selectedSatelliteId);
    if (active && this.satNadirLine) {
      const p = active.marker.position;
      const surf = p.clone().normalize().multiplyScalar(R * 1.005);
      this.satNadirLine.geometry.dispose();
      this.satNadirLine.geometry = new THREE.BufferGeometry().setFromPoints([surf, p.clone()]);
    }

    this.callbacks.onSatTelemetry?.(telemetry);
  }

  private buildVoyagerScene() {
    // Glowing animated Sun at Solar System origin
    const sun = new THREE.Mesh(
      new THREE.SphereGeometry(1.55, 32, 24),
      this.sunSurfaceMat || new THREE.MeshBasicMaterial({ color: 0xfde68a })
    );
    const sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(255,232,165,0.9)', 'rgba(251,146,60,0.22)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    sunGlow.scale.set(9, 9, 1);
    sun.add(sunGlow);
    this.voyagerGroup.add(sun);

    const light = new THREE.PointLight(0xfff4df, 3.5, 0, 0);
    this.voyagerGroup.add(light);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.15);
    rimLight.position.set(-40, 35, 30);
    this.voyagerGroup.add(rimLight);

    // Outer planet orbits + textured miniature flyby planets along Voyager 2 Grand Tour
    const jupTex = createJupiterTexture(this.maxAniso);
    const satTex = createSaturnTexture(this.maxAniso);
    const satRingTex = createSaturnRingTexture(this.maxAniso);
    const uranusTex = createSimplePlanetTexture([115, 190, 206], [164, 224, 232], true, 4.7, false, this.maxAniso).map;
    const neptuneTex = createSimplePlanetTexture([40, 82, 186], [96, 148, 240], true, 6.2, false, this.maxAniso).map;

    [
      { name: 'Jupiter', r: 5.2 * 0.42, color: 0xd97706, pPos: new THREE.Vector3(1.8, 0, 1.3), rad: 0.72, tex: jupTex },
      { name: 'Saturn', r: 9.5 * 0.42, color: 0xeab308, pPos: new THREE.Vector3(3.4, -0.1, 2.7), rad: 0.62, tex: satTex, ring: true },
      { name: 'Uranus', r: 19.2 * 0.42, color: 0x67e8f9, pPos: new THREE.Vector3(6.6, -0.2, 5.2), rad: 0.44, tex: uranusTex },
      { name: 'Neptune', r: 30.1 * 0.42, color: 0x60a5fa, pPos: new THREE.Vector3(10.5, -0.4, 7.5), rad: 0.42, tex: neptuneTex },
    ].forEach((p) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 96; i++) {
        const a = (i / 96) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * p.r, 0, Math.sin(a) * p.r));
      }
      this.voyagerGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(pts),
          new THREE.LineBasicMaterial({ color: p.color, transparent: true, opacity: 0.46 })
        )
      );
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(p.rad, 28, 20),
        new THREE.MeshStandardMaterial({ map: p.tex, roughness: 0.72 })
      );
      planet.position.copy(p.pPos);
      if (p.ring) {
        const ring = new THREE.Mesh(
          buildRadialRingGeometry(p.rad * 1.3, p.rad * 2.25, 64),
          new THREE.MeshStandardMaterial({ map: satRingTex, transparent: true, side: THREE.DoubleSide, depthWrite: false })
        );
        ring.rotation.z = 0.46;
        planet.add(ring);
      }
      this.voyagerGroup.add(planet);
    });

    // Subtle ecliptic reference disk grid
    const ecliptic = new THREE.GridHelper(34, 16, 0x1e3a8a, 0x0f172a);
    ecliptic.position.y = -0.05;
    (ecliptic.material as THREE.Material).transparent = true;
    (ecliptic.material as THREE.Material).opacity = 0.32;
    this.voyagerGroup.add(ecliptic);

    // Volumetric Fresnel Heliopause boundary shell (~121 AU scaled)
    this.voyagerHelioMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 } },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vViewPos = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec3 vNormal;
        varying vec3 vViewPos;
        void main() {
          vec3 v = normalize(vViewPos);
          float rim = pow(max(0.0, 0.85 - abs(dot(vNormal, v))), 2.6);
          float shimmer = 0.85 + 0.15 * sin(time * 0.9 + vNormal.y * 8.0);
          gl_FragColor = vec4(vec3(0.22, 0.74, 0.97), rim * 0.32 * shimmer);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const helio = new THREE.Mesh(new THREE.SphereGeometry(31.5, 48, 32), this.voyagerHelioMat);
    this.voyagerGroup.add(helio);
    const helioWire = new THREE.Mesh(
      new THREE.SphereGeometry(31.55, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.08, wireframe: true })
    );
    this.voyagerGroup.add(helioWire);

    const addMilestoneBeacon = (key: string, pos: THREE.Vector3, colorHex: number) => {
      const marker = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 16, 12),
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      marker.position.copy(pos);
      const glow = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: createGlowSpriteTexture(
            colorHex === 0x22d3ee ? 'rgba(103,232,249,0.9)' : 'rgba(252,211,77,0.9)',
            'rgba(15,23,42,0)'
          ),
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      glow.scale.set(2.2, 2.2, 1);
      marker.add(glow);
      this.voyagerGroup.add(marker);
      this.voyagerMilestoneCoords.set(key, pos.clone());
    };

    // Voyager 1 Trajectory (smooth CatmullRom tubular ribbon -> north of ecliptic after Saturn)
    const v1Hist = [
      new THREE.Vector3(0.35, 0, 0),      // 0: Launch
      new THREE.Vector3(1.8, 0.2, -1.2),  // 1: Jupiter Flyby
      new THREE.Vector3(3.3, 0.8, -2.5),  // 2: Saturn Flyby
      new THREE.Vector3(11.0, 7.6, -9.2), // 3: Pale Blue Dot
      new THREE.Vector3(24.0, 17.5, -18.5), // 4: Heliopause Crossing
    ];
    const v1Tip = new THREE.Vector3(32.5, 24.0, -25.2); // 5: Extrapolated Drift
    const v1Curve = new THREE.CatmullRomCurve3(v1Hist);
    this.voyagerGroup.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(v1Curve, 64, 0.14, 8, false),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee })
      )
    );
    const v1Dashed = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([v1Hist[v1Hist.length - 1], v1Tip]),
      new THREE.LineDashedMaterial({ color: 0x67e8f9, dashSize: 0.9, gapSize: 0.5, transparent: true, opacity: 0.85 })
    );
    v1Dashed.computeLineDistances();
    this.voyagerGroup.add(v1Dashed);
    v1Hist.forEach((pt, idx) => addMilestoneBeacon(`voyager1-${idx}`, pt, 0x22d3ee));
    addMilestoneBeacon('voyager1-5', v1Tip, 0x22d3ee);

    const v1Model = buildVoyagerModel(1.35);
    v1Model.position.copy(v1Tip);
    const v1Halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(34,211,238,0.65)', 'rgba(8,145,178,0.08)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    v1Halo.scale.set(9.5, 9.5, 1);
    v1Model.add(v1Halo);
    v1Model.userData.voyagerId = 'voyager1';
    this.voyagerGroup.add(v1Model);
    this.voyagerModels.set('voyager1', v1Model);
    this.clickableObjects.push(v1Model);

    // Voyager 2 Trajectory (Grand Tour -> dives sharply south after Neptune)
    const v2Hist = [
      new THREE.Vector3(0.35, 0, 0.1),     // 0: Launch
      new THREE.Vector3(1.8, 0, 1.3),      // 1: Jupiter Flyby
      new THREE.Vector3(3.4, -0.1, 2.7),   // 2: Saturn Flyby
      new THREE.Vector3(6.6, -0.2, 5.2),   // 3: Uranus Flyby
      new THREE.Vector3(10.5, -0.4, 7.5),  // 4: Neptune Flyby
      new THREE.Vector3(22.0, -14.5, 17.8), // 5: Heliopause Crossing
    ];
    const v2Tip = new THREE.Vector3(27.2, -19.2, 22.0); // 6: Extrapolated Drift
    const v2Curve = new THREE.CatmullRomCurve3(v2Hist);
    this.voyagerGroup.add(
      new THREE.Mesh(
        new THREE.TubeGeometry(v2Curve, 72, 0.14, 8, false),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b })
      )
    );
    const v2Dashed = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([v2Hist[v2Hist.length - 1], v2Tip]),
      new THREE.LineDashedMaterial({ color: 0xfcd34d, dashSize: 0.9, gapSize: 0.5, transparent: true, opacity: 0.85 })
    );
    v2Dashed.computeLineDistances();
    this.voyagerGroup.add(v2Dashed);
    v2Hist.forEach((pt, idx) => addMilestoneBeacon(`voyager2-${idx}`, pt, 0xf59e0b));
    addMilestoneBeacon('voyager2-6', v2Tip, 0xf59e0b);

    const v2Model = buildVoyagerModel(1.35);
    v2Model.position.copy(v2Tip);
    const v2Halo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createGlowSpriteTexture('rgba(245,158,11,0.65)', 'rgba(180,83,9,0.08)'),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    v2Halo.scale.set(9.5, 9.5, 1);
    v2Model.add(v2Halo);
    v2Model.userData.voyagerId = 'voyager2';
    this.voyagerGroup.add(v2Model);
    this.voyagerModels.set('voyager2', v2Model);
    this.clickableObjects.push(v2Model);
  }

  public focusVoyagerMilestone(voyagerId: 'voyager1' | 'voyager2', milestoneIdx: number) {
    const pos = this.voyagerMilestoneCoords.get(`${voyagerId}-${milestoneIdx}`);
    if (pos) {
      this.camTransition = {
        active: true,
        targetPos: pos.clone().add(new THREE.Vector3(7.5, 4.5, 9.5)),
        targetLook: pos.clone(),
        followId: null,
      };
    } else {
      this.focusObject(voyagerId);
    }
  }

  public setMode(newMode: CosmosMode, smooth = true) {
    this.mode = newMode;
    this.universeGroup.visible = newMode === 'universe';
    this.solarGroup.visible = newMode === 'solar';
    this.earthGroup.visible = newMode === 'earth';
    this.marsGroup.visible = newMode === 'mars';
    this.planetMapGroup.visible = newMode === 'planetmap';
    this.blackHoleGroup.visible = newMode === 'blackhole';
    this.spacetime4dGroup.visible = newMode === 'spacetime4d';
    this.gravityGroup.visible = newMode === 'gravity';
    this.satellitesGroup.visible = newMode === 'satellites';
    this.voyagerGroup.visible = newMode === 'voyager';

    if (newMode === 'earth' || newMode === 'satellites') {
      this.tryUpgradeEarthImagery();
    } else if (newMode === 'mars') {
      this.tryUpgradeMarsImagery();
    }

    this.resetCamera(smooth);
  }

  public resetCamera(smooth = true) {
    let pos = new THREE.Vector3(0, 42, 82);
    let look = new THREE.Vector3(0, 0, 0);
    this.controls.minDistance = 2;
    this.controls.maxDistance = 900;

    switch (this.mode) {
      case 'universe':
        pos.set(0, 95, 225);
        break;
      case 'solar':
        pos.set(0, this.scaleMode === 'scientific' ? 140 : 44, this.scaleMode === 'scientific' ? 260 : 84);
        break;
      case 'earth':
        pos.set(0, 6, 26);
        this.controls.minDistance = 12.2;
        this.controls.maxDistance = 58;
        break;
      case 'mars':
        pos.set(0, 5, 25);
        this.controls.minDistance = 12.2;
        this.controls.maxDistance = 54;
        break;
      case 'planetmap':
        pos.set(0, 6.5, this.planetMapId === 'saturn' ? 36 : 26);
        this.controls.minDistance = 12.2;
        this.controls.maxDistance = 68;
        break;
      case 'blackhole':
        pos.set(0, 7.5, 25);
        this.controls.minDistance = 7;
        this.controls.maxDistance = 75;
        break;
      case 'spacetime4d':
        pos.set(4, 6, 26);
        break;
      case 'gravity':
        pos.set(0, 19, 34);
        break;
      case 'satellites':
        pos.set(0, 10, 24);
        this.controls.minDistance = 10;
        this.controls.maxDistance = 64;
        break;
      case 'voyager':
        pos.set(10, 34, 66);
        break;
    }

    if (smooth) {
      this.camTransition = { active: true, targetPos: pos, targetLook: look, followId: null };
    } else {
      this.camera.position.copy(pos);
      this.controls.target.copy(look);
      this.controls.update();
    }
  }

  public focusObject(id: string) {
    if (this.mode === 'solar') {
      if (id === 'sun') {
        this.camTransition = {
          active: true,
          targetPos: new THREE.Vector3(0, 8, 22),
          targetLook: new THREE.Vector3(0, 0, 0),
          followId: null,
        };
        return;
      }
      const p = this.planetNodes.get(id);
      if (p) {
        const dist = Math.max(4.5, p.orbit.visualRadius * (p.orbit.hasRings ? 5.8 : 4.6));
        this.camTransition = {
          active: true,
          targetPos: p.pivot.position.clone().add(new THREE.Vector3(dist, dist * 0.45, dist)),
          targetLook: p.pivot.position.clone(),
          followId: id,
        };
      }
    } else if (this.mode === 'voyager') {
      const m = this.voyagerModels.get(id);
      if (m) {
        this.camTransition = {
          active: true,
          targetPos: m.position.clone().add(new THREE.Vector3(8, 5, 10)),
          targetLook: m.position.clone(),
          followId: null,
        };
      }
    } else if (this.mode === 'universe') {
      if (id === 'observable-universe') {
        this.camTransition = {
          active: true,
          targetPos: new THREE.Vector3(0, 130, 340),
          targetLook: new THREE.Vector3(0, 0, 0),
          followId: null,
        };
        return;
      }
      const target = this.clickableObjects.find(
        (o) => o.userData.cosmosId === id && this.isDescendantOf(o, this.universeGroup)
      );
      if (target) {
        const worldPos = new THREE.Vector3();
        target.getWorldPosition(worldPos);
        const offset =
          id === 'laniakea'
            ? new THREE.Vector3(45, 58, 125)
            : id === 'eagle-nebula' || id === 'orion-nebula' || id === 'pleiades'
            ? new THREE.Vector3(0, 5, 17)
            : new THREE.Vector3(0, 22, 54);
        this.camTransition = {
          active: true,
          targetPos: worldPos.clone().add(offset),
          targetLook: worldPos,
          followId: null,
        };
      }
    }
  }

  public flyToEarthCoord(lat: number, lon: number, dist = 16.2) {
    const [x, y, z] = latLonToVector3(lat, lon, dist);
    this.camTransition = {
      active: true,
      targetPos: new THREE.Vector3(x, y, z),
      targetLook: new THREE.Vector3(0, 0, 0),
      followId: null,
    };
  }

  public flyToMarsCoord(lat: number, lon: number, dist = 16.2) {
    const [x, y, z] = latLonToVector3(lat, lon, dist);
    this.camTransition = {
      active: true,
      targetPos: new THREE.Vector3(x, y, z),
      targetLook: new THREE.Vector3(0, 0, 0),
      followId: null,
    };
  }

  public setScaleMode(mode: ScaleMode) {
    this.scaleMode = mode;
    this.rebuildSolarOrbits();
    this.updateSolarPositions(0);
    if (this.mode === 'solar') this.resetCamera(true);
  }

  public setLayers(layers: LayerVisibility) {
    this.layers = layers;
    this.planetNodes.forEach(({ orbitLine, atmosphere, clouds }) => {
      orbitLine.visible = layers.orbits;
      if (atmosphere) atmosphere.visible = layers.atmosphere;
      if (clouds) clouds.visible = layers.clouds;
    });
    if (this.asteroidBelt) this.asteroidBelt.visible = layers.asteroids;
    if (this.kuiperBelt) this.kuiperBelt.visible = layers.asteroids;
    if (this.cometOrbitLine) this.cometOrbitLine.visible = layers.orbits;
    this.earthGrid.visible = layers.grid;
    this.earthClouds.visible = layers.clouds;
    this.earthAtmo.visible = layers.atmosphere;
    this.earthNightMesh.visible = layers.nightLights;
    this.marsGrid.visible = layers.grid;
    if (this.planetMapGrid) this.planetMapGrid.visible = layers.grid;
    if (this.planetMapClouds) this.planetMapClouds.visible = layers.clouds;
    if (this.planetMapAtmo) this.planetMapAtmo.visible = layers.atmosphere;
  }

  public setPlayback(paused: boolean, speedDaysPerSec: number) {
    this.isPaused = paused;
    this.simSpeedDaysPerSec = speedDaysPerSec;
  }

  public setSimDate(isoDate: string) {
    const parsed = new Date(isoDate);
    if (Number.isNaN(parsed.getTime())) return;
    this.simDate = parsed;
    this.updateSolarPositions(0);
    this.callbacks.onSimDateChange?.(this.simDate.toISOString().slice(0, 10));
  }

  public setQuality(quality: QualityPreset) {
    this.quality = quality;
    const ratioMap: Record<QualityPreset, number> = {
      low: 0.85,
      medium: 1.0,
      high: Math.min(window.devicePixelRatio || 1, 2.0),
      ultra: Math.min(window.devicePixelRatio || 1, 2.5),
    };
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : ratioMap[quality]);
    if (this.starfieldMat) {
      this.starfieldMat.uniforms.uPixelRatio.value = this.renderer.getPixelRatio();
    }
    void this.quality;
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.08, (now - this.lastClockTime) / 1000);
    this.lastClockTime = now;
    this.elapsedSec += dt;

    // Advance simulation clock in Solar System mode
    if (!this.isPaused && this.mode === 'solar') {
      const deltaDays = dt * this.simSpeedDaysPerSec;
      this.simDate = new Date(this.simDate.getTime() + deltaDays * 86400000);
      this.updateSolarPositions(deltaDays);
      if (now - this.lastUiSync > 350) {
        this.lastUiSync = now;
        this.callbacks.onSimDateChange?.(this.simDate.toISOString().slice(0, 10));
      }
    }

    if (this.starfieldMat) {
      this.starfieldMat.uniforms.time.value = this.elapsedSec;
    }
    if (this.sunSurfaceMat && (this.mode === 'solar' || this.mode === 'gravity' || this.mode === 'voyager')) {
      this.sunSurfaceMat.uniforms.time.value = this.elapsedSec;
    }
    if (this.mode === 'solar' && this.sunCoronaMat) {
      this.sunCoronaMat.uniforms.time.value = this.elapsedSec;
    }
    if (this.mode === 'universe') {
      this.starfield.rotation.y += dt * 0.003;
      if (this.universeHorizonMat) {
        this.universeHorizonMat.uniforms.time.value = this.elapsedSec;
      }
    }
    if (this.mode === 'earth') {
      this.earthClouds.rotation.y += dt * 0.008;
      if (this.earthDayCycleAuto) {
        this.setEarthSolarHour(this.earthSolarHour + dt * 1.4, true);
      }
    }
    if (this.mode === 'planetmap') {
      if (this.planetMapClouds) {
        this.planetMapClouds.rotation.y += dt * 0.008;
      }
      if (this.planetMapDayAuto) {
        this.setPlanetMapSolarHour(this.planetMapSolarHour + dt * 1.4, true);
      }
    }
    if (this.mode === 'blackhole') {
      this.bhShaderMat.uniforms.time.value = this.elapsedSec;
      const bb = this.blackHoleGroup.getObjectByName('bhBillboard');
      if (bb) bb.lookAt(this.camera.position);
      if (this.bhPlasmaRing) {
        this.bhPlasmaRing.visible = this.bhTarget !== 'wormhole';
        this.bhPlasmaRing.rotation.y += dt * 0.38;
      }
      if (this.bhWormholeGroup.visible) {
        this.bhWormholeGroup.rotation.y += dt * 0.14;
      }
    }
    if (this.mode === 'spacetime4d') {
      if (this.tesseractAngles.autoRotate) {
        this.tesseractAngles.xw += dt * 0.42;
        this.tesseractAngles.yw += dt * 0.28;
      }
      this.updateTesseractGeometry();
    }
    if (this.mode === 'gravity') {
      this.stepGravitySim(dt);
    }
    if (this.mode === 'satellites' && now - this.satLastUpdate > 1200) {
      this.satLastUpdate = now;
      this.updateSatellites(new Date());
    }
    if (this.mode === 'voyager') {
      if (this.voyagerHelioMat) {
        this.voyagerHelioMat.uniforms.time.value = this.elapsedSec;
      }
      this.voyagerModels.forEach((m) => {
        m.rotation.y += dt * 0.28;
      });
    }

    // Smooth camera focus transition
    if (this.camTransition.active) {
      if (this.camTransition.followId) {
        const node = this.planetNodes.get(this.camTransition.followId);
        if (node) {
          _v3B.copy(node.pivot.position).sub(this.camTransition.targetLook);
          this.camTransition.targetLook.copy(node.pivot.position);
          this.camTransition.targetPos.add(_v3B);
        }
      }
      const k = 1 - Math.exp(-5.0 * dt);
      this.camera.position.lerp(this.camTransition.targetPos, k);
      this.controls.target.lerp(this.camTransition.targetLook, k);
      if (
        this.camera.position.distanceTo(this.camTransition.targetPos) < 0.18 &&
        this.controls.target.distanceTo(this.camTransition.targetLook) < 0.18
      ) {
        this.camTransition.active = false;
      }
    }

    this.controls.update();
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement);
    }
    void _v3C;
  }
}
