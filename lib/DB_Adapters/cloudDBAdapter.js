import gotModule from 'got'

// Interop ESM/CJS — aman untuk got v11 sampai v14
var got = typeof gotModule === 'function' ? gotModule : gotModule.default

var stringify = obj => JSON.stringify(obj, null, 2)

var parse = str => {
    // Pastikan input string; jika sudah objek, kembalikan apa adanya
    if (typeof str !== 'string') return str
    return JSON.parse(str, (_, v) => {
        if (
            v !== null &&
            typeof v === 'object' &&
            'type' in v &&
            v.type === 'Buffer' &&
            'data' in v &&
            Array.isArray(v.data)
        ) {
            return Buffer.from(v.data)
        }
        return v
    })
}

class CloudDBAdapter {
    constructor(url, {
        serialize = stringify,
        deserialize = parse,
        fetchOptions = {}
    } = {}) {
        this.url = url
        this.serialize = serialize
        this.deserialize = deserialize
        this.fetchOptions = fetchOptions
    }

    async read() {
        try {
            var res = await got(this.url, {
                method: 'GET',
                timeout: { request: 15000 },
                responseType: 'text', // paksa string agar deserialize konsisten
                ...this.fetchOptions,
                headers: {
                    'Accept': 'application/json;q=0.9,text/plain',
                    ...(this.fetchOptions.headers || {})
                }
            })
            if (res.statusCode !== 200) throw new Error(res.statusMessage || `HTTP ${res.statusCode}`)
            return this.deserialize(res.body)
        } catch (e) {
            console.error('[CloudDBAdapter] read gagal:', e?.message || e)
            return null
        }
    }

    async write(obj) {
        try {
            var res = await got(this.url, {
                method: 'POST',
                timeout: { request: 15000 },
                responseType: 'text',
                ...this.fetchOptions,
                headers: {
                    'Content-Type': 'application/json',
                    ...(this.fetchOptions.headers || {})
                },
                body: this.serialize(obj)
            })
            if (res.statusCode !== 200) throw new Error(res.statusMessage || `HTTP ${res.statusCode}`)
            return res.body
        } catch (e) {
            console.error('[CloudDBAdapter] write gagal:', e?.message || e)
            throw e
        }
    }
}

export default CloudDBAdapter
