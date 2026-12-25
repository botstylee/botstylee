var stdouts = []
var isModified = false

export default (maxLength = 200) => {
    var oldWrite = process.stdout.write.bind(process.stdout)

    process.stdout.write = (chunk, encoding, callback) => {
        stdouts.push(Buffer.from(chunk, encoding))
        oldWrite(chunk, encoding, callback)
        if (stdouts.length > maxLength) stdouts.shift()
    }

    isModified = true

    return {
        disable: () => {
            isModified = false
            process.stdout.write = oldWrite
        },
        isModified: () => isModified,
        logs: () => Buffer.concat(stdouts)
    }
}

export function logs() {
    return Buffer.concat(stdouts)
}

export { isModified }
