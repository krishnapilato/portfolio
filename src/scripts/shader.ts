import { BufferAttribute, Color, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, MaxEquation, Mesh, MeshBasicNodeMaterial, OneFactor, OrthographicCamera, Scene, Vector2, Vector3, Vector4, WebGPURenderer } from "three/webgpu";
import { attribute, cos, float, instanceIndex, mix, positionGeometry, sin, smoothstep, time, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import gsap from "gsap";
import type { Painter, Shape } from "./thread";

const TAU = Math.PI * 2;
// Half the width of a segment in pixels: room for the thread and its halo, for the open fan of colours, and for the shadow.
const LINE = 14, FAN = 70, SHADE = 26;
// One turn of the two strands, in pixels.
const TWIST = 26;
// The light comes from the upper left, in front of the page; the second vector lies halfway between it and the eye.
const LIGHT = new Vector3(-.42, .62, .66).normalize(), SHINE = LIGHT.clone().add(new Vector3(0, 0, 1)).normalize();

/**
 * Three.js draws the thread with custom shaders that compile to WGSL or, on the WebGL 2 fallback, to GLSL: a round cord of
 * two twisted strands, lit from one side, and the shadow it leaves on the page, further away the closer the thread comes.
 * Every segment is a capsule measured in the fragment shader, and overlaps keep the stronger of the two: corners stay whole.
 */
export async function shaded(data: Shape, webgpu: boolean, lost: () => void): Promise<Painter> {
  const canvas = document.createElement("canvas");
  const renderer = new WebGPURenderer({ canvas, alpha: true, antialias: false, depth: false, forceWebGL: !webgpu });
  renderer.onDeviceLost = lost;
  await renderer.init();

  const count = data.segments.length / 4;
  const segments = new InstancedBufferAttribute(data.segments, 4).setUsage(DynamicDrawUsage);
  const swell = new InstancedBufferAttribute(data.swell, 2).setUsage(DynamicDrawUsage);
  // One quad: x runs along a segment from 0 to 1, y across it from -1 to 1.
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 0, 1, 0, 1, 1, 0]), 3));
  geometry.setAttribute("segment", segments);
  geometry.setAttribute("swell", swell);
  geometry.setIndex([0, 1, 2, 2, 1, 3]);
  geometry.instanceCount = count;

  const ink = uniform(new Vector3()), night = uniform(0), radius = uniform(2), turns = uniform(50), prism = uniform(0), pixel = uniform(1), edge = uniform(1);
  const finish = uniform(new Vector4()), hand = uniform(new Vector2());
  const braid = finish.x, gloss = finish.y, opacity = finish.z, grain = finish.w;
  const segment = attribute<"vec4">("segment", "vec4");
  const from = segment.xy, to = segment.zw;
  const span = to.sub(from), length = span.length().max(1e-6);
  const forward = span.div(length), across = vec2(forward.y.negate(), forward.x);
  // Past the glass the line opens into the colours it was always made of.
  const opening = (x: typeof from.x) => prism.mul(smoothstep(0, edge, x));
  const step = positionGeometry.x, side = positionGeometry.y;
  const base = mix(from, to, step);
  const half = mix(float(LINE), float(FAN), opening(base.x)).mul(pixel);
  const place = varying(base.add(forward.mul(step.mul(2).sub(1)).mul(half)).add(across.mul(side).mul(half)));

  const reach = place.sub(from).dot(forward).div(length);
  const distance = place.sub(from.add(span.mul(reach.clamp(0, 1)))).length().div(pixel);
  const open = opening(place.x);
  const body = attribute<"vec2">("swell", "vec2");
  const thick = body.x.mul(radius);
  const line = smoothstep(thick.sub(.5), thick.add(.5), distance).oneMinus();
  // At night the thread also gives light.
  const halo = distance.mul(-.4).exp().mul(smoothstep(LINE * .6, LINE, distance).oneMinus()).mul(night).mul(.3);
  // One slow glint travels the whole length, and never leaves it.
  const along = instanceIndex.toFloat().add(reach.clamp(0, 1)).div(count);
  const glint = cos(along.sub(time.mul(.05)).mul(TAU)).max(0).pow(80);
  // The surface: round across its width, with the strands winding along it.
  const v = place.sub(from).dot(across).div(pixel).div(thick).clamp(-.98, .98);
  // Coordinates follow the material rather than the screen. A reflection
  // stays on the caught strand even at crossings or after the hand lets go.
  const touch = smoothstep(0, hand.y.mul(.026).add(.018), along.sub(hand.x).abs()).oneMinus().mul(hand.y);
  const polish = gloss.add(touch.mul(.34)).min(1);
  const twist = braid.mul(touch.mul(-.65).add(1));
  const phase = along.mul(turns).mul(TAU);
  const wind = phase.add(v.mul(2.2));
  const facing = vec3(across.mul(v).add(forward.mul(cos(wind)).mul(twist).mul(.48)), v.mul(v).oneMinus().sqrt()).normalize();
  const groove = sin(wind).abs().smoothstep(0, .66).oneMinus().mul(twist).mul(.53).oneMinus();
  // Grain runs along the book spines. Short fibres break up the matte paper.
  const fibres = sin(phase.mul(2.7).add(v.mul(7))).mul(sin(phase.mul(1.63)));
  const veins = sin(v.mul(9).add(sin(phase.mul(.19)).mul(1.8)).add(phase.mul(.08)));
  const wood = smoothstep(.78, 1, grain);
  const texture = mix(fibres, veins, wood).mul(grain).mul(.52).add(1);
  const dye = mix(ink, vec3(.24, .093, .045), wood.mul(.86));
  const lit = facing.dot(vec3(LIGHT)).max(0).mul(.95).add(.4).mul(groove).mul(texture);
  const rim = smoothstep(.52, .98, v.abs());
  const specular = facing.dot(vec3(SHINE)).max(0).pow(polish.mul(38).add(6));
  const shine = specular.mul(polish).mul(glint.mul(1.3).add(.58).add(touch)).mul(groove);
  const reflected = shine.add(rim.mul(prism).mul(.65)).add(touch.mul(.28));
  const cord = dye.mul(lit).add(mix(vec3(1, .9, .74), vec3(.55, .88, 1), prism).mul(reflected));
  const spectrum = cos(vec3(0, .33, .67).add(side.mul(.36)).mul(TAU)).mul(.3).add(.62);
  const inside = smoothstep(-.1, 0, reach).mul(smoothstep(1, 1.1, reach).oneMinus());
  const fan = smoothstep(.4, 1, side.abs()).oneMinus().mul(inside).mul(open.mul(-.35).add(.6));
  const bent = smoothstep(.02, .3, open);

  const color = mix(mix(ink, cord, line), spectrum, bent);
  const coverage = opacity.add(rim.mul(prism).mul(.6)).add(touch.mul(.45)).min(1);
  const glow = halo.mul(glint.mul(gloss).mul(3).add(touch.mul(3)).add(1)).mul(opacity);
  const alpha = mix(line.mul(coverage).add(glow).min(1), fan.add(touch.mul(line).mul(.5)).min(1), bent);
  // Between the thread and its own shadow, too, the stronger wins: the thread is always whole.
  const mesh = (position: typeof from, paint: ReturnType<typeof vec4>): Mesh => {
    const material = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, premultipliedAlpha: true });
    material.blending = CustomBlending;
    material.blendEquation = MaxEquation;
    material.blendSrc = OneFactor;
    material.blendDst = OneFactor;
    material.positionNode = vec3(position, 0);
    material.colorNode = paint;
    const drawn = new Mesh(geometry, material);
    drawn.frustumCulled = false;
    return drawn;
  };

  // The shadow falls away from the light. As the thread comes closer it moves off, grows softer and fades.
  const lift = body.y.abs();
  // Bound each shadow quad to its visible penumbra, especially when the cord rests on the page.
  const soft = lift.mul(45).add(5);
  const extent = soft.mul(2.5).add(thick).min(SHADE);
  const ground = varying(base.add(forward.mul(step.mul(2).sub(1)).add(across.mul(side)).mul(extent).mul(pixel)));
  const fallen = ground.sub(from);
  const gap = fallen.sub(span.mul(fallen.dot(forward).div(length).clamp(0, 1))).length().div(pixel);
  const dark = gap.sub(thick.mul(.6)).max(0).div(soft).pow(2).negate().exp().mul(smoothstep(extent.mul(.8), extent, gap).oneMinus());
  const shadow = dark.mul(opacity).mul(float(.21).div(lift.mul(7).add(1))).mul(opening(ground.x).oneMinus());
  const cast = vec2(.55, -.85).mul(lift.mul(110).add(7)).mul(pixel);
  const scene = new Scene().add(mesh(ground.add(cast), vec4(vec3(.004, .006, .03), shadow)), mesh(place, vec4(color, alpha)));
  const camera = new OrthographicCamera(-1, 1, 1, -1, -1, 1);

  return {
    canvas,
    resize: (width, height) => {
      const aspect = width / height;
      camera.left = -aspect;
      camera.right = aspect;
      camera.updateProjectionMatrix();
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.max(1, Math.sqrt(4_000_000 / (width * height)))));
      renderer.setSize(width, height, false);
      pixel.value = 2 / height;
      radius.value = Math.min(Math.max(height * .003, 1.8), 2.8);
      turns.value = Math.round(width * 1.1 / TWIST);
      edge.value = aspect;
    },
    look: (color, isPrism, seconds) => {
      const { r, g, b } = new Color(color);
      gsap.to(night, { value: r + g + b > .9 ? 1 : 0, duration: seconds, ease: "power2.inOut", overwrite: true });
      gsap.to(ink.value, { x: r, y: g, z: b, duration: seconds, ease: "power2.inOut", overwrite: true });
      gsap.to(prism, { value: isPrism ? 1 : 0, duration: seconds, ease: "power2.inOut", overwrite: true });
    },
    draw: () => {
      finish.value.fromArray(data.surface);
      hand.value.fromArray(data.surface, 4);
      segments.needsUpdate = true;
      swell.needsUpdate = true;
      renderer.render(scene, camera);
    },
  };
}
