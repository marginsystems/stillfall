import { parentPort } from 'node:worker_threads'
import { run } from './plan.ts'
import type { Job } from './plan.ts'

parentPort?.on('message', (job: Job) => parentPort?.postMessage(run(job)))
