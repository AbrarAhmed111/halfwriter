import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'

/** The parts of a browser that keep things, for tests. Tabs opened in one share it. */
export function browser() {
  const disk = new Map<string, string>()
  const state = {
    fullDisk: false,
    fullStorage: false,
    /** Stands between the app and the database. */
    write: undefined as ((value: Record<string, unknown>) => unknown) | undefined,
  }
  const localStorage = new Proxy(
    {
      getItem: (key: string) => disk.get(key) ?? null,
      removeItem: (key: string) => void disk.delete(key),
      setItem(key: string, value: string) {
        if (state.fullStorage) throw new DOMException('No room', 'QuotaExceededError')
        disk.set(key, value)
      },
    },
    { ownKeys: () => [...disk.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) },
  )
  Object.assign(globalThis, { localStorage, indexedDB: new IDBFactory(), IDBKeyRange })
  const real = putOf(IDBObjectStore.prototype)
  IDBObjectStore.prototype.put = function (value: Record<string, unknown>, key?: IDBValidKey) {
    if (state.fullDisk) throw new DOMException('No room', 'QuotaExceededError')
    return real.call(this, state.write ? state.write(value) : value, key)
  }
  return {
    disk,
    state,
    end() {
      IDBObjectStore.prototype.put = real
      for (const name of ['localStorage', 'indexedDB', 'IDBKeyRange'])
        delete (globalThis as Record<string, unknown>)[name]
    },
  }
}

const puts = new WeakMap<object, IDBObjectStore['put']>()
const putOf = (proto: IDBObjectStore) => {
  if (!puts.has(proto)) puts.set(proto, proto.put)
  return puts.get(proto)!
}
