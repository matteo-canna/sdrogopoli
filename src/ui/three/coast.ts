import * as THREE from 'three';
import { waterNormals } from './diorama';

export class Coast {
  private uniforms = {
    waves: { value: waterNormals() },
    time: { value: 0 },
    night: { value: 0 },
    halfSpan: { value: 0 },
    deep: { value: new THREE.Color() },
    shelf: { value: new THREE.Color() },
  };

  constructor(scene: THREE.Scene, span: number, boardId: string) {
    this.uniforms.halfSpan.value = span / 2;
    this.uniforms.deep.value.setHex(boardId === 'alpi' ? 0x153654 : 0x083b53);
    this.uniforms.shelf.value.setHex(boardId === 'alpi' ? 0x6da8bc : boardId === 'venti' ? 0x23d6b3 : 0x209caa);
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        varying vec2 uvSea;
        void main() {
          vec4 p = modelMatrix * vec4(position, 1.);
          uvSea = p.xz;
          gl_Position = projectionMatrix * viewMatrix * p;
        }`,
      fragmentShader: `
        uniform sampler2D waves;
        uniform float time, night, halfSpan;
        uniform vec3 deep, shelf;
        varying vec2 uvSea;
        void main() {
          vec2 p = uvSea;
          vec2 w = texture2D(waves, p * .16 + vec2(.015, -.018) * time).xy - .5;
          vec2 b = texture2D(waves, p * vec2(.39,.63) - time * .019 + .07*w).xy - .5;
          vec2 q = abs(p) - halfSpan + .22;
          float d = length(max(q,0.)) + min(max(q.x,q.y),0.) - .22;
          float swell = w.x + b.y;
          float depth = smoothstep(.1, 4.8, d + swell * 1.1);
          vec3 sea = mix(shelf, deep, .2 + .8 * depth);
          float contour = d + .09 * swell + .018 * sin(time*2. + p.x*5.);
          float foam = 1. - smoothstep(.015,.06,abs(contour-.12));
          float surf = 1. - smoothstep(.005,.03,abs(contour-.24-.035*sin(time*2.)));
          sea *= (.8 + .46*swell) * smoothstep(-.08,.64,d);
          sea += vec3(.32,.68,.78) * (foam*.58 + surf*.33) * (.54 + b.x);
          sea += vec3(.76,.97,1.) * smoothstep(.43,.64,w.y + b.x) * (.8-.65*depth);
          sea *= mix(vec3(1.), vec3(.12,.19,.36), night);
          gl_FragColor = vec4(sea,1.);
          #include <colorspace_fragment>
        }`,
    }));
    sea.rotation.x = -Math.PI / 2;
    sea.position.y = -0.5;
    scene.add(sea);
  }

  update(dt: number, night: number): void {
    this.uniforms.time.value += dt;
    this.uniforms.night.value = night;
  }
}
