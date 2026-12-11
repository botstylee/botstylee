import mongoose from 'mongoose'

var { Schema, connect, model: _model } = mongoose

// mongoose v7/v8: useNewUrlParser & useUnifiedTopology sudah tidak diperlukan
var defaultOptions = {}

export class mongoDB {
    constructor(url, options = defaultOptions) {
        /** @type {string} */
        this.url = url
        /** @type {mongoose.ConnectOptions} */
        this.options = options
        this.data = this._data = {}
        /** @type {mongoose.Schema} */
        this._schema = null
        /** @type {mongoose.Model} */
        this._model = null
        /** @type {Promise<typeof mongoose>} */
        this.db = connect(this.url, {
            ...this.options
        }).catch(e => {
            console.error('[mongoDB] connect error:', e?.message || e)
            throw e // lempar ulang agar read/write tahu koneksi gagal
        })
    }

    async read() {
        this.conn = await this.db
        var schema = this._schema = new Schema({
            data: {
                type: Object,
                required: true,
                default: {}
            }
        })
        try {
            this._model = _model('data', schema)
        } catch {
            this._model = _model('data')
        }
        this._data = await this._model.findOne({})
        if (!this._data) {
            this.data = {}
            await new this._model({ data: this.data }).save()
            this._data = await this._model.findOne({})
        } else {
            this.data = this._data.data || {}
        }
        return this.data
    }

    async write(data) {
        if (!data) throw new Error('no data provided')
        // Pastikan model sudah siap; jika belum, panggil read() dulu
        if (!this._model) await this.read()
        if (!this._data) {
            var created = await new this._model({ data }).save()
            this._data = created
            this.data = data
            return created
        }
        this._data.data = data
        this.data = data
        return this._data.save()
    }

    async disconnect() {
        try {
            await mongoose.disconnect()
        } catch (e) {
            console.error('[mongoDB] disconnect error:', e?.message || e)
        }
    }
}

export var mongoDBV2 = class MongoDBV2 {
    constructor(url, options = defaultOptions) {
        /** @type {string} */
        this.url = url
        /** @type {mongoose.ConnectOptions} */
        this.options = options
        /** @type {{ name: string, model: mongoose.Model }[]} */
        this.models = []
        /** @type {{ [Key: string]: any }} */
        this.data = {}
        this.lists = null
        /** @type {mongoose.Model} */
        this.list = null
        /** @type {Promise<typeof mongoose>} */
        this.db = connect(this.url, {
            ...this.options
        }).catch(e => {
            console.error('[mongoDBV2] connect error:', e?.message || e)
            throw e
        })
    }

    async read() {
        this.conn = await this.db
        var schema = new Schema({
            data: [{ name: String }]
        })
        try {
            this.list = _model('lists', schema)
        } catch {
            this.list = _model('lists')
        }
        this.lists = await this.list.findOne({})
        if (!this.lists?.data) {
            await this.list.create({ data: [] })
            this.lists = await this.list.findOne({})
        }
        var garbage = []
        await Promise.all(this.lists.data.map(async ({ name }) => {
            /** @type {mongoose.Model} */
            var collection
            try {
                collection = _model(name, new Schema({ data: { type: Array, required: true } }))
            } catch {
                try {
                    collection = _model(name)
                } catch {
                    garbage.push(name)
                    console.error(`[mongoDBV2] model "${name}" tidak valid, dilewati`)
                }
            }
            if (!collection) return
            var index = this.models.findIndex(v => v.name === name)
            if (index !== -1) this.models[index].model = collection
            else this.models.push({ name, model: collection })
            var collectionsData = await collection.find({})
            // Validasi: setiap v.data harus array [key, value]
            this.data[name] = Object.fromEntries(
                collectionsData
                    .filter(v => Array.isArray(v.data) && v.data.length === 2)
                    .map(v => v.data)
            )
        }))

        // Hapus list yang modelnya tidak valid
        try {
            if (garbage.length) {
                var del = await this.list.findById(this.lists._id)
                if (del) {
                    del.data = del.data.filter(v => !garbage.includes(v.name))
                    await del.save()
                }
            }
        } catch (e) {
            console.error('[mongoDBV2] cleanup garbage:', e?.message || e)
        }

        return this.data
    }

    async write(data) {
        if (!this.lists || !data) throw new Error('lists or data not initialized')
        var collections = Object.keys(data)
        var listDoc = []

        await Promise.all(collections.map(async (key) => {
            var index = this.models.findIndex(v => v.name === key)
            if (index !== -1) {
                var doc = this.models[index].model
                if (Object.keys(data[key]).length > 0) {
                    await doc.deleteMany().catch(e => console.error(`[mongoDBV2] deleteMany ${key}:`, e?.message || e))
                    await doc.insertMany(Object.entries(data[key]).map(v => ({ data: v })))
                }
                listDoc.push({ name: key })
            } else {
                var schema = new Schema({ data: { type: Array, required: true } })
                /** @type {mongoose.Model} */
                var doc2
                try {
                    doc2 = _model(key, schema)
                } catch {
                    doc2 = _model(key)
                }
                if (doc2) {
                    this.models.push({ name: key, model: doc2 })
                    if (Object.keys(data[key]).length > 0) {
                        await doc2.insertMany(Object.entries(data[key]).map(v => ({ data: v })))
                    }
                    listDoc.push({ name: key })
                }
            }
        }))

        // Hapus koleksi yang tidak ada lagi di data
        var removedKeys = this.models
            .map(m => m.name)
            .filter(name => !collections.includes(name))
        await Promise.all(removedKeys.map(async (name) => {
            try {
                var modelToDrop = this.models.find(m => m.name === name)?.model
                if (modelToDrop) await modelToDrop.deleteMany({})
            } catch (e) {
                console.error(`[mongoDBV2] cleanup removed key ${name}:`, e?.message || e)
            }
        }))
        this.models = this.models.filter(m => collections.includes(m.name))

        // Simpan list ke dokumen utama
        var listDocDB = await this.list.findById(this.lists._id)
        if (!listDocDB) {
            await this.list.create({ data: listDoc })
            this.lists = await this.list.findOne({})
        } else {
            listDocDB.data = listDoc
            await listDocDB.save()
            this.lists = listDocDB
        }

        this.data = data
        return true
    }

    async disconnect() {
        try {
            await mongoose.disconnect()
        } catch (e) {
            console.error('[mongoDBV2] disconnect error:', e?.message || e)
        }
    }
}
