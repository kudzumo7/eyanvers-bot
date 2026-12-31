import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, MToonMaterial } from '@pixiv/three-vrm';
window.EYANVRM = { THREE, GLTFLoader, VRMLoaderPlugin, VRMUtils, MToonMaterial };
