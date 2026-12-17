/**
 * IndexedDB do próprio navegador, na origem do app. Nada sai do aparelho.
 * Banco "ritmo-wrapped": armazém "meta" (1 registro) e armazém "activities" (1 registro por atividade).
 */
import type { DatasetStore, StoredDataset } from './stored'

export const DB_NAME = 'ritmo-wrapped'
const DB_VERSION = 1

export const idbSupported = () => typeof indexedDB !== 'undefined' && indexedDB !== null

/**
 * Abre o banco. Com `create: false` NÃO cria nada: se o banco não existe, devolve null
 * (assim, quem nunca optou por guardar dados nunca tem um banco, nem vazio, no navegador).
 */
function open(create: boolean): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    let absent = false
    req.onupgradeneeded = () => {
      if (!create) { absent = true; req.transaction?.abort(); return }
      const db = req.result
      db.createObjectStore('meta')
      db.createObjectStore('activities', { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => {
      if (absent) { indexedDB.deleteDatabase(DB_NAME); resolve(null); return } // o aborto desfaz a criação; garante que nada fique
      reject(req.error ?? new Error('Não foi possível abrir o armazenamento do navegador.'))
    }
    req.onblocked = () => reject(new Error('O armazenamento está bloqueado por outra aba. Feche as outras abas do Ritmo Wrapped e tente de novo.'))
  })
}

const done = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve()
  tx.onerror = () => reject(tx.error ?? new Error('Falha ao gravar no navegador.'))
  tx.onabort = () => reject(tx.error ?? new Error('A gravação foi cancelada (espaço insuficiente ou bloqueada pelo navegador).'))
})
const wrap = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error) })

export function idbStore(): DatasetStore {
  return {
    async load() {
      const db = await open(false)
      if (!db) return undefined
      try {
        const tx = db.transaction(['meta', 'activities'], 'readonly')
        const [meta, activities] = await Promise.all([wrap(tx.objectStore('meta').get('dataset')), wrap(tx.objectStore('activities').getAll())])
        return meta === undefined ? undefined : { meta, activities }
      } finally { db.close() }
    },
    async save(d: StoredDataset) {
      const db = (await open(true))!
      try {
        // Uma única transação: ou tudo é gravado, ou nada (não deixa dados pela metade).
        const tx = db.transaction(['meta', 'activities'], 'readwrite')
        const acts = tx.objectStore('activities')
        acts.clear()
        for (const a of d.activities) acts.put(a)
        tx.objectStore('meta').put(d.meta, 'dataset')
        await done(tx)
      } finally { db.close() }
    },
    async clear() {
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.deleteDatabase(DB_NAME)
        req.onsuccess = () => resolve()
        req.onerror = () => reject(req.error ?? new Error('Não foi possível apagar o armazenamento.'))
        req.onblocked = () => reject(new Error('Outra aba do Ritmo Wrapped está usando o armazenamento. Feche-a e tente apagar de novo.'))
      })
    },
    async isEmpty() {
      // Confere por leitura. Sem banco = vazio. Com banco, vazio só se não houver nenhum registro.
      const db = await open(false)
      if (!db) return true
      try {
        const tx = db.transaction(['meta', 'activities'], 'readonly')
        const [m, n] = await Promise.all([wrap(tx.objectStore('meta').count()), wrap(tx.objectStore('activities').count())])
        return m === 0 && n === 0
      } finally { db.close() }
    },
  }
}
