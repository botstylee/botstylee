import Helper from './helper.js'

export default async function importLoader(module) {
    module = Helper.__filename(module)
    var module_ = await import(`${module}?id=${Date.now()}`)
    var result = module_ && 'default' in module_ ? module_.default : module_
    return result
}
