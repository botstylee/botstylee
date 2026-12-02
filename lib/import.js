// inspired from https://github.com/nodejs/modules/issues/307#issuecomment-858729422
import Helper from './helper.js'

/**
 * @template T
 * @param {string} module
 * @returns {Promise<T>}
 */
export default async function importLoader(module) {
	module = Helper.__filename(module)
	var module_ = await import(`${module}?id=${Date.now()}`)
	var result = module_ && 'default' in module_ ? module_.default : module_
	return result
}
