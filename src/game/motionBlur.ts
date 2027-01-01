import * as THREE from 'three';

/**
 * Velocity-driven radial speed Motion Blur post-processing shader.
 * Radiates outward from the highway vanishing point while protecting
 * the central player car region so gameplay readability stays razor-sharp.
 */
export const SpeedMotionBlurShader = {
  name: 'HighwaySpeedMotionBlurShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uCenter: { value: new THREE.Vector2(0.5, 0.44) },
    uStrength: { value: 0.0 },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uCenter;
    uniform float uStrength;
    uniform float uTime;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      if (uStrength < 0.001) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      vec2 dir = vUv - uCenter;
      float dist = length(dir);

      // Protect the hero player car zone so the car & nearby lane lines remain crisp
      float radialMask = smoothstep(0.14, 0.62, dist);
      float blurAmount = uStrength * radialMask;

      if (blurAmount < 0.0005) {
        gl_FragColor = texture2D(tDiffuse, vUv);
        return;
      }

      // 10-tap jittered directional streak along radial velocity vector
      vec2 stepUv = dir * (blurAmount * 0.11);
      float jitter = hash12(gl_FragCoord.xy + fract(uTime) * 31.0) - 0.5;
      vec3 accum = vec3(0.0);
      float totalW = 0.0;

      for (int i = 0; i < 10; i++) {
        float t = (float(i) + 0.5 + jitter * 0.35) / 10.0;
        float weight = 1.0 - t * 0.45;
        vec2 sampleUv = clamp(vUv - stepUv * t, vec2(0.001), vec2(0.999));
        accum += texture2D(tDiffuse, sampleUv).rgb * weight;
        totalW += weight;
      }

      gl_FragColor = vec4(accum / totalW, 1.0);
    }
  `,
};
