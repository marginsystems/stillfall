import type { WebGLRenderer } from 'three'
import { pickSamples, sharedSamples } from './tune.ts'

function sampleCounts(gl: WebGL2RenderingContext, format: number): Int32Array | null {
  const counts: unknown = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)
  return counts instanceof Int32Array ? counts : null
}

export function countsOf(renderer: WebGLRenderer): number[] {
  const gl = renderer.getContext() as WebGL2RenderingContext
  return sharedSamples(sampleCounts(gl, gl.RGBA16F), sampleCounts(gl, gl.DEPTH_COMPONENT24))
}

export function samplesOf(renderer: WebGLRenderer): number {
  const gl = renderer.getContext() as WebGL2RenderingContext
  return pickSamples(sampleCounts(gl, gl.RGBA16F), sampleCounts(gl, gl.DEPTH_COMPONENT24))
}

export const enlargedFor = (samples: number): number => (samples >= 4 ? 1 : samples >= 2 ? 1.25 : 1.5)
