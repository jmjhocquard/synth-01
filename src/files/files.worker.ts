/// <reference lib="webworker" />
import { type Task, answer } from './tasks.ts'

const me = self as unknown as DedicatedWorkerGlobalScope
me.onmessage = (e: MessageEvent<Task>) => void answer(e.data, (a, tr = []) => me.postMessage(a, tr))
